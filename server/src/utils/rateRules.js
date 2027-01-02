import ApiError from './ApiError.js';

export function assertMinimumRoomPrice(price, settings) {
  if (price < settings.minRoomPrice) {
    throw ApiError.badRequest(`Nightly room price must be at least ₹${settings.minRoomPrice}`, 'PRICE_BELOW_MINIMUM', {
      minRoomPrice: settings.minRoomPrice,
    });
  }
}

export function exceedsPriceChangeLimit(currentPrice, requestedPrice, settings) {
  if (currentPrice === requestedPrice) return false;
  const percent = currentPrice > 0
    ? Math.abs((requestedPrice - currentPrice) / currentPrice) * 100
    : Infinity;
  return percent > settings.largePriceChangePercent;
}

export function assertPriceChangeWithinLimit(currentPrice, requestedPrice, settings) {
  if (!exceedsPriceChangeLimit(currentPrice, requestedPrice, settings)) return;
  throw ApiError.conflict('This price change requires admin approval', 'PRICE_CHANGE_REVIEW_REQUIRED', {
    currentPrice,
    requestedPrice,
    thresholdPercent: settings.largePriceChangePercent,
  });
}

export function assertCompareAtPrice(compareAtPrice, basePrice) {
  if (compareAtPrice !== undefined && compareAtPrice !== null && compareAtPrice <= basePrice) {
    throw ApiError.badRequest('Compare-at price must be higher than the base price', 'INVALID_COMPARE_AT_PRICE');
  }
}
