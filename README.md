# Butibori Smart Water Supply Digital Twin (PS-1.2)

**Focus:** Butibori Nagar Parishad, Nagpur District, Maharashtra (`20.927088, 79.003941`)  
**Context:** Flow-monitoring, demand-forecasting, and AI valve-allocation framework aligned with MJP / AMRUT 2.0 urban water supply initiatives.

## Key Features
- **100% Free Satellite Hybrid GIS** (Esri World Imagery + OpenStreetMap Road-Aligned Pipelines via Leaflet + HTML5 Canvas)
- **Road-Aligned Pipe Network (`16/16` pipes)**: Routed along real Butibori OpenStreetMap roads (`data/pipe-routes.json`)
- **Hazen-Williams Hydraulic Solver**: Live pipe head loss, flow velocity (`m/s`), residual ward pressures (`bar` / `mH₂O`), ESR tank mass balance, and pressure-driven NRW leakage
- **AI Demand Forecasting**: 24-hour diurnal curves with P10/P50/P90 confidence bands and weather sensitivity
- **AI Allocation Optimizer**: Balances Motorized Control Valves (MCVs) and MIDC Bulk Tie-In dispatch to maximize CPHEEO 135 LPCD equity and reduce NRW
- **21 Physically-Coupled IoT Sensors**: Ultrasonic flowmeters, piezoresistive pressure transmitters, online water-quality analyzers (NTU, Cl₂ decay, pH, TDS), and acoustic leak correlators
- **Live Fault & Stress Scenarios**: Normal Day, Vidarbha Heatwave (44°C), Ward 8 Pipe Burst, Vena River Turbidity Spike, and WTP Pump #2 Trip

## Quick Start
```powershell
git clone <your-repo-url>
cd butibori-smart-water
node server.js
```
Open `http://localhost:3080` in your browser (zero npm install or paid API keys required).
