import type { FireClass, Hotspot, IndustrialZone, PersistentSource, ZoneType } from "./types";
import { classify, nearestZoneOf } from "./classifier";
import { haversineM, mulberry32 } from "./geo";

/* ── OSM Overpass industrial / mining / refinery zones (cached polygons → centroids) ── */
export const ZONES: IndustrialZone[] = [
  { osmId: 4172001, name: "Jamnagar Refinery Complex", type: "refinery", lat: 22.47, lng: 70.05, radiusKm: 8 },
  { osmId: 4172099, name: "Deendayal Port (Kandla) Industry", type: "industrial", lat: 23.02, lng: 70.22, radiusKm: 6 },
  { osmId: 4211340, name: "Jharia Coalfield", type: "mining", lat: 23.73, lng: 86.42, radiusKm: 10 },
  { osmId: 4211412, name: "Bokaro Steel Plant", type: "industrial", lat: 23.67, lng: 86.13, radiusKm: 5 },
  { osmId: 4288031, name: "Korba Power Belt", type: "power", lat: 22.36, lng: 82.7, radiusKm: 7 },
  { osmId: 4288177, name: "Angul–Talcher Coalfield", type: "mining", lat: 20.95, lng: 85.22, radiusKm: 9 },
  { osmId: 4310250, name: "Singrauli Coalfield", type: "mining", lat: 24.2, lng: 82.66, radiusKm: 8 },
  { osmId: 4355012, name: "Neyveli Lignite Mines", type: "mining", lat: 11.54, lng: 79.46, radiusKm: 6 },
  { osmId: 4355781, name: "Chandrapur Coal (WCL)", type: "mining", lat: 19.95, lng: 79.3, radiusKm: 6 },
  { osmId: 4402618, name: "Ludhiana Industrial Estate", type: "industrial", lat: 30.91, lng: 75.85, radiusKm: 6 },
  { osmId: 4402904, name: "Panipat Refinery", type: "refinery", lat: 29.98, lng: 76.93, radiusKm: 5 },
  { osmId: 4471320, name: "Digboi Oil Field", type: "industrial", lat: 27.38, lng: 95.62, radiusKm: 4 },
  { osmId: 4501211, name: "Visakhapatnam Steel Plant", type: "industrial", lat: 17.68, lng: 83.22, radiusKm: 5 },
  { osmId: 4501530, name: "Rourkela Steel Plant", type: "industrial", lat: 22.25, lng: 84.85, radiusKm: 5 },
  { osmId: 4533410, name: "Ankleshwar GIDC", type: "industrial", lat: 21.62, lng: 73.0, radiusKm: 7 },
  { osmId: 4533671, name: "Bhilai Steel Plant", type: "industrial", lat: 21.21, lng: 81.37, radiusKm: 5 },
];

type Archetype = "industrial" | "mining" | "agri" | "wild" | "unknown";

const INSTRUMENTS: Hotspot["instrument"][] = [
  "VIIRS (SNPP)",
  "VIIRS (NOAA-20)",
  "VIIRS (SNPP)",
  "MODIS (Terra)",
  "VIIRS (NOAA-20)",
  "MODIS (Aqua)",
];

const rnd = mulberry32(20260214);
const rand = (a: number, b: number) => a + rnd() * (b - a);
const pick = <T,>(arr: T[]): T => arr[Math.floor(rnd() * arr.length)];

let seq = 4100;

function jitterAround(lat: number, lng: number, km: number): [number, number] {
  const dLat = rand(-km, km) / 111.32;
  const dLng = rand(-km, km) / (111.32 * Math.cos((lat * Math.PI) / 180));
  return [lat + dLat, lng + dLng];
}

function makeHotspot(arch: Archetype, lat: number, lng: number, forceAgeH?: number): Hotspot {
  const { zone, distM } = nearestZoneOf(lat, lng, ZONES);
  const ageH = forceAgeH ?? Math.pow(rnd(), 1.6) * 72;
  const acqTs = Date.now() - ageH * 3600_000;
  const d = new Date(acqTs);
  const month = d.getMonth() + 1;

  let brightnessK: number, frpMw: number, persistenceDays: number, dayNight: "D" | "N";
  switch (arch) {
    case "industrial":
      brightnessK = rand(312, 334);
      frpMw = rand(18, 150);
      persistenceDays = rnd() < 0.62 ? Math.round(rand(4, 22)) : Math.round(rand(0, 2));
      dayNight = rnd() < 0.46 ? "N" : "D";
      break;
    case "mining":
      brightnessK = rand(302, 324);
      frpMw = rand(6, 40);
      persistenceDays = Math.round(rand(8, 28));
      dayNight = rnd() < 0.5 ? "N" : "D";
      break;
    case "agri":
      brightnessK = rand(310, 340);
      frpMw = rand(12, 88);
      persistenceDays = rnd() < 0.85 ? 0 : 1;
      dayNight = rnd() < 0.22 ? "N" : "D";
      break;
    case "wild":
      brightnessK = rand(328, 396);
      frpMw = rand(48, 860);
      persistenceDays = rnd() < 0.8 ? 0 : Math.round(rand(1, 3));
      dayNight = rnd() < 0.3 ? "N" : "D";
      break;
    default:
      brightnessK = rand(305, 322);
      frpMw = rand(8, 60);
      persistenceDays = rnd() < 0.8 ? 0 : Math.round(rand(1, 2));
      dayNight = rnd() < 0.5 ? "N" : "D";
  }

  const history30d = Array.from({ length: 30 }, () => 0);
  for (let i = 0; i < persistenceDays; i++) {
    history30d[Math.floor(rnd() * 30)] += 1 + Math.floor(rnd() * 3);
  }

  const hhmm = `${String(d.getHours()).padStart(2, "0")}${String(d.getMinutes()).padStart(2, "0")}`;

  return {
    id: `HS-${(seq++).toString(36).toUpperCase()}`,
    lat,
    lng,
    acqTs,
    acqDate: d.toISOString().slice(0, 10),
    acqTime: hhmm,
    instrument: pick(INSTRUMENTS),
    brightnessK,
    frpMw,
    scan: Math.round(rand(10, 20)) / 10,
    dayNight,
    month,
    distIndustrialM: distM,
    nearestZone: zone ? zone.name : "—",
    nearestZoneType: zone ? zone.type : "none",
    persistenceDays,
    history30d,
    cls: classify({
      brightnessK,
      frpMw,
      distIndustrialM: distM,
      nearestZoneType: zone ? zone.type : "none",
      persistenceDays,
      dayNight,
      month,
      nearestZone: zone ? zone.name : "—",
    }),
  };
}

function clusterAround(zone: IndustrialZone, n: number, arch: Archetype): Hotspot[] {
  return Array.from({ length: n }, () => {
    const [la, ln] = jitterAround(zone.lat, zone.lng, zone.radiusKm * 0.8);
    return makeHotspot(arch, la, ln);
  });
}

/** Build the full 72-hour offline FIRMS pull (cached-feed fallback). */
export function generateHotspots(): Hotspot[] {
  const out: Hotspot[] = [];
  for (const z of ZONES.filter((z) => z.type !== "mining")) {
    out.push(...clusterAround(z, 3 + Math.floor(rnd() * 4), "industrial"));
  }
  for (const z of ZONES.filter((z) => z.type === "mining")) {
    out.push(...clusterAround(z, 2 + Math.floor(rnd() * 3), "mining"));
  }
  for (let i = 0; i < 16; i++) {
    out.push(makeHotspot("agri", rand(29.6, 31.3), rand(74.7, 77.1)));
  }
  const wildSpots: [number, number, number][] = [
    [21.9, 78.2, 4],
    [20.18, 80.0, 3],
    [19.2, 81.2, 4],
    [22.1, 84.0, 2],
    [11.6, 76.1, 3],
    [13.9, 75.3, 2],
    [23.4, 85.0, 2],
    [26.9, 94.6, 2],
  ];
  for (const [la, ln, n] of wildSpots) {
    for (let i = 0; i < n; i++) {
      const [a, b] = jitterAround(la, ln, 22);
      out.push(makeHotspot("wild", a, b));
    }
  }
  for (let i = 0; i < 8; i++) {
    out.push(makeHotspot("unknown", rand(12, 30), rand(71, 90)));
  }
  return out.sort((a, b) => b.acqTs - a.acqTs);
}

/** One fresh detection for the live polling tick (offline mode). */
export function generateTickHotspot(): Hotspot {
  const roll = rnd();
  if (roll < 0.42) {
    const z = pick(ZONES.filter((z) => z.type !== "mining"));
    const [la, ln] = jitterAround(z.lat, z.lng, z.radiusKm * 0.8);
    return makeHotspot("industrial", la, ln, rand(0.05, 0.9));
  }
  if (roll < 0.62) {
    const z = pick(ZONES.filter((z) => z.type === "mining"));
    const [la, ln] = jitterAround(z.lat, z.lng, z.radiusKm * 0.7);
    return makeHotspot("mining", la, ln, rand(0.05, 0.9));
  }
  if (roll < 0.8) return makeHotspot("agri", rand(29.6, 31.3), rand(74.7, 77.1), rand(0.05, 0.9));
  if (roll < 0.93) {
    const spots: [number, number][] = [
      [21.9, 78.2],
      [20.18, 80.0],
      [19.2, 81.2],
      [11.6, 76.1],
    ];
    const spot = pick(spots);
    const [la, ln] = jitterAround(spot[0], spot[1], 20);
    return makeHotspot("wild", la, ln, rand(0.05, 0.9));
  }
  return makeHotspot("unknown", rand(12, 30), rand(71, 90), rand(0.05, 0.9));
}

/* ── Persistent sources (DBSCAN clusters, refreshed periodically) ── */
function daysAgo(n: number): string {
  return new Date(Date.now() - n * 86400_000).toISOString().slice(0, 10);
}

export const PERSISTENT_SEED: PersistentSource[] = [
  { clusterId: "PS-01", name: "Jharia Coalfield seam-fire complex", zoneType: "mining", lat: 23.73, lng: 86.42, occurrenceCount: 212, daysPersisting: 31, firstSeen: daysAgo(47), lastSeen: daysAgo(0), trend: [8, 9, 11, 10, 13, 12, 14, 15, 13, 16, 17, 18] },
  { clusterId: "PS-02", name: "Jamnagar Refinery flare stack A", zoneType: "refinery", lat: 22.465, lng: 70.041, occurrenceCount: 158, daysPersisting: 28, firstSeen: daysAgo(34), lastSeen: daysAgo(0), trend: [10, 11, 9, 12, 12, 10, 13, 12, 14, 13, 12, 13] },
  { clusterId: "PS-03", name: "Korba NTPC stack cluster", zoneType: "power", lat: 22.362, lng: 82.702, occurrenceCount: 121, daysPersisting: 24, firstSeen: daysAgo(29), lastSeen: daysAgo(0), trend: [7, 8, 8, 9, 10, 9, 11, 10, 12, 11, 12, 13] },
  { clusterId: "PS-04", name: "Talcher opencast pit fires", zoneType: "mining", lat: 20.948, lng: 85.231, occurrenceCount: 96, daysPersisting: 22, firstSeen: daysAgo(26), lastSeen: daysAgo(0), trend: [5, 6, 7, 6, 8, 7, 9, 8, 9, 10, 9, 11] },
  { clusterId: "PS-05", name: "Singrauli overburden dump smoulder", zoneType: "mining", lat: 24.194, lng: 82.655, occurrenceCount: 84, daysPersisting: 19, firstSeen: daysAgo(23), lastSeen: daysAgo(1), trend: [6, 5, 7, 6, 7, 8, 7, 9, 8, 9, 10, 9] },
  { clusterId: "PS-06", name: "Bokaro coke-oven battery", zoneType: "industrial", lat: 23.667, lng: 86.128, occurrenceCount: 77, daysPersisting: 17, firstSeen: daysAgo(21), lastSeen: daysAgo(0), trend: [5, 6, 6, 7, 6, 8, 7, 7, 8, 8, 9, 9] },
  { clusterId: "PS-07", name: "Neyveli lignite face smoulder", zoneType: "mining", lat: 11.543, lng: 79.462, occurrenceCount: 63, daysPersisting: 14, firstSeen: daysAgo(17), lastSeen: daysAgo(0), trend: [4, 4, 5, 5, 6, 5, 6, 7, 6, 7, 7, 8] },
  { clusterId: "PS-08", name: "Chandrapur WCL coal tip", zoneType: "mining", lat: 19.946, lng: 79.303, occurrenceCount: 51, daysPersisting: 12, firstSeen: daysAgo(15), lastSeen: daysAgo(1), trend: [3, 4, 4, 5, 4, 5, 5, 6, 5, 6, 6, 7] },
  { clusterId: "PS-09", name: "Kandla tank-farm vent flare", zoneType: "industrial", lat: 23.024, lng: 70.214, occurrenceCount: 44, daysPersisting: 10, firstSeen: daysAgo(12), lastSeen: daysAgo(0), trend: [3, 3, 4, 4, 4, 5, 4, 5, 5, 5, 6, 6] },
  { clusterId: "PS-10", name: "Panipat refinery flare", zoneType: "refinery", lat: 29.981, lng: 76.926, occurrenceCount: 39, daysPersisting: 9, firstSeen: daysAgo(11), lastSeen: daysAgo(0), trend: [2, 3, 3, 4, 3, 4, 4, 5, 4, 5, 5, 6] },
];

export const ZONE_TYPE_LABEL: Record<ZoneType, string> = {
  industrial: "Industrial",
  mining: "Mining",
  refinery: "Refinery",
  power: "Power",
};

export const CLASS_FILTER_LABEL: Record<FireClass, string> = {
  "Industrial Fire/Flare": "Industrial",
  "Mining Thermal Source": "Mining",
  "Agricultural Burn": "Agri burn",
  Wildfire: "Wildfire",
  "Unknown Anomaly": "Unknown",
};

/* ── Watch sectors for the risk board ── */
export interface Sector {
  id: string;
  name: string;
  short: string;
  lat: number;
  lng: number;
  radiusKm: number;
}

export const SECTORS: Sector[] = [
  { id: "SEC-A", name: "Punjab–Haryana Agro Belt", short: "Agro NW", lat: 30.1, lng: 75.6, radiusKm: 320 },
  { id: "SEC-B", name: "Central Mining Belt · JHK–OD–MP", short: "Mining CTR", lat: 22.4, lng: 84.2, radiusKm: 380 },
  { id: "SEC-C", name: "West Coast Industrial Corridor", short: "Industry W", lat: 21.4, lng: 71.6, radiusKm: 330 },
  { id: "SEC-D", name: "NE Forest Belt", short: "Forest NE", lat: 26.2, lng: 93.6, radiusKm: 340 },
  { id: "SEC-E", name: "Deccan Dry Forests", short: "Deccan S", lat: 13.4, lng: 76.4, radiusKm: 320 },
];

/* ── Live NASA FIRMS CSV row → Hotspot ────────────────────────────────────
   Same feature-engineering + classifier path as the synthetic feed, so
   live and fallback data are classified identically. */
export interface RawFirmsRow {
  lat: number;
  lng: number;
  brightnessK: number;
  frpMw: number;
  scan: number;
  dayNight: "D" | "N";
  acqTs: number;
  instrument: Hotspot["instrument"];
}

let liveSeq = 90_000;

export function buildLiveHotspot(r: RawFirmsRow): Hotspot {
  const { zone, distM } = nearestZoneOf(r.lat, r.lng, ZONES);

  // Persistence: inherit the recurrence record of a known DBSCAN cluster
  // within ~3 km; otherwise treat as a fresh detection.
  let persistenceDays = 0;
  let bestD = Infinity;
  for (const p of PERSISTENT_SEED) {
    const d = haversineM(r.lat, r.lng, p.lat, p.lng);
    if (d < 3000 && d < bestD) {
      bestD = d;
      persistenceDays = p.daysPersisting;
    }
  }

  const d = new Date(r.acqTs);
  const month = d.getUTCMonth() + 1;
  const history30d = Array.from({ length: 30 }, () => 0);
  if (persistenceDays > 0) {
    const h = mulberry32((Math.floor(r.lat * 1000) ^ Math.floor(r.lng * 1000)) >>> 0);
    for (let i = 0; i < Math.min(persistenceDays, 30); i++) {
      history30d[Math.floor(h() * 30)] += 1 + Math.floor(h() * 3);
    }
  }

  const cls = classify({
    brightnessK: r.brightnessK,
    frpMw: r.frpMw,
    distIndustrialM: distM,
    nearestZoneType: zone ? zone.type : "none",
    persistenceDays,
    dayNight: r.dayNight,
    month,
    nearestZone: zone ? zone.name : "—",
  });

  return {
    id: `L${(liveSeq++).toString(36).toUpperCase()}`,
    lat: r.lat,
    lng: r.lng,
    acqTs: r.acqTs,
    acqDate: d.toISOString().slice(0, 10),
    acqTime: `${String(d.getUTCHours()).padStart(2, "0")}${String(d.getUTCMinutes()).padStart(2, "0")}`,
    instrument: r.instrument,
    brightnessK: r.brightnessK,
    frpMw: r.frpMw,
    scan: r.scan,
    dayNight: r.dayNight,
    month,
    distIndustrialM: distM,
    nearestZone: zone ? zone.name : "—",
    nearestZoneType: zone ? zone.type : "none",
    persistenceDays,
    history30d,
    cls,
  };
}
