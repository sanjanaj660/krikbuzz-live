require('dotenv').config();

(async () => {
  const model = process.env.LLM_MODEL;
  console.log('model value:', JSON.stringify(model));
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: 'Say hi in 3 words.' }] }],
      generationConfig: { thinkingConfig: { thinkingLevel: 'minimal' } },
    }),  });
const d = await res.json(); console.log(res.status, d.error?.message || d.usageMetadata);})();
