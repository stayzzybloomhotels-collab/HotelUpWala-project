import mongoose from 'mongoose';
import { TICKET_STATUS } from '../constants/index.js';
const messageSchema = new mongoose.Schema({
  senderId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  senderRole: { type: String, enum: ['customer', 'vendor', 'admin'], required: true },
  message: { type: String, required: true, maxlength: 3000 },
  createdAt: { type: Date, default: Date.now },
}, { _id: true });
const schema = new mongoose.Schema({
  ticketNumber: { type: String, required: true, unique: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  userRole: { type: String, enum: ['customer', 'vendor'], required: true },
  bookingId: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking' },
  hotelId: { type: mongoose.Schema.Types.ObjectId, ref: 'Hotel' },
  subject: { type: String, required: true, maxlength: 150 },
  category: { type: String, enum: ['booking', 'payment', 'refund', 'property', 'account', 'payout', 'other'], default: 'other' },
  priority: { type: String, enum: ['low', 'normal', 'high'], default: 'normal' },
  status: { type: String, enum: Object.values(TICKET_STATUS), default: TICKET_STATUS.OPEN },
  messages: { type: [messageSchema], default: [] },
  assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  resolvedAt: Date,
}, { timestamps: true });
schema.index({ status: 1, createdAt: -1 });
export default mongoose.model('SupportTicket', schema);
