export type FireClass =
  | "Industrial Fire/Flare"
  | "Mining Thermal Source"
  | "Agricultural Burn"
  | "Wildfire"
  | "Unknown Anomaly";

export type ZoneType = "industrial" | "mining" | "refinery" | "power";

export interface IndustrialZone {
  osmId: number;
  name: string;
  type: ZoneType;
  lat: number;
  lng: number;
  radiusKm: number;
}

export interface ShapFactor {
  feature: string;
  label: string;
  contribution: number;
  direction: "positive" | "negative";
}

export interface Classification {
  predictedClass: FireClass;
  confidence: number; // 0..1
  probByClass: Record<FireClass, number>;
  shap: ShapFactor[];
  summaryEn: string;
  summaryHi: string;
  alertEligible: boolean; // industrial && confidence >= 0.85
}

export interface Hotspot {
  id: string;
  lat: number;
  lng: number;
  acqTs: number; // epoch ms
  acqDate: string; // YYYY-MM-DD
  acqTime: string; // HHMM
  instrument: "VIIRS (SNPP)" | "VIIRS (NOAA-20)" | "MODIS (Terra)" | "MODIS (Aqua)";
  brightnessK: number;
  frpMw: number;
  scan: number;
  dayNight: "D" | "N";
  month: number;
  distIndustrialM: number;
  nearestZone: string;
  nearestZoneType: ZoneType | "none";
  persistenceDays: number;
  history30d: number[];
  cls: Classification;
}

export interface PersistentSource {
  clusterId: string;
  name: string;
  zoneType: ZoneType;
  lat: number;
  lng: number;
  occurrenceCount: number;
  daysPersisting: number;
  firstSeen: string;
  lastSeen: string;
  trend: number[];
}

export interface AlertMsg {
  id: string;
  ts: number;
  severity: "critical" | "warning";
  title: string;
  detail: string;
  lat: number;
  lng: number;
  hotspotId: string;
  confidence: number;
}

export interface LogLine {
  id: number;
  ts: number;
  tag: "SYS" | "FIRMS" | "OSM" | "ML" | "DBSCAN" | "WS" | "ERR";
  msg: string;
}
