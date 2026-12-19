const fs = require('fs');
const path = require('path');

const query = `[out:json][timeout:30];
(
  way["building"](20.912,78.985,20.942,79.020);
  way["highway"~"trunk|primary|secondary|tertiary|residential"](20.912,78.985,20.942,79.020);
  way["waterway"](20.910,78.980,20.945,79.025);
  node["man_made"~"water_tower|water_works|storage_tank|reservoir_covered"](20.905,78.975,20.950,79.030);
  way["man_made"~"water_tower|water_works|storage_tank|reservoir_covered"](20.905,78.975,20.950,79.030);
);
out body;
>;
out skel qt;`;

fetch('https://overpass-api.de/api/interpreter', {
  method: 'POST',
  headers: {
    'User-Agent': 'ButiboriSmartWaterTwin/1.0',
    'Content-Type': 'application/x-www-form-urlencoded'
  },
  body: 'data=' + encodeURIComponent(query)
})
  .then((r) => r.json())
  .then((raw) => {
    const nodes = {};
    for (const el of raw.elements || []) {
      if (el.type === 'node') nodes[el.id] = [el.lat, el.lon];
    }
    const buildings = [];
    const roads = [];
    const waterways = [];
    const waterInfra = [];

    for (const el of raw.elements || []) {
      if (el.type === 'node' && el.tags && el.tags.man_made) {
        waterInfra.push({ id: el.id, lat: el.lat, lon: el.lon, tags: el.tags });
      }
      if (el.type === 'way' && el.nodes && el.tags) {
        const pts = el.nodes.map((id) => nodes[id]).filter(Boolean);
        if (pts.length < 2) continue;
        if (el.tags.building) {
          const levels = Number(el.tags['building:levels']) || (el.tags.building === 'industrial' ? 2 : 1);
          buildings.push({ pts, levels, kind: el.tags.building });
        } else if (el.tags.highway) {
          roads.push({ pts, kind: el.tags.highway, name: el.tags.name || '' });
        } else if (el.tags.waterway) {
          waterways.push({ pts, kind: el.tags.waterway, name: el.tags.name || '' });
        } else if (el.tags.man_made) {
          const c = pts[0];
          waterInfra.push({ id: el.id, lat: c[0], lon: c[1], tags: el.tags });
        }
      }
    }

    const outDir = path.join(__dirname, 'data');
    fs.mkdirSync(outDir, { recursive: true });
    const out = {
      fetchedAt: new Date().toISOString(),
      center: { lat: 20.927088, lng: 79.003941 },
      counts: {
        buildings: buildings.length,
        roads: roads.length,
        waterways: waterways.length,
        waterInfra: waterInfra.length
      },
      buildings: buildings.slice(0, 900),
      roads: roads.slice(0, 350),
      waterways,
      waterInfra
    };
    fs.writeFileSync(path.join(outDir, 'butibori-osm.json'), JSON.stringify(out));
    console.log('SAVED:', JSON.stringify(out.counts));
  })
  .catch((err) => {
    console.error('OVERPASS_ERR:', err.message);
    process.exit(1);
  });
