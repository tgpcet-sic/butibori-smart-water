/**
 * Butibori Nagar Parishad — Hydraulic, Demand-Forecasting & AI Allocation Engine
 */

const fs = require('fs');
const path = require('path');
const {
  BUTIBORI_CENTER,
  SOURCES,
  WTP,
  ESRS,
  WARDS,
  PIPES
} = require('./network-model');

let PIPE_ROUTES = {};
try {
  PIPE_ROUTES = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'pipe-routes.json'), 'utf8'));
} catch {
  PIPE_ROUTES = {};
}

// Diurnal multipliers (00:00 .. 23:00) for Indian municipal + industrial edge town
const DIURNAL_DOMESTIC = [
  0.22, 0.18, 0.17, 0.21, 0.38, 0.72, 1.38, 1.68, 1.55, 1.24, 0.98, 0.88,
  0.84, 0.78, 0.74, 0.76, 0.88, 1.15, 1.42, 1.48, 1.26, 0.92, 0.56, 0.34
];
const DIURNAL_COMMERCIAL = [
  0.15, 0.12, 0.12, 0.14, 0.22, 0.45, 0.78, 1.05, 1.28, 1.45, 1.52, 1.48,
  1.35, 1.28, 1.32, 1.38, 1.42, 1.35, 1.22, 1.05, 0.82, 0.52, 0.32, 0.20
];
const DIURNAL_INDUSTRIAL = [
  0.65, 0.62, 0.60, 0.62, 0.70, 0.88, 1.08, 1.18, 1.22, 1.25, 1.25, 1.22,
  1.12, 1.18, 1.22, 1.20, 1.15, 1.05, 0.95, 0.88, 0.82, 0.78, 0.72, 0.68
];
const DIURNAL_INSTITUTIONAL = [
  0.12, 0.10, 0.10, 0.12, 0.20, 0.42, 0.82, 1.25, 1.55, 1.62, 1.50, 1.38,
  1.22, 1.18, 1.28, 1.24, 0.95, 0.68, 0.45, 0.32, 0.22, 0.18, 0.15, 0.13
];

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function hazenWilliamsHeadLoss(flowM3s, lengthM, diameterMM, cFactor) {
  if (flowM3s <= 0.00001) return 0.02;
  const D = diameterMM / 1000;
  return (10.67 * lengthM * Math.pow(flowM3s, 1.852)) / (Math.pow(cFactor, 1.852) * Math.pow(D, 4.87));
}

class ButiboriSimulation {
  constructor() {
    this.reset();
  }

  reset() {
    this.simMinutes = 7 * 60 + 30; // Start at 07:30 AM (morning peak)
    this.dayIndex = 1;
    this.speedMultiplier = 1; // 1 tick = 5 sim minutes
    this.paused = false;
    this.scenario = 'normal'; // normal | heatwave | pipe_burst | turbidity_spike | pump_outage
    this.optimizationMode = 'baseline'; // baseline | ai_optimized
    this.ambientTempC = 33.5;
    this.midcTieInActive = false;
    this.manualWardValves = {}; // optional manual overrides { wardId: pct }
    this.manualPumpActive = { PUMP_1: true, PUMP_2: true };

    this.esrState = ESRS.map((e) => ({
      ...e,
      levelPct: e.initialLevelPct,
      volumeKL: (e.initialLevelPct / 100) * e.capacityKL,
      inflowMLD: 0,
      outflowMLD: 0,
      headM: e.groundElevM + e.stagingHeightM + (e.initialLevelPct / 100) * 4.5
    }));

    this.wardState = WARDS.map((w) => ({
      ...w,
      valvePct: w.baselineValvePct,
      demandMLD: 0,
      suppliedMLD: 0,
      leakageMLD: 0,
      pressureBar: 1.5,
      pressureM: 15,
      lpcd: 110,
      nrwPct: w.baseNRWRatio * 100,
      status: 'normal'
    }));

    this.pipeState = PIPES.map((p) => ({
      ...p,
      flowMLD: 0,
      velocityMS: 0,
      headLossM: 0,
      burstLeakMLD: 0,
      anomaly: false
    }));

    this.alerts = [];
    this.history = []; // last 48 snapshots
    this.latestState = null;

    this.step(0); // Initial solve without advancing clock
  }

  getScenarioConfig() {
    switch (this.scenario) {
      case 'heatwave':
        return {
          label: 'Vidarbha Summer Heatwave (44.2°C)',
          tempC: 44.2,
          demandFactor: 1.28,
          turbidityNTU: 11.2,
          wtpThrottle: 1.0,
          burstPipeId: null,
          pumpTrip: false
        };
      case 'pipe_burst':
        return {
          label: 'Major Pipe Burst — Ward 8 (Choti Bori 200mm AC)',
          tempC: 34.0,
          demandFactor: 1.02,
          turbidityNTU: 9.0,
          wtpThrottle: 1.0,
          burstPipeId: 'P_DIST_W8',
          pumpTrip: false
        };
      case 'turbidity_spike':
        return {
          label: 'Vena River Raw Turbidity Spike (86 NTU)',
          tempC: 29.5,
          demandFactor: 0.96,
          turbidityNTU: 86.0,
          wtpThrottle: 0.62,
          burstPipeId: null,
          pumpTrip: false
        };
      case 'pump_outage':
        return {
          label: 'WTP Main Pump #2 Trip (50% Pumping)',
          tempC: 35.0,
          demandFactor: 1.05,
          turbidityNTU: 8.8,
          wtpThrottle: 1.0,
          burstPipeId: null,
          pumpTrip: true
        };
      default:
        return {
          label: 'Normal Municipal Operations',
          tempC: 33.5,
          demandFactor: 1.0,
          turbidityNTU: 8.5,
          wtpThrottle: 1.0,
          burstPipeId: null,
          pumpTrip: false
        };
    }
  }

  setScenario(scenario) {
    const valid = ['normal', 'heatwave', 'pipe_burst', 'turbidity_spike', 'pump_outage'];
    if (!valid.includes(scenario)) return;
    this.scenario = scenario;
    const cfg = this.getScenarioConfig();
    this.ambientTempC = cfg.tempC;
    if (scenario === 'pump_outage') {
      this.manualPumpActive.PUMP_2 = false;
    } else {
      this.manualPumpActive.PUMP_2 = true;
    }
    this.step(0);
  }

  setOptimizationMode(mode) {
    if (mode !== 'baseline' && mode !== 'ai_optimized') return;
    this.optimizationMode = mode;
    if (mode === 'ai_optimized') {
      this.manualWardValves = {};
    }
    this.step(0);
  }

  computeWardDemandMLD(ward, hourFloat, tempC, demandFactor) {
    const h0 = Math.floor(hourFloat) % 24;
    const h1 = (h0 + 1) % 24;
    const frac = hourFloat - Math.floor(hourFloat);
    const lerp = (arr) => arr[h0] * (1 - frac) + arr[h1] * frac;

    const mix = ward.consumerMix;
    const diurnal =
      mix.domestic * lerp(DIURNAL_DOMESTIC) +
      mix.commercial * lerp(DIURNAL_COMMERCIAL) +
      mix.industrial * lerp(DIURNAL_INDUSTRIAL) +
      mix.institutional * lerp(DIURNAL_INSTITUTIONAL);

    // Temperature sensitivity: +1.6% per °C above 30°C
    const tempBoost = 1 + Math.max(0, tempC - 30) * 0.016;
    const effectivePop = ward.population + ward.floatingPop * 0.45;
    const baseDailyMLD = (effectivePop * ward.targetLPCD) / 1e6;
    return baseDailyMLD * diurnal * tempBoost * demandFactor;
  }

  computeOptimalValves(hourFloat) {
    // AI Allocation Optimizer:
    // 1. Boosts tail-end & deficit wards (Ward 4, Ward 8) during peak hours
    // 2. Applies night-time PRV pressure-throttling (00:00–05:00) to slash NRW leakage
    // 3. Isolates burst pipe segment if pipe_burst is active
    const isNightMNF = hourFloat >= 0 && hourFloat < 5;
    const result = {};
    for (const w of WARDS) {
      if (this.scenario === 'pipe_burst' && w.id === 'W8_CHOTI_BORI') {
        result[w.id] = 35; // Partial isolation & bypass via tie-line
        continue;
      }
      if (isNightMNF) {
        // Night Pressure Management: reduce excess head to curb background leakage
        result[w.id] = w.id === 'W4_PERIPH' ? 68 : 54;
      } else {
        // Peak & daytime equity balancing
        if (w.id === 'W4_PERIPH') result[w.id] = 96;
        else if (w.id === 'W8_CHOTI_BORI') result[w.id] = 92;
        else if (w.id === 'W5_STATION') result[w.id] = 88;
        else if (w.id === 'W6_VENA') result[w.id] = 84;
        else if (w.id === 'W7_MIDC_EDGE') result[w.id] = 78; // Prevent over-pressuring MIDC edge
        else if (w.id === 'Z_MIDC_ALLIED') result[w.id] = 74;
        else result[w.id] = 82;
      }
    }
    return result;
  }

  step(deltaMinutes = 5) {
    if (deltaMinutes > 0 && !this.paused) {
      this.simMinutes += deltaMinutes * this.speedMultiplier;
      while (this.simMinutes >= 1440) {
        this.simMinutes -= 1440;
        this.dayIndex += 1;
      }
    }

    const hourFloat = this.simMinutes / 60;
    const cfg = this.getScenarioConfig();
    const isAI = this.optimizationMode === 'ai_optimized';

    // Determine MIDC Bulk Tie-In activation
    const autoMidcNeeded =
      isAI && (this.scenario === 'turbidity_spike' || this.scenario === 'heatwave' || this.scenario === 'pump_outage');
    const midcActive = this.midcTieInActive || autoMidcNeeded;

    // 1. WTP Production & Pumping
    const pump1On = this.manualPumpActive.PUMP_1;
    const pump2On = this.manualPumpActive.PUMP_2 && !cfg.pumpTrip;
    const activePumps = (pump1On ? 1 : 0) + (pump2On ? 1 : 0);
    const maxPumpFlowMLD =
      (pump1On ? WTP.pumps[0].maxFlowMLD : 0) + (pump2On ? WTP.pumps[1].maxFlowMLD : 0);

    const rawIntakeMLD = Math.min(SOURCES[0].maxCapacityMLD, WTP.capacityMLD * cfg.wtpThrottle);
    const wtpOutputMLD = Math.min(rawIntakeMLD, maxPumpFlowMLD);
    const midcBulkMLD = midcActive ? (this.scenario === 'turbidity_spike' ? 4.2 : 2.8) : 0;

    // 2. Optimal or Baseline Valve Positions
    const aiValves = isAI ? this.computeOptimalValves(hourFloat) : null;

    // 3. Compute ESR inflows from WTP + MIDC
    const esrMap = {};
    this.esrState.forEach((esr) => {
      esrMap[esr.id] = esr;
      esr.inflowMLD = 0;
      esr.outflowMLD = 0;
    });

    // Distribute WTP output across ESRs (AI balances toward lower-level ESRs)
    const esrWeights = {
      ESR_CENTRAL: isAI ? 0.34 : 0.42,
      ESR_WARD4: isAI ? 0.28 : 0.17,
      ESR_WARD7: isAI ? 0.18 : 0.25,
      ESR_CHOTI_BORI: isAI ? 0.20 : 0.16
    };

    esrMap.ESR_CENTRAL.inflowMLD += wtpOutputMLD * esrWeights.ESR_CENTRAL;
    esrMap.ESR_WARD4.inflowMLD += wtpOutputMLD * esrWeights.ESR_WARD4;
    esrMap.ESR_WARD7.inflowMLD += wtpOutputMLD * esrWeights.ESR_WARD7 + midcBulkMLD;
    esrMap.ESR_CHOTI_BORI.inflowMLD += wtpOutputMLD * esrWeights.ESR_CHOTI_BORI;

    // 4. Solve Ward Demands, Pressures, Supply, and NRW Leakage
    let totalDemandMLD = 0;
    let totalSuppliedMLD = 0;
    let totalLeakageMLD = 0;
    let totalPop = 0;
    let weightedLPCD = 0;

    const dtHours = deltaMinutes > 0 && !this.paused ? (deltaMinutes * this.speedMultiplier) / 60 : 0;

    this.wardState = WARDS.map((w) => {
      const esr = esrMap[w.esrId];
      const valvePct =
        this.manualWardValves[w.id] !== undefined
          ? this.manualWardValves[w.id]
          : isAI
          ? aiValves[w.id]
          : w.baselineValvePct;

      const demandMLD = this.computeWardDemandMLD(w, hourFloat, cfg.tempC, cfg.demandFactor);
      const pipe = PIPES.find((p) => p.to === w.id);
      const flowM3s = (demandMLD * 1000) / 86400;
      const hf = pipe ? hazenWilliamsHeadLoss(flowM3s, pipe.lengthM, pipe.diameterMM, pipe.cFactor) : 2.1;

      // Valve headloss: lower valvePct -> higher throttling loss
      const valveFactor = clamp(valvePct / 100, 0.15, 1.0);
      const valveLossM = (1 - valveFactor) * 9.5;

      // Burst impact on Ward 8
      const isBurstTarget = cfg.burstPipeId === 'P_DIST_W8' && w.id === 'W8_CHOTI_BORI';
      const burstLossM = isBurstTarget ? 9.8 : 0;
      const burstLeakMLD = isBurstTarget ? (isAI ? 0.65 : 1.95) : 0;

      // AI tie-line boost for Ward 4 / Ward 8
      const tieBoostM = isAI && (w.id === 'W4_PERIPH' || w.id === 'W8_CHOTI_BORI') ? 2.4 : 0;

      const esrHeadM = esr.groundElevM + esr.stagingHeightM + (esr.levelPct / 100) * 4.5;
      const residualM = clamp(esrHeadM - w.elevationM - hf - valveLossM - burstLossM + tieBoostM, 1.5, 32);
      const pressureBar = +(residualM / 10.197).toFixed(2);

      // Delivery ratio depends on valve opening, ESR availability, and residual pressure
      const esrAvail = esr.levelPct > 6 ? 1.0 : esr.levelPct / 6;
      const pressureDelivery = clamp(residualM / 13.5, 0.35, 1.08);
      const valveDelivery = clamp(0.45 + 0.62 * valveFactor, 0.3, 1.05);
      const suppliedMLD = Math.min(demandMLD * 1.03, demandMLD * pressureDelivery * valveDelivery * esrAvail);

      // Pressure-driven NRW leakage (FAVAD model)
      const nrwReductionFactor = isAI ? 0.72 : 1.0; // AI night-pressure mgmt + active leak isolation
      const pressureFactor = Math.pow(residualM / 16.0, 1.1);
      const baseLeakMLD = suppliedMLD * w.baseNRWRatio * pressureFactor * nrwReductionFactor;
      const leakageMLD = baseLeakMLD + burstLeakMLD;

      esr.outflowMLD += suppliedMLD + leakageMLD;

      const effPop = w.population + w.floatingPop * 0.45;
      const netConsumerMLD = Math.max(0, suppliedMLD - baseLeakMLD * 0.35);
      const lpcd = Math.round((netConsumerMLD * 1e6) / effPop);

      totalDemandMLD += demandMLD;
      totalSuppliedMLD += suppliedMLD;
      totalLeakageMLD += leakageMLD;
      totalPop += effPop;
      weightedLPCD += lpcd * effPop;

      let status = 'normal';
      if (isBurstTarget) status = 'critical';
      else if (pressureBar < 1.05 || lpcd < 85) status = 'deficit';
      else if (pressureBar > 2.45) status = 'overpressure';

      return {
        ...w,
        valvePct: Math.round(valvePct),
        demandMLD: +demandMLD.toFixed(3),
        suppliedMLD: +suppliedMLD.toFixed(3),
        leakageMLD: +leakageMLD.toFixed(3),
        pressureBar,
        pressureM: +residualM.toFixed(1),
        lpcd,
        nrwPct: +((leakageMLD / Math.max(0.01, suppliedMLD + leakageMLD)) * 100).toFixed(1),
        status
      };
    });

    // 5. Update ESR Tank Levels
    this.esrState = this.esrState.map((esr) => {
      const netMLD = esr.inflowMLD - esr.outflowMLD;
      const deltaKL = (netMLD * 1000 * dtHours) / 24;
      const newVolKL = clamp(esr.volumeKL + deltaKL, 0.05 * esr.capacityKL, 0.98 * esr.capacityKL);
      const levelPct = +((newVolKL / esr.capacityKL) * 100).toFixed(1);
      return {
        ...esr,
        volumeKL: +newVolKL.toFixed(1),
        levelPct,
        inflowMLD: +esr.inflowMLD.toFixed(2),
        outflowMLD: +esr.outflowMLD.toFixed(2),
        headM: +(esr.groundElevM + esr.stagingHeightM + (levelPct / 100) * 4.5).toFixed(1)
      };
    });

    // 6. Update Pipe Flows & Velocities
    this.pipeState = PIPES.map((p) => {
      let flowMLD = 0;
      if (p.id === 'P_RAW_VENA') flowMLD = rawIntakeMLD;
      else if (p.id === 'P_BULK_MIDC') flowMLD = midcBulkMLD;
      else if (p.id === 'P_RISE_CENTRAL') flowMLD = wtpOutputMLD * esrWeights.ESR_CENTRAL;
      else if (p.id === 'P_RISE_WARD4') flowMLD = wtpOutputMLD * esrWeights.ESR_WARD4;
      else if (p.id === 'P_RISE_WARD7') flowMLD = wtpOutputMLD * esrWeights.ESR_WARD7;
      else if (p.id === 'P_RISE_CHOTI') flowMLD = wtpOutputMLD * esrWeights.ESR_CHOTI_BORI;
      else if (p.kind === 'tie_line') flowMLD = isAI ? 0.65 : 0.12;
      else {
        const targetWard = this.wardState.find((w) => w.id === p.to);
        flowMLD = targetWard ? targetWard.suppliedMLD + targetWard.leakageMLD : 0.5;
      }

      const flowM3s = (flowMLD * 1000) / 86400;
      const areaM2 = Math.PI * Math.pow(p.diameterMM / 2000, 2);
      const velocityMS = +(flowM3s / areaM2).toFixed(2);
      const headLossM = +hazenWilliamsHeadLoss(flowM3s, p.lengthM, p.diameterMM, p.cFactor).toFixed(2);
      const isBurst = cfg.burstPipeId === p.id;

      return {
        ...p,
        waypoints: PIPE_ROUTES[p.id] || null,
        flowMLD: +flowMLD.toFixed(2),
        velocityMS,
        headLossM,
        burstLeakMLD: isBurst ? (isAI ? 0.65 : 1.95) : 0,
        anomaly: isBurst || velocityMS > 2.1
      };
    });

    // 7. KPIs & Energy
    const nrwPct = +((totalLeakageMLD / Math.max(0.01, totalSuppliedMLD + totalLeakageMLD)) * 100).toFixed(1);
    const avgLPCD = Math.round(weightedLPCD / Math.max(1, totalPop));
    const lpcdValues = this.wardState.map((w) => w.lpcd);
    const minLPCD = Math.min(...lpcdValues);
    const maxLPCD = Math.max(...lpcdValues);
    const equityIndex = +(clamp(100 - ((maxLPCD - minLPCD) / Math.max(1, avgLPCD)) * 45, 35, 99)).toFixed(1);

    const pumpKW =
      (pump1On ? WTP.pumps[0].powerKW * (isAI ? 0.88 : 1.0) : 0) +
      (pump2On ? WTP.pumps[1].powerKW * (isAI ? 0.88 : 1.0) : 0);
    const dailyEnergyKWh = Math.round(pumpKW * 20);
    const dailyEnergyCostINR = Math.round(dailyEnergyKWh * WTP.energyTariffINRPerKWh);

    // 8. Generate Live Alerts
    this.alerts = this.buildAlerts(cfg, midcActive, nrwPct, equityIndex);

    // 9. Build 24h Forecast
    const forecast24h = this.build24hForecast(cfg);

    // 10. Physically-Coupled IoT Field Sensor Simulation
    const sensors = this.buildSensors(cfg, rawIntakeMLD, wtpOutputMLD, midcBulkMLD);

    const hh = String(Math.floor(hourFloat) % 24).padStart(2, '0');
    const mm = String(Math.floor(this.simMinutes % 60)).padStart(2, '0');

    const snapshot = {
      timestamp: `${hh}:${mm}`,
      dayIndex: this.dayIndex,
      simMinutes: this.simMinutes,
      speedMultiplier: this.speedMultiplier,
      paused: this.paused,
      center: BUTIBORI_CENTER,
      scenario: this.scenario,
      scenarioLabel: cfg.label,
      optimizationMode: this.optimizationMode,
      ambientTempC: cfg.tempC,
      rawTurbidityNTU: cfg.turbidityNTU,
      midcTieInActive: midcActive,
      sources: {
        venaIntakeMLD: +rawIntakeMLD.toFixed(2),
        midcBulkMLD: +midcBulkMLD.toFixed(2),
        wtpOutputMLD: +wtpOutputMLD.toFixed(2)
      },
      pumps: [
        { ...WTP.pumps[0], active: pump1On },
        { ...WTP.pumps[1], active: pump2On }
      ],
      kpis: {
        totalDemandMLD: +totalDemandMLD.toFixed(2),
        totalSuppliedMLD: +totalSuppliedMLD.toFixed(2),
        totalLeakageMLD: +totalLeakageMLD.toFixed(2),
        nrwPct,
        avgLPCD,
        equityIndex,
        dailyEnergyKWh,
        dailyEnergyCostINR,
        tankerTripsSaved: isAI ? 14 : 3
      },
      esrs: this.esrState,
      wards: this.wardState,
      pipes: this.pipeState,
      sensors,
      alerts: this.alerts,
      forecast24h
    };

    if (deltaMinutes > 0 && !this.paused) {
      this.history.push({
        time: snapshot.timestamp,
        demandMLD: snapshot.kpis.totalDemandMLD,
        suppliedMLD: snapshot.kpis.totalSuppliedMLD,
        nrwPct: snapshot.kpis.nrwPct,
        equityIndex: snapshot.kpis.equityIndex
      });
      if (this.history.length > 48) this.history.shift();
    }
    snapshot.history = this.history;
    this.latestState = snapshot;
    return snapshot;
  }

  buildAlerts(cfg, midcActive, nrwPct, equityIndex) {
    const list = [];
    if (this.scenario === 'pipe_burst') {
      list.push({
        id: 'ALT_BURST_W8',
        severity: 'critical',
        title: 'Acoustic & Flow Anomaly: Pipe P_DIST_W8 (Choti Bori 200mm AC)',
        detail:
          this.optimizationMode === 'ai_optimized'
            ? 'AI closed W8 MCV to 35% and routed 0.65 MLD via P_TIE_W1_W8 bypass. Leak contained.'
            : 'Uncontrolled +1.95 MLD burst loss! Residual pressure dropped to <0.6 bar. Enable AI Optimizer or dispatch MJP crew.',
        ward: 'W8_CHOTI_BORI'
      });
    }
    if (this.scenario === 'turbidity_spike') {
      list.push({
        id: 'ALT_TURB_VENA',
        severity: midcActive ? 'warning' : 'critical',
        title: `Vena River Raw Turbidity ${cfg.turbidityNTU} NTU (Limit: 25 NTU)`,
        detail: midcActive
          ? 'WTP throttled to 62%; MIDC 5-Star Bulk Tie-In (4.2 MLD) automatically engaged.'
          : 'WTP throttled to 62%. Activate MIDC Bulk Tie-In immediately to prevent ESR depletion.',
        ward: 'WTP_MAIN'
      });
    }
    if (this.scenario === 'pump_outage') {
      list.push({
        id: 'ALT_PUMP2',
        severity: 'warning',
        title: 'WTP Centrifugal Pump #2 Tripped (110 kW)',
        detail: 'Operating on single-pump redundancy (7.5 MLD max). ESR gravity buffers active.',
        ward: 'WTP_MAIN'
      });
    }
    if (this.scenario === 'heatwave') {
      list.push({
        id: 'ALT_HEAT',
        severity: 'warning',
        title: `Vidarbha Heatwave Advisory (${cfg.tempC}°C)`,
        detail: 'Forecasted +28% peak domestic & floating-worker demand. Pre-fill ESRs during 01:00–05:00.',
        ward: 'ALL'
      });
    }
    this.wardState.forEach((w) => {
      if (w.status === 'deficit') {
        list.push({
          id: `ALT_DEF_${w.id}`,
          severity: 'warning',
          title: `Tail-End Pressure / Supply Deficit in ${w.name}`,
          detail: `Residual pressure ${w.pressureBar} bar (${w.lpcd} LPCD vs 135 CPHEEO norm).`,
          ward: w.id
        });
      }
    });
    if (list.length === 0) {
      list.push({
        id: 'ALT_OK',
        severity: 'info',
        title: `All 8 Wards Nominal • NRW ${nrwPct}% • Equity ${equityIndex}%`,
        detail:
          this.optimizationMode === 'ai_optimized'
            ? 'AI MCV scheduling active across 4 ESRs. Night-time PRV pressure-management armed.'
            : 'Running on fixed baseline valve schedules. Switch to AI Optimized mode to reduce NRW.',
        ward: 'ALL'
      });
    }
    return list;
  }

  buildSensors(cfg, rawIntakeMLD, wtpOutputMLD, midcBulkMLD) {
    const jitter = (val, pct = 0.006) => +(val * (1 + (Math.random() - 0.5) * 2 * pct)).toFixed(2);
    const list = [];

    // 1. Ultrasonic Flowmeters
    const fmSpecs = [
      { id: 'FM_VENA_RAW', loc: 'Vena River Intake Main (Ø450mm)', flowMLD: rawIntakeMLD, pipeId: 'P_RAW_VENA' },
      { id: 'FM_WTP_OUT', loc: 'Butibori WTP Clear Water Header', flowMLD: wtpOutputMLD, pipeId: 'P_RISE_CENTRAL' },
      { id: 'FM_MIDC_BULK', loc: 'MIDC 5-Star Tie-In Meter', flowMLD: midcBulkMLD, pipeId: 'P_BULK_MIDC' },
      ...this.esrState.map((e) => ({
        id: `FM_${e.id}`,
        loc: `${e.name} Outlet`,
        flowMLD: e.outflowMLD,
        pipeId: null
      }))
    ];
    fmSpecs.forEach((fm, idx) => {
      const pipe = fm.pipeId ? this.pipeState.find((p) => p.id === fm.pipeId) : null;
      const m3hr = jitter((fm.flowMLD * 1000) / 24);
      const snr = +(38 - (cfg.turbidityNTU > 30 ? 6.5 : 0) + (Math.random() - 0.5) * 1.4).toFixed(1);
      list.push({
        id: fm.id,
        category: 'Ultrasonic Flowmeter',
        location: fm.loc,
        primaryReading: `${m3hr} m³/hr`,
        secondaryReading: pipe ? `${pipe.velocityMS} m/s` : `${fm.flowMLD} MLD`,
        status: fm.flowMLD < 0.05 && fm.id !== 'FM_MIDC_BULK' ? 'warning' : 'nominal',
        snrDB: snr,
        rssiDBm: -74 - (idx % 4) * 5,
        batteryV: +(12.9 - idx * 0.05).toFixed(2)
      });
    });

    // 2. Piezoresistive Pressure Transmitters (1 per Ward)
    this.wardState.forEach((w, idx) => {
      const pBar = jitter(w.pressureBar, 0.012);
      const dpdt = w.status === 'critical' ? -0.42 : +(Math.random() * 0.03 - 0.015).toFixed(3);
      list.push({
        id: `PT_${w.id}`,
        category: 'Pressure Transmitter',
        location: w.name,
        primaryReading: `${pBar} bar`,
        secondaryReading: `${w.pressureM} mH₂O (dP/dt ${dpdt})`,
        status: w.status === 'critical' ? 'critical' : w.status === 'deficit' ? 'warning' : 'nominal',
        snrDB: 41.2,
        rssiDBm: -78 - (idx % 3) * 6,
        batteryV: 12.7
      });
    });

    // 3. Water Quality Analyzers (Turbidity + First-Order Chlorine Decay)
    const wtpCl2 = 1.15;
    const postWtpNTU = +(0.65 + (cfg.turbidityNTU - 8.5) * 0.025).toFixed(2);
    const w4 = this.wardState.find((x) => x.id === 'W4_PERIPH');
    const w8 = this.wardState.find((x) => x.id === 'W8_CHOTI_BORI');
    const cl2W4 = +(wtpCl2 * Math.exp(-0.18 * (3.2 / Math.max(0.4, w4 ? w4.suppliedMLD : 1)))).toFixed(2);
    const cl2W8 = +(wtpCl2 * Math.exp(-0.22 * (2.6 / Math.max(0.4, w8 ? w8.suppliedMLD : 1)))).toFixed(2);

    list.push(
      {
        id: 'WQ_VENA_RAW',
        category: 'Water Quality (Raw)',
        location: 'Vena River Intake Well',
        primaryReading: `${cfg.turbidityNTU} NTU`,
        secondaryReading: `pH 7.4 • TDS 285 mg/L`,
        status: cfg.turbidityNTU > 25 ? 'critical' : 'nominal',
        snrDB: 39.5,
        rssiDBm: -81,
        batteryV: 13.1
      },
      {
        id: 'WQ_WTP_CLEAR',
        category: 'Water Quality (Treated)',
        location: 'Butibori WTP Clear Sump',
        primaryReading: `${postWtpNTU} NTU`,
        secondaryReading: `Cl₂ ${wtpCl2} mg/L • pH 7.3`,
        status: postWtpNTU > 2.0 ? 'warning' : 'nominal',
        snrDB: 42.0,
        rssiDBm: -70,
        batteryV: 13.3
      },
      {
        id: 'WQ_W4_TAIL',
        category: 'Water Quality (Tail-End)',
        location: 'Ward 4 Peripheral End-Point',
        primaryReading: `Cl₂ ${cl2W4} mg/L`,
        secondaryReading: `TDS 242 mg/L • pH 7.2`,
        status: cl2W4 < 0.2 ? 'warning' : 'nominal',
        snrDB: 37.8,
        rssiDBm: -89,
        batteryV: 12.5
      },
      {
        id: 'WQ_W8_TAIL',
        category: 'Water Quality (Tail-End)',
        location: 'Ward 8 Choti Bori End-Point',
        primaryReading: `Cl₂ ${cl2W8} mg/L`,
        secondaryReading: `TDS 268 mg/L • ${this.scenario === 'pipe_burst' ? '2.4 NTU' : '0.8 NTU'}`,
        status: this.scenario === 'pipe_burst' || cl2W8 < 0.2 ? 'warning' : 'nominal',
        snrDB: 36.9,
        rssiDBm: -86,
        batteryV: 12.6
      }
    );

    // 4. Acoustic Leak Correlators
    const burstW8 = this.scenario === 'pipe_burst';
    list.push(
      {
        id: 'AC_W8_MAIN',
        category: 'Acoustic Leak Sensor',
        location: 'Pipe P_DIST_W8 (Choti Bori 200mm AC)',
        primaryReading: burstW8 ? `${+(86.4 + Math.random() * 4).toFixed(1)} dB` : `${+(31.2 + Math.random() * 2).toFixed(1)} dB`,
        secondaryReading: burstW8 ? 'Leak Prob: 98%' : 'Leak Prob: 6%',
        status: burstW8 ? 'critical' : 'nominal',
        snrDB: 40.1,
        rssiDBm: -84,
        batteryV: 12.8
      },
      {
        id: 'AC_W4_TAIL',
        category: 'Acoustic Leak Sensor',
        location: 'Pipe P_DIST_W4 (Ward 4 180mm AC)',
        primaryReading: `${+(34.5 + Math.random() * 2.5).toFixed(1)} dB`,
        secondaryReading: 'Leak Prob: 11%',
        status: 'nominal',
        snrDB: 38.4,
        rssiDBm: -88,
        batteryV: 12.6
      }
    );

    return list;
  }

  build24hForecast(cfg) {
    const hours = [];
    for (let h = 0; h < 24; h++) {
      let total = 0;
      for (const w of WARDS) {
        total += this.computeWardDemandMLD(w, h + 0.5, cfg.tempC, cfg.demandFactor);
      }
      const p50 = +total.toFixed(2);
      const p10 = +(total * 0.91).toFixed(2);
      const p90 = +(total * 1.09).toFixed(2);
      hours.push({
        hour: `${String(h).padStart(2, '0')}:00`,
        p50,
        p10,
        p90,
        capacityMLD: +(WTP.capacityMLD * cfg.wtpThrottle + (this.midcTieInActive ? 2.8 : 0)).toFixed(2)
      });
    }
    return hours;
  }
}

module.exports = { ButiboriSimulation };
