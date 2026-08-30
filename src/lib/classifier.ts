import type { Classification, FireClass, IndustrialZone, ShapFactor, ZoneType } from "./types";
import { haversineM, fmtM } from "./geo";

/* ─────────────────────────────────────────────────────────────────────────
   Weak-supervision classifier.
   Mirrors the RandomForest + heuristic labelling rules from the AGNI-EYE
   design doc: proximity to OSM industrial/mining zones, 30-day persistence,
   FRP/brightness magnitude, day-night flag and seasonal windows. The score
   terms double as the SHAP decomposition source.
   ───────────────────────────────────────────────────────────────────────── */

export interface FeatureRow {
  brightnessK: number;
  frpMw: number;
  distIndustrialM: number;
  nearestZoneType: ZoneType | "none";
  persistenceDays: number;
  dayNight: "D" | "N";
  month: number;
  nearestZone: string;
}

export const ALL_CLASSES: FireClass[] = [
  "Industrial Fire/Flare",
  "Mining Thermal Source",
  "Agricultural Burn",
  "Wildfire",
  "Unknown Anomaly",
];

export const CLASS_COLOR: Record<FireClass, string> = {
  "Industrial Fire/Flare": "#ff6b35",
  "Mining Thermal Source": "#9f8cff",
  "Agricultural Burn": "#ffe066",
  Wildfire: "#f04e45",
  "Unknown Anomaly": "#7d8fa6",
};

export const CLASS_KEY: Record<FireClass, string> = {
  "Industrial Fire/Flare": "IND",
  "Mining Thermal Source": "MNG",
  "Agricultural Burn": "AGR",
  Wildfire: "WLD",
  "Unknown Anomaly": "UNK",
};

const FEATURE_LABEL: Record<string, string> = {
  distance_to_industrial_m: "Distance to nearest industrial site",
  persistence_days: "Repeat activity (30-day persistence)",
  frp: "Fire Radiative Power",
  brightness: "Brightness temperature",
  daynight_flag: "Night-time detection",
  season_agri: "Stubble-burning season (Oct–Nov)",
  season_dry: "Dry-season forest stress (Mar–Jun)",
};

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

function seasonal(month: number) {
  // Oct–Nov = parali (stubble) burning peak; Sep & Dec are shoulders
  const agri =
    month === 10 || month === 11 ? 1 : month === 9 || month === 12 ? 0.45 : 0.12;
  // Mar–Jun = pre-monsoon dry heat (forest-fire window)
  const dry = month >= 3 && month <= 6 ? 1 : month === 2 || month === 7 ? 0.4 : 0.15;
  return { agriSeason: agri, drySeason: dry };
}

type Terms = { feature: string; value: number }[];

export function classify(f: FeatureRow): Classification {
  const prox = clamp01(1 - f.distIndustrialM / 3000);
  const proxM = f.nearestZoneType === "mining" ? prox : prox * 0.25;
  const persN = clamp01(f.persistenceDays / 12);
  const frpN = clamp01(f.frpMw / 300);
  const brightN = clamp01((f.brightnessK - 300) / 100);
  const night = f.dayNight === "N" ? 1 : 0;
  const { agriSeason, drySeason } = seasonal(f.month);

  const zoneBonus =
    f.nearestZoneType === "industrial" || f.nearestZoneType === "refinery" || f.nearestZoneType === "power"
      ? 1
      : f.nearestZoneType === "mining"
        ? 0.5
        : 0.12;

  const tInd: Terms = [
    { feature: "distance_to_industrial_m", value: 2.6 * prox * zoneBonus },
    { feature: "persistence_days", value: 1.8 * persN },
    { feature: "daynight_flag", value: 0.5 * night },
    { feature: "frp", value: 0.4 * frpN * prox },
    { feature: "_bias", value: -0.3 },
  ];
  const tMng: Terms = [
    { feature: "distance_to_industrial_m", value: 2.5 * proxM },
    { feature: "persistence_days", value: 1.7 * persN },
    { feature: "frp", value: -0.45 * frpN },
    { feature: "_bias", value: -0.25 },
  ];
  const tAgr: Terms = [
    { feature: "season_agri", value: 2.3 * agriSeason },
    { feature: "frp", value: 1.4 * frpN * (1 - prox) },
    { feature: "persistence_days", value: 0.9 * (1 - persN) },
    { feature: "distance_to_industrial_m", value: 0.6 * (1 - prox) },
    { feature: "_bias", value: -1.05 },
  ];
  const tWld: Terms = [
    { feature: "frp", value: 2.4 * frpN },
    { feature: "brightness", value: 1.1 * brightN },
    { feature: "season_dry", value: 0.9 * drySeason * (1 - prox) },
    { feature: "persistence_days", value: 0.5 * (1 - persN) },
    { feature: "_bias", value: -0.95 },
  ];
  const tUnk: Terms = [
    { feature: "_flat", value: 0.55 },
    { feature: "distance_to_industrial_m", value: 0.6 * (1 - prox) * (1 - frpN) },
    { feature: "persistence_days", value: 0.35 * (1 - persN) },
    { feature: "season_dry", value: 0.45 * (1 - Math.max(agriSeason, drySeason)) * (1 - frpN) },
    { feature: "_bias", value: -1.05 },
  ];

  const table: Record<FireClass, Terms> = {
    "Industrial Fire/Flare": tInd,
    "Mining Thermal Source": tMng,
    "Agricultural Burn": tAgr,
    Wildfire: tWld,
    "Unknown Anomaly": tUnk,
  };

  const scores = {} as Record<FireClass, number>;
  ALL_CLASSES.forEach((c) => {
    scores[c] = table[c].reduce((a, t) => a + t.value, 0);
  });

  // softmax
  const max = Math.max(...Object.values(scores));
  const exp = {} as Record<FireClass, number>;
  let sum = 0;
  ALL_CLASSES.forEach((c) => {
    exp[c] = Math.exp(scores[c] - max);
    sum += exp[c];
  });
  const probByClass = {} as Record<FireClass, number>;
  ALL_CLASSES.forEach((c) => (probByClass[c] = exp[c] / sum));

  const predictedClass = ALL_CLASSES.reduce((a, c) => (probByClass[c] > probByClass[a] ? c : a));
  const confidence = 0.5 + 0.5 * probByClass[predictedClass];

  /* ── SHAP-style decomposition ── */
  const own = table[predictedClass].filter((t) => t.feature !== "_bias" && t.feature !== "_flat");
  const others = ALL_CLASSES.filter((c) => c !== predictedClass);
  const runnerUp = others.reduce((a, c) => (scores[c] > scores[a] ? c : a));
  const gap = Math.max(0.4, scores[predictedClass] - scores[runnerUp]);
  const opposing = table[runnerUp]
    .filter((t) => t.feature !== "_bias" && t.feature !== "_flat" && t.value > 0.05)
    .sort((a, b) => b.value - a.value)
    .slice(0, 2)
    .map((t) => ({ feature: t.feature, value: -(t.value * 0.55) / (1 + gap * 0.25) }));

  const merged = [...own.map((t) => ({ feature: t.feature, value: t.value })), ...opposing]
    .sort((a, b) => Math.abs(b.value) - Math.abs(a.value))
    .slice(0, 5);
  const peak = Math.max(...merged.map((m) => Math.abs(m.value)), 0.01);

  const shap: ShapFactor[] = merged.map((m) => ({
    feature: m.feature,
    label: FEATURE_LABEL[m.feature] ?? m.feature,
    contribution: Math.round((m.value / peak) * 100) / 100,
    direction: m.value >= 0 ? "positive" : "negative",
  }));

  return {
    predictedClass,
    confidence,
    probByClass,
    shap,
    summaryEn: summaryEn(predictedClass, confidence, f),
    summaryHi: summaryHi(predictedClass, confidence, f),
    alertEligible: predictedClass === "Industrial Fire/Flare" && confidence >= 0.85,
  };
}

const pct = (c: number) => `${Math.round(c * 100)}%`;

function summaryEn(cls: FireClass, conf: number, f: FeatureRow): string {
  const zone = f.nearestZone === "—" ? "mapped infrastructure" : f.nearestZone;
  switch (cls) {
    case "Industrial Fire/Flare":
      return `Classified as Industrial Fire/Flare with ${pct(conf)} confidence, mainly because of proximity to ${zone} (${fmtM(
        f.distIndustrialM
      )}) and ${f.persistenceDays} day${f.persistenceDays === 1 ? "" : "s"} of repeat thermal activity.`;
    case "Mining Thermal Source":
      return `Classified as Mining Thermal Source with ${pct(conf)} confidence — the anomaly sits ${fmtM(
        f.distIndustrialM
      )} from the ${zone} mining lease and shows long-running, low-intensity smouldering (${f.persistenceDays}-day persistence).`;
    case "Agricultural Burn":
      return `Classified as Agricultural Burn with ${pct(conf)} confidence — a short-lived, moderate-FRP fire ${fmtM(
        f.distIndustrialM
      )} from industry, consistent with seasonal crop-residue burning.`;
    case "Wildfire":
      return `Classified as Wildfire with ${pct(conf)} confidence — high radiative power (${f.frpMw.toFixed(
        0
      )} MW) far from industrial zones during the dry season, with no repeat history.`;
    default:
      return `Classified as Unknown Anomaly with ${pct(conf)} confidence — the signal does not match any known source signature and needs analyst review.`;
  }
}

function summaryHi(cls: FireClass, conf: number, f: FeatureRow): string {
  const zone = f.nearestZone === "—" ? "औद्योगिक अवसंरचना" : f.nearestZone;
  switch (cls) {
    case "Industrial Fire/Flare":
      return `${pct(conf)} विश्वसनीयता के साथ औद्योगिक अग्नि/फ्लेयर वर्गीकृत — मुख्य कारण: ${zone} की निकटता (${fmtM(
        f.distIndustrialM
      )}) तथा ${f.persistenceDays} दिनों की दोहराव वाली तापीय गतिविधि।`;
    case "Mining Thermal Source":
      return `${pct(conf)} विश्वसनीयता के साथ खनन तापीय स्रोत वर्गीकृत — यह विसंगति ${zone} खनन पट्टे से ${fmtM(
        f.distIndustrialM
      )} दूरी पर स्थित है और दीर्घकालिक, कम-तीव्रता वाली धधक (${f.persistenceDays}-दिन persistence) दर्शाती है।`;
    case "Agricultural Burn":
      return `${pct(conf)} विश्वसनीयता के साथ कृषि दहन वर्गीकृत — उद्योग से ${fmtM(
        f.distIndustrialM
      )} दूर अल्पकालिक, मध्यम-FRP अग्नि; मौसमी पराली जलाने के अनुरूप।`;
    case "Wildfire":
      return `${pct(conf)} विश्वसनीयता के साथ वनाग्नि वर्गीकृत — औद्योगिक क्षेत्रों से दूर शुष्क मौसम में उच्च विकिरण शक्ति (${f.frpMw.toFixed(
        0
      )} MW), कोई दोहराव इतिहास नहीं।`;
    default:
      return `${pct(conf)} विश्वसनीयता के साथ अज्ञात विसंगति वर्गीकृत — संकेत किसी ज्ञात स्रोत से मेल नहीं खाता; विश्लेषक समीक्षा आवश्यक है।`;
  }
}

export function nearestZoneOf(
  lat: number,
  lng: number,
  zones: IndustrialZone[]
): { zone: IndustrialZone | null; distM: number } {
  let best: IndustrialZone | null = null;
  let bestD = Infinity;
  for (const z of zones) {
    const d = Math.max(0, haversineM(lat, lng, z.lat, z.lng) - z.radiusKm * 1000);
    if (d < bestD) {
      bestD = d;
      best = z;
    }
  }
  return { zone: best, distM: bestD === Infinity ? 999_999 : bestD };
}
