import { Payout, VendorLedger, Vendor } from '../../../models/index.js';
import ApiError from '../../../utils/ApiError.js';
import { randomCode } from '../../../utils/crypto.js';
import { round2 } from '../../../utils/money.js';
import { LEDGER_TYPE, PAYOUT_STATUS as PS, VENDOR_STATUS, KYC_STATUS } from '../../../constants/index.js';
import { getBalances, withVendorLock } from './ledger.service.js';
import { getSettings } from '../../../services/settingsService.js';
import { notify } from '../../notifications/services/notification.service.js';
import { decisionEmail } from '../../../templates/email.js';

/** Vendor asks to withdraw available funds. The amount is checked against the LEDGER (never a client value) under a per-vendor lock. */
export async function requestPayout(vendor, user, { amount, note }) {
  if (vendor.approvalStatus !== VENDOR_STATUS.APPROVED || vendor.kycStatus !== KYC_STATUS.VERIFIED) throw ApiError.forbidden('Payouts require an approved vendor with verified KYC', 'VENDOR_NOT_APPROVED');
  if (vendor.bankChangeRequests?.some((request) => request.status === 'pending')) {
    throw ApiError.conflict('Payouts are paused while your bank account change is being verified', 'BANK_CHANGE_PENDING');
  }
  if (!vendor.bank?.accountNumberEnc) throw ApiError.unprocessable('Add your bank details in KYC before requesting a payout', 'NO_BANK_DETAILS');
  const s = await getSettings();
  const amt = round2(amount);
  if (amt < s.minPayoutAmount) throw ApiError.unprocessable(`Minimum payout is ₹${s.minPayoutAmount}`, 'BELOW_MINIMUM');
  return withVendorLock(vendor._id, async () => {
    const bal = await getBalances(vendor._id);
    if (amt > bal.availableBalance) throw ApiError.unprocessable(`Requested amount exceeds your available balance (₹${bal.availableBalance})`, 'INSUFFICIENT_BALANCE', { availableBalance: bal.availableBalance });
    const payout = await Payout.create({
      payoutNumber: `PO-${new Date().toISOString().slice(2, 7).replace('-', '')}-${randomCode(5)}`, vendorId: vendor._id, amount: amt, requestedBy: user._id, requestNote: note,
      bankSnapshot: { accountHolderName: vendor.bank.accountHolderName, accountLast4: vendor.bank.accountLast4, bankName: vendor.bank.bankName },
    });
    await VendorLedger.create({ vendorId: vendor._id, type: LEDGER_TYPE.PAYOUT_HOLD, entryKey: `payout_hold:${payout._id}`, availableDelta: -amt, payoutId: payout._id, description: `Payout requested ${payout.payoutNumber}`, createdBy: user._id });
    return payout;
  });
}

async function transitionPayout(id, from, to, set) {
  const p = await Payout.findOneAndUpdate({ _id: id, status: { $in: from } }, { $set: { status: to, ...set } }, { returnDocument: 'after' });
  if (!p) throw ApiError.conflict('Payout is not in a state that allows this action', 'INVALID_STATE');
  return p;
}
const notifyVendor = async (payout, title, message) => {
  const v = await Vendor.findById(payout.vendorId);
  if (v) await notify(v.userId, { type: `payout_${payout.status}`, title, message, data: { payoutId: payout._id }, email: (u) => decisionEmail({ name: u.name, subject: title, message }) });
};

export async function approvePayout(id, admin, adminNote) {
  const p = await transitionPayout(id, [PS.REQUESTED], PS.APPROVED, { reviewedBy: admin._id, reviewedAt: new Date(), adminNote });
  await notifyVendor(p, 'Payout approved', `Payout ${p.payoutNumber} (₹${p.amount}) was approved and will be transferred shortly.`);
  return p;
}
/** Rejecting or failing a payout returns the held funds to the vendor's available balance (compensating ledger entry). */
async function giveBack(payout, type, key, description, adminId) {
  try { await VendorLedger.create({ vendorId: payout.vendorId, type, entryKey: key, availableDelta: payout.amount, payoutId: payout._id, description, createdBy: adminId }); } catch (e) { if (e.code !== 11000) throw e; }
}
export async function rejectPayout(id, admin, reason) {
  const p = await transitionPayout(id, [PS.REQUESTED, PS.APPROVED], PS.REJECTED, { reviewedBy: admin._id, reviewedAt: new Date(), rejectionReason: reason });
  await giveBack(p, LEDGER_TYPE.PAYOUT_RELEASE, `payout_release:${p._id}`, `Payout ${p.payoutNumber} rejected`, admin._id);
  await notifyVendor(p, 'Payout rejected', `Payout ${p.payoutNumber} was rejected: ${reason}. The amount is back in your available balance.`);
  return p;
}
export async function markPayoutPaid(id, admin, { paymentReference, paymentMode, adminNote }) {
  const p = await transitionPayout(id, [PS.APPROVED], PS.PAID, { paidAt: new Date(), paymentReference, paymentMode, adminNote, reviewedBy: admin._id });
  try { await VendorLedger.create({ vendorId: p.vendorId, type: LEDGER_TYPE.PAYOUT_PAID, entryKey: `payout_paid:${p._id}`, paidDelta: p.amount, payoutId: p._id, description: `Paid ${p.payoutNumber} ref ${paymentReference}`, createdBy: admin._id }); } catch (e) { if (e.code !== 11000) throw e; }
  await notifyVendor(p, 'Payout sent', `Payout ${p.payoutNumber} of ₹${p.amount} was transferred (reference ${paymentReference}).`);
  return p;
}
export async function failPayout(id, admin, reason) {
  const p = await transitionPayout(id, [PS.APPROVED], PS.FAILED, { reviewedBy: admin._id, rejectionReason: reason });
  await giveBack(p, LEDGER_TYPE.PAYOUT_RELEASE, `payout_release:${p._id}`, `Payout ${p.payoutNumber} failed`, admin._id);
  await notifyVendor(p, 'Payout failed', `Payout ${p.payoutNumber} could not be completed: ${reason}. The amount is back in your available balance.`);
  return p;
}
export async function cancelPayout(id, vendor) {
  const p0 = await Payout.findOne({ _id: id, vendorId: vendor._id });
  if (!p0) throw ApiError.notFound('Payout not found');
  const p = await transitionPayout(id, [PS.REQUESTED], PS.CANCELLED, {});
  await giveBack(p, LEDGER_TYPE.PAYOUT_RELEASE, `payout_release:${p._id}`, `Payout ${p.payoutNumber} cancelled by vendor`);
  return p;
}
