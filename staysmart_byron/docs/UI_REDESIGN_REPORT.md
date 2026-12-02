# StaySmart Byron: application-wide UI/UX redesign

## Design system (frontend/src/components/ui.jsx, index.css, tailwind.config.js)
- One set of tokens: forest green structure, coral accent, white cards on a cool canvas. Coral text uses a darker `coral-ink` tone for contrast.
- Shared primitives: PageHeader, Section, Card, Kpi/KpiGrid, Dl, Field/FormSection, Select, SearchInput, FilterBar (collapsible below lg), Tabs, Stepper, Disclosure, ActionBar (pinned on phones), Badge/StatusBadge, Notice, Empty, Loading, Skeleton, ProgressBar, Toasts, Dialog (full-screen sheet on phones, focus trap, scroll lock), ConfirmDialog.
- `Table` renders a real table when there is room and record cards when there is not (`cardsBelow="md"` or `"wide"` = 1400px).
- Charts adapt: bars flip horizontal on narrow screens or with many categories, HTML legends, dual axis for days vs %.
- Layout: grouped sidebar with active state, accessible slide-in drawer (Esc, focus trap, inert page, safe areas), sticky mobile header, document scrolling, skip link, per-page tab title.

## Pages
Overview (platform health: dataset, model readiness, December limit; insights; tabbed activity) · Market Analytics (Neighbourhoods / Pricing / Property mix sections) · Smart Pricing (grouped inputs, sticky result panel, month support chips, model reliability) · Minimum Stay and Seasonal Occupancy (Analysis vs Model tabs, "availability is not occupancy" definitions) · Listing Management (search, filters, sort, cards, confirm dialogs) · Booking Records (all CRUD kept; shared filters/KPIs/toasts) · Manual Data Entry (4 grouped sections) · Dataset Import (5-step stepper) · Master Dataset (information / export / records / versions) · Model Training (4 guided steps, resumes a run in progress) · Model Performance (baseline deltas, algorithm chart, confirm-to-activate) · Prediction History (search, status/type filters, detail sheet) · Settings (sectioned).

## Fixed along the way
- Numeric table headers never right-aligned (CSS specificity).
- Property picker in the booking form did not reopen on click after Esc.
- Training page did not pick up a run already in progress after reload.
- Tailwind `amber`/`teal` were single colours, so tinted shades did not exist.
- `backend/requirements.txt` was referenced by the README but missing from the zip.

No backend, API, database, model or calculation code was changed.
