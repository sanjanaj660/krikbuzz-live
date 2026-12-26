const mongoose = require('mongoose');

const predictionSchema = new mongoose.Schema({
  matchId: { type: String, required: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  cycle: { type: Number, default: 0 },
  innings: { type: Number, required: true },
  over: { type: Number, required: true },
  bucket: { type: String, enum: ['0-5', '6-10', '11+'], required: true },
  scored: { type: Boolean, default: false },
  points: { type: Number, default: 0 },
  actualRuns: { type: Number, default: null },
}, { timestamps: true });

predictionSchema.index({ matchId: 1, userId: 1, cycle: 1, innings: 1, over: 1 }, { unique: true });

module.exports = mongoose.model('Prediction', predictionSchema);