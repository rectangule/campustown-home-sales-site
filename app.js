import { formatCurrency, formatPercent, loadSales, mean, median } from "./data.js";
import { filterRows, initializeFilters } from "./filters.js";
import { initializeCampusMap } from "./campus-map.js";

// Chart colors come from CSS custom properties, so they follow the light and dark themes.
const colors = {
  accent: "var(--accent)",
  muted: "var(--bar-muted)",
  increase: "var(--increase)",
  decrease: "var(--decrease)",
  ink: "var(--ink)",
  grid: "var(--grid)",
  second: "var(--second)"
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
    return { city, count: prices.length, mean: average, median: typical, gap: (average - typical) / typical };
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
      p95: quantile(days, 0.95),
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
  Object.entries(attributes).forEach(([key, value]) => {
    // Presentation attributes cannot read CSS variables, so theme colors go in style.
    if ((key === "fill" || key === "stroke") && String(value).startsWith("var(")) {
      element.style.setProperty(key, value);
    } else if (value !== "") {
      element.setAttribute(key, value);
    }
  });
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
  svg.append(svgElement("desc", {}, description));
  const heading = document.createElement("p");
  heading.className = "chart-title";
  heading.textContent = title;
  const scroller = document.createElement("div");
  scroller.className = "chart-scroll";
  scroller.append(svg);
  container.replaceChildren(heading, scroller);
  return svg;
}

// Round axis steps (1, 2, 2.5 or 5 times a power of ten) so ticks read as plain numbers.
function niceStep(range, count = 4) {
  const raw = range / count;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const normalized = raw / magnitude;
  const factor = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 2.5 ? 2.5 : normalized <= 5 ? 5 : 10;
  return factor * magnitude;
}

function niceScale(maximum, count = 4) {
  if (!(maximum > 0)) return { max: 1, step: 1, ticks: [0, 1] };
  // Try a few tick counts and keep the one whose axis wastes the least space.
  let step = niceStep(maximum, count);
  let max = Math.ceil(maximum / step - 1e-9) * step;
  [count + 1, count + 2].forEach((candidateCount) => {
    const candidateStep = niceStep(maximum, candidateCount);
    const candidateMax = Math.ceil(maximum / candidateStep - 1e-9) * candidateStep;
    if (candidateMax < max - 1e-12) {
      step = candidateStep;
      max = candidateMax;
    }
  });
  const ticks = [];
  for (let value = 0; value <= max + step / 1000; value += step) ticks.push(Number(value.toPrecision(12)));
  return { max, step, ticks };
}

function formatTickPercent(value) {
  const rounded = Number((value * 100).toFixed(2));
  return `${rounded.toLocaleString("en-US", { maximumFractionDigits: 2 })}%`;
}

// Turn SVG <title> tooltips into a styled tooltip that follows the site theme.
function installChartTooltips() {
  const tooltip = document.createElement("div");
  tooltip.className = "chart-tooltip";
  tooltip.setAttribute("role", "status");
  tooltip.hidden = true;
  document.body.append(tooltip);

  function convert(root) {
    root.querySelectorAll("svg.chart title").forEach((title) => {
      const owner = title.parentElement;
      if (!owner || owner.tagName.toLowerCase() === "svg") return;
      owner.dataset.tip = title.textContent;
      owner.setAttribute("aria-label", title.textContent);
      owner.classList.add("has-tip");
      title.remove();
    });
  }

  function place(event) {
    const gap = 14;
    const { innerWidth } = window;
    const rect = tooltip.getBoundingClientRect();
    let left = event.clientX + gap;
    if (left + rect.width > innerWidth - 8) left = event.clientX - rect.width - gap;
    tooltip.style.left = `${Math.max(8, left)}px`;
    tooltip.style.top = `${Math.max(8, event.clientY - rect.height - gap)}px`;
  }

  document.addEventListener("pointerover", (event) => {
    const target = event.target.closest?.("[data-tip]");
    if (!target) return;
    tooltip.textContent = target.dataset.tip;
    tooltip.hidden = false;
    place(event);
  });
  document.addEventListener("pointermove", (event) => {
    if (!tooltip.hidden && event.target.closest?.("[data-tip]")) place(event);
  });
  document.addEventListener("pointerout", (event) => {
    if (event.target.closest?.("[data-tip]")) tooltip.hidden = true;
  });
  window.addEventListener("scroll", () => { tooltip.hidden = true; }, { passive: true });

  convert(document);
  new MutationObserver((mutations) => {
    if (mutations.some((mutation) => mutation.addedNodes.length)) convert(document);
  }).observe(document.querySelector("main"), { childList: true, subtree: true });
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

function addLegend(svg, items, x, y, spacing = 150) {
  items.forEach((item, index) => {
    const itemX = x + index * spacing;
    const swatch = item.shape === "circle"
      ? svgElement("circle", { cx: itemX + 6, cy: y - 5, r: 6, fill: item.color })
      : svgElement("rect", { x: itemX, y: y - 11, width: 12, height: 12, rx: 2, fill: item.color, class: item.className ?? "" });
    svg.append(swatch, svgElement("text", { x: itemX + 18, y, class: "legend-label" }, item.label));
  });
}

// ---- Responsive chart layout -------------------------------------------------
// Every chart is drawn at the width of its own box (1 SVG unit = 1 CSS pixel),
// so text keeps its size on a phone and no chart needs sideways scrolling.
// When the box is too narrow for a label column, labels move above the bars.

function chartWidth(container) {
  const measured = Math.round(container.getBoundingClientRect().width || container.parentElement?.getBoundingClientRect().width || 1000);
  return Math.max(260, Math.min(1100, measured));
}

function rowLayout(container, options) {
  const {
    count, left, right, rowHeight, top = 16, bottom = 52, minPlot = 340,
    keepLabelsLeft = false, narrowRight = right
  } = options;
  const width = chartWidth(container);
  const narrow = width < left + right + minPlot;
  const labelsAbove = narrow && !keepLabelsLeft;
  const layout = {
    width,
    narrow,
    labelsAbove,
    left: labelsAbove ? 0 : left,
    right: narrow ? narrowRight : right,
    rowHeight: labelsAbove ? rowHeight + 17 : rowHeight,
    band: labelsAbove ? 17 : 0,
    top
  };
  layout.plotWidth = width - layout.left - layout.right;
  layout.plotHeight = count * layout.rowHeight;
  layout.height = top + layout.plotHeight + bottom;
  layout.rowY = (index) => top + index * layout.rowHeight + layout.band;
  layout.label = (svg, index, text, barHeight, className = "chart-label") => {
    const y = layout.rowY(index);
    svg.append(layout.labelsAbove
      ? svgElement("text", { x: 0, y: y - 5, class: className }, text)
      : svgElement("text", { x: layout.left - 12, y: y + barHeight / 2 + 4, class: className, "text-anchor": "end" }, text));
  };
  return layout;
}

// Draw a chart now and again whenever its box changes width.
const responsiveCharts = new Map();

function drawResponsive(drawFunction, container, ...args) {
  responsiveCharts.set(container, { drawFunction, args, width: chartWidth(container) });
  drawFunction(container, ...args);
  keepTextInside(container);
  prepareChartAnimation(container, true);
}

// Tag bars so CSS can grow them from their baseline, and other marks so they fade in.
// Bars that extend left of a zero line grow leftward; columns grow upward.
function prepareChartAnimation(container, animate) {
  const svg = container.querySelector("svg.chart");
  if (!svg) return;
  if (!animate) return;
  const bars = [...svg.querySelectorAll("rect.peak-bar, rect.normal-bar, rect.increase-bar, rect.decrease-bar, rect.comparison-bar-a, rect.comparison-bar-b")];
  const heights = new Set(bars.map((bar) => bar.getAttribute("height")));
  const vertical = bars.length > 1 && heights.size > 1;
  const zero = svg.querySelector(".zero-line");
  const zeroX = zero ? Number(zero.getAttribute("x1")) : null;
  bars.forEach((bar, index) => {
    let direction = vertical ? "grow-up" : "grow-right";
    if (!vertical && zeroX !== null) {
      const x = Number(bar.getAttribute("x"));
      const width = Number(bar.getAttribute("width"));
      if (x < zeroX - 0.5 && x + width <= zeroX + 0.5) direction = "grow-left";
    }
    bar.classList.add("bar-anim", direction);
    bar.style.setProperty("--i", index);
  });
  [...svg.querySelectorAll("circle, .box, .connector, .slope, .median-dot, .median-marker")].forEach((mark, index) => {
    mark.classList.add("mark-anim");
    mark.style.setProperty("--i", Math.min(index, 40));
  });
  svg.querySelectorAll("text.value-label").forEach((label) => label.classList.add("label-anim"));
  svg.classList.add("animate");
}

function shortenLabel(text) {
  return text
    .replace(/^The /, "")
    .replace("University of ", "U. of ")
    .replace(" University", " U.")
    .replace("Urbana-Champaign", "Urbana-Champ.");
}

// Final pass: nudge any label that runs past the chart's edge back inside,
// shortening long campus names first if they are wider than the chart.
function keepTextInside(container) {
  const svg = container.querySelector("svg.chart");
  if (!svg) return;
  const width = svg.viewBox.baseVal.width;
  svg.querySelectorAll("text:not([transform])").forEach((text) => {
    let box = text.getBBox();
    if (box.width > width - 4 && text.textContent !== shortenLabel(text.textContent)) {
      text.textContent = shortenLabel(text.textContent);
      box = text.getBBox();
    }
    const x = Number(text.getAttribute("x")) || 0;
    if (box.x < 0) text.setAttribute("x", x - box.x + 1);
    else if (box.x + box.width > width) text.setAttribute("x", x - (box.x + box.width - width) - 1);
  });
}

let responsiveTimer;
window.addEventListener("resize", () => {
  clearTimeout(responsiveTimer);
  responsiveTimer = setTimeout(() => {
    responsiveCharts.forEach((entry, container) => {
      if (!container.isConnected) {
        responsiveCharts.delete(container);
        return;
      }
      const width = chartWidth(container);
      if (Math.abs(width - entry.width) < 8) return;
      entry.width = width;
      entry.drawFunction(container, ...entry.args);
      keepTextInside(container);
      // No replay on resize: the chart only changes shape, not data.
    });
  }, 150);
});

function valueAxis(svg, layout, dataMax, format, { position = "bottom" } = {}) {
  const { max, ticks } = niceScale(dataMax, layout.narrow ? 2 : 4);
  const y1 = layout.top - 6;
  const y2 = layout.top + layout.plotHeight;
  ticks.forEach((value) => {
    const x = layout.left + layout.plotWidth * value / max;
    svg.append(
      svgElement("line", { x1: x, y1, x2: x, y2, class: value === 0 ? "axis-line" : "grid-line" }),
      svgElement("text", {
        x, y: position === "top" ? y1 - 8 : y2 + 18, class: "tick",
        "text-anchor": value === 0 && layout.labelsAbove ? "start" : "middle"
      }, format(value))
    );
  });
  return max;
}

// Horizontal bars with a label per row (Q1, Q6, Q7, Q8, and Q9 on phones).
function drawHBars(container, options) {
  const {
    title, description, rows, format, axisTitle, left = 200, right = 110,
    narrowRight = 100, keepLabelsLeft = false, padding = 1.04
  } = options;
  const layout = rowLayout(container, {
    count: rows.length, left, right, rowHeight: 29, top: 16, bottom: 52,
    keepLabelsLeft, narrowRight
  });
  const svg = chartFrame(container, title, description, layout.width, layout.height);
  const max = valueAxis(svg, layout, Math.max(...rows.map((row) => row.value), 0) * padding, format);
  rows.forEach((row, index) => {
    const y = layout.rowY(index);
    const barWidth = Math.max(0, row.value / max * layout.plotWidth);
    const bar = svgElement("rect", {
      x: layout.left, y, width: Math.max(barWidth, 1), height: 17, rx: 3,
      class: row.highlight ? "peak-bar" : "normal-bar"
    });
    bar.append(svgElement("title", {}, row.tip));
    layout.label(svg, index, layout.labelsAbove ? (row.narrowLabel ?? row.label) : row.label, 17,
      row.highlight ? "chart-label is-strong" : "chart-label");
    svg.append(
      bar,
      svgElement("text", { x: layout.left + barWidth + 8, y: y + 13, class: "value-label" },
        layout.narrow ? (row.narrowValueText ?? row.valueText) : row.valueText)
    );
  });
  axisLabel(svg, axisTitle, layout.left + layout.plotWidth / 2, layout.height - 8);
}

// Bars that grow left or right from zero (Q4 and P1).
function drawDiverging(container, options) {
  const { title, description, rows, axisTitle, left = 400, right = 60, step: wideStep } = options;
  const layout = rowLayout(container, { count: rows.length, left, right, rowHeight: 34, top: 40, bottom: 48, narrowRight: 12 });
  const values = rows.map((row) => row.value);
  const minValue = Math.min(0, ...values);
  const maxValue = Math.max(0, ...values);
  const step = layout.narrow ? niceStep(maxValue - minValue, 3) : (wideStep ?? niceStep(maxValue - minValue, 6));
  // Leave room beyond the longest bars for their value labels.
  const pad = (maxValue - minValue) * (layout.narrow ? 0.28 : 0.1);
  const low = Math.floor((minValue - (minValue < 0 ? pad : 0)) / step) * step;
  const high = Math.ceil((maxValue + (maxValue > 0 ? pad : 0)) / step) * step;
  const scale = (value) => layout.left + (value - low) / (high - low) * layout.plotWidth;
  const center = scale(0);
  const svg = chartFrame(container, title, description, layout.width, layout.height);
  for (let value = low; value <= high + step / 1000; value += step) {
    const rounded = Number(value.toFixed(6));
    const x = scale(rounded);
    svg.append(
      svgElement("line", { x1: x, y1: layout.top - 8, x2: x, y2: layout.top + layout.plotHeight, class: "grid-line" }),
      svgElement("text", { x, y: layout.top - 16, class: "tick", "text-anchor": "middle" },
        `${rounded > 0 ? "+" : rounded < 0 ? "−" : ""}${formatTickPercent(Math.abs(rounded))}`)
    );
  }
  svg.append(svgElement("line", { x1: center, y1: layout.top - 8, x2: center, y2: layout.top + layout.plotHeight, class: "zero-line" }));
  rows.forEach((row, index) => {
    const y = layout.rowY(index);
    const barWidth = Math.abs(scale(row.value) - center);
    const x = row.value < 0 ? center - barWidth : center;
    const bar = svgElement("rect", { x, y: y + 2, width: Math.max(barWidth, 1.5), height: 18, rx: 3, class: row.className });
    bar.append(svgElement("title", {}, row.tip));
    layout.label(svg, index, row.label, 22, row.strong ? "chart-label is-strong" : "chart-label");
    svg.append(
      bar,
      svgElement("text", {
        x: row.value < 0 ? x - 6 : center + barWidth + 6,
        y: y + 15, class: "value-label", "text-anchor": row.value < 0 ? "end" : "start"
      }, row.valueText)
    );
  });
  axisLabel(svg, layout.narrow ? (options.narrowAxisTitle ?? axisTitle) : axisTitle, layout.left + layout.plotWidth / 2, layout.height - 10);
}

function drawQ1(container, data) {
  const top = data[0].median;
  drawHBars(container, {
    title: "Median valid sale price by city",
    description: "Sale prices from $10,000 through $5,000,000, inclusive. The highest city is highlighted.",
    rows: data.map((row) => ({
      label: row.city,
      value: row.median,
      valueText: formatCurrency(row.median),
      highlight: row.median === top,
      tip: `${row.city}: ${formatCurrency(row.median)}; ${sales(row.count, "valid sales")}`
    })),
    format: formatCurrency,
    axisTitle: "Median sale price (USD)",
    right: 100,
    narrowRight: 74
  });
}

function drawQ2(container, data) {
  const layout = rowLayout(container, { count: data.length, left: 170, right: 330, rowHeight: 30, top: 50, bottom: 50, minPlot: 260, narrowRight: 12 });
  const { width, narrow } = layout;
  const labelX = width - layout.right + 26;
  const max = Math.max(...data.map((row) => Math.max(row.mean, row.median))) * 1.04;
  const svg = chartFrame(container, "Mean and median sale price by city, all rows",
    "Every sale is included without a price rule. Each row joins a city's median (square) and mean (circle). The table below lists every value.",
    width, layout.height);
  addLegend(svg, [
    { label: "Mean", color: colors.accent, shape: "circle" },
    { label: "Median", color: colors.muted }
  ], layout.left, 20, 100);
  if (!narrow) svg.append(svgElement("text", { x: labelX, y: 20, class: "legend-label column-head" }, "Mean · median · gap"));
  const axisMax = valueAxis(svg, layout, max, formatCurrency);
  const scale = (value) => layout.left + value / axisMax * layout.plotWidth;
  data.forEach((row, index) => {
    const y = layout.rowY(index) + 6;
    const medianX = scale(row.median);
    const meanX = scale(row.mean);
    const leader = index === 0;
    const tip = `${row.city}: mean ${formatCurrency(row.mean)}, median ${formatCurrency(row.median)}, gap ${formatPercent(row.gap)}`;
    const connector = svgElement("line", {
      x1: Math.min(medianX, meanX), y1: y, x2: Math.max(medianX, meanX), y2: y,
      class: leader ? "connector is-highlight" : "connector"
    });
    connector.append(svgElement("title", {}, tip));
    const meanDot = svgElement("circle", { cx: meanX, cy: y, r: 5.5, fill: colors.accent });
    meanDot.append(svgElement("title", {}, tip));
    const medianDot = svgElement("rect", { x: medianX - 4.5, y: y - 4.5, width: 9, height: 9, class: "median-dot" });
    medianDot.append(svgElement("title", {}, tip));
    const labelClass = leader ? "chart-label is-strong" : "chart-label";
    layout.label(svg, index, row.city, 12, labelClass);
    svg.append(connector, medianDot, meanDot);
    if (narrow) {
      // On phones the gap goes at the right end of the label line; the table holds the dollar values.
      svg.append(svgElement("text", { x: width, y: layout.rowY(index) - 5, class: labelClass, "text-anchor": "end" },
        `gap ${row.gap > 0 ? "+" : ""}${formatPercent(row.gap)}`));
    } else {
      svg.append(svgElement("text", { x: labelX, y: y + 4, class: leader ? "value-label" : "chart-label" },
        `${formatCurrency(row.mean)} · ${formatCurrency(row.median)} · ${row.gap > 0 ? "+" : ""}${formatPercent(row.gap)}`));
    }
  });
  axisLabel(svg, "Sale price (USD), all rows", layout.left + layout.plotWidth / 2, layout.height - 8);
}

function drawQ3(container, allRows, validRows) {
  const width = chartWidth(container);
  const narrow = width < 760;
  const top = 64;
  const bottom = 40;
  const rowGap = 29;
  const plotHeight = (allRows.length - 1) * rowGap;
  const height = top + plotHeight + bottom;
  // Wide: city, mean and rank on both sides. Narrow: city on the left, rank only on the right.
  const left = narrow ? Math.min(180, width * 0.54) : 330;
  const right = narrow ? 28 : 330;
  const validByCity = new Map(validRows.map((row) => [row.city, row]));
  const yFor = (rank) => top + (rank - 1) * rowGap;
  const svg = chartFrame(container, "City mean-price rank: all rows vs. valid prices",
    "Each line joins a city's mean-price rank using all rows (left) with its rank using only $10,000 to $5,000,000 sales (right). Rank 1 is highest. Cities whose rank changes are highlighted.",
    width, height);
  svg.append(
    svgElement("text", { x: left, y: 22, class: "axis-label", "text-anchor": narrow ? "end" : "middle" }, "All rows"),
    svgElement("text", { x: width - right, y: 22, class: "axis-label", "text-anchor": narrow ? "end" : "middle" }, narrow ? "Valid prices" : "Valid prices only"),
    svgElement("text", { x: width - right, y: 38, class: "tick", "text-anchor": narrow ? "end" : "middle" }, "$10,000–$5,000,000")
  );
  const ordered = [...allRows].sort((a, b) =>
    Number(validByCity.get(a.city).rank !== a.rank) - Number(validByCity.get(b.city).rank !== b.rank));
  ordered.forEach((row) => {
    const valid = validByCity.get(row.city);
    const changed = valid.rank !== row.rank;
    const y1 = yFor(row.rank);
    const y2 = yFor(valid.rank);
    const tip = `${row.city}: rank ${row.rank} (mean ${formatCurrency(row.mean)}) → rank ${valid.rank} (mean ${formatCurrency(valid.mean)})`;
    const line = svgElement("line", { x1: left, y1, x2: width - right, y2, class: changed ? "slope is-highlight" : "slope" });
    line.append(svgElement("title", {}, tip));
    const labelClass = changed ? "chart-label is-strong" : "chart-label";
    svg.append(
      line,
      svgElement("circle", { cx: left, cy: y1, r: changed ? 5 : 4, class: changed ? "slope-dot is-highlight" : "slope-dot" }),
      svgElement("circle", { cx: width - right, cy: y2, r: changed ? 5 : 4, class: changed ? "slope-dot is-highlight" : "slope-dot" }),
      svgElement("text", { x: left - 12, y: y1 + 4, class: labelClass, "text-anchor": "end" },
        narrow ? `${row.rank}. ${row.city}` : `${row.city}  ${formatCurrency(row.mean)}  #${row.rank}`),
      svgElement("text", { x: width - right + 12, y: y2 + 4, class: labelClass },
        narrow ? `${valid.rank}` : `#${valid.rank}  ${formatCurrency(valid.mean)}  ${row.city}`)
    );
  });
  axisLabel(svg, narrow ? "Mean-price rank (1 = highest)" : "Mean-price rank (1 = highest mean); labels show city mean", width / 2, height - 6);
}

function drawQ4(container, data) {
  const largest = Math.max(...data.map((row) => row.change));
  drawDiverging(container, {
    title: "Percent change in median valid sale price, 2024 to 2025",
    description: "Campus areas use the university field. Increases are green and decreases are red.",
    rows: data.map((row) => ({
      label: row.campus,
      value: row.change,
      valueText: signedPercent(row.change),
      className: row.change < 0 ? "decrease-bar" : "increase-bar",
      strong: row.change === largest || row.change < 0,
      tip: `${row.campus}: ${formatPercent(row.change)} (${formatCurrency(row.median2024)} in 2024 to ${formatCurrency(row.median2025)} in 2025)`
    })),
    axisTitle: "Change in median valid sale price, 2024 to 2025",
    narrowAxisTitle: "Change, 2024 to 2025",
    left: 400
  });
}

function drawQ5(container, data) {
  const layout = rowLayout(container, { count: data.length, left: 400, right: 110, rowHeight: 40, top: 46, bottom: 96, narrowRight: 64 });
  const { width, height } = layout;
  const { max, ticks } = niceScale(Math.max(...data.map((row) => row.p95)) * 1.02, layout.narrow ? 2 : 5);
  const scale = (value) => layout.left + Math.min(value, max) / max * layout.plotWidth;
  const fastest = Math.min(...data.map((row) => row.median));
  const slowest = Math.max(...data.map((row) => row.median));
  const svg = chartFrame(container, "Days on market by campus area",
    "Boxes span the 25th to 75th percentile, the thick line marks the median, and whiskers run from the shortest sale to the 95th percentile. Hover for the longest sale.",
    width, height);
  ticks.forEach((value) => {
    const x = scale(value);
    svg.append(
      svgElement("line", { x1: x, y1: layout.top - 8, x2: x, y2: layout.top + layout.plotHeight, class: value === 0 ? "axis-line" : "grid-line" }),
      svgElement("text", { x, y: layout.top - 16, class: "tick", "text-anchor": value === 0 && layout.labelsAbove ? "start" : "middle" }, numberFormat.format(value))
    );
  });
  data.forEach((row, index) => {
    const y = layout.rowY(index) + 11;
    const highlight = row.median === slowest || row.median === fastest;
    const group = svgElement("g", { class: highlight ? "box is-highlight" : "box" });
    group.append(
      svgElement("line", { x1: scale(row.minimum), y1: y, x2: scale(row.p95), y2: y, class: "whisker" }),
      svgElement("line", { x1: scale(row.p95), y1: y - 6, x2: scale(row.p95), y2: y + 6, class: "whisker" }),
      svgElement("rect", { x: scale(row.q1), y: y - 10, width: Math.max(2, scale(row.q3) - scale(row.q1)), height: 20, rx: 3, class: "box-body" }),
      svgElement("line", { x1: scale(row.median), y1: y - 10, x2: scale(row.median), y2: y + 10, class: "box-median" }),
      svgElement("title", {}, `${row.campus}: median ${numberFormat.format(row.median)} days; middle half ${numberFormat.format(row.q1)}–${numberFormat.format(row.q3)} days; 95th percentile ${numberFormat.format(row.p95)} days; longest ${numberFormat.format(row.maximum)} days; ${sales(row.count)}`)
    );
    layout.label(svg, index, row.campus, 22, highlight ? "chart-label is-strong" : "chart-label");
    svg.append(group, svgElement("text", { x: scale(row.p95) + 8, y: y + 4, class: "value-label" }, `${numberFormat.format(row.median)} days`));
  });
  const legendTop = layout.top + layout.plotHeight + 26;
  const legend = [
    { label: "25th–75th percentile", color: "", className: "legend-box" },
    { label: "Median (labeled)", color: colors.accent },
    { label: "Whisker: shortest to 95th percentile", color: colors.ink }
  ];
  if (layout.narrow || layout.left + 620 > width) {
    legend.forEach((item, index) => addLegend(svg, [item], layout.left, legendTop + index * 18));
  } else {
    addLegend(svg, legend, layout.left, legendTop, 200);
  }
  axisLabel(svg, layout.narrow ? "Days from list to contract" : "Days from list date to contract date", layout.left + layout.plotWidth / 2, height - 8);
}

function drawQ6(container, data) {
  const lowest = Math.min(...data.map((row) => row.burden));
  drawHBars(container, {
    title: "Annual property tax as a share of sale price, by campus area",
    description: "Sum of annual taxes divided by sum of sale prices, for valid-price sales with tax above 0 and below 10% of the sale price. Highest and lowest are highlighted.",
    rows: data.map((row, index) => ({
      label: row.campus,
      value: row.burden,
      valueText: formatPercent(row.burden),
      highlight: index === 0 || row.burden === lowest,
      tip: `${row.campus}: ${formatPercent(row.burden)}; ${sales(row.count)}; tax total ${formatCurrency(row.totalTax)} / price total ${formatCurrency(row.totalSalePrice)}`
    })),
    format: formatTickPercent,
    axisTitle: "Annual tax ÷ sale price (sums)",
    left: 400,
    right: 70,
    narrowRight: 48,
    padding: 1
  });
}

function drawQ7(container, data) {
  const lowest = data[0].median;
  drawHBars(container, {
    title: "Median valid sale price by city for filtered sales",
    description: "Cities are sorted from lowest median to highest. Labels give the median and the number of sales.",
    rows: data.map((row) => ({
      label: row.city,
      narrowLabel: `${row.city} · ${sales(row.count)}`,
      value: row.median,
      valueText: `${formatCurrency(row.median)} · ${sales(row.count)}`,
      narrowValueText: formatCurrency(row.median),
      highlight: row.median === lowest,
      tip: `${row.city}: median ${formatCurrency(row.median)}; ${sales(row.count)}`
    })),
    format: formatCurrency,
    axisTitle: "Median valid sale price (USD)",
    right: 190,
    narrowRight: 74
  });
}

function drawQ8(container, data) {
  const shortest = data[0].median;
  drawHBars(container, {
    title: "Median days on market by city",
    description: "Only filtered sales with both listing and contract dates are included. Labels give the median and the number of sales used.",
    rows: data.map((row) => ({
      label: row.city,
      narrowLabel: `${row.city} · ${sales(row.count, "sales used")}`,
      value: row.median,
      valueText: `${numberFormat.format(row.median)} days · ${sales(row.count)}`,
      narrowValueText: `${numberFormat.format(row.median)} days`,
      highlight: row.median === shortest,
      tip: `${row.city}: median ${numberFormat.format(row.median)} days; ${sales(row.count, "sales used")}`
    })),
    format: (value) => numberFormat.format(value),
    axisTitle: "Median days on market",
    right: 190,
    narrowRight: 70
  });
}

function drawQ9(container, monthly, city, year) {
  const title = `Monthly sale counts${city ? ` in ${city}` : ""}${year ? ` for ${year}` : ""}`;
  const description = "All matching sales with a sale date are counted, regardless of sale price. Every calendar month is shown, including months with no sales.";
  const maximum = Math.max(...monthly.map((month) => month.count));
  const width = chartWidth(container);
  if (width < 600) {
    // Twelve columns do not fit a phone, so show the months as rows instead.
    drawHBars(container, {
      title,
      description,
      rows: monthly.map((month) => ({
        label: month.label,
        value: month.count,
        valueText: numberFormat.format(month.count),
        highlight: maximum > 0 && month.count === maximum,
        tip: `${month.label}: ${sales(month.count)}`
      })),
      format: (value) => numberFormat.format(value),
      axisTitle: "Number of sales",
      left: 44,
      right: 56,
      narrowRight: 56,
      keepLabelsLeft: true,
      padding: 1.02
    });
    return;
  }
  const height = 390;
  const left = 70;
  const right = 20;
  const top = 38;
  const bottom = 75;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const { max: scaleMax, ticks: countTicks } = niceScale(Math.max(1, maximum * 1.1));
  const slot = plotWidth / monthly.length;
  const barWidth = slot * 0.6;
  const svg = chartFrame(container, title, description, width, height);
  countTicks.filter((count) => Number.isInteger(count)).forEach((count) => {
    const y = top + plotHeight - count / scaleMax * plotHeight;
    svg.append(
      svgElement("line", { x1: left, y1: y, x2: width - right, y2: y, class: count === 0 ? "axis-line" : "grid-line" }),
      svgElement("text", { x: left - 10, y: y + 4, class: "tick", "text-anchor": "end" }, numberFormat.format(count))
    );
  });
  monthly.forEach((month, index) => {
    const x = left + index * slot + (slot - barWidth) / 2;
    const barHeight = month.count / scaleMax * plotHeight;
    const bar = svgElement("rect", {
      x, y: top + plotHeight - barHeight, width: barWidth, height: Math.max(1, barHeight), rx: 3,
      class: maximum > 0 && month.count === maximum ? "peak-bar" : "normal-bar"
    });
    bar.append(svgElement("title", {}, `${month.label}: ${sales(month.count)}`));
    svg.append(
      bar,
      svgElement("text", { x: x + barWidth / 2, y: height - bottom + 22, class: "chart-label", "text-anchor": "middle" }, month.label),
      svgElement("text", { x: x + barWidth / 2, y: top + plotHeight - barHeight - 7, class: "value-label", "text-anchor": "middle" }, numberFormat.format(month.count))
    );
  });
  axisLabel(svg, "Month of sale", left + plotWidth / 2, height - 8);
  svg.append(svgElement("text", {
    x: 18, y: top + plotHeight / 2, class: "axis-label", "text-anchor": "middle",
    transform: `rotate(-90 18 ${top + plotHeight / 2})`
  }, "Number of sales"));
}

function drawQ10(container, rows, medianMiles) {
  const width = chartWidth(container);
  const narrow = width < 600;
  const height = narrow ? 320 : 390;
  const left = narrow ? 66 : 70;
  const right = narrow ? 14 : 30;
  const top = 45;
  const bottom = 70;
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
  const { max: maxCount, ticks: countTicks } = niceScale(Math.max(...bins.map((bin) => bin.count), 1) * 1.05);
  const slot = plotWidth / binCount;
  const barWidth = slot * 0.8;
  const scaleX = (value) => left + (value - minimum) / range * plotWidth;
  const svg = chartFrame(container, "Distance-to-campus distribution for matching sales",
    "Histogram of miles to campus in ten equal-width bins. The dashed line marks the median distance; hover a bar for its count.",
    width, height);
  countTicks.filter((count) => Number.isInteger(count)).forEach((count) => {
    const y = top + plotHeight - count / maxCount * plotHeight;
    svg.append(
      svgElement("line", { x1: left, y1: y, x2: width - right, y2: y, class: count === 0 ? "axis-line" : "grid-line" }),
      svgElement("text", { x: left - 8, y: y + 4, class: "tick", "text-anchor": "end" }, numberFormat.format(count))
    );
  });
  bins.forEach((bin) => {
    const x = scaleX(bin.start) + (slot - barWidth) / 2;
    const barHeight = bin.count / maxCount * plotHeight;
    const bar = svgElement("rect", { x, y: top + plotHeight - barHeight, width: barWidth, height: Math.max(1, barHeight), rx: 3, class: "normal-bar" });
    bar.append(svgElement("title", {}, `${bin.start.toFixed(1)}–${bin.end.toFixed(1)} miles: ${sales(bin.count)}`));
    svg.append(bar);
  });
  const medianX = scaleX(medianMiles);
  svg.append(
    svgElement("line", { x1: medianX, y1: top, x2: medianX, y2: top + plotHeight, class: "median-marker" }),
    svgElement("text", {
      x: Math.min(Math.max(medianX, left + 50), width - right - 50), y: top - 12, class: "value-label", "text-anchor": "middle"
    }, `Median ${medianMiles.toFixed(2)} miles`)
  );
  // Label bin edges; on phones every other edge so the numbers do not collide.
  const edges = [bins[0].start, ...bins.map((bin) => bin.end)];
  edges.forEach((edge, index) => {
    if (narrow && index % 2 === 1) return;
    svg.append(svgElement("text", { x: scaleX(edge), y: top + plotHeight + 18, class: "tick", "text-anchor": "middle" }, edge.toFixed(1)));
  });
  axisLabel(svg, "Miles to campus", left + plotWidth / 2, height - 10);
  svg.append(svgElement("text", {
    x: 12, y: top + plotHeight / 2, class: "axis-label", "text-anchor": "middle",
    transform: `rotate(-90 12 ${top + plotHeight / 2})`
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
  // Draw at the box's own width so the chart never needs sideways scrolling.
  const width = Math.min(900, chartWidth(container));
  const narrow = width < 560;
  const left = narrow ? 0 : 200;
  const valueRoom = narrow ? 96 : 120;
  const plotWidth = width - left - valueRoom;
  const barHeight = 11;
  const labelRoom = narrow ? 20 : 0;
  const rowHeight = (narrow ? 64 : 46);
  const top = narrow ? 52 : 50;
  const height = top + metrics.length * rowHeight + 34;
  const svg = chartFrame(container, "Relative comparison of selected places",
    "For each metric, the higher of the two values fills the bar; exact values are labeled.",
    width, height);
  addLegend(svg, [
    { label: "First place", color: colors.accent },
    { label: "Second place", color: colors.second }
  ], left, 22, 130);
  metrics.forEach((metric, index) => {
    const y = top + index * rowHeight + labelRoom;
    const firstValue = first[metric.key];
    const secondValue = second[metric.key];
    const max = Math.max(firstValue ?? 0, secondValue ?? 0);
    const firstWidth = max ? (firstValue ?? 0) / max * plotWidth : 0;
    const secondWidth = max ? (secondValue ?? 0) / max * plotWidth : 0;
    const firstBar = svgElement("rect", { x: left, y, width: firstWidth, height: barHeight, rx: 2, class: "comparison-bar-a" });
    firstBar.append(svgElement("title", {}, `${firstLabel}: ${metricValue(metric.key, firstValue)}`));
    const secondBar = svgElement("rect", { x: left, y: y + 15, width: secondWidth, height: barHeight, rx: 2, class: "comparison-bar-b" });
    secondBar.append(svgElement("title", {}, `${secondLabel}: ${metricValue(metric.key, secondValue)}`));
    svg.append(
      narrow
        ? svgElement("text", { x: 0, y: y - 8, class: "chart-label is-strong" }, metric.label)
        : svgElement("text", { x: left - 12, y: y + 17, class: "chart-label", "text-anchor": "end" }, metric.label),
      firstBar,
      secondBar,
      svgElement("text", { x: left + firstWidth + 6, y: y + 10, class: "value-label" }, metricValue(metric.key, firstValue)),
      svgElement("text", { x: left + secondWidth + 6, y: y + 25, class: "value-label" }, metricValue(metric.key, secondValue))
    );
  });
  axisLabel(svg, narrow ? "Bars scaled to the higher value" : "Each metric scaled to the higher of the two values",
    narrow ? width / 2 : left + plotWidth / 2, height - 8);
}

let validSalesCache = null;

function validSales(rows) {
  if (!validSalesCache || validSalesCache.source !== rows) {
    validSalesCache = { source: rows, rows: rows.filter((row) => row.validPrice) };
  }
  return validSalesCache.rows;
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
  drawResponsive(drawComparisonChart, 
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
  responsiveCharts.delete(container);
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
  animateKpis(document.querySelector("#kpis"));
  // The comparison ignores the Explore filters: it always uses every valid-price sale.
  renderComparison(validSales(rows), filters);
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
    const lowest = q7ByCity.filter((row) => row.median === q7ByCity[0].median);
    q7Answer.textContent = lowest.length === 1
      ? `${lowest[0].city} has the lowest median valid sale price at ${formatCurrency(lowest[0].median)} (${sales(lowest[0].count, "matching sales")}).`
      : `${lowest.length} cities tie for the lowest median valid sale price at ${formatCurrency(lowest[0].median)}: ${lowest.map((row) => `${row.city} (${sales(row.count)})`).join("; ")}.`;
    drawResponsive(drawQ7, q7Container, q7ByCity);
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
    const shortest = q8ByCity.filter((row) => row.median === q8ByCity[0].median);
    const days = `${numberFormat.format(shortest[0].median)} ${shortest[0].median === 1 ? "day" : "days"}`;
    q8Answer.textContent = shortest.length === 1
      ? `${shortest[0].city} has the shortest median days on market at ${days} (${sales(shortest[0].count, "sales used")}).`
      : `${shortest.length} cities tie for the shortest median days on market at ${days}: ${shortest.map((row) => `${row.city} (${sales(row.count, "sales used")})`).join("; ")}.`;
    drawResponsive(drawQ8, q8Container, q8ByCity);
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
    drawResponsive(drawQ9, q9Container, q9Monthly, filters.city, filters.year);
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
    const campusLabel = filters.campus || "All campus areas";
    q10Answer.textContent = `${campusLabel}: ${sales(q10Rows.length, "matching sales")} ${q10Rows.length === 1 ? "has" : "have"} a median distance of ${q10MedianMiles.toFixed(2)} miles to campus.`;
    drawResponsive(drawQ10, q10Container, q10Rows, q10MedianMiles);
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
  const largest = data[0].meanChange;
  drawDiverging(container, {
    title: "Change in each city's mean sale price after the price rule",
    description: "Percent change from the all-rows mean to the mean of sales from $10,000 to $5,000,000. The largest change is highlighted.",
    rows: data.map((row) => ({
      label: row.city,
      value: row.meanChange,
      valueText: row.removed === 0 ? "no change" : signedPercent(row.meanChange),
      className: row.meanChange === largest && largest !== 0 ? "peak-bar" : "normal-bar",
      strong: row.meanChange === largest && largest !== 0,
      tip: `${row.city}: mean ${formatCurrency(row.meanAll)} → ${formatCurrency(row.meanValid)} (${signedPercent(row.meanChange)}); ${sales(row.removed)} removed`
    })),
    axisTitle: "Change in mean sale price (valid prices vs. all rows)",
    narrowAxisTitle: "Change in mean sale price",
    left: 220,
    step: 0.02
  });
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

  drawResponsive(drawP1, section.querySelector("#p1-chart"), cities);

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

function sales(count, word = "sales") {
  return `${numberFormat.format(count)} ${count === 1 ? word.replace(/sales/, "sale") : word}`;
}

function q2Table(data) {
  const wrap = document.createElement("div");
  wrap.className = "table-scroll";
  const table = document.createElement("table");
  table.className = "data-table";
  const caption = document.createElement("caption");
  caption.textContent = "Mean and median sale price of every city, all rows, sorted by gap. Gap = (mean − median) ÷ median.";
  const head = document.createElement("thead");
  head.innerHTML = "<tr><th scope=\"col\">City</th><th scope=\"col\">Sales</th><th scope=\"col\">Mean</th><th scope=\"col\">Median</th><th scope=\"col\">Gap</th></tr>";
  const body = document.createElement("tbody");
  data.forEach((row, index) => {
    const tr = document.createElement("tr");
    if (index === 0) tr.className = "is-changed";
    const cityCell = document.createElement("th");
    cityCell.scope = "row";
    cityCell.textContent = row.city;
    tr.append(cityCell);
    [numberFormat.format(row.count), formatCurrency(row.mean), formatCurrency(row.median), formatPercent(row.gap)]
      .forEach((value) => {
        const cell = document.createElement("td");
        cell.textContent = value;
        tr.append(cell);
      });
    body.append(tr);
  });
  table.append(caption, head, body);
  wrap.append(table);
  return wrap;
}

function renderHero(rows) {
  const dates = rows.map((row) => row.sale_date).filter(Boolean).sort();
  const monthYear = (iso) => new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric", timeZone: "UTC" })
    .format(new Date(`${iso}T00:00:00Z`));
  const values = {
    sales: numberFormat.format(rows.length),
    cities: numberFormat.format(new Set(rows.map(cityName)).size),
    campuses: numberFormat.format(new Set(rows.map((row) => row.campusArea)).size),
    median: formatCurrency(median(rows.filter((row) => row.validPrice).map((row) => row.sale_price))),
    range: dates.length ? `${monthYear(dates[0])} – ${monthYear(dates[dates.length - 1])}` : "—"
  };
  document.querySelectorAll("[data-hero]").forEach((element) => {
    element.textContent = values[element.dataset.hero] ?? "—";
  });
}

const prefersReducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

// Fade cards and chapter dividers in as they scroll into view. Charts inside a card
// start their bar animation at the same moment, so it plays where the visitor can see it.
function installReveal() {
  const selector = ".chapter, .filter-panel, .explore-section, .interactive-section, .question, .jump-menu";
  const elements = [...document.querySelectorAll(selector)];
  if (!("IntersectionObserver" in window) || prefersReducedMotion()) {
    elements.forEach((element) => element.classList.add("is-visible"));
    return;
  }
  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add("is-visible");
      observer.unobserve(entry.target);
    });
  }, { rootMargin: "0px 0px -8% 0px", threshold: 0.05 });
  elements.forEach((element) => {
    element.classList.add("reveal");
    // Anything already on screen (or above it, after a deep link) shows at once.
    if (element.getBoundingClientRect().top < window.innerHeight) element.classList.add("is-visible");
    else observer.observe(element);
  });
}

// Count a key number from its previous value to its new one. Screen readers get only
// the final value, because the region is marked busy while the numbers move.
const previousKpis = new Map();

function animateKpis(container) {
  const pattern = /^([^\d-]*)(-?[\d,]+(?:\.\d+)?)(.*)$/;
  const cards = [...container.querySelectorAll(".kpi-card")];
  const animations = [];
  cards.forEach((card) => {
    const title = card.querySelector("h3")?.textContent;
    const valueElement = card.querySelector("p");
    if (!title || !valueElement) return;
    const finalText = valueElement.textContent;
    const previousText = previousKpis.get(title);
    previousKpis.set(title, finalText);
    const next = finalText.match(pattern);
    const previous = previousText?.match(pattern);
    if (!next || !previous || previousText === finalText || prefersReducedMotion()) return;
    const decimals = (next[2].split(".")[1] ?? "").length;
    animations.push({
      element: valueElement,
      finalText,
      prefix: next[1],
      suffix: next[3],
      decimals,
      from: Number(previous[2].replace(/,/g, "")),
      to: Number(next[2].replace(/,/g, ""))
    });
  });
  if (!animations.length) return;
  container.setAttribute("aria-busy", "true");
  const start = performance.now();
  const duration = 550;
  function frame(now) {
    const progress = Math.min(1, (now - start) / duration);
    const eased = 1 - (1 - progress) ** 3;
    animations.forEach((item) => {
      if (progress >= 1) {
        item.element.textContent = item.finalText;
        return;
      }
      const value = item.from + (item.to - item.from) * eased;
      item.element.textContent = `${item.prefix}${value.toLocaleString("en-US", {
        minimumFractionDigits: item.decimals, maximumFractionDigits: item.decimals
      })}${item.suffix}`;
    });
    if (progress < 1) requestAnimationFrame(frame);
    else container.removeAttribute("aria-busy");
  }
  requestAnimationFrame(frame);
}

// Show a floating "back to top" button once the jump menu has scrolled out of view.
function installBackToTop() {
  const button = document.querySelector(".to-top");
  const menu = document.querySelector(".jump-menu");
  if (!button || !menu || !("IntersectionObserver" in window)) return;
  new IntersectionObserver(([entry]) => {
    button.hidden = entry.isIntersecting || entry.boundingClientRect.top > 0;
  }).observe(menu);
}

function buildSection(id, question, unit) {
  const section = document.createElement("section");
  section.className = "question";
  section.id = `q${id}`;
  const heading = document.createElement("h2");
  heading.className = "q-title";
  const badge = document.createElement("span");
  badge.className = "q-badge";
  badge.textContent = `Q${id}`;
  const text = document.createElement("span");
  text.textContent = question;
  heading.append(badge, text);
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
  const q1Top = results.q1.filter((row) => row.median === results.q1[0].median);
  addAnswer(q1.section, q1Top.length === 1
    ? `${q1Top[0].city} has the highest median valid sale price at ${formatCurrency(q1Top[0].median)} (${numberFormat.format(q1Top[0].count)} sales).`
    : `${q1Top.map((row) => row.city).join(" and ")} tie for the highest median valid sale price at ${formatCurrency(q1Top[0].median)}.`);
  drawResponsive(drawQ1, q1.chart, results.q1);

  const q2 = buildSection(2, "How do city mean and median prices compare?",
    "All rows are included, with no price rule. The gap is (mean − median) ÷ median.");
  const leader = results.q2Leader;
  const outlierText = results.q2Outliers.map((row) => `${formatCurrency(row.sale_price)} [listing ${row.listing_id}]`).join("; ");
  const outlierCause = results.q2OutlierKind === "above-ceiling"
    ? `sales above the $5,000,000 valid-price ceiling (${outlierText})`
    : `its highest sale (${outlierText})`;
  addAnswer(q2.section, `${leader.city} has the largest mean–median gap at ${formatPercent(leader.gap)} (mean ${formatCurrency(leader.mean)}; median ${formatCurrency(leader.median)}). The gap is driven by ${outlierCause}; those unusually high values lift the mean.`);
  drawResponsive(drawQ2, q2.chart, results.q2);
  q2.section.append(q2Table(results.q2));

  const q3 = buildSection(3, "Which city mean-price rankings change when implausible prices are excluded?",
    "Rankings use means, highest price first; rank 1 is highest. The valid-price comparison includes both $10,000 and $5,000,000.");
  const changes = results.q3Changes.map((row) => `${row.city}: ${row.allRank} → ${row.validRank} (${row.change > 0 ? "down" : "up"} ${Math.abs(row.change)})`);
  addAnswer(q3.section, changes.length
    ? `Rank changes (${changes.length} cities): ${changes.join("; ")}.`
    : "No city changes rank.");
  drawResponsive(drawQ3, q3.chart, results.q3All, results.q3Valid);

  const q4 = buildSection(4, "How did median valid prices change by campus area from 2024 to 2025?",
    "Percent change is (2025 median − 2024 median) ÷ 2024 median. Campus area is the dataset's university field.");
  const largestIncrease = results.q4.reduce((best, row) => row.change > best.change ? row : best, results.q4[0]);
  const decreases = results.q4.filter((row) => row.change < 0);
  addAnswer(q4.section, `Largest increase: ${largestIncrease.campus}, ${formatPercent(largestIncrease.change)}. Decreases: ${decreases.length ? decreases.map((row) => `${row.campus} (${formatPercent(row.change)})`).join("; ") : "none"}.`);
  drawResponsive(drawQ4, q4.chart, results.q4);

  const q5 = buildSection(5, "Where do homes spend the longest on the market?",
    "Days on market is contract date minus list date, only when both dates exist; negative durations are excluded. Boxes show the interquartile range.");
  const slowest = results.q5[0];
  const fastestMedian = Math.min(...results.q5.map((row) => row.median));
  const fastest = results.q5.filter((row) => row.median === fastestMedian);
  addAnswer(q5.section, `Slowest median: ${slowest.campus}, ${numberFormat.format(slowest.median)} days. Fastest median: ${fastest.map((row) => row.campus).join("; ")}, ${numberFormat.format(fastestMedian)} days.`);
  drawResponsive(drawQ5, q5.chart, results.q5);

  const q6 = buildSection(6, "What share of sale prices goes to annual property taxes?",
    "Tax burden = sum of annual tax ÷ sum of sale price, by campus area. Includes valid-price sales with 0 < annual tax < 10% of sale price.");
  const highest = results.q6[0];
  const lowest = results.q6.reduce((best, row) => row.burden < best.burden ? row : best, results.q6[0]);
  addAnswer(q6.section, `Highest: ${highest.campus}, ${formatPercent(highest.burden)}. Lowest: ${lowest.campus}, ${formatPercent(lowest.burden)}.`);
  drawResponsive(drawQ6, q6.chart, results.q6);

  renderHero(rows);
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

  installReveal();

  // Q1–Q6 are built after the data loads, so a link such as #q3 can only scroll once they exist.
  if (window.location.hash) {
    const target = document.getElementById(decodeURIComponent(window.location.hash.slice(1)));
    if (target) {
      // Show the linked section at once (no fade) so the scroll lands exactly on it.
      target.style.transition = "none";
      target.classList.add("is-visible");
      void target.offsetHeight;
      target.scrollIntoView({ block: "start" });
      target.style.transition = "";
    }
  }
}

initializeThemeToggle();
installChartTooltips();
installBackToTop();

loadSales()
  .then((rows) => render(makeResults(rows), rows))
  .catch((error) => {
    document.querySelector("#loading").textContent = `The dashboard could not load: ${error.message}`;
    document.querySelector("#loading").classList.add("error");
    document.querySelector("#summary").textContent = "Unable to load data";
  });
