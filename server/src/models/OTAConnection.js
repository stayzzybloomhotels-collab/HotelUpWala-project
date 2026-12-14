import mongoose from 'mongoose';

const otaConnectionSchema = new mongoose.Schema({
  vendorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Vendor', required: true, index: true },
  hotelId: { type: mongoose.Schema.Types.ObjectId, ref: 'Hotel', required: true, index: true },
  providerId: { type: mongoose.Schema.Types.ObjectId, ref: 'OTAProvider', required: true, index: true },
  requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  status: { type: String, enum: ['requested', 'connected', 'rejected', 'suspended'], default: 'requested', index: true },
  reviewNote: { type: String, maxlength: 500 },
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  reviewedAt: Date,
  mappingStatus: { type: String, enum: ['not_configured', 'partial', 'complete'], default: 'not_configured' },
  syncStatus: { type: String, enum: ['not_configured', 'idle', 'syncing', 'error'], default: 'not_configured' },
  lastSyncAt: Date,
  lastError: { type: String, maxlength: 1000 },
}, { timestamps: true });

otaConnectionSchema.index({ vendorId: 1, hotelId: 1, providerId: 1 }, { unique: true });

export default mongoose.model('OTAConnection', otaConnectionSchema);
