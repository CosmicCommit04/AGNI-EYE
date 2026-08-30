import { useEffect, useRef, useState } from "react";
import type { FireClass, Hotspot, PersistentSource } from "../lib/types";
import { ALL_CLASSES, CLASS_COLOR } from "../lib/classifier";
import { CLASS_FILTER_LABEL } from "../lib/data";
import { IconBolt, IconPulse } from "./Icons";

interface Props {
  hotspots: Hotspot[];
  persistent: PersistentSource[];
  alertCount: number;
}

function useCountUp(target: number) {
  const [val, setVal] = useState(target);
  const prev = useRef(target);
  useEffect(() => {
    const from = prev.current;
    prev.current = target;
    if (from === target) return;
    const t0 = performance.now();
    const dur = 550;
    let raf: number;
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / dur);
      const e = 1 - Math.pow(1 - k, 3);
      setVal(Math.round(from + (target - from) * e));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  return val;
}

function Stat({
  label,
  value,
  color,
  sub,
  icon,
}: {
  label: string;
  value: number;
  color?: string;
  sub?: string;
  icon?: React.ReactNode;
}) {
  const v = useCountUp(value);
  return (
    <div className="group relative flex flex-col justify-between overflow-hidden border-b border-r border-line px-3 py-2 transition-colors hover:bg-raise/60">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[8.5px] uppercase tracking-[0.18em] text-dim">{label}</span>
        {icon}
      </div>
      <div className="mt-1 flex items-baseline gap-1.5">
        <span key={v} className="anim-pop font-display text-[22px] font-bold leading-none tabular-nums" style={{ color: color ?? "#e9f0f7" }}>
          {v}
        </span>
        {sub && <span className="font-mono text-[9px] text-dim">{sub}</span>}
      </div>
      <div className="absolute bottom-0 left-0 h-[2px] w-0 transition-all duration-300 group-hover:w-full" style={{ background: color ?? "#ff9e2c" }} />
    </div>
  );
}

export default function StatsStrip({ hotspots, persistent, alertCount }: Props) {
  const byClass = (c: FireClass) => hotspots.filter((h) => h.cls.predictedClass === c).length;
  const last24 = hotspots.filter((h) => Date.now() - h.acqTs <= 86400_000).length;
  const highConf = hotspots.filter((h) => h.cls.confidence >= 0.85).length;

  return (
    <div className="grid shrink-0 grid-cols-3 bg-panel/60 sm:grid-cols-4 md:grid-cols-5 xl:grid-cols-10">
      <Stat label="Hotspots · 72h" value={hotspots.length} color="#ffc46b" sub={`+${last24} 24h`} />
      {ALL_CLASSES.map((c) => (
        <Stat key={c} label={CLASS_FILTER_LABEL[c]} value={byClass(c)} color={CLASS_COLOR[c]} />
      ))}
      <Stat label="Persistent clusters" value={persistent.length} color="#9f8cff" icon={<IconPulse size={12} className="text-dim" />} />
      <Stat label="Conf ≥ 85%" value={highConf} color="#3ddc97" />
      <Stat label="WS alerts" value={alertCount} color="#ff5d5d" icon={<IconBolt size={11} className="text-danger/70" />} />
    </div>
  );
}
