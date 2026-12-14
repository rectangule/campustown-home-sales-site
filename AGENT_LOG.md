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
