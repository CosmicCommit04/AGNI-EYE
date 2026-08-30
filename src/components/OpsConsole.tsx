import { useEffect, useMemo, useRef } from "react";
import type { AlertMsg, Hotspot, LogLine } from "../lib/types";
import { ALL_CLASSES, CLASS_COLOR, CLASS_KEY } from "../lib/classifier";
import { timeHHMMSS } from "../lib/geo";
import { IconActivity, IconAlert, IconGauge, IconRefresh } from "./Icons";

interface Props {
  logs: LogLine[];
  alerts: AlertMsg[];
  hotspots: Hotspot[];
  onRefresh: () => void;
  refreshing: boolean;
  onAlertClick: (a: AlertMsg) => void;
  ackedIds: Set<string>;
  onAck: (id: string) => void;
}

const TAG_COLOR: Record<LogLine["tag"], string> = {
  SYS: "#8da2b8",
  FIRMS: "#ff9e2c",
  OSM: "#3ddc97",
  ML: "#ffc46b",
  DBSCAN: "#9f8cff",
  WS: "#6fa8c9",
  ERR: "#ff5d5d",
};

const HOURS = 48;

export default function OpsConsole({ logs, alerts, hotspots, onRefresh, refreshing, onAlertClick, ackedIds, onAck }: Props) {
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [logs]);

  const rhythm = useMemo(() => {
    const buckets = Array.from({ length: HOURS }, () =>
      Object.fromEntries(ALL_CLASSES.map((c) => [c, 0])) as Record<string, number>
    );
    const now = Date.now();
    hotspots.forEach((h) => {
      const ageH = Math.floor((now - h.acqTs) / 3600_000);
      if (ageH >= 0 && ageH < HOURS) buckets[HOURS - 1 - ageH][h.cls.predictedClass]++;
    });
    return buckets;
  }, [hotspots]);

  const maxTotal = Math.max(...rhythm.map((b) => ALL_CLASSES.reduce((a, c) => a + b[c], 0)), 1);
  const peakIdx = rhythm.reduce((best, b, i, arr) => {
    const t = ALL_CLASSES.reduce((a, c) => a + b[c], 0);
    const bt = ALL_CLASSES.reduce((a, c) => a + arr[best][c], 0);
    return t > bt ? i : best;
  }, 0);
  const peakTotal = ALL_CLASSES.reduce((a, c) => a + rhythm[peakIdx][c], 0);

  return (
    <div className="grid min-h-0 flex-1 grid-cols-1 gap-2 lg:grid-cols-7">
      {/* ingestion log + rhythm */}
      <section className="corners col-span-1 flex min-h-0 flex-col border border-line bg-panel lg:col-span-3">
        <header className="flex h-8 shrink-0 items-center justify-between border-b border-line px-3">
          <div className="flex items-center gap-2">
            <IconActivity size={12} className="text-ok" />
            <h2 className="font-display text-[10px] font-semibold uppercase tracking-[0.2em] text-mut">
              Ingestion Console <span className="text-dim">· APScheduler</span>
            </h2>
          </div>
          <button
            onClick={onRefresh}
            disabled={refreshing}
            className="flex items-center gap-1.5 border border-line2 px-2 py-0.5 font-mono text-[9px] uppercase tracking-widest text-mut transition-colors hover:border-brand/60 hover:text-brand2 disabled:opacity-50"
          >
            <IconRefresh size={10} className={refreshing ? "animate-spin" : ""} />
            {refreshing ? "Polling…" : "Poll now"}
          </button>
        </header>

        {/* 48-h detection rhythm */}
        <div className="shrink-0 border-b border-line px-3 py-2">
          <div className="mb-1 flex items-baseline justify-between font-mono text-[8.5px] uppercase tracking-[0.2em] text-dim">
            <span>Detection rhythm · last 48 h</span>
            <span>
              peak <span className="text-brand2">{peakTotal}</span>/h @ <span className="text-mut">−{HOURS - 1 - peakIdx} h</span>
            </span>
          </div>
          <div className="flex h-9 items-end gap-[2px]">
            {rhythm.map((b, i) => {
              const total = ALL_CLASSES.reduce((a, c) => a + b[c], 0);
              const tip = `${i - (HOURS - 1)}h → ${i - (HOURS - 1) + 1}h · ${ALL_CLASSES.map((c) => `${c.split(" ")[0]} ${b[c]}`).join(" · ")}`;
              return (
                <div key={i} className="group relative flex h-full min-w-0 flex-1 flex-col-reverse overflow-hidden bg-panel2/60 transition-colors hover:bg-raise" title={tip}>
                  {ALL_CLASSES.map(
                    (c) =>
                      b[c] > 0 && (
                        <div
                          key={c}
                          style={{
                            height: `${(b[c] / maxTotal) * 100}%`,
                            background: CLASS_COLOR[c],
                            opacity: 0.85,
                            boxShadow: `0 0 4px ${CLASS_COLOR[c]}55`,
                          }}
                        />
                      )
                  )}
                  {total === 0 && <div className="h-[2px] w-full bg-line" />}
                </div>
              );
            })}
          </div>
          <div className="mt-0.5 flex justify-between font-mono text-[8px] text-dim">
            <span>−48 h</span>
            <span>−24 h</span>
            <span>now</span>
          </div>
        </div>

        <div ref={logRef} className="min-h-0 flex-1 overflow-y-auto scroll-slim px-3 py-2 font-mono text-[10.5px] leading-[1.7]">
          {logs.map((l) => (
            <div key={l.id} className="anim-rise flex gap-2 whitespace-nowrap">
              <span className="shrink-0 text-dim">{timeHHMMSS(l.ts)}</span>
              <span className="shrink-0 font-semibold" style={{ color: TAG_COLOR[l.tag] }}>
                [{l.tag}]
              </span>
              <span className="truncate text-mut">{l.msg}</span>
            </div>
          ))}
          <div className="flex gap-2">
            <span className="text-dim">{timeHHMMSS(Date.now())}</span>
            <span className="inline-block h-[13px] w-[7px] animate-[blinkdot_1.1s_steps(1)_infinite] bg-brand/80" />
          </div>
        </div>
      </section>

      {/* model telemetry */}
      <section className="corners col-span-1 hidden min-h-0 flex-col border border-line bg-panel lg:col-span-2 lg:flex">
        <header className="flex h-8 shrink-0 items-center justify-between border-b border-line px-3">
          <div className="flex items-center gap-2">
            <IconGauge size={12} className="text-brand2" />
            <h2 className="font-display text-[10px] font-semibold uppercase tracking-[0.2em] text-mut">
              Model Telemetry <span className="text-dim">· RF-300</span>
            </h2>
          </div>
          <span className="font-mono text-[9px] uppercase tracking-widest text-dim">
            macro-F1 <span className="text-ok">0.87</span>
          </span>
        </header>

        <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto scroll-slim px-3 py-2">
          {/* confidence distribution */}
          <div>
            <div className="mb-1 flex items-baseline justify-between font-mono text-[8.5px] uppercase tracking-[0.2em] text-dim">
              <span>Confidence distribution</span>
              <span>≥85% = alert band</span>
            </div>
            <ConfHistogram hotspots={hotspots} />
          </div>

          {/* per-class F1 */}
          <div>
            <div className="mb-1 font-mono text-[8.5px] uppercase tracking-[0.2em] text-dim">Per-class F1 · temporal split</div>
            <div className="flex flex-col gap-1">
              {CLASS_F1.map((r) => (
                <div key={r.key} className="group flex items-center gap-2">
                  <span className="w-8 shrink-0 font-mono text-[9px] font-semibold" style={{ color: r.color }}>
                    {r.key}
                  </span>
                  <div className="h-[5px] min-w-0 flex-1 bg-panel2">
                    <div
                      className="shap-bar h-full"
                      style={{
                        width: `${r.f1 * 100}%`,
                        background: r.color,
                        boxShadow: `0 0 6px ${r.color}55`,
                        animationDelay: "0.05s",
                      }}
                    />
                  </div>
                  <span className="w-8 shrink-0 text-right font-mono text-[9px] tabular-nums text-mut group-hover:text-ink">
                    {r.f1.toFixed(2)}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* weak-label provenance */}
          <div className="mt-auto border-t border-line pt-1.5 font-mono text-[8.5px] leading-relaxed text-dim">
            Weak-supervision labels · proximity + persistence + FRP + season heuristics · retrained nightly on
            PostGIS hotspots
          </div>
        </div>
      </section>

      {/* live alert feed */}
      <section className="corners col-span-1 flex min-h-0 flex-col border border-line bg-panel lg:col-span-2">
        <header className="flex h-8 shrink-0 items-center justify-between border-b border-line px-3">
          <div className="flex items-center gap-2">
            <IconAlert size={12} className="text-danger" />
            <h2 className="font-display text-[10px] font-semibold uppercase tracking-[0.2em] text-mut">
              Alert Feed <span className="text-dim">· /ws/alerts</span>
            </h2>
          </div>
          <span className="flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-widest">
            <span className="h-1.5 w-1.5 animate-[blinkdot_1.4s_ease_infinite] rounded-full bg-danger" />
            <span className="text-danger">{alerts.length - ackedIds.size} open</span>
            {ackedIds.size > 0 && <span className="text-dim">· {ackedIds.size} acked</span>}
          </span>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto scroll-slim">
          {alerts.length === 0 ? (
            <div className="flex h-full items-center justify-center px-6 text-center font-mono text-[10.5px] text-dim">
              Listening… high-confidence (≥85%) industrial detections will stream here.
            </div>
          ) : (
            alerts.map((a) => {
              const acked = ackedIds.has(a.id);
              return (
                <div
                  key={a.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => !acked && onAlertClick(a)}
                  onKeyDown={(e) => {
                    if ((e.key === "Enter" || e.key === " ") && !acked) onAlertClick(a);
                  }}
                  className={`group block w-full cursor-pointer border-b border-line/60 px-3 py-2 text-left transition-all hover:bg-raise/70 ${
                    acked ? "opacity-45" : ""
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-widest">
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          acked
                            ? "bg-dim"
                            : a.severity === "critical"
                              ? "bg-danger shadow-[0_0_5px_#ff5d5d]"
                              : "bg-brand shadow-[0_0_5px_#ff9e2c]"
                        }`}
                      />
                      <span className={acked ? "text-dim" : a.severity === "critical" ? "text-danger" : "text-brand2"}>
                        {acked ? "acked" : a.severity}
                      </span>
                      <span className="text-dim">· {timeHHMMSS(a.ts)}</span>
                    </span>
                    {acked ? (
                      <span className="font-mono text-[9px] uppercase tracking-widest text-ok/80">✓ cleared</span>
                    ) : (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onAck(a.id);
                        }}
                        className="border border-line2 px-1.5 py-px font-mono text-[8px] uppercase tracking-widest text-dim opacity-0 transition-all hover:border-ok/60 hover:text-ok group-hover:opacity-100"
                        title="Acknowledge this alert"
                      >
                        ack
                      </button>
                    )}
                  </div>
                  <div
                    className={`mt-0.5 text-[11.5px] font-medium leading-snug group-hover:text-brand2 ${
                      acked ? "text-mut line-through decoration-dim" : "text-ink"
                    }`}
                  >
                    {a.title}
                  </div>
                  <div className="mt-0.5 truncate font-mono text-[9.5px] text-dim">
                    {a.detail} · conf {(a.confidence * 100).toFixed(0)}%
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}

/* Stated validation metrics — temporal-split RandomForest (see ml/train.py). */
const CLASS_F1: { key: string; f1: number; color: string }[] = ALL_CLASSES.map((c) => ({
  key: CLASS_KEY[c],
  color: CLASS_COLOR[c],
  f1:
    c === "Industrial Fire/Flare"
      ? 0.92
      : c === "Mining Thermal Source"
        ? 0.87
        : c === "Agricultural Burn"
          ? 0.85
          : c === "Wildfire"
            ? 0.89
            : 0.82,
}));

/** Confidence distribution over the live window — recomputes on every poll. */
function ConfHistogram({ hotspots }: { hotspots: Hotspot[] }) {
  const data = useMemo(() => {
    const buckets = Array.from({ length: 10 }, () => 0); // 50–55 … 95–100
    hotspots.forEach((h) => {
      const idx = Math.min(9, Math.max(0, Math.floor((h.cls.confidence - 0.5) / 0.05)));
      buckets[idx]++;
    });
    return buckets;
  }, [hotspots]);

  const max = Math.max(...data, 1);

  return (
    <div>
      <div className="flex h-11 items-end gap-[3px]">
        {data.map((n, i) => {
          const lo = 50 + i * 5;
          const alertBand = lo >= 85;
          return (
            <div
              key={i}
              className="group relative flex h-full min-w-0 flex-1 items-end bg-panel2/60 transition-colors hover:bg-raise"
              title={`${lo}–${lo + 5}% confidence · ${n} hotspot${n === 1 ? "" : "s"}`}
            >
              <div
                className="shap-bar w-full"
                style={{
                  height: `${(n / max) * 100}%`,
                  minHeight: n > 0 ? 2 : 0,
                  background: alertBand ? "#3ddc97" : "#ff9e2c",
                  opacity: 0.3 + 0.7 * (n / max),
                  boxShadow: n > 0 ? `0 0 6px ${alertBand ? "#3ddc9755" : "#ff9e2c44"}` : "none",
                }}
              />
            </div>
          );
        })}
      </div>
      <div className="mt-0.5 flex justify-between font-mono text-[8px] text-dim">
        <span>50%</span>
        <span className="text-ok/70">85%</span>
        <span>100%</span>
      </div>
    </div>
  );
}
