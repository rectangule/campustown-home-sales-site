import { formatCurrency, formatPercent, loadSales, mean, median } from "./data.js";
import { filterRows, initializeFilters } from "./filters.js";
import { initializeCampusMap } from "./campus-map.js";

const colors = {
  accent: "#176b87",
  muted: "#9aa9b9",
  increase: "#27845b",
  decrease: "#bd4b43",
  ink: "#172033",
  grid: "#dbe3ec"
};
const numberFormat = new Intl.NumberFormat("en-US");
const svgNamespace = "http://www.w3.org/2000/svg";
const PAGE_SIZE = 25;

function initializeThemeToggle() {
  const toggle = document.querySelector("#theme-toggle");
  if (!toggle) return;

  function updateToggle(theme) {
    const dark = theme === "dark";
    document.documentElement.dataset.theme = theme;
    toggle.setAttribute("aria-pressed", String(dark));
    toggle.textContent = dark ? "Use light mode" : "Use dark mode";
    toggle.setAttribute("aria-label", dark ? "Switch to light mode" : "Switch to dark mode");
    try {
      window.localStorage.setItem("campustown-theme", theme);
    } catch {
      // The toggle still changes the current page when storage is unavailable.
    }
    window.dispatchEvent(new CustomEvent("campustown-theme-change", { detail: { theme } }));
  }

  const initialTheme = document.documentElement.dataset.theme === "dark" ? "dark" : "light";
  toggle.setAttribute("aria-pressed", String(initialTheme === "dark"));
  toggle.textContent = initialTheme === "dark" ? "Use light mode" : "Use dark mode";
  toggle.setAttribute("aria-label", initialTheme === "dark" ? "Switch to light mode" : "Switch to dark mode");
  toggle.addEventListener("click", () => {
    updateToggle(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
  });
}

const TABLE_COLUMNS = [
  { key: "listing_id", label: "Listing ID", value: (row) => row.listing_id },
  { key: "address_street", label: "Address", value: (row) => row.address_street },
  { key: "city", label: "City", value: cityName },
  { key: "campusArea", label: "Campus area", value: (row) => row.campusArea },
  { key: "sale_date", label: "Sale date", value: (row) => row.sale_date },
  { key: "sale_price", label: "Sale price", value: (row) => row.sale_price },
  { key: "bedrooms", label: "Beds", value: (row) => row.bedrooms },
  { key: "livingAreaSqft", label: "Living area (sq ft)", value: (row) => row.livingAreaSqft },
  { key: "daysOnMarket", label: "Days on market", value: (row) => row.daysOnMarket },
  { key: "milesToCampus", label: "Miles to campus", value: (row) => row.milesToCampus }
];

let tableSort = { key: "sale_date", direction: "desc" };
let tablePage = 0;

function cityName(row) {
  return `${row.city}, ${row.state}`;
}

function groups(rows, keyOf) {
  const grouped = new Map();
  rows.forEach((row) => {
    const key = keyOf(row);
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(row);
  });
  return grouped;
}

function quantile(values, fraction) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (sorted.length === 0) return null;
  const position = (sorted.length - 1) * fraction;
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (position - lower);
}

function makeResults(rows) {
  const cities = groups(rows, cityName);
  const campuses = groups(rows, (row) => row.campusArea);

  const q1 = [...cities.entries()]
    .map(([city, sales]) => ({
      city,
      count: sales.filter((row) => row.validPrice).length,
      median: median(sales.filter((row) => row.validPrice).map((row) => row.sale_price))
    }))
    .sort((a, b) => b.median - a.median || a.city.localeCompare(b.city));

  const q2 = [...cities.entries()].map(([city, sales]) => {
    const prices = sales.map((row) => row.sale_price);
    const average = mean(prices);
    const typical = median(prices);
    return { city, mean: average, median: typical, gap: (average - typical) / typical };
  }).sort((a, b) => b.gap - a.gap || a.city.localeCompare(b.city));
  const q2Leader = q2[0];
  const q2Sales = cities.get(q2Leader.city);
  let q2Outliers = q2Sales.filter((row) => row.sale_price > 5000000)
    .sort((a, b) => b.sale_price - a.sale_price);
  const q2OutlierKind = q2Outliers.length ? "above-ceiling" : "highest-sale";
  if (q2Outliers.length === 0) {
    q2Outliers = q2Sales.slice().sort((a, b) => b.sale_price - a.sale_price).slice(0, 1);
  }

  function rankByMean(validOnly) {
    return [...cities.entries()]
      .map(([city, sales]) => ({
        city,
        mean: mean(sales.filter((row) => !validOnly || row.validPrice)
          .map((row) => row.sale_price))
      }))
      .sort((a, b) => b.mean - a.mean || a.city.localeCompare(b.city))
      .map((row, index) => ({ ...row, rank: index + 1 }));
  }
  const q3All = rankByMean(false);
  const q3Valid = rankByMean(true);
  const q3ValidRanks = new Map(q3Valid.map((row) => [row.city, row.rank]));
  const q3Changes = q3All.map((row) => ({
    city: row.city,
    allRank: row.rank,
    validRank: q3ValidRanks.get(row.city),
    change: q3ValidRanks.get(row.city) - row.rank
  })).filter((row) => row.change !== 0);

  const q4 = [...campuses.entries()].map(([campus, sales]) => {
    const byYear = (year) => sales.filter((row) => row.validPrice && row.saleYear === year)
      .map((row) => row.sale_price);
    const median2024 = median(byYear(2024));
    const median2025 = median(byYear(2025));
    return {
      campus,
      median2024,
      median2025,
      change: (median2025 - median2024) / median2024
    };
  }).sort((a, b) => b.change - a.change || a.campus.localeCompare(b.campus));

  const q5 = [...campuses.entries()].map(([campus, sales]) => {
    const days = sales.map((row) => row.daysOnMarket).filter((value) => value !== null);
    return {
      campus,
      count: days.length,
      minimum: Math.min(...days),
      q1: quantile(days, 0.25),
      median: median(days),
      q3: quantile(days, 0.75),
      maximum: Math.max(...days)
    };
  }).sort((a, b) => b.median - a.median || a.campus.localeCompare(b.campus));

  const q6 = [...campuses.entries()].map(([campus, sales]) => {
    const included = sales.filter((row) => row.validPrice
      && row.tax_annual_amount !== null
      && row.tax_annual_amount > 0
      && row.tax_annual_amount < row.sale_price * 0.1);
    const totalTax = included.reduce((sum, row) => sum + row.tax_annual_amount, 0);
    const totalSalePrice = included.reduce((sum, row) => sum + row.sale_price, 0);
    return {
      campus,
      count: included.length,
      totalTax,
      totalSalePrice,
      burden: totalTax / totalSalePrice
    };
  }).sort((a, b) => b.burden - a.burden || a.campus.localeCompare(b.campus));

  return {
    q1, q2, q2Leader, q2Outliers, q2OutlierKind, q3All, q3Valid, q3Changes,
    q4, q5, q6
  };
}

function svgElement(name, attributes = {}, text = "") {
  const element = document.createElementNS(svgNamespace, name);
  Object.entries(attributes).forEach(([key, value]) => element.setAttribute(key, value));
  if (text) element.textContent = text;
  return element;
}

function chartFrame(container, title, description, width, height, className = "") {
  const svg = svgElement("svg", {
    viewBox: `0 0 ${width} ${height}`,
    role: "img",
    "aria-label": `${title}. ${description}`,
    class: `chart ${className}`
  });
  svg.append(svgElement("title", {}, title), svgElement("desc", {}, description));
  container.replaceChildren(svg);
  return svg;
}

function axisLabel(svg, text, x, y, rotate = 0) {
  const label = svgElement("text", {
    x, y, class: "axis-label", "text-anchor": "middle"
  }, text);
  if (rotate) label.setAttribute("transform", `rotate(${rotate} ${x} ${y})`);
  svg.append(label);
}

function addAnswer(section, text) {
  const answer = document.createElement("p");
  answer.className = "answer";
  answer.textContent = text;
  section.append(answer);
}

function addLegend(svg, items, x, y) {
  items.forEach((item, index) => {
    const itemX = x + index * 190;
    svg.append(
      svgElement("rect", { x: itemX, y: y - 11, width: 12, height: 12, fill: item.color }),
      svgElement("text", { x: itemX + 18, y, class: "legend-label" }, item.label)
    );
  });
}

function moneyAxis(svg, max, x, y, width, plotHeight) {
  const steps = 4;
  for (let index = 0; index <= steps; index += 1) {
    const value = max * index / steps;
    const xPosition = x + width * index / steps;
    svg.append(
      svgElement("line", {
        x1: xPosition, y1: y, x2: xPosition, y2: y + plotHeight,
        stroke: colors.grid, "stroke-dasharray": index === 0 ? "" : "3 5"
      }),
      svgElement("text", {
        x: xPosition, y: y + plotHeight + 20, class: "tick", "text-anchor": "middle"
      }, formatCurrency(value))
    );
  }
}

function drawQ1(container, data) {
  const width = 1050;
  const rowHeight = 29;
  const height = 68 + data.length * rowHeight;
  const left = 205;
  const right = 95;
  const plotWidth = width - left - right;
  const max = data[0].median * 1.12;
  const svg = chartFrame(container, "Median valid sale price by city",
    "Sale prices from $10,000 through $5,000,000, inclusive. Highest city is highlighted.",
    width, height);
  moneyAxis(svg, max, left, 20, plotWidth, height - 60);
  data.forEach((row, index) => {
    const y = 31 + index * rowHeight;
    const barWidth = row.median / max * plotWidth;
    const bar = svgElement("rect", {
      x: left, y, width: barWidth, height: 17, rx: 3,
      fill: index === 0 ? colors.accent : colors.muted
    });
    bar.append(svgElement("title", {}, `${row.city}: ${formatCurrency(row.median)}; ${numberFormat.format(row.count)} valid sales`));
    svg.append(
      svgElement("text", { x: left - 12, y: y + 13, class: "chart-label", "text-anchor": "end" }, row.city),
      bar,
      svgElement("text", { x: left + barWidth + 8, y: y + 13, class: "value-label" }, formatCurrency(row.median))
    );
  });
  axisLabel(svg, "Median sale price (USD)", left + plotWidth / 2, height - 3);
}

function drawQ2(container, data) {
  const width = 1100;
  const top = 62;
  const bottom = 65;
  const left = 335;
  const right = 35;
  const rowHeight = 32;
  const height = top + data.length * rowHeight + bottom;
  const plotWidth = width - left - right;
  const min = 10000;
  const max = 100000000;
  const scale = (value) => left + (Math.log10(value) - Math.log10(min))
    / (Math.log10(max) - Math.log10(min)) * plotWidth;
  const svg = chartFrame(container, "Mean and median sale price by city, all rows",
    "Every sale is included without a price rule. Mean and median are shown on a logarithmic price axis; hover points for exact values.",
    width, height);
  addLegend(svg, [
    { label: "Mean", color: colors.accent },
    { label: "Median", color: colors.muted }
  ], left, 32);
  [10000, 100000, 1000000, 10000000, 100000000].forEach((value) => {
    const x = scale(value);
    svg.append(
      svgElement("line", { x1: x, y1: top, x2: x, y2: height - bottom, stroke: colors.grid }),
      svgElement("text", { x, y: height - bottom + 20, class: "tick", "text-anchor": "middle" }, formatCurrency(value))
    );
  });
  data.forEach((row, index) => {
    const y = top + index * rowHeight + rowHeight / 2;
    const medianX = scale(row.median);
    const meanX = scale(row.mean);
    const connector = svgElement("line", {
      x1: Math.min(medianX, meanX), y1: y, x2: Math.max(medianX, meanX), y2: y,
      stroke: colors.muted, "stroke-width": 3
    });
    connector.append(svgElement("title", {}, `${row.city}: mean ${formatCurrency(row.mean)}, median ${formatCurrency(row.median)}, gap ${formatPercent(row.gap)}`));
    const meanDot = svgElement("circle", {
      cx: meanX, cy: y, r: 5, fill: colors.accent
    });
    meanDot.append(svgElement("title", {}, `${row.city} mean: ${formatCurrency(row.mean)}`));
    const medianDot = svgElement("rect", {
      x: medianX - 4, y: y - 4, width: 8, height: 8, fill: colors.muted
    });
    medianDot.append(svgElement("title", {}, `${row.city} median: ${formatCurrency(row.median)}`));
    svg.append(
      svgElement("text", { x: left - 12, y: y + 4, class: "chart-label", "text-anchor": "end" }, row.city),
      connector,
      medianDot,
      meanDot
    );
  });
  axisLabel(svg, "Sale price (USD; logarithmic scale)", left + plotWidth / 2, height - 8);
}

function drawQ3(container, allRows, validRows) {
  const width = 1100;
  const top = 48;
  const bottom = 65;
  const left = 250;
  const right = 250;
  const plotHeight = 520;
  const height = top + plotHeight + bottom;
  const plotWidth = width - left - right;
  const validByCity = new Map(validRows.map((row) => [row.city, row]));
  const maxRank = allRows.length;
  const svg = chartFrame(container, "City mean-price ranks with all rows and valid prices",
    "A connected line shows each city's rank before and after the $10,000 to $5,000,000 inclusive price rule. Rank 1 is highest.",
    width, height);
  addLegend(svg, [
    { label: "All sale prices", color: colors.accent },
    { label: "$10,000–$5,000,000", color: colors.decrease }
  ], left, 25);
  for (let rank = 1; rank <= maxRank; rank += 1) {
    const y = top + (rank - 1) / Math.max(1, maxRank - 1) * plotHeight;
    svg.append(
      svgElement("line", { x1: left, y1: y, x2: width - right, y2: y, stroke: colors.grid }),
      svgElement("text", { x: left - 15, y: y + 4, class: "tick", "text-anchor": "end" }, String(rank))
    );
  }
  allRows.forEach((row) => {
    const valid = validByCity.get(row.city);
    const y1 = top + (row.rank - 1) / Math.max(1, maxRank - 1) * plotHeight;
    const y2 = top + (valid.rank - 1) / Math.max(1, maxRank - 1) * plotHeight;
    const line = svgElement("line", {
      x1: left, y1, x2: width - right, y2,
      stroke: colors.muted, "stroke-width": 1.5
    });
    line.append(svgElement("title", {}, `${row.city}: rank ${row.rank} to ${valid.rank}`));
    svg.append(
      line,
      svgElement("circle", { cx: left, cy: y1, r: 4, fill: colors.accent }),
      svgElement("circle", { cx: width - right, cy: y2, r: 4, fill: colors.decrease }),
      svgElement("text", { x: left - 10, y: y1 + 4, class: "chart-label", "text-anchor": "end" }, row.city),
      svgElement("text", { x: width - right + 10, y: y2 + 4, class: "chart-label" }, row.city)
    );
  });
  axisLabel(svg, "Mean-price rank (1 = highest)", width / 2, height - 9);
  svg.append(
    svgElement("text", { x: left, y: height - 30, class: "axis-label", "text-anchor": "middle" }, "All rows"),
    svgElement("text", { x: width - right, y: height - 30, class: "axis-label", "text-anchor": "middle" }, "Valid-price rows")
  );
}

function drawQ4(container, data) {
  const width = 1100;
  const rowHeight = 38;
  const height = 100 + data.length * rowHeight;
  const left = 430;
  const center = 760;
  const halfWidth = 270;
  const max = Math.max(...data.map((row) => Math.abs(row.change))) * 1.12;
  const svg = chartFrame(container, "Percent change in median valid sale price, 2024 to 2025",
    "Campus areas use university. Positive changes are green and negative changes are red.",
    width, height);
  svg.append(
    svgElement("line", { x1: center, y1: 25, x2: center, y2: height - 55, stroke: colors.ink, "stroke-width": 1.5 }),
    svgElement("text", { x: center - halfWidth, y: 18, class: "tick", "text-anchor": "middle" }, `−${formatPercent(max)}`),
    svgElement("text", { x: center, y: 18, class: "tick", "text-anchor": "middle" }, "0%"),
    svgElement("text", { x: center + halfWidth, y: 18, class: "tick", "text-anchor": "middle" }, formatPercent(max))
  );
  data.forEach((row, index) => {
    const y = 36 + index * rowHeight;
    const barWidth = Math.abs(row.change) / max * halfWidth;
    const x = row.change < 0 ? center - barWidth : center;
    const color = row.change < 0 ? colors.decrease : colors.increase;
    const bar = svgElement("rect", { x, y, width: barWidth, height: 20, rx: 3, fill: color });
    bar.append(svgElement("title", {}, `${row.campus}: ${formatPercent(row.change)} (${formatCurrency(row.median2024)} to ${formatCurrency(row.median2025)})`));
    svg.append(
      svgElement("text", { x: left - 10, y: y + 15, class: "chart-label", "text-anchor": "end" }, row.campus),
      bar,
      svgElement("text", {
        x: row.change < 0 ? x - 8 : x + barWidth + 8,
        y: y + 15, class: "value-label",
        "text-anchor": row.change < 0 ? "end" : "start"
      }, formatPercent(row.change))
    );
  });
  axisLabel(svg, "Change in median price (2024 to 2025)", center, height - 10);
}

function drawQ5(container, data) {
  const width = 1080;
  const rowHeight = 42;
  const height = 100 + data.length * rowHeight;
  const left = 440;
  const plotWidth = 570;
  const max = Math.max(...data.map((row) => row.maximum)) * 1.04;
  const svg = chartFrame(container, "Days on market by campus area",
    "Horizontal box plots show the first quartile, median, and third quartile, with whiskers extending to the minimum and maximum observed days.",
    width, height);
  const axisY = 44;
  const plotHeight = data.length * rowHeight;
  for (let tick = 0; tick <= 4; tick += 1) {
    const value = max * tick / 4;
    const x = left + plotWidth * tick / 4;
    svg.append(
      svgElement("line", { x1: x, y1: axisY, x2: x, y2: axisY + plotHeight, stroke: colors.grid }),
      svgElement("text", { x, y: axisY - 12, class: "tick", "text-anchor": "middle" }, numberFormat.format(Math.round(value)))
    );
  }
  data.forEach((row, index) => {
    const y = axisY + (index + 0.5) * rowHeight;
    const scale = (value) => left + value / max * plotWidth;
    svg.append(
      svgElement("text", { x: left - 12, y: y + 4, class: "chart-label", "text-anchor": "end" }, row.campus),
      svgElement("line", { x1: scale(row.minimum), y1: y, x2: scale(row.maximum), y2: y, stroke: colors.ink, "stroke-width": 2 }),
      svgElement("line", { x1: scale(row.minimum), y1: y - 6, x2: scale(row.minimum), y2: y + 6, stroke: colors.ink, "stroke-width": 2 }),
      svgElement("line", { x1: scale(row.maximum), y1: y - 6, x2: scale(row.maximum), y2: y + 6, stroke: colors.ink, "stroke-width": 2 }),
      svgElement("rect", {
        x: scale(row.q1), y: y - 11, width: Math.max(1, scale(row.q3) - scale(row.q1)),
        height: 22, fill: "#dceef2", stroke: colors.accent
      }),
      svgElement("line", { x1: scale(row.median), y1: y - 11, x2: scale(row.median), y2: y + 11, stroke: colors.accent, "stroke-width": 3 }),
      svgElement("circle", { cx: scale(row.median), cy: y, r: 3, fill: colors.accent })
    );
    const tooltip = svgElement("title", {}, `${row.campus}: median ${numberFormat.format(row.median)} days; range ${row.minimum}–${row.maximum}; n=${numberFormat.format(row.count)}`);
    svg.lastElementChild.append(tooltip);
  });
  axisLabel(svg, "Days from list date to contract date", left + plotWidth / 2, height - 12);
  addLegend(svg, [{ label: "Box = 25th–75th percentile; line = median", color: "#dceef2" }], left, height - 38);
}

function drawQ6(container, data) {
  const width = 1080;
  const rowHeight = 38;
  const height = 100 + data.length * rowHeight;
  const left = 430;
  const right = 120;
  const plotWidth = width - left - right;
  const max = data[0].burden * 1.12;
  const svg = chartFrame(container, "Tax burden by campus area",
    "Sum of annual taxes divided by sum of sale prices, for valid-price sales with positive tax below 10% of sale price.",
    width, height);
  for (let tick = 0; tick <= 4; tick += 1) {
    const value = max * tick / 4;
    const x = left + plotWidth * tick / 4;
    svg.append(
      svgElement("line", { x1: x, y1: 30, x2: x, y2: height - 50, stroke: colors.grid }),
      svgElement("text", { x, y: 22, class: "tick", "text-anchor": "middle" }, formatPercent(value))
    );
  }
  data.forEach((row, index) => {
    const y = 38 + index * rowHeight;
    const barWidth = row.burden / max * plotWidth;
    const bar = svgElement("rect", { x: left, y, width: barWidth, height: 21, rx: 3, fill: colors.accent });
    bar.append(svgElement("title", {}, `${row.campus}: ${formatPercent(row.burden)}; ${numberFormat.format(row.count)} sales; tax total ${formatCurrency(row.totalTax)} / price total ${formatCurrency(row.totalSalePrice)}`));
    svg.append(
      svgElement("text", { x: left - 12, y: y + 15, class: "chart-label", "text-anchor": "end" }, row.campus),
      bar,
      svgElement("text", { x: left + barWidth + 8, y: y + 15, class: "value-label" }, formatPercent(row.burden))
    );
  });
  axisLabel(svg, "Annual tax burden (tax sum ÷ sale-price sum)", left + plotWidth / 2, height - 10);
}

function drawQ7(container, data) {
  const width = 1050;
  const left = 205;
  const right = 105;
  const rowHeight = 29;
  const height = 68 + data.length * rowHeight;
  const plotWidth = width - left - right;
  const max = data[data.length - 1].median * 1.12;
  const svg = chartFrame(container, "Median valid sale price by city for filtered sales",
    "Cities are sorted from lowest median to highest. Hover a bar for the matching sale count.",
    width, height);
  moneyAxis(svg, max, left, 20, plotWidth, height - 60);
  data.forEach((row, index) => {
    const y = 31 + index * rowHeight;
    const barWidth = row.median / max * plotWidth;
    const bar = svgElement("rect", {
      x: left, y, width: barWidth, height: 17, rx: 3,
      class: index === 0 ? "peak-bar" : "normal-bar"
    });
    bar.append(svgElement("title", {}, `${row.city}: median ${formatCurrency(row.median)}; ${numberFormat.format(row.count)} sales`));
    svg.append(
      svgElement("text", { x: left - 12, y: y + 13, class: "chart-label", "text-anchor": "end" }, row.city),
      bar,
      svgElement("text", { x: left + barWidth + 8, y: y + 13, class: "value-label" }, formatCurrency(row.median))
    );
  });
  axisLabel(svg, "Median valid sale price (USD)", left + plotWidth / 2, height - 3);
}

function drawQ8(container, data) {
  const width = 1050;
  const left = 205;
  const right = 85;
  const rowHeight = 29;
  const height = 68 + data.length * rowHeight;
  const plotWidth = width - left - right;
  const max = data[data.length - 1].median * 1.12 || 1;
  const svg = chartFrame(container, "Median days on market by city",
    "Only filtered sales with both listing and contract dates are included. Hover a bar for the number of sales used.",
    width, height);
  for (let tick = 0; tick <= 4; tick += 1) {
    const value = max * tick / 4;
    const x = left + plotWidth * tick / 4;
    svg.append(
      svgElement("line", { x1: x, y1: 20, x2: x, y2: height - 40, stroke: colors.grid }),
      svgElement("text", {
        x, y: height - 20, class: "tick", "text-anchor": "middle"
      }, numberFormat.format(Math.round(value)))
    );
  }
  data.forEach((row, index) => {
    const y = 31 + index * rowHeight;
    const barWidth = row.median / max * plotWidth;
    const bar = svgElement("rect", {
      x: left, y, width: barWidth, height: 17, rx: 3,
      class: index === 0 ? "peak-bar" : "normal-bar"
    });
    bar.append(svgElement("title", {}, `${row.city}: median ${numberFormat.format(row.median)} days; ${numberFormat.format(row.count)} sales used`));
    svg.append(
      svgElement("text", { x: left - 12, y: y + 13, class: "chart-label", "text-anchor": "end" }, row.city),
      bar,
      svgElement("text", { x: left + barWidth + 8, y: y + 13, class: "value-label" }, `${numberFormat.format(row.median)}d · n=${numberFormat.format(row.count)}`)
    );
  });
  axisLabel(svg, "Median days on market", left + plotWidth / 2, height - 3);
}

function drawQ9(container, monthly, city, year) {
  const width = 940;
  const height = 390;
  const left = 70;
  const right = 30;
  const top = 38;
  const bottom = 75;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const maximum = Math.max(...monthly.map((month) => month.count));
  const scaleMax = maximum || 1;
  const slot = plotWidth / monthly.length;
  const barWidth = slot * 0.56;
  const peakMonths = new Set(monthly.filter((month) => month.count === maximum).map((month) => month.month));
  const svg = chartFrame(container, `Monthly sale counts${city ? ` in ${city}` : ""}${year ? ` for ${year}` : ""}`,
    "All matching sales with a sale date are counted, regardless of sale price. Every calendar month is shown, including zero-count months.",
    width, height);
  for (let tick = 0; tick <= 4; tick += 1) {
    const count = scaleMax * tick / 4;
    const y = top + plotHeight - count / scaleMax * plotHeight;
    svg.append(
      svgElement("line", { x1: left, y1: y, x2: width - right, y2: y, stroke: colors.grid }),
      svgElement("text", { x: left - 10, y: y + 4, class: "tick", "text-anchor": "end" }, numberFormat.format(Math.round(count)))
    );
  }
  monthly.forEach((month, index) => {
    const x = left + index * slot + (slot - barWidth) / 2;
    const barHeight = month.count / scaleMax * plotHeight;
    const bar = svgElement("rect", {
      x, y: top + plotHeight - barHeight, width: barWidth,
      height: Math.max(1, barHeight), rx: 3,
      class: peakMonths.has(month.month) ? "peak-bar" : "normal-bar"
    });
    bar.append(svgElement("title", {}, `${month.label}: ${numberFormat.format(month.count)} sales`));
    svg.append(
      bar,
      svgElement("text", {
        x: x + barWidth / 2, y: height - bottom + 22,
        class: "chart-label", "text-anchor": "middle"
      }, month.label),
      svgElement("text", {
        x: x + barWidth / 2,
        y: Math.max(top + 12, top + plotHeight - barHeight - 7),
        class: "value-label", "text-anchor": "middle"
      }, numberFormat.format(month.count))
    );
  });
  axisLabel(svg, "Month of sale", left + plotWidth / 2, height - 8);
  const yLabel = svgElement("text", {
    x: 18, y: top + plotHeight / 2, class: "axis-label", "text-anchor": "middle",
    transform: `rotate(-90 18 ${top + plotHeight / 2})`
  }, "Number of sales");
  svg.append(yLabel);
}

function drawQ10(container, rows, medianMiles) {
  const width = 940;
  const height = 390;
  const left = 70;
  const right = 30;
  const top = 45;
  const bottom = 75;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const distances = rows.map((row) => row.milesToCampus);
  const minimum = Math.min(...distances);
  const maximum = Math.max(...distances);
  const range = maximum - minimum || 1;
  const binCount = 10;
  const bins = Array.from({ length: binCount }, (_, index) => ({
    start: minimum + range * index / binCount,
    end: minimum + range * (index + 1) / binCount,
    count: 0
  }));
  distances.forEach((distance) => {
    const index = Math.min(binCount - 1, Math.floor((distance - minimum) / range * binCount));
    bins[index].count += 1;
  });
  const maxCount = Math.max(...bins.map((bin) => bin.count), 1);
  const slot = plotWidth / binCount;
  const barWidth = slot * 0.76;
  const scaleX = (value) => left + (value - minimum) / range * plotWidth;
  const svg = chartFrame(container, "Distance-to-campus distribution for matching sales",
    "Histogram of miles to campus. The dashed marker identifies the median distance.",
    width, height);
  for (let tick = 0; tick <= 4; tick += 1) {
    const count = maxCount * tick / 4;
    const y = top + plotHeight - count / maxCount * plotHeight;
    svg.append(
      svgElement("line", { x1: left, y1: y, x2: width - right, y2: y, stroke: colors.grid }),
      svgElement("text", { x: left - 10, y: y + 4, class: "tick", "text-anchor": "end" }, numberFormat.format(Math.round(count)))
    );
  }
  bins.forEach((bin, index) => {
    const x = left + index * slot + (slot - barWidth) / 2;
    const barHeight = bin.count / maxCount * plotHeight;
    const bar = svgElement("rect", {
      x, y: top + plotHeight - barHeight,
      width: barWidth, height: Math.max(1, barHeight), rx: 3,
      class: "normal-bar"
    });
    bar.append(svgElement("title", {}, `${bin.start.toFixed(1)}–${bin.end.toFixed(1)} miles: ${numberFormat.format(bin.count)} sales`));
    svg.append(bar);
  });
  const medianX = scaleX(medianMiles);
  svg.append(
    svgElement("line", {
      x1: medianX, y1: top, x2: medianX, y2: top + plotHeight,
      class: "median-marker"
    }),
    svgElement("text", {
      x: medianX, y: top - 12, class: "value-label", "text-anchor": "middle"
    }, `Median ${medianMiles.toFixed(1)} mi`)
  );
  for (let tick = 0; tick <= 4; tick += 1) {
    const value = minimum + range * tick / 4;
    const x = left + plotWidth * tick / 4;
    svg.append(svgElement("text", {
      x, y: height - bottom + 20, class: "tick", "text-anchor": "middle"
    }, value.toFixed(1)));
  }
  axisLabel(svg, "Miles to campus", left + plotWidth / 2, height - 8);
  svg.append(svgElement("text", {
    x: 18, y: top + plotHeight / 2, class: "axis-label",
    "text-anchor": "middle", transform: `rotate(-90 18 ${top + plotHeight / 2})`
  }, "Number of sales"));
}

function compareEntityRows(rows, entity) {
  const separator = entity.indexOf("::");
  if (separator < 0) return [];
  const type = entity.slice(0, separator);
  const value = entity.slice(separator + 2);
  return rows.filter((row) => type === "campus"
    ? row.campusArea === value
    : type === "city" && cityName(row) === value);
}

function comparisonMetrics(rows) {
  return {
    count: rows.length,
    salePrice: median(rows.map((row) => row.sale_price)),
    daysOnMarket: median(rows.map((row) => row.daysOnMarket)),
    pricePerSqft: median(rows.filter((row) => row.livingAreaSqft !== null && row.livingAreaSqft > 0)
      .map((row) => row.sale_price / row.livingAreaSqft)),
    milesToCampus: median(rows.map((row) => row.milesToCampus))
  };
}

function metricValue(metric, value) {
  if (value === null || value === undefined) return "—";
  if (metric === "count") return numberFormat.format(value);
  if (metric === "salePrice" || metric === "pricePerSqft") return formatCurrency(value);
  if (metric === "daysOnMarket") return `${numberFormat.format(value)} days`;
  if (metric === "milesToCampus") return `${value.toFixed(1)} miles`;
  return String(value);
}

function drawComparisonChart(container, firstLabel, secondLabel, first, second) {
  const metrics = [
    { key: "salePrice", label: "Median sale price" },
    { key: "count", label: "Number of sales" },
    { key: "daysOnMarket", label: "Median days on market" },
    { key: "pricePerSqft", label: "Median price per sq ft" },
    { key: "milesToCampus", label: "Median miles to campus" }
  ];
  const width = 900;
  const rowHeight = 42;
  const height = 88 + metrics.length * rowHeight;
  const left = 230;
  const plotWidth = 610;
  const barHeight = 10;
  const svg = chartFrame(container, "Relative comparison of selected places",
    "For each metric, the higher of the two values is scaled to 100 percent; exact values are shown in the comparison columns.",
    width, height);
  addLegend(svg, [
    { label: "First place", color: colors.accent },
    { label: "Second place", color: "#d58637" }
  ], left, 25);
  metrics.forEach((metric, index) => {
    const y = 55 + index * rowHeight;
    const firstValue = first[metric.key];
    const secondValue = second[metric.key];
    const max = Math.max(firstValue ?? 0, secondValue ?? 0);
    const firstWidth = max ? (firstValue ?? 0) / max * plotWidth : 0;
    const secondWidth = max ? (secondValue ?? 0) / max * plotWidth : 0;
    const firstBar = svgElement("rect", {
      x: left, y, width: firstWidth, height: barHeight, rx: 2,
      class: "comparison-bar-a"
    });
    firstBar.append(svgElement("title", {}, `${firstLabel}: ${metricValue(metric.key, firstValue)}`));
    const secondBar = svgElement("rect", {
      x: left, y: y + 14, width: secondWidth, height: barHeight, rx: 2,
      class: "comparison-bar-b"
    });
    secondBar.append(svgElement("title", {}, `${secondLabel}: ${metricValue(metric.key, secondValue)}`));
    svg.append(
      svgElement("text", { x: left - 12, y: y + 14, class: "chart-label", "text-anchor": "end" }, metric.label),
      firstBar,
      secondBar
    );
  });
  axisLabel(svg, "Each metric scaled independently to its higher value (100%)", left + plotWidth / 2, height - 8);
}

function renderComparison(rows, filters) {
  const entityLabel = (entity) => {
    const separator = entity.indexOf("::");
    const type = entity.slice(0, separator);
    const value = entity.slice(separator + 2);
    return `${type === "campus" ? "Campus" : "City"} · ${value}`;
  };
  const firstLabel = entityLabel(filters.compareA);
  const secondLabel = entityLabel(filters.compareB);
  const firstRows = compareEntityRows(rows, filters.compareA);
  const secondRows = compareEntityRows(rows, filters.compareB);
  const first = comparisonMetrics(firstRows);
  const second = comparisonMetrics(secondRows);
  window.siteComparisonResults = {
    firstEntity: filters.compareA,
    secondEntity: filters.compareB,
    first,
    second
  };
  const metricRows = [
    ["Number of sales", "count"],
    ["Median sale price", "salePrice"],
    ["Median days on market", "daysOnMarket"],
    ["Median price per sq ft", "pricePerSqft"],
    ["Median miles to campus", "milesToCampus"]
  ];
  const grid = document.createElement("div");
  grid.className = "comparison-grid";
  const values = [
    ["Metric", "First place", "Second place"],
    ...metricRows.map(([label, key]) => [
      label, metricValue(key, first[key]), metricValue(key, second[key])
    ])
  ];
  values.forEach((row, rowIndex) => row.forEach((value, columnIndex) => {
    const cell = document.createElement("div");
    cell.textContent = rowIndex === 0 && columnIndex === 1
      ? firstLabel
      : rowIndex === 0 && columnIndex === 2 ? secondLabel : value;
    if (rowIndex === 0) cell.className = "comparison-head";
    if (rowIndex > 0 && columnIndex === 0) cell.className = "metric-label";
    grid.append(cell);
  }));
  document.querySelector("#comparison-results").replaceChildren(grid);
  drawComparisonChart(
    document.querySelector("#comparison-chart"),
    firstLabel,
    secondLabel,
    first,
    second
  );
}

function sortValue(row, key) {
  return TABLE_COLUMNS.find((column) => column.key === key).value(row);
}

function compareRows(a, b, key, direction) {
  const first = sortValue(a, key);
  const second = sortValue(b, key);
  if (first === null || first === undefined) return second === null || second === undefined ? 0 : 1;
  if (second === null || second === undefined) return -1;
  const comparison = typeof first === "number" && typeof second === "number"
    ? first - second
    : String(first).localeCompare(String(second), undefined, { numeric: true, sensitivity: "base" });
  return comparison * direction;
}

function sortIcon(direction) {
  const icon = svgElement("svg", {
    viewBox: "0 0 12 16",
    class: "sort-icon",
    "aria-hidden": "true",
    focusable: "false"
  });
  if (direction === "asc") {
    icon.append(svgElement("path", { d: "M6 13V3M2.5 6.5 6 3l3.5 3.5" }));
  } else if (direction === "desc") {
    icon.append(svgElement("path", { d: "M6 3v10m-3.5-3.5L6 13l3.5-3.5" }));
  } else {
    icon.append(svgElement("path", {
      d: "M6 7V2m-2 2 2-2 2 2M6 9v5m-2-2 2 2 2-2",
      opacity: "0.55"
    }));
  }
  return icon;
}

function renderSalesTable(rows) {
  const sorted = rows.slice().sort((a, b) => {
    const comparison = compareRows(a, b, tableSort.key, tableSort.direction === "asc" ? 1 : -1);
    return comparison || a.listing_id.localeCompare(b.listing_id);
  });
  const pageCount = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  tablePage = Math.min(tablePage, pageCount - 1);
  const firstIndex = tablePage * PAGE_SIZE;
  const pageRows = sorted.slice(firstIndex, firstIndex + PAGE_SIZE);
  const table = document.createElement("table");
  table.className = "sales-table";
  const caption = document.createElement("caption");
  caption.className = "visually-hidden";
  caption.textContent = "Filtered home sales. Activate a column heading to sort.";
  table.append(caption);
  const thead = document.createElement("thead");
  const headerRow = document.createElement("tr");
  TABLE_COLUMNS.forEach((column) => {
    const header = document.createElement("th");
    const active = tableSort.key === column.key;
    header.setAttribute("aria-sort", active
      ? tableSort.direction === "asc" ? "ascending" : "descending"
      : "none");
    const button = document.createElement("button");
    button.type = "button";
    button.className = "sort-button";
    button.setAttribute("aria-label", `Sort by ${column.label}${active ? `, currently ${tableSort.direction === "asc" ? "ascending" : "descending"}` : ""}`);
    const label = document.createElement("span");
    label.textContent = column.label;
    button.append(label, sortIcon(active ? tableSort.direction : ""));
    button.addEventListener("click", () => {
      if (tableSort.key === column.key) {
        tableSort.direction = tableSort.direction === "asc" ? "desc" : "asc";
      } else {
        tableSort = { key: column.key, direction: "asc" };
      }
      tablePage = 0;
      renderSalesTable(rows);
    });
    header.append(button);
    headerRow.append(header);
  });
  thead.append(headerRow);
  const tbody = document.createElement("tbody");
  pageRows.forEach((row) => {
    const tr = document.createElement("tr");
    TABLE_COLUMNS.forEach((column) => {
      const td = document.createElement("td");
      const value = column.value(row);
      if (column.key === "sale_price") td.textContent = formatCurrency(value);
      else if (column.key === "livingAreaSqft") td.textContent = value === null ? "—" : numberFormat.format(value);
      else if (column.key === "daysOnMarket") td.textContent = value === null ? "—" : numberFormat.format(value);
      else if (column.key === "milesToCampus") td.textContent = value === null ? "—" : value.toFixed(1);
      else td.textContent = value ?? "—";
      tr.append(td);
    });
    tbody.append(tr);
  });
  table.append(thead, tbody);
  document.querySelector("#sales-table-container").replaceChildren(table);
  document.querySelector("#table-summary").textContent = rows.length
    ? `Showing ${numberFormat.format(firstIndex + 1)}–${numberFormat.format(Math.min(firstIndex + PAGE_SIZE, rows.length))} of ${numberFormat.format(rows.length)}`
    : "0 matching sales";
  document.querySelector("#table-page").textContent = `Page ${numberFormat.format(tablePage + 1)} of ${numberFormat.format(pageCount)}`;
  document.querySelector("#table-previous").disabled = tablePage === 0;
  document.querySelector("#table-next").disabled = tablePage >= pageCount - 1;
}

function kpiCard(title, value) {
  const card = document.createElement("article");
  card.className = "kpi-card";
  const heading = document.createElement("h3");
  heading.textContent = title;
  const number = document.createElement("p");
  number.textContent = value;
  card.append(heading, number);
  return card;
}

function showEmpty(container, message) {
  const paragraph = document.createElement("p");
  paragraph.className = "empty-results";
  paragraph.textContent = message;
  container.replaceChildren(paragraph);
}

function renderFiltered(filteredRows, filters, rows) {
  tablePage = 0;
  const count = filteredRows.length;
  const validMedian = median(filteredRows.map((row) => row.sale_price));
  const medianDays = median(filteredRows.map((row) => row.daysOnMarket));
  const medianPricePerSqft = median(filteredRows
    .filter((row) => row.livingAreaSqft !== null && row.livingAreaSqft > 0)
    .map((row) => row.sale_price / row.livingAreaSqft));
  document.querySelector("#summary").textContent =
    `${numberFormat.format(rows.length)} sales loaded · ${numberFormat.format(filteredRows.length)} match the filters`;
  const emptyMessage = document.querySelector("#explore-empty");
  emptyMessage.hidden = count > 0;
  emptyMessage.textContent = "No sales match these filters. Try widening the price or distance range, or clearing a campus, city, bedroom, or home feature selection.";
  document.querySelector("#kpis").replaceChildren(
    kpiCard("Number of sales", numberFormat.format(count)),
    kpiCard("Median sale price", formatCurrency(validMedian)),
    kpiCard("Median days on market", medianDays === null ? "—" : `${numberFormat.format(medianDays)} days`),
    kpiCard("Median price per sq ft", formatCurrency(medianPricePerSqft))
  );
  renderComparison(filteredRows, filters);
  renderSalesTable(filteredRows);
  window.updateCampusMap?.(filteredRows, filters);

  const q7Container = document.querySelector("#q7-chart");
  const q7Answer = document.querySelector("#q7-answer");
  const q7ByCity = [...groups(filteredRows, cityName).entries()]
    .map(([city, sales]) => ({
      city,
      count: sales.length,
      median: median(sales.map((row) => row.sale_price))
    }))
    .sort((a, b) => a.median - b.median || a.city.localeCompare(b.city));
  if (q7ByCity.length === 0) {
    q7Answer.textContent = "No sales match these filters.";
    showEmpty(q7Container, "Try changing the campus, bedroom, price, distance, or feature filters.");
  } else {
    const lowest = q7ByCity[0];
    q7Answer.textContent = `${lowest.city} has the lowest median valid sale price at ${formatCurrency(lowest.median)} (${numberFormat.format(lowest.count)} matching sales).`;
    drawQ7(q7Container, q7ByCity);
  }

  const q8Container = document.querySelector("#q8-chart");
  const q8Answer = document.querySelector("#q8-answer");
  const q8ByCity = [...groups(filteredRows.filter((row) => row.daysOnMarket !== null), cityName).entries()]
    .map(([city, sales]) => ({
      city,
      count: sales.length,
      median: median(sales.map((row) => row.daysOnMarket))
    }))
    .sort((a, b) => a.median - b.median || a.city.localeCompare(b.city));
  if (q8ByCity.length === 0) {
    q8Answer.textContent = "No matching sales have both listing and contract dates.";
    showEmpty(q8Container, "Try changing the filters or select a wider date/campus range.");
  } else {
    const shortest = q8ByCity[0];
    q8Answer.textContent = `${shortest.city} has the shortest median days on market at ${numberFormat.format(shortest.median)} days (${numberFormat.format(shortest.count)} sales used).`;
    drawQ8(q8Container, q8ByCity);
  }

  const q9Rows = filterRows(rows, filters, { ignorePrice: true }).filter((row) => row.sale_date);
  const q9Container = document.querySelector("#q9-chart");
  const q9Answer = document.querySelector("#q9-answer");
  const q9Monthly = Array.from({ length: 12 }, (_, index) => ({
    month: index + 1,
    label: new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" })
      .format(new Date(Date.UTC(2020, index, 1))),
    count: 0
  }));
  const q9PeakMonths = [];
  if (q9Rows.length === 0) {
    q9Answer.textContent = "No dated sales match these filters.";
    showEmpty(q9Container, "Q9 ignores the price range. Try changing the selected city, year, campus, distance, bedroom, or home features.");
  } else {
    q9Rows.forEach((row) => {
      if (row.saleMonth >= 1 && row.saleMonth <= 12) q9Monthly[row.saleMonth - 1].count += 1;
    });
    const peakCount = Math.max(...q9Monthly.map((month) => month.count));
    const peakMonths = q9Monthly.filter((month) => month.count === peakCount);
    peakMonths.forEach((month) => q9PeakMonths.push(month.month));
    const labels = peakMonths.map((month) => month.label).join(", ");
    const yearLabel = filters.year || "all years";
    const cityLabel = filters.city || "all cities";
    q9Answer.textContent = `Peak month${peakMonths.length > 1 ? "s" : ""} for ${cityLabel} in ${yearLabel}: ${labels}, with ${numberFormat.format(peakCount)} sales${peakMonths.length > 1 ? " each" : ""}.`;
    drawQ9(q9Container, q9Monthly, filters.city, filters.year);
  }

  const q10Rows = filteredRows.filter((row) => row.sale_price <= filters.q10Budget
    && (!filters.q10MinBedrooms || row.bedrooms >= Number(filters.q10MinBedrooms))
    && row.milesToCampus !== null);
  const q10Container = document.querySelector("#q10-chart");
  const q10Answer = document.querySelector("#q10-answer");
  let q10MedianMiles = null;
  if (q10Rows.length === 0) {
    q10Answer.textContent = "No sales match this campus, budget, bedroom, and Explore filter combination.";
    showEmpty(q10Container, "Increase the budget, lower the minimum bedroom count, or adjust the shared filters.");
  } else {
    q10MedianMiles = median(q10Rows.map((row) => row.milesToCampus));
    const campusLabel = filters.campus || "all campus areas";
    q10Answer.textContent = `${campusLabel}: ${numberFormat.format(q10Rows.length)} matching sales have a median distance of ${q10MedianMiles.toFixed(1)} miles to campus.`;
    drawQ10(q10Container, q10Rows, q10MedianMiles);
  }

  window.filteredRows = filteredRows;
  window.filterState = filters;
  window.filteredQuestionResults = {
    q7: q7ByCity,
    q8: q8ByCity,
    q9: {
      datedSales: q9Rows.length,
      monthlyCounts: q9Monthly.map((month) => month.count),
      peakMonths: q9PeakMonths
    },
    q10: {
      count: q10Rows.length,
      medianMiles: q10MedianMiles
    }
  };
}

function installPagination() {
  document.querySelector("#table-previous").addEventListener("click", () => {
    tablePage = Math.max(0, tablePage - 1);
    renderSalesTable(window.filteredRows ?? []);
  });
  document.querySelector("#table-next").addEventListener("click", () => {
    tablePage += 1;
    renderSalesTable(window.filteredRows ?? []);
  });
}

function priceRuleEffect(rows, q3All, q3Valid) {
  const allRanks = new Map(q3All.map((row) => [row.city, row.rank]));
  const validRanks = new Map(q3Valid.map((row) => [row.city, row.rank]));
  const prices = (sales) => sales.map((row) => row.sale_price);
  const validPrices = (sales) => sales.filter((row) => row.validPrice).map((row) => row.sale_price);
  const cities = [...groups(rows, cityName).entries()].map(([city, sales]) => {
    const meanAll = mean(prices(sales));
    const meanValid = mean(validPrices(sales));
    return {
      city,
      removed: sales.length - validPrices(sales).length,
      meanAll,
      meanValid,
      meanChange: (meanValid - meanAll) / meanAll,
      medianAll: median(prices(sales)),
      medianValid: median(validPrices(sales)),
      rankAll: allRanks.get(city),
      rankValid: validRanks.get(city)
    };
  }).sort((a, b) => a.meanChange - b.meanChange || a.city.localeCompare(b.city));
  return {
    overall: {
      rows: rows.length,
      validRows: rows.filter((row) => row.validPrice).length,
      meanAll: mean(prices(rows)),
      meanValid: mean(validPrices(rows)),
      medianAll: median(prices(rows)),
      medianValid: median(validPrices(rows))
    },
    cities
  };
}

function signedPercent(value) {
  if (value !== 0 && Math.abs(value) < 0.0005) return `${value > 0 ? "+" : "−"}<0.1%`;
  const sign = value > 0 ? "+" : value < 0 ? "−" : "";
  return `${sign}${formatPercent(Math.abs(value))}`;
}

function drawP1(container, data) {
  const width = 1100;
  const rowHeight = 30;
  const top = 46;
  const height = top + data.length * rowHeight + 58;
  const left = 220;
  const right = 40;
  const plotWidth = width - left - right;
  const step = 0.02;
  const low = Math.floor((Math.min(0, ...data.map((row) => row.meanChange)) - 0.01) / step) * step;
  const high = Math.ceil((Math.max(0, ...data.map((row) => row.meanChange)) + 0.01) / step) * step;
  const scale = (value) => left + (value - low) / (high - low) * plotWidth;
  const center = scale(0);
  const largest = data[0].meanChange;
  const svg = chartFrame(container, "Change in each city's mean sale price after the price rule",
    "Percent change from the all-rows mean to the mean of sales from $10,000 to $5,000,000. The largest change is highlighted.",
    width, height);
  for (let value = low; value <= high + 1e-9; value += step) {
    const x = scale(value);
    svg.append(
      svgElement("line", { x1: x, y1: top - 8, x2: x, y2: top + data.length * rowHeight, stroke: colors.grid }),
      svgElement("text", { x, y: top - 16, class: "tick", "text-anchor": "middle" },
        `${value > 1e-9 ? "+" : value < -1e-9 ? "−" : ""}${formatPercent(Math.abs(value))}`)
    );
  }
  data.forEach((row, index) => {
    const y = top + index * rowHeight;
    const x = scale(Math.min(0, row.meanChange));
    const barWidth = Math.abs(scale(row.meanChange) - center);
    const bar = svgElement("rect", {
      x, y: y + 5, width: Math.max(barWidth, 1.5), height: 18, rx: 3,
      class: row.meanChange === largest && largest !== 0 ? "peak-bar" : "normal-bar"
    });
    bar.append(svgElement("title", {}, `${row.city}: mean ${formatCurrency(row.meanAll)} → ${formatCurrency(row.meanValid)} (${formatPercent(row.meanChange)}); ${numberFormat.format(row.removed)} sales removed`));
    const label = row.removed === 0 ? "no change" : signedPercent(row.meanChange);
    svg.append(
      svgElement("text", { x: left - 12, y: y + 18, class: "chart-label", "text-anchor": "end" }, row.city),
      bar,
      svgElement("text", {
        x: row.meanChange < 0 ? x - 8 : center + barWidth + 8,
        y: y + 18, class: "value-label", "text-anchor": row.meanChange < 0 ? "end" : "start"
      }, label)
    );
  });
  svg.append(svgElement("line", {
    x1: center, y1: top - 8, x2: center, y2: top + data.length * rowHeight,
    class: "zero-line"
  }));
  axisLabel(svg, "Change in mean sale price (valid prices vs. all rows)", left + plotWidth / 2, height - 14);
}

function renderP1(rows, results) {
  const section = document.querySelector("#p1");
  const effect = priceRuleEffect(rows, results.q3All, results.q3Valid);
  const { overall, cities } = effect;
  const leader = cities[0];
  const athensGapAll = (leader.meanAll - leader.medianAll) / leader.medianAll;
  const athensGapValid = (leader.meanValid - leader.medianValid) / leader.medianValid;
  const largestMedianShift = cities.reduce((best, row) =>
    Math.abs(row.medianValid - row.medianAll) > Math.abs(best.medianValid - best.medianAll) ? row : best, cities[0]);
  const rankMoves = cities.filter((row) => row.rankAll !== row.rankValid)
    .sort((a, b) => a.rankAll - b.rankAll)
    .map((row) => `${row.city} ${row.rankAll} → ${row.rankValid}`);
  const changedCities = cities.filter((row) => row.removed > 0).length;

  section.querySelector("#p1-effect").textContent =
    `Across all ${numberFormat.format(overall.rows)} sales, the rule removes ${numberFormat.format(overall.rows - overall.validRows)} rows. ` +
    `The overall mean falls from ${formatCurrency(overall.meanAll)} to ${formatCurrency(overall.meanValid)} ` +
    `(${signedPercent((overall.meanValid - overall.meanAll) / overall.meanAll)}), while the overall median stays at ${formatCurrency(overall.medianValid)}` +
    `${overall.medianAll === overall.medianValid ? "" : ` (was ${formatCurrency(overall.medianAll)})`}. ` +
    `${changedCities} of ${cities.length} cities lose at least one sale. ${leader.city} moves the most: its mean drops ` +
    `${formatPercent(Math.abs(leader.meanChange))}, from ${formatCurrency(leader.meanAll)} to ${formatCurrency(leader.meanValid)}, ` +
    `and its mean–median gap from Q2 shrinks from ${formatPercent(athensGapAll)} to ${formatPercent(athensGapValid)}. ` +
    `No city's median moves by more than ${formatCurrency(Math.abs(largestMedianShift.medianValid - largestMedianShift.medianAll))} (${largestMedianShift.city}). ` +
    `${rankMoves.length ? `The mean-price ranking changes for ${rankMoves.length} cities: ${rankMoves.join("; ")}, which is the Q3 result.` : "No city changes rank."}`;

  drawP1(section.querySelector("#p1-chart"), cities);

  const body = section.querySelector("#p1-table tbody");
  body.replaceChildren(...[...cities].sort((a, b) => a.rankAll - b.rankAll).map((row) => {
    const tr = document.createElement("tr");
    if (row.rankAll !== row.rankValid) tr.className = "is-changed";
    [
      row.city,
      numberFormat.format(row.removed),
      formatCurrency(row.meanAll),
      formatCurrency(row.meanValid),
      row.removed === 0 ? "0.0%" : signedPercent(row.meanChange),
      formatCurrency(row.medianAll),
      formatCurrency(row.medianValid),
      `${row.rankAll} → ${row.rankValid}`
    ].forEach((value, index) => {
      const cell = document.createElement(index === 0 ? "th" : "td");
      if (index === 0) cell.scope = "row";
      cell.textContent = value;
      tr.append(cell);
    });
    return tr;
  }));
  window.priceRuleEffect = effect;
}

function methodStats(rows) {
  const isBlank = (value) => value === "" || value === null || value === undefined;
  const validRows = rows.filter((row) => row.validPrice);
  const negativeDays = rows.filter((row) => row.list_date && row.contract_date
    && Date.parse(`${row.contract_date}T00:00:00Z`) < Date.parse(`${row.list_date}T00:00:00Z`)).length;
  const domBoth = rows.filter((row) => row.daysOnMarket !== null).length;
  return {
    rows: rows.length,
    uniqueIds: new Set(rows.map((row) => row.listing_id)).size,
    cities: new Set(rows.map(cityName)).size,
    campuses: new Set(rows.map((row) => row.campusArea)).size,
    invalidPrice: rows.length - validRows.length,
    under: rows.filter((row) => row.sale_price !== null && row.sale_price < 10000).length,
    over: rows.filter((row) => row.sale_price !== null && row.sale_price > 5000000).length,
    domBoth,
    domMissing: rows.length - domBoth - negativeDays,
    domNegative: negativeDays,
    basementUnknown: rows.filter((row) => row.has_basement === "Unknown").length,
    fireplaceUnknown: rows.filter((row) => row.has_fireplace === "Unknown").length,
    sqftZero: rows.filter((row) => row.livingAreaSqft === 0).length,
    sqftBlank: rows.filter((row) => isBlank(row.living_area_sqft)).length,
    taxExcluded: validRows.filter((row) => !(row.tax_annual_amount !== null
      && row.tax_annual_amount > 0
      && row.tax_annual_amount < row.sale_price * 0.1)).length
  };
}

function renderMethods(rows) {
  const stats = methodStats(rows);
  document.querySelectorAll("#methods [data-stat]").forEach((element) => {
    const value = stats[element.dataset.stat];
    element.textContent = value === undefined ? "—" : numberFormat.format(value);
  });
  window.methodStats = stats;
}

function buildSection(id, question, unit) {
  const section = document.createElement("section");
  section.className = "question";
  section.id = `q${id}`;
  const heading = document.createElement("h2");
  heading.textContent = `Q${id}. ${question}`;
  const note = document.createElement("p");
  note.className = "definition";
  note.textContent = unit;
  const chart = document.createElement("div");
  chart.className = "chart-wrap";
  section.append(heading, note, chart);
  document.querySelector("#questions").append(section);
  return { section, chart };
}

function render(results, rows) {
  document.querySelector("#loading").remove();

  const q1 = buildSection(1, "Which cities have the highest median sale prices?",
    "Valid-price scope: $10,000–$5,000,000 inclusive. The campus and year sections use the fields in each sale record.");
  addAnswer(q1.section, `${results.q1[0].city} has the highest median valid sale price at ${formatCurrency(results.q1[0].median)} (${numberFormat.format(results.q1[0].count)} sales).`);
  drawQ1(q1.chart, results.q1);

  const q2 = buildSection(2, "How do city mean and median prices compare?",
    "All rows are included, with no price rule. The gap is (mean − median) ÷ median.");
  const leader = results.q2Leader;
  const outlierText = results.q2Outliers.map((row) => `${formatCurrency(row.sale_price)} [listing ${row.listing_id}]`).join("; ");
  const outlierCause = results.q2OutlierKind === "above-ceiling"
    ? `sales above the $5,000,000 valid-price ceiling (${outlierText})`
    : `its highest sale (${outlierText})`;
  addAnswer(q2.section, `${leader.city} has the largest mean–median gap at ${formatPercent(leader.gap)} (mean ${formatCurrency(leader.mean)}; median ${formatCurrency(leader.median)}). The gap is driven by ${outlierCause}; those unusually high values lift the mean.`);
  drawQ2(q2.chart, results.q2);

  const q3 = buildSection(3, "Which city mean-price rankings change when implausible prices are excluded?",
    "Rankings use means, highest price first; rank 1 is highest. The valid-price comparison includes both $10,000 and $5,000,000.");
  const changes = results.q3Changes.map((row) => `${row.city}: ${row.allRank} → ${row.validRank} (${row.change > 0 ? "down" : "up"} ${Math.abs(row.change)})`);
  addAnswer(q3.section, changes.length
    ? `Rank changes (${changes.length} cities): ${changes.join("; ")}.`
    : "No city changes rank.");
  drawQ3(q3.chart, results.q3All, results.q3Valid);

  const q4 = buildSection(4, "How did median valid prices change by campus area from 2024 to 2025?",
    "Percent change is (2025 median − 2024 median) ÷ 2024 median. Campus area is the dataset's university field.");
  const largestIncrease = results.q4.reduce((best, row) => row.change > best.change ? row : best, results.q4[0]);
  const decreases = results.q4.filter((row) => row.change < 0);
  addAnswer(q4.section, `Largest increase: ${largestIncrease.campus}, ${formatPercent(largestIncrease.change)}. Decreases: ${decreases.length ? decreases.map((row) => `${row.campus} (${formatPercent(row.change)})`).join("; ") : "none"}.`);
  drawQ4(q4.chart, results.q4);

  const q5 = buildSection(5, "Where do homes spend the longest on the market?",
    "Days on market is contract date minus list date, only when both dates exist; negative durations are excluded. Boxes show the interquartile range.");
  const slowest = results.q5[0];
  const fastestMedian = Math.min(...results.q5.map((row) => row.median));
  const fastest = results.q5.filter((row) => row.median === fastestMedian);
  addAnswer(q5.section, `Slowest median: ${slowest.campus}, ${numberFormat.format(slowest.median)} days. Fastest median: ${fastest.map((row) => row.campus).join("; ")}, ${numberFormat.format(fastestMedian)} days.`);
  drawQ5(q5.chart, results.q5);

  const q6 = buildSection(6, "What share of sale prices goes to annual property taxes?",
    "Tax burden = sum of annual tax ÷ sum of sale price, by campus area. Includes valid-price sales with 0 < annual tax < 10% of sale price.");
  const highest = results.q6[0];
  const lowest = results.q6.reduce((best, row) => row.burden < best.burden ? row : best, results.q6[0]);
  addAnswer(q6.section, `Highest: ${highest.campus}, ${formatPercent(highest.burden)}. Lowest: ${lowest.campus}, ${formatPercent(lowest.burden)}.`);
  drawQ6(q6.chart, results.q6);

  renderP1(rows, results);
  renderMethods(rows);

  window.siteQuestionResults = results;
  window.siteSales = rows;
  installPagination();
  const filters = initializeFilters(rows, (filteredRows, filterState) => {
    renderFiltered(filteredRows, filterState, rows);
  });
  const updateMap = initializeCampusMap(rows, filters.setCampus);
  updateMap(filters.filteredRows, filters.filters);
}

initializeThemeToggle();

loadSales()
  .then((rows) => render(makeResults(rows), rows))
  .catch((error) => {
    document.querySelector("#loading").textContent = `The dashboard could not load: ${error.message}`;
    document.querySelector("#loading").classList.add("error");
    document.querySelector("#summary").textContent = "Unable to load data";
  });
