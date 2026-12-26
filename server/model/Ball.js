const mongoose = require('mongoose');

const ballSchema = new mongoose.Schema({
  matchId: { type: String, required: true },
  seq: { type: Number, required: true },
  innings: { type: Number, required: true },
  over: { type: Number, required: true },
  ballInOver: { type: Number, required: true },
  batter: String,
  bowler: String,
  runs: { type: Number, default: 0 },
  batterRuns: { type: Number, default: 0 },
  extra: { type: String, enum: ['none', 'wide', 'noball'], default: 'none' },
  wicket: { type: Boolean, default: false },
  isLegal: { type: Boolean, default: true },
  commentary: { type: String, default: null },
  commentarySource: { type: String, enum: ['ai', 'template'], default: null },
}, { timestamps: true });

ballSchema.index({ matchId: 1, seq: 1 }, { unique: true });

module.exports = mongoose.model('Ball', ballSchema);