const express = require('express');
const Match = require('../model/Match');
const Ball = require('../model/Ball');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { computeScoreboard } = require('../services/scoreboard');
const { nextBall } = require('../services/simulator');

const router = express.Router();
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);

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

module.exports = router;
