const mongoose = require('mongoose');

const matchSchema = new mongoose.Schema({
  _id: { type: String },
  teamA: String,
  teamB: String,
  cycle: { type: Number, default: 0 },
  status: { type: String, enum: ['live', 'finished'], default: 'live' },
  maxOvers: { type: Number, default: 20 },
  currentInnings: { type: Number, default: 1 },
  lastSeq: { type: Number, default: 0 },
  cycle: { type: Number, default: 0 },
}, { timestamps: true });

module.exports = mongoose.model('Match', matchSchema);