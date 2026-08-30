import { useMemo } from "react";
import type { FireClass, Hotspot } from "../lib/types";
import { CLASS_COLOR } from "../lib/classifier";
import { haversineM } from "../lib/geo";
import { SECTORS, type Sector } from "../lib/data";
import { IconTarget } from "./Icons";

interface Props {
  hotspots: Hotspot[];
  activeSector: string | null;
  onSelect: (s: Sector) => void;
}

interface SectorStat extends Sector {
  risk: number;
  n24: number;
  dominant: FireClass;
}

const riskColor = (r: number) => (r >= 60 ? "#ff5d5d" : r >= 30 ? "#ff9e2c" : "#3ddc97");

export default function SectorBoard({ hotspots, activeSector, onSelect }: Props) {
  const stats: SectorStat[] = useMemo(() => {
    return SECTORS.map((s) => {
      let wild = 0,
        ind = 0,
        agri = 0,
        n24 = 0,
        frp24 = 0;
      for (const h of hotspots) {
        if (haversineM(h.lat, h.lng, s.lat, s.lng) > s.radiusKm * 1000) continue;
        const c = h.cls.predictedClass;
        if (c === "Wildfire") wild++;
        else if (c === "Industrial Fire/Flare") ind++;
        else if (c === "Agricultural Burn") agri++;
        if (Date.now() - h.acqTs <= 86400_000) {
          n24++;
          frp24 += h.frpMw;
        }
      }
      const risk = Math.min(100, Math.round(wild * 6 + ind * 8 + agri * 2 + frp24 / 30));
      const counts: [FireClass, number][] = [
        ["Wildfire", wild],
        ["Industrial Fire/Flare", ind],
        ["Agricultural Burn", agri],
      ];
      counts.sort((a, b) => b[1] - a[1]);
      const dominant: FireClass = counts[0][1] > 0 ? counts[0][0] : "Unknown Anomaly";
      return { ...s, risk, n24, dominant };
    });
  }, [hotspots]);

  return (
    <div className="corners flex h-11 shrink-0 items-center gap-2 overflow-hidden border border-line bg-panel px-2">
      <div className="flex shrink-0 items-center gap-2 border-r border-line pr-2.5">
        <IconTarget size={12} className="text-brand" />
        <span className="font-display text-[10px] font-semibold uppercase tracking-[0.2em] text-mut">
          Sector risk <span className="hidden text-dim sm:inline">· 24 h</span>
        </span>
      </div>
      <div className="scroll-slim flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto py-1">
        {stats.map((s) => {
          const active = s.id === activeSector;
          const rc = riskColor(s.risk);
          const filled = Math.max(1, Math.round(s.risk / 10));
          return (
            <button
              key={s.id}
              onClick={() => onSelect(s)}
              title={`${s.name} — click to focus map`}
              className={`group relative flex shrink-0 items-center gap-2 border px-2.5 py-1 transition-all duration-200 ${
                active
                  ? "border-brand/70 bg-brand/10"
                  : "border-line bg-panel2/60 hover:border-line2 hover:bg-raise/60"
              }`}
            >
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ background: CLASS_COLOR[s.dominant], boxShadow: `0 0 5px ${CLASS_COLOR[s.dominant]}` }}
              />
              <span className="whitespace-nowrap font-mono text-[10px] uppercase tracking-wider text-mut group-hover:text-ink">
                {s.short}
              </span>
              <span className="flex items-end gap-px">
                {Array.from({ length: 10 }, (_, i) => (
                  <i
                    key={i}
                    className="inline-block w-[3px] transition-colors"
                    style={{
                      height: `${5 + i * 0.8}px`,
                      background: i < filled ? rc : "#1d2836",
                      boxShadow: i < filled ? `0 0 4px ${rc}66` : "none",
                    }}
                  />
                ))}
              </span>
              <span className="font-display text-[15px] font-bold leading-none tabular-nums" style={{ color: rc }}>
                {s.risk}
              </span>
              <span className="whitespace-nowrap font-mono text-[9px] text-dim">{s.n24} det</span>
              <span
                className="absolute bottom-0 left-0 h-[2px] w-full origin-left scale-x-0 transition-transform duration-300 group-hover:scale-x-100"
                style={{ background: rc }}
              />
            </button>
          );
        })}
      </div>
      <span className="hidden shrink-0 items-center gap-1.5 border-l border-line pl-2.5 font-mono text-[8.5px] uppercase tracking-widest text-dim xl:flex">
        <kbd className="border border-line2 px-1 py-px text-[8px] text-mut">S</kbd> cycle sectors
      </span>
    </div>
  );
}
