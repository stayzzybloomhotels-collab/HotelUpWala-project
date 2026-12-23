import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { startApp, stopApp, api, bearer, makeCustomer, makeVendor, makeAdmin, makeHotel, ensureCategory, futureDate, M, PASSWORD } from '../helpers/index.js';

beforeAll(startApp); afterAll(stopApp);
const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 1)]);
const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 2)]);

describe('Vendor onboarding, KYC and approval workflow', () => {
  it('unapproved vendors cannot create properties; KYC -> admin approval unlocks them', async () => {
    const v = await makeVendor({ approved: false });
    const cat = await ensureCategory('Luxury');
    const body = { hotelName: 'Sea Breeze', category: String(cat._id), address: { line1: '12 Beach Rd' }, city: 'Goa', state: 'Goa', starRating: 4 };
    const denied = await api().post('/api/v1/vendor/hotels').set(bearer(v.token)).send(body);
    expect(denied.status).toBe(403); expect(denied.body.error.code).toBe('VENDOR_NOT_APPROVED');

    expect((await api().post('/api/v1/vendor/kyc/submit').set(bearer(v.token))).status).toBe(422);            // incomplete
    expect((await api().put('/api/v1/vendor/kyc/details').set(bearer(v.token)).send({ pan: { nameOnPan: 'Vik Owner', number: 'ABCDE1234F' }, bank: { accountHolderName: 'Vik Owner', accountNumber: '123456789012', ifsc: 'HDFC0001234', bankName: 'HDFC' } })).status).toBe(200);
    for (const t of ['pan_card', 'address_proof', 'cancelled_cheque']) {
      const up = await api().post('/api/v1/vendor/kyc/documents').set(bearer(v.token)).field('type', t).attach('document', t === 'pan_card' ? png : jpg, { filename: `${t}.${t === 'pan_card' ? 'png' : 'jpg'}`, contentType: t === 'pan_card' ? 'image/png' : 'image/jpeg' });
      expect(up.status).toBe(201);
      expect(JSON.stringify(up.body)).not.toMatch(/"url"|publicId/);                                           // document locations never exposed
    }
    // upload validation: wrong magic bytes / wrong type
    const fake = await api().post('/api/v1/vendor/kyc/documents').set(bearer(v.token)).field('type', 'other').attach('document', Buffer.from('<?php echo 1;'), { filename: 'x.png', contentType: 'image/png' });
    expect(fake.status).toBe(400); expect(fake.body.error.code).toBe('INVALID_FILE_CONTENT');
    const exe = await api().post('/api/v1/vendor/kyc/documents').set(bearer(v.token)).field('type', 'other').attach('document', Buffer.from('MZ'), { filename: 'x.exe', contentType: 'application/x-msdownload' });
    expect(exe.status).toBe(400); expect(exe.body.error.code).toBe('UNSUPPORTED_FILE_TYPE');

    const submit = await api().post('/api/v1/vendor/kyc/submit').set(bearer(v.token));
    expect(submit.status).toBe(200); expect(submit.body.data.approvalStatus).toBe('under_review');
    const prof = await api().get('/api/v1/vendor/profile').set(bearer(v.token));
    expect(JSON.stringify(prof.body)).not.toMatch(/numberEnc|accountNumberEnc|ifscEnc|123456789012|ABCDE1234F/); // sensitive data never leaks
    expect(prof.body.data.bank.accountNumberMasked).toBe('••••9012');
    const stored = await M.Vendor.findById(v.vendor._id);
    expect(stored.bank.accountNumberEnc).toMatch(/^v1:/); expect(stored.bank.accountNumberEnc).not.toContain('123456789012');

    const a = await makeAdmin();
    const lim = await makeAdmin({ isSuperAdmin: false, permissions: ['vendors.view'] });                       // limited admin
    expect((await api().post(`/api/v1/admin/vendors/${v.vendor._id}/approve`).set(bearer(lim.token)).send({})).status).toBe(403);
    expect((await api().get(`/api/v1/admin/vendors/${v.vendor._id}/bank`).set(bearer(lim.token))).status).toBe(403);
    expect((await api().post(`/api/v1/admin/vendors/${v.vendor._id}/approve`).set(bearer(a.token)).send({})).status).toBe(422); // KYC not verified yet
    expect((await api().patch(`/api/v1/admin/vendors/${v.vendor._id}/kyc`).set(bearer(a.token)).send({ status: 'verified' })).status).toBe(200);
    const ok = await api().post(`/api/v1/admin/vendors/${v.vendor._id}/approve`).set(bearer(a.token)).send({});
    expect(ok.status).toBe(200); expect(ok.body.data.approvalStatus).toBe('approved');
    const bank = await api().get(`/api/v1/admin/vendors/${v.vendor._id}/bank`).set(bearer(a.token));
    expect(bank.body.data.accountNumber).toBe('123456789012');
    expect(await M.AuditLog.countDocuments({ action: { $in: ['vendor.approve', 'vendor.bank.view'] } })).toBe(2);

    const created = await api().post('/api/v1/vendor/hotels').set(bearer(v.token)).send(body);
    expect(created.status).toBe(201); expect(created.body.data.approvalStatus).toBe('draft');
  });
});

describe('Property approval workflow and public visibility', () => {
  it('publishes live hotels and active city pages in the sitemap, refreshing after visibility changes', async () => {
    const vendor = await makeVendor();
    const { hotel: live } = await makeHotel(vendor.vendor, { city: 'Sitemap City', days: 0 });
    const { hotel: pending } = await makeHotel(vendor.vendor, { city: 'Sitemap City', approvalStatus: 'pending', days: 0 });
    const { hotel: rejected } = await makeHotel(vendor.vendor, { city: 'Sitemap City', approvalStatus: 'rejected', days: 0 });
    const { hotel: hidden } = await makeHotel(vendor.vendor, { city: 'Sitemap City', extra: { publiclyVisible: false }, days: 0 });
    const { hotel: inactive } = await makeHotel(vendor.vendor, { city: 'Sitemap City', extra: { isActive: false }, days: 0 });
    const { hotel: deleted } = await makeHotel(vendor.vendor, { city: 'Sitemap City', extra: { deletedAt: new Date() }, days: 0 });
    const { hotel: unapprovedVendorHotel } = await makeHotel(vendor.vendor, { city: 'Sitemap City', extra: { vendorActive: false }, days: 0 });
    await M.City.create({ name: 'Sitemap City', key: 'sitemap city', active: true });

    const sitemap = await api().get('/api/v1/sitemap.xml');
    expect(sitemap.status).toBe(200);
    expect(sitemap.headers['content-type']).toContain('application/xml');
    expect(sitemap.text).toContain('<urlset');
    expect(sitemap.text).toContain('https://www.hotelupwala.com/hotels?city=sitemap%20city');
    expect(sitemap.text).toContain(`/hotels/${live.slug}`);
    for (const hotel of [pending, rejected, hidden, inactive, deleted, unapprovedVendorHotel]) {
      expect(sitemap.text).not.toContain(`/hotels/${hotel.slug}`);
    }

    await M.Hotel.updateOne({ _id: live._id }, { $set: { publiclyVisible: false } });
    const refreshed = await api().get('/api/v1/sitemap.xml');
    expect(refreshed.text).not.toContain(`/hotels/${live.slug}`);

    const robots = await api().get('/api/v1/robots.txt');
    expect(robots.status).toBe(200);
    expect(robots.headers['content-type']).toContain('text/plain');
    expect(robots.text).toContain('Disallow: /admin/');
    expect(robots.text).toContain('Sitemap: https://www.hotelupwala.com/sitemap.xml');
  });

  it('only approved + active hotels of approved vendors are customer-visible', async () => {
    const v = await makeVendor(); const a = await makeAdmin();
    const { hotel: draft } = await makeHotel(v.vendor, { approvalStatus: 'draft', city: 'Visibleville' });
    const { hotel: pending } = await makeHotel(v.vendor, { approvalStatus: 'pending', city: 'Visibleville' });
    const { hotel: live } = await makeHotel(v.vendor, { city: 'Visibleville' });
    const search = await api().get('/api/v1/hotels?city=visibleville');
    expect(search.body.data.map((h) => h.id)).toEqual([String(live._id)]);
    expect((await api().get(`/api/v1/hotels/${draft._id}`)).status).toBe(404);
    expect((await api().get(`/api/v1/hotels/${pending.slug}`)).status).toBe(404);
    expect((await api().get(`/api/v1/hotels/${live.slug}`)).status).toBe(200);

    expect((await api().post(`/api/v1/admin/hotels/${pending._id}/reject`).set(bearer(a.token)).send({ reason: 'x' })).status).toBe(400); // reason too short
    const appr = await api().post(`/api/v1/admin/hotels/${pending._id}/approve`).set(bearer(a.token));
    expect(appr.status).toBe(200);
    expect((await api().get('/api/v1/hotels?city=visibleville')).body.meta.total).toBe(2);
    expect((await api().post(`/api/v1/admin/hotels/${pending._id}/approve`).set(bearer(a.token))).status).toBe(409);  // invalid transition

    // suspending the vendor hides every one of its hotels; reactivating brings them back
    await api().post(`/api/v1/admin/vendors/${v.vendor._id}/suspend`).set(bearer(a.token)).send({ reason: 'Policy breach investigation' });
    expect((await api().get('/api/v1/hotels?city=visibleville')).body.meta.total).toBe(0);
    await api().post(`/api/v1/admin/vendors/${v.vendor._id}/reactivate`).set(bearer(a.token));
    expect((await api().get('/api/v1/hotels?city=visibleville')).body.meta.total).toBe(2);
    // admin suspends a hotel
    await api().post(`/api/v1/admin/hotels/${live._id}/suspend`).set(bearer(a.token)).send({ reason: 'Safety complaint' });
    expect((await api().get('/api/v1/hotels?city=visibleville')).body.meta.total).toBe(1);
  });
  it('admin visibility and featured ordering control public homepage eligibility', async () => {
    const vendor = await makeVendor();
    const admin = await makeAdmin();
    const { hotel: first } = await makeHotel(vendor.vendor, { city: 'Homepage Order' });
    const { hotel: second } = await makeHotel(vendor.vendor, { city: 'Homepage Order' });
    const { hotel: pending } = await makeHotel(vendor.vendor, { city: 'Homepage Order', approvalStatus: 'pending' });

    expect((await api().patch(`/api/v1/admin/hotels/${pending._id}/featured`).set(bearer(admin.token)).send({ featured: true, order: 0 })).status).toBe(409);
    expect((await api().patch(`/api/v1/admin/hotels/${first._id}/featured`).set(bearer(admin.token)).send({ featured: true, order: 20 })).status).toBe(200);
    expect((await api().patch(`/api/v1/admin/hotels/${second._id}/featured`).set(bearer(admin.token)).send({ featured: true, order: 5 })).body.data.featuredOrder).toBe(5);

    const homepage = await api().get('/api/v1/public/home');
    const featuredIds = homepage.body.data.featuredHotels.map((hotel) => hotel.id);
    expect(featuredIds.indexOf(String(second._id))).toBeLessThan(featuredIds.indexOf(String(first._id)));

    expect((await api().patch(`/api/v1/admin/hotels/${second._id}/visibility`).set(bearer(admin.token)).send({ visible: false })).status).toBe(200);
    const afterHide = await api().get('/api/v1/public/home');
    expect(afterHide.body.data.featuredHotels.some((hotel) => hotel.id === String(second._id))).toBe(false);
    expect((await api().get('/api/v1/hotels?city=homepage%20order')).body.data.some((hotel) => hotel.id === String(second._id))).toBe(false);
    expect((await api().patch(`/api/v1/admin/hotels/${second._id}/featured`).set(bearer(admin.token)).send({ featured: true })).status).toBe(409);
  });
  it('public responses never expose private contact data, KYC or vendor contacts', async () => {
    const v = await makeVendor();
    const { hotel } = await makeHotel(v.vendor, { city: 'Privacyville', extra: { contact: { phone: '9999999999', email: 'secret@owner.com' } } });
    const r = await api().get(`/api/v1/hotels/${hotel._id}`);
    const s = JSON.stringify(r.body);
    expect(s).not.toMatch(/secret@owner|9999999999|businessEmail|businessMobile|kyc|"bank"|"pan"|vendorId|reviewFlag|"seed"/i);
    expect(r.body.data.managedBy.businessName).toBeTruthy();
    const list = await api().get('/api/v1/hotels?city=privacyville');
    expect(JSON.stringify(list.body)).not.toMatch(/secret@owner|businessEmail/);
  });
  it('vendor submit-for-approval validates completeness, then admin approves', async () => {
    const v = await makeVendor(); const a = await makeAdmin();
    const cat = await ensureCategory('Luxury');
    const h = (await api().post('/api/v1/vendor/hotels').set(bearer(v.token)).send({ hotelName: 'Lakeview Inn', category: String(cat._id), address: { line1: '5 Lake Rd' }, city: 'Udaipur', state: 'Rajasthan', starRating: 4, description: 'A very comfortable lakeside property with great views and warm hospitality for families.', latitude: 24.5, longitude: 73.7 })).body.data;
    const early = await api().post(`/api/v1/vendor/hotels/${h._id}/submit`).set(bearer(v.token));
    expect(early.status).toBe(422); expect(early.body.error.details.missing.length).toBe(2);        // images + room
    for (let i = 0; i < 3; i += 1) await api().post(`/api/v1/vendor/hotels/${h._id}/images`).set(bearer(v.token)).attach('images', i % 2 ? png : jpg, { filename: `a${i}.${i % 2 ? 'png' : 'jpg'}`, contentType: i % 2 ? 'image/png' : 'image/jpeg' });
    const room = await api().post(`/api/v1/vendor/hotels/${h._id}/rooms`).set(bearer(v.token)).send({ roomName: 'Lake Room', maxAdults: 2, maxGuests: 3, totalRooms: 4, basePrice: 4500 });
    expect(room.status).toBe(201);
    expect((await M.RoomInventory.countDocuments({ roomId: room.body.data._id }))).toBeGreaterThan(360);   // 365-day calendar generated
    expect((await M.Hotel.findById(h._id)).startingPrice).toBe(4500);
    const sub = await api().post(`/api/v1/vendor/hotels/${h._id}/submit`).set(bearer(v.token));
    expect(sub.status).toBe(200); expect(sub.body.data.approvalStatus).toBe('pending');
    const rej = await api().post(`/api/v1/admin/hotels/${h._id}/reject`).set(bearer(a.token)).send({ reason: 'Photos are too blurry' });
    expect(rej.status).toBe(200);
    const seen = await api().get(`/api/v1/vendor/hotels/${h._id}`).set(bearer(v.token));
    expect(seen.body.data.approval.rejectionReason).toBe('Photos are too blurry');                   // vendor sees the reason
    expect((await api().post(`/api/v1/vendor/hotels/${h._id}/submit`).set(bearer(v.token))).status).toBe(200); // resubmit allowed after rejection
  });
});

describe('Vendor object-level authorisation (Vendor A vs Vendor B)', () => {
  it('Vendor A cannot read, edit, delete or add rooms to Vendor B hotels; cannot call admin/customer APIs', async () => {
    const A = await makeVendor(); const B = await makeVendor();
    const { hotel: hb, room: rb } = await makeHotel(B.vendor, { city: 'Bville' });
    for (const [m, url, body] of [
      ['get', `/api/v1/vendor/hotels/${hb._id}`], ['patch', `/api/v1/vendor/hotels/${hb._id}`, { hotelName: 'Hijacked' }], ['delete', `/api/v1/vendor/hotels/${hb._id}`],
      ['get', `/api/v1/vendor/hotels/${hb._id}/rooms`], ['post', `/api/v1/vendor/hotels/${hb._id}/rooms`, { roomName: 'Evil', maxAdults: 1, maxGuests: 1, totalRooms: 1, basePrice: 1 }],
      ['get', `/api/v1/vendor/rooms/${rb._id}`], ['patch', `/api/v1/vendor/rooms/${rb._id}`, { basePrice: 1 }], ['delete', `/api/v1/vendor/rooms/${rb._id}`],
      ['post', `/api/v1/vendor/hotels/${hb._id}/submit`],
    ]) {
      const r = await api()[m](url).set(bearer(A.token)).send(body);
      expect(r.status, `${m} ${url}`).toBe(404);                                                    // existence is not even leaked
    }
    expect((await M.Hotel.findById(hb._id)).hotelName).toBe(hb.hotelName);
    expect((await M.Room.findById(rb._id)).basePrice).toBe(rb.basePrice);
    // a vendorId smuggled in the body is ignored/rejected
    const cat = await ensureCategory('Luxury');
    const smuggle = await api().post('/api/v1/vendor/hotels').set(bearer(A.token)).send({ hotelName: 'Smuggle', category: String(cat._id), address: { line1: 'abc road' }, city: 'X City', state: 'S', starRating: 3, vendorId: String(B.vendor._id) });
    expect(smuggle.status).toBe(400);                                                               // .strict() schema rejects unknown keys
    const lst = await api().get('/api/v1/vendor/hotels').set(bearer(A.token));
    expect(lst.body.data.find((h) => String(h._id) === String(hb._id))).toBeUndefined();
    // cross-role
    expect((await api().get('/api/v1/admin/vendors').set(bearer(A.token))).status).toBe(403);
    expect((await api().get('/api/v1/admin/hotels').set(bearer(A.token))).status).toBe(403);
    const C = await makeCustomer();
    expect((await api().get('/api/v1/vendor/hotels').set(bearer(C.token))).status).toBe(403);
    expect((await api().get('/api/v1/admin/hotels').set(bearer(C.token))).status).toBe(403);
    expect((await api().get('/api/v1/vendor/hotels')).status).toBe(401);
  });
});

describe('Public search, filters, sorting, pagination', () => {
  it('filters by city/price/stars/amenities/category and handles unknown values safely', async () => {
    const v = await makeVendor();
    const wifi = await M.Amenity.create({ name: 'Wi-Fi', slug: 'wi-fi', filterable: true });
    const pool = await M.Amenity.create({ name: 'Pool', slug: 'pool', filterable: true });
    const cheap = await makeHotel(v.vendor, { city: 'Searchton', basePrice: 2000, extra: { starRating: 3, amenities: [wifi._id], averageRating: 7.5 } });
    const mid = await makeHotel(v.vendor, { city: 'Searchton', basePrice: 6000, extra: { starRating: 4, amenities: [wifi._id, pool._id], averageRating: 8.8, coupleFriendly: true } });
    const top = await makeHotel(v.vendor, { city: 'Searchton', basePrice: 15000, extra: { starRating: 5, amenities: [wifi._id, pool._id], averageRating: 9.4, featured: true } });
    const get = (qs) => api().get(`/api/v1/hotels?city=searchton&${qs}`);
    expect((await get('')).body.meta.total).toBe(3);
    expect((await get('sort=price_asc')).body.data.map((h) => h.id)).toEqual([cheap, mid, top].map((x) => String(x.hotel._id)));
    expect((await get('sort=price_desc')).body.data[0].id).toBe(String(top.hotel._id));
    expect((await get('minPrice=3000&maxPrice=10000')).body.data.map((h) => h.id)).toEqual([String(mid.hotel._id)]);
    expect((await get('stars=3,5')).body.meta.total).toBe(2);
    expect((await get('amenities=pool')).body.meta.total).toBe(2);
    expect((await get('amenities=pool,wi-fi')).body.meta.total).toBe(2);
    expect((await get('amenities=nonexistent')).body.meta.total).toBe(0);
    expect((await get('minRating=9')).body.data.length).toBe(1);
    expect((await get('coupleFriendly=true')).body.meta.total).toBe(1);
    expect((await get('freeCancellation=true')).body.meta.total).toBe(3);
    expect((await get('category=no-such-category')).body.meta.total).toBe(0);                     // never "everything" for unknown filters
    const p1 = await get('limit=2&page=1'); const p2 = await get('limit=2&page=2');
    expect(p1.body.data.length).toBe(2); expect(p2.body.data.length).toBe(1); expect(p1.body.meta.totalPages).toBe(2);
    expect((await api().get('/api/v1/hotels?city=nowhere-land')).body.meta.total).toBe(0);         // unknown city => empty (not all hotels)
    expect((await api().get('/api/v1/hotels?q=' + encodeURIComponent('.*'))).body.meta.total).toBe(0); // regex metacharacters are escaped
    expect((await api().get('/api/v1/hotels?limit=9999')).status).toBe(400);
    expect((await api().get('/api/v1/hotels?checkIn=' + futureDate(5))).status).toBe(400);         // need both dates
    expect((await api().get('/api/v1/hotels?city[$ne]=x')).status).toBe(400);                      // operator injection rejected
  });
  it('category tiles driven by "match" rules never lead to empty pages (static-site defect fixed)', async () => {
    const v = await makeVendor();
    await M.Category.create({ name: 'Couple Friendly', slug: 'couple-friendly', match: { field: 'coupleFriendly', value: 'true' } });
    await makeHotel(v.vendor, { city: 'Lovetown', extra: { coupleFriendly: true } });
    expect((await api().get('/api/v1/hotels?category=couple-friendly&city=lovetown')).body.meta.total).toBe(1);
    const cats = (await api().get('/api/v1/public/categories')).body.data;
    expect(cats.find((c) => c.slug === 'couple-friendly').hotels).toBeGreaterThanOrEqual(1);
  });
  it('date-filtered search excludes rooms that cannot accommodate the requested number of children', async () => {
    const v = await makeVendor();
    const { hotel } = await makeHotel(v.vendor, {
      city: 'Childsearch',
      roomOver: { maxChildren: 0, maxGuests: 3 },
    });
    const query = `city=childsearch&checkIn=${futureDate(10)}&checkOut=${futureDate(12)}&adults=2&children=1`;
    const result = await api().get(`/api/v1/hotels?${query}`);
    expect(result.status).toBe(200);
    expect(result.body.meta.total).toBe(0);
    expect(result.body.data.some((item) => item.id === String(hotel._id))).toBe(false);
  });
  it('validates room-wise guest counts and keeps aggregate search totals consistent', async () => {
    const vendor = await makeVendor();
    await makeHotel(vendor.vendor, { city: 'Roomwise Search' });
    const guests = [{ adults: 2, children: 1 }, { adults: 2, children: 0 }];
    const query = new URLSearchParams({
      city: 'roomwise search',
      rooms: '2',
      adults: '4',
      children: '1',
      roomGuests: JSON.stringify(guests),
    });
    expect((await api().get(`/api/v1/hotels?${query}`)).body.meta.total).toBe(1);

    for (const invalid of [
      'rooms=3',
      'rooms=1&adults=4',
      'rooms=1&adults=3&children=1',
      'rooms=1&adults=2&children=2',
      `rooms=2&adults=4&children=0&roomGuests=${encodeURIComponent(JSON.stringify(guests))}`,
      `rooms=2&adults=4&children=1&roomGuests=${encodeURIComponent(JSON.stringify([{ adults: 3, children: 1 }, { adults: 1, children: 0 }]))}`,
    ]) {
      expect((await api().get(`/api/v1/hotels?${invalid}`)).status).toBe(400);
    }
  });
});
