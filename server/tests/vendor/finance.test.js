import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import {
  startApp,
  stopApp,
  api,
  bearer,
  makeCustomer,
  makeVendor,
  makeAdmin,
  makeHotel,
  futureDate,
  M,
} from "../helpers/index.js";
import { stay, book, payAndVerify, invRow } from "../helpers/booking.js";
import { mockGateway } from "../../src/modules/payments/providers/index.js";
import { getBalances } from "../../src/modules/payouts/services/ledger.service.js";
import { releaseSettlements } from "../../src/modules/bookings/services/booking.service.js";
import { encrypt } from "../../src/utils/crypto.js";

beforeAll(startApp);
afterAll(stopApp);
beforeEach(() => mockGateway.reset());

const addBank = (vendor) =>
  M.Vendor.updateOne(
    { _id: vendor._id },
    {
      $set: {
        bank: {
          accountHolderName: "Test Owner",
          accountNumberEnc: encrypt("123456789012"),
          ifscEnc: encrypt("HDFC0001234"),
          accountLast4: "9012",
          bankName: "HDFC",
        },
      },
    },
  );

/** Completed + settled stay so the vendor has withdrawable funds. */
async function earn(v, { price = 20000, day = 0 } = {}) {
  const c = await makeCustomer();
  const { hotel, room } = await makeHotel(v.vendor, {
    basePrice: price,
    totalRooms: 5,
    extra: { checkInTime: "00:00" },
  });
  const b = await book(
    c,
    stay(hotel, room, {
      checkIn: futureDate(day),
      checkOut: futureDate(day + 1),
    }),
  );
  await payAndVerify(c, b);
  const id = b.body.data.booking.id;
  await api()
    .post(`/api/v1/vendor/bookings/${id}/check-in`)
    .set(bearer(v.token));
  await api()
    .post(`/api/v1/vendor/bookings/${id}/check-out`)
    .set(bearer(v.token));
  await M.Booking.updateOne(
    { _id: id },
    { $set: { completedAt: new Date(Date.now() - 3 * 86400000) } },
  );
  await releaseSettlements();
  return { id, hotel, room, c };
}

describe("Commission calculation and booking-wise snapshot", () => {
  it("default 15%: ₹20,000 room -> commission on the room value, snapshot stored on the booking and in Commission", async () => {
    const v = await makeVendor();
    const { id } = await earn(v, { price: 20000 });
    const b = await M.Booking.findById(id);
    const cm = await M.Commission.findOne({ bookingId: id });
    expect(b.commissionSnapshot).toMatchObject({
      percent: 15,
      source: "platform_default",
      base: 20000,
      amount: 3000,
      vendorNet: 17000,
    });
    expect(cm).toMatchObject({ amount: 3000, vendorNet: 17000, percent: 15 });
    const bal = await getBalances(v.vendor._id);
    expect(bal.availableBalance).toBe(17000);
    expect(bal.grossBookingValue).toBe(b.totalAmount);
    expect(bal.platformCommission).toBe(3000);
  });
  it("admin changes vendor commission: applies to NEW bookings only, old snapshots untouched; changes are audited and permission-gated", async () => {
    const v = await makeVendor();
    const a = await makeAdmin();
    const limited = await makeAdmin({
      isSuperAdmin: false,
      permissions: ["vendors.view"],
    });
    const old = await earn(v, { price: 10000 });
    expect(
      (
        await api()
          .patch(`/api/v1/admin/vendors/${v.vendor._id}/commission`)
          .set(bearer(limited.token))
          .send({ mode: "custom", percent: 5 })
      ).status,
    ).toBe(403);
    expect(
      (
        await api()
          .patch(`/api/v1/admin/vendors/${v.vendor._id}/commission`)
          .set(bearer(a.token))
          .send({ mode: "custom" })
      ).status,
    ).toBe(400);
    expect(
      (
        await api()
          .patch(`/api/v1/admin/vendors/${v.vendor._id}/commission`)
          .set(bearer(a.token))
          .send({ mode: "custom", percent: 101 })
      ).status,
    ).toBe(400);
    expect(
      (
        await api()
          .patch(`/api/v1/admin/vendors/${v.vendor._id}/commission`)
          .set(bearer(a.token))
          .send({ mode: "custom", percent: 20 })
      ).status,
    ).toBe(200);
    const fresh = await earn(v, { price: 10000, day: 3 });
    expect(
      (await M.Booking.findById(fresh.id)).commissionSnapshot,
    ).toMatchObject({
      percent: 20,
      source: "vendor_custom",
      amount: 2000,
      vendorNet: 8000,
    });
    expect((await M.Booking.findById(old.id)).commissionSnapshot.percent).toBe(
      15,
    ); // history is immutable
    // platform default change also only affects future bookings
    expect(
      (
        await api()
          .patch("/api/v1/admin/finance/commission")
          .set(bearer(a.token))
          .send({ percent: 12 })
      ).status,
    ).toBe(200);
    expect(
      await M.AuditLog.countDocuments({
        action: { $in: ["vendor.commission.set", "commission.default.set"] },
      }),
    ).toBe(2);
    await api()
      .patch(`/api/v1/admin/vendors/${v.vendor._id}/commission`)
      .set(bearer(a.token))
      .send({ mode: "default" });
    const v2 = await makeVendor();
    const third = await earn(v2, { price: 10000 });
    expect(
      (await M.Booking.findById(third.id)).commissionSnapshot.percent,
    ).toBe(12);
    await api()
      .patch("/api/v1/admin/finance/commission")
      .set(bearer(a.token))
      .send({ percent: 15 });
  });
  it("vendor-funded coupons reduce the commission base; platform-funded coupons do not", async () => {
    const v = await makeVendor();
    const c = await makeCustomer();
    const c2 = await makeCustomer();
    const { hotel, room } = await makeHotel(v.vendor, {
      basePrice: 10000,
      totalRooms: 5,
    });
    await M.Coupon.create([
      {
        code: "PLAT10",
        discountType: "percentage",
        value: 10,
        fundedBy: "platform",
      },
      {
        code: "VEND10",
        discountType: "percentage",
        value: 10,
        fundedBy: "vendor",
      },
    ]);
    const a = await book(
      c,
      stay(hotel, room, {
        checkIn: futureDate(10),
        checkOut: futureDate(11),
        couponCode: "PLAT10",
      }),
    );
    const b = await book(
      c2,
      stay(hotel, room, {
        checkIn: futureDate(10),
        checkOut: futureDate(11),
        couponCode: "VEND10",
      }),
    );
    const sa = (await M.Booking.findById(a.body.data.booking.id))
      .commissionSnapshot;
    const sb = (await M.Booking.findById(b.body.data.booking.id))
      .commissionSnapshot;
    expect(sa).toMatchObject({ base: 10000, amount: 1500, vendorNet: 8500 });
    expect(sb).toMatchObject({ base: 9000, amount: 1350, vendorNet: 7650 });
  });
});

describe("Vendor ledger is append-only and balances are derived", () => {
  it("ledger entries cannot be updated or deleted; duplicate entry keys are rejected", async () => {
    const v = await makeVendor();
    await earn(v);
    const e = await M.VendorLedger.findOne({ vendorId: v.vendor._id });
    await expect(
      M.VendorLedger.updateOne(
        { _id: e._id },
        { $set: { pendingDelta: 999999 } },
      ),
    ).rejects.toThrow(/immutable/);
    await expect(M.VendorLedger.deleteOne({ _id: e._id })).rejects.toThrow(
      /immutable/,
    );
    await expect(
      M.VendorLedger.findOneAndUpdate(
        { _id: e._id },
        { $set: { availableDelta: 1 } },
      ),
    ).rejects.toThrow(/immutable/);
    e.pendingDelta = 1;
    await expect(e.save()).rejects.toThrow(/immutable/);
    await expect(
      M.VendorLedger.create({
        vendorId: v.vendor._id,
        type: "adjustment",
        entryKey: e.entryKey,
        availableDelta: 1,
      }),
    ).rejects.toThrow(/duplicate|E11000/i);
    await expect(M.AuditLog.deleteMany({})).rejects.toThrow(/immutable/);
  });
  it("vendor API shows balances, transactions, CSV statement with running balance; forged balances in requests are ignored", async () => {
    const v = await makeVendor();
    await earn(v, { price: 10000 });
    const s = await api()
      .get("/api/v1/vendor/finance/summary")
      .set(bearer(v.token));
    expect(s.body.data).toMatchObject({
      availableBalance: 8500,
      pendingSettlement: 0,
      paidOut: 0,
      platformCommission: 1500,
      payoutsInProcess: 0,
      totalNetEarnings: 8500,
    });
    const t = await api()
      .get("/api/v1/vendor/finance/transactions")
      .set(bearer(v.token));
    expect(t.body.data.map((x) => x.type).sort()).toEqual([
      "booking_credit",
      "booking_release",
    ]);
    const csv = await api()
      .get("/api/v1/vendor/finance/statement?format=csv")
      .set(bearer(v.token));
    expect(csv.headers["content-type"]).toMatch(/text\/csv/);
    expect(csv.text).toMatch(/Available balance/);
    expect(csv.text.trim().split("\r\n").length).toBe(3);
    const json = await api()
      .get("/api/v1/vendor/finance/statement")
      .set(bearer(v.token));
    expect(json.body.data.closingAvailableBalance).toBe(8500);
  });
});

describe("Payout workflow: request, approve, pay, reject, fail", () => {
  it("validates balance, minimum, bank details and KYC; serialises concurrent requests (no double withdrawal)", async () => {
    const v = await makeVendor();
    await earn(v, { price: 10000 }); // available 8,500
    const req = (body, who = v) =>
      api()
        .post("/api/v1/vendor/finance/payouts")
        .set(bearer(who.token))
        .send(body);
    expect((await req({ amount: 5000 })).body.error.code).toBe(
      "NO_BANK_DETAILS",
    );
    await addBank(v.vendor);
    expect((await req({ amount: 500 })).body.error.code).toBe("BELOW_MINIMUM");
    expect((await req({ amount: 9000 })).body.error.code).toBe(
      "INSUFFICIENT_BALANCE",
    );
    expect((await req({ amount: -5 })).status).toBe(400);
    expect(
      (
        await req({
          amount: 5000,
          vendorId: String(v.vendor._id),
          availableBalance: 1e9,
        })
      ).status,
    ).toBe(400); // client balances/ids rejected
    const racers = await Promise.all(
      Array.from({ length: 6 }, () => req({ amount: 5000 })),
    );
    expect(racers.filter((r) => r.status === 201).length).toBe(1); // 8,500 can fund only one ₹5,000 request
    expect(
      racers
        .filter((r) => r.status === 422)
        .every((r) => r.body.error.code === "INSUFFICIENT_BALANCE"),
    ).toBe(true);
    const bal = await getBalances(v.vendor._id);
    expect(bal).toMatchObject({
      availableBalance: 3500,
      payoutsInProcess: 5000,
      paidOut: 0,
      totalNetEarnings: 8500,
    });
    const unapproved = await makeVendor({ approved: false });
    expect((await req({ amount: 5000 }, unapproved)).status).toBe(403);
  });
  it("admin approves -> records bank reference -> paid; vendor sees history; ledger records the payout", async () => {
    const v = await makeVendor();
    await earn(v, { price: 10000 });
    await addBank(v.vendor);
    const a = await makeAdmin();
    const limited = await makeAdmin({
      isSuperAdmin: false,
      permissions: ["dashboard.view"],
    });
    const p = (
      await api()
        .post("/api/v1/vendor/finance/payouts")
        .set(bearer(v.token))
        .send({ amount: 6000, note: "Weekly" })
    ).body.data;
    expect(
      (
        await api()
          .post(`/api/v1/admin/payouts/${p._id}/approve`)
          .set(bearer(limited.token))
          .send({})
      ).status,
    ).toBe(403);
    expect(
      (
        await api()
          .post(`/api/v1/admin/payouts/${p._id}/mark-paid`)
          .set(bearer(a.token))
          .send({ paymentReference: "UTR123456789" })
      ).status,
    ).toBe(409); // must be approved first
    expect(
      (
        await api()
          .post(`/api/v1/admin/payouts/${p._id}/approve`)
          .set(bearer(a.token))
          .send({ adminNote: "KYC ok" })
      ).body.data.status,
    ).toBe("approved");
    expect(
      (
        await api()
          .post(`/api/v1/admin/payouts/${p._id}/mark-paid`)
          .set(bearer(a.token))
          .send({ paymentReference: "x" })
      ).status,
    ).toBe(400);
    const paid = await api()
      .post(`/api/v1/admin/payouts/${p._id}/mark-paid`)
      .set(bearer(a.token))
      .send({ paymentReference: "UTR123456789", paymentMode: "bank_transfer" });
    expect(paid.body.data).toMatchObject({
      status: "paid",
      paymentReference: "UTR123456789",
    });
    expect(
      (
        await api()
          .post(`/api/v1/admin/payouts/${p._id}/mark-paid`)
          .set(bearer(a.token))
          .send({ paymentReference: "UTR123456789" })
      ).status,
    ).toBe(409); // not twice
    const bal = await getBalances(v.vendor._id);
    expect(bal).toMatchObject({
      availableBalance: 2500,
      paidOut: 6000,
      payoutsInProcess: 0,
      totalNetEarnings: 8500,
    });
    const hist = await api()
      .get("/api/v1/vendor/finance/payouts")
      .set(bearer(v.token));
    expect(hist.body.data[0]).toMatchObject({ status: "paid", amount: 6000 });
    expect(hist.body.data[0].bankSnapshot.accountLast4).toBe("9012");
    expect(JSON.stringify(hist.body)).not.toMatch(
      /123456789012|accountNumberEnc/,
    );
    const types = (await M.VendorLedger.find({ payoutId: p._id }).lean())
      .map((e) => e.type)
      .sort();
    expect(types).toEqual(["payout_hold", "payout_paid"]);
    expect(
      await M.AuditLog.countDocuments({
        entityId: p._id,
        action: { $in: ["payout.request", "payout.approve", "payout.paid"] },
      }),
    ).toBe(3);
    const detail = await api()
      .get(`/api/v1/admin/payouts/${p._id}`)
      .set(bearer(a.token));
    expect(detail.body.data.vendorBalances.paidOut).toBe(6000);
    const led = await api()
      .get(`/api/v1/admin/vendors/${v.vendor._id}/ledger`)
      .set(bearer(a.token));
    expect(led.body.data.balances.availableBalance).toBe(2500);
  });
  it("rejected, failed and vendor-cancelled payouts return the money to the available balance exactly once", async () => {
    const v = await makeVendor();
    await earn(v, { price: 10000 });
    await addBank(v.vendor);
    const a = await makeAdmin();
    const mk = async (amount) =>
      (
        await api()
          .post("/api/v1/vendor/finance/payouts")
          .set(bearer(v.token))
          .send({ amount })
      ).body.data;
    const p1 = await mk(2000);
    expect((await getBalances(v.vendor._id)).availableBalance).toBe(6500);
    expect(
      (
        await api()
          .post(`/api/v1/admin/payouts/${p1._id}/reject`)
          .set(bearer(a.token))
          .send({ reason: "Bank details mismatch" })
      ).body.data.status,
    ).toBe("rejected");
    expect((await getBalances(v.vendor._id)).availableBalance).toBe(8500);
    expect(
      (
        await api()
          .post(`/api/v1/admin/payouts/${p1._id}/reject`)
          .set(bearer(a.token))
          .send({ reason: "Bank details mismatch" })
      ).status,
    ).toBe(409);
    expect((await getBalances(v.vendor._id)).availableBalance).toBe(8500); // not credited twice
    const p2 = await mk(2000);
    await api()
      .post(`/api/v1/admin/payouts/${p2._id}/approve`)
      .set(bearer(a.token))
      .send({});
    expect(
      (
        await api()
          .post(`/api/v1/admin/payouts/${p2._id}/mark-failed`)
          .set(bearer(a.token))
          .send({ reason: "Account closed at bank" })
      ).body.data.status,
    ).toBe("failed");
    expect((await getBalances(v.vendor._id)).availableBalance).toBe(8500);
    const p3 = await mk(3000);
    expect(
      (
        await api()
          .post(`/api/v1/vendor/finance/payouts/${p3._id}/cancel`)
          .set(bearer(v.token))
      ).body.data.status,
    ).toBe("cancelled");
    expect((await getBalances(v.vendor._id)).availableBalance).toBe(8500);
    expect(
      await M.Notification.countDocuments({
        userId: v.user._id,
        type: { $in: ["payout_rejected", "payout_failed"] },
      }),
    ).toBe(2);
  });
  it("Vendor B cannot see or cancel Vendor A's payouts, ledger or bookings", async () => {
    const A = await makeVendor();
    const B = await makeVendor();
    const { id } = await earn(A, { price: 10000 });
    await addBank(A.vendor);
    const p = (
      await api()
        .post("/api/v1/vendor/finance/payouts")
        .set(bearer(A.token))
        .send({ amount: 2000 })
    ).body.data;
    expect(
      (
        await api()
          .post(`/api/v1/vendor/finance/payouts/${p._id}/cancel`)
          .set(bearer(B.token))
      ).status,
    ).toBe(404);
    expect(
      (await api().get("/api/v1/vendor/finance/payouts").set(bearer(B.token)))
        .body.data.length,
    ).toBe(0);
    expect(
      (
        await api()
          .get("/api/v1/vendor/finance/transactions")
          .set(bearer(B.token))
      ).body.data.length,
    ).toBe(0);
    expect(
      (await api().get("/api/v1/vendor/finance/summary").set(bearer(B.token)))
        .body.data.totalNetEarnings,
    ).toBe(0);
    for (const [m, u] of [
      ["get", `/api/v1/vendor/bookings/${id}`],
      ["post", `/api/v1/vendor/bookings/${id}/accept`],
      ["post", `/api/v1/vendor/bookings/${id}/check-in`],
      ["post", `/api/v1/vendor/bookings/${id}/cancel`],
      ["post", `/api/v1/vendor/bookings/${id}/no-show`],
    ]) {
      expect(
        (
          await api()
            [m](u)
            .set(bearer(B.token))
            .send({ reason: "hack attempt" })
        ).status,
        u,
      ).toBe(404);
    }
    expect(
      (await api().get("/api/v1/vendor/bookings").set(bearer(B.token))).body
        .data.length,
    ).toBe(0);
    expect((await M.Booking.findById(id)).bookingStatus).toBe("completed");
    expect(
      (await api().get("/api/v1/admin/payouts").set(bearer(B.token))).status,
    ).toBe(403); // vendors cannot call admin APIs
    expect(
      (
        await api()
          .post(`/api/v1/admin/payouts/${p._id}/approve`)
          .set(bearer(A.token))
          .send({})
      ).status,
    ).toBe(403);
  });
});

describe("Vendor dashboard statistics", () => {
  it("reports properties, bookings, today arrivals/departures, pending, revenue, availability", async () => {
    const v = await makeVendor();
    const c = await makeCustomer();
    const { hotel, room } = await makeHotel(v.vendor, {
      basePrice: 10000,
      totalRooms: 4,
      extra: { checkInTime: "00:00" },
    });
    const b = await book(
      c,
      stay(hotel, room, { checkIn: futureDate(0), checkOut: futureDate(2) }),
    );
    await payAndVerify(c, b);
    const d = (await api().get("/api/v1/vendor/dashboard").set(bearer(v.token)))
      .body.data;
    expect(d).toMatchObject({
      totalProperties: 1,
      totalRooms: 4,
      totalBookings: 1,
      todaysReservations: 1,
      todaysCheckIns: 1,
      todaysCheckOuts: 0,
      pendingBookings: 0,
      availableRoomsToday: 3,
      totalRoomsToday: 4,
      occupancyRate: 25,
    });
    expect(d.monthlyRevenue.bookings).toBe(1);
    expect(d.monthlyRevenue.grossBookingValue).toBeGreaterThan(20000);
    expect(d.recentBookings.length).toBe(1);
    expect(d.recentBookings[0].guest.primary.name).toBeTruthy();
  });

  it("filters dashboard metrics by an owned property and rejects another vendor's property", async () => {
    const v = await makeVendor();
    const other = await makeVendor();
    const c = await makeCustomer();
    const first = await makeHotel(v.vendor, {
      basePrice: 5000,
      totalRooms: 3,
      extra: { checkInTime: "00:00" },
    });
    const second = await makeHotel(v.vendor, {
      basePrice: 7000,
      totalRooms: 2,
      extra: { checkInTime: "00:00" },
    });
    const otherHotel = await makeHotel(other.vendor, {
      basePrice: 9000,
      totalRooms: 1,
      extra: { checkInTime: "00:00" },
    });
    const booking = await book(
      c,
      stay(first.hotel, first.room, {
        checkIn: futureDate(0),
        checkOut: futureDate(2),
      }),
    );
    await payAndVerify(c, booking);

    const filtered = (
      await api()
        .get(`/api/v1/vendor/dashboard?hotelId=${first.hotel._id}`)
        .set(bearer(v.token))
    ).body.data;
    expect(filtered.totalProperties).toBe(1);
    expect(filtered.totalBookings).toBe(1);
    expect(filtered.propertyPerformance).toHaveLength(1);
    expect(filtered.propertyPerformance[0]).toMatchObject({
      hotelId: String(first.hotel._id),
      roomTypes: 1,
      bookings: 1,
    });
    expect(filtered.monthlyRevenue.bookings).toBe(1);
    expect(filtered.propertyPerformance[0].hotelId).not.toBe(String(second.hotel._id));

    expect(
      (
        await api()
          .get(`/api/v1/vendor/dashboard?hotelId=${otherHotel.hotel._id}`)
          .set(bearer(v.token))
      ).status,
    ).toBe(404);
    expect(
      (
        await api()
          .get("/api/v1/vendor/dashboard?from=2026-12-11&to=2026-12-10")
          .set(bearer(v.token))
      ).status,
    ).toBe(400);
  });

  it("reports vendor-scoped ADR, RevPAR, source and monthly analytics", async () => {
    const v = await makeVendor();
    const c = await makeCustomer();
    const { hotel, room } = await makeHotel(v.vendor, {
      basePrice: 10000,
      totalRooms: 5,
      extra: { checkInTime: "00:00" },
    });
    const b = await book(
      c,
      stay(hotel, room, {
        checkIn: futureDate(0),
        checkOut: futureDate(2),
      }),
    );
    await payAndVerify(c, b);

    const response = await api()
      .get(`/api/v1/vendor/analytics?hotelId=${hotel._id}`)
      .set(bearer(v.token));
    expect(response.status).toBe(200);
    expect(response.body.data.totals).toMatchObject({
      bookings: 1,
      roomRevenue: 20000,
      occupiedRoomNights: 2,
      adr: 10000,
      cancellationRate: 0,
    });
    expect(response.body.data.totals.revpar).toBeGreaterThan(0);
    expect(response.body.data.bookingSources).toBeNull();
    expect(response.body.data.monthlyTrend).toHaveLength(1);
  });
});
