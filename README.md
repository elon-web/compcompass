# CompCompass — Comps, ARV & Deals for Zillow

A Chrome extension (Manifest V3) for real-estate investors working on Zillow:

- **Pin the subject property on Zillow's map.** A red pin plus 0.5 / 1 mi radius rings are drawn on Zillow's own map, so they stay in sync as you pan and zoom. **Recenter** jumps back to the subject; **Fit** zooms to the subject and all comps.
- **Pick comps from the map.** You can add comps in four ways:
  - `+ Comp` buttons injected on every search-result card
  - `+ Add as Comp` on any open listing
  - **Pick on map** mode, which shows every sold home Zillow has loaded as a green dot you click to add
  - **Auto-suggest**, which picks the closest, most recent, similar-size sales

  Comps show as numbered blue markers. Click a marker to remove it (with Undo).
- **ARV estimate from a dedicated comp list.** Each comp is adjusted against the subject for size, beds, baths, age, lot and condition. You get 4 methods: weighted adjusted (the default), average adjusted, median $/sqft and average $/sqft. The ARV comes with a low–high range, a confidence score, and flags for distance, stale sales, size mismatch and large gross adjustments.
- **Deal analysis.** Rehab by $/sqft tier or a manual amount. Outputs: MAO (70% rule, configurable), MAO after wholesale fee, flip profit and ROI after closing, holding and selling costs, and rental/BRRRR figures (NOI, cap rate, refi cash left in, cash-on-cash).
- **Save deals with comp reports.** Each saved deal stores the subject, comps, inputs and the settings snapshot. The dashboard gives you:
  - a pipeline with statuses (Lead → Closed)
  - search and filter
  - a printable comp report (Print → Save as PDF) with an adjustment grid and a location plot
  - CSV export for deals or comps
  - JSON backup and restore
- **Market snapshot.** Active, pending and sold counts, pending ratio, median sold $/sqft and median days on market for homes loaded near the subject.
- **Sqft override** for when county records disagree with Zillow.

All data stays local in `chrome.storage.local`. No server, no account.

## Install (developer mode)

1. Unzip `compcompass-v1.0.0.zip` (or use this folder).
2. Open `chrome://extensions`, turn on **Developer mode**.
3. Click **Load unpacked** and select the folder that contains `manifest.json`.
4. Open zillow.com. The CompCompass panel appears at the top right. You can drag it by its header or minimize it.

## Workflow

1. Open the subject listing and click **◉ Set as Subject**.
2. On a Zillow search/map page, set the filter to **Sold**. Add comps from the cards, the map picker, or Auto-suggest.
3. In **Comps**, set each comp's condition and untick outliers. Use ✎ to correct price, sqft or date.
4. In **ARV & Deal**, check the ARV and confidence, then enter your offer, rehab tier and MAO %.
5. In **Deals**, add a name, status and notes, then **Save deal + comp report**. Open **📄 Report** to print or export.

Adjustment values and deal defaults are under **Dashboard → Settings**.

## How it works

| File | Role |
|---|---|
| `src/inject/hook.js` | Runs in the page (MAIN world). Wraps `fetch`/`XHR` to read Zillow's own JSON responses (search results, listing data). Finds Zillow's Google Map instance by wrapping `google.maps.Map` prototype methods, then draws markers via a native `OverlayView` and rings via `google.maps.Circle`. |
| `src/shared/normalize.js` | Walks any Zillow JSON (including JSON-in-string `gdpClientCache`) and normalizes property records by zpid. |
| `src/shared/calc.js` | ARV engine, deal math, market snapshot (pure functions, unit-tested). |
| `src/content/content.js` | Controller: data cache, workspace, card buttons, talks to the hook via `postMessage`. |
| `src/content/panel.js` | Floating panel UI (Shadow DOM, so Zillow's CSS can't affect it). |
| `src/dashboard/*` | Saved deals, comp report, settings, help. |
| `src/shared/report.js` | Report HTML, location plot, CSV export. |

## Tests

```bash
npm test            # unit tests (normalizer + ARV/deal math)
npm run test:e2e    # loads the extension in Chromium against mock Zillow pages
```

## Caveats

- The extension reads Zillow's page data and DOM, which Zillow can change at any time. If data stops appearing, check `normalize.js` (field names) and `decorateCards()` in `content.js` (card selectors). Manual entry and per-comp editing work regardless.
- Map markers need Zillow's map to be Google Maps (true at the time of writing). Without a linked map, everything except the on-map drawing still works. The panel header shows "Map linked".
- ARV and deal numbers are estimates. Verify comps against MLS or county records.
- Check Zillow's Terms of Use for your use case. This tool only reads pages you are already viewing; it does not crawl.
