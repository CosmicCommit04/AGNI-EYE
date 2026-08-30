import type { Hotspot } from "./types";
import { buildLiveHotspot, type RawFirmsRow } from "./data";

/* ─────────────────────────────────────────────────────────────────────────
   NASA FIRMS live feed client (no backend required).

   Strategy (tried in order, first usable CSV wins):
     1. Area API  — only when VITE_FIRMS_KEY is set (free key from
        https://firms.modaps.eosdis.nasa.gov/api/area/)
     2. Keyless country download — /data/country/{source}/{range}/…_India.csv

   If every candidate fails (CORS / offline / timeout / empty payload) the
   app falls back to its cached synthetic feed — see App.tsx boot sequence.
   ───────────────────────────────────────────────────────────────────────── */

const ENV = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
const FIRMS_KEY = ENV.VITE_FIRMS_KEY;

const INDIA_BBOX = "66.0,6.0,99.0,36.5";

const CANDIDATES: { label: string; url: string }[] = [
  ...(FIRMS_KEY
    ? [
        {
          label: "FIRMS Area API (VIIRS SNPP NRT · 48 h)",
          url: `https://firms.modaps.eosdis.nasa.gov/api/area/csv/${FIRMS_KEY}/VIIRS_SNPP_NRT/${INDIA_BBOX}/2`,
        },
      ]
    : []),
  {
    label: "FIRMS country archive (VIIRS SNPP · 48 h)",
    url: "https://firms.modaps.eosdis.nasa.gov/data/country/viirs-snpp/48h/viirs-snpp_48h_India.csv",
  },
  {
    label: "FIRMS country archive (VIIRS SNPP · 24 h)",
    url: "https://firms.modaps.eosdis.nasa.gov/data/country/viirs-snpp/24h/viirs-snpp_24h_India.csv",
  },
  {
    label: "FIRMS country archive (MODIS · 48 h)",
    url: "https://firms.modaps.eosdis.nasa.gov/data/country/modis/48h/modis_48h_India.csv",
  },
];

const MAX_ROWS = 700;
const PER_REQUEST_TIMEOUT_MS = 5200;

export interface LiveResult {
  hotspots: Hotspot[];
  sourceLabel: string;
  sourceUrl: string;
}

export const HAS_FIRMS_KEY = Boolean(FIRMS_KEY);

function mapInstrument(instrument: string, satellite: string): Hotspot["instrument"] {
  if (/viirs/i.test(instrument)) {
    return /^n/i.test(satellite) ? "VIIRS (SNPP)" : "VIIRS (NOAA-20)";
  }
  if (/modis/i.test(instrument)) {
    return /^a/i.test(satellite) ? "MODIS (Aqua)" : "MODIS (Terra)";
  }
  return "VIIRS (SNPP)";
}

/** Minimal CSV parser for the flat FIRMS schema. */
export function parseFirmsCsv(text: string): RawFirmsRow[] {
  const lines = text.trim().split(/\r?\n/);
  if (lines.length < 2 || !/^latitude/i.test(lines[0])) return [];

  const head = lines[0].split(",").map((h) => h.trim().toLowerCase());
  const col = (name: string) => head.indexOf(name);
  const cLat = col("latitude"),
    cLng = col("longitude"),
    cBr = col("brightness"),
    cScan = col("scan"),
    cDate = col("acq_date"),
    cTime = col("acq_time"),
    cSat = col("satellite"),
    cIns = col("instrument"),
    cConf = col("confidence"),
    cFrp = col("frp"),
    cDn = col("daynight");

  if (cLat < 0 || cLng < 0 || cDate < 0) return [];

  const rows: RawFirmsRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const p = lines[i].split(",");
    const lat = parseFloat(p[cLat]);
    const lng = parseFloat(p[cLng]);
    const brightnessK = parseFloat(p[cBr]);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || !Number.isFinite(brightnessK)) continue;
    if (lat < 5.9 || lat > 37.2 || lng < 65.9 || lng > 98.5) continue; // India sector guard
    if (cConf >= 0 && /low/i.test(p[cConf] ?? "")) continue; // skip low-quality

    const frpRaw = cFrp >= 0 ? parseFloat(p[cFrp]) : NaN;
    const [y, m, dd] = (p[cDate] ?? "").split("-").map(Number);
    const t = p[cTime] ?? "0000";
    const hh = parseInt(t.slice(0, 2), 10) || 0;
    const mm = parseInt(t.slice(2, 4), 10) || 0;
    const acqTs = Date.UTC(y, (m || 1) - 1, dd || 1, hh, mm);
    if (!Number.isFinite(acqTs)) continue;

    rows.push({
      lat,
      lng,
      brightnessK,
      frpMw: Number.isFinite(frpRaw) ? Math.max(1, frpRaw) : 4,
      scan: cScan >= 0 && Number.isFinite(parseFloat(p[cScan])) ? parseFloat(p[cScan]) : 1,
      dayNight: cDn >= 0 && /^n/i.test(p[cDn] ?? "") ? "N" : "D",
      acqTs,
      instrument: mapInstrument(p[cIns] ?? "", p[cSat] ?? ""),
    });
  }
  return rows;
}

/** Parse → clean → dedupe (lat/lon/time) → classify → cap. */
export function rowsToHotspots(rows: RawFirmsRow[]): Hotspot[] {
  const seen = new Set<string>();
  const out: Hotspot[] = [];
  const sorted = [...rows].sort((a, b) => b.acqTs - a.acqTs);
  for (const r of sorted) {
    if (out.length >= MAX_ROWS) break;
    const key = `${r.lat.toFixed(3)}|${r.lng.toFixed(3)}|${r.acqTs}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(buildLiveHotspot(r));
  }
  return out;
}

async function fetchWithTimeout(url: string, ms: number): Promise<string> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { Accept: "text/csv,*/*" } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Pull live FIRMS hotspots for India. Resolves with classified hotspots or
 * rejects with the last error (caller falls back to the cached feed).
 */
export async function fetchLiveHotspots(onAttempt?: (label: string) => void): Promise<LiveResult> {
  const errors: string[] = [];
  for (const c of CANDIDATES) {
    onAttempt?.(c.label);
    try {
      const text = await fetchWithTimeout(c.url, PER_REQUEST_TIMEOUT_MS);
      const rows = parseFirmsCsv(text);
      if (rows.length === 0) throw new Error("empty payload");
      return { hotspots: rowsToHotspots(rows), sourceLabel: c.label, sourceUrl: c.url };
    } catch (e) {
      const msg = e instanceof Error ? (e.name === "AbortError" ? "timeout" : e.message) : "network error";
      errors.push(`${c.label}: ${msg}`);
    }
  }
  throw new Error(errors.join(" · ") || "all FIRMS endpoints failed");
}
