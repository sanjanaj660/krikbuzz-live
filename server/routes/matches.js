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
const User = require('../model/User');
const ChatMessage = require('../model/ChatMessage');
const bus = require('../services/bus');
const interest = require('../services/interest');
const { allow } = require('../services/rateLimit');
const { moderate } = require('../services/moderation');
const { askMatch } = require('../services/ask');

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
  interest.touch(req.params.id);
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

router.post('/:id/chat', requireAuth, wrap(async (req, res) => {
  const text = typeof req.body.text === 'string' ? req.body.text.trim() : '';
  if (!text || text.length > 300) return res.status(400).json({ error: 'text must be 1 to 300 characters' });
  const match = await Match.findById(req.params.id).lean();
  if (!match) return res.status(404).json({ error: 'match not found' });
  if (!allow(`chat:${req.user.id}`, 5, 10000)) return res.status(429).json({ error: 'slow down: max 5 messages per 10 seconds' });
  const verdict = await moderate(text);
  if (!verdict.allowed) return res.status(422).json({ error: 'message blocked by moderation' });
  const user = await User.findById(req.user.id).select('name').lean();
  const msg = await ChatMessage.create({ matchId: match._id, userId: req.user.id, name: user?.name || 'fan', text });
  const payload = { id: msg._id, matchId: match._id, name: msg.name, text: msg.text, createdAt: msg.createdAt };
  bus.emit('chat', payload);
  res.status(201).json({ message: payload });
}));

router.get('/:id/chat', wrap(async (req, res) => {
  const rows = await ChatMessage.find({ matchId: req.params.id }).sort({ createdAt: -1 }).limit(50).lean();
  res.json({ messages: rows.reverse().map((m) => ({ id: m._id, name: m.name, text: m.text, createdAt: m.createdAt })) });
}));

router.post('/:id/ask', requireAuth, wrap(async (req, res) => {
  const question = typeof req.body.question === 'string' ? req.body.question.trim() : '';
  if (!question || question.length > 300) return res.status(400).json({ error: 'question must be 1 to 300 characters' });
  if (!allow(`ask:${req.user.id}`, 10, 60000)) return res.status(429).json({ error: 'too many questions, try again in a minute' });
  const match = await Match.findById(req.params.id).lean();
  if (!match) return res.status(404).json({ error: 'match not found' });
  interest.touch(match._id);
  res.json({ answer: await askMatch(match, question) });
}));

module.exports = router;
