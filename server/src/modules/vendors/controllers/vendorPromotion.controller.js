import { asyncHandler } from '../../../utils/asyncHandler.js';
import { ok, created, paginated } from '../../../utils/response.js';
import ApiError from '../../../utils/ApiError.js';
import { Coupon, CouponRedemption, Hotel } from '../../../models/index.js';
import { escapeRegex } from '../../../utils/slug.js';
import { vendorOwnsHotel } from '../../../middlewares/auth.js';
import { ROLES } from '../../../constants/index.js';
import { getSettings } from '../../../services/settingsService.js';

async function assertDiscountLimit(discountType, value) {
  if (discountType !== 'percentage') return;
  const settings = await getSettings();
  if (value > settings.maxPercentageDiscount) {
    throw ApiError.badRequest(`Percentage discounts cannot exceed ${settings.maxPercentageDiscount}%`, 'DISCOUNT_ABOVE_PLATFORM_LIMIT', {
      maxPercentageDiscount: settings.maxPercentageDiscount,
    });
  }
}

async function ownedHotels(req, ids) {
  const unique = [...new Set(ids.map(String))];
  if (unique.some((id) => !vendorOwnsHotel(req, id))) {
    throw ApiError.forbidden('This staff account is not assigned to one of these properties', 'PROPERTY_ACCESS_DENIED');
  }
  const count = await Hotel.countDocuments({ _id: { $in: unique }, vendorId: req.vendor._id, deletedAt: null });
  if (count !== unique.length) throw ApiError.badRequest('A selected property is not owned by this vendor', 'INVALID_PROPERTY');
  return unique;
}

async function ownedPromotion(req, id) {
  const promotion = await Coupon.findOne({ _id: id, vendorId: req.vendor._id });
  if (!promotion) throw ApiError.notFound('Promotion not found', 'PROMOTION_NOT_FOUND');
  if (req.user.role === ROLES.VENDOR_STAFF) await ownedHotels(req, promotion.applicableHotels || []);
  return promotion;
}

export const list = asyncHandler(async (req, res) => {
  const { page, limit, active, q } = req.valid.query;
  const filter = {
    vendorId: req.vendor._id,
    ...(active !== undefined && { active }),
    ...(q && { code: { $regex: escapeRegex(q), $options: 'i' } }),
    ...(req.user.role === ROLES.VENDOR_STAFF ? {
      applicableHotels: {
        $in: req.user.assignedHotels || [],
        $not: { $elemMatch: { $nin: req.user.assignedHotels || [] } },
      },
    } : {}),
  };
  const [items, total] = await Promise.all([
    Coupon.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Coupon.countDocuments(filter),
  ]);
  paginated(res, items, { page, limit, total });
});

export const create = asyncHandler(async (req, res) => {
  await assertDiscountLimit(req.valid.body.discountType, req.valid.body.value);
  const applicableHotels = await ownedHotels(req, req.valid.body.applicableHotels);
  const promotion = await Coupon.create({
    ...req.valid.body,
    applicableHotels,
    vendorId: req.vendor._id,
    fundedBy: 'vendor',
  });
  created(res, promotion);
});

export const update = asyncHandler(async (req, res) => {
  const promotion = await ownedPromotion(req, req.valid.params.id);
  if (req.valid.body.discountType !== undefined || req.valid.body.value !== undefined) {
    await assertDiscountLimit(
      req.valid.body.discountType ?? promotion.discountType,
      req.valid.body.value ?? promotion.value,
    );
  }
  const validFrom = req.valid.body.validFrom ?? promotion.validFrom;
  const validTill = req.valid.body.validTill ?? promotion.validTill;
  if (validFrom && validTill && validTill <= validFrom) {
    throw ApiError.badRequest('validTill must be after validFrom', 'INVALID_DATE_RANGE');
  }
  if (req.valid.body.applicableHotels) {
    req.valid.body.applicableHotels = await ownedHotels(req, req.valid.body.applicableHotels);
  }
  promotion.set(req.valid.body);
  await promotion.save();
  ok(res, promotion);
});

export const remove = asyncHandler(async (req, res) => {
  const promotion = await ownedPromotion(req, req.valid.params.id);
  if (await CouponRedemption.exists({ couponId: promotion._id })) {
    promotion.active = false;
    await promotion.save();
    return ok(res, { deactivated: true });
  }
  await promotion.deleteOne();
  ok(res, { deleted: true });
});
