import {
  buildGeminiThinkingParams,
  buildOpenAiThinkingParams,
  getByokProviderPreset,
  inferByokProviderPreset,
  resolveByokCoachModel,
  type ByokModelOption,
} from '@project-brilliant/chess-core';
import type { ByokCoachConfig } from './storage';
import type { ByokTtsConfig } from './tts-engine';

const COACH_PROBE_TIMEOUT_MS = 10_000;
const TTS_PROBE_TIMEOUT_MS = 15_000;
const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';
const DEFAULT_TTS_MODEL = 'tts-1';
const DEFAULT_TTS_VOICE = 'onyx';

/** Only https:// endpoints (or http:// for localhost/127.0.0.1) are allowed. */
function validateEndpointUrl(raw: string): string {
  let parsed: URL;
  try {
    parsed = new URL(raw.trim());
  } catch {
    throw new Error('Endpoint URL is invalid. Use a full https:// URL.');
  }
  const host = parsed.hostname.toLowerCase();
  const isLocal = host === 'localhost' || host === '127.0.0.1';
  if (parsed.protocol === 'https:') return parsed.toString();
  if (parsed.protocol === 'http:' && isLocal) return parsed.toString();
  throw new Error('Endpoint URL must use https:// (http:// is only allowed for localhost or 127.0.0.1).');
}

function redactKey(text: string, apiKey: string): string {
  if (!apiKey) return text;
  let out = text.split(apiKey).join('[redacted]');
  const encoded = encodeURIComponent(apiKey);
  if (encoded !== apiKey) out = out.split(encoded).join('[redacted]');
  return out;
}

async function readProviderMessage(res: Response, apiKey: string): Promise<string | undefined> {
  try {
    const raw = await res.text();
    if (!raw) return undefined;
    let message: string | undefined;
    try {
      const data = JSON.parse(raw) as {
        error?: { message?: string } | string;
        message?: string;
      };
      if (typeof data.error === 'string') message = data.error;
      else if (data.error && typeof data.error.message === 'string') message = data.error.message;
      else if (typeof data.message === 'string') message = data.message;
    } catch {
      message = raw.trim().slice(0, 200);
    }
    if (!message) return undefined;
    return redactKey(message, apiKey).slice(0, 240);
  } catch {
    return undefined;
  }
}

function describeHttpError(label: string, status: number, providerMessage?: string): string {
  const detail = providerMessage ? ` Provider said: ${providerMessage}` : '';
  if (status === 401 || status === 403) {
    return `${label} rejected the API key (${status}). Check the key in Settings.${detail}`;
  }
  if (status === 404) {
    return `${label} could not find the model or endpoint (404). Check the model name and endpoint URL.${detail}`;
  }
  if (status === 429) {
    return `${label} rate limit or quota exceeded (429). Wait a moment or check your plan.${detail}`;
  }
  if (status >= 500) {
    return `${label} is having a provider issue (${status}). Try again shortly.${detail}`;
  }
  return `${label} request failed (${status}).${detail}`;
}

interface ProbeOptions {
  url: string;
  headers: Record<string, string>;
  body: string;
  timeoutMs: number;
  label: string;
}

async function postProbe(opts: ProbeOptions): Promise<Response> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, opts.timeoutMs);
  try {
    return await fetch(opts.url, {
      method: 'POST',
      headers: opts.headers,
      body: opts.body,
      signal: controller.signal,
    });
  } catch {
    if (timedOut) {
      throw new Error(
        `${opts.label} did not respond within ${Math.round(opts.timeoutMs / 1000)}s. Check your connection and endpoint.`
      );
    }
    throw new Error(`${opts.label} request failed. Check your connection and endpoint URL.`);
  } finally {
    clearTimeout(timer);
  }
}

/** Minimal provider probe used by Settings → "Test connection". */
export async function testByokCoachConnection(config: ByokCoachConfig): Promise<string> {
  const key = config.apiKey.trim();
  if (!key) throw new Error('Add an API key first.');
  const probe = 'Reply with the single word: ready';

  if (config.provider === 'gemini') {
    const model = config.model?.trim() || DEFAULT_GEMINI_MODEL;
    const thinking = buildGeminiThinkingParams(model, config.thinkingLevel);
    const generationConfig: Record<string, unknown> = {
      maxOutputTokens: Math.max(8, config.thinkingLevel && config.thinkingLevel !== 'default' && config.thinkingLevel !== 'off' ? thinking.maxOutputTokens : 8),
    };
    if (thinking.thinkingConfig) {
      generationConfig.thinkingConfig = thinking.thinkingConfig;
    }
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`;
    const res = await postProbe({
      url,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: probe }] }],
        generationConfig,
      }),
      timeoutMs: COACH_PROBE_TIMEOUT_MS,
      label: 'Gemini',
    });
    if (!res.ok) {
      const providerMessage = await readProviderMessage(res, key);
      throw new Error(describeHttpError('Gemini', res.status, providerMessage));
    }
    return `Connected to ${model}.`;
  }

  const rawEndpoint = config.endpointUrl?.trim();
  const url = rawEndpoint ? validateEndpointUrl(rawEndpoint) : 'https://api.openai.com/v1/chat/completions';
  const model = resolveByokCoachModel('openai-compatible', config.model, rawEndpoint, config.presetId);
  const thinking = buildOpenAiThinkingParams(model, config.thinkingLevel, url);
  const body: Record<string, unknown> = {
    model,
    messages: [{ role: 'user', content: probe }],
    max_tokens:
      config.thinkingLevel && config.thinkingLevel !== 'default' && config.thinkingLevel !== 'off'
        ? thinking.maxTokens
        : Math.max(16, Math.min(thinking.maxTokens, 256)),
  };
  if (thinking.openRouterReasoning) {
    body.reasoning = thinking.openRouterReasoning;
  } else if (thinking.reasoningEffort) {
    body.reasoning_effort = thinking.reasoningEffort;
  }
  const res = await postProbe({
    url,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${key}`,
    },
    body: JSON.stringify(body),
    timeoutMs: COACH_PROBE_TIMEOUT_MS,
    label: 'AI provider',
  });
  if (!res.ok) {
    const providerMessage = await readProviderMessage(res, key);
    throw new Error(describeHttpError('AI provider', res.status, providerMessage));
  }
  return `Connected to ${model}.`;
}

/** Derive a `/models` URL from a `/chat/completions` URL for custom OpenAI-compatible hosts. */
function deriveModelsUrl(config: ByokCoachConfig): string | undefined {
  const preset = getByokProviderPreset(inferByokProviderPreset(config));
  if (config.provider === 'gemini') return preset.modelsUrl;
  const raw = config.endpointUrl?.trim();
  if (!raw) return preset.modelsUrl ?? 'https://api.openai.com/v1/models';
  if (/\/chat\/completions\/?$/i.test(raw)) {
    return raw.replace(/\/chat\/completions\/?$/i, '/models');
  }
  return preset.modelsUrl;
}

/** Fetches available model IDs from the selected provider, sorting free models to the top. */
export async function fetchByokCoachModels(config: ByokCoachConfig): Promise<ByokModelOption[]> {
  const baseUrl = deriveModelsUrl(config);
  if (!baseUrl) throw new Error('This endpoint does not expose a model list URL.');
  const validated = validateEndpointUrl(baseUrl);
  const key = config.apiKey.trim();

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), COACH_PROBE_TIMEOUT_MS);
  try {
    if (config.provider === 'gemini') {
      if (!key) throw new Error('Add a Gemini API key first to load your available models.');
      const sep = validated.includes('?') ? '&' : '?';
      const res = await fetch(`${validated}${sep}key=${encodeURIComponent(key)}`, {
        method: 'GET',
        signal: controller.signal,
      });
      if (!res.ok) {
        const msg = await readProviderMessage(res, key);
        throw new Error(describeHttpError('Gemini', res.status, msg));
      }
      const data = (await res.json()) as {
        models?: Array<{
          name?: string;
          displayName?: string;
          supportedGenerationMethods?: string[];
        }>;
      };
      const items = (data.models ?? [])
        .filter((m) =>
          Array.isArray(m.supportedGenerationMethods)
            ? m.supportedGenerationMethods.includes('generateContent')
            : true
        )
        .map((m) => {
          const id = (m.name ?? '').replace(/^models\//, '');
          const free = /flash/i.test(id) && !/image|tts|audio|live|embedding/i.test(id);
          return {
            id,
            label: m.displayName ? `${m.displayName} (${id})` : id,
            ...(free ? { free: true } : {}),
          };
        })
        .filter((m) => m.id && !/embedding|imagen|veo|tts|whisper|audio/i.test(m.id));
      items.sort((a, b) => Number(Boolean(b.free)) - Number(Boolean(a.free)) || a.id.localeCompare(b.id));
      return items;
    }

    const headers: Record<string, string> = {};
    if (key) headers.Authorization = `Bearer ${key}`;
    const res = await fetch(validated, {
      method: 'GET',
      headers,
      signal: controller.signal,
    });
    if (!res.ok) {
      const msg = await readProviderMessage(res, key);
      throw new Error(describeHttpError('AI provider', res.status, msg));
    }
    const data = (await res.json()) as {
      data?: Array<{
        id?: string;
        name?: string;
        pricing?: { prompt?: string | number; completion?: string | number };
      }>;
    };
    const isOpenRouter = validated.includes('openrouter.ai');
    const items: ByokModelOption[] = (data.data ?? [])
      .map((m) => {
        const id = (m.id ?? '').trim();
        const promptFree = m.pricing && Number(m.pricing.prompt) === 0;
        const compFree = m.pricing && Number(m.pricing.completion) === 0;
        const free = id === 'openrouter/free' || id.endsWith(':free') || Boolean(promptFree && compFree);
        const label = m.name && m.name !== id ? m.name : id;
        return { id, label, ...(free ? { free: true } : {}) };
      })
      .filter((m) => m.id && !/whisper|embedding|moderation|tts|dall-e|audio|image/i.test(m.id));

    items.sort((a, b) => {
      if (isOpenRouter) {
        if (a.id === 'openrouter/free') return -1;
        if (b.id === 'openrouter/free') return 1;
      }
      return Number(Boolean(b.free)) - Number(Boolean(a.free)) || a.id.localeCompare(b.id);
    });
    return items;
  } catch (err) {
    if (err instanceof Error && !err.name.includes('Abort')) {
      throw err;
    }
    throw new Error('Could not load models. Check your connection, API key, or endpoint URL.');
  } finally {
    clearTimeout(timer);
  }
}

/** Minimal probe used by Settings → BYOK Cloud TTS "Test connection". */
export async function testByokTtsConnection(config: ByokTtsConfig): Promise<string> {
  const key = config.apiKey.trim();
  if (!key) throw new Error('Add a Cloud TTS API key first.');
  const rawEndpoint = config.endpointUrl?.trim();
  const url = rawEndpoint ? validateEndpointUrl(rawEndpoint) : 'https://api.openai.com/v1/audio/speech';
  const model = config.model?.trim() || DEFAULT_TTS_MODEL;
  const voice = config.voice?.trim() || DEFAULT_TTS_VOICE;
  const res = await postProbe({
    url,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${key}`,
    },
    body: JSON.stringify({ model, voice, input: 'Ready.' }),
    timeoutMs: TTS_PROBE_TIMEOUT_MS,
    label: 'Cloud TTS',
  });
  if (!res.ok) {
    const providerMessage = await readProviderMessage(res, key);
    throw new Error(describeHttpError('Cloud TTS', res.status, providerMessage));
  }
  try {
    await res.body?.cancel();
  } catch {
    // Ignore body cancellation errors on the probe response.
  }
  return `Connected to ${model}.`;
}
