import { Settings } from '../models/index.js';

let cache = { at: 0, doc: null };
const TTL = 15_000;

function withVendorLimitDefaults(doc) {
  return {
    ...doc,
    minRoomPrice: doc.minRoomPrice ?? 1,
    largePriceChangePercent: doc.largePriceChangePercent ?? 30,
    maxPercentageDiscount: doc.maxPercentageDiscount ?? 50,
    vendorCancellationFlagThreshold: doc.vendorCancellationFlagThreshold ?? 3,
    childPolicyText: doc.childPolicyText ?? 'not',
    extraBedPolicyText: doc.extraBedPolicyText ?? '',
  };
}

export async function getSettings({ fresh = false } = {}) {
  if (!fresh && cache.doc && Date.now() - cache.at < TTL) return cache.doc;
  let doc = await Settings.findOne({ key: 'platform' }).lean();
  if (!doc) {
    try { doc = (await Settings.create({ key: 'platform' })).toObject(); }
    catch (e) { if (e.code === 11000) doc = await Settings.findOne({ key: 'platform' }).lean(); else throw e; }
  }
  if (doc.platformFee !== 0 || doc.platformFeeTaxPercent !== 0) {
    doc = await Settings.findOneAndUpdate(
      { key: 'platform' },
      { $set: { platformFee: 0, platformFeeTaxPercent: 0 }, $inc: { version: 1 } },
      { returnDocument: 'after', runValidators: true },
    ).lean();
  }
  doc = withVendorLimitDefaults(doc);
  cache = { at: Date.now(), doc };
  return doc;
}

export async function updateSettings(patch, userId) {
  const enforcedPatch = { ...patch, platformFee: 0, platformFeeTaxPercent: 0 };
  const updated = await Settings.findOneAndUpdate(
    { key: 'platform' }, { $set: { ...enforcedPatch, updatedBy: userId }, $inc: { version: 1 } },
    { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true },
  ).lean();
  const doc = withVendorLimitDefaults(updated);
  cache = { at: Date.now(), doc };
  return doc;
}
export const clearSettingsCache = () => { cache = { at: 0, doc: null }; };
