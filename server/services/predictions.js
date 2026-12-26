const Ball = require('../model/Ball');
const Match = require('../model/Match');
const Prediction = require('../model/Prediction');
const bus = require('./bus');

const BUCKETS = ['0-5', '6-10', '11+'];

function bucketFor(runs) {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

function pointsFor(predicted, actual) {
  const diff = Math.abs(BUCKETS.indexOf(predicted) - BUCKETS.indexOf(actual));
  if (diff === 0) return 10;
  if (diff === 1) return 3;
  return 0;
}

async function scoreOver(matchId, innings, over) {
  const balls = await Ball.find({ matchId, innings, over }).lean();
  if (balls.filter((b) => b.isLegal).length < 6) return;
  const actualRuns = balls.reduce((sum, b) => sum + b.runs, 0);
  const actual = bucketFor(actualRuns);
  const match = await Match.findById(matchId).lean();
  if (!match) return;
  const filter = { matchId, cycle: match.cycle || 0, innings, over, scored: false };
  for (const bucket of BUCKETS) {
    await Prediction.updateMany(
      { ...filter, bucket },
      { $set: { scored: true, points: pointsFor(bucket, actual), actualRuns } }
    );
  }
  bus.emit('leaderboard', { matchId });
}

function startScoring() {
  bus.on('ball', (b) => {
    if (b.isLegal && b.ballInOver === 6) {
      scoreOver(b.matchId, b.innings, b.over).catch((e) => console.error('scoring failed:', e.message));
    }
  });
}

module.exports = { BUCKETS, bucketFor, pointsFor, startScoring };