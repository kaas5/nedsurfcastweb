// ---------------------------------------------------------------
// NedSurfcast: load the forecast JSON and draw charts per station
// ---------------------------------------------------------------

// This file is shared by index.html (latest forecast) and examples.html.
// Each page calls loadForecast(url, options) to show a forecast file.
// options.hideTableModels: model keys (e.g. ["gfs"]) left out of the partition tables.

const DEFAULT_STATION = "HKZ Windpark Zuid"; // station shown when a forecast opens

// Colors and line styles per model. A model is only shown if the file contains it
// ("measured" is only present in the example files).
const MODELS = {
  corrected: { label: "Corrected", color: "#0b6e99", dash: "solid" },
  gfs:       { label: "GFS",       color: "#e07a1f", dash: "dash"  },
  measured:  { label: "Measured",  color: "#2b2b2b", dash: "dot"   },
};

// The models from MODELS that actually have data for this station
function modelsIn(station) {
  return Object.entries(MODELS).filter(([modelKey]) =>
    station.forecast.some(step => step[modelKey])
  );
}

// Colors for Hm0 total and the period bands
const BAND_COLORS = {
  "total":  "#1d2733",
  "T>10 s": "#6a3d9a",
  "6-10 s": "#1f9e89",
  "T<6 s":  "#b8b8b8",
};

let forecast = null; // the whole JSON file, filled in after loading
let hideTableModels = []; // models not shown in the partition tables (set by loadForecast)

// 1. Load a forecast JSON file, then (re)build the page. Can be called again
//    to switch to another file.
async function loadForecast(url, options = {}) {
  hideTableModels = options.hideTableModels ?? [];
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    forecast = await response.json();
  } catch (err) {
    document.getElementById("meta").textContent =
      `Could not load ${url}: ${err.message}`;
    return;
  }

  showMetadata();
  fillDropdown();
  showStationsOnMap();

  // Start with the default station (fall back to the first one if not found)
  const defaultIndex = forecast.stations.findIndex(
    s => s.name.toLowerCase() === DEFAULT_STATION.toLowerCase()
  );
  const startIndex = defaultIndex >= 0 ? defaultIndex : 0;
  document.getElementById("station-select").value = startIndex;
  showStation(startIndex);
}

// ---- Map ----
// Lat/lon in the file are degrees (WGS84). Leaflet takes degrees and
// displays them on a Web Mercator (EPSG:3857) map, so no conversion needed.
let map = null;
let stationMarkers = []; // one marker per station, same order as forecast.stations

const MARKER_STYLE   = { radius: 6,  color: "#0b4f6c", weight: 1, fillColor: "#5aa9c9", fillOpacity: 0.9 };
const SELECTED_STYLE = { radius: 10, color: "#7a1f00", weight: 2, fillColor: "#e8590c", fillOpacity: 1 };

// (Re)draw the station markers. The map itself is only created the first time.
function showStationsOnMap() {
  if (!map) {
    map = L.map("map");
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 18,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map);
  }

  // Remove markers of a previously loaded file
  stationMarkers.forEach(marker => marker.remove());
  stationMarkers = [];

  forecast.stations.forEach((station, index) => {
    const marker = L.circleMarker([station.lat, station.lon], MARKER_STYLE)
      .bindTooltip(station.name)
      .addTo(map);
    // Clicking a marker selects that station (and updates the dropdown)
    marker.on("click", () => {
      document.getElementById("station-select").value = index;
      showStation(index);
    });
    stationMarkers.push(marker);
  });

  // Zoom so all stations are visible
  const bounds = L.latLngBounds(forecast.stations.map(s => [s.lat, s.lon]));
  // maxZoom keeps a file with a single station from zooming in all the way
  map.fitBounds(bounds, { padding: [30, 30], maxZoom: 8 });
}

function highlightStation(index) {
  stationMarkers.forEach((marker, i) => {
    if (i === index) {
      marker.setStyle(SELECTED_STYLE).bringToFront();
    } else {
      marker.setStyle(MARKER_STYLE);
    }
  });
}

// 2. Show issue time, model name, etc. in the header
function showMetadata() {
  document.getElementById("meta").textContent =
    `Issued ${formatTime(forecast.issue_time)} · model ${forecast.model} · created ${formatTime(forecast.created)}`;
}

// 3. Put all station names in the dropdown
function fillDropdown() {
  const select = document.getElementById("station-select");
  select.innerHTML = ""; // remove stations of a previously loaded file
  forecast.stations.forEach((station, index) => {
    const option = document.createElement("option");
    option.value = index;
    option.textContent = station.name;
    select.appendChild(option);
  });
  select.onchange = () => showStation(Number(select.value));
}

// 4. Draw everything for one station
function showStation(index) {
  const station = forecast.stations[index];
  document.getElementById("station-info").textContent =
    `${station.id} · ${station.lat.toFixed(3)}°N, ${station.lon.toFixed(3)}°E`;
  highlightStation(index);
  drawHm0Chart(station);
  drawPartitionTables(station);
}

// Hm0 over time: total + period bands, for both models
function drawHm0Chart(station) {
  const times = station.forecast.map(step => plotTime(step.valid_time));
  const traces = [];

  for (const [modelKey, model] of modelsIn(station)) {
    for (const [band, color] of Object.entries(BAND_COLORS)) {
      traces.push({
        x: times,
        y: station.forecast.map(step => step[modelKey]?.hm0?.[band] ?? null),
        name: band === "total" ? `Hm0 total` : `Hm0 ${band}`,
        legendgroup: modelKey,
        legendgrouptitle: { text: model.label },
        mode: "lines",
        line: {
          color: color,
          dash: model.dash,
          width: band === "total" ? 3 : 1.5,
        },
        hovertemplate: `${model.label} ${band}: %{y:.2f} m<extra></extra>`,
      });
    }
  }

  Plotly.react("hm0-chart", traces, baseLayout("Hm0 [m]"), { responsive: true });
}

// Partitions as tables: one table per model, one column per timestep
const MAX_PARTITIONS = 3;

// The 3 rows shown for each partition, and how to format each value
const PARTITION_ROWS = [
  { key: "hs",  label: "Height",    unit: "m", format: v => v.toFixed(2) },
  { key: "tp",  label: "Period",    unit: "s", format: v => v.toFixed(1) },
  { key: "dir", label: "Direction", unit: "°", format: v => directionArrow(v) },
];

// The 2 rows shown for the local wind. "dir" is also "coming from".
const WIND_ROWS = [
  { key: "speed", label: "Speed",     unit: "m/s", format: v => v.toFixed(1) },
  { key: "dir",   label: "Direction", unit: "°",   format: v => directionArrow(v) },
];

// The label columns at the left can be folded (the default) to a narrow strip (short group
// name + unit only). The state is kept when switching station or file.
let labelsFolded = true;

// A label cell holds a full and a short text; CSS shows one of them
function labelCell(className, full, short, rowspan = 1) {
  const span = rowspan > 1 ? ` rowspan="${rowspan}"` : "";
  return `<th class="sticky ${className}"${span}>` +
         `<span class="label-full">${full}</span><span class="label-short">${short}</span></th>`;
}

function rowLabelCell(row) {
  return labelCell("col2", `${row.label} [${row.unit}]`, `[${row.unit}]`);
}

// Small arrow showing where the waves (or wind) travel to.
// "dir" is the direction waves come FROM, so the arrow points dir + 180°.
// The SVG arrow points up (north) by default and is rotated clockwise.
function directionArrow(dirFrom) {
  const towards = (dirFrom + 180) % 360;
  return `<svg class="dir-arrow" viewBox="0 0 10 10" style="transform: rotate(${towards}deg)" ` +
         `role="img" aria-label="from ${Math.round(dirFrom)}°">` +
         `<title>from ${Math.round(dirFrom)}°</title><path d="M5 0 L7.8 10 L5 7.8 L2.2 10 Z"/></svg>`;
}

// Every other (UTC) day gets a tinted background, so day blocks stand out.
// Based on the day number since 1970, so a day keeps its tint across stations.
function dayClass(step) {
  const d = new Date(step.valid_time.replace("Z", ":00Z"));
  const dayNumber = Math.floor(d.getTime() / 86400000);
  return dayNumber % 2 === 1 ? "day-odd" : "day-even";
}

// Group consecutive timesteps that fall on the same (UTC) day
function dayBlocks(steps) {
  const blocks = [];
  for (const step of steps) {
    const day = step.valid_time.slice(0, 10); // "2026-12-07"
    const last = blocks[blocks.length - 1];
    if (last && last.day === day) {
      last.count++;
    } else {
      blocks.push({ day, firstStep: step, count: 1 });
    }
  }
  return blocks;
}

function drawPartitionTables(station) {
  // Both tables go in ONE scroll container, so one scrollbar moves both
  let html = `<div class="table-scroll${labelsFolded ? " labels-folded" : ""}">`;

  const tableModels = modelsIn(station).filter(([modelKey]) => !hideTableModels.includes(modelKey));
  for (const [modelKey, model] of tableModels) {
    // Model title only when there is more than one table to tell apart
    if (tableModels.length > 1) {
      html += `<h3 class="model-title" style="color:${model.color}">${model.label}</h3>`;
    }
    html += `<table class="partition-table">`;

    // Header row 1: one label per day, spanning that day's columns.
    // The top-left cell holds the button that folds/unfolds the label columns.
    html += `<thead><tr><th class="sticky col1" rowspan="2"><button class="fold-labels" type="button" ` +
            `title="Fold/unfold the labels">${labelsFolded ? "»" : "«"}</button></th>` +
            `<th class="sticky col2" rowspan="2"></th>`;
    for (const block of dayBlocks(station.forecast)) {
      // A day with a single column is too narrow for the full name
      const name = formatDayName(block.firstStep.valid_time, block.count > 1 ? "long" : "short");
      html += `<th class="day-label ${dayClass(block.firstStep)}" colspan="${block.count}">${name}</th>`;
    }
    html += `</tr>`;

    // Header row 2: the time of each timestep
    html += `<tr>`;
    station.forecast.forEach((step, stepIndex) => {
      html += `<th class="time-cell ${dayClass(step)}" data-step="${stepIndex}">${formatColumnTime(step.valid_time)}</th>`;
    });
    html += `</tr></thead><tbody>`;

    // 3 rows (hs, tp, dir) for each of the max 3 partitions
    for (let i = 0; i < MAX_PARTITIONS; i++) {
      PARTITION_ROWS.forEach((row, rowIndex) => {
        const firstRow = rowIndex === 0;
        html += `<tr class="${firstRow ? "partition-start" : ""}">`;
        if (firstRow) {
          html += labelCell("col1", `Swell ${i + 1}`, `S${i + 1}`, PARTITION_ROWS.length);
        }
        html += rowLabelCell(row);

        for (const step of station.forecast) {
          const partition = step[modelKey]?.partitions?.[i];
          const value = partition?.[row.key];
          html += `<td class="${dayClass(step)}">${value == null ? "-" : row.format(value)}</td>`;
        }
        html += `</tr>`;
      });
    }

    // 2 rows with the local wind (same for every model, stored per timestep)
    WIND_ROWS.forEach((row, rowIndex) => {
      const firstRow = rowIndex === 0;
      html += `<tr class="${firstRow ? "partition-start" : ""}">`;
      if (firstRow) {
        html += labelCell("col1", "Wind", "W", WIND_ROWS.length);
      }
      html += rowLabelCell(row);

      for (const step of station.forecast) {
        const value = step.wind?.[row.key];
        html += `<td class="${dayClass(step)}">${value == null ? "-" : row.format(value)}</td>`;
      }
      html += `</tr>`;
    });

    html += `</tbody></table>`;
  }
  html += `</div>`;

  document.getElementById("partition-tables").innerHTML = html;

  // Fold/unfold the label columns of all tables at once (keeps them aligned)
  document.querySelectorAll("#partition-tables .fold-labels").forEach(button => {
    button.addEventListener("click", () => {
      labelsFolded = !labelsFolded;
      document.querySelector("#partition-tables .table-scroll")
        .classList.toggle("labels-folded", labelsFolded);
      document.querySelectorAll("#partition-tables .fold-labels")
        .forEach(b => b.textContent = labelsFolded ? "»" : "«");
    });
  });

  // Hovering a time header shows the energy spectrum of that timestep
  document.querySelectorAll("#partition-tables th.time-cell").forEach(cell => {
    const stepIndex = Number(cell.dataset.step);
    cell.addEventListener("mouseenter", e => showSpectrumPopup(station, stepIndex, e));
    cell.addEventListener("mousemove", positionSpectrumPopup);
    cell.addEventListener("mouseleave", hideSpectrumPopup);
  });
}

// ---- Energy spectrum popup ----
function showSpectrumPopup(station, stepIndex, event) {
  const step = station.forecast[stepIndex];
  const popup = document.getElementById("spectrum-popup");

  const traces = Object.entries(MODELS)
    .filter(([modelKey]) => step[modelKey]?.energy)
    .map(([modelKey, model]) => ({
      x: forecast.freq,
      y: step[modelKey].energy,
      name: model.label,
      mode: "lines",
      line: { color: model.color, dash: model.dash, width: 2 },
    }));

  const layout = {
    title: { text: `${formatTime(step.valid_time)} (+${step.lead_hours}h)`, font: { size: 13 } },
    margin: { t: 35, r: 10, b: 40, l: 50 },
    xaxis: { title: `Frequency [${forecast.units.fp ?? "Hz"}]` },
    yaxis: { title: `Energy [${forecast.units.energy}]`, rangemode: "tozero" },
    legend: { x: 1, xanchor: "right", y: 1 },
    showlegend: true,
  };

  popup.hidden = false; // must be visible before Plotly draws into it
  positionSpectrumPopup(event);
  Plotly.react("spectrum-chart", traces, layout, { staticPlot: true });
}

// Place the popup next to the mouse pointer, flipping it if it would leave the screen
function positionSpectrumPopup(event) {
  const popup = document.getElementById("spectrum-popup");
  const offset = 15;
  let left = event.clientX + offset;
  let top = event.clientY + offset;

  if (left + popup.offsetWidth > window.innerWidth) left = event.clientX - popup.offsetWidth - offset;
  if (top + popup.offsetHeight > window.innerHeight) top = event.clientY - popup.offsetHeight - offset;

  popup.style.left = `${Math.max(0, left)}px`;
  popup.style.top = `${Math.max(0, top)}px`;
}

function hideSpectrumPopup() {
  document.getElementById("spectrum-popup").hidden = true;
}

// "2026-11-25T03:00Z" -> "03:00"
function formatColumnTime(isoString) {
  const d = new Date(isoString.replace("Z", ":00Z"));
  if (isNaN(d)) return isoString;
  return d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
}

// "2026-11-25T03:00Z" -> "Wednesday" (or "Wed" with style "short")
function formatDayName(isoString, style = "long") {
  const d = new Date(isoString.replace("Z", ":00Z"));
  if (isNaN(d)) return isoString;
  return d.toLocaleDateString("en-GB", { weekday: style, timeZone: "UTC" });
}

// Shared chart layout
function baseLayout(yTitle) {
  return {
    margin: { t: 10, r: 10, b: 50, l: 55 },
    xaxis: { type: "date", title: "Valid time (UTC)" },
    yaxis: { title: yTitle, rangemode: "tozero" },
    hovermode: "closest",
    legend: { orientation: "v" },
  };
}

// "2026-11-25T00:00Z" -> "25 Nov 2026 00:00 UTC"
function formatTime(isoString) {
  const d = new Date(isoString.replace("Z", ":00Z"));
  if (isNaN(d)) return isoString;
  return d.toLocaleString("en-GB", {
    day: "numeric", month: "short", year: "numeric",
    hour: "2-digit", minute: "2-digit", timeZone: "UTC",
  }) + " UTC";
}


// Plotly wants times without the "Z"; all times in the file are UTC
function plotTime(isoString) {
  return isoString.replace("T", " ").replace("Z", "");
}
