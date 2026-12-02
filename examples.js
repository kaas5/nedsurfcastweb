// ---------------------------------------------------------------
// Examples page: read data/index.json, fill the example dropdown,
// and show the chosen example with loadForecast() from app.js
// ---------------------------------------------------------------

const EXAMPLES_DIR = "data/";

async function initExamples() {
  let index;
  try {
    const response = await fetch(EXAMPLES_DIR + "index.json");
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    index = await response.json();
  } catch (err) {
    document.getElementById("meta").textContent =
      "Could not load the example list: " + err.message;
    return;
  }

  const select = document.getElementById("example-select");
  index.cases.forEach((c, i) => {
    const option = document.createElement("option");
    option.value = i;
    // e.g. "Best 1 · SGAT · 4 Dec 2025 · skill 0.45"
    const category = c.category.charAt(0).toUpperCase() + c.category.slice(1);
    const date = new Date(c.issue_time.replace("Z", ":00Z"))
      .toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
    option.textContent = `${category} ${c.rank} · ${c.station} · ${date} · skill ${c.skill_sqrt_e.toFixed(2)}`;
    select.appendChild(option);
  });

  select.onchange = () => showExample(index.cases[Number(select.value)]);
  showExample(index.cases[0]);
}

function showExample(c) {
  document.getElementById("example-info").textContent =
    `Skill (√E): ${c.skill_sqrt_e.toFixed(3)} · ` +
    `RMSE Hm0 corrected: ${c.rmse_hm0_corrected.toFixed(3)} m · ` +
    `RMSE Hm0 GFS: ${c.rmse_hm0_gfs.toFixed(3)} m · ` +
    `mean measured Hm0: ${c.mean_measured_hm0.toFixed(2)} m`;
  loadForecast(EXAMPLES_DIR + c.file);
}

initExamples();
