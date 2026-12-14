

if(localStorage.getItem("roverLocation")==null)
{
    const locations = 
    [
        "FED Block",
        "L Block", 
        "C Block", 
        "R Block", 
        "EEE Block", 
        "S Block", 
        "SK Block"
    ];
    localStorage.setItem("roverLocation", JSON.stringify(locations));
}
function scanCampus() {
    // Get the locations from localStorage every time the button is clicked.
    const locations = JSON.parse(localStorage.getItem("netraLocations")) || [];

    if (locations.length === 0) {
        document.getElementById("scanStatus").textContent = "No locations saved";
        return;
    }

    let index = Number(localStorage.getItem("netraScanIndex") || 0);
    if (!Number.isInteger(index) || index < 0 || index >= locations.length) {
        index = 0;
    }

    document.getElementById("scanStatus").textContent = "Scanning: " + locations[index];
    localStorage.setItem("netraScanIndex", (index + 1) % locations.length);
}
/* =========================================================
   Campus Rover Fleet Dashboard – script.js
   Simulates live telemetry for 6 rovers (refreshes every 3 s)
   ========================================================= */

// ---------- 1. Starting rover data ----------
const rovers = [
  { id: "R-01", zone: "Library",      status: "Online", battery: 92, temp: 32.0, sonar: 120, speed: 1.2 },
  { id: "R-02", zone: "Admin Block",  status: "Online", battery: 78, temp: 35.0, sonar: 95,  speed: 0.9 },
  { id: "R-03", zone: "R&D Block",    status: "Online", battery: 65, temp: 38.0, sonar: 140, speed: 1.5 },
  { id: "R-04", zone: "Hostel Gate",  status: "Online", battery: 84, temp: 33.0, sonar: 110, speed: 1.1 },
  { id: "R-05", zone: "Food Court",   status: "Online", battery: 48, temp: 41.0, sonar: 75,  speed: 0.7 },
  { id: "R-06", zone: "Sports Arena", status: "Online", battery: 89, temp: 31.0, sonar: 160, speed: 1.3 },
];

// ---------- 2. Settings ----------
const UPDATE_MS = 3000;        // refresh interval
const HISTORY_POINTS = 20;     // readings kept for the chart
const LIMITS = { lowBattery: 20, highTemp: 45, obstacleCm: 30 };

const METRICS = {
  battery: { label: "Battery",        unit: "%",   digits: 0 },
  temp:    { label: "Temperature",    unit: "°C",  digits: 1 },
  sonar:   { label: "Sonar Distance", unit: "cm",  digits: 0 },
  speed:   { label: "Speed",          unit: "m/s", digits: 1 },
};

const CHART_COLORS = {
  line: "#4c9dff",
  fillTop: "rgba(76, 157, 255, 0.28)",
  fillBottom: "rgba(76, 157, 255, 0)",
  grid: "rgba(156, 176, 202, 0.14)",
  label: "#9cb0ca",
  crosshair: "rgba(232, 238, 248, 0.35)",
  surface: "#0f1b2f",
};

let selectedId = rovers[0].id;
let chartMetric = "battery";
let distanceKm = 13.6;
let hoverIndex = null;
let chartGeom = null;
const rows = {}; // rover id -> <tr>

// ---------- 3. Helpers ----------
const $ = (id) => document.getElementById(id);
const rand = (min, max) => Math.random() * (max - min) + min;
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const clock = (d) => d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
const selectedRover = () => rovers.find((r) => r.id === selectedId);

function fmt(value, key) {
  const m = METRICS[key];
  const space = m.unit === "%" || m.unit === "°C" ? "" : " ";
  return value.toFixed(m.digits) + space + m.unit;
}

const isLowBattery = (r) => r.status === "Online" && r.battery < LIMITS.lowBattery;

function alertsFor(r) {
  const list = [];
  if (r.status === "Offline") list.push("Rover offline");
  if (isLowBattery(r)) list.push("Low battery");
  if (r.temp > LIMITS.highTemp) list.push("High temperature");
  if (r.sonar < LIMITS.obstacleCm) list.push("Obstacle very close");
  return list;
}

// ---------- 4. Simulation ----------
function seedHistory() {
  const now = Date.now();
  rovers.forEach((r) => {
    r.base = { temp: r.temp, sonar: r.sonar, speed: r.speed };
    r.history = [];
    for (let i = HISTORY_POINTS - 1; i > 0; i--) {
      r.history.push({
        time: new Date(now - i * UPDATE_MS),
        battery: clamp(r.battery + i * 0.15, 0, 100),
        temp: r.temp + rand(-0.6, 0.6),
        sonar: clamp(r.sonar + rand(-15, 15), 15, 250),
        speed: clamp(r.speed + rand(-0.12, 0.12), 0.3, 2),
      });
    }
    r.history.push({ time: new Date(now), battery: r.battery, temp: r.temp, sonar: r.sonar, speed: r.speed });
  });
}

function simulate(r) {
  if (r.status === "Charging") {
    r.battery = clamp(r.battery + rand(1.5, 3), 0, 100);
    r.speed = 0;
    if (r.battery >= 95) r.status = "Online";
  } else {
    r.battery = clamp(r.battery - rand(0.05, 0.3), 0, 100);
    r.speed = clamp(r.speed + rand(-0.1, 0.1) + (r.base.speed - r.speed) * 0.2, 0.3, 2);
    if (r.battery <= 10) {           // goes back to dock
      r.status = "Charging";
      r.speed = 0;
    }
  }
  // small random changes that drift back toward the rover's normal value
  r.temp = clamp(r.temp + rand(-0.4, 0.4) + (r.base.temp - r.temp) * 0.1, 20, 60);
  r.sonar = clamp(r.sonar + rand(-14, 14) + (r.base.sonar - r.sonar) * 0.1, 15, 250);

  r.history.push({ time: new Date(), battery: r.battery, temp: r.temp, sonar: r.sonar, speed: r.speed });
  if (r.history.length > HISTORY_POINTS) r.history.shift();
}

// ---------- 5. Summary cards ----------
function renderStats() {
  const online = rovers.filter((r) => r.status === "Online").length;
  const avgBattery = rovers.reduce((sum, r) => sum + r.battery, 0) / rovers.length;
  const alerts = rovers.reduce((sum, r) => sum + alertsFor(r).length, 0);

  $("statOnline").textContent = `${online} / ${rovers.length}`;
  $("statBattery").textContent = Math.round(avgBattery) + "%";
  $("statAlerts").textContent = alerts;
  $("alertCard").classList.toggle("has-alert", alerts > 0);
  $("statDistance").textContent = distanceKm.toFixed(1) + " km";
}

// ---------- 6. Fleet table ----------
function buildTable() {
  const body = $("fleetBody");
  rovers.forEach((r) => {
    const tr = document.createElement("tr");
    tr.dataset.id = r.id;
    tr.tabIndex = 0;
    ["id", "zone", "status", "battery", "temp", "sonar", "speed"].forEach((key) => {
      const td = document.createElement("td");
      td.dataset.key = key;
      if (key === "id" || key === "zone") td.textContent = r[key];
      tr.appendChild(td);
    });
    body.appendChild(tr);
    rows[r.id] = tr;
  });
}

function updateTable() {
  rovers.forEach((r) => {
    const tr = rows[r.id];
    const cell = (key) => tr.querySelector(`[data-key="${key}"]`);

    cell("status").textContent = r.status;
    cell("status").className = "status " + r.status.toLowerCase();
    ["battery", "temp", "sonar", "speed"].forEach((k) => (cell(k).textContent = fmt(r[k], k)));

    cell("battery").classList.toggle("warn", isLowBattery(r));
    cell("temp").classList.toggle("warn", r.temp > LIMITS.highTemp);
    cell("sonar").classList.toggle("warn", r.sonar < LIMITS.obstacleCm);

    tr.classList.toggle("selected", r.id === selectedId);
  });
}

function filterTable() {
  const q = $("searchBox").value.trim().toLowerCase();
  let shown = 0;
  rovers.forEach((r) => {
    const match = `${r.id} ${r.zone}`.toLowerCase().includes(q);
    rows[r.id].hidden = !match;
    if (match) shown++;
  });
  $("noResults").hidden = shown > 0;
}

function selectRover(id) {
  selectedId = id;
  hoverIndex = null;
  const r = selectedRover();
  $("tableHint").textContent = `Showing ${r.id} · ${r.zone} below. Select another row to switch rovers.`;
  updateTable();
  renderDetail();
  $("detailPanel").scrollIntoView({ behavior: "smooth", block: "nearest" });
}

// ---------- 7. Selected rover details ----------
function renderDetail() {
  const r = selectedRover();
  const alerts = alertsFor(r);
  const m = METRICS[chartMetric];

  $("detailTitle").textContent = `${r.id} · ${r.zone}`;
  $("detailStatus").textContent = r.status;
  $("detailStatus").className = "status-badge " + r.status.toLowerCase();

  $("rdBattery").textContent = fmt(r.battery, "battery");
  $("rdTemp").textContent = fmt(r.temp, "temp");
  $("rdSonar").textContent = fmt(r.sonar, "sonar");
  $("rdSpeed").textContent = fmt(r.speed, "speed");
  $("rdUpdated").textContent = clock(r.history[r.history.length - 1].time);

  $("rdBattery").classList.toggle("warn", isLowBattery(r));
  $("rdTemp").classList.toggle("warn", r.temp > LIMITS.highTemp);
  $("rdSonar").classList.toggle("warn", r.sonar < LIMITS.obstacleCm);

  const bar = $("rdBatteryBar");
  bar.style.width = r.battery + "%";
  bar.className = r.battery < 20 ? "low" : r.battery < 50 ? "mid" : "";

  const line = $("detailAlerts");
  line.textContent = alerts.length ? "⚠ " + alerts.join(" · ") : "✓ No active alerts";
  line.classList.toggle("has-alert", alerts.length > 0);

  $("chartCaption").textContent =
    `${m.label} (${m.unit}) · last ${r.history.length} readings, every ${UPDATE_MS / 1000} s`;

  drawChart();
}

// ---------- 8. Telemetry chart (plain canvas, no library) ----------
function niceScale(lo, hi, ticks = 4) {
  if (hi - lo < 1e-6) { lo -= 1; hi += 1; }
  const raw = (hi - lo) / ticks;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const norm = raw / mag;
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10) * mag;
  return {
    min: Math.max(0, Math.floor(lo / step) * step),
    max: Math.ceil(hi / step) * step,
    step,
    decimals: Math.max(0, -Math.floor(Math.log10(step))),
  };
}

function drawChart() {
  const canvas = $("telemetryChart");
  const ctx = canvas.getContext("2d");
  const r = selectedRover();
  const m = METRICS[chartMetric];
  const values = r.history.map((h) => h[chartMetric]);

  // sharp drawing on high-DPI screens
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  const pad = { top: 14, right: 18, bottom: 30, left: 48 };
  const pw = w - pad.left - pad.right;
  const ph = h - pad.top - pad.bottom;
  const s = niceScale(Math.min(...values), Math.max(...values));
  const x = (i) => pad.left + (values.length > 1 ? (i / (values.length - 1)) * pw : pw / 2);
  const y = (v) => pad.top + ph - ((v - s.min) / (s.max - s.min)) * ph;

  // grid lines + y-axis numbers
  ctx.font = "12px 'Segoe UI', Arial, sans-serif";
  ctx.lineWidth = 1;
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  const steps = Math.round((s.max - s.min) / s.step);
  for (let i = 0; i <= steps; i++) {
    const v = s.min + i * s.step;
    const yy = Math.round(y(v)) + 0.5;
    ctx.strokeStyle = CHART_COLORS.grid;
    ctx.beginPath();
    ctx.moveTo(pad.left, yy);
    ctx.lineTo(w - pad.right, yy);
    ctx.stroke();
    ctx.fillStyle = CHART_COLORS.label;
    ctx.fillText(v.toFixed(s.decimals), pad.left - 10, yy);
  }

  // x-axis times (first, middle, last)
  ctx.textBaseline = "alphabetic";
  const last = values.length - 1;
  [[0, "left"], [Math.floor(last / 2), "center"], [last, "right"]].forEach(([i, align]) => {
    ctx.textAlign = align;
    ctx.fillText(clock(r.history[i].time), x(i), h - 8);
  });

  // area under the line
  const grad = ctx.createLinearGradient(0, pad.top, 0, pad.top + ph);
  grad.addColorStop(0, CHART_COLORS.fillTop);
  grad.addColorStop(1, CHART_COLORS.fillBottom);
  ctx.beginPath();
  values.forEach((v, i) => (i ? ctx.lineTo(x(i), y(v)) : ctx.moveTo(x(i), y(v))));
  ctx.lineTo(x(last), pad.top + ph);
  ctx.lineTo(x(0), pad.top + ph);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();

  // the line
  ctx.beginPath();
  values.forEach((v, i) => (i ? ctx.lineTo(x(i), y(v)) : ctx.moveTo(x(i), y(v))));
  ctx.strokeStyle = CHART_COLORS.line;
  ctx.lineWidth = 2;
  ctx.lineJoin = "round";
  ctx.stroke();

  // hover crosshair
  const idx = hoverIndex ?? last;
  if (hoverIndex !== null) {
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = CHART_COLORS.crosshair;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(Math.round(x(idx)) + 0.5, pad.top);
    ctx.lineTo(Math.round(x(idx)) + 0.5, pad.top + ph);
    ctx.stroke();
    ctx.restore();
  }

  // dot on the latest (or hovered) point
  ctx.beginPath();
  ctx.arc(x(idx), y(values[idx]), 5, 0, Math.PI * 2);
  ctx.fillStyle = CHART_COLORS.line;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = CHART_COLORS.surface;
  ctx.stroke();

  chartGeom = { pad, pw, n: values.length, px: x(idx), py: y(values[idx]) };
  canvas.setAttribute(
    "aria-label",
    `${m.label} of ${r.id} over the last ${values.length} readings, latest ${fmt(values[last], chartMetric)}`
  );
  updateTooltip(r);
}

function updateTooltip(r) {
  const tip = $("chartTooltip");
  if (hoverIndex === null) {
    tip.hidden = true;
    return;
  }
  const point = r.history[hoverIndex];
  tip.innerHTML = `<strong>${fmt(point[chartMetric], chartMetric)}</strong><span>${clock(point.time)}</span>`;
  tip.hidden = false;

  const canvas = $("telemetryChart");
  const boxW = canvas.parentElement.clientWidth;
  let left = canvas.offsetLeft + chartGeom.px + 12;
  let top = canvas.offsetTop + chartGeom.py - tip.offsetHeight - 10;
  if (left + tip.offsetWidth > boxW) left = canvas.offsetLeft + chartGeom.px - tip.offsetWidth - 12;
  if (top < 0) top = canvas.offsetTop + chartGeom.py + 12;
  tip.style.left = left + "px";
  tip.style.top = top + "px";
}

// ---------- 9. Media fallback (shows a message if file is missing) ----------
function setupMedia() {
  document.querySelectorAll(".media-box img, .media-box video").forEach((el) => {
    const markMissing = () => el.parentElement.classList.add("missing");
    el.addEventListener("error", markMissing);
    if (el.tagName === "IMG" && el.complete && el.naturalWidth === 0) markMissing();
    if (el.tagName === "VIDEO" && el.error) markMissing();
  });
}

// ---------- 10. Events ----------
function setupEvents() {
  const body = $("fleetBody");
  body.addEventListener("click", (e) => {
    const tr = e.target.closest("tr[data-id]");
    if (tr) selectRover(tr.dataset.id);
  });
  body.addEventListener("keydown", (e) => {
    if ((e.key === "Enter" || e.key === " ") && e.target.matches("tr[data-id]")) {
      e.preventDefault();
      selectRover(e.target.dataset.id);
    }
  });

  $("searchBox").addEventListener("input", filterTable);

  document.querySelectorAll(".metric-tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".metric-tab").forEach((b) => {
        b.classList.toggle("active", b === btn);
        b.setAttribute("aria-pressed", b === btn);
      });
      chartMetric = btn.dataset.metric;
      hoverIndex = null;
      renderDetail();
    });
  });

  const canvas = $("telemetryChart");
  canvas.addEventListener("pointermove", (e) => {
    if (!chartGeom) return;
    const mx = e.clientX - canvas.getBoundingClientRect().left;
    const { pad, pw, n } = chartGeom;
    const idx = clamp(Math.round(((mx - pad.left) / pw) * (n - 1)), 0, n - 1);
    if (idx !== hoverIndex) {
      hoverIndex = idx;
      drawChart();
    }
  });
  canvas.addEventListener("pointerleave", () => {
    hoverIndex = null;
    drawChart();
  });

  window.addEventListener("resize", drawChart);
}

// ---------- 11. Live update loop ----------
function tick() {
  rovers.forEach(simulate);
  const metresMoved = rovers.reduce((sum, r) => sum + r.speed, 0) * (UPDATE_MS / 1000);
  distanceKm += metresMoved / 1000;

  renderStats();
  updateTable();
  renderDetail();
}

// ---------- Start ----------
seedHistory();
buildTable();
setupEvents();
setupMedia();
renderStats();
updateTable();
renderDetail();
setInterval(tick, UPDATE_MS);