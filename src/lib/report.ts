import type { Hotspot, PersistentSource } from "./types";
import { CLASS_COLOR, CLASS_KEY } from "./classifier";
import { fmtCoord, fmtM } from "./geo";

/**
 * Bilingual incident report generator.
 * Mirrors POST /api/hotspots/{id}/report — template-based engine (the
 * deterministic fallback used when the LLM call fails). Returns printable
 * HTML; downloadReport() triggers the browser download.
 */
export function buildReportHtml(hs: Hotspot, persistent: PersistentSource[]): string {
  const cls = hs.cls;
  const color = CLASS_COLOR[cls.predictedClass];
  const related = persistent
    .filter((p) => Math.abs(p.lat - hs.lat) < 0.5 && Math.abs(p.lng - hs.lng) < 0.5)
    .slice(0, 3);

  const shapRows = cls.shap
    .map(
      (s) => `
      <tr>
        <td>${s.label}</td>
        <td style="font-family:monospace">${s.feature}</td>
        <td class="${s.direction === "positive" ? "pos" : "neg"}">${s.contribution > 0 ? "+" : ""}${s.contribution.toFixed(2)}</td>
        <td>${s.direction === "positive" ? "supports" : "opposes"} ${CLASS_KEY[cls.predictedClass]}</td>
      </tr>`
    )
    .join("");

  const persistBlock = related.length
    ? `<p class="meta">Linked persistent source: <strong>${related[0].clusterId} — ${related[0].name}</strong> · ${related[0].occurrenceCount} detections in 30 days · persisting ${related[0].daysPersisting} days.</p>`
    : `<p class="meta">No linked persistent-source cluster within search radius (DBSCAN, ε = 1 km, min-recurrence = 3 days).</p>`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>AGNI-EYE Incident Report · ${hs.id}</title>
<style>
  :root { --cls: ${color}; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: "Segoe UI", "IBM Plex Sans", sans-serif; background: #f4f5f7; color: #141a22; }
  .sheet { max-width: 760px; margin: 28px auto; background: #fff; border: 1px solid #d8dde4; }
  header { display: flex; align-items: center; gap: 14px; padding: 20px 28px; background: #10161f; color: #e9f0f7; border-bottom: 4px solid var(--cls); }
  header h1 { font-size: 19px; margin: 0; letter-spacing: 1px; }
  header .sub { font-size: 11px; color: #8da2b8; letter-spacing: 0.6px; }
  .flame { width: 30px; height: 30px; flex: none; }
  main { padding: 24px 28px 30px; }
  h2 { font-size: 12px; text-transform: uppercase; letter-spacing: 1.4px; color: #5c7189; margin: 22px 0 8px; border-bottom: 1px solid #e3e7ec; padding-bottom: 5px; }
  table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
  td, th { padding: 6px 8px; border-bottom: 1px solid #eef0f3; text-align: left; }
  th { width: 220px; color: #5c7189; font-weight: 500; }
  .badge { display: inline-block; padding: 3px 10px; font-size: 12px; font-weight: 600; color: #10161f; background: var(--cls); border-radius: 2px; }
  .confbar { height: 8px; background: #e8ebef; margin-top: 6px; }
  .confbar i { display: block; height: 100%; width: ${Math.round(cls.confidence * 100)}%; background: var(--cls); }
  .pos { color: #b3540e; font-weight: 600; }
  .neg { color: #2a6f8f; font-weight: 600; }
  .summary { font-size: 13.5px; line-height: 1.65; background: #f8f9fb; border-left: 3px solid var(--cls); padding: 12px 14px; margin: 10px 0; }
  .hi { font-family: "Noto Sans Devanagari", "Mangal", sans-serif; }
  .meta { font-size: 12px; color: #5c7189; }
  footer { padding: 14px 28px; font-size: 10.5px; color: #8a94a1; border-top: 1px solid #e3e7ec; display: flex; justify-content: space-between; }
  @media print { body { background: #fff; } .sheet { border: none; margin: 0; max-width: 100%; } .noprint { display: none; } }
  .noprint { text-align: center; padding: 10px; font-size: 12px; color: #5c7189; }
</style>
</head>
<body>
<div class="sheet">
  <header>
    <svg class="flame" viewBox="0 0 32 32"><path d="M16 2c2 6-6 8-6 16a8 8 0 0 0 16 0c0-4-2-6-3-9-2 2-3 4-3 6-2-3-4-7-4-13z" fill="${color}"/></svg>
    <div>
      <h1>AGNI-EYE · INCIDENT REPORT</h1>
      <div class="sub">अग्नि-आई घटना रिपोर्ट · Smart India Hackathon 2026 · SIH26162 (NTRO)</div>
    </div>
  </header>
  <main>
    <h2>Hotspot metadata · हॉटस्पॉट मेटाडेटा</h2>
    <table>
      <tr><th>Hotspot ID</th><td><strong>${hs.id}</strong></td></tr>
      <tr><th>Location (WGS84)</th><td style="font-family:monospace">${fmtCoord(hs.lat, hs.lng)}</td></tr>
      <tr><th>Acquisition</th><td>${hs.acqDate} · ${hs.acqTime.slice(0, 2)}:${hs.acqTime.slice(2)} UTC · ${hs.instrument} · ${hs.dayNight === "N" ? "Night" : "Day"} pass</td></tr>
      <tr><th>Brightness temperature</th><td>${hs.brightnessK.toFixed(1)} K</td></tr>
      <tr><th>Fire Radiative Power</th><td>${hs.frpMw.toFixed(1)} MW (scan ${hs.scan})</td></tr>
      <tr><th>Nearest industrial site</th><td>${hs.nearestZone} — ${fmtM(hs.distIndustrialM)}</td></tr>
      <tr><th>Persistence (30-day)</th><td>${hs.persistenceDays} distinct day(s) with prior activity within 500 m</td></tr>
    </table>

    <h2>Classification · वर्गीकरण</h2>
    <p><span class="badge">${cls.predictedClass.toUpperCase()}</span></p>
    <div class="confbar"><i></i></div>
    <p class="meta">Model confidence: <strong>${Math.round(cls.confidence * 100)}%</strong> · RandomForestClassifier (300 trees, temporal split) · alert threshold 85%</p>
    ${persistBlock}

    <h2>Explainability (SHAP) · व्याख्या</h2>
    <table>
      <tr><th style="width:auto">Factor</th><th>Feature</th><th>Contribution</th><th>Effect</th></tr>
      ${shapRows}
    </table>

    <h2>Summary — English</h2>
    <div class="summary">${cls.summaryEn}</div>

    <h2>सारांश — हिन्दी</h2>
    <div class="summary hi" lang="hi">${cls.summaryHi}</div>
  </main>
  <footer>
    <span>Generated by AGNI-EYE template-fallback engine (deterministic — no LLM call required)</span>
    <span>${new Date().toISOString().replace("T", " ").slice(0, 19)} UTC</span>
  </footer>
</div>
<div class="noprint">Use your browser's Print → Save as PDF to export this report.</div>
</body>
</html>`;
}

/** Build + trigger a browser download of the report. */
export function downloadReport(hs: Hotspot, persistent: PersistentSource[]): void {
  const html = buildReportHtml(hs, persistent);
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `agni-eye-report-${hs.id}.html`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
