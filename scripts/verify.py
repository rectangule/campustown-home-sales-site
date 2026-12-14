#!/usr/bin/env python3
"""Independently recompute the Q1–Q6 site figures with pandas."""

import json
from pathlib import Path

import pandas as pd


DATA_FILE = Path(__file__).resolve().parents[1] / "data" / "college_town_home_sales.csv"
TEXT_COLUMNS = {
    "listing_id": "string",
    "zipcode": "string",
    "county_fips": "string",
    "parcel_number": "string",
}


def records(frame):
    return frame.astype(object).where(pd.notna(frame), None).to_dict(orient="records")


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
    print(f"Negative days on market excluded: {negative_days}")

    df["validPrice"] = df["sale_price"].between(10000, 5000000, inclusive="both")
    df["city"] = df["city"] + ", " + df["state"]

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

    output = {
        "rowCount": len(df),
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
    }
    print(json.dumps(output, indent=2, allow_nan=False))


if __name__ == "__main__":
    main()
