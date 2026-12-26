import mongoose from "mongoose";
import { fileURLToPath } from "node:url";
import env from "../config/env.js";
import logger from "../config/logger.js";
import { connectDB, disconnectDB } from "../config/db.js";
import * as M from "../models/index.js";
import {
  ROLES,
  PERMISSIONS,
  CANCELLATION_PRESETS,
} from "../constants/index.js";
import { slugify } from "../utils/slug.js";
import { addDays, todayIST } from "../utils/dates.js";
import { ensureInventory } from "../modules/inventory/services/inventory.service.js";
import { SEED_CONFIG } from "./seed.config.js";
import * as D from "./data/catalog.js";

const DEMO_DOMAIN = "demo.hotelupwala.test";

/**
 * Seeds DEVELOPMENT/DEMO data from the static site's data.js. Never runs in production.
 * Idempotent: documents are upserted by natural key, so running it twice does not duplicate anything.
 */
export async function runSeed({
  reset = false,
  allPending = false,
  inventoryDays = SEED_CONFIG.inventoryDays,
  password,
} = {}) {
  if (env.isProd)
    throw new Error("Refusing to seed demo data when NODE_ENV=production");
  const demoPassword =
    password || process.env.SEED_DEMO_PASSWORD || "Demo@12345";
  if (reset) {
    logger.warn(`Dropping database "${mongoose.connection.name}"`);
    await mongoose.connection.dropDatabase();
  }
  for (const m of Object.values(M))
    if (m?.modelName) {
      await m.createCollection().catch(() => {});
      await m.syncIndexes();
    }

  const summary = {};
  await M.Settings.updateOne(
    { key: "platform" },
    {
      $setOnInsert: {
        key: "platform",
        contact: {
          phone: "0120-000 0000",
          email: "support@hotelupwala.com",
          address: "Demo Office, New Delhi",
        },
      },
    },
    { upsert: true },
  );

  // ---- master data ----
  const cityDocs = {};
  for (const [i, c] of D.CITIES.entries()) {
    cityDocs[c.name] = await M.City.findOneAndUpdate(
      { key: c.name.toLowerCase() },
      {
        $set: {
          name: c.name,
          state: c.state,
          popular: c.popular,
          order: i,
          active: true,
          image: {
            url: `https://picsum.photos/seed/city-${slugify(c.name)}/600/400`,
          },
        },
      },
      { upsert: true, returnDocument: "after" },
    );
  }
  const catDocs = {};
  for (const [i, c] of D.CATEGORIES.entries()) {
    catDocs[c.name] = await M.Category.findOneAndUpdate(
      { slug: slugify(c.name) },
      {
        $set: {
          name: c.name,
          icon: c.icon,
          order: i,
          active: true,
          match: c.match || { field: "category" },
        },
      },
      { upsert: true, returnDocument: "after" },
    );
  }
  const amenDocs = {};
  for (const [i, a] of D.AMENITIES.entries()) {
    amenDocs[a.name] = await M.Amenity.findOneAndUpdate(
      { slug: slugify(a.name) },
      { $set: { ...a, order: i, active: true } },
      { upsert: true, returnDocument: "after" },
    );
  }
  for (const p of D.CMS_PAGES)
    await M.CMSPage.updateOne(
      { slug: p.slug },
      { $setOnInsert: { published: true, ...p } },
      { upsert: true },
    );
  for (const f of D.FAQS)
    await M.Faq.updateOne(
      { question: f.question },
      { $setOnInsert: f },
      { upsert: true },
    );
  const validTill = addDays(todayIST(), 90);
  for (const c of D.COUPONS)
    await M.Coupon.updateOne(
      { code: c.code },
      {
        $setOnInsert: {
          ...c,
          validFrom: todayIST(),
          validTill,
          perUserLimit: 1,
          isPublic: true,
          active: true,
          seed: true,
        },
      },
      { upsert: true },
    );
  summary.masterData = {
    cities: D.CITIES.length,
    categories: D.CATEGORIES.length,
    amenities: D.AMENITIES.length,
    coupons: D.COUPONS.length,
    faqs: D.FAQS.length,
    cmsPages: D.CMS_PAGES.length,
  };

  // ---- demo accounts (development only) ----
  const upsertUser = async (email, data) => {
    let u = await M.User.findOne({ email });
    if (!u)
      u = await M.User.create({
        email,
        password: demoPassword,
        emailVerified: true,
        mobileVerified: true,
        ...data,
      });
    return u;
  };
  const admin = await upsertUser(`admin@${DEMO_DOMAIN}`, {
    name: "Demo Super Admin",
    mobile: "9000000001",
    role: ROLES.ADMIN,
    isSuperAdmin: true,
    permissions: [...PERMISSIONS],
  });
  const customer = await upsertUser(`customer@${DEMO_DOMAIN}`, {
    name: "Demo Customer",
    mobile: "9000000101",
    role: ROLES.CUSTOMER,
  });
  const reviewers = {};
  for (const [i, [name]] of D.REVIEW_POOL.entries()) {
    reviewers[name] = await upsertUser(
      `${slugify(name).replace(/-/g, ".")}@${DEMO_DOMAIN}`,
      {
        name,
        mobile: `90000002${String(i + 1).padStart(2, "0")}`,
        role: ROLES.CUSTOMER,
      },
    );
  }

  // ---- vendors ----
  const vendorDocs = {};
  for (const [i, v] of D.VENDORS.entries()) {
    const user = await upsertUser(`vendor${i + 1}@${DEMO_DOMAIN}`, {
      name: `${v.businessName} (owner)`,
      mobile: `90000000${String(11 + i)}`,
      role: ROLES.VENDOR,
    });
    const approval = allPending
      ? "pending"
      : SEED_CONFIG.vendorApproval[v.key] || "pending";
    vendorDocs[v.key] = await M.Vendor.findOneAndUpdate(
      { userId: user._id },
      {
        $setOnInsert: {
          userId: user._id,
          businessName: v.businessName,
          ownerName: `${v.businessName} Owner`,
          businessEmail: user.email,
          businessMobile: user.mobile,
          businessAddress: { city: v.city, country: "India" },
          about: v.about,
          rating: v.rating,
          approvalStatus: approval,
          kycStatus: approval === "approved" ? "verified" : "not_submitted",
          approvedAt: approval === "approved" ? new Date() : undefined,
          approvedBy: approval === "approved" ? admin._id : undefined,
        },
      },
      { upsert: true, returnDocument: "after" },
    );
  }

  // ---- hotels, rooms, inventory, reviews ----
  const today = todayIST();
  const to = addDays(today, inventoryDays);
  let rooms = 0;
  let inventoryRows = 0;
  let reviews = 0;
  for (const h of D.HOTELS) {
    const vendor = vendorDocs[h.vendorKey];
    const slug = slugify(h.name);
    const approvalStatus = allPending
      ? "pending"
      : SEED_CONFIG.hotelApproval[h.id] || "pending";
    const cityInfo = D.CITIES.find((c) => c.name === h.city);
    let hotel = await M.Hotel.findOne({ slug });
    if (!hotel) {
      const policyType = h.freeCancellation ? "free" : "non_refundable";
      hotel = await M.Hotel.create({
        vendorId: vendor._id,
        hotelName: h.name,
        slug,
        description: h.description,
        highlights: h.highlights,
        category: catDocs[h.category]._id,
        propertyType: h.propertyType,
        address: { line1: h.address },
        city: h.city,
        state: cityInfo.state,
        country: "India",
        latitude: cityInfo.lat,
        longitude: cityInfo.lng, // approximate city-centre coordinates (demo)
        starRating: h.stars,
        images: h.images.map((url, i) => ({
          url,
          storage: "external",
          alt: h.name,
          isPrimary: i === 0,
          order: i,
        })),
        amenities: h.amenities.map((a) => amenDocs[a]._id),
        facilities: ["24x7 front desk", "Complimentary airport assistance"],
        checkInTime: "14:00",
        checkOutTime: "11:00",
        policies: {
          idRequired: true,
          petsAllowed: false,
          smokingAllowed: false,
          other: ["Valid government ID required."],
        },
        cancellationPolicy: {
          type: policyType,
          rules: CANCELLATION_PRESETS[policyType],
          description: h.freeCancellation
            ? "Free cancellation up to 24 hours before check-in"
            : "Non-refundable",
        },
        contact: { phone: "+91 98765 00000", email: vendor.businessEmail },
        coupleFriendly: h.couple,
        instantBooking: true,
        approvalStatus,
        submittedAt: new Date(),
        approvedAt: approvalStatus === "approved" ? new Date() : undefined,
        approvedBy: approvalStatus === "approved" ? admin._id : undefined,
        vendorActive: vendor.approvalStatus === "approved",
        isActive: true,
        averageRating: h.rating,
        totalReviews: h.reviews,
        ratingBase: { rating: h.rating, count: h.reviews },
        featured: h.rating >= 9.0,
        seed: true,
      });
    }
    let minPrice = Infinity;
    for (const t of D.ROOM_TEMPLATES) {
      const listPrice = Math.round((h.price * t.m) / 100) * 100; // original "price"
      const sellPrice = Math.round(listPrice * (1 - h.disc / 100)); // original "disp"
      const roomName = t.name;
      let room = await M.Room.findOne({ hotelId: hotel._id, roomName });
      if (!room) {
        room = await M.Room.create({
          hotelId: hotel._id,
          vendorId: vendor._id,
          roomName,
          bedType: t.bed,
          roomSize: t.size,
          roomDescription: `${t.name} with ${t.bed.toLowerCase()}.`,
          maxAdults: t.guests,
          maxChildren: t.guests > 2 ? 2 : 1,
          maxGuests: t.guests,
          baseOccupancy: 2,
          totalRooms: 2 + ((h.id + Math.round(t.m * 3)) % 6), // the static site's "availability" formula, now a real room count
          basePrice: sellPrice,
          compareAtPrice: listPrice,
          extraGuestPrice: 800,
          mealPlan: t.bf ? "breakfast" : "room_only",
          amenities: ["Air Conditioning", "Wi-Fi"].map((a) => amenDocs[a]._id),
          seed: true,
        });
        rooms += 1;
      }
      minPrice = Math.min(minPrice, room.basePrice);
      inventoryRows += await ensureInventory(room, { from: today, to });
    }
    await M.Hotel.updateOne(
      { _id: hotel._id },
      { $set: { startingPrice: minPrice } },
    );

    for (let i = 0; i < 4; i += 1) {
      const [rName, comment, rating] =
        D.REVIEW_POOL[(i + h.id) % D.REVIEW_POOL.length];
      const exists = await M.Review.findOne({
        hotelId: hotel._id,
        customerId: reviewers[rName]._id,
        seed: true,
      });
      if (!exists) {
        await M.Review.create({
          hotelId: hotel._id,
          vendorId: vendor._id,
          customerId: reviewers[rName]._id,
          rating,
          comment,
          status: "approved",
          verifiedStay: false,
          seed: true,
        });
        reviews += 1;
      }
    }
  }
  summary.demo = {
    vendors: D.VENDORS.length,
    hotels: D.HOTELS.length,
    newRooms: rooms,
    newInventoryRows: inventoryRows,
    newReviews: reviews,
    inventoryDays,
  };
  summary.hotelApprovals = await M.Hotel.aggregate([
    { $group: { _id: "$approvalStatus", count: { $sum: 1 } } },
  ]);
  summary.accounts = {
    password: process.env.SEED_DEMO_PASSWORD
      ? "(from SEED_DEMO_PASSWORD)"
      : demoPassword,
    admin: `admin@${DEMO_DOMAIN}`,
    customer: `customer@${DEMO_DOMAIN}`,
    vendors: D.VENDORS.map((_, i) => `vendor${i + 1}@${DEMO_DOMAIN}`),
  };
  return summary;
}

const isMain =
  process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const args = process.argv.slice(2);
  try {
    if (env.isProd)
      throw new Error("Refusing to connect the demo seed script to production");
    await connectDB();
    const s = await runSeed({
      reset: args.includes("--reset"),
      allPending: args.includes("--all-pending"),
    });
    console.log(JSON.stringify(s, null, 2));
    console.log(
      "\nDEVELOPMENT demo accounts only - never use these in production.",
    );
  } catch (e) {
    logger.error("Seed failed:", e);
    process.exitCode = 1;
  } finally {
    await disconnectDB();
  }
}