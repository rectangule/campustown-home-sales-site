# Scripts

Run `python scripts/verify.py` (requires pandas) to independently calculate the site's Q1–Q6
figures. It reads `data/college_town_home_sales.csv`, keeps identifier columns as text, and
prints the results as JSON for comparison with the dashboard.

The site reads the CSV directly; no generated data file or build step is required. GitHub Pages
publishes the files as committed.
