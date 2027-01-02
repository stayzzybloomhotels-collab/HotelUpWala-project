import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { vi } from 'vitest';
import { api, bearer, makeAdmin, makeVendor, M, startApp, stopApp } from '../helpers/index.js';
import { decrypt, encrypt } from '../../src/utils/crypto.js';
import { deleteFile } from '../../src/services/storageService.js';

vi.mock('../../src/services/storageService.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    saveFile: vi.fn(async () => ({ storage: 'local', publicId: 'private/bank-change-proof/test-proof.png' })),
    deleteFile: vi.fn(async () => {}),
  };
});

beforeAll(startApp);
const proofs = [];
afterAll(async () => {
  for (const proof of proofs) await deleteFile(proof);
  await stopApp();
});

describe('Vendor bank account change review', () => {
  it('keeps the existing account until approval and blocks payouts while the change is pending', async () => {
    const vendor = await makeVendor();
    const admin = await makeAdmin();
    await M.Vendor.updateOne({ _id: vendor.vendor._id }, {
      $set: {
        bank: {
          accountHolderName: 'Old Owner',
          accountNumberEnc: encrypt('111122223333'),
          accountLast4: '3333',
          ifscEnc: encrypt('HDFC0001234'),
          bankName: 'Old Bank',
        },
      },
    });

    const submitted = await api()
      .post('/api/v1/vendor/bank-change-requests')
      .set(bearer(vendor.token))
      .field('accountHolderName', 'New Owner')
      .field('accountNumber', '987654321012')
      .field('ifsc', 'ICIC0001234')
      .field('bankName', 'New Bank')
      .field('branch', 'Central')
      .attach('proof', Buffer.from('89504e470d0a1a0a00000000', 'hex'), { filename: 'proof.png', contentType: 'image/png' });

    expect(submitted.status).toBe(201);
    const requestId = submitted.body.data.id;
    const storedRequest = (await M.Vendor.findById(vendor.vendor._id)).bankChangeRequests.id(requestId);
    proofs.push({ storage: storedRequest.proof.storage, publicId: storedRequest.proof.publicId, resourceType: 'image' });
    const payout = await api()
      .post('/api/v1/vendor/finance/payouts')
      .set(bearer(vendor.token))
      .send({ amount: 5000 });
    expect(payout.status).toBe(409);
    expect(payout.body.error.code).toBe('BANK_CHANGE_PENDING');

    const pending = await M.Vendor.findById(vendor.vendor._id);
    expect(decrypt(pending.bank.accountNumberEnc)).toBe('111122223333');
    expect(pending.bankChangeRequests.id(requestId).changes.accountNumberEnc).not.toContain('987654321012');

    const rejectionWithoutReason = await api()
      .post(`/api/v1/admin/vendors/${vendor.vendor._id}/bank-change-requests/${requestId}/reject`)
      .set(bearer(admin.token))
      .send({});
    expect(rejectionWithoutReason.status).toBe(400);

    const reviewed = await api()
      .post(`/api/v1/admin/vendors/${vendor.vendor._id}/bank-change-requests/${requestId}/approve`)
      .set(bearer(admin.token))
      .send({});
    expect(reviewed.status).toBe(200);
    const saved = await M.Vendor.findById(vendor.vendor._id);
    expect(decrypt(saved.bank.accountNumberEnc)).toBe('987654321012');
    expect(decrypt(saved.bank.ifscEnc)).toBe('ICIC0001234');
    expect(saved.bankChangeRequests.id(requestId).status).toBe('approved');
  });

  it('allows the vendor to withdraw a pending request', async () => {
    const vendor = await makeVendor();
    await M.Vendor.updateOne({ _id: vendor.vendor._id }, {
      $set: { bank: { accountHolderName: 'Old Owner', accountNumberEnc: encrypt('111122223333'), accountLast4: '3333', ifscEnc: encrypt('HDFC0001234'), bankName: 'Old Bank' } },
    });
    const submitted = await api()
      .post('/api/v1/vendor/bank-change-requests')
      .set(bearer(vendor.token))
      .field('accountHolderName', 'New Owner')
      .field('accountNumber', '987654321012')
      .field('ifsc', 'ICIC0001234')
      .field('bankName', 'New Bank')
      .attach('proof', Buffer.from('89504e470d0a1a0a00000000', 'hex'), { filename: 'proof.png', contentType: 'image/png' });
    expect(submitted.status).toBe(201);

    const withdrawn = await api()
      .delete(`/api/v1/vendor/bank-change-requests/${submitted.body.data.id}`)
      .set(bearer(vendor.token));
    expect(withdrawn.status).toBe(200);
    expect(withdrawn.body.data.status).toBe('withdrawn');
    expect((await M.Vendor.findById(vendor.vendor._id)).bankChangeRequests.id(submitted.body.data.id).status).toBe('withdrawn');
  });
});
