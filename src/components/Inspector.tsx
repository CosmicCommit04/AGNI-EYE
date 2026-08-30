import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import type { Hotspot, PersistentSource } from "../lib/types";
import { ALL_CLASSES, CLASS_COLOR, CLASS_KEY } from "../lib/classifier";
import { fmtCoord, fmtM } from "../lib/geo";
import { buildReportHtml, downloadReport } from "../lib/report";
import { IconCrosshair, IconDownload, IconFile, IconTarget, IconX } from "./Icons";

interface Props {
  hotspot: Hotspot | null;
  persistent: PersistentSource[];
  onFocus: (lat: number, lng: number) => void;
}

export default function Inspector({ hotspot, persistent, onFocus }: Props) {
  const [reporting, setReporting] = useState(false);
  const [reportDone, setReportDone] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);

  const shap = hotspot?.cls.shap ?? [];
  const maxAbs = useMemo(() => Math.max(...shap.map((s) => Math.abs(s.contribution)), 0.01), [shap]);
  const color = hotspot ? CLASS_COLOR[hotspot.cls.predictedClass] : "#8da2b8";

  if (!hotspot) {
    return (
      <section className="corners flex h-full min-h-0 flex-col border border-line bg-panel">
        <PanelHeader />
        <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 py-8 text-center">
          <div className="relative">
            <IconCrosshair size={42} className="text-dim" />
            <span className="absolute -right-1 -top-1 h-2 w-2 animate-[blinkdot_1.8s_ease_infinite] rounded-full bg-brand" />
          </div>
          <div>
            <div className="font-display text-sm font-semibold uppercase tracking-[0.25em] text-mut">No target locked</div>
            <p className="mx-auto mt-2 max-w-[240px] font-mono text-[11px] leading-relaxed text-dim">
              Select a thermal anomaly on the map or a cluster row in the persistence board to open its full
              classification + SHAP explanation.
            </p>
          </div>
        </div>
      </section>
    );
  }

  const cls = hotspot.cls;
  const conf = Math.round(cls.confidence * 100);

  const onReport = () => {
    if (reporting) return;
    setReporting(true);
    setReportDone(false);
    setTimeout(() => {
      setPreview(buildReportHtml(hotspot, persistent));
      setReporting(false);
      setReportDone(true);
      setTimeout(() => setReportDone(false), 2600);
    }, 650);
  };

  return (
    <section className="corners flex h-full min-h-0 flex-col border border-line bg-panel">
      <PanelHeader id={hotspot.id} />

      <div key={hotspot.id} className="anim-rise min-h-0 flex-1 overflow-y-auto scroll-slim px-3.5 pb-4">
        {/* class + confidence */}
        <div className="mt-3 flex items-start justify-between gap-3">
          <div>
            <div className="font-mono text-[9px] uppercase tracking-[0.22em] text-dim">Predicted class</div>
            <div className="mt-1 flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: color, boxShadow: `0 0 8px ${color}` }} />
              <span className="font-display text-lg font-bold leading-none tracking-wide" style={{ color }}>
                {cls.predictedClass}
              </span>
            </div>
            <div className="mt-1 font-mono text-[9px] uppercase tracking-widest text-dim">key {CLASS_KEY[cls.predictedClass]}</div>
          </div>
          {cls.alertEligible && (
            <span className="flex items-center gap-1 border border-danger/50 bg-danger/10 px-1.5 py-0.5 font-mono text-[8.5px] uppercase tracking-widest text-danger">
              <span className="h-1 w-1 animate-[blinkdot_1s_ease_infinite] rounded-full bg-danger" />
              WS alert
            </span>
          )}
        </div>

        {/* confidence meter with 85% threshold */}
        <div className="mt-3">
          <div className="flex items-baseline justify-between font-mono text-[9px] uppercase tracking-[0.18em] text-dim">
            <span>Model confidence</span>
            <span className="font-display text-base font-bold tracking-normal text-ink tabular-nums">{conf}%</span>
          </div>
          <div className="relative mt-1 h-2 border border-line bg-panel2">
            <div
              className="h-full transition-all duration-700"
              style={{ width: `${conf}%`, background: color, boxShadow: `0 0 10px ${color}` }}
            />
            <div className="absolute top-[-3px] h-[14px] w-px bg-danger/80" style={{ left: "85%" }} title="WS alert threshold 85%" />
          </div>
          <div className="mt-1 flex justify-between font-mono text-[8px] text-dim">
            <span>0</span>
            <span className="text-danger/80">alert ≥ 85%</span>
            <span>100</span>
          </div>
          {/* class probability strip */}
          <div className="mt-2 flex h-1.5 w-full overflow-hidden border border-line">
            {ALL_CLASSES.map((c) => (
              <div
                key={c}
                title={`${c}: ${(cls.probByClass[c] * 100).toFixed(1)}%`}
                className="h-full transition-all duration-700"
                style={{ width: `${cls.probByClass[c] * 100}%`, background: CLASS_COLOR[c], opacity: c === cls.predictedClass ? 1 : 0.35 }}
              />
            ))}
          </div>
        </div>

        {/* plain-language summary */}
        <p className="mt-3 border-l-2 py-0.5 pl-2.5 text-[11.5px] leading-relaxed text-mut" style={{ borderColor: color }}>
          {cls.summaryEn}
        </p>
        <p className="mt-1.5 border-l-2 border-line py-0.5 pl-2.5 font-hindi text-[11px] leading-relaxed text-dim" lang="hi">
          {cls.summaryHi}
        </p>

        {/* SHAP explanation */}
        <div className="mt-4">
          <h3 className="mb-2 font-display text-[11px] font-semibold uppercase tracking-[0.2em] text-mut">
            Why this class? <span className="text-dim">· SHAP contributions</span>
          </h3>
          <div className="flex flex-col gap-1.5">
            {shap.map((s, i) => {
              const w = Math.max(6, (Math.abs(s.contribution) / maxAbs) * 100);
              const pos = s.direction === "positive";
              return (
                <div key={`${s.feature}-${i}`} className="group">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-[10.5px] text-mut group-hover:text-ink">{s.label}</span>
                    <span className={`font-mono text-[9.5px] tabular-nums ${pos ? "text-ok" : "text-danger"}`}>
                      {pos ? "+" : ""}
                      {s.contribution.toFixed(2)}
                    </span>
                  </div>
                  <div className="relative mt-0.5 flex h-[7px] items-stretch border border-line bg-panel2">
                    <div className="absolute left-1/2 top-0 h-full w-px bg-line2" />
                    {pos ? (
                      <div className="shap-bar absolute left-1/2 h-full bg-ok/80" style={{ width: `${w / 2}%`, animationDelay: `${i * 70}ms`, boxShadow: "0 0 6px rgba(61,220,151,0.5)" }} />
                    ) : (
                      <div className="shap-bar absolute right-1/2 h-full bg-danger/80" style={{ width: `${w / 2}%`, animationDelay: `${i * 70}ms`, boxShadow: "0 0 6px rgba(255,93,93,0.5)" }} />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* engineered features */}
        <div className="mt-4 grid grid-cols-2 gap-1.5">
          <Cell k="Brightness" v={`${hotspot.brightnessK.toFixed(1)} K`} />
          <Cell k="FRP" v={`${hotspot.frpMw.toFixed(1)} MW`} />
          <Cell k="Dist. industry" v={fmtM(hotspot.distIndustrialM)} />
          <Cell k="Persistence" v={`${hotspot.persistenceDays} d / 30`} />
          <Cell k="Pass" v={`${hotspot.dayNight === "N" ? "Night" : "Day"} · scan ${hotspot.scan}`} />
          <Cell k="Instrument" v={hotspot.instrument} />
          <Cell k="Acquired" v={`${hotspot.acqDate} ${hotspot.acqTime.slice(0, 2)}:${hotspot.acqTime.slice(2)} UTC`} />
          <Cell k="Nearest zone" v={hotspot.nearestZone} wide />
          <Cell k="Coordinates" v={fmtCoord(hotspot.lat, hotspot.lng)} mono wide />
        </div>

        {/* 30-day history sparkline */}
        <div className="mt-4">
          <h3 className="mb-1.5 flex items-baseline justify-between font-display text-[11px] font-semibold uppercase tracking-[0.2em] text-mut">
            30-day recurrence (500 m radius)
            <span className="font-mono text-[9px] font-normal normal-case tracking-normal text-dim">
              {hotspot.history30d.reduce((a, b) => a + b, 0)} detections
            </span>
          </h3>
          <div className="flex h-10 items-end gap-[2px] border border-line bg-panel2 p-1.5">
            {hotspot.history30d.map((n, i) => (
              <div
                key={i}
                className="flex-1"
                style={{
                  height: `${Math.max(6, Math.min(100, n * 34))}%`,
                  background: n > 0 ? color : "#22303f",
                  opacity: n > 0 ? 0.5 + Math.min(0.5, n * 0.18) : 1,
                }}
                title={`Day −${30 - i}: ${n} detection(s)`}
              />
            ))}
          </div>
        </div>

        {/* actions */}
        <div className="mt-4 flex gap-2">
          <button
            onClick={onReport}
            className="group flex flex-1 items-center justify-center gap-2 border border-brand/70 bg-brand/15 px-3 py-2 font-display text-[11px] font-semibold uppercase tracking-[0.15em] text-brand2 transition-all hover:bg-brand hover:text-bg active:scale-[0.98]"
          >
            {reporting ? (
              <span className="flex items-center gap-2">
                <span className="h-3 w-3 animate-spin rounded-full border border-brand2/40 border-t-transparent" />
                Rendering…
              </span>
            ) : reportDone ? (
              <span>✓ Preview ready</span>
            ) : (
              <>
                <IconFile size={13} /> Bilingual report
              </>
            )}
          </button>
          <button
            onClick={() => onFocus(hotspot.lat, hotspot.lng)}
            className="flex items-center justify-center gap-2 border border-line2 px-3 py-2 font-display text-[11px] font-semibold uppercase tracking-[0.15em] text-mut transition-all hover:border-brand/60 hover:text-ink active:scale-[0.98]"
          >
            <IconTarget size={13} /> Re-center
          </button>
        </div>
      </div>

      {/* bilingual report preview modal */}
      {preview &&
        createPortal(
          <div
            className="fixed inset-0 z-[1500] flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm"
            onClick={() => setPreview(null)}
          >
            <div
              className="anim-rise corners flex h-[92vh] w-[880px] max-w-[96vw] flex-col border border-line2 bg-panel shadow-[0_28px_90px_rgba(0,0,0,0.7)]"
              onClick={(e) => e.stopPropagation()}
            >
              <header className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-line px-3">
                <div className="flex min-w-0 items-center gap-2">
                  <IconFile size={13} className="shrink-0 text-brand" />
                  <span className="truncate font-display text-[11px] font-semibold uppercase tracking-[0.2em] text-mut">
                    Report preview · <span className="text-brand2">{hotspot.id}</span>
                    <span className="ml-2 hidden font-mono text-[9px] font-normal normal-case tracking-normal text-dim sm:inline">
                      English + हिन्दी
                    </span>
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    onClick={() => downloadReport(hotspot, persistent)}
                    className="flex items-center gap-1.5 border border-brand/70 bg-brand/15 px-2.5 py-1 font-mono text-[10px] uppercase tracking-widest text-brand2 transition-all hover:bg-brand hover:text-bg active:scale-[0.97]"
                  >
                    <IconDownload size={11} /> Download
                  </button>
                  <button
                    onClick={() => setPreview(null)}
                    className="border border-line2 p-1 text-mut transition-colors hover:border-danger/60 hover:text-danger"
                    aria-label="Close preview"
                  >
                    <IconX size={13} />
                  </button>
                </div>
              </header>
              <iframe
                title={`AGNI-EYE report ${hotspot.id}`}
                srcDoc={preview}
                className="min-h-0 w-full flex-1 border-0 bg-[#f4f5f7]"
              />
              <footer className="flex h-8 shrink-0 items-center justify-between border-t border-line px-3 font-mono text-[9px] uppercase tracking-[0.18em] text-dim">
                <span>Template-fallback engine · deterministic · no LLM call</span>
                <span className="font-hindi normal-case tracking-normal text-mut">अग्नि-आई घटना रिपोर्ट</span>
              </footer>
            </div>
          </div>,
          document.body
        )}
    </section>
  );
}

function PanelHeader({ id }: { id?: string }) {
  return (
    <header className="flex h-9 shrink-0 items-center justify-between border-b border-line px-3">
      <div className="flex items-center gap-2">
        <IconTarget size={13} className="text-brand" />
        <h2 className="font-display text-[11px] font-semibold uppercase tracking-[0.18em] text-mut">
          Target Inspector <span className="text-dim">· XAI</span>
        </h2>
      </div>
      <span className="font-mono text-[10px] text-brand2">{id ?? "STANDBY"}</span>
    </header>
  );
}

function Cell({ k, v, wide, mono }: { k: string; v: string; wide?: boolean; mono?: boolean }) {
  return (
    <div className={`bg-panel2 px-2.5 py-1.5 ${wide ? "col-span-2" : ""}`}>
      <div className="font-mono text-[8.5px] uppercase tracking-[0.18em] text-dim">{k}</div>
      <div className={`mt-0.5 truncate text-[11.5px] text-ink ${mono ? "font-mono text-[10.5px]" : ""}`} title={v}>
        {v}
      </div>
    </div>
  );
}
