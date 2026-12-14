const DATA_URL = "data/college_town_home_sales.csv";

let salesPromise;

function parseCsv(text) {
  const rows = [];
  let row = [];
  let value = "";
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    const next = text[index + 1];

    if (character === '"' && quoted && next === '"') {
      value += '"';
      index += 1;
    } else if (character === '"') {
      quoted = !quoted;
    } else if (character === "," && !quoted) {
      row.push(value);
      value = "";
    } else if ((character === "\n" || character === "\r") && !quoted) {
      if (character === "\r" && next === "\n") index += 1;
      row.push(value);
      if (row.some((cell) => cell !== "")) rows.push(row);
      row = [];
      value = "";
    } else {
      value += character;
    }
  }

  if (value !== "" || row.length > 0) {
    row.push(value);
    if (row.some((cell) => cell !== "")) rows.push(row);
  }

  const headers = rows.shift();
  return rows.map((cells) => Object.fromEntries(
    headers.map((header, index) => [header, cells[index] ?? ""])
  ));
}

function numericValue(value) {
  if (value === "" || value == null) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function daysBetween(listDate, contractDate) {
  if (!listDate || !contractDate) return null;
  const listTime = Date.parse(`${listDate}T00:00:00Z`);
  const contractTime = Date.parse(`${contractDate}T00:00:00Z`);
  if (!Number.isFinite(listTime) || !Number.isFinite(contractTime)) return null;
  const days = (contractTime - listTime) / 86400000;
  return days < 0 ? null : days;
}

function yesNoUnknown(value) {
  if (value === "1") return "Yes";
  if (value === "0") return "No";
  return "Unknown";
}

function cleanRow(row) {
  const salePrice = numericValue(row.sale_price);
  const saleDate = row.sale_date || null;
  const saleYear = saleDate ? Number(saleDate.slice(0, 4)) : null;
  const saleMonth = saleDate ? Number(saleDate.slice(5, 7)) : null;
  const livingAreaSqft = numericValue(row.living_area_sqft);

  return {
    ...row,
    latitude: numericValue(row.latitude),
    longitude: numericValue(row.longitude),
    sale_price: salePrice,
    tax_annual_amount: numericValue(row.tax_annual_amount),
    bedrooms: numericValue(row.beds),
    livingAreaSqft,
    milesToCampus: numericValue(row.miles_to_campus),
    validPrice: salePrice !== null && salePrice >= 10000 && salePrice <= 5000000,
    daysOnMarket: daysBetween(row.list_date, row.contract_date),
    campusArea: row.university,
    saleYear: Number.isInteger(saleYear) ? saleYear : null,
    saleMonth: Number.isInteger(saleMonth) ? saleMonth : null,
    has_garage: yesNoUnknown(row.has_garage),
    has_basement: yesNoUnknown(row.has_basement),
    has_fireplace: yesNoUnknown(row.has_fireplace)
  };
}

export async function loadSales() {
  if (!salesPromise) {
    salesPromise = fetch(DATA_URL)
      .then((response) => {
        if (!response.ok) throw new Error(`Could not load sales data (${response.status}).`);
        return response.text();
      })
      .then((text) => {
        const rows = parseCsv(text).map(cleanRow);
        const negativeDays = rows.filter((row) => {
          const listDate = row.list_date;
          const contractDate = row.contract_date;
          if (!listDate || !contractDate) return false;
          const days = daysBetween(listDate, contractDate);
          return days === null && Date.parse(`${contractDate}T00:00:00Z`)
            < Date.parse(`${listDate}T00:00:00Z`);
        }).length;
        console.info(`Excluded ${negativeDays} rows with negative days on market.`);
        return rows;
      })
      .catch((error) => {
        salesPromise = undefined;
        throw error;
      });
  }
  return salesPromise;
}

function nonNullNumbers(values) {
  return values.filter((value) => value !== null && value !== undefined && Number.isFinite(value));
}

export function median(values) {
  const sorted = nonNullNumbers(values).sort((a, b) => a - b);
  if (sorted.length === 0) return null;
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[middle - 1] + sorted[middle]) / 2
    : sorted[middle];
}

export function mean(values) {
  const numbers = nonNullNumbers(values);
  if (numbers.length === 0) return null;
  return numbers.reduce((sum, value) => sum + value, 0) / numbers.length;
}

export function formatCurrency(value) {
  if (value === null || value === undefined) return "—";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0
  }).format(value);
}

export function formatPercent(value) {
  if (value === null || value === undefined) return "—";
  return new Intl.NumberFormat("en-US", {
    style: "percent",
    minimumFractionDigits: 1,
    maximumFractionDigits: 1
  }).format(value);
}
