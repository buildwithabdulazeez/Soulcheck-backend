const mongoose = require('mongoose');

const messageSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    contact: { type: String, required: true, trim: true }, // Accepts either Email or Phone Number
    subject: { type: String, required: true, trim: true },
    message: { type: String, required: true, trim: true },
    status: { type: String, enum: ['UNREAD', 'REPLIED'], default: 'UNREAD' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Message', messageSchema);