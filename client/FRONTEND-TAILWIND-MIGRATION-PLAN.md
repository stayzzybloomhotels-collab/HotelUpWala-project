# Frontend Tailwind CSS Migration Plan

## Objective and constraints

Make Tailwind CSS the primary styling system across the customer marketplace, vendor portal, and admin interface while preserving the existing brand, routes, authentication, API behavior, booking/payment logic, and page content. Use reusable utilities and shared UI patterns where they simplify maintenance. Keep custom CSS for third-party styles, complex animations, or behavior that is clearer and safer to retain.

Do not modify the backend, API contracts, database schemas, or payment/authentication logic. Do not remove a stylesheet until its imports and class usage have been checked.

## Architecture and audit snapshot

- The frontend is a React 18 / Vite 6 project in `client/`; the backend has its own separate `server/package.json` and is outside this styling migration.
- The main Vite app is rooted at `client/` and combines customer routes with admin routes. A second Vite entry at `client/vendor-portal/` builds the vendor portal using shared code under `client/src/vendor/`.
- Route declarations are distributed across `src/app/AppRoutes.jsx`, `src/customer/routes/CustomerRoutes.jsx`, `src/admin/routes/AdminRoutes.jsx`, `src/vendor/routes/VendorRoutes.jsx`, and `src/vendor/routes/VendorAppRoutes.jsx`. The customer experience includes public search/property pages, auth and booking flows, and guarded account pages; admin and vendor routes have their own guarded layouts.
- The source inventory contains 18 customer page files, 18 admin page files, and 14 vendor page files, plus shared UI, domain components, layouts, contexts, services, utilities, and tests.
- Tailwind CSS is already configured at `^3.4.17` in `package.json`, with PostCSS and the three Tailwind directives loaded through `src/styles/tokens.css`. `tailwind.config.js` scans `index.html` and `src/**/*.{js,jsx}` and defines the current navy/orange palette, Poppins/Playfair families, and card radius. The Tailwind base layer is therefore present; this is a migration from predominantly selector-based CSS, not a new Tailwind installation.
- There are 15 authored CSS files under `src/styles/` (about 8,901 lines). They cover tokens/global rules, shared components, customer storefront/search/listing/hotels/hotel detail/home/content/booking, vendor layout, and admin. CSS imports are split between `src/styles/index.css`, the hotel details page, and the admin/vendor layouts. Leaflet's stylesheet is imported from the third-party package and should remain.
- No CSS Modules, SCSS/Sass, LESS, styled-components, or Emotion were found in the client source. Inline `style` props exist in several dynamic UI areas; replace them only when their values can be expressed safely as utilities, retaining genuinely data-driven values.
- Responsive CSS uses many project-specific cutoffs (including 1180, 1100, 1050, 1000, 992, 900, 820, 780, 760, 720, 650, 640, 620, 600, 480, and 420px), rather than a consistent breakpoint system. Several stylesheet families repeat generic selectors and theme values, so migration must respect stylesheet order and scope.
- The modern hotel-details stylesheet intentionally layers over the older hotel-details stylesheet. The older file currently contains malformed declarations in room-description/spec styles; the baseline production builds emit a CSS syntax warning from this area.

## Existing responsive/style risks

- `components.css`, `storefront.css`, `home.css`, and customer listing/detail styles contain overlapping shared selector families and repeated layout/brand values. CSS ordering currently affects the result.
- `hotels.css` documents a load order that does not match the imports in `styles/index.css`; verify cascade dependencies before changing order.
- Static import tracing found all 15 local CSS files referenced. This does not prove every individual selector is used, so unused-rule deletion requires a class-use check and runtime verification.
- The admin table wrapper already supports horizontal overflow and the vendor layout has mobile sidebar behavior; preserve these interactions while checking narrow screens.

## Baseline verification (before migration)

- `npm run build`: passed; emitted a CSS syntax warning for an existing malformed room-description declaration and a large-chunk advisory.
- `npm run build:vendor`: passed with the same CSS syntax warning and large-chunk advisory.
- `npm run lint`: failed on four existing undefined identifiers in `src/customer/utils/nearbyPlaces.test.js`; there were also existing warnings in admin, customer, vendor, and context files.
- `npm test -- --pool=threads --maxWorkers=1`: 56 passed, 3 failed. Existing failures are two undefined nearby-place helper references and one mismatch in the room-guest allocation expectation.
- The initial unrestricted parallel build/lint/test run exceeded available process memory; use sequential validation and a constrained Vitest worker count.

## Phased implementation

1. **Foundation and tokens** — consolidate repeated brand values into existing CSS variables/Tailwind theme extensions; keep global reset, focus-visible rules, reduced-motion behavior, and third-party CSS intact. Confirm Tailwind class scanning covers both Vite entries through their shared `src/` modules.
2. **Shared customer UI** — migrate common container, header/mobile drawer, navigation/dropdowns, buttons, forms, cards, and footer to utility classes or small shared React components. Verify keyboard, focus, active, disabled, and mobile menu behavior.
3. **Customer journeys** — migrate home/search/listing, property detail/room selection, checkout/payment results, booking/account/profile, and content/auth pages in coherent slices. Preserve all business handlers, form validation, and payment integrations. Keep complex gallery/lightbox, maps, print rules, and loading animations as custom CSS where appropriate.
4. **Vendor portal** — migrate the vendor auth and dashboard layouts, sidebar/mobile drawer, data tables, forms, and page-level layouts. Retain the separate vendor build entry and route structure.
5. **Admin interface** — migrate admin shell/sidebar/mobile drawer, tables, filters, dashboards, forms, notifications, and modals. Keep responsive table overflow where a card presentation is not practical.
6. **CSS retirement** — after each slice passes class-use and visual checks, remove only superseded selectors. Retain Leaflet CSS, print behavior, and any documented complex/third-party styles. Resolve the stale import-order comment and the existing malformed detail declarations when touching that slice.
7. **Verification and report** — run both production builds, lint, and tests; distinguish pre-existing failures from migration-caused failures. Check route rendering, browser console, interactions, and horizontal overflow at 320, 360, 375, 390, 414, 430, 640, 768, 820, 1024, 1280, 1366, 1440, 1536, 1600, 1920, and 2560px. Record only viewports and flows actually exercised.

## Acceptance criteria

- Customer, vendor, and admin styling follows shared Tailwind tokens and consistent responsive utilities without changing existing navigation, API calls, authorization, booking rules, or payment behavior.
- Every migrated layout works at the requested viewport widths without unintended horizontal overflow; tables and intentionally scrollable galleries remain usable.
- Existing custom/third-party styles are retained unless a usage check proves them unnecessary.
- Both Vite builds complete. Lint/test results are reported against the recorded baseline, and any introduced failures are fixed before completion.
