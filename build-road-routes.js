const fs = require('fs');
const path = require('path');
const { SOURCES, WTP, ESRS, WARDS, PIPES } = require('./network-model');

const osmPath = path.join(__dirname, 'data', 'butibori-osm.json');
const osm = JSON.parse(fs.readFileSync(osmPath, 'utf8'));

function haversineM(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// Build graph from OSM road polylines
const nodes = []; // { id, lat, lng }
const keyToId = new Map();
const adj = new Map(); // id -> [{ to, dist }]

function getOrAddNode(lat, lng) {
  // Snap within ~4m to connect intersections
  const key = `${lat.toFixed(5)},${lng.toFixed(5)}`;
  if (keyToId.has(key)) return keyToId.get(key);
  const id = nodes.length;
  nodes.push({ id, lat, lng });
  keyToId.set(key, id);
  adj.set(id, []);
  return id;
}

for (const road of osm.roads || []) {
  for (let i = 0; i < road.pts.length - 1; i++) {
    const [lat1, lon1] = road.pts[i];
    const [lat2, lon2] = road.pts[i + 1];
    const u = getOrAddNode(lat1, lon1);
    const v = getOrAddNode(lat2, lon2);
    if (u === v) continue;
    const d = haversineM(lat1, lon1, lat2, lon2);
    adj.get(u).push({ to: v, dist: d });
    adj.get(v).push({ to: u, dist: d });
  }
}

// Connect nearby disconnected road components (< 45m) so graph is navigable across Butibori
for (let i = 0; i < nodes.length; i++) {
  for (let j = i + 1; j < nodes.length; j++) {
    const dlat = Math.abs(nodes[i].lat - nodes[j].lat);
    const dlng = Math.abs(nodes[i].lng - nodes[j].lng);
    if (dlat > 0.0005 || dlng > 0.0005) continue;
    const d = haversineM(nodes[i].lat, nodes[i].lng, nodes[j].lat, nodes[j].lng);
    if (d > 1 && d < 45) {
      const existing = adj.get(i).some((e) => e.to === j);
      if (!existing) {
        adj.get(i).push({ to: j, dist: d });
        adj.get(j).push({ to: i, dist: d });
      }
    }
  }
}

function nearestRoadNode(lat, lng) {
  let best = -1;
  let bestD = Infinity;
  for (const n of nodes) {
    const d = haversineM(lat, lng, n.lat, n.lng);
    if (d < bestD) {
      bestD = d;
      best = n.id;
    }
  }
  return best;
}

function dijkstra(startId, endId) {
  const dist = new Float64Array(nodes.length).fill(Infinity);
  const prev = new Int32Array(nodes.length).fill(-1);
  const visited = new Uint8Array(nodes.length);
  dist[startId] = 0;

  for (let iter = 0; iter < nodes.length; iter++) {
    let u = -1;
    let minD = Infinity;
    for (let i = 0; i < nodes.length; i++) {
      if (!visited[i] && dist[i] < minD) {
        minD = dist[i];
        u = i;
      }
    }
    if (u === -1 || u === endId) break;
    visited[u] = 1;
    for (const edge of adj.get(u) || []) {
      const alt = dist[u] + edge.dist;
      if (alt < dist[edge.to]) {
        dist[edge.to] = alt;
        prev[edge.to] = u;
      }
    }
  }

  if (prev[endId] === -1 && startId !== endId) return null;
  const pathPts = [];
  let cur = endId;
  while (cur !== -1) {
    pathPts.push([nodes[cur].lat, nodes[cur].lng]);
    cur = prev[cur];
  }
  return pathPts.reverse();
}

const allCoords = {};
SOURCES.forEach((s) => (allCoords[s.id] = [s.lat, s.lng]));
allCoords[WTP.id] = [WTP.lat, WTP.lng];
ESRS.forEach((e) => (allCoords[e.id] = [e.lat, e.lng]));
WARDS.forEach((w) => (allCoords[w.id] = [w.lat, w.lng]));

const routes = {};
let roadRoutedCount = 0;

for (const pipe of PIPES) {
  const cFrom = allCoords[pipe.from];
  const cTo = allCoords[pipe.to];
  if (!cFrom || !cTo) continue;

  const u = nearestRoadNode(cFrom[0], cFrom[1]);
  const v = nearestRoadNode(cTo[0], cTo[1]);
  const roadPath = u !== -1 && v !== -1 ? dijkstra(u, v) : null;

  if (roadPath && roadPath.length >= 2) {
    routes[pipe.id] = [cFrom, ...roadPath, cTo];
    roadRoutedCount++;
  } else {
    // Orthogonal L-shaped street-grid fallback if disconnected
    routes[pipe.id] = [cFrom, [cFrom[0], cTo[1]], cTo];
  }
}

fs.writeFileSync(path.join(__dirname, 'data', 'pipe-routes.json'), JSON.stringify(routes, null, 2));
console.log(`ROUTED ${roadRoutedCount}/${PIPES.length} pipes along real OSM roads (graph nodes: ${nodes.length})`);
