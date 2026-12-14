import { formatCurrency, median } from "./data.js";

const CAMPUS_LOCATIONS = [
  { campus: "University of Illinois Urbana-Champaign", landmark: "Foellinger Auditorium", location: [40.1059, -88.2272] },
  { campus: "University of Michigan", landmark: "The Diag", location: [42.27666, -83.73872] },
  { campus: "University of Wisconsin-Madison", landmark: "Bascom Hill", location: [43.07531, -89.40411] },
  { campus: "Purdue University", landmark: "Engineering Fountain", location: [40.42864, -86.91378] },
  { campus: "University of Florida", landmark: "Century Tower", location: [29.648834, -82.34329] },
  { campus: "The University of North Carolina at Chapel Hill", landmark: "Old Well", location: [35.912056, -79.05125] },
  { campus: "The University of Iowa", landmark: "Old Capitol", location: [41.661333, -91.535639] },
  { campus: "University of California, Davis", landmark: "Shields Library", location: [38.53972, -121.74917] },
  { campus: "University of Georgia", landmark: "Median of campus sales", coordinateSource: "sales" },
  { campus: "University of Virginia", landmark: "Median of campus sales", coordinateSource: "sales" },
  { campus: "The Pennsylvania State University", landmark: "Median of campus sales", coordinateSource: "sales" }
];

const LIGHT_TILES = "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";
const DARK_TILES = "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png";
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>';

function popupContent(location, count, medianPrice, selected) {
  const content = document.createElement("div");
  content.className = "campus-popup";
  const heading = document.createElement("h3");
  heading.textContent = location.campus;
  const point = document.createElement("p");
  point.textContent = location.landmark;
  const sales = document.createElement("p");
  sales.textContent = `${count.toLocaleString("en-US")} matching valid-price sales`;
  const median = document.createElement("p");
  median.textContent = `Median sale price: ${formatCurrency(medianPrice)}`;
  const action = document.createElement("button");
  action.type = "button";
  action.className = selected ? "secondary-button" : "";
  action.textContent = selected ? "Clear campus filter" : "Filter to this campus";
  content.append(heading, point, sales, median, action);
  return { content, action };
}

function coordinatesForCampus(location, rows) {
  if (location.location) return location.location;
  const campusSales = rows.filter((row) => row.campusArea === location.campus);
  return [
    median(campusSales.map((row) => row.latitude)),
    median(campusSales.map((row) => row.longitude))
  ];
}

function filteredStats(rows) {
  const stats = new Map();
  rows.forEach((row) => {
    if (!stats.has(row.campusArea)) stats.set(row.campusArea, []);
    stats.get(row.campusArea).push(row);
  });
  return stats;
}

function tileUrl(dark) {
  return dark ? DARK_TILES : LIGHT_TILES;
}

function readTheme() {
  let saved = null;
  try {
    saved = window.localStorage.getItem("campustown-theme");
  } catch {
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  if (saved === "dark" || saved === "light") return saved;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function saveTheme(theme) {
  try {
    window.localStorage.setItem("campustown-theme", theme);
  } catch {
    return;
  }
}

export function initializeCampusMap(rows, setCampus) {
  const container = document.querySelector("#campus-map");
  const toggle = document.querySelector("#theme-toggle");
  const allButton = document.querySelector("#map-all");
  container.replaceChildren();
  if (!window.L) {
    container.textContent = "The map library did not load. Check your connection and reload the page.";
    container.classList.add("map-error");
    return () => {};
  }

  const map = window.L.map(container, { scrollWheelZoom: false });
  let dark = readTheme() === "dark";
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  toggle.setAttribute("aria-pressed", String(dark));
  toggle.textContent = dark ? "Use light map" : "Use dark map";
  let tiles = window.L.tileLayer(tileUrl(dark), {
    attribution: ATTRIBUTION,
    maxZoom: 19
  }).addTo(map);
  const markers = new Map();
  CAMPUS_LOCATIONS.forEach((location) => {
    const marker = window.L.circleMarker(coordinatesForCampus(location, rows), {
      radius: 5,
      color: "#fff",
      weight: 2,
      fillColor: "#176b87",
      fillOpacity: 0.85
    });
    marker.bindTooltip(location.campus, { direction: "top" });
    marker.on("click", () => setCampus(location.campus));
    markers.set(location.campus, marker);
  });
  window.L.featureGroup([...markers.values()]).addTo(map);
  map.fitBounds(window.L.latLngBounds(CAMPUS_LOCATIONS.map((location) =>
    coordinatesForCampus(location, rows))), { padding: [24, 24], maxZoom: 5 });

  function update(filteredRows, filters) {
    const stats = filteredStats(filteredRows);
    markers.forEach((marker, campus) => {
      const sales = stats.get(campus) ?? [];
      const price = median(sales.map((row) => row.sale_price));
      const selected = filters.campus === campus;
      marker.setRadius(sales.length ? 5 + Math.sqrt(sales.length) / 4 : 4);
      marker.setStyle({
        color: selected ? "#f0ad4e" : "#fff",
        weight: selected ? 3 : 2,
        fillColor: selected ? "#bd4b43" : "#176b87",
        fillOpacity: sales.length ? 0.85 : 0.35
      });
      const location = CAMPUS_LOCATIONS.find((entry) => entry.campus === campus);
      const { content, action } = popupContent(location, sales.length, price, selected);
      action.addEventListener("click", () => setCampus(campus));
      if (marker.getPopup()) marker.setPopupContent(content);
      else marker.bindPopup(content);
    });
    window.campusMapStats = [...stats.entries()].map(([campus, sales]) => ({
      campus,
      count: sales.length,
      medianPrice: median(sales.map((row) => row.sale_price))
    }));
  }

  function setTheme(useDark, persist = true) {
    dark = useDark;
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    toggle.setAttribute("aria-pressed", String(dark));
    toggle.textContent = dark ? "Use light map" : "Use dark map";
    tiles.remove();
    tiles = window.L.tileLayer(tileUrl(dark), {
      attribution: ATTRIBUTION,
      maxZoom: 19
    }).addTo(map);
    if (persist) saveTheme(dark ? "dark" : "light");
  }

  toggle.addEventListener("click", () => setTheme(!dark));
  allButton.addEventListener("click", () => setCampus(""));
  const systemTheme = window.matchMedia("(prefers-color-scheme: dark)");
  systemTheme.addEventListener?.("change", (event) => {
    try {
      if (!window.localStorage.getItem("campustown-theme")) setTheme(event.matches, false);
    } catch {
      setTheme(event.matches, false);
    }
  });

  window.campusMap = map;
  window.updateCampusMap = update;
  window.campusMapLocations = CAMPUS_LOCATIONS.map((location) => ({
    ...location,
    coordinates: coordinatesForCampus(location, rows)
  }));
  window.addEventListener("resize", () => map.invalidateSize());
  return update;
}
