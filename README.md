# CompCompass — Comps & ARV for Zillow

A Chrome extension (Manifest V3) that does one job: a defensible **ARV** from Zillow comps.

- **Subject on the map.** A red pin with 0.5 mi and 1 mi radius rings is drawn on Zillow's own map. **Recenter** jumps back to the subject; **Fit** shows the subject and all comps.
- **Pick comps** in four ways:
  - `+ Comp` buttons on search-result cards
  - `+ Add as Comp` on an open listing
  - **Pick on map**: sold homes appear as green dots you click
  - **Auto-suggest**: closest, most recent, similar-size sales

  Comps show as numbered blue markers.
- **Weighted ARV.** Each comp is adjusted for size, beds, baths, age, lot and condition. The weighted method favours closer, newer, similar-size comps. You also get average adjusted, median $/sqft and average $/sqft, a low–high range, a confidence score, and flags for distance, stale sales, size mismatch and large adjustments.
- **Days on market for your comps.** Each comp's Zillow listing history is fetched in the background to compute:
  - **DOM**: listed → sold
  - **Days to pending**: listed → first pending

  You see per-comp values plus averages and medians. A comp is flagged when it took at least 2× the others' average to go pending (at least 30 days). This is a flag only; DOM never changes the ARV weights.
- **List price vs ARV**, e.g. "list is 61% of ARV".
- **Market snapshot** near the subject: active/pending/sold counts, pending ratio, median sold $/sqft, average DOM.
- **Saved comp reports** with notes and a status of **Underwriting** or **Offered**. Filter by status, print to PDF, export CSV, back up or restore as JSON.

All data stays local in `chrome.storage.local`. No server, no account.

## Install (developer mode)

1. Clone this repo (GitHub Desktop is easiest) or download it as a ZIP.
2. Open `chrome://extensions`, turn on **Developer mode**.
3. Click **Load unpacked** and select the folder that contains `manifest.json`.
4. Open zillow.com. The CompCompass panel appears at the top right. You can drag it by its header or minimize it.

## Workflow

1. Open the subject listing and click **◉ Set as Subject**.
2. On a Zillow search/map page, set the filter to **Sold**. Add comps from the cards, the map picker, or Auto-suggest.
3. In **Comps**, set each comp's condition and untick outliers. DOM and days to pending load automatically. Use ✎ to correct price, sqft or dates.
4. In **ARV**, check the ARV, confidence, comp weighting and DOM averages.
5. In **Saved**, add a name, status (Underwriting/Offered) and notes, then **Save report**. Open **📄 Report** to print or export.

Adjustment values and DOM flag thresholds are under **Dashboard → Settings**.

## Updating

After pulling new code, click ↻ on the CompCompass card in `chrome://extensions`, then refresh any Zillow tabs. Always load from the same folder: Chrome keys an unpacked extension's saved reports to its folder.

## How it works

| File | Role |
|---|---|
| `src/inject/hook.js` | Runs in the page (MAIN world). Wraps `fetch`/`XHR` to read Zillow's own JSON responses (search results, listing data). Finds Zillow's Google Map instance by wrapping `google.maps.Map` prototype methods, then draws markers via a native `OverlayView` and rings via `google.maps.Circle`. |
| `src/shared/normalize.js` | Walks any Zillow JSON (including JSON-in-string `gdpClientCache`) and normalizes property records by zpid; parses `priceHistory` into list/pending/sold dates. |
| `src/shared/calc.js` | ARV engine, days-on-market stats, market snapshot (pure functions, unit-tested). |
| `src/content/content.js` | Controller: data cache, workspace, card buttons, talks to the hook via `postMessage`. |
| `src/content/panel.js` | Floating panel UI (Shadow DOM, so Zillow's CSS can't affect it). |
| `src/dashboard/*` | Saved deals, comp report, settings, help. |
| `src/shared/report.js` | Report HTML, location plot, CSV export. |

## Tests

```bash
npm test            # unit tests (normalizer, sale-cycle parsing, ARV + DOM math)
npm run test:e2e    # loads the extension in Chromium against mock Zillow pages
```

## Caveats

- The extension reads Zillow's page data and DOM, which Zillow can change at any time. If data stops appearing, check `normalize.js` (field names) and `decorateCards()` in `content.js` (card selectors). Manual entry and per-comp editing work regardless.
- Map markers need Zillow's map to be Google Maps (true at the time of writing). Without a linked map, everything except the on-map drawing still works. The panel header shows "Map linked".
- DOM comes from Zillow's listing history. If Zillow blocks the background lookup, the comp shows "open listing / retry", and you can type the dates with ✎. Off-market sales have no list date, so they have no DOM.
- ARV numbers are estimates. Verify comps against MLS or county records.
- Check Zillow's Terms of Use for your use case. This tool only reads pages you are already viewing; it does not crawl.
