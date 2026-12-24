import mongoose from 'mongoose';
const { Schema } = mongoose;
const ref = (model) => ({ type: Schema.Types.ObjectId, ref: model });

/** Single settings document. Holds NO secrets: credentials live only in server environment variables. */
const settings = new Schema({
  key: { type: String, default: 'google_hotels', unique: true },
  enabled: { type: Boolean, default: true },
  hotelCenterAccountId: String,
  partnerApproval: { type: String, enum: ['not_applied', 'pending', 'approved'], default: 'not_applied' },
  approvalReference: String,
  updatedBy: ref('User'),
}, { timestamps: true });

const mapping = new Schema({
  hotelId: { ...ref('Hotel'), required: true, unique: true },
  googleHotelId: { type: String, required: true, unique: true }, // Hotel ID we send in the Google hotel list
  googlePlaceId: String, // optional, helps manual matching in Hotel Center
  rooms: [{ _id: false, roomId: ref('Room'), googleRoomId: String, ratePlanId: String }],
  updatedBy: ref('User'),
}, { timestamps: true });

const log = new Schema({
  type: { type: String, enum: ['dry_run', 'sync'], required: true },
  status: { type: String, enum: ['passed', 'failed'], required: true },
  hotelId: ref('Hotel'),
  nights: Number,
  availableNights: Number,
  errorMessages: [String],
  triggeredBy: ref('User'),
}, { timestamps: true });
log.index({ createdAt: -1 });
log.index({ status: 1, createdAt: -1 });

export const GoogleHotelsSettings = mongoose.model('GoogleHotelsSettings', settings);
export const GooglePropertyMapping = mongoose.model('GooglePropertyMapping', mapping);
export const GoogleSyncLog = mongoose.model('GoogleSyncLog', log);