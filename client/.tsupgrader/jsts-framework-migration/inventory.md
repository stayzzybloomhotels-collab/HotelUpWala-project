# CSS to Tailwind migration inventory

## Scope and source inventory

- Repository root: `D:\HotelUpWala\HotelUpWala-Backend\hotelupwala`
- Package: `client` (`client/package.json`, npm, Vite, React 18)
- Migration boundary: Admin Portal only, as explicitly requested. Customer, Vendor/Partner, and backend styles and behavior are excluded.
- Source styling framework: Admin-specific custom CSS in `client/src/styles/admin/admin.css`, imported only by `client/src/admin/components/layouts/AdminLayout.jsx`.
- Target styling framework: Tailwind CSS 3.x, already installed and configured. `client/package.json` declares `tailwindcss` `^3.4.17`; `client/package-lock.json` resolves 3.4.19. PostCSS and autoprefixer are also already present.
- Tailwind content scan already includes `./src/**/*.{js,jsx}`, covering the Admin component tree. `client/postcss.config.js` already registers Tailwind and autoprefixer.
- `client/src/styles/index.css` is the shared entry imported by `client/src/main.jsx`; it imports `tokens.css`, global styles, customer styles, and other shared CSS. `tokens.css` already contains `@tailwind base`, `@tailwind components`, and `@tailwind utilities`, so Tailwind and Preflight are already active for the whole client app. Do not change the shared entry, tokens, or reset as part of this Admin-only migration.
- Admin routes: 20 authenticated routes (dashboard, vendors, hotels, customers, bookings, payments, payouts, ledger, reviews, inbox, catalogue, homepage management, coupons, settings, audit, administrators, reports, inventory, OTA, coverage) plus login, forgot-password, and reset-password routes.
- Admin source units: 32 JSX files under `client/src/admin/components` (21 pages, 9 reusable components, 1 layout, 1 route module). Shared Admin resource tables and UI state/modal/drawer components are reused across multiple routes.
- Other stylesheet files exist under `client/src/styles/customer`, `client/src/styles/vendor`, and shared styles. They are outside scope and must remain unchanged.

## Source behavior and integrations

The Admin CSS provides the shared shell/sidebar/topbar, page layout, tables, filters, controls, forms, modals, drawers, notifications, status pills, empty/loading/error states, dashboard charts/KPIs, CMS/homepage forms, and login screen. JSX behavior is implemented in existing React components and must remain unchanged; this migration is presentation-only.

No separate per-page Admin stylesheet is imported. The admin stylesheet is the only Admin-specific CSS file currently identified. Several reusable components use dynamic status/tone values; Tailwind class mappings must use complete static class strings so the existing content scanner can generate them.

## Official target guidance

- Tailwind v3 PostCSS installation: https://v3.tailwindcss.com/docs/installation/using-postcss
- Utility-first styling: https://v3.tailwindcss.com/docs/utility-first
- No curated CSS-to-Tailwind pair guide is available in the migration skill.

## Source baseline

Captured with `typescript_validate_runtime` in standalone mode immediately before migration edits, using `.tsupgrader/runtime-validation/eval-plan.json`.

| Assertion | Source result | Evidence / classification |
|---|---|---|
| Production build | Pass | Vite build exited 0. |
| Lint | Fail | Pre-existing `no-undef` errors in `src/customer/utils/nearbyPlaces.test.js` (`extractNearbyImageRefs`, `extractCommonsFileName`, `extractP18Claims`); these are outside the Admin-only scope. Existing Admin `DashboardPage.jsx` also reports an unused `Icon` warning. |
| Tests | Fail | 80/82 tests passed. Existing failures include missing functions in Customer nearby-place tests, an empty `src/utils/customerUtils.test.js` suite, and `src/app/AppRoutes.test.jsx` importing the old `../admin/routes/AdminRoutes.jsx` path after the existing Admin reorganization. These are unrelated to styling and must not be silently fixed in this migration. |
| Home route HTTP probe | Pass | Vite dev server returned HTTP 200 on the plan's configured local route. |

The older persisted `baseline-result.json` and previous standalone result predate this migration and are not this source baseline. Preserve the above results for source/target comparison; classify unchanged failures as inherited.

## Contract changes

| Contract | Source value | Target value | Why required | Alternatives considered | Validation evidence | Approval status |
|---|---|---|---|---|---|---|
| Admin presentation | Admin-specific custom CSS classes | Tailwind utilities in Admin JSX | User explicitly requested removing Admin CSS and converting it to Tailwind | Keep custom CSS or convert it to `@apply`; both conflict with the request | Pending source/target validation; preserve route and component behavior | approved change |
| Admin stylesheet file | `src/styles/admin/admin.css` imported by AdminLayout | Remove stylesheet import and delete the Admin-only stylesheet after all styles are migrated | User explicitly authorized removing the CSS file if needed | Keep an empty or partially active stylesheet; rejected to avoid a hidden CSS dependency | Verify no Admin import or custom Admin class selector remains; build | approved change |
| Tailwind dependency/version | Tailwind 3.4.19 resolved from existing lockfile | Preserve existing version and PostCSS setup | Target already exists; no dependency update is required | Upgrade Tailwind; unnecessary and out of scope | Lockfile and package config inspection; build | preserved |
| Global CSS reset | Tailwind Preflight already active through `src/styles/tokens.css` | Preserve the existing reset unchanged | Reset is already part of the client app baseline; this migration must not introduce another global reset | Add or remove Tailwind base directives; rejected as unnecessary and outside Admin scope | Verify `tokens.css` remains unchanged; build | preserved |
| Public commands/runtime | Existing `dev`, `build`, `test`, `lint` scripts and current runtime | Preserve unchanged | Styling migration does not require command/runtime changes | Rename or replace commands/runtime; unnecessary | Runtime validation | preserved |
