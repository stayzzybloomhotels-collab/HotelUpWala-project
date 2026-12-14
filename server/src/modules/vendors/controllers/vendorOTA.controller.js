import { asyncHandler } from '../../../utils/asyncHandler.js';
import { ok, created, paginated } from '../../../utils/response.js';
import ApiError from '../../../utils/ApiError.js';
import { OTAProvider, OTAConnection, Hotel } from '../../../models/index.js';
import { audit } from '../../audit/services/audit.service.js';

export const listConnections = asyncHandler(async (req, res) => {
  const { page, limit } = req.valid.query;
  const filter = { vendorId: req.vendor._id };
  const [items, total] = await Promise.all([
    OTAConnection.find(filter).populate('providerId', 'code name enabled').populate('hotelId', 'hotelName city').sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    OTAConnection.countDocuments(filter),
  ]);
  paginated(res, items, { page, limit, total });
});

export const requestConnection = asyncHandler(async (req, res) => {
  const { providerId, hotelId } = req.valid.body;
  const [provider, hotel] = await Promise.all([
    OTAProvider.findOne({ _id: providerId, enabled: true, status: 'configured' }).lean(),
    Hotel.findOne({ _id: hotelId, vendorId: req.vendor._id, deletedAt: null }).lean(),
  ]);
  if (!provider) throw ApiError.notFound('OTA provider is not available', 'OTA_PROVIDER_NOT_AVAILABLE');
  if (!hotel) throw ApiError.notFound('Property not found', 'HOTEL_NOT_FOUND');
  let connection;
  try {
    connection = await OTAConnection.create({
      vendorId: req.vendor._id,
      hotelId,
      providerId,
      requestedBy: req.user._id,
      status: 'requested',
    });
  } catch (error) {
    if (error.code === 11000) throw ApiError.conflict('A connection request already exists', 'OTA_CONNECTION_EXISTS');
    throw error;
  }
  await audit(req, { action: 'ota.connection.request', entityType: 'OTAConnection', entityId: connection._id, summary: provider.code, meta: { hotelId } });
  created(res, connection);
});
