/**
 * Butibori Nagar Parishad (Nagpur, Maharashtra) — Real-World Hydraulic & Geospatial Network Model
 * Center: 20.927088, 79.003941 (Butibori Municipal Council, NH-44 / Vena River / MIDC Corridor)
 * Context: MJP & AMRUT 2.0 Smart Water Supply Augmentation Framework
 */

const BUTIBORI_CENTER = { lat: 20.927088, lng: 79.003941 };

const SOURCES = [
  {
    id: 'SRC_VENA',
    name: 'Vena River / Wadgaon Dam Intake',
    type: 'raw_intake',
    lat: 20.9168,
    lng: 78.9885,
    elevationM: 274,
    maxCapacityMLD: 14.0,
    baseTurbidityNTU: 8.5,
    status: 'online',
    notes: 'Primary raw water source; susceptible to monsoon/effluent turbidity spikes'
  },
  {
    id: 'SRC_MIDC',
    name: 'MIDC 5-Star Bulk Tie-In',
    type: 'bulk_tiein',
    lat: 20.9135,
    lng: 79.0188,
    elevationM: 288,
    maxCapacityMLD: 4.5,
    baseTurbidityNTU: 1.4,
    status: 'standby',
    notes: 'Treated bulk water supplement from MIDC regional grid'
  }
];

const WTP = {
  id: 'WTP_MAIN',
  name: 'Butibori WTP & Master Sump (AMRUT 2.0)',
  lat: 20.9216,
  lng: 78.9964,
  elevationM: 282,
  capacityMLD: 12.5,
  sumpCapacityKL: 1800,
  pumps: [
    { id: 'PUMP_1', name: 'Main Centrifugal Pump #1 (110 kW)', powerKW: 110, maxFlowMLD: 7.5, efficiency: 0.81, active: true },
    { id: 'PUMP_2', name: 'Main Centrifugal Pump #2 (110 kW)', powerKW: 110, maxFlowMLD: 7.5, efficiency: 0.79, active: true }
  ],
  energyTariffINRPerKWh: 8.4
};

const ESRS = [
  {
    id: 'ESR_CENTRAL',
    name: 'Bazar Chowk Central ESR',
    lat: 20.927088,
    lng: 79.003941,
    groundElevM: 289,
    stagingHeightM: 16,
    capacityKL: 1800,
    initialLevelPct: 72,
    minSafePct: 22,
    maxSafePct: 95,
    valveOpenPct: 82,
    zoneLabel: 'Central Butibori'
  },
  {
    id: 'ESR_CHOTI_BORI',
    name: 'Ward 8 (Choti Bori) ESR',
    lat: 20.9334,
    lng: 79.0092,
    groundElevM: 291,
    stagingHeightM: 15,
    capacityKL: 1200,
    initialLevelPct: 58,
    minSafePct: 20,
    maxSafePct: 95,
    valveOpenPct: 76,
    zoneLabel: 'Choti Bori'
  },
  {
    id: 'ESR_WARD7',
    name: 'Ward 7 / MIDC Edge ESR',
    lat: 20.9228,
    lng: 79.0118,
    groundElevM: 290,
    stagingHeightM: 16,
    capacityKL: 1500,
    initialLevelPct: 78,
    minSafePct: 25,
    maxSafePct: 95,
    valveOpenPct: 85,
    zoneLabel: 'MIDC Corridor'
  },
  {
    id: 'ESR_WARD4',
    name: 'Ward 4 New Colony ESR',
    lat: 20.9315,
    lng: 78.9952,
    groundElevM: 294,
    stagingHeightM: 18,
    capacityKL: 1000,
    initialLevelPct: 44,
    minSafePct: 20,
    maxSafePct: 95,
    valveOpenPct: 68,
    zoneLabel: 'Peripheral West'
  }
];

const WARDS = [
  {
    id: 'W1_BAZAR',
    name: 'Ward 1 & 2 — Bazar Chowk',
    esrId: 'ESR_CENTRAL',
    lat: 20.9282,
    lng: 79.0052,
    elevationM: 289,
    population: 8200,
    floatingPop: 1400,
    targetLPCD: 135,
    consumerMix: { domestic: 0.62, commercial: 0.28, institutional: 0.10, industrial: 0.0 },
    pipeMaterial: 'DI / CI',
    baseNRWRatio: 0.21,
    priority: 1.0,
    baselineValvePct: 85,
    polygon: [
      [20.9302, 79.0018], [20.9304, 79.0076], [20.9262, 79.0078], [20.9258, 79.0020]
    ]
  },
  {
    id: 'W3_NH44',
    name: 'Ward 3 — NH-44 & Bus Stand',
    esrId: 'ESR_CENTRAL',
    lat: 20.9248,
    lng: 79.0026,
    elevationM: 288,
    population: 6800,
    floatingPop: 2200,
    targetLPCD: 135,
    consumerMix: { domestic: 0.55, commercial: 0.35, institutional: 0.10, industrial: 0.0 },
    pipeMaterial: 'DI / HDPE',
    baseNRWRatio: 0.18,
    priority: 1.0,
    baselineValvePct: 82,
    polygon: [
      [20.9258, 79.0005], [20.9259, 79.0055], [20.9228, 79.0052], [20.9230, 79.0002]
    ]
  },
  {
    id: 'W4_PERIPH',
    name: 'Ward 4 — Peripheral Pocket',
    esrId: 'ESR_WARD4',
    lat: 20.9338,
    lng: 78.9922,
    elevationM: 295,
    population: 7400,
    floatingPop: 600,
    targetLPCD: 135,
    consumerMix: { domestic: 0.86, commercial: 0.08, institutional: 0.06, industrial: 0.0 },
    pipeMaterial: 'Aging AC / Tail-End',
    baseNRWRatio: 0.29,
    priority: 1.25,
    baselineValvePct: 58,
    polygon: [
      [20.9362, 78.9892], [20.9360, 78.9958], [20.9316, 78.9956], [20.9318, 78.9890]
    ]
  },
  {
    id: 'W5_STATION',
    name: 'Ward 5 — Station & Schools',
    esrId: 'ESR_WARD4',
    lat: 20.9286,
    lng: 78.9946,
    elevationM: 292,
    population: 6100,
    floatingPop: 1100,
    targetLPCD: 135,
    consumerMix: { domestic: 0.65, commercial: 0.13, institutional: 0.22, industrial: 0.0 },
    pipeMaterial: 'HDPE (AMRUT)',
    baseNRWRatio: 0.16,
    priority: 1.1,
    baselineValvePct: 74,
    polygon: [
      [20.9312, 78.9918], [20.9310, 78.9985], [20.9265, 78.9982], [20.9268, 78.9915]
    ]
  },
  {
    id: 'W6_VENA',
    name: 'Ward 6 — Vena Riverfront',
    esrId: 'ESR_CENTRAL',
    lat: 20.9228,
    lng: 78.9950,
    elevationM: 284,
    population: 5900,
    floatingPop: 400,
    targetLPCD: 135,
    consumerMix: { domestic: 0.84, commercial: 0.10, institutional: 0.06, industrial: 0.0 },
    pipeMaterial: 'Aging AC',
    baseNRWRatio: 0.27,
    priority: 1.05,
    baselineValvePct: 78,
    polygon: [
      [20.9254, 78.9915], [20.9254, 78.9986], [20.9204, 78.9984], [20.9206, 78.9914]
    ]
  },
  {
    id: 'W7_MIDC_EDGE',
    name: 'Ward 7 — MIDC Worker Colony',
    esrId: 'ESR_WARD7',
    lat: 20.9242,
    lng: 79.0138,
    elevationM: 290,
    population: 9400,
    floatingPop: 6200,
    targetLPCD: 135,
    consumerMix: { domestic: 0.68, commercial: 0.18, institutional: 0.04, industrial: 0.10 },
    pipeMaterial: 'DI Metered (MIDC)',
    baseNRWRatio: 0.15,
    priority: 1.0,
    baselineValvePct: 92,
    polygon: [
      [20.9272, 79.0102], [20.9270, 79.0176], [20.9212, 79.0174], [20.9214, 79.0100]
    ]
  },
  {
    id: 'W8_CHOTI_BORI',
    name: 'Ward 8 — Choti Bori (1990s)',
    esrId: 'ESR_CHOTI_BORI',
    lat: 20.9355,
    lng: 79.0116,
    elevationM: 292,
    population: 8600,
    floatingPop: 900,
    targetLPCD: 135,
    consumerMix: { domestic: 0.85, commercial: 0.09, institutional: 0.06, industrial: 0.0 },
    pipeMaterial: 'Old AC / GI (1994)',
    baseNRWRatio: 0.32,
    priority: 1.2,
    baselineValvePct: 68,
    polygon: [
      [20.9382, 79.0074], [20.9380, 79.0154], [20.9324, 79.0152], [20.9326, 79.0072]
    ]
  },
  {
    id: 'Z_MIDC_ALLIED',
    name: 'MIDC Allied Commercial Belt',
    esrId: 'ESR_WARD7',
    lat: 20.9188,
    lng: 79.0145,
    elevationM: 289,
    population: 3200,
    floatingPop: 4800,
    targetLPCD: 135,
    consumerMix: { domestic: 0.25, commercial: 0.35, institutional: 0.05, industrial: 0.35 },
    pipeMaterial: 'DI / Steel',
    baseNRWRatio: 0.14,
    priority: 0.9,
    baselineValvePct: 90,
    polygon: [
      [20.9210, 79.0098], [20.9208, 79.0185], [20.9158, 79.0182], [20.9160, 79.0096]
    ]
  }
];

const PIPES = [
  // Raw & Bulk Transmission Mains
  { id: 'P_RAW_VENA', from: 'SRC_VENA', to: 'WTP_MAIN', lengthM: 1050, diameterMM: 450, cFactor: 130, material: 'DI K9', kind: 'transmission' },
  { id: 'P_BULK_MIDC', from: 'SRC_MIDC', to: 'ESR_WARD7', lengthM: 1280, diameterMM: 300, cFactor: 135, material: 'DI K9', kind: 'transmission' },

  // Rising Mains: WTP -> 4 ESRs
  { id: 'P_RISE_CENTRAL', from: 'WTP_MAIN', to: 'ESR_CENTRAL', lengthM: 1020, diameterMM: 350, cFactor: 135, material: 'DI K9', kind: 'rising_main' },
  { id: 'P_RISE_WARD4', from: 'WTP_MAIN', to: 'ESR_WARD4', lengthM: 1180, diameterMM: 250, cFactor: 130, material: 'DI K7', kind: 'rising_main' },
  { id: 'P_RISE_WARD7', from: 'WTP_MAIN', to: 'ESR_WARD7', lengthM: 1640, diameterMM: 300, cFactor: 135, material: 'DI K9', kind: 'rising_main' },
  { id: 'P_RISE_CHOTI', from: 'ESR_CENTRAL', to: 'ESR_CHOTI_BORI', lengthM: 940, diameterMM: 250, cFactor: 105, material: 'CI / AC', kind: 'rising_main' },

  // Distribution Mains: ESRs -> Wards
  { id: 'P_DIST_W1', from: 'ESR_CENTRAL', to: 'W1_BAZAR', lengthM: 420, diameterMM: 250, cFactor: 125, material: 'DI / CI', kind: 'distribution' },
  { id: 'P_DIST_W3', from: 'ESR_CENTRAL', to: 'W3_NH44', lengthM: 580, diameterMM: 225, cFactor: 130, material: 'DI / HDPE', kind: 'distribution' },
  { id: 'P_DIST_W6', from: 'ESR_CENTRAL', to: 'W6_VENA', lengthM: 1120, diameterMM: 200, cFactor: 100, material: 'Aging AC', kind: 'distribution' },
  { id: 'P_DIST_W4', from: 'ESR_WARD4', to: 'W4_PERIPH', lengthM: 880, diameterMM: 180, cFactor: 95, material: 'Aging AC', kind: 'distribution' },
  { id: 'P_DIST_W5', from: 'ESR_WARD4', to: 'W5_STATION', lengthM: 640, diameterMM: 200, cFactor: 140, material: 'HDPE (AMRUT)', kind: 'distribution' },
  { id: 'P_DIST_W7', from: 'ESR_WARD7', to: 'W7_MIDC_EDGE', lengthM: 520, diameterMM: 250, cFactor: 135, material: 'DI', kind: 'distribution' },
  { id: 'P_DIST_MIDC_Z', from: 'ESR_WARD7', to: 'Z_MIDC_ALLIED', lengthM: 760, diameterMM: 225, cFactor: 135, material: 'DI / Steel', kind: 'distribution' },
  { id: 'P_DIST_W8', from: 'ESR_CHOTI_BORI', to: 'W8_CHOTI_BORI', lengthM: 690, diameterMM: 200, cFactor: 92, material: 'Old AC (1994)', kind: 'distribution' },

  // Inter-zone Loop Ties (for resilience & pressure balancing)
  { id: 'P_TIE_W1_W8', from: 'W1_BAZAR', to: 'W8_CHOTI_BORI', lengthM: 960, diameterMM: 150, cFactor: 110, material: 'DI Tie', kind: 'tie_line' },
  { id: 'P_TIE_W5_W6', from: 'W5_STATION', to: 'W6_VENA', lengthM: 710, diameterMM: 150, cFactor: 120, material: 'HDPE Tie', kind: 'tie_line' }
];

module.exports = {
  BUTIBORI_CENTER,
  SOURCES,
  WTP,
  ESRS,
  WARDS,
  PIPES
};
