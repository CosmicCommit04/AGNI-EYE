import { useEffect, useState } from "react";
import { IconFlame, IconSatellite, IconVolume, IconVolumeOff, IconWifi } from "./Icons";

interface Props {
  wsLive: boolean;
  feedMode: "BOOT" | "LIVE" | "SIM";
  feedSource: string;
  stage: number; // 0..4 boot pipeline progression
  alertFlash: boolean;
  muted: boolean;
  onToggleMute: () => void;
  lastPollTs: number;
}

const STAGES = ["Ingest", "Features", "Classify", "Explain", "Alert"];
const POLL_MS = 15_000;

export default function TopBar({ wsLive, feedMode, feedSource, stage, alertFlash, muted, onToggleMute, lastPollTs }: Props) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  const utc = now.toLocaleTimeString("en-GB", { hour12: false, timeZone: "UTC" });
  const ist = now.toLocaleTimeString("en-GB", { hour12: false, timeZone: "Asia/Kolkata" });

  return (
    <header className="relative z-20 flex shrink-0 items-center justify-between gap-4 border-b border-line bg-panel/80 px-3 py-2 backdrop-blur-sm">
      {/* brand */}
      <div className="flex min-w-0 items-center gap-3">
        <div className="relative flex h-9 w-9 items-center justify-center border border-brand/50 bg-brand/10">
          <IconFlame size={20} className="text-brand drop-shadow-[0_0_6px_rgba(255,158,44,0.7)]" />
          <span className="absolute -right-0.5 -top-0.5 h-1.5 w-1.5 animate-[blinkdot_1.6s_ease_infinite] rounded-full bg-ok" />
        </div>
        <div className="min-w-0">
          <div className="flex items-baseline gap-2">
            <h1 className="font-display text-xl font-bold uppercase leading-none tracking-[0.14em] text-ink">
              AGNI<span className="text-brand">-</span>EYE
            </h1>
            <span className="hidden font-hindi text-[11px] leading-none text-dim sm:inline">अग्नि-नेत्र</span>
          </div>
          <div className="mt-0.5 truncate font-mono text-[9px] uppercase tracking-[0.22em] text-dim">
            Thermal Anomaly Intelligence · SIH26162 / NTRO
          </div>
        </div>
      </div>

      {/* pipeline stages */}
      <div className="hidden items-center gap-1 font-mono text-[9px] uppercase tracking-widest md:flex">
        {STAGES.map((s, i) => {
          const done = i < stage;
          const active = i === stage;
          const isAlert = i === 4;
          const alertOn = isAlert && alertFlash;
          return (
            <span key={s} className="flex items-center gap-1">
              {i > 0 && <span className="text-line2">──</span>}
              <span
                className={`flex items-center gap-1 transition-colors duration-500 ${
                  alertOn ? "text-danger" : done ? "text-mut" : active ? "text-brand2" : "text-dim"
                }`}
              >
                <span
                  className={`h-1 w-1 rounded-full transition-all duration-500 ${
                    alertOn
                      ? "animate-[blinkdot_0.5s_ease_infinite] bg-danger shadow-[0_0_6px_#ff5d5d]"
                      : done
                        ? "bg-ok shadow-[0_0_4px_#3ddc97]"
                        : active
                          ? "animate-[blinkdot_1s_ease_infinite] bg-brand shadow-[0_0_5px_#ff9e2c]"
                          : "bg-dim"
                  }`}
                />
                {s}
              </span>
            </span>
          );
        })}
      </div>

      {/* feeds, audio, clock */}
      <div className="flex items-center gap-3">
        <button
          onClick={onToggleMute}
          title={muted ? "Unmute alert audio (stored locally)" : "Mute alert audio"}
          className={`hidden border p-1.5 transition-all hover:border-brand/60 sm:block ${
            muted ? "border-line2 text-dim" : "border-line2 text-ok hover:text-brand2"
          }`}
        >
          {muted ? <IconVolumeOff size={13} /> : <IconVolume size={13} />}
        </button>

        <div className="hidden items-center gap-2 lg:flex">
          <div className="radar h-8 w-8">
            <div className="sweep" />
            <span className="blip" style={{ left: "60%", top: "28%" }} />
          </div>
          <div className="flex flex-col gap-1 font-mono text-[9px] uppercase tracking-wider">
            <span
              className="flex cursor-help items-center gap-1.5"
              title={feedSource || "Connecting to NASA FIRMS (firms.modaps.eosdis.nasa.gov)…"}
            >
              <IconSatellite size={10} className={feedMode === "SIM" ? "text-brand2" : "text-brand"} />
              <span className={feedMode === "LIVE" ? "text-ok" : feedMode === "SIM" ? "text-brand2" : "text-dim"}>
                FIRMS {feedMode === "LIVE" ? "LIVE" : feedMode === "SIM" ? "SIM FEED" : "SYNC…"}
              </span>
            </span>
            {lastPollTs > 0 && (
              <span className="flex items-center gap-1.5 text-dim">
                <span className="inline-block h-2.5 w-2.5">
                  <svg viewBox="0 0 10 10" className="h-full w-full">
                    <circle cx="5" cy="5" r="4" fill="none" stroke="#2a3a50" strokeWidth="1.5" />
                    <circle
                      cx="5"
                      cy="5"
                      r="4"
                      fill="none"
                      stroke={feedMode === "LIVE" ? "#3ddc97" : "#ff9e2c"}
                      strokeWidth="1.5"
                      strokeDasharray={`${(Math.max(0, POLL_MS - (now.getTime() - lastPollTs)) / POLL_MS) * 25.13} 25.13`}
                      strokeLinecap="round"
                      transform="rotate(-90 5 5)"
                    />
                  </svg>
                </span>
                <span className="tabular-nums">
                  NEXT POLL {String(Math.max(0, Math.ceil((POLL_MS - (now.getTime() - lastPollTs)) / 1000))).padStart(2, "0")}s
                </span>
              </span>
            )}
            <span className="flex items-center gap-1.5">
              <IconWifi size={10} className={wsLive ? "text-ok" : "text-dim"} />
              <span className={wsLive ? "text-ok" : "text-dim"}>WS {wsLive ? "CONNECTED" : "CONNECTING"}</span>
            </span>
            <OverpassReadout now={now} />
          </div>
        </div>

        <div className="hidden h-8 w-px bg-line sm:block" />

        <div className="text-right font-mono">
          <div className="text-sm font-semibold leading-none tracking-wider text-ink tabular-nums">
            {utc} <span className="text-[9px] text-dim">UTC</span>
          </div>
          <div className="mt-1 text-[10px] leading-none text-mut tabular-nums">
            {ist} <span className="text-[9px] text-dim">IST</span>
          </div>
        </div>
      </div>
    </header>
  );
}

/* Next satellite overpass over India (approx. equator-crossing local solar time, IST). */
const PASSES: { sat: string; sensor: string; hh: number; mm: number }[] = [
  { sat: "NOAA-20", sensor: "VIIRS", hh: 1, mm: 30 },
  { sat: "TERRA", sensor: "MODIS", hh: 10, mm: 30 },
  { sat: "AQUA", sensor: "MODIS", hh: 13, mm: 30 },
  { sat: "SNPP", sensor: "VIIRS", hh: 13, mm: 30 },
];

function OverpassReadout({ now }: { now: Date }) {
  const istParts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(now);
  const get = (t: string) => Number(istParts.find((p) => p.type === t)?.value ?? 0);
  const istSec = get("hour") * 3600 + get("minute") * 60 + get("second");

  let best = PASSES[0];
  let bestDelta = Infinity;
  for (const p of PASSES) {
    const passSec = p.hh * 3600 + p.mm * 60;
    let delta = passSec - istSec;
    if (delta <= 0) delta += 86400;
    if (delta < bestDelta) {
      bestDelta = delta;
      best = p;
    }
  }

  const h = String(Math.floor(bestDelta / 3600)).padStart(2, "0");
  const m = String(Math.floor((bestDelta % 3600) / 60)).padStart(2, "0");
  const s = String(bestDelta % 60).padStart(2, "0");
  const passTime = `${String(best.hh).padStart(2, "0")}:${String(best.mm).padStart(2, "0")}`;

  return (
    <span
      className="flex items-center gap-1.5"
      title="Next MODIS/VIIRS overpass over the Indian sector (approx. equator-crossing local solar time)"
    >
      <IconSatellite size={10} className="text-ok" />
      <span className="text-dim">
        NEXT PASS <span className="text-mut">{best.sat}</span> {passTime} IST
      </span>
      <span className="tabular-nums text-ok">
        −{h}:{m}:{s}
      </span>
    </span>
  );
}
