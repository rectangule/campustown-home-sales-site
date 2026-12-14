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
const themeColor = (name) => getComputedStyle(document.documentElement)
  .getPropertyValue(`--${name}`).trim();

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

export function initializeCampusMap(rows, setCampus) {
  const container = document.querySelector("#campus-map");
  const allButton = document.querySelector("#map-all");
  container.replaceChildren();
  if (!window.L) {
    container.textContent = "The map library did not load. Check your connection and reload the page.";
    container.classList.add("map-error");
    return () => {};
  }

  const map = window.L.map(container, { scrollWheelZoom: false });
  let dark = document.documentElement.dataset.theme === "dark";
  let tiles = window.L.tileLayer(tileUrl(dark), {
    attribution: ATTRIBUTION,
    maxZoom: 19
  }).addTo(map);
  const markers = new Map();
  CAMPUS_LOCATIONS.forEach((location) => {
    const marker = window.L.circleMarker(coordinatesForCampus(location, rows), {
      radius: 5,
      color: themeColor("surface"),
      weight: 2,
      fillColor: themeColor("accent"),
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
        color: selected ? themeColor("secondary") : themeColor("surface"),
        weight: selected ? 3 : 2,
        fillColor: selected ? themeColor("negative") : themeColor("accent"),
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

  function setTheme(theme) {
    const useDark = theme === "dark";
    dark = useDark;
    tiles.remove();
    tiles = window.L.tileLayer(tileUrl(dark), {
      attribution: ATTRIBUTION,
      maxZoom: 19
    }).addTo(map);
    update(window.filteredRows ?? rows, window.filterState ?? {});
  }

  allButton.addEventListener("click", () => setCampus(""));
  window.addEventListener("campustown-theme-change", (event) => {
    if ((event.detail.theme === "dark") !== dark) setTheme(event.detail.theme);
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
