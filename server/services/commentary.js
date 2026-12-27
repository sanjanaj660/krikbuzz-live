// services/commentary.js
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

// Varied template lines (chosen by ball number, so a given ball always gets the same line).
const pick = (arr, n) => arr[Math.abs(n) % arr.length];
const plural = (n) => (n === 1 ? '' : 's');

function templateLine(b) {
  const s = b.seq || 0;
  if (b.wicket) {
    return pick([
      `WICKET! ${b.bowler} strikes and ${b.batter} has to go.`,
      `OUT! ${b.batter} falls to ${b.bowler}.`,
      `Gone! ${b.bowler} removes ${b.batter}.`,
    ], s);
  }
  if (b.extra === 'wide') {
    return pick([
      `Wide! ${b.bowler} strays and gives away ${b.runs} extra.`,
      `Too wide from ${b.bowler}, ${b.runs} extra for the batting side.`,
    ], s);
  }
  if (b.extra === 'noball') {
    return pick([
      `No-ball! ${b.bowler} oversteps, ${b.runs} run${plural(b.runs)} in all.`,
      `That's a no-ball from ${b.bowler}, ${b.runs} run${plural(b.runs)} added.`,
    ], s);
  }
  if (b.runs === 6) {
    return pick([
      `SIX! ${b.batter} launches ${b.bowler} into the stands!`,
      `Huge hit! ${b.batter} sends ${b.bowler} out of the park for six.`,
    ], s);
  }
  if (b.runs === 4) {
    return pick([
      `FOUR! ${b.batter} finds the rope off ${b.bowler}.`,
      `Cracking shot from ${b.batter}, four runs off ${b.bowler}.`,
    ], s);
  }
  if (b.runs === 0) {
    return pick([
      `Dot ball. ${b.bowler} keeps ${b.batter} quiet.`,
      `No run. ${b.batter} defends against ${b.bowler}.`,
    ], s);
  }
  if (b.runs === 1) return pick([`${b.batter} nudges ${b.bowler} for a single.`, `Quick single for ${b.batter}.`], s);
  if (b.runs === 2) return pick([`${b.batter} pushes it into the gap for two.`, `Two runs for ${b.batter} off ${b.bowler}.`], s);
  if (b.runs === 3) return `${b.batter} runs hard for three off ${b.bowler}.`;
  return `${b.runs} runs for ${b.batter} off ${b.bowler}.`;
}

// Only exciting balls get AI commentary (free-tier LLM quota is small).
const notable = (b) => b.wicket || b.runs >= 4 || b.extra === 'noball';

// Daily cap so commentary never uses up the quota needed by chat moderation and Ask.
let aiToday = 0;
let aiDay = new Date().toISOString().slice(0, 10);
function underDailyCap() {
  const d = new Date().toISOString().slice(0, 10);
  if (d !== aiDay) { aiDay = d; aiToday = 0; }
  return aiToday < (Number(process.env.LLM_COMMENTARY_PER_DAY) || 40);
}

async function handleBall(b) {
  let text;
  let source = 'template';

  if (
    notable(b) &&
    interest.isActive(b.matchId) &&
    underDailyCap() &&
    allow('llm-commentary', Number(process.env.LLM_COMMENTARY_PER_MIN) || 2, 60000)
  ) {
    aiToday++;
    try {
      text = (await generate({ system: SYSTEM, prompt: facts(b), maxTokens: 80, timeoutMs: 8000, temperature: 0.7 }))
        .replace(/\s+/g, ' ')
        .slice(0, 200);
      source = 'ai';
    } catch (e) {
      if (!/cooling down/.test(e.message)) console.warn('commentary LLM failed, using template:', e.message);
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