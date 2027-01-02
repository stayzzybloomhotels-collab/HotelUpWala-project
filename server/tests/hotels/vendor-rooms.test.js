import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { api, bearer, makeAdmin, makeHotel, makeVendor, M, startApp, stopApp } from '../helpers/index.js';
import { clearSettingsCache } from '../../src/services/settingsService.js';

beforeAll(startApp);
afterAll(stopApp);

describe('Vendor room creation and updates', () => {
  it('saves, validates, and returns room inclusions', async () => {
    const vendor = await makeVendor();
    const { hotel } = await makeHotel(vendor.vendor, { approvalStatus: 'draft' });
    const inclusions = ['Breakfast included', 'Airport transfer'];

    const created = await api()
      .post(`/api/v1/vendor/hotels/${hotel._id}/rooms`)
      .set(bearer(vendor.token))
      .send({
        roomName: 'Included Room',
        maxAdults: 2,
        maxGuests: 3,
        totalRooms: 4,
        basePrice: 5000,
        inclusions,
      });

    expect(created.status).toBe(201);
    expect(created.body.data.inclusions).toEqual(inclusions);
    expect((await M.Room.findById(created.body.data._id)).inclusions).toEqual(inclusions);

    const tooMany = await api()
      .post(`/api/v1/vendor/hotels/${hotel._id}/rooms`)
      .set(bearer(vendor.token))
      .send({
        roomName: 'Too Many Inclusions',
        maxAdults: 2,
        maxGuests: 3,
        totalRooms: 1,
        basePrice: 5000,
        inclusions: Array.from({ length: 16 }, (_, index) => `Inclusion ${index + 1}`),
      });
    expect(tooMany.status).toBe(400);

    const tooLong = await api()
      .post(`/api/v1/vendor/hotels/${hotel._id}/rooms`)
      .set(bearer(vendor.token))
      .send({
        roomName: 'Long Inclusion',
        maxAdults: 2,
        maxGuests: 3,
        totalRooms: 1,
        basePrice: 5000,
        inclusions: ['x'.repeat(81)],
      });
    expect(tooLong.status).toBe(400);

    const edited = await api()
      .patch(`/api/v1/vendor/rooms/${created.body.data._id}`)
      .set(bearer(vendor.token))
      .send({ inclusions: ['Updated inclusion'] });
    expect(edited.status).toBe(200);
    expect(edited.body.data.room.inclusions).toEqual(['Updated inclusion']);

    const listed = await api()
      .get(`/api/v1/vendor/hotels/${hotel._id}/rooms`)
      .set(bearer(vendor.token));
    expect(listed.body.data.find((room) => room._id === created.body.data._id).inclusions)
      .toEqual(['Updated inclusion']);
  });

  it('applies an approved-property rate patch without changing omitted room details', async () => {
    const vendor = await makeVendor();
    const { hotel, room } = await makeHotel(vendor.vendor);

    const response = await api()
      .patch(`/api/v1/vendor/rooms/${room._id}`)
      .set(bearer(vendor.token))
      .send({ basePrice: 5400 });

    expect(response.status).toBe(200);
    expect(response.body.data.room).toMatchObject({
      basePrice: 5400,
      roomName: room.roomName,
      maxChildren: room.maxChildren,
      totalRooms: room.totalRooms,
    });
    const stored = await M.Room.findById(room._id);
    expect(stored.basePrice).toBe(5400);
    expect(stored.maxChildren).toBe(room.maxChildren);
    expect(stored.roomName).toBe(room.roomName);
    expect(stored.hotelId).toEqual(hotel._id);
  });

  it('enforces admin-configured minimum and large-change rules for room rates', async () => {
    const admin = await makeAdmin();
    const vendor = await makeVendor();
    const { hotel, room } = await makeHotel(vendor.vendor);
    const { hotel: draftHotel } = await makeHotel(vendor.vendor, { approvalStatus: 'draft' });
    try {
      const config = await api()
        .patch('/api/v1/admin/settings')
        .set(bearer(admin.token))
        .send({ minRoomPrice: 1000, largePriceChangePercent: 20 });
      expect(config.status).toBe(200);

      const belowMinimum = await api()
        .post(`/api/v1/vendor/hotels/${draftHotel._id}/rooms`)
        .set(bearer(vendor.token))
        .send({ roomName: 'Below Minimum', maxAdults: 2, maxGuests: 2, totalRooms: 1, basePrice: 999 });
      expect(belowMinimum.status).toBe(400);

      const invalidCompareAt = await api()
        .post(`/api/v1/vendor/hotels/${draftHotel._id}/rooms`)
        .set(bearer(vendor.token))
        .send({ roomName: 'Invalid Compare', maxAdults: 2, maxGuests: 2, totalRooms: 1, basePrice: 1000, compareAtPrice: 1000 });
      expect(invalidCompareAt.status).toBe(400);

      const exactThreshold = await api()
        .patch(`/api/v1/vendor/rooms/${room._id}`)
        .set(bearer(vendor.token))
        .send({ basePrice: 6000 });
      expect(exactThreshold.status).toBe(200);

      const aboveThreshold = await api()
        .patch(`/api/v1/vendor/rooms/${room._id}`)
        .set(bearer(vendor.token))
        .send({ basePrice: 7201 });
      expect(aboveThreshold.status).toBe(201);
      expect(aboveThreshold.body.data.status).toBe('pending');
      expect((await M.Room.findById(room._id)).basePrice).toBe(6000);
      const request = await M.Hotel.findById(hotel._id).then((record) => record.changeRequests[0]);
      expect(request).toMatchObject({ entityType: 'room', operation: 'update', status: 'pending' });
      expect(request.changes.basePrice).toBe(7201);
    } finally {
      await M.Settings.deleteMany({ key: 'platform' });
      clearSettingsCache();
    }
  });

  it('keeps approved room details unchanged until an admin approves the change request', async () => {
    const admin = await makeAdmin();
    const vendor = await makeVendor();
    const { hotel, room } = await makeHotel(vendor.vendor);

    const submitted = await api()
      .patch(`/api/v1/vendor/rooms/${room._id}`)
      .set(bearer(vendor.token))
      .send({ roomName: 'Renamed Deluxe Room', inclusions: ['Welcome drink'] });
    expect(submitted.status).toBe(201);
    expect((await M.Room.findById(room._id)).roomName).toBe('Deluxe Room');
    const requestId = submitted.body.data.changeRequest._id;

    const reviewed = await api()
      .post(`/api/v1/admin/hotels/${hotel._id}/change-requests/${requestId}/approve`)
      .set(bearer(admin.token))
      .send({});
    expect(reviewed.status).toBe(200);
    expect(await M.Room.findById(room._id)).toMatchObject({
      roomName: 'Renamed Deluxe Room',
      inclusions: ['Welcome drink'],
    });
  });
});
