async function generate({ system, prompt, maxTokens = 256, timeoutMs = 5000, temperature = 0.4 }) {
  const key = process.env.GEMINI_API_KEY;
  const model = process.env.LLM_MODEL;
  if (!key || !model) throw new Error('GEMINI_API_KEY or LLM_MODEL not set');

    // Thinking tokens count against maxOutputTokens, so always leave generous room.
  const generationConfig = { temperature, maxOutputTokens: Math.max(maxTokens, 1024) };
  if (process.env.LLM_THINKING) generationConfig.thinkingConfig = { thinkingLevel: process.env.LLM_THINKING };

  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      systemInstruction: system ? { parts: [{ text: system }] } : undefined,
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig,
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`LLM HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);  const data = await res.json();
  const text = (data.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('').trim();
  if (!text) throw new Error('LLM returned no text');
  return text;
}

module.exports = { generate };