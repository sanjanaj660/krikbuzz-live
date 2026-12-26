const express = require('express');
const Match = require('../model/Match');
const Ball = require('../model/Ball');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { computeScoreboard } = require('../services/scoreboard');
const { nextBall } = require('../services/simulator');

const router = express.Router();
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);
const Prediction = require('../model/Prediction');
const { BUCKETS } = require('../services/predictions');

router.get('/', wrap(async (req, res) => {
  const matches = await Match.find().lean();
  const out = [];
  for (const m of matches) {
    const balls = await Ball.find({ matchId: m._id, innings: m.currentInnings }).lean();
    out.push({ ...m, id: m._id, scoreboard: computeScoreboard(balls, m.currentInnings) });
  }
  res.json({ matches: out });
}));

router.get('/:id/balls', wrap(async (req, res) => {
  const since = parseInt(req.query.since, 10) || 0;
  const balls = await Ball.find({ matchId: req.params.id, seq: { $gt: since } }).sort({ seq: 1 }).lean();
  res.json({ balls });
}));

router.post('/:id/simulate', requireAuth, requireAdmin, wrap(async (req, res) => {
  const ball = await nextBall(req.params.id);
  if (!ball) return res.status(404).json({ error: 'match not found' });
  res.status(201).json({ ball });
}));

router.post('/:id/predictions', requireAuth, wrap(async (req, res) => {
  const { innings, over, bucket } = req.body;
  if (!BUCKETS.includes(bucket)) return res.status(400).json({ error: 'bucket must be 0-5, 6-10 or 11+' });
  if (!Number.isInteger(innings) || innings < 1 || innings > 2) return res.status(400).json({ error: 'innings must be 1 or 2' });
  if (!Number.isInteger(over) || over < 0) return res.status(400).json({ error: 'over must be a whole number' });

  const match = await Match.findById(req.params.id).lean();
  if (!match) return res.status(404).json({ error: 'match not found' });
  if (over >= match.maxOvers) return res.status(400).json({ error: 'over is beyond the match length' });

  const started = await Ball.exists({ matchId: match._id, innings, over: { $gte: over } });
  if (started) return res.status(409).json({ error: 'predictions for this over are locked' });

  try {
    const prediction = await Prediction.create({
      matchId: match._id, userId: req.user.id, cycle: match.cycle || 0, innings, over, bucket,
    });
    res.status(201).json({ prediction });
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ error: 'you already predicted this over' });
    throw err;
  }
}));

router.get('/:id/leaderboard', wrap(async (req, res) => {
  const rows = await Prediction.aggregate([
    { $match: { matchId: req.params.id } },
    { $group: {
        _id: '$userId',
        points: { $sum: '$points' },
        predictions: { $sum: 1 },
        correct: { $sum: { $cond: [{ $eq: ['$points', 10] }, 1, 0] } },
    } },
    { $sort: { points: -1, predictions: 1 } },
    { $limit: 50 },
    { $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'user' } },
  ]);
  const leaderboard = rows.map((r, i) => ({
    rank: i + 1, userId: r._id, name: r.user[0]?.name || 'unknown',
    points: r.points, predictions: r.predictions, correct: r.correct,
  }));
  res.json({ leaderboard });
}));

module.exports = router;
