import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { startApp, stopApp, api, bearer, makeVendor, makeHotel, futureDate, M } from '../helpers/index.js';
import { checkAvailability, holdInventory, releaseHold, commitHold, releaseBooked } from '../../src/modules/inventory/services/inventory.service.js';
import { parseDateOnly, eachNight } from '../../src/utils/dates.js';

beforeAll(startApp); afterAll(stopApp);
const nights = (a, b) => eachNight(parseDateOnly(futureDate(a)), parseDateOnly(futureDate(b)));
const inv = (roomId, d) => M.RoomInventory.findOne({ roomId, date: parseDateOnly(futureDate(d)) }).lean();
const invariant = (r) => r.availableRooms === r.totalRooms - r.blockedRooms - r.reservedRooms - r.bookedRooms && [r.availableRooms, r.reservedRooms, r.bookedRooms, r.blockedRooms].every((x) => x >= 0);

describe('Room availability across multiple dates', () => {
  it('requires every night (check-in inclusive, check-out exclusive) to have capacity', async () => {
    const v = await makeVendor(); const { room } = await makeHotel(v.vendor, { totalRooms: 2 });
    const ns = nights(10, 13); // nights 10,11,12 ; 13 is the departure day
    expect((await checkAvailability(room._id, ns, 2)).available).toBe(true);
    await M.RoomInventory.updateOne({ roomId: room._id, date: parseDateOnly(futureDate(12)) }, { $set: { availableRooms: 0, bookedRooms: 2 } }); // last night full
    const a = await checkAvailability(room._id, ns, 1);
    expect(a.available).toBe(false); expect(a.soldOutDates.map((d) => d.toISOString().slice(0, 10))).toEqual([futureDate(12)]);
    expect((await checkAvailability(room._id, nights(10, 12), 1)).available).toBe(true);   // checking out ON the full date is fine
    await M.RoomInventory.updateOne({ roomId: room._id, date: parseDateOnly(futureDate(11)) }, { $set: { status: 'closed' } });
    expect((await checkAvailability(room._id, nights(11, 12), 1)).available).toBe(false);  // stop-sell closes the date
    expect((await checkAvailability(room._id, nights(500, 502), 1)).available).toBe(false); // no inventory row => unavailable
  });
  it('public availability API reports sold-out dates, capacity misfits and the stay total', async () => {
    const v = await makeVendor(); const { hotel, room } = await makeHotel(v.vendor, { totalRooms: 1, basePrice: 3000 });
    await M.RoomInventory.updateOne({ roomId: room._id, date: parseDateOnly(futureDate(21)) }, { $set: { availableRooms: 0, bookedRooms: 1 } });
    const bad = await api().get(`/api/v1/hotels/${hotel._id}/rooms/${room._id}/availability?checkIn=${futureDate(20)}&checkOut=${futureDate(23)}`);
    expect(bad.body.data.available).toBe(false); expect(bad.body.data.soldOutDates).toEqual([futureDate(21)]);
    const ok = await api().get(`/api/v1/hotels/${hotel._id}/rooms/${room._id}/availability?checkIn=${futureDate(30)}&checkOut=${futureDate(32)}`);
    expect(ok.body.data.available).toBe(true); expect(ok.body.data.roomChargesForStay).toBe(6000); expect(ok.body.data.nights).toBe(2);
    const big = await api().get(`/api/v1/hotels/${hotel._id}/rooms/${room._id}/availability?checkIn=${futureDate(30)}&checkOut=${futureDate(32)}&adults=5`);
    expect(big.body.data.available).toBe(false); expect(big.body.data.fitsParty).toBe(false);
    expect((await api().get(`/api/v1/hotels/${hotel._id}/rooms/${room._id}/availability?checkIn=2020-01-01&checkOut=2020-01-03`)).status).toBe(400); // past
    const search = await api().get(`/api/v1/hotels?city=goa&checkIn=${futureDate(20)}&checkOut=${futureDate(23)}`);
    expect(search.body.data.find((h) => h.id === String(hotel._id))).toBeUndefined();          // sold-out hotel absent from dated search
    const search2 = await api().get(`/api/v1/hotels?city=goa&checkIn=${futureDate(30)}&checkOut=${futureDate(32)}`);
    expect(search2.body.data.find((h) => h.id === String(hotel._id)).pricePerNight).toBe(3000);
  });
});

describe('Atomic hold / commit / release - no negative or double-counted inventory', () => {
  it('moves rooms available -> reserved -> booked -> available and keeps the invariant', async () => {
    const v = await makeVendor(); const { room } = await makeHotel(v.vendor, { totalRooms: 3 });
    const ns = nights(5, 8);
    await holdInventory(room._id, ns, 2);
    let r = await inv(room._id, 5); expect([r.availableRooms, r.reservedRooms]).toEqual([1, 2]); expect(invariant(r)).toBe(true);
    await commitHold(room._id, ns, 2);
    r = await inv(room._id, 6); expect([r.availableRooms, r.reservedRooms, r.bookedRooms]).toEqual([1, 0, 2]); expect(invariant(r)).toBe(true);
    await releaseBooked(room._id, ns, 2);
    r = await inv(room._id, 7); expect([r.availableRooms, r.bookedRooms]).toEqual([3, 0]);
    await expect(releaseHold(room._id, ns, 1)).rejects.toThrow();                                // cannot release what was never held
    await expect(holdInventory(room._id, ns, 4)).rejects.toMatchObject({ code: 'ROOM_UNAVAILABLE' }); // cannot oversell
    r = await inv(room._id, 5); expect(r.availableRooms).toBe(3);                                  // failed hold left nothing behind
  });
  it('a failed multi-night hold rolls back the nights it already touched (transaction)', async () => {
    const v = await makeVendor(); const { room } = await makeHotel(v.vendor, { totalRooms: 1 });
    await M.RoomInventory.updateOne({ roomId: room._id, date: parseDateOnly(futureDate(9)) }, { $set: { availableRooms: 0, bookedRooms: 1 } }); // last night full
    const { runInTransaction } = await import('../../src/config/db.js');
    await expect(runInTransaction((session) => holdInventory(room._id, nights(7, 10), 1, { session }))).rejects.toMatchObject({ code: 'ROOM_UNAVAILABLE' });
    for (const d of [7, 8]) { const r = await inv(room._id, d); expect([r.availableRooms, r.reservedRooms]).toEqual([1, 0]); }
    // and the non-transactional (standalone) path compensates by hand
    await expect(holdInventory(room._id, nights(7, 10), 1)).rejects.toMatchObject({ code: 'ROOM_UNAVAILABLE' });
    for (const d of [7, 8]) { const r = await inv(room._id, d); expect([r.availableRooms, r.reservedRooms]).toEqual([1, 0]); }
  });
  it('50 parallel single-room holds on a 3-room type never oversell', async () => {
    const v = await makeVendor(); const { room } = await makeHotel(v.vendor, { totalRooms: 3 });
    const results = await Promise.allSettled(Array.from({ length: 50 }, () => holdInventory(room._id, nights(14, 16), 1)));
    expect(results.filter((r) => r.status === 'fulfilled').length).toBe(3);
    for (const d of [14, 15]) { const r = await inv(room._id, d); expect([r.availableRooms, r.reservedRooms]).toEqual([0, 3]); expect(invariant(r)).toBe(true); }
  });
});

describe('Vendor inventory management: calendar, bulk update, date-wise prices, block/unblock', () => {
  it('updates prices per date/weekday, blocks and unblocks rooms and never drops below booked/reserved', async () => {
    const v = await makeVendor(); const { room } = await makeHotel(v.vendor, { totalRooms: 5, basePrice: 4000 });
    const auth = bearer(v.token);
    const cal = await api().get(`/api/v1/vendor/rooms/${room._id}/calendar?from=${futureDate(1)}&to=${futureDate(7)}`).set(auth);
    expect(cal.status).toBe(200); expect(cal.body.data.length).toBe(7); expect(cal.body.data[0]).toMatchObject({ totalRooms: 5, availableRooms: 5, price: 4000, status: 'open' });

    const price = await api().put(`/api/v1/vendor/rooms/${room._id}/inventory`).set(auth).send({ from: futureDate(1), to: futureDate(14), weekdays: [5, 6], price: 5000 });
    expect(price.status).toBe(200);
    const rows = (await api().get(`/api/v1/vendor/rooms/${room._id}/calendar?from=${futureDate(1)}&to=${futureDate(14)}`).set(auth)).body.data;
    for (const r of rows) expect(r.price).toBe([5, 6].includes(new Date(`${r.date}T00:00:00Z`).getUTCDay()) ? 5000 : 4000);

    // block 2 rooms for three nights -> available drops, invariant holds
    const blk = await api().post(`/api/v1/vendor/rooms/${room._id}/inventory/block`).set(auth).send({ from: futureDate(20), to: futureDate(22), rooms: 2 });
    expect(blk.body.data.updated).toBe(3);
    let r = await inv(room._id, 21); expect([r.blockedRooms, r.availableRooms]).toEqual([2, 3]); expect(invariant(r)).toBe(true);
    // a customer-held room cannot be blocked away
    await holdInventory(room._id, nights(21, 22), 3);
    const over = await api().post(`/api/v1/vendor/rooms/${room._id}/inventory/block`).set(auth).send({ from: futureDate(21), to: futureDate(21), rooms: 4 });
    expect(over.body.data.updated).toBe(0); expect(over.body.data.rejected.length).toBe(1);   // 5 total - 3 reserved = max 2 blockable
    r = await inv(room._id, 21); expect(r.blockedRooms).toBe(2);
    // reducing total below reserved is refused too
    const shrink = await api().put(`/api/v1/vendor/rooms/${room._id}/inventory`).set(auth).send({ from: futureDate(21), to: futureDate(21), totalRooms: 2 });
    expect(shrink.body.data.updated).toBe(0);
    // unblock restores availability
    await api().post(`/api/v1/vendor/rooms/${room._id}/inventory/unblock`).set(auth).send({ from: futureDate(20), to: futureDate(22) });
    r = await inv(room._id, 20); expect([r.blockedRooms, r.availableRooms]).toEqual([0, 5]);
    // stop-sell then re-open
    await api().put(`/api/v1/vendor/rooms/${room._id}/inventory`).set(auth).send({ from: futureDate(30), to: futureDate(31), status: 'closed' });
    expect((await checkAvailability(room._id, nights(30, 32), 1)).available).toBe(false);
    await api().put(`/api/v1/vendor/rooms/${room._id}/inventory`).set(auth).send({ from: futureDate(30), to: futureDate(31), status: 'open' });
    expect((await checkAvailability(room._id, nights(30, 32), 1)).available).toBe(true);
    // validation
    expect((await api().put(`/api/v1/vendor/rooms/${room._id}/inventory`).set(auth).send({ from: '2020-01-01', to: '2020-01-02', price: 1 })).status).toBe(400);   // past
    expect((await api().put(`/api/v1/vendor/rooms/${room._id}/inventory`).set(auth).send({ from: futureDate(5), to: futureDate(4), price: 1 })).status).toBe(400);
    expect((await api().put(`/api/v1/vendor/rooms/${room._id}/inventory`).set(auth).send({ from: futureDate(5), to: futureDate(6), price: -5 })).status).toBe(400);
    expect((await api().put(`/api/v1/vendor/rooms/${room._id}/inventory`).set(auth).send({ from: futureDate(5), to: futureDate(6) })).status).toBe(400);              // nothing to update
    const sum = await api().get(`/api/v1/vendor/hotels/${room.hotelId}/inventory/summary?date=${futureDate(21)}`).set(auth);
    expect(sum.body.data.rooms[0]).toMatchObject({ totalRooms: 5, reservedRooms: 3, bookedRooms: 0, blockedRooms: 0 });
  });
  it("Vendor B cannot touch Vendor A's inventory", async () => {
    const A = await makeVendor(); const B = await makeVendor(); const { room } = await makeHotel(A.vendor);
    const url = `/api/v1/vendor/rooms/${room._id}`;
    expect((await api().get(`${url}/calendar?from=${futureDate(1)}&to=${futureDate(3)}`).set(bearer(B.token))).status).toBe(404);
    expect((await api().put(`${url}/inventory`).set(bearer(B.token)).send({ from: futureDate(1), to: futureDate(2), price: 1 })).status).toBe(404);
    expect((await api().post(`${url}/inventory/block`).set(bearer(B.token)).send({ from: futureDate(1), to: futureDate(2) })).status).toBe(404);
    expect((await inv(room._id, 1)).price).toBe(5000);
  });
  it('rejects below-minimum calendar prices and sends above-threshold changes for review', async () => {
    const v = await makeVendor();
    const { hotel, room } = await makeHotel(v.vendor, { basePrice: 5000 });
    const url = `/api/v1/vendor/rooms/${room._id}/inventory`;
    const auth = bearer(v.token);
    const belowMinimum = await api().put(url).set(auth).send({ from: futureDate(10), to: futureDate(10), price: 0 });
    expect(belowMinimum.status).toBe(400);
    expect(belowMinimum.body.error.code).toBe('PRICE_BELOW_MINIMUM');

    const largeChange = await api().put(url).set(auth).send({ from: futureDate(10), to: futureDate(10), price: 6501 });
    expect(largeChange.status).toBe(200);
    expect(largeChange.body.data.status).toBe('pending');
    expect((await inv(room._id, 10)).price).toBe(5000);
    await api()
      .delete(`/api/v1/vendor/hotels/${hotel._id}/change-requests/${largeChange.body.data.changeRequest._id}`)
      .set(auth)
      .expect(200);

    const withinLimit = await api().put(url).set(auth).send({ from: futureDate(10), to: futureDate(10), price: 6500 });
    expect(withinLimit.status).toBe(200);
    expect((await inv(room._id, 10)).price).toBe(6500);
  });
});
