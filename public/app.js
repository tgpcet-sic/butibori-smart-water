/**
 * Butibori Nagar Parishad — Satellite GIS Smart Water Digital Twin
 * 100% Free & Open-Source (Esri World Imagery Satellite + OSM Road-Aligned Routing + Leaflet)
 */

let state = null;
let selectedNode = null;
let map = null;
let leafletReady = false;
let satLayers = [];
let darkLayer = null;
let mapTheme = 'satellite'; // 'satellite' | 'dark'
let wardLayers = {};
let markerLayers = {};
let particles = [];

const NODE_COORDS = {
  SRC_VENA: { lat: 20.9168, lng: 78.9885, label: 'Vena River Intake', kind: 'source' },
  SRC_MIDC: { lat: 20.9135, lng: 79.0188, label: 'MIDC Bulk Tie-In', kind: 'source' },
  WTP_MAIN: { lat: 20.9216, lng: 78.9964, label: 'Butibori WTP (12.5 MLD)', kind: 'wtp' }
};

async function sendControl(payload) {
  try {
    const res = await fetch('/api/control', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (res.ok) {
      state = await res.json();
      renderAll();
    }
  } catch (e) {
    console.error('Control error:', e);
  }
}

/* ==================== SATELLITE HYBRID MAP (LEAFLET) ==================== */
function initMap() {
  const mapEl = document.getElementById('leafletMap');
  if (typeof L !== 'undefined') {
    try {
      map = L.map(mapEl, { zoomControl: true, attributionControl: false }).setView([20.927088, 79.003941], 14);

      const esriSat = L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        { maxZoom: 19 }
      );
      const esriRoads = L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}',
        { maxZoom: 19, opacity: 0.75 }
      );
      const esriPlaces = L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
        { maxZoom: 19, opacity: 0.85 }
      );

      darkLayer = L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', { maxZoom: 19 });
      satLayers = [esriSat, esriRoads, esriPlaces];
      satLayers.forEach((l) => l.addTo(map));

      leafletReady = true;
      map.on('move zoom zoomend moveend resize', resizeFlowCanvas);
    } catch (e) {
      console.error('Leaflet init error:', e);
      leafletReady = false;
    }
  }
  resizeFlowCanvas();
}

function setMapTheme(theme) {
  mapTheme = theme;
  document.getElementById('btnSatMode').classList.toggle('active', theme === 'satellite');
  document.getElementById('btnDarkMode').classList.toggle('active', theme === 'dark');
  if (!leafletReady || !map) return;

  if (theme === 'satellite') {
    if (map.hasLayer(darkLayer)) map.removeLayer(darkLayer);
    satLayers.forEach((l) => {
      if (!map.hasLayer(l)) l.addTo(map);
    });
  } else {
    satLayers.forEach((l) => {
      if (map.hasLayer(l)) map.removeLayer(l);
    });
    if (!map.hasLayer(darkLayer)) darkLayer.addTo(map);
  }
}

function flyToPreset(preset) {
  if (!leafletReady || !map) return;
  const targets = {
    overview: { center: [20.927088, 79.003941], zoom: 14 },
    wtp: { center: [20.9195, 78.9930], zoom: 15 },
    ward4: { center: [20.9328, 78.9938], zoom: 16 },
    ward8: { center: [20.9345, 79.0105], zoom: 16 },
    midc: { center: [20.9205, 79.0135], zoom: 15 }
  };
  const cfg = targets[preset] || targets.overview;
  map.flyTo(cfg.center, cfg.zoom, { duration: 0.7 });
}

function resizeFlowCanvas() {
  const canvas = document.getElementById('flowCanvas');
  if (!canvas) return;
  const wrap = canvas.parentElement;
  canvas.width = wrap.clientWidth;
  canvas.height = wrap.clientHeight;
}

function projectLatLng(lat, lng) {
  if (leafletReady && map) {
    const pt = map.latLngToContainerPoint([lat, lng]);
    return { x: pt.x, y: pt.y };
  }
  const canvas = document.getElementById('flowCanvas');
  const w = canvas.width || 800;
  const h = canvas.height || 560;
  return {
    x: w / 2 + ((lng - 79.003941) / 0.036) * w,
    y: h / 2 + ((20.927088 - lat) / 0.028) * h
  };
}

function syncLeafletLayers() {
  if (!state) return;
  state.esrs.forEach((e) => {
    NODE_COORDS[e.id] = { lat: e.lat, lng: e.lng, label: e.name, kind: 'esr' };
  });
  state.wards.forEach((w) => {
    NODE_COORDS[w.id] = { lat: w.lat, lng: w.lng, label: w.name, kind: 'ward' };
  });
  if (!leafletReady || !map) return;

  // Ward polygons & center markers
  state.wards.forEach((w) => {
    const color =
      w.status === 'critical' ? '#ef4444' : w.status === 'deficit' ? '#f59e0b' : w.status === 'overpressure' ? '#a855f7' : '#10b981';
    if (!wardLayers[w.id]) {
      const poly = L.polygon(w.polygon, {
        color,
        weight: 1.8,
        fillColor: color,
        fillOpacity: 0.14
      }).addTo(map);
      poly.on('click', () => {
        selectedNode = { type: 'ward', id: w.id };
        renderInspector();
      });
      wardLayers[w.id] = poly;
    } else {
      wardLayers[w.id].setStyle({ color, fillColor: color });
    }

    if (!markerLayers[w.id]) {
      const m = L.circleMarker([w.lat, w.lng], {
        radius: 7,
        color: '#ffffff',
        weight: 2,
        fillColor: color,
        fillOpacity: 0.95
      }).addTo(map);
      m.bindTooltip(`${w.name} • ${w.pressureBar} bar`, { direction: 'top' });
      m.on('click', () => {
        selectedNode = { type: 'ward', id: w.id };
        renderInspector();
      });
      markerLayers[w.id] = m;
    } else {
      markerLayers[w.id].setStyle({ fillColor: color });
      markerLayers[w.id].setTooltipContent(`${w.name} • ${w.pressureBar} bar (${w.lpcd} LPCD)`);
    }
  });

  // ESR Overhead Tanks
  state.esrs.forEach((e) => {
    if (!markerLayers[e.id]) {
      const m = L.circleMarker([e.lat, e.lng], {
        radius: 9.5,
        color: '#f3e8ff',
        weight: 2.2,
        fillColor: '#a855f7',
        fillOpacity: 0.95
      }).addTo(map);
      m.bindTooltip(`${e.name} • ${e.levelPct}%`, { direction: 'top' });
      m.on('click', () => {
        selectedNode = { type: 'esr', id: e.id };
        renderInspector();
      });
      markerLayers[e.id] = m;
    } else {
      markerLayers[e.id].setTooltipContent(`${e.name} • ${e.levelPct}% (${Math.round(e.volumeKL)} KL)`);
    }
  });

  // Sources & WTP
  ['SRC_VENA', 'SRC_MIDC', 'WTP_MAIN'].forEach((id) => {
    if (!markerLayers[id]) {
      const info = NODE_COORDS[id];
      const m = L.circleMarker([info.lat, info.lng], {
        radius: id === 'WTP_MAIN' ? 10.5 : 8.5,
        color: '#e0f2fe',
        weight: 2.2,
        fillColor: '#0ea5e9',
        fillOpacity: 0.95
      }).addTo(map);
      m.bindTooltip(info.label, { direction: 'top' });
      m.on('click', () => {
        selectedNode = { type: 'source', id };
        renderInspector();
      });
      markerLayers[id] = m;
    }
  });
}

/* ==================== ROAD-ALIGNED PIPELINE & FLOW ANIMATION ==================== */
function getPipeScreenPoints(pipe) {
  if (pipe.waypoints && pipe.waypoints.length >= 2) {
    return pipe.waypoints.map(([lt, ln]) => projectLatLng(lt, ln));
  }
  const a = NODE_COORDS[pipe.from];
  const b = NODE_COORDS[pipe.to];
  if (!a || !b) return [];
  return [projectLatLng(a.lat, a.lng), projectLatLng(b.lat, b.lng)];
}

function interpolatePolyline(pts, t) {
  if (pts.length === 0) return { x: 0, y: 0 };
  if (pts.length === 1) return pts[0];
  let totalLen = 0;
  const segLens = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const dx = pts[i + 1].x - pts[i].x;
    const dy = pts[i + 1].y - pts[i].y;
    const len = Math.hypot(dx, dy);
    segLens.push(len);
    totalLen += len;
  }
  if (totalLen < 0.001) return pts[0];
  let target = t * totalLen;
  for (let i = 0; i < segLens.length; i++) {
    if (target <= segLens[i] || i === segLens.length - 1) {
      const f = segLens[i] > 0 ? target / segLens[i] : 0;
      return {
        x: pts[i].x + (pts[i + 1].x - pts[i].x) * f,
        y: pts[i].y + (pts[i + 1].y - pts[i].y) * f
      };
    }
    target -= segLens[i];
  }
  return pts[pts.length - 1];
}

function animateFlowCanvas() {
  requestAnimationFrame(animateFlowCanvas);
  const canvas = document.getElementById('flowCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  if (!state || !state.pipes) return;

  if (particles.length === 0) {
    state.pipes.forEach((p, idx) => {
      for (let k = 0; k < 5; k++) particles.push({ pipeIdx: idx, t: (k * 0.2) % 1 });
    });
  }

  const now = performance.now() * 0.004;

  // Draw road-aligned pipes with dark casing for crisp visibility over satellite tiles
  state.pipes.forEach((p) => {
    const pts = getPipeScreenPoints(p);
    if (pts.length < 2) return;

    const baseWidth = p.kind === 'transmission' ? 4.2 : p.kind === 'rising_main' ? 3.5 : 2.5;

    ctx.beginPath();
    pts.forEach((pt, i) => (i === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(5, 10, 20, 0.78)';
    ctx.lineWidth = baseWidth + 2.5;
    if (p.kind === 'tie_line') ctx.setLineDash([6, 6]);
    else ctx.setLineDash([]);
    ctx.stroke();

    ctx.beginPath();
    pts.forEach((pt, i) => (i === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
    ctx.strokeStyle = p.anomaly
      ? 'rgba(239, 68, 68, 0.95)'
      : p.kind === 'transmission'
      ? 'rgba(56, 189, 248, 0.9)'
      : p.kind === 'rising_main'
      ? 'rgba(0, 229, 255, 0.85)'
      : p.kind === 'tie_line'
      ? 'rgba(168, 85, 247, 0.75)'
      : 'rgba(16, 185, 129, 0.78)';
    ctx.lineWidth = baseWidth;
    ctx.stroke();
    ctx.setLineDash([]);

    // Pulsing burst marker if pipe has an anomaly
    if (p.anomaly) {
      const mid = interpolatePolyline(pts, 0.55);
      const r = 8 + Math.sin(now * 1.5) * 4;
      ctx.beginPath();
      ctx.arc(mid.x, mid.y, r, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.95)';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
  });

  // Animate water flow particles along the road polylines
  particles.forEach((pt) => {
    const p = state.pipes[pt.pipeIdx];
    if (!p || p.flowMLD <= 0.02) return;
    const pts = getPipeScreenPoints(p);
    if (pts.length < 2) return;

    const spd = Math.min(0.018, 0.003 + p.velocityMS * 0.006);
    pt.t = (pt.t + spd) % 1;
    const pos = interpolatePolyline(pts, pt.t);

    ctx.beginPath();
    ctx.arc(pos.x, pos.y, p.anomaly ? 4.2 : 3.0, 0, Math.PI * 2);
    ctx.fillStyle = p.anomaly ? '#fecaca' : '#e0f2fe';
    ctx.fill();
  });
}

/* ==================== UI & TELEMETRY RENDERING ==================== */
function renderAll() {
  if (!state) return;

  document.getElementById('simClock').textContent = `Day ${state.dayIndex} • ${state.timestamp}`;
  document.getElementById('tempPill').textContent = `${state.ambientTempC}°C • ${state.rawTurbidityNTU} NTU`;
  document.getElementById('liveDot').classList.toggle('paused', state.paused);
  document.getElementById('btnPause').textContent = state.paused ? 'Resume' : 'Pause';
  document.getElementById('timeScrubber').value = Math.floor(state.simMinutes);

  document.getElementById('btnBaseline').classList.toggle('active', state.optimizationMode === 'baseline');
  document.getElementById('btnAI').classList.toggle('active', state.optimizationMode === 'ai_optimized');

  document.querySelectorAll('.sc-pill').forEach((el) => el.classList.toggle('active', el.dataset.scenario === state.scenario));
  document.querySelectorAll('[data-speed]').forEach((el) => el.classList.toggle('active', Number(el.dataset.speed) === state.speedMultiplier));

  const k = state.kpis;
  document.getElementById('kpiDemandSupply').textContent = `${k.totalDemandMLD} / ${k.totalSuppliedMLD} MLD`;
  document.getElementById('kpiWtpOut').textContent = `WTP: ${state.sources.wtpOutputMLD} MLD • MIDC: ${state.sources.midcBulkMLD} MLD`;
  document.getElementById('kpiNRW').textContent = `${k.nrwPct}%`;
  document.getElementById('kpiNRW').style.color = k.nrwPct > 24 ? '#ef4444' : k.nrwPct > 18 ? '#f59e0b' : '#10b981';
  document.getElementById('kpiLeakMLD').textContent = `Leakage: ${k.totalLeakageMLD} MLD`;
  document.getElementById('kpiEquity').textContent = `${k.equityIndex}%`;
  document.getElementById('kpiEquity').style.color = k.equityIndex >= 85 ? '#10b981' : '#f59e0b';
  document.getElementById('kpiAvgLPCD').textContent = `Avg: ${k.avgLPCD} LPCD (Norm: 135)`;

  const totalCap = state.esrs.reduce((s, e) => s + e.capacityKL, 0);
  const totalVol = state.esrs.reduce((s, e) => s + e.volumeKL, 0);
  document.getElementById('kpiStorage').textContent = `${Math.round((totalVol / totalCap) * 100)}%`;
  document.getElementById('kpiEnergy').textContent = `${k.dailyEnergyKWh.toLocaleString()} kWh`;
  document.getElementById('kpiCost').textContent = `₹${k.dailyEnergyCostINR.toLocaleString()} / day`;
  document.getElementById('kpiTankers').textContent = `${k.tankerTripsSaved} trips / day`;

  document.getElementById('alertsList').innerHTML = state.alerts
    .map((a) => `<div class="alert-item ${a.severity}"><strong>${a.title}</strong><span>${a.detail}</span></div>`)
    .join('');

  document.getElementById('esrGauges').innerHTML = state.esrs
    .map(
      (e) => `
      <div class="esr-box">
        <div class="esr-name" title="${e.name}">${e.name}</div>
        <div class="esr-bar-bg"><div class="esr-bar-fill" style="width:${e.levelPct}%"></div></div>
        <div class="esr-meta"><span>${e.levelPct}% (${Math.round(e.volumeKL)} KL)</span><span>Head ${e.headM}m</span></div>
      </div>`
    )
    .join('');

  syncLeafletLayers();
  renderInspector();
  renderForecastChart();
  renderWardTable();
  renderOptimizerTab();
  renderPipeTable();
  renderSensorTable();
}

function renderInspector() {
  if (!selectedNode || !state) return;
  const titleEl = document.getElementById('inspectorTitle');
  const bodyEl = document.getElementById('inspectorBody');

  if (selectedNode.type === 'ward') {
    const w = state.wards.find((x) => x.id === selectedNode.id);
    if (!w) return;
    titleEl.textContent = w.name;
    bodyEl.innerHTML = `
      <div class="insp-grid">
        <div class="insp-kv"><span>Pressure</span><strong>${w.pressureBar} bar (${w.pressureM}m)</strong></div>
        <div class="insp-kv"><span>Supply / Demand</span><strong>${w.suppliedMLD} / ${w.demandMLD} MLD</strong></div>
        <div class="insp-kv"><span>Per Capita (LPCD)</span><strong>${w.lpcd} / ${w.targetLPCD}</strong></div>
        <div class="insp-kv"><span>NRW Loss</span><strong>${w.nrwPct}% (${w.leakageMLD} MLD)</strong></div>
        <div class="insp-kv"><span>MCV Valve Open</span><strong>${w.valvePct}%</strong></div>
        <div class="insp-kv"><span>Pipe Material</span><strong>${w.pipeMaterial}</strong></div>
      </div>`;
  } else if (selectedNode.type === 'esr') {
    const e = state.esrs.find((x) => x.id === selectedNode.id);
    if (!e) return;
    titleEl.textContent = e.name;
    bodyEl.innerHTML = `
      <div class="insp-grid">
        <div class="insp-kv"><span>Tank Level</span><strong>${e.levelPct}% (${Math.round(e.volumeKL)} KL)</strong></div>
        <div class="insp-kv"><span>Capacity</span><strong>${e.capacityKL} KL</strong></div>
        <div class="insp-kv"><span>Inflow / Outflow</span><strong>${e.inflowMLD} / ${e.outflowMLD} MLD</strong></div>
        <div class="insp-kv"><span>Hydraulic Head</span><strong>${e.headM} m MSL</strong></div>
      </div>`;
  } else {
    titleEl.textContent = NODE_COORDS[selectedNode.id]?.label || 'Source / WTP';
    bodyEl.innerHTML = `
      <div class="insp-grid">
        <div class="insp-kv"><span>Vena Intake</span><strong>${state.sources.venaIntakeMLD} MLD</strong></div>
        <div class="insp-kv"><span>WTP Output</span><strong>${state.sources.wtpOutputMLD} MLD</strong></div>
        <div class="insp-kv"><span>MIDC Bulk Tie-In</span><strong>${state.sources.midcBulkMLD} MLD</strong></div>
        <div class="insp-kv"><span>Raw Turbidity</span><strong>${state.rawTurbidityNTU} NTU</strong></div>
      </div>`;
  }
}

function renderForecastChart() {
  const canvas = document.getElementById('forecastCanvas');
  if (!canvas || !state.forecast24h) return;
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  ctx.clearRect(0, 0, W, H);

  const pad = { l: 52, r: 24, t: 24, b: 36 };
  const gw = W - pad.l - pad.r;
  const gh = H - pad.t - pad.b;
  const data = state.forecast24h;
  const maxVal = Math.max(16, ...data.map((d) => Math.max(d.p90, d.capacityMLD))) * 1.1;

  const xAt = (i) => pad.l + (i / (data.length - 1)) * gw;
  const yAt = (v) => pad.t + gh - (v / maxVal) * gh;

  ctx.strokeStyle = '#1e3252';
  ctx.lineWidth = 1;
  ctx.fillStyle = '#8aa0c2';
  ctx.font = '11px Segoe UI';
  for (let v = 0; v <= maxVal; v += 4) {
    const y = yAt(v);
    ctx.beginPath();
    ctx.moveTo(pad.l, y);
    ctx.lineTo(W - pad.r, y);
    ctx.stroke();
    ctx.fillText(`${v} MLD`, 6, y + 4);
  }

  ctx.beginPath();
  data.forEach((d, i) => (i === 0 ? ctx.moveTo(xAt(i), yAt(d.p90)) : ctx.lineTo(xAt(i), yAt(d.p90))));
  for (let i = data.length - 1; i >= 0; i--) ctx.lineTo(xAt(i), yAt(data[i].p10));
  ctx.closePath();
  ctx.fillStyle = 'rgba(0, 229, 255, 0.14)';
  ctx.fill();

  ctx.beginPath();
  ctx.setLineDash([6, 4]);
  data.forEach((d, i) => (i === 0 ? ctx.moveTo(xAt(i), yAt(d.capacityMLD)) : ctx.lineTo(xAt(i), yAt(d.capacityMLD))));
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.beginPath();
  data.forEach((d, i) => (i === 0 ? ctx.moveTo(xAt(i), yAt(d.p50)) : ctx.lineTo(xAt(i), yAt(d.p50))));
  ctx.strokeStyle = '#00e5ff';
  ctx.lineWidth = 2.6;
  ctx.stroke();

  const curHour = Math.min(23, state.simMinutes / 60);
  const cx = pad.l + (curHour / 23) * gw;
  ctx.beginPath();
  ctx.moveTo(cx, pad.t);
  ctx.lineTo(cx, H - pad.b);
  ctx.strokeStyle = '#10b981';
  ctx.lineWidth = 2;
  ctx.stroke();

  data.forEach((d, i) => {
    if (i % 3 === 0) ctx.fillText(d.hour, xAt(i) - 14, H - 12);
  });
}

function renderWardTable() {
  const tbody = document.querySelector('#wardForecastTable tbody');
  tbody.innerHTML = state.wards
    .map(
      (w) => `
      <tr>
        <td><strong>${w.name}</strong></td>
        <td>${w.population.toLocaleString()} (+${w.floatingPop.toLocaleString()})</td>
        <td>Dom ${Math.round(w.consumerMix.domestic * 100)}% • Com ${Math.round(w.consumerMix.commercial * 100)}% • Ind ${Math.round(w.consumerMix.industrial * 100)}%</td>
        <td>${w.demandMLD}</td>
        <td>${w.suppliedMLD}</td>
        <td><strong>${w.lpcd}</strong></td>
        <td>${w.pressureBar} bar</td>
        <td><span class="pill-status ${w.status}">${w.status}</span></td>
      </tr>`
    )
    .join('');
}

function renderOptimizerTab() {
  const pumpBox = document.getElementById('pumpControls');
  pumpBox.innerHTML =
    state.pumps
      .map(
        (p) => `
        <button class="btn-chip ${p.active ? 'active' : ''}" onclick="togglePump('${p.id}', ${!p.active})">
          ${p.name}: ${p.active ? 'ON' : 'OFF'}
        </button>`
      )
      .join('') +
    `<button class="btn-chip ${state.midcTieInActive ? 'accent' : ''}" onclick="toggleMIDC()">
      MIDC Bulk Tie-In: ${state.midcTieInActive ? 'ACTIVE' : 'STANDBY'}
    </button>`;

  document.getElementById('valveSliders').innerHTML = state.wards
    .map(
      (w) => `
      <div class="valve-row">
        <span>${w.name}</span>
        <input type="range" min="20" max="100" value="${w.valvePct}" onchange="setValve('${w.id}', this.value)" />
        <strong>${w.valvePct}%</strong>
      </div>`
    )
    .join('');

  document.getElementById('lpcdBars').innerHTML = state.wards
    .map((w) => {
      const pct = Math.min(100, Math.round((w.lpcd / 180) * 100));
      const color = w.lpcd < 95 ? '#ef4444' : w.lpcd < 120 ? '#f59e0b' : '#10b981';
      return `
      <div class="lpcd-row">
        <div class="lpcd-head"><span>${w.name}</span><strong>${w.lpcd} LPCD (${w.pressureBar} bar)</strong></div>
        <div class="lpcd-track">
          <div class="lpcd-fill" style="width:${pct}%;background:${color}"></div>
          <div class="lpcd-target-line" title="135 LPCD CPHEEO Norm"></div>
        </div>
      </div>`;
    })
    .join('');
}

function renderPipeTable() {
  const tbody = document.querySelector('#pipeTable tbody');
  tbody.innerHTML = state.pipes
    .map(
      (p) => `
      <tr>
        <td><strong>${p.id}</strong></td>
        <td>${p.from} → ${p.to}</td>
        <td>${p.material} (C=${p.cFactor})</td>
        <td>${p.lengthM}m / Ø${p.diameterMM}mm</td>
        <td>${p.flowMLD}</td>
        <td>${p.velocityMS}</td>
        <td>${p.headLossM} m</td>
        <td><span class="pill-status ${p.anomaly ? 'critical' : 'normal'}">${p.anomaly ? `ANOMALY (+${p.burstLeakMLD} MLD)` : 'NOMINAL'}</span></td>
      </tr>`
    )
    .join('');
}

function renderSensorTable() {
  const tbody = document.querySelector('#sensorTable tbody');
  if (!tbody || !state.sensors) return;
  tbody.innerHTML = state.sensors
    .map(
      (s) => `
      <tr>
        <td><strong>${s.id}</strong></td>
        <td>${s.category}</td>
        <td>${s.location}</td>
        <td><strong>${s.primaryReading}</strong></td>
        <td>${s.secondaryReading}</td>
        <td>${s.snrDB} dB / ${s.rssiDBm} dBm / ${s.batteryV}V</td>
        <td><span class="pill-status ${s.status === 'nominal' ? 'normal' : s.status === 'warning' ? 'deficit' : 'critical'}">${s.status}</span></td>
      </tr>`
    )
    .join('');
}

window.togglePump = (pumpId, active) => sendControl({ pumpToggle: { pumpId, active } });
window.toggleMIDC = () => {
  if (!state) return;
  sendControl({ midcTieInActive: !state.midcTieInActive });
};
window.setValve = (wardId, valvePct) => sendControl({ wardValve: { wardId, valvePct: Number(valvePct) } });

function wireEvents() {
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
      document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById(btn.dataset.tab).classList.add('active');
      if (btn.dataset.tab === 'tab-gis' && map) setTimeout(() => map.invalidateSize(), 80);
    });
  });

  document.getElementById('btnSatMode').addEventListener('click', () => setMapTheme('satellite'));
  document.getElementById('btnDarkMode').addEventListener('click', () => setMapTheme('dark'));
  document.querySelectorAll('.cam-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.cam-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      flyToPreset(btn.dataset.cam);
    });
  });

  document.querySelectorAll('[data-speed]').forEach((btn) => {
    btn.addEventListener('click', () => sendControl({ speedMultiplier: Number(btn.dataset.speed), paused: false }));
  });
  document.getElementById('btnPause').addEventListener('click', () => {
    if (!state) return;
    sendControl({ paused: !state.paused });
  });
  document.getElementById('btnReset').addEventListener('click', () => sendControl({ action: 'reset' }));
  document.getElementById('btnBaseline').addEventListener('click', () => sendControl({ optimizationMode: 'baseline' }));
  document.getElementById('btnAI').addEventListener('click', () => sendControl({ optimizationMode: 'ai_optimized' }));
  document.getElementById('btnAutoOpt').addEventListener('click', () => sendControl({ optimizationMode: 'ai_optimized', clearManualValves: true }));

  document.querySelectorAll('.sc-pill').forEach((btn) => {
    btn.addEventListener('click', () => sendControl({ scenario: btn.dataset.scenario }));
  });
  document.getElementById('timeScrubber').addEventListener('change', (e) => {
    sendControl({ simMinutes: Number(e.target.value) });
  });

  document.getElementById('btnExportJSON').addEventListener('click', () => {
    if (!state) return;
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `butibori-smart-water-day${state.dayIndex}-${state.timestamp.replace(':', '')}.json`;
    a.click();
  });

  document.getElementById('btnExportCSV').addEventListener('click', () => {
    if (!state) return;
    const header = 'WardID,WardName,Population,FloatingPop,DemandMLD,SuppliedMLD,LeakageMLD,NRW_Pct,LPCD,PressureBar,ValvePct,Status\n';
    const rows = state.wards
      .map((w) => `${w.id},"${w.name}",${w.population},${w.floatingPop},${w.demandMLD},${w.suppliedMLD},${w.leakageMLD},${w.nrwPct},${w.lpcd},${w.pressureBar},${w.valvePct},${w.status}`)
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `butibori-ward-audit-day${state.dayIndex}.csv`;
    a.click();
  });

  window.addEventListener('resize', resizeFlowCanvas);
}

function connectSSE() {
  const es = new EventSource('/api/stream');
  es.onmessage = (ev) => {
    state = JSON.parse(ev.data);
    renderAll();
  };
  es.onerror = () => {
    es.close();
    setTimeout(connectSSE, 2000);
  };
}

document.addEventListener('DOMContentLoaded', () => {
  initMap();
  wireEvents();
  connectSSE();
  requestAnimationFrame(animateFlowCanvas);
});
