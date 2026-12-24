import type { ByokCoachConfig } from './storage';

/** Minimal provider probe used by Settings → "Test connection". */
export async function testByokCoachConnection(config: ByokCoachConfig): Promise<string> {
  const key = config.apiKey.trim();
  if (!key) throw new Error('Add an API key first.');
  const probe = 'Reply with the single word: ready';

  if (config.provider === 'gemini') {
    const model = config.model || 'gemini-2.0-flash';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: probe }] }],
        generationConfig: { maxOutputTokens: 8 },
      }),
    });
    if (!res.ok) throw new Error(`Gemini responded ${res.status}. Check your key and model.`);
    return `Connected to ${model}.`;
  }

  const url = config.endpointUrl || 'https://api.openai.com/v1/chat/completions';
  const model = config.model || 'gpt-4o-mini';
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${key}`,
    },
    body: JSON.stringify({
      model,
      messages: [{ role: 'user', content: probe }],
      max_tokens: 8,
    }),
  });
  if (!res.ok) throw new Error(`Provider responded ${res.status}. Check your key, model and endpoint.`);
  return `Connected to ${model}.`;
}
