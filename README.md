# Jyoti Analytics — Sales overview dashboard

A one-page responsive React admin dashboard for sales metrics and transaction logs. It reads the
supplied read-only local API (48 transactions, November 2026) and provides summary cards, a
filterable/sortable transaction log, and explicit loading, empty and error states. If the API cannot be
reached, the dashboard renders a bundled snapshot of the supplied records behind a "Live API
unavailable" notice instead of showing an empty screen.

Built with React 18, Vite 5 and CSS Modules. No UI framework, no inline styles.

![Desktop dashboard](docs/screenshots/desktop-1440.png)

## Prerequisites

- Node.js 18+ and npm
- Python 3.9+ (only for the bundled read-only mock API)

## Run locally

```bash
# 1. Start the read-only API (port 8768)
cd mock-backend
python server.py
# API on http://localhost:8768

# 2. In a second terminal, install and start the dashboard
npm install
npm run dev
# http://localhost:5173
```

Production build:

```bash
npm run build     # outputs to dist/
npm run preview   # serves dist/ at http://127.0.0.1:4173
```

## API

Base URL: `http://localhost:8768` (configurable, see below).

| Endpoint            | Purpose                                              |
| ------------------- | ---------------------------------------------------- |
| `GET /health`       | `{"status":"ok"}`                                    |
| `GET /api/summary`  | `total_sales_inr` (completed only), completed/pending counts, `as_of` |
| `GET /api/transactions` | 48 transactions: id, date, customer, product, region, status, amount_inr, payment_method |

The client fetches both endpoints once in parallel. The headline metrics always come from
`/api/summary`; filters and sorting only change the transaction list.

### Configuring the API URL

Copy `.env.example` to `.env` and change `VITE_API_BASE_URL` if the API runs elsewhere:

```
VITE_API_BASE_URL=http://localhost:8768
```

The supplied API only sends `Access-Control-Allow-Origin: http://localhost:5173`, so open the app at
`http://localhost:5173` (not `127.0.0.1`) during development. If the API port changes, set `API_PORT`
when starting `server.py` and update `VITE_API_BASE_URL` to match.

## Component structure

```
src/
├── App.jsx                     # shell: data loading, sidebar/mobile-nav state, composition
├── main.jsx                    # React entry point
├── components/
│   ├── Header.jsx              # page title, reporting period, mobile top bar + menu button
│   ├── Sidebar.jsx             # brand lockup, numbered nav with active state, off-canvas mobile panel
│   ├── Dashboard.jsx           # filter/sort state, derived rows, loading skeleton, snapshot notice, error panel
│   ├── SummaryCard.jsx         # reusable metric card (label, value, hint)
│   └── TransactionTable.jsx    # filter controls, result count, table, empty state
├── hooks/
│   └── useDashboardData.js     # fetch + abort + retry, snapshot fallback
├── lib/
│   ├── api.js                  # base URL, fetch helpers, payload validation
│   └── formatters.js           # INR grouping, human-readable dates, reporting period
└── styles/
    ├── base.css                # design tokens, reset, typography, focus ring, utilities
    └── App.module.css          # shell layout, skip link, nav overlay
```

Every component has a sibling `*.module.css` file. Shared colours, spacing, radii and shadows live as
custom properties in `src/styles/base.css` so padding and typography stay consistent.

### Interactions

- **Status filter** — All, Completed, Pending, Refunded, Failed.
- **Date range** — optional From/To bounds (inclusive), limited to the dates present in the data.
- **Sort by date** — Newest first / Oldest first, with transaction ID as a stable tie-breaker.
- **Reset filters** — restores the full list and the default newest-first order; disabled when nothing is applied.
- The result line (`Showing X of 48 transactions`) is a live region, as are the loading, snapshot and error states.

### Responsive behaviour

| Width        | Layout                                                                                   |
| ------------ | ---------------------------------------------------------------------------------------- |
| 1440px+      | Persistent navy sidebar, 3 summary cards in a row, full table                             |
| 1024px       | Sidebar collapses to a menu button, 3 cards, table fits the panel                         |
| 768px        | Stacked cards, controls wrap to two rows, compact table with all six columns visible       |
| 390px        | Stacked cards, one-column controls, table reflows into per-transaction cards               |

- No viewport-wide horizontal scrolling: the document `scrollWidth` equals `clientWidth` at 1440, 1024,
  768 and 390px (verified with Chrome DevTools emulation). If a table ever exceeds its panel, it scrolls
  inside that panel rather than the page.

### Accessibility

- Landmarks: `header`, `nav` (labelled "Primary"), `main`, and a skip link to the dashboard.
- Proper table markup: `caption`, `thead`, and `scope="col"` headers; the mobile reflow keeps the same DOM.
- All controls are native `<button>`, `<select>` and `<input type="date">` elements with visible labels.
- Visible `:focus-visible` outlines; the mobile drawer closes with Escape, the menu button reflects state via `aria-expanded`.
- Loading (`aria-busy` + `role="status"`), empty and error (`role="alert"`) states are announced.

## Testing

QA was run against the app in Chrome (headless, Chrome DevTools viewport emulation) with the local API.

- Automated checks: `node scripts/qa-check.mjs` writes `docs/QA_RUN.txt` (26/26 checks passed).
- Completed results: `docs/QA_TEST_CASES.csv`.
- Evidence screenshots: `docs/screenshots/` (1440, 1024, 768, 390, plus filter, empty, loading, error and mobile-nav states).
- `node scripts/capture-screenshots.mjs` regenerates the screenshots when the dev server and API are running.

Manual spot checks also covered status filtering, date sorting, reset, the empty state, the API-down
state and the mobile drawer in Chrome 141 on Windows.

## Deployment note

No live deployment is included. This is a static Vite app, so `dist/` can be hosted on Netlify,
Vercel or any static host. A hosted build has no Python API, so `src/data/snapshot.js` (a bundled copy
of `mock-backend/summary.json` and `mock-backend/transactions.json`) is used automatically and the page
is labelled as showing that snapshot. To display live figures instead, host the three read-only JSON
endpoints, allow the deployed origin in their CORS headers, and set `VITE_API_BASE_URL` at build time.

## Notes and limitations

- Data is read-only; there are no mutations, authentication or persistence.
- Customers/Reports navigation items are marked "Soon" because only the overview and transaction log exist in this build.
- Amounts use the `en-IN` grouping convention and are prefixed with `INR`; dates are formatted as `DD Mon YYYY`.
