import mongoose from 'mongoose';
import { asyncHandler } from '../../../utils/asyncHandler.js';
import { paginated } from '../../../utils/response.js';
import { Hotel, Room, RoomInventory, Vendor } from '../../../models/index.js';

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const startOfTodayUtc = () => {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
};

/**
 * Read-only monitoring of date-wise inventory for every room type on the platform.
 * One row per room type, summarised over the next `days` nights.
 * Nothing here writes to inventory; vendors remain the only writers.
 */
export const overview = asyncHandler(async (req, res) => {
  const { page, limit, days, q, status, hotelId } = req.valid.query;
  const from = startOfTodayUtc();
  const to = new Date(from.getTime() + (days - 1) * 86400000);

  const dateMatch = { date: { $gte: from, $lte: to } };
  if (hotelId) dateMatch.hotelId = new mongoose.Types.ObjectId(hotelId);

  const afterLookup = [];
  if (q) {
    const rx = new RegExp(escapeRegex(q), 'i');
    afterLookup.push({ $match: { $or: [{ roomName: rx }, { hotelName: rx }, { vendorName: rx }] } });
  }
  afterLookup.push({
    $addFields: {
      issueCount: {
        $add: [
          { $cond: [{ $gt: ['$invariantBroken', 0] }, 1, 0] },
          { $cond: [{ $gt: ['$soldOutNights', 0] }, 1, 0] },
          { $cond: [{ $eq: ['$closedNights', '$nights'] }, 1, 0] },
          { $cond: [{ $lt: ['$nights', days] }, 1, 0] },
          { $cond: [{ $eq: ['$roomActive', false] }, 1, 0] },
        ],
      },
    },
  });
  if (status === 'issues') afterLookup.push({ $match: { issueCount: { $gt: 0 } } });

  const [result] = await RoomInventory.aggregate([
    { $match: dateMatch },
    {
      $group: {
        _id: '$roomId',
        hotelId: { $first: '$hotelId' },
        vendorId: { $first: '$vendorId' },
        nights: { $sum: 1 },
        totalRooms: { $max: '$totalRooms' },
        blockedRoomNights: { $sum: '$blockedRooms' },
        reservedRoomNights: { $sum: '$reservedRooms' },
        bookedRoomNights: { $sum: '$bookedRooms' },
        availableRoomNights: { $sum: '$availableRooms' },
        closedNights: { $sum: { $cond: [{ $eq: ['$status', 'closed'] }, 1, 0] } },
        soldOutNights: { $sum: { $cond: [{ $and: [{ $eq: ['$status', 'open'] }, { $eq: ['$availableRooms', 0] }] }, 1, 0] } },
        invariantBroken: {
          $sum: {
            $cond: [{ $ne: ['$availableRooms', { $subtract: ['$totalRooms', { $add: ['$blockedRooms', '$reservedRooms', '$bookedRooms'] }] }] }, 1, 0],
          },
        },
        minPrice: { $min: '$price' },
        maxPrice: { $max: '$price' },
        avgPrice: { $avg: '$price' },
        lastChangedAt: { $max: '$updatedAt' },
      },
    },
    { $lookup: { from: Room.collection.name, localField: '_id', foreignField: '_id', as: 'room' } },
    { $lookup: { from: Hotel.collection.name, localField: 'hotelId', foreignField: '_id', as: 'hotel' } },
    { $lookup: { from: Vendor.collection.name, localField: 'vendorId', foreignField: '_id', as: 'vendor' } },
    {
      $addFields: {
        roomName: { $ifNull: [{ $first: '$room.roomName' }, 'Removed room'] },
        roomActive: { $first: '$room.active' },
        hotelName: { $ifNull: [{ $first: '$hotel.hotelName' }, 'Removed property'] },
        city: { $first: '$hotel.city' },
        vendorName: { $first: '$vendor.businessName' },
        basePrice: { $first: '$room.basePrice' },
        avgPrice: { $round: ['$avgPrice', 0] },
        occupiedPercent: {
          $cond: [
            { $gt: [{ $multiply: ['$totalRooms', '$nights'] }, 0] },
            { $round: [{ $multiply: [{ $divide: [{ $add: ['$bookedRoomNights', '$reservedRoomNights'] }, { $multiply: ['$totalRooms', '$nights'] }] }, 100] }, 1] },
            0,
          ],
        },
      },
    },
    { $project: { room: 0, hotel: 0, vendor: 0 } },
    ...afterLookup,
    {
      $facet: {
        items: [{ $sort: { issueCount: -1, hotelName: 1, roomName: 1 } }, { $skip: (page - 1) * limit }, { $limit: limit }],
        total: [{ $count: 'n' }],
      },
    },
  ]);

  const items = (result?.items || []).map((row) => ({
    ...row,
    id: String(row._id),
    windowFrom: from,
    windowTo: to,
    issues: [
      row.invariantBroken > 0 && `${row.invariantBroken} night(s) with inconsistent counts`,
      row.soldOutNights > 0 && `${row.soldOutNights} night(s) sold out`,
      row.closedNights === row.nights && 'Closed for the whole window',
      row.nights < days && `${days - row.nights} night(s) have no inventory rows`,
      row.roomActive === false && 'Room type is inactive',
    ].filter(Boolean),
  }));
  paginated(res, items, { page, limit, total: result?.total?.[0]?.n || 0 });
});