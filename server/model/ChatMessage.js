const mongoose = require('mongoose');

const chatSchema = new mongoose.Schema({
  matchId: { type: String, required: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  name: String,
  text: { type: String, required: true },
}, { timestamps: true });

chatSchema.index({ matchId: 1, createdAt: -1 });

module.exports = mongoose.model('ChatMessage', chatSchema);