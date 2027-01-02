import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { api, bearer, ensureCategory, loginAs, makeAdmin, makeHotel, makeUser, makeVendor, M, startApp, stopApp } from '../helpers/index.js';

vi.mock('../../src/services/storageService.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    saveFile: vi.fn(async () => ({ storage: 'local', publicId: 'test/vendor-photo.png', url: 'https://test.local/vendor-photo.png' })),
    deleteFile: vi.fn(async () => {}),
  };
});

beforeAll(startApp);
afterAll(stopApp);

const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 1)]);

async function makeStaff(vendor, permissions, assignedHotels) {
  const user = await makeUser('vendor_staff', {
    vendorId: vendor.vendor._id,
    vendorPermissions: permissions,
    assignedHotels: assignedHotels.map((hotel) => hotel._id),
    emailVerified: true,
  });
  return { user, ...(await loginAs(user, 'vendor')) };
}

describe('Vendor facilities, rules and photo pages', () => {
  it('stores sparse amenity and rule changes and preserves unrelated fields on approval', async () => {
    const vendor = await makeVendor();
    const admin = await makeAdmin();
    const category = await ensureCategory('Sparse Facilities');
    const amenity = await M.Amenity.create({ name: 'Existing amenity', slug: `sparse-existing-${Date.now()}`, group: 'hotel', type: 'Room', active: true });
    const { hotel } = await makeHotel(vendor.vendor, { extra: {
      category: category._id,
      description: 'Keep this description',
      amenities: [amenity._id],
      facilities: ['Keep this legacy facility'],
      policies: {
        idRequired: true,
        petsAllowed: false,
        smokingAllowed: false,
        childPolicy: 'Keep child policy',
        extraBedPolicy: 'Keep extra-bed policy',
        other: ['Keep this rule'],
      },
    } });

    const pending = await api().patch(`/api/v1/vendor/hotels/${hotel._id}/facilities-rules`)
      .set(bearer(vendor.token)).send({ policies: { petsAllowed: true } });
    expect(pending.status).toBe(201);
    const requestId = pending.body.data.changeRequest._id;
    expect(pending.body.data.changeRequest.changes).toEqual({ policies: { petsAllowed: true } });
    expect(pending.body.data.changeRequest.oldValue).toEqual({ policies: { petsAllowed: false } });
    expect(pending.body.data.changeRequest.newValue).toEqual({ policies: { petsAllowed: true } });
    expect((await M.Hotel.findById(hotel._id)).policies.petsAllowed).toBe(false);

    const vendorView = await api().get(`/api/v1/vendor/hotels/${hotel._id}`).set(bearer(vendor.token));
    expect(vendorView.body.data.hotel.changeRequests.find((request) => String(request._id) === String(requestId)).status).toBe('pending');
    expect((await api().delete(`/api/v1/vendor/hotels/${hotel._id}/change-requests/${requestId}`).set(bearer(vendor.token))).status).toBe(200);
    expect((await M.Hotel.findById(hotel._id)).changeRequests.id(requestId).status).toBe('withdrawn');

    const second = await api().patch(`/api/v1/vendor/hotels/${hotel._id}/facilities-rules`)
      .set(bearer(vendor.token)).send({ policies: { petsAllowed: true } });
    const secondId = second.body.data.changeRequest._id;
    expect((await api().post(`/api/v1/admin/hotels/${hotel._id}/change-requests/${secondId}/approve`).set(bearer(admin.token))).status).toBe(200);
    let updated = await M.Hotel.findById(hotel._id);
    expect(updated.changeRequests.id(secondId).status).toBe('approved');
    expect(updated.description).toBe('Keep this description');
    expect(updated.amenities.map(String)).toEqual([String(amenity._id)]);
    expect(updated.facilities).toEqual(['Keep this legacy facility']);
    expect(updated.policies.toObject()).toMatchObject({
      petsAllowed: true,
      idRequired: true,
      smokingAllowed: false,
      childPolicy: 'Keep child policy',
      extraBedPolicy: 'Keep extra-bed policy',
      other: ['Keep this rule'],
    });

    const rejected = await api().patch(`/api/v1/vendor/hotels/${hotel._id}/facilities-rules`)
      .set(bearer(vendor.token)).send({ policies: { smokingAllowed: true } });
    const rejectedId = rejected.body.data.changeRequest._id;
    const rejection = await api().post(`/api/v1/admin/hotels/${hotel._id}/change-requests/${rejectedId}/reject`)
      .set(bearer(admin.token)).send({ reason: 'Please clarify this rule.' });
    expect(rejection.status).toBe(200);
    updated = await M.Hotel.findById(hotel._id);
    expect(updated.changeRequests.id(rejectedId).status).toBe('rejected');
    expect(updated.changeRequests.id(rejectedId).rejectionReason).toBe('Please clarify this rule.');
    expect(updated.policies.smokingAllowed).toBe(false);
  });

  it('saves only amenity and rule fields on draft properties and preserves legacy property values', async () => {
    const vendor = await makeVendor();
    const category = await ensureCategory('Facilities Rules');
    const existing = await M.Amenity.create({ name: 'Existing amenity', slug: `existing-${Date.now()}`, group: 'hotel', type: 'Room', active: true });
    const added = await M.Amenity.create({ name: 'New amenity', slug: `new-${Date.now()}`, group: 'hotel', type: 'Food', active: true });
    const { hotel } = await makeHotel(vendor.vendor, {
      approvalStatus: 'draft',
      extra: {
        category: category._id,
        amenities: [existing._id],
        facilities: ['Existing free-text facility'],
        policies: {
          idRequired: true,
          petsAllowed: false,
          smokingAllowed: false,
          childPolicy: 'Legacy child text',
          extraBedPolicy: 'Legacy extra bed text',
          other: ['Old rule'],
        },
      },
    });

    const response = await api().patch(`/api/v1/vendor/hotels/${hotel._id}/facilities-rules`)
      .set(bearer(vendor.token))
      .send({ amenities: [added._id], policies: { idRequired: false, petsAllowed: true, smokingAllowed: true, other: ['New rule'] } });
    expect(response.status).toBe(200);
    const saved = await M.Hotel.findById(hotel._id);
    expect(saved.amenities.map(String)).toEqual([String(added._id)]);
    expect(saved.policies.toObject()).toMatchObject({
      idRequired: false,
      petsAllowed: true,
      smokingAllowed: true,
      childPolicy: 'Legacy child text',
      extraBedPolicy: 'Legacy extra bed text',
      other: ['New rule'],
    });
    expect(saved.facilities).toEqual(['Existing free-text facility']);

    const pending = await M.Hotel.findByIdAndUpdate(hotel._id, { approvalStatus: 'pending' }, { new: true });
    expect(pending.approvalStatus).toBe('pending');
    const blocked = await api().patch(`/api/v1/vendor/hotels/${hotel._id}/facilities-rules`)
      .set(bearer(vendor.token)).send({ policies: { petsAllowed: false } });
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe('PROPERTY_LOCKED');

    const staffWithoutManage = await makeStaff(vendor, ['properties.view'], [hotel]);
    const denied = await api().patch(`/api/v1/vendor/hotels/${hotel._id}/facilities-rules`)
      .set(bearer(staffWithoutManage.token)).send({ policies: { petsAllowed: false } });
    expect(denied.status).toBe(403);
  });

  it('holds approved amenity, rule and photo changes for admin approval and enforces photo limits', async () => {
    const vendor = await makeVendor();
    const admin = await makeAdmin();
    const category = await ensureCategory('Approved Facilities');
    const amenity = await M.Amenity.create({ name: 'Approved amenity', slug: `approved-${Date.now()}`, group: 'hotel', type: 'Parking', active: true });
    const { hotel } = await makeHotel(vendor.vendor, { extra: {
      category: category._id,
      policies: { idRequired: true, petsAllowed: false, smokingAllowed: false, childPolicy: 'Legacy child text', extraBedPolicy: 'Legacy extra bed text', other: [] },
      images: [
        { url: 'https://test.local/photo-1.jpg', alt: 'Photo 1', isPrimary: true, order: 0 },
        { url: 'https://test.local/photo-2.jpg', alt: 'Photo 2', order: 1 },
        { url: 'https://test.local/photo-3.jpg', alt: 'Photo 3', order: 2 },
      ],
    } });

    const staff = await makeStaff(vendor, ['properties.manage'], [hotel]);
    const staffOptions = await api().patch(`/api/v1/vendor/hotels/${hotel._id}/facilities-rules`)
      .set(bearer(staff.token)).send({ amenities: [amenity._id], policies: { other: ['Staff proposal'] } });
    expect(staffOptions.status).toBe(403);
    expect(staffOptions.body.error.code).toBe('STAFF_PROPERTY_CHANGE_DENIED');

    const options = await api().patch(`/api/v1/vendor/hotels/${hotel._id}/facilities-rules`)
      .set(bearer(vendor.token)).send({ amenities: [amenity._id], policies: { petsAllowed: true, other: ['Quiet hours after 10 PM'] } });
    expect(options.status).toBe(201);
    const optionsRequestId = options.body.data.changeRequest._id;
    expect(options.body.data.changeRequest.oldValue.amenities).toEqual([]);
    expect(options.body.data.changeRequest.newValue.amenities).toEqual([String(amenity._id)]);
    expect((await M.Hotel.findById(hotel._id)).amenities).toHaveLength(0);
    const reviewQueue = await api().get('/api/v1/admin/hotels/change-requests').set(bearer(admin.token));
    const queuedOptions = reviewQueue.body.data.find((item) => String(item.request._id) === String(optionsRequestId));
    expect(queuedOptions.amenityDiff.added).toEqual([{ id: String(amenity._id), name: 'Approved amenity' }]);
    const staffWithdraw = await api().delete(`/api/v1/vendor/hotels/${hotel._id}/change-requests/${optionsRequestId}`).set(bearer(staff.token));
    expect(staffWithdraw.status).toBe(403);
    const ownerWithdraw = await api().delete(`/api/v1/vendor/hotels/${hotel._id}/change-requests/${optionsRequestId}`).set(bearer(vendor.token));
    expect(ownerWithdraw.status).toBe(200);
    const secondOptions = await api().patch(`/api/v1/vendor/hotels/${hotel._id}/facilities-rules`)
      .set(bearer(vendor.token)).send({ amenities: [amenity._id], policies: { petsAllowed: true, other: ['Quiet hours after 10 PM'] } });
    expect(secondOptions.status).toBe(201);
    expect((await api().post(`/api/v1/admin/hotels/${hotel._id}/change-requests/${secondOptions.body.data.changeRequest._id}/approve`).set(bearer(admin.token))).status).toBe(200);
    const updated = await M.Hotel.findById(hotel._id);
    expect(updated.amenities.map(String)).toEqual([String(amenity._id)]);
    expect(updated.policies.petsAllowed).toBe(true);
    expect(updated.policies.childPolicy).toBe('Legacy child text');
    expect(updated.policies.extraBedPolicy).toBe('Legacy extra bed text');

    const photoAddByStaff = await api().post(`/api/v1/vendor/hotels/${hotel._id}/change-requests/images`)
      .set(bearer(staff.token)).attach('images', png, { filename: 'staff.png', contentType: 'image/png' });
    expect(photoAddByStaff.status).toBe(403);
    expect(photoAddByStaff.body.error.code).toBe('STAFF_PROPERTY_CHANGE_DENIED');

    const photoAdd = await api().post(`/api/v1/vendor/hotels/${hotel._id}/change-requests/images`)
      .set(bearer(vendor.token)).attach('images', png, { filename: 'owner.png', contentType: 'image/png' });
    expect(photoAdd.status).toBe(201);
    expect((await M.Hotel.findById(hotel._id)).images).toHaveLength(3);
    const photoAddRequestId = photoAdd.body.data.changeRequest._id;
    expect((await api().post(`/api/v1/admin/hotels/${hotel._id}/change-requests/${photoAddRequestId}/approve`).set(bearer(admin.token))).status).toBe(200);
    expect((await M.Hotel.findById(hotel._id)).images).toHaveLength(4);

    const imageId = (await M.Hotel.findById(hotel._id)).images[0]._id;
    const removeRequest = await api().delete(`/api/v1/vendor/hotels/${hotel._id}/images/${imageId}`).set(bearer(vendor.token));
    expect(removeRequest.status).toBe(201);
    expect(removeRequest.body.data.changeRequest.oldValue.images).toHaveLength(1);
    expect((await M.Hotel.findById(hotel._id)).images).toHaveLength(4);
    expect((await api().post(`/api/v1/admin/hotels/${hotel._id}/change-requests/${removeRequest.body.data.changeRequest._id}/approve`).set(bearer(admin.token))).status).toBe(200);
    expect((await M.Hotel.findById(hotel._id)).images).toHaveLength(3);
    const minimumRemoval = await api().delete(`/api/v1/vendor/hotels/${hotel._id}/images/${(await M.Hotel.findById(hotel._id)).images[0]._id}`).set(bearer(vendor.token));
    expect(minimumRemoval.status).toBe(409);
    expect(minimumRemoval.body.error.code).toBe('MINIMUM_PROPERTY_PHOTOS');

    const full = await M.Hotel.findById(hotel._id);
    for (let index = 3; index < 30; index += 1) full.images.push({ url: `https://test.local/photo-${index}.jpg`, alt: `Photo ${index}`, order: index });
    await full.save();
    const tooMany = await api().post(`/api/v1/vendor/hotels/${hotel._id}/change-requests/images`)
      .set(bearer(vendor.token)).attach('images', png, { filename: 'extra.png', contentType: 'image/png' });
    expect(tooMany.status).toBe(400);
    expect(tooMany.body.error.code).toBe('TOO_MANY_IMAGES');
  });
});
