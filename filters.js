import { median } from "./data.js";

const FEATURE_FILTERS = [
  ["garage", "has_garage"],
  ["basement", "has_basement"],
  ["fireplace", "has_fireplace"]
];
const FEATURE_VALUES = new Set(["Any", "Yes", "No", "Unknown"]);
const PRICE_MIN = 10000;
const PRICE_MAX = 5000000;

function cityName(row) {
  return `${row.city}, ${row.state}`;
}

function numberOr(value, fallback) {
  if (value === "" || value == null) return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function clamp(value, minimum, maximum) {
  return Math.min(maximum, Math.max(minimum, value));
}

function roundTenth(value) {
  return Math.round(value * 10) / 10;
}

function buildDomains(rows) {
  const distances = rows.map((row) => row.milesToCampus).filter(Number.isFinite);
  const bedrooms = rows.map((row) => row.bedrooms).filter(Number.isFinite);
  const campuses = [...new Set(rows.map((row) => row.campusArea))].sort((a, b) => a.localeCompare(b));
  const cities = [...new Set(rows.map(cityName))].sort((a, b) => a.localeCompare(b));
  const entities = [
    ...campuses.map((label) => ({ value: `campus::${label}`, label: `Campus · ${label}` })),
    ...cities.map((label) => ({ value: `city::${label}`, label: `City · ${label}` }))
  ];
  return {
    campuses: new Set(campuses),
    cities: new Set(cities),
    entities: new Set(entities.map((entity) => entity.value)),
    entityOptions: entities,
    years: new Set(rows.map((row) => row.saleYear).filter(Number.isInteger).map(String)),
    minimumMiles: Math.min(...distances),
    maximumMiles: Math.max(...distances),
    maximumBedrooms: Math.max(...bedrooms)
  };
}

function defaultFilters(domains) {
  return {
    campus: "",
    city: "",
    year: "",
    bedrooms: "",
    priceMin: PRICE_MIN,
    priceMax: PRICE_MAX,
    milesMin: domains.minimumMiles,
    milesMax: domains.maximumMiles,
    garage: "Any",
    basement: "Any",
    fireplace: "Any",
    q10Budget: PRICE_MAX,
    q10MinBedrooms: "",
    compareA: `campus::${[...domains.campuses][0]}`,
    compareB: `campus::${[...domains.campuses][1]}`
  };
}

function normalizeFilters(candidate, domains, changedKey = "") {
  const defaults = defaultFilters(domains);
  const campus = domains.campuses.has(candidate.campus) ? candidate.campus : "";
  const city = domains.cities.has(candidate.city) ? candidate.city : "";
  const year = domains.years.has(String(candidate.year)) ? String(candidate.year) : "";
  const bedroomsValue = numberOr(candidate.bedrooms, NaN);
  const bedrooms = Number.isFinite(bedroomsValue)
    ? String(Math.round(clamp(bedroomsValue, 0, domains.maximumBedrooms)))
    : "";
  let priceMin = clamp(numberOr(candidate.priceMin, defaults.priceMin), PRICE_MIN, PRICE_MAX);
  let priceMax = clamp(numberOr(candidate.priceMax, defaults.priceMax), PRICE_MIN, PRICE_MAX);
  if (priceMin > priceMax) {
    if (changedKey === "priceMin") priceMax = priceMin;
    else if (changedKey === "priceMax") priceMin = priceMax;
    else [priceMin, priceMax] = [priceMax, priceMin];
  }
  let milesMin = roundTenth(clamp(
    numberOr(candidate.milesMin, domains.minimumMiles),
    domains.minimumMiles,
    domains.maximumMiles
  ));
  let milesMax = roundTenth(clamp(
    numberOr(candidate.milesMax, domains.maximumMiles),
    domains.minimumMiles,
    domains.maximumMiles
  ));
  if (milesMin > milesMax) {
    if (changedKey === "milesMin") milesMax = milesMin;
    else if (changedKey === "milesMax") milesMin = milesMax;
    else [milesMin, milesMax] = [milesMax, milesMin];
  }
  const featureValue = (key) => FEATURE_VALUES.has(candidate[key])
    ? candidate[key]
    : "Any";
  const compareA = domains.entities.has(candidate.compareA)
    ? candidate.compareA
    : defaults.compareA;
  const compareB = domains.entities.has(candidate.compareB)
    ? candidate.compareB
    : defaults.compareB;
  const minBedroomsValue = numberOr(candidate.q10MinBedrooms, NaN);

  return {
    campus,
    city,
    year,
    bedrooms,
    priceMin,
    priceMax,
    milesMin,
    milesMax,
    garage: featureValue("garage"),
    basement: featureValue("basement"),
    fireplace: featureValue("fireplace"),
    q10Budget: clamp(numberOr(candidate.q10Budget, PRICE_MAX), 0, PRICE_MAX),
    q10MinBedrooms: Number.isFinite(minBedroomsValue)
      ? String(Math.round(clamp(minBedroomsValue, 0, domains.maximumBedrooms)))
      : "",
    compareA,
    compareB
  };
}

function readUrlFilters(domains) {
  const params = new URLSearchParams(window.location.search);
  return normalizeFilters({
    campus: params.get("campus"),
    city: params.get("city"),
    year: params.get("year"),
    bedrooms: params.get("bedrooms"),
    priceMin: params.get("priceMin"),
    priceMax: params.get("priceMax"),
    milesMin: params.get("milesMin"),
    milesMax: params.get("milesMax"),
    garage: params.get("garage"),
    basement: params.get("basement"),
    fireplace: params.get("fireplace"),
    q10Budget: params.get("q10Budget"),
    q10MinBedrooms: params.get("q10MinBedrooms"),
    compareA: params.get("compareA"),
    compareB: params.get("compareB")
  }, domains);
}

function saveUrlFilters(filters) {
  const params = new URLSearchParams();
  Object.entries(filters).forEach(([key, value]) => params.set(key, String(value)));
  const url = new URL(window.location.href);
  url.search = params.toString();
  window.history.replaceState(null, "", url);
}

export function filterRows(rows, filters, { ignorePrice = false } = {}) {
  return rows.filter((row) => {
    if (!ignorePrice && (!row.validPrice
      || row.sale_price < filters.priceMin
      || row.sale_price > filters.priceMax)) return false;
    if (filters.campus && row.campusArea !== filters.campus) return false;
    if (filters.city && cityName(row) !== filters.city) return false;
    if (filters.year && row.saleYear !== Number(filters.year)) return false;
    if (filters.bedrooms && row.bedrooms !== Number(filters.bedrooms)) return false;
    if (row.milesToCampus < filters.milesMin || row.milesToCampus > filters.milesMax) return false;
    if (FEATURE_FILTERS.some(([filterKey, field]) =>
      filters[filterKey] !== "Any" && row[field] !== filters[filterKey])) return false;
    return true;
  });
}

function filterSummary(rows) {
  const pricePerSqft = rows
    .filter((row) => row.livingAreaSqft !== null && row.livingAreaSqft > 0)
    .map((row) => row.sale_price / row.livingAreaSqft);
  return {
    sales: rows.length,
    medianSalePrice: median(rows.map((row) => row.sale_price)),
    medianDaysOnMarket: median(rows.map((row) => row.daysOnMarket)),
    medianPricePerSqft: median(pricePerSqft)
  };
}

function grouped(rows, keyOf) {
  const map = new Map();
  rows.forEach((row) => {
    const key = keyOf(row);
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(row);
  });
  return map;
}

function addOptions(select, values, placeholder) {
  values.forEach((value) => {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = value || placeholder;
    select.append(option);
  });
}

function metricsForCheck(rows, filters) {
  const filtered = filterRows(rows, filters);
  const noPriceRows = filterRows(rows, filters, { ignorePrice: true })
    .filter((row) => row.sale_date);
  const q7 = [...grouped(filtered, cityName).entries()]
    .map(([city, sales]) => ({
      city,
      count: sales.length,
      median: median(sales.map((row) => row.sale_price))
    }))
    .sort((a, b) => a.median - b.median || a.city.localeCompare(b.city))[0] ?? null;
  const q8 = [...grouped(filtered.filter((row) => row.daysOnMarket !== null), cityName).entries()]
    .map(([city, sales]) => ({
      city,
      count: sales.length,
      median: median(sales.map((row) => row.daysOnMarket))
    }))
    .sort((a, b) => a.median - b.median || a.city.localeCompare(b.city))[0] ?? null;
  const months = Array(12).fill(0);
  noPriceRows.forEach((row) => {
    if (row.saleMonth >= 1 && row.saleMonth <= 12) months[row.saleMonth - 1] += 1;
  });
  const q9PeakCount = Math.max(...months);
  const q9PeakMonths = months.flatMap((count, index) =>
    count === q9PeakCount ? [index + 1] : []);
  const q10Rows = filtered.filter((row) => row.sale_price <= filters.q10Budget
    && (!filters.q10MinBedrooms || row.bedrooms >= Number(filters.q10MinBedrooms))
    && row.milesToCampus !== null);
  const distances = q10Rows.map((row) => row.milesToCampus);
  const minimumDistance = distances.length ? Math.min(...distances) : null;
  const maximumDistance = distances.length ? Math.max(...distances) : null;
  const distanceRange = distances.length ? maximumDistance - minimumDistance || 1 : null;
  const q10Histogram = distances.length
    ? Array(10).fill(0).map((_, index) => ({
      start: minimumDistance + distanceRange * index / 10,
      end: minimumDistance + distanceRange * (index + 1) / 10,
      count: 0
    }))
    : [];
  distances.forEach((distance) => {
    const index = Math.min(9, Math.floor((distance - minimumDistance) / distanceRange * 10));
    q10Histogram[index].count += 1;
  });
  return {
    ...filterSummary(filtered),
    q9DatedCount: noPriceRows.length,
    q7,
    q8,
    q9MonthlyCounts: months,
    q9PeakMonths,
    q10Count: q10Rows.length,
    q10MedianMiles: median(distances),
    q10Histogram
  };
}

function valuesMatch(actual, expected) {
  if (Array.isArray(expected)) {
    return Array.isArray(actual) && actual.length === expected.length
      && expected.every((value, index) => valuesMatch(actual[index], value));
  }
  if (expected !== null && typeof expected === "object") {
    return actual !== null && typeof actual === "object"
      && Object.entries(expected).every(([key, value]) => valuesMatch(actual[key], value));
  }
  if (expected === null || actual === null) return expected === actual;
  if (typeof expected === "number" && typeof actual === "number") {
    return Math.abs(expected - actual) <= Math.max(1e-8, Math.abs(expected) * 1e-10);
  }
  return expected === actual;
}

export function initializeFilters(rows, onChange) {
  const domains = buildDomains(rows);
  addOptions(
    document.querySelector("#filter-campus"),
    [...domains.campuses].sort((a, b) => a.localeCompare(b)),
    "Any campus area"
  );
  addOptions(
    document.querySelector("#filter-city"),
    [...domains.cities].sort((a, b) => a.localeCompare(b)),
    "Any city"
  );
  addOptions(
    document.querySelector("#filter-year"),
    [...domains.years].sort((a, b) => Number(b) - Number(a)),
    "Any year"
  );
  const compareFirst = document.querySelector("#compare-first");
  const compareSecond = document.querySelector("#compare-second");
  domains.entityOptions.forEach((entity) => {
    for (const select of [compareFirst, compareSecond]) {
      const option = document.createElement("option");
      option.value = entity.value;
      option.textContent = entity.label;
      select.append(option);
    }
  });

  let filters = readUrlFilters(domains);
  let filteredRows = filterRows(rows, filters);

  const controls = new Map([
    ["filter-campus", "campus"],
    ["filter-city", "city"],
    ["filter-year", "year"],
    ["filter-bedrooms", "bedrooms"],
    ["filter-price-min", "priceMin"],
    ["filter-price-max", "priceMax"],
    ["filter-miles-min", "milesMin"],
    ["filter-miles-max", "milesMax"],
    ["filter-miles-min-range", "milesMin"],
    ["filter-miles-max-range", "milesMax"],
    ["filter-garage", "garage"],
    ["filter-basement", "basement"],
    ["filter-fireplace", "fireplace"],
    ["q10-budget", "q10Budget"],
    ["q10-min-bedrooms", "q10MinBedrooms"],
    ["compare-first", "compareA"],
    ["compare-second", "compareB"]
  ]);
  const distanceSliderMin = document.querySelector("#filter-miles-min-range");
  const distanceSliderMax = document.querySelector("#filter-miles-max-range");
  [distanceSliderMin, distanceSliderMax].forEach((slider) => {
    slider.min = String(domains.minimumMiles);
    slider.max = String(domains.maximumMiles);
  });
  ["filter-miles-min", "filter-miles-max"].forEach((id) => {
    const input = document.getElementById(id);
    input.min = String(domains.minimumMiles);
    input.max = String(domains.maximumMiles);
  });
  document.querySelector("#filter-bedrooms").max = String(domains.maximumBedrooms);
  document.querySelector("#q10-min-bedrooms").max = String(domains.maximumBedrooms);

  function syncControls(activeControl = null) {
    controls.forEach((key, id) => {
      const control = document.getElementById(id);
      if (control !== activeControl) control.value = String(filters[key]);
    });
    const span = domains.maximumMiles - domains.minimumMiles || 1;
    const lower = (filters.milesMin - domains.minimumMiles) / span * 100;
    const upper = (filters.milesMax - domains.minimumMiles) / span * 100;
    const range = document.querySelector("#miles-range");
    range.style.setProperty("--lower", `${lower}%`);
    range.style.setProperty("--upper", `${upper}%`);
    document.querySelector("#filter-price-min").min = String(PRICE_MIN);
    document.querySelector("#filter-price-min").max = String(PRICE_MAX);
    document.querySelector("#filter-price-max").min = String(PRICE_MIN);
    document.querySelector("#filter-price-max").max = String(PRICE_MAX);
  }

  function updateFilters(key, value, activeControl = null) {
    filters = normalizeFilters({ ...filters, [key]: value }, domains, key);
    filteredRows = filterRows(rows, filters);
    saveUrlFilters(filters);
    syncControls(activeControl);
    onChange(filteredRows, filters);
  }

  function controlValue(control, key) {
    const value = control.value;
    if (value !== "") return value;
    if (key === "priceMin") return PRICE_MIN;
    if (key === "priceMax") return PRICE_MAX;
    if (key === "milesMin") return domains.minimumMiles;
    if (key === "milesMax") return domains.maximumMiles;
    if (key === "q10Budget") return PRICE_MAX;
    return "";
  }

  controls.forEach((key, id) => {
    const control = document.getElementById(id);
    const eventName = control.tagName === "SELECT" ? "change" : "input";
    control.addEventListener(eventName, () => {
      updateFilters(key, controlValue(control, key), control);
    });
    if (eventName === "input") {
      control.addEventListener("change", () => syncControls());
    }
  });

  document.querySelector("#filter-form").addEventListener("submit", (event) => {
    event.preventDefault();
  });
  document.querySelector("#reset-filters").addEventListener("click", () => {
    filters = defaultFilters(domains);
    filteredRows = filterRows(rows, filters);
    saveUrlFilters(filters);
    syncControls();
    onChange(filteredRows, filters);
    document.querySelector("#copy-status").textContent = "";
  });
  document.querySelector("#copy-link").addEventListener("click", async () => {
    const status = document.querySelector("#copy-status");
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard access is unavailable.");
      await navigator.clipboard.writeText(window.location.href);
      status.textContent = "Link copied.";
    } catch (error) {
      status.textContent = `Copy failed: ${error.message}`;
    }
  });

  window.checkFilterResults = (checks) => {
    if (!Array.isArray(checks)) {
      throw new TypeError("Pass the filterChecks array printed by scripts/verify.py.");
    }
    return checks.map((check) => {
      const normalized = normalizeFilters(
        { ...defaultFilters(domains), ...check.filters },
        domains
      );
      const actual = metricsForCheck(rows, normalized);
      return {
        name: check.name,
        passed: valuesMatch(actual, check.expected),
        expected: check.expected,
        actual
      };
    });
  };

  saveUrlFilters(filters);
  syncControls();
  onChange(filteredRows, filters);

  return {
    get filteredRows() { return filteredRows; },
    get filters() { return filters; },
    setCampus(value) {
      const campus = value === filters.campus ? "" : value;
      updateFilters("campus", campus);
    }
  };
}
