const Ball = require('../model/Ball');
const bus = require('./bus');
const interest = require('./interest');
const { allow } = require('./rateLimit');
const { generate } = require('./llm');

const SYSTEM = 'You are a lively cricket commentator. Write exactly ONE sentence of at most 20 words about the delivery described. Use ONLY the facts given. Never mention scores, totals, records, player history or anything not in the facts.';

function outcomeText(b) {
  if (b.wicket) return 'WICKET, the batter is out';
  if (b.extra === 'wide') return 'wide, 1 run to the batting side';
  if (b.extra === 'noball') return `no-ball, ${b.runs} run(s) in total`;
  if (b.runs === 0) return 'dot ball, no run';
  if (b.runs === 4) return 'FOUR runs';
  if (b.runs === 6) return 'SIX runs';
  return `${b.runs} run(s)`;
}

const facts = (b) => `Over ${b.over}.${b.ballInOver}. Bowler: ${b.bowler}. Batter: ${b.batter}. Outcome: ${outcomeText(b)}.`;
const templateLine = (b) => `${b.over}.${b.ballInOver} ${b.bowler} to ${b.batter}: ${outcomeText(b)}.`;

async function handleBall(b) {
  let text;
  let source = 'template';
  if (interest.isActive(b.matchId) && allow('llm-commentary', 25, 60000)) {
    try {
      text = (await generate({ system: SYSTEM, prompt: facts(b), maxTokens: 80, timeoutMs: 4000, temperature: 0.7 }))
        .replace(/\s+/g, ' ').slice(0, 200);
      source = 'ai';
    } catch (e) {
      console.warn('commentary LLM failed, using template:', e.message);
    }
  }
  if (!text) text = templateLine(b);
  await Ball.updateOne({ _id: b._id }, { $set: { commentary: text, commentarySource: source } });
  bus.emit('commentary', { matchId: b.matchId, seq: b.seq, text, source });
}

function startCommentary() {
  bus.on('ball', (b) => {
    setImmediate(() => handleBall(b).catch((e) => console.error('commentary failed:', e.message)));
  });
}

module.exports = { startCommentary };
