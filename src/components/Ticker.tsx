import { useEffect, useMemo, useState } from "react";
import type { Hotspot, PersistentSource } from "../lib/types";

interface SitLine {
  key: string;
  sev: "high" | "watch" | "seasonal" | "ok" | "quiet";
  text: string;
  locate?: () => void;
}

interface Props {
  hotspots: Hotspot[];
  persistent: PersistentSource[];
  feedMode: "BOOT" | "LIVE" | "SIM";
  onLocateHotspot: (h: Hotspot) => void;
  onLocateCluster: (p: PersistentSource) => void;
}

const SEV_COLOR: Record<SitLine["sev"], string> = {
  high: "#ff6b35",
  watch: "#ff5d5d",
  seasonal: "#ffe066",
  ok: "#3ddc97",
  quiet: "#5c7189",
};

export default function Ticker({ hotspots, persistent, feedMode, onLocateHotspot, onLocateCluster }: Props) {
  const [idx, setIdx] = useState(0);

  const lines = useMemo<SitLine[]>(() => {
    const out: SitLine[] = [];
    const now = Date.now();
    const in72 = hotspots.filter((h) => now - h.acqTs <= 72 * 3600_000);

    const top = [...persistent].sort((a, b) => b.occurrenceCount - a.occurrenceCount)[0];
    if (top) {
      out.push({
        key: "top-cluster",
        sev: "high",
        text: `ELEVATED — ${top.name}: ${top.occurrenceCount} detections over ${top.daysPersisting} d · click to locate`,
        locate: () => onLocateCluster(top),
      });
    }

    const agri = in72.filter((h) => h.cls.predictedClass === "Agricultural Burn");
    if (agri.length >= 4) {
      const peak = agri.reduce((a, h) => (h.frpMw > a.frpMw ? h : a), agri[0]);
      out.push({
        key: "agri",
        sev: "seasonal",
        text: `SEASONAL — Punjab–Haryana stubble corridor: ${agri.length} agri-class anomalies in 72 h · peak FRP ${peak.frpMw.toFixed(0)} MW`,
        locate: () => onLocateHotspot(peak),
      });
    }

    const wild = in72.filter((h) => h.cls.predictedClass === "Wildfire");
    if (wild.length >= 3) {
      const peak = wild.reduce((a, h) => (h.frpMw > a.frpMw ? h : a), wild[0]);
      out.push({
        key: "wild",
        sev: "watch",
        text: `WATCH — ${wild.length} wildfire-class anomalies active · hottest ${peak.frpMw.toFixed(0)} MW near ${peak.nearestZone}`,
        locate: () => onLocateHotspot(peak),
      });
    }

    const queued = hotspots.filter((h) => h.cls.alertEligible).length;
    if (queued > 0) {
      out.push({
        key: "queue",
        sev: "ok",
        text: `BROADCAST QUEUE — ${queued} industrial detection${queued === 1 ? "" : "s"} at ≥85% confidence on /ws/alerts`,
      });
    }

    out.push({
      key: "uplink",
      sev: feedMode === "LIVE" ? "ok" : "quiet",
      text:
        feedMode === "LIVE"
          ? "UPLINK — NASA FIRMS live CSV locked · VIIRS/MODIS · dedup on lat/lon/acq-time"
          : feedMode === "SIM"
            ? "UPLINK — cached 72 h FIRMS pull (offline mode) · classifier running on local snapshot"
            : "UPLINK — negotiating satellite link…",
    });

    out.push({ key: "quiet", sev: "quiet", text: "QUIET — Northeast forest sector nominal · no repeat sources flagged" });

    return out;
  }, [hotspots, persistent, feedMode, onLocateCluster, onLocateHotspot]);

  useEffect(() => {
    const t = setInterval(() => setIdx((i) => i + 1), 5200);
    return () => clearInterval(t);
  }, []);

  const line = lines.length ? lines[idx % lines.length] : null;

  return (
    <div className="flex h-7 shrink-0 items-stretch border-b border-line bg-panel/70">
      <div className="flex shrink-0 items-center gap-2 border-r border-line bg-panel px-3">
        <span className="h-1.5 w-1.5 animate-[blinkdot_2s_ease_infinite] rounded-full bg-brand shadow-[0_0_6px_#ff9e2c]" />
        <span className="font-display text-[9.5px] font-semibold uppercase tracking-[0.24em] text-mut">Sit digest</span>
        <span className="hidden font-hindi text-[10px] text-dim sm:inline">स्थिति-सार</span>
      </div>
      <div className="relative min-w-0 flex-1 overflow-hidden">
        {line && (
          <button
            key={`${line.key}-${Math.floor(idx / lines.length)}`}
            onClick={line.locate}
            className={`anim-slide-r absolute inset-0 flex items-center gap-2.5 px-4 text-left font-mono text-[10.5px] tracking-wide ${
              line.locate ? "cursor-pointer hover:bg-raise/60" : "cursor-default"
            }`}
            style={{ color: SEV_COLOR[line.sev] }}
            title={line.locate ? "Click to locate on map" : undefined}
          >
            <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: SEV_COLOR[line.sev], boxShadow: `0 0 6px ${SEV_COLOR[line.sev]}` }} />
            <span className="truncate">{line.text}</span>
            {line.locate && <span className="shrink-0 text-[9px] uppercase tracking-widest text-dim">locate ↗</span>}
          </button>
        )}
      </div>
      <div className="hidden shrink-0 items-center gap-1.5 border-l border-line px-3 font-mono text-[8.5px] uppercase tracking-[0.2em] text-dim md:flex">
        <span className="tabular-nums text-mut">{((idx % lines.length) + 1)}/{lines.length}</span>
        <span>wire</span>
      </div>
    </div>
  );
}
