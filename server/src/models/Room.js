import mongoose from 'mongoose';
import { MEAL_PLANS } from '../constants/index.js';
import { cancellationPolicySchema } from './Hotel.js';

const roomSchema = new mongoose.Schema({
  hotelId: { type: mongoose.Schema.Types.ObjectId, ref: 'Hotel', required: true, index: true },
  vendorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Vendor', required: true, index: true },
  roomName: { type: String, required: true, trim: true, maxlength: 120 },
  roomDescription: { type: String, maxlength: 2000 },
  bedType: { type: String, trim: true, maxlength: 80 },
  maxAdults: { type: Number, required: true, min: 1, max: 20 },
  maxChildren: { type: Number, default: 0, min: 0, max: 20 },
  maxGuests: { type: Number, required: true, min: 1, max: 30 },
  baseOccupancy: { type: Number, default: 2, min: 1 }, // guests per room included in the price
  roomSize: { type: String, trim: true }, // e.g. "340 sq ft"
  inclusions: {
    type: [{ type: String, trim: true, maxlength: 80 }],
    default: [],
    validate: { validator: (items) => items.length <= 15, message: 'A room can have at most 15 inclusions' },
  },
  totalRooms: { type: Number, required: true, min: 1, max: 500 },
  basePrice: { type: Number, required: true, min: 1 }, // default nightly price; date-wise overrides live in RoomInventory
  compareAtPrice: { type: Number, min: 0 }, // optional struck-through price shown to customers
  extraGuestPrice: { type: Number, default: 0, min: 0 }, // per extra guest per night above baseOccupancy
  amenities: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Amenity' }],
  mealPlan: { type: String, enum: MEAL_PLANS, default: 'room_only' },
  images: [{ url: String, publicId: String, storage: String, alt: String, order: Number }],
  cancellationPolicy: { type: cancellationPolicySchema, default: undefined }, // optional override of the hotel policy
  active: { type: Boolean, default: true },
  deletedAt: Date,
  seed: { type: Boolean, default: false },
}, { timestamps: true });

roomSchema.index({ hotelId: 1, active: 1 });
roomSchema.pre('validate', async function checkCapacity() {
  if (this.maxGuests < this.maxAdults) this.invalidate('maxGuests', 'maxGuests cannot be lower than maxAdults');
  if (this.baseOccupancy > this.maxGuests) this.baseOccupancy = this.maxGuests;
});
roomSchema.set('toJSON', { transform: (_d, r) => { delete r.__v; return r; } });
export default mongoose.model('Room', roomSchema);
