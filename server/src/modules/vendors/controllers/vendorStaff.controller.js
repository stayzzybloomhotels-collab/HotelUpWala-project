import { asyncHandler } from '../../../utils/asyncHandler.js';
import { ok, created, paginated } from '../../../utils/response.js';
import ApiError from '../../../utils/ApiError.js';
import { User, Hotel } from '../../../models/index.js';
import { ROLES, USER_STATUS } from '../../../constants/index.js';
import { revokeAllForUser } from '../../auth/services/token.service.js';
import { audit } from '../../audit/services/audit.service.js';

async function ownedStaff(req, id) {
  const staff = await User.findOne({ _id: id, vendorId: req.vendor._id, role: ROLES.VENDOR_STAFF });
  if (!staff) throw ApiError.notFound('Staff account not found', 'STAFF_NOT_FOUND');
  return staff;
}

async function validateHotels(req, ids) {
  if (!ids?.length) return [];
  const unique = [...new Set(ids.map(String))];
  const count = await Hotel.countDocuments({ _id: { $in: unique }, vendorId: req.vendor._id, deletedAt: null });
  if (count !== unique.length) throw ApiError.badRequest('A selected property is not owned by this vendor', 'INVALID_PROPERTY');
  return unique;
}

export const listStaff = asyncHandler(async (req, res) => {
  const { page, limit } = req.valid.query;
  const filter = { vendorId: req.vendor._id, role: ROLES.VENDOR_STAFF };
  const [items, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).select('name email mobile role status vendorPermissions assignedHotels createdAt lastLogin').lean(),
    User.countDocuments(filter),
  ]);
  paginated(res, items, { page, limit, total });
});

export const createStaff = asyncHandler(async (req, res) => {
  const assignedHotels = await validateHotels(req, req.valid.body.assignedHotels);
  const existing = await User.findOne({ email: req.valid.body.email.toLowerCase() });
  if (existing) throw ApiError.conflict('This email is already registered', 'ALREADY_REGISTERED');
  const staff = await User.create({
    name: req.valid.body.name,
    email: req.valid.body.email,
    mobile: req.valid.body.mobile,
    password: req.valid.body.password,
    role: ROLES.VENDOR_STAFF,
    vendorId: req.vendor._id,
    vendorPermissions: req.valid.body.permissions,
    assignedHotels,
    emailVerified: true,
    mobileVerified: Boolean(req.valid.body.mobile),
  });
  await audit(req, { action: 'vendor_staff.create', entityType: 'User', entityId: staff._id, summary: staff.email, meta: { permissions: staff.vendorPermissions, assignedHotels } });
  created(res, staff.toJSON());
});

export const updateStaff = asyncHandler(async (req, res) => {
  const staff = await ownedStaff(req, req.valid.params.id);
  const before = { status: staff.status, permissions: staff.vendorPermissions, assignedHotels: staff.assignedHotels };
  if (req.valid.body.permissions) staff.vendorPermissions = req.valid.body.permissions;
  if (req.valid.body.assignedHotels) staff.assignedHotels = await validateHotels(req, req.valid.body.assignedHotels);
  if (req.valid.body.status) {
    staff.status = req.valid.body.status;
    if (req.valid.body.status !== USER_STATUS.ACTIVE) staff.tokenVersion += 1;
  }
  await staff.save();
  if (req.valid.body.status && req.valid.body.status !== USER_STATUS.ACTIVE) await revokeAllForUser(staff._id, 'vendor_staff_disabled');
  await audit(req, { action: 'vendor_staff.update', entityType: 'User', entityId: staff._id, before, after: { status: staff.status, permissions: staff.vendorPermissions, assignedHotels: staff.assignedHotels } });
  ok(res, staff.toJSON());
});

export const removeStaff = asyncHandler(async (req, res) => {
  const staff = await ownedStaff(req, req.valid.params.id);
  staff.status = USER_STATUS.BLOCKED;
  staff.tokenVersion += 1;
  await staff.save();
  await revokeAllForUser(staff._id, 'vendor_staff_removed');
  await audit(req, { action: 'vendor_staff.remove', entityType: 'User', entityId: staff._id, summary: staff.email });
  ok(res, { removed: true });
});
