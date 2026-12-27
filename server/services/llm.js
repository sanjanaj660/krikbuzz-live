let blockedUntil = 0;

async function generate({ system, prompt, maxTokens = 120, timeoutMs = 8000, temperature = 0.7 }) {
  if (Date.now() < blockedUntil) throw new Error('LLM cooling down after rate limit');

  const provider = (process.env.LLM_PROVIDER || 'groq').toLowerCase();
  const model = process.env.LLM_MODEL;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);

  try {
    let res;
    if (provider === 'groq') {
      res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        signal: ctrl.signal,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
        },
        body: JSON.stringify({
          model,
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: prompt },
          ],
        max_tokens: Math.max(maxTokens, 400),
        reasoning_effort: 'low',
        temperature,
        }),
      });
    } else {
      const generationConfig = { temperature, maxOutputTokens: Math.max(maxTokens, 1024) };
      if (process.env.LLM_THINKING) generationConfig.thinkingConfig = { thinkingLevel: process.env.LLM_THINKING };
      res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        signal: ctrl.signal,
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig,
        }),
      });
    }

    if (res.status === 429) blockedUntil = Date.now() + 60000;
    if (!res.ok) {
      const body = await res.text();
      throw new Error(`LLM HTTP ${res.status}: ${body.slice(0, 200)}`);
    }
    const data = await res.json();
    const text = provider === 'groq'
      ? data.choices?.[0]?.message?.content
      : data.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('');
    if (!text) throw new Error('LLM returned empty text');
    return text.trim();
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { generate };