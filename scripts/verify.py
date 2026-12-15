#!/usr/bin/env python3
"""Independently recompute the Q1–Q10, P1 and Data and methods figures with pandas."""

import json
import math
from pathlib import Path

import pandas as pd


DATA_FILE = Path(__file__).resolve().parents[1] / "data" / "college_town_home_sales.csv"
PRICE_MIN = 10000
PRICE_MAX = 5000000
TEXT_COLUMNS = {
    "listing_id": "string",
    "zipcode": "string",
    "county_fips": "string",
    "parcel_number": "string",
}


def records(frame):
    return frame.astype(object).where(pd.notna(frame), None).to_dict(orient="records")


def build_filters(df, candidate):
    minimum_miles = float(df["miles_to_campus"].min())
    maximum_miles = float(df["miles_to_campus"].max())
    maximum_bedrooms = int(df["bedrooms"].max())

    def bounded(value, default, minimum, maximum):
        try:
            return min(maximum, max(minimum, float(value)))
        except (TypeError, ValueError):
            return default

    campus = candidate.get("campus", "")
    city = candidate.get("city", "")
    year = str(candidate.get("year", ""))
    filters = {
        "campus": campus if campus in set(df["campusArea"]) else "",
        "city": city if city in set(df["city"]) else "",
        "year": year if year in set(df["saleYear"].dropna().astype(int).astype(str)) else "",
        "bedrooms": candidate.get("bedrooms", ""),
        "priceMin": bounded(candidate.get("priceMin"), PRICE_MIN, PRICE_MIN, PRICE_MAX),
        "priceMax": bounded(candidate.get("priceMax"), PRICE_MAX, PRICE_MIN, PRICE_MAX),
        "milesMin": bounded(candidate.get("milesMin"), minimum_miles, minimum_miles, maximum_miles),
        "milesMax": bounded(candidate.get("milesMax"), maximum_miles, minimum_miles, maximum_miles),
        "garage": candidate.get("garage", "Any"),
        "basement": candidate.get("basement", "Any"),
        "fireplace": candidate.get("fireplace", "Any"),
        "q10Budget": bounded(candidate.get("q10Budget"), PRICE_MAX, 0, PRICE_MAX),
        "q10MinBedrooms": candidate.get("q10MinBedrooms", ""),
    }

    for key in ("bedrooms", "q10MinBedrooms"):
        try:
            filters[key] = str(round(min(maximum_bedrooms, max(0, float(filters[key])))))
        except (TypeError, ValueError):
            filters[key] = ""
    for key in ("milesMin", "milesMax"):
        filters[key] = math.floor(filters[key] * 10 + 0.5) / 10
    if filters["priceMin"] > filters["priceMax"]:
        filters["priceMin"], filters["priceMax"] = filters["priceMax"], filters["priceMin"]
    if filters["milesMin"] > filters["milesMax"]:
        filters["milesMin"], filters["milesMax"] = filters["milesMax"], filters["milesMin"]
    for key in ("garage", "basement", "fireplace"):
        if filters[key] not in {"Any", "Yes", "No", "Unknown"}:
            filters[key] = "Any"
    return filters


def filter_sales(df, filters, ignore_price=False):
    mask = pd.Series(True, index=df.index)
    if not ignore_price:
        mask &= df["validPrice"]
        mask &= df["sale_price"].between(filters["priceMin"], filters["priceMax"], inclusive="both")
    if filters["campus"]:
        mask &= df["campusArea"].eq(filters["campus"])
    if filters["city"]:
        mask &= df["city"].eq(filters["city"])
    if filters["year"]:
        mask &= df["saleYear"].eq(int(filters["year"]))
    if filters["bedrooms"]:
        mask &= df["bedrooms"].eq(int(filters["bedrooms"]))
    mask &= df["miles_to_campus"].between(filters["milesMin"], filters["milesMax"], inclusive="both")
    for key in ("garage", "basement", "fireplace"):
        if filters[key] != "Any":
            mask &= df[f"{key}Status"].eq(filters[key])
    return df.loc[mask]


def grouped_answer(frame, group_column, value_column, ascending=True):
    grouped = frame.groupby(group_column)[value_column].agg(
        count="count", median="median"
    ).reset_index()
    return grouped.sort_values(["median", group_column], ascending=[ascending, True])


def month_counts(frame):
    counts = frame["sale_date"].dt.month.value_counts()
    return [{"month": month, "count": int(counts.get(month, 0))} for month in range(1, 13)]


def q10_rows(filtered, filters):
    return filtered[
        filtered["sale_price"].le(filters["q10Budget"])
        & (filtered["bedrooms"].ge(int(filters["q10MinBedrooms"])) if filters["q10MinBedrooms"] else True)
        & filtered["miles_to_campus"].notna()
    ]


def q10_histogram(frame):
    distances = frame["miles_to_campus"].dropna()
    if distances.empty:
        return []
    minimum = float(distances.min())
    maximum = float(distances.max())
    distance_range = maximum - minimum or 1
    bins = [{
        "start": minimum + distance_range * index / 10,
        "end": minimum + distance_range * (index + 1) / 10,
        "count": 0,
    } for index in range(10)]
    for distance in distances:
        index = min(9, int((distance - minimum) / distance_range * 10))
        bins[index]["count"] += 1
    return bins


def metrics_for_filters(df, filters):
    filtered = filter_sales(df, filters)
    dated = filter_sales(df, filters, ignore_price=True)
    dated = dated[dated["sale_date"].notna()]
    q7 = grouped_answer(filtered, "city", "sale_price")
    q8 = grouped_answer(
        filtered[filtered["daysOnMarket"].notna()], "city", "daysOnMarket"
    )
    monthly = month_counts(dated)
    peak_count = max(item["count"] for item in monthly)
    selected_q10 = q10_rows(filtered, filters)
    ppsf = filtered[
        filtered["living_area_sqft"].notna() & filtered["living_area_sqft"].gt(0)
    ]["sale_price"] / filtered[
        filtered["living_area_sqft"].notna() & filtered["living_area_sqft"].gt(0)
    ]["living_area_sqft"]
    return {
        "sales": int(len(filtered)),
        "medianSalePrice": clean_number(filtered["sale_price"].median()),
        "medianDaysOnMarket": clean_number(filtered["daysOnMarket"].median()),
        "medianPricePerSqft": clean_number(ppsf.median()),
        "q9DatedCount": int(len(dated)),
        "q7": None if q7.empty else {
            "city": q7.iloc[0]["city"],
            "count": int(q7.iloc[0]["count"]),
            "median": clean_number(q7.iloc[0]["median"]),
        },
        "q8": None if q8.empty else {
            "city": q8.iloc[0]["city"],
            "count": int(q8.iloc[0]["count"]),
            "median": clean_number(q8.iloc[0]["median"]),
        },
        "q9MonthlyCounts": [item["count"] for item in monthly],
        "q9PeakMonths": [item["month"] for item in monthly if item["count"] == peak_count],
        "q10Count": int(len(selected_q10)),
        "q10MedianMiles": clean_number(selected_q10["miles_to_campus"].median()),
        "q10Histogram": q10_histogram(selected_q10),
    }


def comparison_metrics(df, filtered, entity):
    kind, value = entity.split("::", 1)
    if kind == "campus":
        rows = filtered[filtered["campusArea"].eq(value)]
    else:
        rows = filtered[filtered["city"].eq(value)]
    area = rows[rows["living_area_sqft"].notna() & rows["living_area_sqft"].gt(0)]
    price_per_sqft = area["sale_price"] / area["living_area_sqft"]
    return {
        "count": int(len(rows)),
        "salePrice": clean_number(rows["sale_price"].median()),
        "daysOnMarket": clean_number(rows["daysOnMarket"].median()),
        "pricePerSqft": clean_number(price_per_sqft.median()),
        "milesToCampus": clean_number(rows["miles_to_campus"].median()),
    }


def clean_number(value):
    return None if pd.isna(value) else float(value)


def main():
    df = pd.read_csv(DATA_FILE, dtype=TEXT_COLUMNS)
    df["sale_price"] = pd.to_numeric(df["sale_price"], errors="coerce")
    df["tax_annual_amount"] = pd.to_numeric(df["tax_annual_amount"], errors="coerce")
    df["sale_date"] = pd.to_datetime(df["sale_date"], errors="coerce")
    df["saleYear"] = df["sale_date"].dt.year
    df["daysOnMarket"] = (
        pd.to_datetime(df["contract_date"], errors="coerce")
        - pd.to_datetime(df["list_date"], errors="coerce")
    ).dt.days
    negative_days = int(df["daysOnMarket"].lt(0).sum())
    df.loc[df["daysOnMarket"].lt(0), "daysOnMarket"] = pd.NA

    df["validPrice"] = df["sale_price"].between(10000, 5000000, inclusive="both")
    df["city"] = df["city"] + ", " + df["state"]
    df["campusArea"] = df["university"]
    df["bedrooms"] = pd.to_numeric(df["beds"], errors="coerce")
    df["miles_to_campus"] = pd.to_numeric(df["miles_to_campus"], errors="coerce")
    for field in ("has_garage", "has_basement", "has_fireplace"):
        df[f"{field.removeprefix('has_')}Status"] = (
            df[field].map({1: "Yes", 0: "No"}).fillna("Unknown")
        )

    q1 = df[df["validPrice"]].groupby("city")["sale_price"].agg(
        count="count", median="median"
    ).reset_index().sort_values(
        ["median", "city"], ascending=[False, True]
    )

    q2 = df.groupby("city")["sale_price"].agg(
        mean="mean", median="median"
    ).reset_index()
    q2["gap"] = (q2["mean"] - q2["median"]) / q2["median"]
    q2 = q2.sort_values(["gap", "city"], ascending=[False, True]).reset_index(drop=True)
    leader_city = q2.iloc[0]["city"]
    leader_sales = df[df["city"].eq(leader_city)]
    q2_outliers = leader_sales[leader_sales["sale_price"].gt(5000000)]
    if q2_outliers.empty:
        q2_outliers = leader_sales.nlargest(1, "sale_price")
    q2_outliers = q2_outliers[["listing_id", "sale_price"]].sort_values(
        "sale_price", ascending=False
    )

    def ranks(frame):
        return frame.groupby("city")["sale_price"].mean().rename("mean").reset_index().sort_values(
            ["mean", "city"], ascending=[False, True]
        ).assign(rank=lambda result: range(1, len(result) + 1))

    q3_all = ranks(df)
    q3_valid = ranks(df[df["validPrice"]])
    q3 = q3_all[["city", "rank"]].rename(columns={"rank": "allRank"}).merge(
        q3_valid[["city", "rank"]].rename(columns={"rank": "validRank"}),
        on="city",
    )
    q3["change"] = q3["validRank"] - q3["allRank"]
    q3_changes = q3[q3["change"].ne(0)].sort_values("city")

    yearly = df[df["validPrice"] & df["saleYear"].isin([2024, 2025])].groupby(
        ["university", "saleYear"]
    )["sale_price"].median().unstack()
    q4 = yearly.rename(columns={2024: "median2024", 2025: "median2025"}).reset_index()
    q4["change"] = (q4["median2025"] - q4["median2024"]) / q4["median2024"]
    q4 = q4.rename(columns={"university": "campus"}).sort_values(
        ["change", "campus"], ascending=[False, True]
    )

    q5 = df.dropna(subset=["daysOnMarket"]).groupby("university")["daysOnMarket"].agg(
        count="count",
        minimum="min",
        q1=lambda values: values.quantile(0.25),
        median="median",
        q3=lambda values: values.quantile(0.75),
        maximum="max",
    ).reset_index().rename(columns={"university": "campus"}).sort_values(
        ["median", "campus"], ascending=[False, True]
    )

    tax_rows = df[
        df["validPrice"]
        & df["tax_annual_amount"].gt(0)
        & df["tax_annual_amount"].lt(df["sale_price"] * 0.1)
    ]
    q6 = tax_rows.groupby("university").agg(
        count=("sale_price", "count"),
        totalTax=("tax_annual_amount", "sum"),
        totalSalePrice=("sale_price", "sum"),
    ).reset_index().rename(columns={"university": "campus"})
    q6["burden"] = q6["totalTax"] / q6["totalSalePrice"]
    q6 = q6.sort_values(["burden", "campus"], ascending=[False, True])

    defaults = build_filters(df, {})
    default_filtered = filter_sales(df, defaults)
    campus_choices = sorted(df["campusArea"].unique())
    compare_a = f"campus::{campus_choices[0]}"
    compare_b = f"campus::{campus_choices[1]}"
    q7 = grouped_answer(default_filtered, "city", "sale_price")
    q8 = grouped_answer(
        default_filtered[default_filtered["daysOnMarket"].notna()], "city", "daysOnMarket"
    )
    q9_rows = filter_sales(df, defaults, ignore_price=True)
    q9_rows = q9_rows[q9_rows["sale_date"].notna()]
    q9_monthly = month_counts(q9_rows)
    q9_peak_count = max(item["count"] for item in q9_monthly)
    default_q10 = q10_rows(default_filtered, defaults)
    q10 = {
        "count": len(default_q10),
        "medianMiles": clean_number(default_q10["miles_to_campus"].median()),
        "histogram": q10_histogram(default_q10),
    }

    filter_cases = [
        {
            "name": "three bedrooms with price ceiling clamped",
            "filters": {
                "bedrooms": "3",
                "priceMin": PRICE_MIN,
                "priceMax": 9000000,
                "q10Budget": 9000000,
                "q10MinBedrooms": "2",
            },
        },
        {
            "name": "Florida campus with feature and year filters",
            "filters": {
                "campus": "University of Florida",
                "city": "Gainesville, FL",
                "year": "2024",
                "bedrooms": "3",
                "priceMin": 250000,
                "priceMax": 9000000,
                "milesMin": 0.2,
                "milesMax": 15.1,
                "garage": "Yes",
                "basement": "Unknown",
                "fireplace": "No",
                "q10Budget": 800000,
                "q10MinBedrooms": "2",
            },
        },
        {
            "name": "Q9 retains dated sales when price range is empty",
            "filters": {
                "city": "Gainesville, FL",
                "year": "2024",
                "priceMin": 5000000,
                "priceMax": 5000000,
            },
        },
        {
            "name": "inclusive lower price boundary and below-scope budget",
            "filters": {
                "priceMin": 0,
                "priceMax": 10000,
                "q10Budget": 5000,
            },
        },
        {
            "name": "inclusive upper price boundary",
            "filters": {
                "priceMin": 5000000,
                "priceMax": 5000000,
            },
        },
    ]
    filter_checks = []
    for case in filter_cases:
        normalized = build_filters(df, case["filters"])
        filter_checks.append({
            "name": case["name"],
            "filters": normalized,
            "expected": metrics_for_filters(df, normalized),
        })

    valid = df[df["validPrice"]]
    p1_all = df.groupby("city")["sale_price"].agg(count="count", meanAll="mean", medianAll="median")
    p1_valid = valid.groupby("city")["sale_price"].agg(validCount="count", meanValid="mean", medianValid="median")
    p1 = p1_all.join(p1_valid).reset_index()
    p1["removed"] = p1["count"] - p1["validCount"]
    p1["meanChange"] = (p1["meanValid"] - p1["meanAll"]) / p1["meanAll"]
    p1 = p1.sort_values(["meanChange", "city"]).drop(columns=["count", "validCount"])
    tax_ok = valid["tax_annual_amount"].gt(0) & valid["tax_annual_amount"].lt(valid["sale_price"] * 0.1)
    living_area = pd.to_numeric(df["living_area_sqft"], errors="coerce")
    methods = {
        "rows": len(df),
        "uniqueIds": int(df["listing_id"].nunique()),
        "invalidPrice": int((~df["validPrice"]).sum()),
        "under": int(df["sale_price"].lt(PRICE_MIN).sum()),
        "over": int(df["sale_price"].gt(PRICE_MAX).sum()),
        "domBoth": int(df["daysOnMarket"].notna().sum()),
        "basementUnknown": int(df["basementStatus"].eq("Unknown").sum()),
        "fireplaceUnknown": int(df["fireplaceStatus"].eq("Unknown").sum()),
        "sqftZero": int(living_area.eq(0).sum()),
        "sqftBlank": int(living_area.isna().sum()),
        "taxExcluded": int((~tax_ok).sum()),
    }

    output = {
        "rowCount": len(df),
        "negativeDaysExcluded": negative_days,
        "validPriceCount": int(df["validPrice"].sum()),
        "q1": records(q1),
        "q2": records(q2),
        "q2Outliers": records(q2_outliers),
        "q3All": records(q3_all),
        "q3Valid": records(q3_valid),
        "q3Changes": records(q3_changes),
        "q4": records(q4),
        "q5": records(q5),
        "q6": records(q6),
        "explore": metrics_for_filters(df, defaults),
        "comparison": {
            "firstEntity": compare_a,
            "secondEntity": compare_b,
            # The site's comparison ignores the Explore filters and uses every valid-price sale.
            "first": comparison_metrics(df, df[df["validPrice"]], compare_a),
            "second": comparison_metrics(df, df[df["validPrice"]], compare_b),
        },
        "q7": records(q7),
        "q8": records(q8),
        "q9": {
            "datedSales": len(q9_rows),
            "monthlyCounts": q9_monthly,
            "peakMonths": [item["month"] for item in q9_monthly if item["count"] == q9_peak_count],
        },
        "q10": q10,
        "filterChecks": filter_checks,
        "p1": {
            "overallMeanAll": float(df["sale_price"].mean()),
            "overallMeanValid": float(valid["sale_price"].mean()),
            "overallMedianAll": float(df["sale_price"].median()),
            "overallMedianValid": float(valid["sale_price"].median()),
            "cities": records(p1),
        },
        "methods": methods,
    }
    print(json.dumps(output, indent=2, allow_nan=False))


if __name__ == "__main__":
    main()
