import { useMemo, useState } from "react";
import type { PersistentSource } from "../lib/types";
import { CLASS_COLOR } from "../lib/classifier";
import { ZONE_TYPE_LABEL } from "../lib/data";
import { IconTrophy } from "./Icons";

interface Props {
  sources: PersistentSource[];
  loading: boolean;
  onLocate: (p: PersistentSource) => void;
}

const ZONE_DOT: Record<string, string> = {
  industrial: "#ff9e2c",
  mining: "#9f8cff",
  refinery: "#ff6b35",
  power: "#3ddc97",
};

export default function Leaderboard({ sources, loading, onLocate }: Props) {
  const [sortKey, setSortKey] = useState<"occurrenceCount" | "daysPersisting">("occurrenceCount");

  const ranked = useMemo(() => [...sources].sort((a, b) => b[sortKey] - a[sortKey]), [sources, sortKey]);
  const maxCount = Math.max(...sources.map((s) => s.occurrenceCount), 1);

  return (
    <section className="corners flex h-full min-h-0 flex-col border border-line bg-panel">
      <header className="flex h-9 shrink-0 items-center justify-between border-b border-line px-3">
        <div className="flex items-center gap-2">
          <IconTrophy size={13} className="text-brand" />
          <h2 className="font-display text-[11px] font-semibold uppercase tracking-[0.18em] text-mut">
            Persistence Board <span className="text-dim">· DBSCAN</span>
          </h2>
        </div>
        <div className="flex border border-line2 font-mono text-[8.5px] uppercase tracking-widest">
          {(["occurrenceCount", "daysPersisting"] as const).map((k) => (
            <button
              key={k}
              onClick={() => setSortKey(k)}
              className={`px-2 py-0.5 transition-colors ${sortKey === k ? "bg-brand text-bg font-semibold" : "text-dim hover:text-mut"}`}
            >
              {k === "occurrenceCount" ? "30-d count" : "days"}
            </button>
          ))}
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto scroll-slim">
        {loading ? (
          <div className="flex h-full items-center justify-center font-mono text-[10.5px] text-dim">
            running DBSCAN (haversine, ε = 1 km)…
          </div>
        ) : (
          ranked.map((p, i) => {
            const sparkMax = Math.max(...p.trend, 1);
            return (
              <button
                key={p.clusterId}
                onClick={() => onLocate(p)}
                title="Locate cluster on map"
                className="group flex w-full items-center gap-2.5 border-b border-line/60 px-3 py-2 text-left transition-colors hover:bg-raise/70"
              >
                <span
                  className={`w-6 shrink-0 text-center font-display text-sm font-bold tabular-nums ${
                    i === 0 ? "text-brand" : i < 3 ? "text-brand2" : "text-dim"
                  }`}
                >
                  {String(i + 1).padStart(2, "0")}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: ZONE_DOT[p.zoneType] }} />
                    <span className="truncate text-[11.5px] font-medium text-ink group-hover:text-brand2">{p.name}</span>
                  </span>
                  <span className="mt-0.5 flex items-center gap-2 font-mono text-[9px] text-dim">
                    <span className="uppercase tracking-wider">{ZONE_TYPE_LABEL[p.zoneType]}</span>
                    <span>
                      {p.firstSeen.slice(5)} → {p.lastSeen.slice(5)}
                    </span>
                  </span>
                </span>

                {/* 12-week trend spark */}
                <span className="hidden h-6 shrink-0 items-end gap-px sm:flex">
                  {p.trend.map((v, j) => (
                    <span
                      key={j}
                      className="w-[3px] bg-mining/70 transition-all group-hover:bg-mining"
                      style={{ height: `${Math.max(12, (v / sparkMax) * 100)}%` }}
                    />
                  ))}
                </span>

                <span className="w-20 shrink-0 text-right">
                  <span key={p.occurrenceCount} className="anim-pop block font-display text-base font-bold leading-none tabular-nums" style={{ color: CLASS_COLOR["Mining Thermal Source"] }}>
                    {p.occurrenceCount}
                  </span>
                  <span className="block h-1 w-full bg-panel2">
                    <span
                      className="block h-full bg-mining/80 transition-all duration-500"
                      style={{ width: `${(p.occurrenceCount / maxCount) * 100}%` }}
                    />
                  </span>
                </span>
                <span className="w-10 shrink-0 text-right font-mono text-[10px] text-mut tabular-nums">{p.daysPersisting} d</span>
              </button>
            );
          })
        )}
      </div>

      <footer className="flex h-7 shrink-0 items-center justify-between border-t border-line px-3 font-mono text-[8.5px] uppercase tracking-[0.18em] text-dim">
        <span>{sources.length} repeat-source clusters · min recurrence 3 d</span>
        <span className="text-mut">click row → locate</span>
      </footer>
    </section>
  );
}
