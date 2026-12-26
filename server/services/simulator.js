const Match = require('../model/Match');
const Ball = require('../model/Ball');
const bus = require('./bus');
const { computeScoreboard } = require('./scoreboard');

const BATTERS = ['Rohit', 'Gill', 'Kohli', 'Pant', 'Hardik', 'Jadeja', 'Axar', 'Kuldeep', 'Bumrah', 'Siraj', 'Arshdeep'];
const BOWLERS = ['Starc', 'Cummins', 'Hazlewood', 'Zampa', 'Maxwell'];

function randomDelivery() {
  const r = Math.random();
  if (r < 0.05) return { runs: 1, batterRuns: 0, extra: 'wide', isLegal: false, wicket: false };
  if (r < 0.08) return { runs: 1, batterRuns: 0, extra: 'noball', isLegal: false, wicket: false };
  if (r < 0.13) return { runs: 0, batterRuns: 0, extra: 'none', isLegal: true, wicket: true };
  const pool = [0, 0, 0, 1, 1, 1, 2, 3, 4, 4, 6];
  const x = pool[Math.floor(Math.random() * pool.length)];
  return { runs: x, batterRuns: x, extra: 'none', isLegal: true, wicket: false };
}

async function ensureDemoMatch() {
  await Match.updateOne(
    { _id: 'demo' },
    { $setOnInsert: { teamA: 'India', teamB: 'Australia', status: 'live', maxOvers: 20, currentInnings: 1, lastSeq: 0 } },
    { upsert: true }
  );
}

async function nextBall(matchId) {
  const match = await Match.findById(matchId);
  if (!match) return null;

  let balls = await Ball.find({ matchId, innings: match.currentInnings }).lean();
  let sb = computeScoreboard(balls, match.currentInnings);

  if (sb.wickets >= 10 || sb.legalBalls >= match.maxOvers * 6) {
    bus.emit('innings_end', { matchId, innings: match.currentInnings, scoreboard: sb });
    if (match.currentInnings === 1) {
      match.currentInnings = 2;
    } else {
      await Ball.deleteMany({ matchId });
      match.currentInnings = 1;
      match.lastSeq = 0;
      
      match.cycle = (match.cycle || 0) + 1;
      bus.emit('reset', { matchId });
    }
    await match.save();
    balls = [];
    sb = computeScoreboard([], match.currentInnings);
  }

const updated = await Match.findOneAndUpdate(
  { _id: matchId },
  { $inc: { lastSeq: 1 } },
  { returnDocument: 'after' }
);  const d = randomDelivery();
  const ball = await Ball.create({
    matchId,
    seq: updated.lastSeq,
    innings: match.currentInnings,
    over: Math.floor(sb.legalBalls / 6),
    ballInOver: (sb.legalBalls % 6) + (d.isLegal ? 1 : 0),
    batter: BATTERS[sb.wickets % BATTERS.length],
    bowler: BOWLERS[Math.floor(sb.legalBalls / 6) % BOWLERS.length],
    ...d,
  });
  bus.emit('ball', ball.toObject());
  return ball;
}

async function startDemoSimulator(intervalMs = 2000) {
  await ensureDemoMatch();
  const tick = async () => {
    const started = Date.now();
    try { await nextBall('demo'); } catch (e) { console.error('simulator error:', e.message); }
    const wait = Math.max(0, intervalMs - (Date.now() - started));
    setTimeout(tick, wait);
  };
  tick();
}

module.exports = { nextBall, startDemoSimulator };