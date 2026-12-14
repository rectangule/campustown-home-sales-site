# Agent log

Add a dated entry each time you work with your AI coding agent, with the newest entry at the bottom. Each entry records what you asked the agent, what it produced, and what you checked or changed. Paste your key prompts in exactly as you typed them. Include at least one time the agent got something wrong, and how you caught it.

Copy this outline for each entry:

```markdown
## YYYY-MM-DD: What you worked on

- **Asked:** "Paste your prompt here."
- **Agent produced:** What it made or changed.
- **Checked or changed:** How you checked it, and what you fixed.
```

## 2026-12-14: Build shared analytics and Q1–Q6

- **Asked:** "Create a single data module (data.js) that loads the dataset once and exposes cleaned helper fields. All questions must use these helpers so the rules are consistent:
  - validPrice: sale_price >= 10000 AND sale_price <= 5000000 (inclusive). This is the "price scope".
  - daysOnMarket: contract_date minus list_date in days, only when BOTH dates exist; otherwise null (never 0). Drop negative values and log how many.
  - campusArea: use the existing campus column (`university`); don't re-derive it from city.
  - saleYear / saleMonth from sale_date (null if missing).
  - has_garage / has_basement / has_fireplace: map to "Yes", "No" or "Unknown" (blank = Unknown, not No).
  - Use listing_id as the key. Do NOT deduplicate by address (State College condos share addresses).
  - Median helper that ignores nulls; mean helper; formatters for $ (e.g., $410,000) and % (e.g., 7.6%).
  Also write a small Python or Node script (scripts/verify.py) that computes Q1–Q6 independently with pandas and prints the results, so I can check the site's numbers against it. Commit as "Data module and rules"."
- **Clarified:** "Build sections Q1–Q6. These use the FULL dataset and must NOT react to the site filters." Q1 is median valid sale price by city; Q2 compares all-row mean and median and names the largest-gap city's outlier sales; Q3 compares all-row and valid-price city mean ranks; Q4 measures 2024–2025 valid median-price change by campus; Q5 shows days-on-market distributions by campus; Q6 calculates filtered tax burden by campus. Each section needs a computed written answer and an appropriately labeled chart.
- **Agent produced:** Added the one-time CSV data module and six-section dashboard with horizontal bars, dumbbell, slope, diverging bar, box plot, and tax-burden bar charts. Added a pandas verifier that prints Q1–Q6 results independently.
- **Checked or changed:** Compared the browser's complete Q1–Q6 result arrays with the pandas output; all values matched. The first outlier approach used a 1.5×IQR fence, which returned an unwieldy list; checking the result showed the desired specific anomalies were the four sales above $5,000,000, so both implementations now report those exact listings and prices. Also verified all 35,442 listing IDs are distinct and the page renders all six charts without browser errors.

## 2026-12-14: Add shareable filters and Q7–Q10

- **Asked:** "Add a sticky filter bar that drives a shared "filtered rows" state:
  - Campus area and city (dropdowns), year, number of bedrooms, price range (min/max number inputs).
  - A range filter for living area (or miles_to_campus) with a dual-handle draggable slider AND min/max number inputs that stay in sync both ways.
  - Home feature filters: garage, basement, fireplace, each with Any / Yes / No / Unknown.
  - Key number cards: number of sales, median sale price, median days on market, median $/sqft (exclude 0 sqft). They update on every filter change.
  - Save all filter state in the URL query string (history.replaceState) and restore it on page load, so a copied link reproduces the view. Add a "Copy link" button and a "Reset filters" button.
  - Price filters still never count sales above $5,000,000 or below the price scope.
  Filters affect only the Explore section and Q7–Q10, never Q1–Q6. Commit as "Filters, KPIs, shareable URL"."
- **Clarified:** "Build Q7–Q10. Each has its own clearly labeled controls (or reuses the global filters). The written answer and the chart must both recompute live from the data whenever inputs change. Ranges are inclusive. Q7, Q8 and Q10 always apply the price scope ($10,000–$5,000,000), even if a visitor types a larger number. Show a friendly message when nothing matches.
  - Q7: bedrooms input (exact match). Bar chart of every city's median valid sale price with the sale count in labels/tooltip; the lowest-median city in the accent color. The written answer names it with exact numbers.
  - Q8: min and max price as free number inputs (not presets). Median days on market by city plus the number of sales used. Shortest city in the accent color.
  - Q9: city + year selects. Use ALL rows with a sale_date (no price rule). Column or line chart of Jan–Dec counts, including zero months; highlight and name the peak month (state ties).
  - Q10: campus area, maximum budget (number input) and minimum bedrooms (>=). Show the median miles_to_campus and the count. Add a histogram of miles_to_campus for matching sales with the median marked.
  - Add a test page or console function that checks a few input combinations against pandas results from verify.py. Commit as "Q7–Q10 interactive"."
- **Agent produced:** Added sticky campus/city/year/bedroom/price/mileage/feature filters, two-way linked distance sliders and numeric fields, live Explore cards, URL restoration/copy/reset, and filtered Q7–Q10 charts and answers. Expanded the independent pandas verifier with five filter test cases and added `window.checkFilterResults(...)` for browser-side comparison.
- **Checked or changed:** Ran all five browser-console checks against the pandas JSON; all passed, including both inclusive price boundaries, an over-ceiling input, feature filters, and Q9's price exception. Verified slider-to-input and input-to-slider synchronization, copied URL state across a reload (including Q10 controls), zero-result messaging, and that Q1–Q6 stayed unchanged. The page renders all ten charts with no browser console errors.

## 2026-12-14: Add map, comparison, and sortable sales table

- **Asked:** "Add three features:
  1. Map (Leaflet): one marker per campus area at its landmark (Foellinger Auditorium, the Diag, Bascom Hill, Purdue Engineering Fountain, Century Tower, the Old Well, the Old Capitol, Shields Library; for Georgia, Virginia and Penn State use the median lat/long of their sales). Marker size reflects sale count; popup shows the median price. Clicking a marker sets the campus filter (and the URL); clicking again or "All" clears it. Use light and dark tile layers that switch with the theme.
  2. Side-by-side comparison: pick two campus areas or cities; show median sale price, number of sales, median days on market, median $/sqft, and median miles to campus in two aligned columns plus a small grouped bar chart.
  3. Sortable results table of the filtered sales (or a per-city summary): click a header to sort, click again to reverse. Use SVG icons (not text arrows) showing the active column and direction, with aria-sort. Paginate or virtualize so it stays fast.
  Commit as "Map, comparison, sortable table"."
- **Agent produced:** Added an 11-marker Leaflet campus map with landmark/median-sale coordinates, count-scaled markers, median-price popups, campus filter selection, and theme-aware OpenStreetMap/CARTO tiles. Added URL-backed campus/city comparison columns and relative grouped bars, plus a paginated, sortable table with SVG indicators and `aria-sort`.
- **Checked or changed:** Compared the default comparison metrics to pandas; values matched exactly. In the browser, verified compare controls update the URL and view, ascending/descending price sorting exposes correct `aria-sort` and SVG icons, and the table renders only 25 records per page. A Leaflet mock verified 11 marker locations, the three data-median coordinates, count/price popup content, marker select/clear behavior, All, and both tile switches. The browser environment could not resolve the public unpkg host, so the real Leaflet tiles could not be loaded locally; the page displays a connection hint in that case, while all other dashboard features render.

## 2026-12-14: Add palette and persistent dark mode

- **Asked:** "Design round 1, theme and color: Define CSS variables for a small palette (background, surface, text, muted, one accent, one secondary, positive/negative for Q4). Add a light/dark toggle (respect prefers-color-scheme, remember the choice). Make every chart, tooltip, the map tiles and all controls use the variables and re-render on theme change. Highlight answer cities in the accent color in Q1, Q7 and Q8. Commit as "Design round 1: palette and dark mode" with a short description."
- **Agent produced:** Added light/dark palette variables, a persistent global theme toggle with system-preference fallback, theme-aware chart colors and map tiles/markers, and accent highlighting for the Q1, Q7, and Q8 answer cities. Updated controls, Leaflet UI, and chart styling to use the palette.
- **Checked or changed:** Browser checks confirmed light/dark switching, storage persistence after reload, updated controls and Q1/Q7/Q8 highlight colors, unchanged Q1–Q6 results, and preservation of the current table page; a Leaflet mock confirmed tile URLs and marker styles change with the shared theme event. The first partial edit left stale chart color accessor names; a code search caught them and they were corrected before browser testing. JavaScript syntax and `git diff --check` passed. The browser cannot resolve unpkg, and `scripts/verify.py` could not run because pandas is not installed.

## 2026-12-14: Improve responsive layout and spacing

- **Asked:** "Design round 2, responsive layout and spacing: Use a consistent spacing scale and a max-width content column. Grids collapse at tablet (~900px) and phone (~480px) widths. The filter bar becomes a collapsible drawer on phones. Charts resize with containers, long labels wrap or truncate with tooltips, and the table scrolls inside its own container. Check at 375px, 768px and 1440px that there is no horizontal page scroll. Commit as "Design round 2: responsive layout"."
- **Agent produced:** Added shared spacing and content-width tokens, tablet/phone grid breakpoints, an accessible phone-only filter drawer, fluid chart SVGs with truncated labels and full-text tooltips, and contained table scrolling.
- **Checked or changed:** At 375px, 768px, and 1440px the browser reported document widths equal to viewport widths; charts scaled with their container, and the table overflow remained inside its scroller. The phone drawer opened, scrolled internally, and closed with `aria-expanded` in sync. The first 375px check found the comparison selects forced a 469px minimum width; adding `min-width: 0` and `width: 100%` fixed the page overflow. JavaScript syntax and `git diff --check` passed. Leaflet CDN requests remain unavailable in this browser environment.
