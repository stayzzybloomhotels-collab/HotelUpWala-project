
export const valueOf = (item) => item?.id || item?._id || "";

export const returnToPath = (location) =>
  location?.pathname
    ? `${location.pathname}${location.search || ""}${location.hash || ""}`
    : "/account";

export const listOf = (response) =>
  Array.isArray(response) ? response : response?.data || [];

export const bookingPath = (booking) => `/bookings/${valueOf(booking)}`;

export const bookingIdFrom = (booking) => valueOf(booking);

export const emptyAddress = {
  label: "",
  line1: "",
  line2: "",
  city: "",
  state: "",
  postalCode: "",
  country: "India",
  isDefault: false,
};

/** Same rule as the API: a 10-digit Indian mobile, optionally written with +91 or 0. */
export const normalizeMobile = (value = "") => {
  const digits = String(value).replace(/\D/g, "");
  const local = digits.length > 10 ? digits.replace(/^(91|0)/, "") : digits;
  return /^[6-9]\d{9}$/.test(local) ? local : "";
};

/** Password rules mirrored from the API so the form can explain them live. */
export const passwordChecks = (value = "") => [
  { id: "length", label: "8 to 72 characters", ok: value.length >= 8 && value.length <= 72 },
  { id: "letter", label: "A letter", ok: /[A-Za-z]/.test(value) },
  { id: "digit", label: "A number", ok: /\d/.test(value) },
];

export const isValidPin = (value = "") => /^\d{6}$/.test(String(value).trim());

export const MAX_SAVED_ADDRESSES = 10;

/** Which profile steps are done, for the overview checklist. */
export const profileSteps = (user, addressCount = 0) => [
  { id: "photo", label: "Add a profile photo", to: "/profile", done: Boolean(user?.profileImage?.url) },
  { id: "email", label: "Verify your email", to: "/verify-account", done: Boolean(user?.emailVerified) },
  { id: "mobile", label: "Verify your mobile number", to: "/verify-account", done: Boolean(user?.mobileVerified) },
  { id: "address", label: "Save an address", to: "/addresses", done: addressCount > 0 },
];