import { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { FireClass, Hotspot, PersistentSource, ZoneType } from "../lib/types";
import { ALL_CLASSES, CLASS_COLOR, CLASS_KEY } from "../lib/classifier";
import { CLASS_FILTER_LABEL, ZONES } from "../lib/data";
import { timeHHMMSS } from "../lib/geo";
import { IconClock, IconDownload, IconPause, IconPlay } from "./Icons";

export interface FocusReq {
  lat: number;
  lng: number;
  zoom?: number;
  color?: string;
  ts: number;
}

interface Props {
  hotspots: Hotspot[];
  loading: boolean;
  selectedId: string | null;
  onSelect: (id: string) => void;
  focus: FocusReq | null;
  classFilter: Record<FireClass, boolean>;
  onToggleClass: (c: FireClass) => void;
  showZones: boolean;
  onToggleZones: () => void;
  persistent: PersistentSource[];
  showClusters: boolean;
  onToggleClusters: () => void;
  onLocateCluster: (p: PersistentSource) => void;
  fullMap: boolean;
  onToggleFull: () => void;
}

const WINDOWS = [24, 48, 72] as const;

const ZONE_COLOR: Record<ZoneType, string> = {
  industrial: "#ff9e2c",
  mining: "#9f8cff",
  refinery: "#ff6b35",
  power: "#3ddc97",
};

export default function MapPanel({
  hotspots,
  loading,
  selectedId,
  onSelect,
  focus,
  classFilter,
  onToggleClass,
  showZones,
  onToggleZones,
  persistent,
  showClusters,
  onToggleClusters,
  onLocateCluster,
  fullMap,
  onToggleFull,
}: Props) {
  const elRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const groupsRef = useRef<Record<FireClass, L.LayerGroup> | null>(null);
  const zoneLayerRef = useRef<L.LayerGroup | null>(null);
  const clusterLayerRef = useRef<L.LayerGroup | null>(null);

  const [windowH, setWindowH] = useState<number>(72);
  const [coords, setCoords] = useState({ lat: 22.4, lng: 79.8, zoom: 5.1 });

  /* ── 72-h replay transport ── */
  const REPLAY_SPAN = 72 * 3600_000;
  const [asOf, setAsOf] = useState<number | null>(null); // null = live
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (!playing) return;
    const step = REPLAY_SPAN * 0.006; // ≈ 26 min of feed per tick
    const iv = setInterval(() => {
      setAsOf((prev) => {
        const next = (prev ?? Date.now() - REPLAY_SPAN) + step;
        if (next >= Date.now()) {
          setPlaying(false);
          return null; // playback finished → snap back to live
        }
        return next;
      });
    }, 120);
    return () => clearInterval(iv);
  }, [playing]);

  const replaying = asOf !== null;

  const inWindow = useMemo(() => {
    if (asOf !== null) {
      return hotspots.filter((h) => h.acqTs <= asOf && h.acqTs > asOf - windowH * 3600_000);
    }
    return hotspots.filter((h) => Date.now() - h.acqTs <= windowH * 3600_000);
  }, [hotspots, windowH, asOf]);

  const counts = useMemo(() => {
    const c = Object.fromEntries(ALL_CLASSES.map((k) => [k, 0])) as Record<FireClass, number>;
    inWindow.forEach((h) => c[h.cls.predictedClass]++);
    return c;
  }, [inWindow]);

  /* ── init map ── */
  useEffect(() => {
    if (!elRef.current || mapRef.current) return;
    const map = L.map(elRef.current, {
      zoomControl: false,
      minZoom: 4,
      maxZoom: 13,
      zoomSnap: 0.25,
    }).setView([22.4, 79.8], 5.1);

    L.tileLayer("https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png", {
      subdomains: "abcd",
      maxZoom: 19,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/">CARTO</a> · NASA FIRMS',
    }).addTo(map);

    L.control.zoom({ position: "bottomright" }).addTo(map);

    const groups = {} as Record<FireClass, L.LayerGroup>;
    ALL_CLASSES.forEach((c) => {
      groups[c] = L.layerGroup().addTo(map);
    });
    groupsRef.current = groups;
    zoneLayerRef.current = L.layerGroup().addTo(map);
    clusterLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    const upd = () => {
      const c = map.getCenter();
      setCoords({ lat: c.lat, lng: c.lng, zoom: map.getZoom() });
    };
    map.on("moveend", upd);
    map.on("zoomend", upd);
    upd();

    return () => {
      map.remove();
      mapRef.current = null;
      groupsRef.current = null;
      zoneLayerRef.current = null;
      clusterLayerRef.current = null;
    };
  }, []);

  /* ── DBSCAN persistent-cluster overlay ── */
  useEffect(() => {
    const layer = clusterLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    if (!showClusters) return;

    persistent.forEach((p) => {
      const color = ZONE_COLOR[p.zoneType];
      const circle = L.circle([p.lat, p.lng], {
        radius: 1600 + Math.min(2400, p.occurrenceCount * 9),
        color,
        weight: 1.2,
        dashArray: "6 4",
        opacity: 0.55,
        fillColor: color,
        fillOpacity: 0.05,
      });
      circle.bindTooltip(
        `<div style="font-weight:600">${p.name}</div><div style="color:#8da2b8">${p.occurrenceCount} detections · ${p.daysPersisting} d persisting · click to locate</div>`,
        { className: "agni-tip", direction: "top", opacity: 1 }
      );
      circle.on("click", () => onLocateCluster(p));
      circle.addTo(layer);

      L.marker([p.lat, p.lng], {
        interactive: false,
        icon: L.divIcon({
          className: "",
          html: `<div style="transform:translate(-50%,-50%);display:flex;align-items:center;gap:5px;background:rgba(16,22,31,0.92);border:1px solid ${color};padding:2px 7px;font:600 9px 'IBM Plex Mono',monospace;color:${color};letter-spacing:0.08em;white-space:nowrap;box-shadow:0 0 12px ${color}44;pointer-events:none"><span style="width:5px;height:5px;border-radius:99px;background:${color};box-shadow:0 0 6px ${color}"></span>${p.clusterId} · ${p.occurrenceCount}</div>`,
          iconSize: [0, 0],
        }),
      }).addTo(layer);
    });
  }, [showClusters, persistent, onLocateCluster]);

  /* ── OSM industrial-zone overlay ── */
  useEffect(() => {
    const layer = zoneLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    if (!showZones) return;

    ZONES.forEach((z) => {
      const color = ZONE_COLOR[z.type];
      L.circle([z.lat, z.lng], {
        radius: z.radiusKm * 1000,
        color,
        weight: 1,
        dashArray: "3 5",
        opacity: 0.55,
        fillColor: color,
        fillOpacity: 0.045,
        interactive: false,
      }).addTo(layer);
      L.marker([z.lat, z.lng], {
        interactive: false,
        icon: L.divIcon({
          className: "zone-tag",
          html: `<span style="display:inline-block;transform:translate(-50%,-150%);font:600 8px 'IBM Plex Mono',monospace;letter-spacing:0.14em;color:${color};text-shadow:0 1px 3px #000,0 0 7px #000;white-space:nowrap;opacity:0.9">${z.name.toUpperCase()}</span>`,
          iconSize: [0, 0],
        }),
      }).addTo(layer);
    });
  }, [showZones]);

  /* Render cap: keep the map fluid on large live pulls — prioritise
     alert-eligible and most recent detections; header shows rendered/total. */
  const renderList = useMemo(() => {
    if (inWindow.length <= 420) return inWindow;
    return [...inWindow]
      .sort((a, b) => Number(b.cls.alertEligible) - Number(a.cls.alertEligible) || b.acqTs - a.acqTs)
      .slice(0, 420);
  }, [inWindow]);

  /* ── markers ── */
  useEffect(() => {
    const groups = groupsRef.current;
    if (!groups) return;

    ALL_CLASSES.forEach((c) => groups[c].clearLayers());

    renderList.forEach((h) => {
      const cls = h.cls.predictedClass;
      if (!classFilter[cls]) return;
      const color = CLASS_COLOR[cls];
      const big = h.frpMw >= 60 || h.persistenceDays >= 8;
      const icon = L.divIcon({
        className: `hs-marker${big ? " big" : ""}${h.id === selectedId ? " sel" : ""}`,
        html: `<span class="core" style="background:${color};color:${color}"></span><span class="ring" style="color:${color}"></span>${
          h.persistenceDays >= 8 ? `<span class="ring ring2" style="color:${color}"></span>` : ""
        }`,
        iconSize: [26, 26],
        iconAnchor: [13, 13],
      });
      const m = L.marker([h.lat, h.lng], { icon });
      m.bindTooltip(
        `<div style="display:flex;align-items:center;gap:7px"><span style="width:8px;height:8px;border-radius:99px;background:${color};box-shadow:0 0 6px ${color}"></span><span>${cls}</span><span style="color:#8da2b8">· FRP ${h.frpMw.toFixed(0)} MW · ${Math.round(
          h.cls.confidence * 100
        )}%</span></div>`,
        { className: "agni-tip", direction: "top", offset: L.point(0, -10), opacity: 1 }
      );
      m.on("click", () => onSelect(h.id));
      groups[cls].addLayer(m);
    });
  }, [renderList, classFilter, selectedId, onSelect]);

  /* ── fly-to + flash ring ── */
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focus) return;
    map.flyTo([focus.lat, focus.lng], focus.zoom ?? 8.5, { duration: 1.15 });
    const ring = L.circleMarker([focus.lat, focus.lng], {
      radius: 26,
      color: focus.color ?? "#ff9e2c",
      weight: 2.5,
      fillColor: focus.color ?? "#ff9e2c",
      fillOpacity: 0.2,
      className: "agni-flash",
      interactive: false,
    }).addTo(map);
    const t = setTimeout(() => ring.remove(), 1450);
    return () => clearTimeout(t);
  }, [focus]);

  const visible = ALL_CLASSES.filter((c) => classFilter[c]).reduce((a, c) => a + counts[c], 0);

  /* ── GeoJSON export of the hotspots in the active window ── */
  const exportGeoJson = () => {
    const fc = {
      type: "FeatureCollection",
      features: inWindow.map((h) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: [h.lng, h.lat] },
        properties: {
          id: h.id,
          predicted_class: h.cls.predictedClass,
          confidence: +h.cls.confidence.toFixed(3),
          frp_mw: +h.frpMw.toFixed(1),
          brightness_k: +h.brightnessK.toFixed(1),
          acq_utc: new Date(h.acqTs).toISOString(),
          instrument: h.instrument,
          day_night: h.dayNight,
          persistence_days: h.persistenceDays,
          nearest_industrial_zone: h.nearestZone,
          distance_to_industrial_m: Math.round(h.distIndustrialM),
        },
      })),
    };
    const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
    const blob = new Blob([JSON.stringify(fc)], { type: "application/geo+json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `agni-eye-hotspots-${stamp}.geojson`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  return (
    <section className="corners flex h-full min-h-0 flex-col border border-line bg-panel">
      <header className="flex h-9 shrink-0 items-center justify-between gap-3 border-b border-line px-3">
        <div className="flex min-w-0 items-center gap-2">
          <span className="h-1.5 w-1.5 rounded-full bg-brand shadow-[0_0_6px_#ff9e2c]" />
          <h2 className="truncate font-display text-[11px] font-semibold uppercase tracking-[0.18em] text-mut">
            Live Thermal Map <span className="hidden text-dim xl:inline">· India sector 68–97°E / 6–36°N</span>
          </h2>
        </div>
        <div className="flex shrink-0 items-center gap-3 font-mono text-[10px] text-dim">
          <RecClock />
          <span className="hidden tabular-nums xl:inline">
            CTR <span className="text-mut">{coords.lat.toFixed(2)}°N {coords.lng.toFixed(2)}°E</span> · Z{coords.zoom.toFixed(1)}
          </span>
          <button
            onClick={exportGeoJson}
            className="hidden items-center gap-1.5 border border-line2 px-2 py-0.5 uppercase tracking-widest transition-colors hover:border-brand/60 hover:text-brand2 md:flex"
            title="Export hotspots in the active window as GeoJSON"
          >
            <IconDownload size={10} />
            GeoJSON
          </button>
          <button
            onClick={onToggleClusters}
            className={`flex items-center gap-1.5 border px-2 py-0.5 uppercase tracking-widest transition-colors ${
              showClusters ? "border-brand/60 text-brand2 hover:border-brand" : "border-line2 text-dim hover:text-mut"
            }`}
            title="Toggle DBSCAN persistent-cluster overlay (key C)"
          >
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: showClusters ? "#ffc46b" : "#2a3a50" }} />
            Clusters
          </button>
          <button
            onClick={onToggleFull}
            className={`hidden items-center gap-1.5 border px-2 py-0.5 uppercase tracking-widest transition-colors lg:flex ${
              fullMap ? "border-brand/70 bg-brand/15 text-brand2" : "border-line2 text-dim hover:border-brand/50 hover:text-mut"
            }`}
            title="Toggle full-map mode (key F)"
          >
            {fullMap ? "Exit full" : "Full map"}
          </button>
          <button
            onClick={onToggleZones}
            className={`flex items-center gap-1.5 border px-2 py-0.5 uppercase tracking-widest transition-colors ${
              showZones ? "border-brand/60 text-brand2 hover:border-brand" : "border-line2 text-dim hover:text-mut"
            }`}
            title="Toggle OSM industrial / mining / refinery zone overlay (key Z)"
          >
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: showZones ? "#9f8cff" : "#2a3a50" }} />
            OSM zones
          </button>
          <span>
            <span className="text-brand2">{visible}</span>/{inWindow.length} rendered
          </span>
        </div>
      </header>

      {/* 72-h replay transport */}
      <ReplayBar
        playing={playing}
        asOf={asOf}
        onTogglePlay={() => {
          if (playing) setPlaying(false);
          else {
            setAsOf((a) => a ?? Date.now() - REPLAY_SPAN);
            setPlaying(true);
          }
        }}
        onScrub={(v) => {
          setPlaying(false);
          setAsOf(Date.now() - REPLAY_SPAN + (v / 1000) * REPLAY_SPAN);
        }}
        onGoLive={() => {
          setPlaying(false);
          setAsOf(null);
        }}
      />

      <div className="relative min-h-0 flex-1">
        <div ref={elRef} className="absolute inset-0" />

        {/* class filter chips */}
        <div className="pointer-events-none absolute left-3 top-3 z-[1001] flex flex-col gap-1.5">
          {ALL_CLASSES.map((c, i) => {
            const on = classFilter[c];
            return (
              <button
                key={c}
                onClick={() => onToggleClass(c)}
                title={`Toggle ${c} — key ${i + 1}`}
                className={`pointer-events-auto group flex items-center gap-2 border px-2 py-1 font-mono text-[10px] uppercase tracking-wider transition-all duration-200 ${
                  on
                    ? "border-line2 bg-panel/90 text-ink backdrop-blur-sm hover:border-brand/60"
                    : "border-line bg-panel/60 text-dim line-through opacity-60 backdrop-blur-sm"
                }`}
              >
                <span
                  className="h-2 w-2 rounded-full transition-shadow"
                  style={{ background: CLASS_COLOR[c], boxShadow: on ? `0 0 6px ${CLASS_COLOR[c]}` : "none" }}
                />
                {CLASS_FILTER_LABEL[c]}
                <span className="ml-1 text-dim group-hover:text-mut">{counts[c]}</span>
                <kbd className="ml-1 hidden border border-line2 px-1 font-mono text-[8px] text-dim group-hover:text-mut lg:inline">
                  {i + 1}
                </kbd>
              </button>
            );
          })}
        </div>

        {/* time window selector */}
        <div className="absolute right-3 top-3 z-[1001] flex border border-line2 bg-panel/90 backdrop-blur-sm">
          {WINDOWS.map((w) => (
            <button
              key={w}
              onClick={() => setWindowH(w)}
              className={`px-2.5 py-1 font-mono text-[10px] tracking-wider transition-colors ${
                windowH === w ? "bg-brand text-bg font-semibold" : "text-mut hover:text-ink"
              }`}
            >
              {w}H
            </button>
          ))}
        </div>

        {/* legend */}
        <div className="absolute bottom-6 left-3 z-[1001] max-w-[210px] border border-line bg-panel/90 px-3 py-2 backdrop-blur-sm">
          <div className="mb-1.5 font-mono text-[9px] uppercase tracking-[0.2em] text-dim">Predicted class</div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1">
            {ALL_CLASSES.map((c) => (
              <div key={c} className="flex items-center gap-1.5 font-mono text-[9.5px] text-mut">
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: CLASS_COLOR[c], boxShadow: `0 0 5px ${CLASS_COLOR[c]}` }} />
                <span title={c}>{CLASS_KEY[c]}</span>
              </div>
            ))}
            <div className="flex items-center gap-1.5 font-mono text-[9px] text-dim">
              <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-full border border-mut/60" />
              <span>2× ring = persist.</span>
            </div>
          </div>
          {showZones && (
            <div className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-1 border-t border-line pt-1.5">
              {(Object.keys(ZONE_COLOR) as ZoneType[]).map((t) => (
                <div key={t} className="flex items-center gap-1.5 font-mono text-[9px] text-dim">
                  <span className="inline-block h-[6px] w-[6px] shrink-0 rotate-45 border" style={{ borderColor: ZONE_COLOR[t], background: `${ZONE_COLOR[t]}22` }} />
                  {t}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* loading veil */}
        {loading && (
          <div className="scanbox absolute inset-0 z-[1100] flex flex-col items-center justify-center gap-4 bg-bg/85 backdrop-blur-[2px]">
            <div className="radar h-20 w-20">
              <div className="sweep" />
              <span className="blip" style={{ left: "62%", top: "30%" }} />
              <span className="blip" style={{ left: "35%", top: "58%", animationDelay: "0.7s" }} />
            </div>
            <div className="text-center">
              <div className="font-display text-sm font-semibold uppercase tracking-[0.3em] text-brand">Acquiring FIRMS feed</div>
              <div className="mt-1 font-mono text-[11px] text-mut">firms.modaps.eosdis.nasa.gov · MODIS + VIIRS · India pull</div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

function RecClock() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return (
    <span className="hidden items-center gap-1.5 tabular-nums sm:flex">
      <IconClock size={10} className="text-dim" />
      <span className="font-mono text-[8.5px] uppercase tracking-widest text-danger">REC</span>
      <span className="font-mono text-[10px] text-mut">{timeHHMMSS(now)}</span>
    </span>
  );
}

function ReplayBar({
  playing,
  asOf,
  onTogglePlay,
  onScrub,
  onGoLive,
}: {
  playing: boolean;
  asOf: number | null;
  onTogglePlay: () => void;
  onScrub: (v: number) => void;
  onGoLive: () => void;
}) {
  const SPAN = 72 * 3600_000;
  const now = Date.now();
  const live = asOf === null;
  const pos = live ? 1000 : Math.round(((asOf - (now - SPAN)) / SPAN) * 1000);

  const stamp = asOf
    ? new Date(asOf).toLocaleString("en-GB", {
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      })
    : "";

  return (
    <div className="flex h-8 shrink-0 items-center gap-3 border-b border-line bg-panel2/70 px-3">
      <button
        onClick={onTogglePlay}
        className={`flex h-5 w-5 shrink-0 items-center justify-center border transition-all active:scale-90 ${
          playing
            ? "border-brand bg-brand/20 text-brand2 shadow-[0_0_8px_rgba(255,158,44,0.4)]"
            : "border-line2 text-mut hover:border-brand/60 hover:text-brand2"
        }`}
        title={playing ? "Pause replay" : "Play 72-h replay"}
      >
        {playing ? <IconPause size={9} /> : <IconPlay size={9} />}
      </button>

      <span className="hidden w-10 shrink-0 font-mono text-[8.5px] uppercase tracking-widest text-dim md:inline">
        {live ? "LIVE" : "REPLAY"}
      </span>

      <input
        type="range"
        min={0}
        max={1000}
        value={pos}
        disabled={playing}
        onChange={(e) => onScrub(Number(e.target.value))}
        className="agni-range min-w-0 flex-1"
        aria-label="Replay timeline"
      />

      <span className={`shrink-0 font-mono text-[10px] tabular-nums ${live ? "text-ok" : "text-brand2"}`}>
        {live ? "● NOW" : stamp}
      </span>

      {!live && (
        <button
          onClick={onGoLive}
          className="shrink-0 border border-ok/50 bg-ok/10 px-2 py-0.5 font-mono text-[8.5px] uppercase tracking-widest text-ok transition-all hover:bg-ok hover:text-bg active:scale-95"
          title="Return to live feed"
        >
          ⟳ Live
        </button>
      )}
    </div>
  );
}
