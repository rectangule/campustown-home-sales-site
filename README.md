# Explore college-town home sales

An interactive website about 35,442 home sales in 18 cities around 11 U.S. college campuses, built from the College-town home sales dataset (version 1.0).

## What this site is for

The site answers one question: **how do home prices, market speed and property taxes differ across college towns, and what does a buyer's budget get near each campus?** It is written for home buyers, renters weighing a purchase, and students or analysts comparing college towns, who want answers they can check and adjust themselves.

What's on the page:

- **Explore filters:** campus area, city, sale year, bedrooms, price range, distance to campus (slider plus number inputs) and garage, basement and fireplace (Any, Yes, No, Unknown). Key numbers update with every change. The filter settings are saved in the page address, so a copied link reopens the same view.
- **Map, table and comparison:** a map of the campus areas (selecting one filters the page), a sortable table of the matching sales, and a side-by-side comparison of any two campus areas or cities. The comparison uses all valid-price sales and is not affected by the filters, so any two places can always be compared.
- **Q7–Q10:** questions that recompute from the visitor's settings (bedrooms, price range, city and year, budget and minimum bedrooms).
- **Q1–Q6:** questions answered once for the full dataset. They do not change with the filters.
- **P1:** how the price rule changes the results. **P2:** working with a coding agent. **Data and methods:** the rules behind every figure.

Every question has a written answer with exact numbers and a chart. The charts are horizontal bars, a dot plot, a slope chart, diverging bars, box plots, a column chart and a histogram. The site works in light and dark mode and on phones, tablets and desktops.

## Live site

https://rectangule.github.io/campustown-home-sales-site/

## Data notes

The site reads `data/college_town_home_sales.csv` directly in the browser and computes every figure from it when the page loads. The five dataset files are unchanged.

**Rows left out, and why**

- **Price rule.** A sale counts as a valid price when `sale_price` is from $10,000 to $5,000,000, inclusive. This leaves out 71 sales: 40 under $10,000 (including one at $0) and 31 over $5,000,000 (up to $81,510,000). The rule applies to the Explore filters, map, comparison, table, Q1, the second ranking in Q3, Q4, Q6, Q7, Q8 and Q10. Q2, the first ranking in Q3, and Q9 use all rows, as those questions ask. In Q7, Q8 and Q10 a sale above $5,000,000 is never counted, even if a visitor types a higher amount. P1 on the site shows the rule's effect: the overall mean falls from $509,380 to $500,972 while the median stays at $410,000, and Athens, GA's mean falls 7.3%.
- **Days on market** is `contract_date` minus `list_date`, only when both dates exist. A blank date gives no value, never zero. 28,042 sales have both dates; the other 7,400 are left out of every days-on-market figure. No negative durations were found.
- **Property tax (Q6)** uses valid-price sales whose `tax_annual_amount` is greater than 0 and less than 10% of the sale price. That leaves out 688 valid-price sales with a blank, zero or implausibly large tax bill (one is $1,000,000,000).
- **Price per square foot** leaves out 127 homes with 0 sq ft of living area and 376 with none recorded.

**How figures are defined**

- Medians and means skip blank values instead of counting them as zero. Ranges in every filter include their end values.
- Garage, basement and fireplace blanks are "Unknown", not "No".
- Sales are never deduplicated by street address. Separate condo units share an address (for example, ten units at 456 E Beaver Ave, State College), so `listing_id` is the key.
- `home_type` is not used, because it labels most condo units as single-family homes.
- Campus area is the dataset's `university` field. `miles_to_campus` is straight-line distance.
- Q2's gap is (mean − median) ÷ median. Q3 ranks cities by mean sale price, with rank 1 the highest. Q4's change is (2025 median − 2024 median) ÷ 2024 median. Q6's burden is the sum of annual tax divided by the sum of sale prices. When cities tie (for example, five cities at 7 days in Q8 with no filters), the answer names all of them.

**Checking.** `scripts/verify.py` recomputes Q1–Q10, P1 and the Data and methods counts with pandas, separately from the site's JavaScript. The site's results match it, and five filter test cases pass in the browser (`window.checkFilterResults`).

## Tools we used

- **AI coding agents:** GitHub Copilot's coding agent and Claude (Anthropic). `AGENT_LOG.md` records the prompts and what was checked.
- **Site:** plain HTML, CSS and JavaScript, with charts drawn as SVG by the site's own code. No build step.
- **Map:** [Leaflet](https://leafletjs.com/) 1.9.4 with [OpenStreetMap](https://www.openstreetmap.org/copyright) tiles.
- **Fonts:** [Fraunces](https://fonts.google.com/specimen/Fraunces) and [Inter](https://fonts.google.com/specimen/Inter) from Google Fonts (open source).
- **Checking:** Python with pandas (`scripts/verify.py`).
- **Hosting:** GitHub Pages, published by `.github/workflows/pages.yml` on each push to main.

## Citation

College-town home sales dataset, version 1.0 (2026). University of Illinois-Deloitte Foundation Center for Business Emerging Technologies. Data collected March 2026.
