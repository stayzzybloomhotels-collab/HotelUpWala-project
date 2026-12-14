import { asyncHandler } from '../../../utils/asyncHandler.js';
import { ok, created, paginated } from '../../../utils/response.js';
import ApiError from '../../../utils/ApiError.js';
import { OTAProvider, OTAConnection } from '../../../models/index.js';
import { encrypt } from '../../../utils/crypto.js';
import { audit } from '../../audit/services/audit.service.js';

export const listProviders = asyncHandler(async (req, res) => {
  const { page, limit } = req.valid.query;
  const [items, total] = await Promise.all([
    OTAProvider.find().sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    OTAProvider.countDocuments(),
  ]);
  paginated(res, items.map((provider) => ({
    ...provider,
    hasApiKey: Boolean(provider.apiKeyEnc),
    hasApiSecret: Boolean(provider.apiSecretEnc),
    hasWebhookSecret: Boolean(provider.webhookSecretEnc),
    apiKeyEnc: undefined,
    apiSecretEnc: undefined,
    webhookSecretEnc: undefined,
  })), { page, limit, total });
});

export const createProvider = asyncHandler(async (req, res) => {
  const b = req.valid.body;
  const provider = await OTAProvider.create({
    code: b.code,
    name: b.name,
    baseUrl: b.baseUrl,
    authMode: b.authMode,
    enabled: b.enabled ?? false,
    status: b.enabled ? 'configured' : 'draft',
    apiKeyEnc: encrypt(b.apiKey),
    apiSecretEnc: encrypt(b.apiSecret),
    webhookSecretEnc: encrypt(b.webhookSecret),
    createdBy: req.user._id,
    updatedBy: req.user._id,
  });
  await audit(req, { action: 'ota.provider.create', entityType: 'OTAProvider', entityId: provider._id, summary: provider.code });
  created(res, provider.toJSON());
});

export const updateProvider = asyncHandler(async (req, res) => {
  const provider = await OTAProvider.findById(req.valid.params.id);
  if (!provider) throw ApiError.notFound('OTA provider not found', 'OTA_PROVIDER_NOT_FOUND');
  const b = req.valid.body;
  for (const key of ['name', 'baseUrl', 'authMode', 'enabled']) {
    if (b[key] !== undefined) provider[key] = b[key];
  }
  if (b.apiKey !== undefined) provider.apiKeyEnc = encrypt(b.apiKey);
  if (b.apiSecret !== undefined) provider.apiSecretEnc = encrypt(b.apiSecret);
  if (b.webhookSecret !== undefined) provider.webhookSecretEnc = encrypt(b.webhookSecret);
  provider.status = provider.enabled ? 'configured' : 'draft';
  provider.updatedBy = req.user._id;
  await provider.save();
  await audit(req, { action: 'ota.provider.update', entityType: 'OTAProvider', entityId: provider._id, summary: provider.code });
  ok(res, provider.toJSON());
});

export const listConnections = asyncHandler(async (req, res) => {
  const { page, limit } = req.valid.query;
  const [items, total] = await Promise.all([
    OTAConnection.find().populate('providerId', 'code name enabled').populate('vendorId', 'businessName').populate('hotelId', 'hotelName city').sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    OTAConnection.countDocuments(),
  ]);
  paginated(res, items, { page, limit, total });
});

export const reviewConnection = asyncHandler(async (req, res) => {
  const connection = await OTAConnection.findById(req.valid.params.id);
  if (!connection) throw ApiError.notFound('OTA connection not found', 'OTA_CONNECTION_NOT_FOUND');
  connection.status = req.valid.body.status;
  connection.reviewNote = req.valid.body.reviewNote;
  connection.reviewedBy = req.user._id;
  connection.reviewedAt = new Date();
  connection.mappingStatus = connection.status === 'connected' ? 'not_configured' : connection.mappingStatus;
  await connection.save();
  await audit(req, { action: 'ota.connection.review', entityType: 'OTAConnection', entityId: connection._id, summary: connection.status });
  ok(res, connection);
});
