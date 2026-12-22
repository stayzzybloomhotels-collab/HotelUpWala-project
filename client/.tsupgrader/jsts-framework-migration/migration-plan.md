# Admin CSS to Tailwind migration plan

## Source and target

- Source: Admin-specific custom stylesheet at `src/styles/admin/admin.css`
- Target: Tailwind CSS 3.4 utilities, already configured in this client package
- Scope: all Admin routes/components only; no Customer, Vendor/Partner, backend, route, API, or business-logic changes

## Work items

| ID | Work item | Source evidence | Target design | Dependencies | Validation | Status |
|---|---|---|---|---|---|---|
| 1 | Capture source baseline | `.tsupgrader/runtime-validation/eval-plan.json`; fresh standalone run recorded in `inventory.md` | Baseline before any migration code changes; inherited lint/test failures documented | None | Build and home probe passed; lint/tests have the listed pre-existing failures | complete |
| 2 | Convert Admin shell and reusable components | AdminLayout, AdminResourcePage, AdminImageUpload, AdminNotificationBell, ActionMenu, AdminStates, ConfirmDialog, DetailsDrawer, StatusPill use shared Admin CSS classes; Tailwind utilities are already active through `src/styles/tokens.css` | Replace presentation classes with Tailwind utilities; express status/tone variations with static full class mappings | Work item 1 | Targeted lint on touched Admin JSX; build | complete |
| 3 | Convert every Admin page | 21 page modules under `src/admin/components/pages`, including custom dashboard, CMS, homepage, forms, reports, inbox, settings, inventory, and auth flows | Replace all Admin-specific styling classes and inline presentation styles with Tailwind utilities; preserve functional logic and responsive behavior | Work item 2 | Search for leftover Admin selectors/imports; targeted lint; build | complete |
| 4 | Remove obsolete Admin CSS | `AdminLayout.jsx` imports `src/styles/admin/admin.css` | Remove the import and delete the stylesheet only after all Admin styles are covered by utilities | Work items 2 and 3 | Confirm the old import/file is gone and no required Admin styling is supplied by it; build | complete |
| 5 | Verify target and finalize report | Existing eval plan includes build, lint, tests, and a Vite HTTP probe | Run fresh standalone validation after migration; compare against the captured source result and classify inherited failures separately | Work items 1–4 | `typescript_validate_runtime` standalone; update `completion-report.md` | complete |

## Contract changes

| Contract | Source value | Target value | Why required | Alternatives considered | Validation evidence | Approval status |
|---|---|---|---|---|---|---|
| Admin presentation | Admin-specific custom CSS classes | Tailwind utilities in Admin JSX | Explicit request to remove CSS and convert to Tailwind | Retain CSS or use `@apply`; rejected | Pending | approved change |
| Admin stylesheet file | Imported Admin CSS file | Deleted after full migration | Explicit authorization to remove it if required | Retain empty stylesheet; rejected | Pending no-import/no-selector search and build | approved change |
| Tailwind packages and version | Existing Tailwind 3.4.19, PostCSS, autoprefixer | Preserve versions and lockfile | No new package is required | Upgrade Tailwind; not needed | Pending build | preserved |
| Shared CSS reset | No Tailwind Preflight | Keep Preflight disabled/not included | Avoid changes to other portals | Global Preflight; rejected | Pending CSS/build inspection | preserved |
| Commands/runtime | Existing npm scripts and runtime contract | Unchanged | Not required by styling conversion | Script/runtime changes; unnecessary | Pending runtime validation | preserved |
