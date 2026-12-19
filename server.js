/**
 * Butibori Nagar Parishad — Smart Water Supply Digital Twin Server
 * Zero-dependency Node.js HTTP + SSE server
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const { ButiboriSimulation } = require('./sim-engine');

const PORT = process.env.PORT || 3080;
const PUBLIC_DIR = path.join(__dirname, 'public');

const sim = new ButiboriSimulation();
const sseClients = new Set();

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png'
};

// Advance simulation every 1000ms
setInterval(() => {
  const state = sim.step(5);
  const payload = `data: ${JSON.stringify(state)}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(payload);
    } catch {
      sseClients.delete(res);
    }
  }
}, 1000);

function sendJSON(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 1e6) reject(new Error('Body too large'));
    });
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (e) {
        reject(e);
      }
    });
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

  // 1. SSE Real-time Stream
  if (url.pathname === '/api/stream' && req.method === 'GET') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive'
    });
    res.write(`data: ${JSON.stringify(sim.latestState)}\n\n`);
    sseClients.add(res);
    req.on('close', () => sseClients.delete(res));
    return;
  }

  // 2. Current State
  if (url.pathname === '/api/state' && req.method === 'GET') {
    return sendJSON(res, 200, sim.latestState);
  }

  // 2b. Real OpenStreetMap Geometry for Butibori
  if (url.pathname === '/api/osm' && req.method === 'GET') {
    const osmPath = path.join(__dirname, 'data', 'butibori-osm.json');
    return fs.readFile(osmPath, 'utf8', (err, data) => {
      if (err) return sendJSON(res, 404, { error: 'OSM cache not found' });
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(data);
    });
  }

  // 3. Control & Scenario Injection
  if (url.pathname === '/api/control' && req.method === 'POST') {
    try {
      const body = await readBody(req);
      if (body.action === 'reset') {
        sim.reset();
      } else {
        if (body.scenario) sim.setScenario(body.scenario);
        if (body.optimizationMode) sim.setOptimizationMode(body.optimizationMode);
        if (typeof body.paused === 'boolean') sim.paused = body.paused;
        if (typeof body.speedMultiplier === 'number') sim.speedMultiplier = Math.max(0.5, Math.min(24, body.speedMultiplier));
        if (typeof body.midcTieInActive === 'boolean') sim.midcTieInActive = body.midcTieInActive;
        if (typeof body.simMinutes === 'number') sim.simMinutes = ((body.simMinutes % 1440) + 1440) % 1440;
        if (body.wardValve && body.wardValve.wardId) {
          sim.manualWardValves[body.wardValve.wardId] = Math.max(15, Math.min(100, Number(body.wardValve.valvePct)));
        }
        if (body.clearManualValves) {
          sim.manualWardValves = {};
        }
        if (body.pumpToggle && body.pumpToggle.pumpId) {
          sim.manualPumpActive[body.pumpToggle.pumpId] = Boolean(body.pumpToggle.active);
        }
        sim.step(0);
      }
      const payload = `data: ${JSON.stringify(sim.latestState)}\n\n`;
      for (const client of sseClients) {
        try {
          client.write(payload);
        } catch {
          sseClients.delete(client);
        }
      }
      return sendJSON(res, 200, sim.latestState);
    } catch (err) {
      return sendJSON(res, 400, { error: err.message });
    }
  }

  // 4. Static Files
  let filePath = path.join(PUBLIC_DIR, url.pathname === '/' ? 'index.html' : url.pathname);
  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    return res.end('Forbidden');
  }
  fs.readFile(filePath, (err, content) => {
    if (err) {
      res.writeHead(404);
      return res.end('Not found');
    }
    const ext = path.extname(filePath);
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    res.end(content);
  });
});

server.listen(PORT, () => {
  console.log(`Butibori Smart Water Digital Twin running at http://localhost:${PORT}`);
});
