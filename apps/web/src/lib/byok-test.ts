import type { ByokCoachConfig } from './storage';
import type { ByokTtsConfig } from './tts-engine';

const COACH_PROBE_TIMEOUT_MS = 10_000;
const TTS_PROBE_TIMEOUT_MS = 15_000;
const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';
const DEFAULT_OPENAI_MODEL = 'gpt-4o-mini';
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
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`;
    const res = await postProbe({
      url,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: probe }] }],
        generationConfig: { maxOutputTokens: 8 },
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
  const model = config.model?.trim() || DEFAULT_OPENAI_MODEL;
  const res = await postProbe({
    url,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${key}`,
    },
    body: JSON.stringify({
      model,
      messages: [{ role: 'user', content: probe }],
      max_tokens: 8,
    }),
    timeoutMs: COACH_PROBE_TIMEOUT_MS,
    label: 'AI provider',
  });
  if (!res.ok) {
    const providerMessage = await readProviderMessage(res, key);
    throw new Error(describeHttpError('AI provider', res.status, providerMessage));
  }
  return `Connected to ${model}.`;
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
