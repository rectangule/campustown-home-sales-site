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

## 2026-12-14: Restore explicit theme toggle and remove sticky filter bar

- **Asked:** "the light and dark mode is just happening but theres no toggle and lets not have a sticky navbar"
- **Agent produced:** Added a visible light/dark toggle outside the map controls, made light the default unless a saved choice exists, and connected the map's tile-layer switching to the toggle event. Removed sticky positioning from the filter panel.
- **Checked or changed:** Browser checks confirmed one visible toggle works even when the Leaflet CDN cannot load, updates `aria-pressed` and the button label, persists dark mode on reload, and leaves the filter panel in normal document flow (`position: static`). JavaScript syntax and `git diff --check` passed.

## 2026-12-14: Use OpenStreetMap tiles in dark mode

- **Asked:** "lets start with using openstreetmap in darkmode just like how it is visible in light mode"
- **Agent produced:** Removed the CARTO dark tile layer and the brightness filter on dark-mode tiles, so the map shows the same OpenStreetMap tiles in both themes. Dropped the now-unused theme listener in `campus-map.js` and the CARTO credit from the attribution.
- **Checked or changed:** The map shows in dark mode as it does for light mode.

## 2026-12-14: Rubric audit, P1, Data and methods, and three design rounds

- **Asked:** "Does my website include all of these?" (pasted the full rubric), then "Lets start off in doing P1, Data and methods section, typography, and the design rounds"
- **Agent produced:** An audit of the site against the rubric. It found that P1, P2 and a Data and methods section were missing, the site used the browser's default font, the earlier "Design round 1" and "Design round 2" commits had both been reverted, dark-mode labels were unreadable, and the page scrolled sideways on phones. Then five commits:
  1. *Add Data and methods section with full citation:* the price rule, days-on-market rule, missing-value handling, tax filter and chart types, with counts computed from the data on load.
  2. *Add P1 data-quality section on impossible prices:* before/after means, medians and ranks by city, a diverging bar chart and a table. `verify.py` now prints the P1 and methods figures too.
  3. *Design round 1: typography:* Fraunces headings and Inter body text from Google Fonts, plus a type scale. Moved the template's leftover inline styles out of `index.html`.
  4. *Design round 2: chart finish:* round axis ticks, visible chart titles, themed tooltips, labeled values on Q2, a cleaner Q3 slope chart, a readable Q5 box plot, unclipped Q9 labels and a working Q10 median line.
  5. *Design round 3: dark-mode contrast, responsive layout and spacing.*
- **Checked or changed:** The agent compared every Q1–Q6 result, the P1 figures and the methods counts in the browser against `scripts/verify.py`; all matched, and all five filter test cases passed. It loaded the page at phone, tablet and desktop widths in both themes and confirmed nothing makes the page scroll sideways. On phones, charts still scroll sideways inside their own boxes.

## 2026-12-14: Fix the audit issues, fit charts to phones, P2 and README

- **Asked:** "fix these" (the list of audit issues: dark-mode labels, phone layout, Q7/Q8 ties, chart finish, a Q2 table, Q10 wording), then "lets do those" (phone charts, P2 and the README).
- **Agent produced:**
  - Q1, Q7 and Q8 now name and highlight every tied city.
  - Q2 has a table of every city's mean, median and gap.
  - Q10's answer is capitalized and gives miles to two decimals.
  - Every chart is now drawn at the width of its own box and redraws on resize. On phones, city and campus names sit above the bars and Q9 switches to horizontal bars.
  - The P2 section was written from my answers: I prefer the coding agent, and the biggest gain was making and laying out visualizations.
  - The README is filled in.
- **Agent got wrong:** the first narrow-screen version let some edge labels run past the chart (for example the −10% tick and long campus names at 320 pixels). The agent's own fit check caught it, and it added a pass that keeps every label inside the chart.
- **Checked or changed:** The agent checked charts at 320, 375, 414, 820, 1024 and 1366 pixels wide and after resizing. No chart or page scrolled sideways and no label fell outside its chart. Filter labels had at least 9.6:1 contrast in both themes. The filter test cases still matched pandas. 

## 2026-12-14: Add a jump menu

- **Asked:** "lets do the jump menu first" (after asking what additions could make the site better)
- **Agent produced:** A "Jump to" menu under the intro, with links to the filters, key numbers, map, comparison, sales table, Q1–Q10, P1, P2 and Data and methods. It is not sticky. Links scroll smoothly (instantly for visitors who turn off motion), and the address keeps the section, so a shared link such as `…/?bedrooms=3#q3` opens with those filters and lands on Q3. Q1–Q6 are built after the data loads, so the page scrolls to them once they exist.
- **Checked or changed:** The agent checked that every link has a target, that a link with filters and `#q3` opens at Q3 with the filters applied, and that changing a filter keeps the section in the address. It also checked the menu in light and dark mode and at phone width, with no sideways scrolling. Back to top button shows in the bottom right corner.

## 2026-12-14: Restyle the jump menu

- **Asked:** "can we make the jump menu more visually appealing"
- **Agent produced:** An "On this page" panel with an accent strip, three columns (Explore the sales, Ten questions, About the data), line icons, and each question shown as a numbered badge with a short topic. Q7–Q10 have orange badges and an "Interactive" tag because they respond to the filters. On tablets the questions span the full width, and on phones everything stacks into one column.
- **Checked or changed:** The agent re-ran the link tests (every link reaches its section, and links with `#q3` work with saved filters). It checked the menu in light and dark mode at desktop, tablet and phone widths, with no sideways scrolling, and shortened topics that wrapped onto two lines. Jump menu adds visual badges for toggles and laid out in the card.

## 2026-12-14: Design round 4: hero banner, chapters, badges, footer, back to top

- **Asked:** "lets add a hero banner, section dividers, a proper footer, colored question badges and the back to the top button"
- **Agent produced:**
  - **Hero banner:** a soft gradient with a faint dot pattern, a rewritten intro, and five headline numbers computed from the data when the page loads: 35,442 sales, 18 cities, 11 campus areas, the $410,000 median valid price, and sales dated Mar 2023 – Mar 2026.
  - **Chapter dividers:** large outlined numerals for the four parts of the page (Explore, Q7–Q10, Q1–Q6, About the data).
  - **Question badges:** blue for Q1–Q6, orange for Q7–Q10 and dark for P1–P2, matching the jump menu.
  - **Footer:** four columns with the citation, tools, GitHub and agent-log links, and a back-to-top link.
  - **Back-to-top button:** a round floating button that appears once the jump menu scrolls out of view.
- **Checked or changed:** The agent checked the banner numbers against the data (the date range matches pandas: 2023-03-27 to 2026-03-25). It confirmed all 12 badges render, the button is hidden at the top, appears lower down and returns to the top, and nothing scrolls sideways at any width in either theme. The chart fit, contrast, jump-link and filter checks all still pass. The date range wrapped onto two lines at first, so its box was widened. It is more visually appealing.

## 2026-12-14: Design round 5: favicon and motion

- **Asked:** "we can do the favicon, animated bars, animated key numbers, and fade in on scroll"
- **Agent produced:**
  - **Favicon:** a house with a small bar chart in the site's blue and orange (`favicon.svg`, plus `apple-touch-icon.png` for phones).
  - **Animated bars:** bars grow from their baseline when a chart scrolls into view and after each filter change (leftward for decreases, upward for columns), and value labels fade in just after.
  - **Counting key numbers:** the Explore numbers count from the old value to the new one, and screen readers hear only the final value.
  - **Fade-in on scroll:** cards and chapter dividers fade up as they come into view.
  - **Limits:** all motion is off for visitors who choose reduced motion, nothing is hidden if JavaScript doesn't run, and charts don't replay on window resize.
- **Agent got wrong:** two small things, both caught by its checks. Off-screen cards were fading *out* when the page loaded instead of hiding instantly. A shared link such as `#q3` landed 14 px too high, because the section was mid-fade when the page scrolled. Both were fixed.
- **Checked or changed:** The agent confirmed the key numbers end on the exact filtered values (5,619 sales for University of Florida), that reduced-motion and no-JavaScript visitors see everything, and that the chart fit, contrast, jump-link and pandas filter checks all still pass. It recorded a short GIF of the motion. It gives more visual.

## 2026-12-14: Make the comparison independent of the filters

- **Asked:** "How about changing the compare two places as its own separate thing because whenever you choose a filter, the comparing the two other places are non usable"
- **Agent produced:** The comparison now always uses every valid-price sale ($10,000–$5,000,000) for the two places picked, whatever the Explore filters are set to. Before, filtering to one campus left nothing to compare for the others. The section moved to the end of Part 1 (after the sales table, so the filtered sections stay together) with a "Not affected by the filters" tag and a note explaining it. The jump menu, the Part 1 description, the README and `verify.py` were updated to match.
- **Checked or changed:** With the filters set to University of Florida and 3 bedrooms, the agent confirmed that the default comparison stayed at Purdue (4,612 sales, $299,900 median) vs. Penn State (1,348 sales, $430,000), exactly matching `verify.py`. Choosing Davis, CA gave all 941 of its sales, and the picks are still saved in the page address. The chart fit, contrast, jump-link and filter checks all still pass. Applying filters does not make the comparing places unusable anymore.
