const modelBlocked = {}; // groq model -> timestamp until which we skip it
let geminiBlockedUntil = 0;

async function generate({ system, prompt, maxTokens = 120, timeoutMs = 8000, temperature = 0.7 }) {
  const provider = (process.env.LLM_PROVIDER || 'groq').toLowerCase();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);

  try {
    if (provider === 'groq') {
      const models = (process.env.LLM_MODELS || process.env.LLM_MODEL || '')
        .split(',').map((s) => s.trim()).filter(Boolean);
      const usable = models.filter((m) => (modelBlocked[m] || 0) < Date.now());
      if (!usable.length) throw new Error('LLM cooling down after rate limit');

      let lastErr;
      for (const model of usable) {
        const body = {
          model,
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: prompt },
          ],
          max_tokens: Math.max(maxTokens, 400),
          temperature,
        };
        if (model.startsWith('openai/gpt-oss')) body.reasoning_effort = 'low';

        const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          signal: ctrl.signal,
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
          },
          body: JSON.stringify(body),
        });

        if (res.ok) {
          const data = await res.json();
          const text = data.choices?.[0]?.message?.content;
          if (text) return text.trim();
          lastErr = new Error(`LLM empty text (${model})`);
          continue;
        }
        const errBody = (await res.text()).slice(0, 200);
        if (res.status === 429) modelBlocked[model] = Date.now() + 5 * 60000;
        lastErr = new Error(`LLM HTTP ${res.status} (${model}): ${errBody}`);
        if ([429, 400, 404, 503].includes(res.status)) continue; // try next model
        throw lastErr;
      }
      throw lastErr;
    }

    // Gemini path (optional)
    if (Date.now() < geminiBlockedUntil) throw new Error('LLM cooling down after rate limit');
    const model = process.env.LLM_MODEL;
    const generationConfig = { temperature, maxOutputTokens: Math.max(maxTokens, 1024) };
    if (process.env.LLM_THINKING) generationConfig.thinkingConfig = { thinkingLevel: process.env.LLM_THINKING };
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig,
      }),
    });
    if (res.status === 429) geminiBlockedUntil = Date.now() + 60000;
    if (!res.ok) throw new Error(`LLM HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const data = await res.json();
    const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('');
    if (!text) throw new Error('LLM returned empty text');
    return text.trim();
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { generate };