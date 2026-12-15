# Scripts

Run `python scripts/verify.py` (requires pandas) to independently calculate the site's Q1–Q10
figures, the P1 before/after figures, the Data and methods counts, the default side-by-side
comparison, and five filter test cases. It reads
`data/college_town_home_sales.csv`, keeps identifier columns as text, and prints JSON for
comparison with the dashboard.

To compare the filter test cases in a browser, pass the `filterChecks` array from that JSON to
`window.checkFilterResults(filterChecks)` in the developer console. Every result should have
`passed: true`.

The site reads the CSV directly; no generated data file or build step is required. GitHub Pages
publishes the files as committed.
