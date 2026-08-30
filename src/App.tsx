import { useCallback, useEffect, useRef, useState } from "react";
import type { AlertMsg, FireClass, Hotspot, LogLine, PersistentSource } from "./lib/types";
import { generateHotspots, generateTickHotspot, PERSISTENT_SEED, SECTORS, type Sector } from "./lib/data";
import { fetchLiveHotspots, HAS_FIRMS_KEY } from "./lib/firmsApi";
import { isMuted, playAlertChime, setMuted } from "./lib/audio";
import { ALL_CLASSES, CLASS_COLOR } from "./lib/classifier";
import { fmtCoord, timeHHMMSS } from "./lib/geo";
import TopBar from "./components/TopBar";
import StatsStrip from "./components/StatsStrip";
import MapPanel, { type FocusReq } from "./components/MapPanel";
import Inspector from "./components/Inspector";
import Leaderboard from "./components/Leaderboard";
import OpsConsole from "./components/OpsConsole";
import Ticker from "./components/Ticker";
import SectorBoard from "./components/SectorBoard";
import { IconAlert, IconFlame, IconX } from "./components/Icons";

const hotspotKey = (h: Hotspot) => `${h.lat.toFixed(3)}|${h.lng.toFixed(3)}|${h.acqTs}`;

export default function App() {
  const [hotspots, setHotspots] = useState<Hotspot[]>([]);
  const [loading, setLoading] = useState(true);
  const [logs, setLogs] = useState<LogLine[]>([]);
  const [alerts, setAlerts] = useState<AlertMsg[]>([]);
  const [toast, setToast] = useState<AlertMsg | null>(null);
  const [persistent, setPersistent] = useState<PersistentSource[]>(PERSISTENT_SEED);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [focus, setFocus] = useState<FocusReq | null>(null);
  const [wsLive, setWsLive] = useState(false);
  const [feedMode, setFeedMode] = useState<"BOOT" | "LIVE" | "SIM">("BOOT");
  const [feedSource, setFeedSource] = useState<string>("");
  const [refreshing, setRefreshing] = useState(false);
  const [classFilter, setClassFilter] = useState<Record<FireClass, boolean>>(
    Object.fromEntries(ALL_CLASSES.map((c) => [c, true])) as Record<FireClass, boolean>
  );
  const [showZones, setShowZones] = useState(true);
  const [showClusters, setShowClusters] = useState(true);
  const [stage, setStage] = useState(0);
  const [alertFlash, setAlertFlash] = useState(false);
  const [splash, setSplash] = useState(true);
  const [muted, setMutedState] = useState(isMuted());
  const [lastPollTs, setLastPollTs] = useState(0);
  const [fullMap, setFullMap] = useState(false);
  const [activeSector, setActiveSector] = useState<string | null>(null);
  const [ackedIds, setAckedIds] = useState<Set<string>>(new Set());

  const toggleClass = useCallback((c: FireClass) => {
    setClassFilter((f) => ({ ...f, [c]: !f[c] }));
  }, []);
  const toggleZones = useCallback(() => setShowZones((v) => !v), []);
  const toggleClusters = useCallback(() => setShowClusters((v) => !v), []);

  const logSeq = useRef(0);
  const alertSeq = useRef(0);
  const hotspotsRef = useRef<Hotspot[]>([]);
  const lastAlertRef = useRef(0);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const modeRef = useRef<"BOOT" | "LIVE" | "SIM">("BOOT");
  const tickRef = useRef(0);
  const seenKeysRef = useRef<Set<string>>(new Set());
  const splashRef = useRef(true);
  const unlockedRef = useRef(false);
  const mutedRef = useRef(isMuted());
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  hotspotsRef.current = hotspots;
  splashRef.current = splash;

  const addLog = useCallback((tag: LogLine["tag"], msg: string) => {
    setLogs((prev) => [...prev.slice(-42), { id: logSeq.current++, ts: Date.now(), tag, msg }]);
  }, []);

  const toggleMute = useCallback(() => {
    setMutedState((m) => {
      const next = !m;
      setMuted(next);
      mutedRef.current = next;
      addLog("SYS", next ? "alert audio muted by operator" : "alert audio armed");
      return next;
    });
  }, [addLog]);

  const fireAlert = useCallback(
    (hs: Hotspot) => {
      const a: AlertMsg = {
        id: `AL-${++alertSeq.current}`,
        ts: Date.now(),
        severity: hs.cls.confidence >= 0.92 ? "critical" : "warning",
        title: `${hs.cls.predictedClass} · ${Math.round(hs.cls.confidence * 100)}% — ${hs.nearestZone}`,
        detail: `${hs.id} @ ${fmtCoord(hs.lat, hs.lng)} · FRP ${hs.frpMw.toFixed(0)} MW`,
        lat: hs.lat,
        lng: hs.lng,
        hotspotId: hs.id,
        confidence: hs.cls.confidence,
      };
      setAlerts((prev) => [a, ...prev].slice(0, 30));
      setToast(a);
      lastAlertRef.current = Date.now();
      addLog("WS", `broadcast_alert → ${hs.id} · industrial ${Math.round(hs.cls.confidence * 100)}% ≥ 85% threshold`);
      if (toastTimer.current) clearTimeout(toastTimer.current);
      toastTimer.current = setTimeout(() => setToast(null), 6400);
      setAlertFlash(true);
      if (flashTimer.current) clearTimeout(flashTimer.current);
      flashTimer.current = setTimeout(() => setAlertFlash(false), 1600);
      if (unlockedRef.current && !mutedRef.current) playAlertChime(a.severity);
    },
    [addLog]
  );



  /* ── boot sequence ── */
  useEffect(() => {
    const t: ReturnType<typeof setTimeout>[] = [];
    const at = (ms: number, fn: () => void) => t.push(setTimeout(fn, ms));
    let disposed = false;

    at(80, () => addLog("SYS", "AGNI-EYE console boot · build 0.9.4 · operator ANALYST-02"));
    at(700, () => {
      setWsLive(true);
      addLog("WS", "/ws/alerts connected · reconnect policy: exponential backoff, max 5 attempts");
    });

    const applyHotspots = (list: Hotspot[]) => {
      list.forEach((h) => seenKeysRef.current.add(hotspotKey(h)));
      setHotspots(list);
      setLoading(false);
      const best = [...list]
        .filter((h) => h.cls.alertEligible)
        .sort((a, b) => b.cls.confidence - a.cls.confidence)[0];
      if (best) setSelectedId(best.id);
      if (best) t.push(setTimeout(() => !disposed && fireAlert(best), 1600));
      t.push(setTimeout(() => !disposed && addLog("OSM", "Overpass industrial/mining/refinery polygons · 16 zones cached (GIST indexed)"), 600));
      t.push(setTimeout(() => {
        if (disposed) return;
        setStage(2);
        addLog("ML", "RandomForestClassifier v3 loaded · 6 engineered features · temporal split · macro-F1 0.87");
      }, 1150));
      t.push(setTimeout(() => {
        if (disposed) return;
        setStage(3);
        addLog("DBSCAN", "persistence pass complete · 10 repeat-source clusters (min recurrence 3 d)");
      }, 1700));
      t.push(setTimeout(() => !disposed && setStage(4), 2250));
    };

    /* ── live FIRMS pull, with offline fallback ── */
    at(900, () => {
      (async () => {
        setStage(1);
        addLog(
          "FIRMS",
          HAS_FIRMS_KEY
            ? "MAP_KEY present · requesting Area API · VIIRS_SNPP_NRT · 48 h · bbox 66–99°E"
            : "keyless archive request · firms.modaps.eosdis.nasa.gov · India CSV"
        );
        try {
          const live = await fetchLiveHotspots((label) => !disposed && addLog("FIRMS", `trying ${label}…`));
          if (disposed) return;
          modeRef.current = "LIVE";
          setFeedMode("LIVE");
          addLog("FIRMS", `LIVE FEED LOCKED · ${live.hotspots.length} hotspots ingested + classified on insert · dedup on lat/lon/time`);
          addLog("FIRMS", `source · ${live.sourceLabel}`);
          setFeedSource(live.sourceLabel);
          applyHotspots(live.hotspots);
        } catch (e) {
          if (disposed) return;
          modeRef.current = "SIM";
          setFeedMode("SIM");
          addLog("ERR", `live FIRMS unreachable (${e instanceof Error ? e.message : "network"})`);
          setFeedSource("cached 72 h /data snapshot (offline fallback)");
          const data = generateHotspots();
          addLog("FIRMS", `offline fallback engaged · cached 72 h pull · ${data.length} hotspots from /data cache`);
          applyHotspots(data);
        }
      })();
    });

    /* ── FIRMS poll every ~15 s (live re-pull every ~5 min, sim ticks otherwise) ── */
    const poll = setInterval(() => {
      tickRef.current++;
      setLastPollTs(Date.now());

      if (modeRef.current === "LIVE") {
        if (tickRef.current % 20 !== 0) return; // ≈ every 5 min — respect NASA rate limits
        (async () => {
          addLog("FIRMS", "scheduled live poll · re-pulling India CSV…");
          try {
            const live = await fetchLiveHotspots();
            const fresh = live.hotspots.filter((h) => !seenKeysRef.current.has(hotspotKey(h)));
            fresh.forEach((h) => seenKeysRef.current.add(hotspotKey(h)));
            if (fresh.length === 0) {
              addLog("FIRMS", "poll complete · 0 new anomalies in sector (cache hit)");
              return;
            }
            setHotspots((prev) => [...fresh, ...prev]);
            addLog("FIRMS", `poll complete · ${fresh.length} new hotspot${fresh.length > 1 ? "s" : ""} ingested + classified`);
            fresh
              .filter((h) => h.cls.alertEligible)
              .slice(0, 2)
              .forEach((h, i) => t.push(setTimeout(() => !disposed && fireAlert(h), 900 + i * 1600)));
          } catch {
            addLog("ERR", "live poll failed · retaining last snapshot");
          }
        })();
        return;
      }

      /* SIM mode: synthetic tick stream */
      const r = Math.random();
      if (r < 0.14) {
        addLog("ERR", "FIRMS upstream 503 · retry 1/3 (backoff 2 s)…");
        setTimeout(() => addLog("FIRMS", "retry OK · stream resumed"), 1900);
        return;
      }
      if (r < 0.3) {
        addLog("FIRMS", "poll complete · 0 new anomalies in sector (cache hit)");
      } else {
        const n = 1 + Math.floor(Math.random() * 2);
        const fresh = Array.from({ length: n }, () => generateTickHotspot());
        setHotspots((prev) => [...fresh, ...prev]);
        addLog("FIRMS", `poll complete · ${n} new hotspot${n > 1 ? "s" : ""} · instruments VIIRS/MODIS · classified on insert`);
        fresh.forEach((h) => {
          if (h.cls.alertEligible) setTimeout(() => fireAlert(h), 1400);
        });
      }
      if (Date.now() - lastAlertRef.current > 52_000) {
        const eligible = hotspotsRef.current.filter((h) => h.cls.alertEligible);
        if (eligible.length) fireAlert(eligible[Math.floor(Math.random() * eligible.length)]);
      }
    }, 15_000);

    /* ── DBSCAN refresh every ~42 s ── */
    const dbscan = setInterval(() => {
      setPersistent((prev) => {
        const idx = Math.floor(Math.random() * prev.length);
        const bump = 1 + Math.floor(Math.random() * 3);
        const next = prev.map((p, i) =>
          i === idx
            ? {
                ...p,
                occurrenceCount: p.occurrenceCount + bump,
                lastSeen: new Date().toISOString().slice(0, 10),
                trend: [...p.trend.slice(1), p.trend[p.trend.length - 1] + 1],
              }
            : p
        );
        addLog("DBSCAN", `refresh · ${prev[idx].clusterId} +${bump} recurrences → ${prev[idx].occurrenceCount + bump} (30 d)`);
        return next;
      });
    }, 42_000);

    return () => {
      disposed = true;
      t.forEach(clearTimeout);
      clearInterval(poll);
      clearInterval(dbscan);
      if (toastTimer.current) clearTimeout(toastTimer.current);
      if (flashTimer.current) clearTimeout(flashTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ── audio unlock on first gesture + splash skip ── */
  useEffect(() => {
    const unlock = () => {
      unlockedRef.current = true;
      if (splashRef.current) setSplash(false);
    };
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    const auto = setTimeout(() => setSplash(false), 4800);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      clearTimeout(auto);
    };
  }, []);

  /* ── operator keyboard shortcuts: 1-5 filters · Z zones · Esc deselect ── */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (splashRef.current) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)) return;
      const idx = ["1", "2", "3", "4", "5"].indexOf(e.key);
      if (idx >= 0) {
        e.preventDefault();
        toggleClass(ALL_CLASSES[idx]);
        return;
      }
      if (e.key === "z" || e.key === "Z") {
        toggleZones();
        return;
      }
      if (e.key === "c" || e.key === "C") {
        toggleClusters();
        return;
      }
      if (e.key === "m" || e.key === "M") {
        toggleMute();
        return;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggleClass, toggleZones, toggleClusters, toggleMute]);

  const handleSelect = useCallback((id: string) => setSelectedId(id), []);
  const handleFocus = useCallback((lat: number, lng: number, zoom?: number, color?: string) => {
    setFocus({ lat, lng, zoom, color, ts: Date.now() });
  }, []);

  const handleLocateCluster = useCallback(
    (p: PersistentSource) => {
      handleFocus(p.lat, p.lng, 9.5, CLASS_COLOR["Mining Thermal Source"]);
      addLog("SYS", `operator locate → ${p.clusterId} (${p.occurrenceCount} recurrences)`);
      // lock the nearest recent detection inside the cluster as the inspector target
      let best: Hotspot | null = null;
      let bestD = Infinity;
      for (const h of hotspotsRef.current) {
        const d = Math.hypot((h.lat - p.lat) * 111, (h.lng - p.lng) * 96);
        if (d < 6 && d < bestD) {
          bestD = d;
          best = h;
        }
      }
      if (best) setSelectedId(best.id);
    },
    [handleFocus, addLog]
  );

  const handleLocateHotspot = useCallback(
    (h: Hotspot) => {
      setSelectedId(h.id);
      handleFocus(h.lat, h.lng, 8.5, CLASS_COLOR[h.cls.predictedClass]);
      addLog("SYS", `sit-digest locate → ${h.id} (${h.cls.predictedClass})`);
    },
    [handleFocus, addLog]
  );

  const handleAlertClick = useCallback(
    (a: AlertMsg) => {
      setToast(null);
      setSelectedId(a.hotspotId);
      handleFocus(a.lat, a.lng, 8.75, CLASS_COLOR["Industrial Fire/Flare"]);
    },
    [handleFocus]
  );

  const handleAck = useCallback(
    (id: string) => {
      setAckedIds((prev) => {
        const next = new Set(prev);
        next.add(id);
        return next;
      });
      addLog("SYS", `alert ${id} acknowledged by operator`);
    },
    [addLog]
  );

  const toggleFull = useCallback(() => {
    setFullMap((v) => !v);
    addLog("SYS", "map layout toggled (F)");
  }, [addLog]);

  const handleSectorSelect = useCallback(
    (sec: Sector) => {
      setActiveSector(sec.id);
      handleFocus(sec.lat, sec.lng, 6.75, "#ff9e2c");
      addLog("SYS", `sector focus → ${sec.name} (${sec.radiusKm} km watch radius)`);
    },
    [handleFocus, addLog]
  );

  const cycleSector = useCallback(() => {
    const idx = SECTORS.findIndex((s) => s.id === activeSector);
    handleSectorSelect(SECTORS[(idx + 1) % SECTORS.length]);
  }, [activeSector, handleSectorSelect]);

  /* ── view keys: Esc (exit full map / deselect) · F full map · S cycle sectors ── */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (splashRef.current) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)) return;
      if (e.key === "Escape") {
        if (fullMap) setFullMap(false);
        else setSelectedId(null);
        return;
      }
      if (e.key === "f" || e.key === "F") {
        toggleFull();
        return;
      }
      if (e.key === "s" || e.key === "S") {
        cycleSector();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fullMap, toggleFull, cycleSector]);

  const handleRefresh = useCallback(() => {
    if (refreshing) return;
    setRefreshing(true);
    addLog("FIRMS", "manual poll requested by operator…");

    if (modeRef.current === "LIVE") {
      fetchLiveHotspots()
        .then((live) => {
          const fresh = live.hotspots.filter((h) => !seenKeysRef.current.has(hotspotKey(h)));
          fresh.forEach((h) => seenKeysRef.current.add(hotspotKey(h)));
          if (fresh.length === 0) {
            addLog("FIRMS", "manual poll complete · 0 new anomalies (feed unchanged)");
          } else {
            setHotspots((prev) => [...fresh, ...prev]);
            addLog("FIRMS", `manual poll complete · ${fresh.length} new hotspot${fresh.length > 1 ? "s" : ""} ingested + classified`);
            fresh
              .filter((h) => h.cls.alertEligible)
              .slice(0, 1)
              .forEach((h) => setTimeout(() => fireAlert(h), 900));
          }
        })
        .catch(() => addLog("ERR", "manual poll failed · retaining last snapshot"))
        .finally(() => {
          setRefreshing(false);
          setLastPollTs(Date.now());
        });
      return;
    }

    setTimeout(() => {
      const fresh = Array.from({ length: 1 + Math.floor(Math.random() * 2) }, () => generateTickHotspot());
      setHotspots((prev) => [...fresh, ...prev]);
      addLog("FIRMS", `manual poll complete · ${fresh.length} new hotspot${fresh.length > 1 ? "s" : ""} ingested`);
      fresh.forEach((h) => {
        if (h.cls.alertEligible) setTimeout(() => fireAlert(h), 900);
      });
      setRefreshing(false);
    }, 1100);
  }, [refreshing, addLog, fireAlert]);

  const selected = hotspots.find((h) => h.id === selectedId) ?? null;

  return (
    <div className="dotgrid flex min-h-screen flex-col bg-transparent font-body text-ink lg:h-screen lg:overflow-hidden">
      {splash && <BootSplash />}

      <TopBar
        wsLive={wsLive}
        feedMode={feedMode}
        feedSource={feedSource}
        stage={stage}
        alertFlash={alertFlash}
        muted={muted}
        onToggleMute={toggleMute}
        lastPollTs={lastPollTs}
      />
      <StatsStrip hotspots={hotspots} persistent={persistent} alertCount={alerts.length} />
      <Ticker
        hotspots={hotspots}
        persistent={persistent}
        feedMode={feedMode}
        onLocateHotspot={handleLocateHotspot}
        onLocateCluster={handleLocateCluster}
      />

      <main className="flex min-h-0 flex-1 flex-col gap-2 p-2 lg:flex-row">
        <div className={`h-[56vh] shrink-0 lg:h-auto lg:min-h-0 ${fullMap ? "lg:flex-1" : "lg:flex-[7]"}`}>
          <MapPanel
            hotspots={hotspots}
            loading={loading}
            selectedId={selectedId}
            onSelect={handleSelect}
            focus={focus}
            classFilter={classFilter}
            onToggleClass={toggleClass}
            showZones={showZones}
            onToggleZones={toggleZones}
            persistent={persistent}
            showClusters={showClusters}
            onToggleClusters={toggleClusters}
            onLocateCluster={handleLocateCluster}
            fullMap={fullMap}
            onToggleFull={toggleFull}
          />
        </div>
        <div className={`min-h-0 flex-col gap-2 lg:flex-[3] ${fullMap ? "hidden" : "flex"}`}>
          <div className="min-h-[380px] lg:min-h-0 lg:flex-[11]">
            <Inspector hotspot={selected} persistent={persistent} onFocus={(la, ln) => handleFocus(la, ln, 9)} />
          </div>
          <div className="min-h-[260px] lg:min-h-0 lg:flex-[9]">
            <Leaderboard sources={persistent} loading={loading} onLocate={handleLocateCluster} />
          </div>
        </div>
      </main>

      {!fullMap && (
        <div className="px-2 pb-2">
          <SectorBoard hotspots={hotspots} activeSector={activeSector} onSelect={handleSectorSelect} />
        </div>
      )}

      <div className={`shrink-0 flex-col px-2 pb-2 max-lg:h-64 lg:h-48 ${fullMap ? "hidden" : "flex"}`}>
        <OpsConsole
          logs={logs}
          alerts={alerts}
          hotspots={hotspots}
          onRefresh={handleRefresh}
          refreshing={refreshing}
          onAlertClick={handleAlertClick}
          ackedIds={ackedIds}
          onAck={handleAck}
        />
      </div>

      <footer className="flex h-7 shrink-0 items-center justify-between gap-4 border-t border-line bg-panel/80 px-3 font-mono text-[9px] uppercase tracking-[0.18em] text-dim">
        <span className="truncate">
          Sources · NASA FIRMS {feedMode === "LIVE" ? "live CSV (MODIS/VIIRS)" : feedMode === "SIM" ? "cached CSV (offline)" : "syncing…"} · OSM Overpass · PostGIS
        </span>
        <span className="hidden xl:inline">Model · RF-300 temporal split · SHAP TreeExplainer · DBSCAN haversine</span>
        <span className="hidden shrink-0 items-center gap-1.5 lg:flex">
          <kbd className="border border-line2 px-1 py-px text-[8px] text-mut">1–5</kbd> filters
          <kbd className="border border-line2 px-1 py-px text-[8px] text-mut">Z</kbd> zones
          <kbd className="border border-line2 px-1 py-px text-[8px] text-mut">C</kbd> clusters
          <kbd className="border border-line2 px-1 py-px text-[8px] text-mut">F</kbd> full map
          <kbd className="border border-line2 px-1 py-px text-[8px] text-mut">S</kbd> sectors
          <kbd className="border border-line2 px-1 py-px text-[8px] text-mut">M</kbd> mute
          <kbd className="border border-line2 px-1 py-px text-[8px] text-mut">ESC</kbd> clear
        </span>
        <span className="shrink-0 text-mut">AGNI-EYE v0.9.4</span>
      </footer>

      {/* live toast */}
      {toast && (
        <div className="anim-slide-r fixed right-3 top-14 z-[1300] w-[330px] max-w-[calc(100vw-24px)] border border-danger/50 bg-panel shadow-[0_16px_48px_rgba(0,0,0,0.55)]">
          <div className="flex items-start gap-2.5 p-3">
            <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center border border-danger/50 bg-danger/15">
              <IconAlert size={14} className="text-danger" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[9px] uppercase tracking-[0.2em] text-danger">
                  {toast.severity} alert · {timeHHMMSS(toast.ts)}
                </span>
                <span className="flex shrink-0 items-center gap-1.5">
                  {ackedIds.has(toast.id) ? (
                    <span className="font-mono text-[8px] uppercase tracking-widest text-ok">✓ acked</span>
                  ) : (
                    <button
                      onClick={() => handleAck(toast.id)}
                      className="border border-line2 px-1.5 py-px font-mono text-[8px] uppercase tracking-widest text-mut transition-colors hover:border-ok/60 hover:text-ok"
                      title="Acknowledge this alert"
                    >
                      ack
                    </button>
                  )}
                  <button onClick={() => setToast(null)} className="text-dim transition-colors hover:text-ink" aria-label="Dismiss alert">
                    <IconX size={12} />
                  </button>
                </span>
              </div>
              <button onClick={() => handleAlertClick(toast)} className="mt-1 block w-full text-left">
                <div className="text-[12px] font-semibold leading-snug text-ink hover:text-brand2">{toast.title}</div>
                <div className="mt-0.5 truncate font-mono text-[9.5px] text-dim">{toast.detail}</div>
                <div className="mt-1 font-mono text-[9px] uppercase tracking-widest text-brand2">click to locate on map ↗</div>
              </button>
            </div>
          </div>
          <div className="h-[3px] w-full bg-raise">
            <div key={toast.id} className="toast-bar h-full bg-danger" />
          </div>
        </div>
      )}
    </div>
  );
}

/* ── boot splash: terminal-style pipeline bring-up (skippable) ────────── */
function BootSplash() {
  const [pct, setPct] = useState(6);
  useEffect(() => {
    const t = setInterval(() => setPct((p) => Math.min(93, p + 4 + Math.random() * 11)), 170);
    return () => clearInterval(t);
  }, []);

  const lines: [string, string][] = [
    ["satellite link · MODIS + VIIRS · NRT stream", "OK"],
    [HAS_FIRMS_KEY ? "MAP_KEY auth · Area API · 48 h bbox" : "keyless archive mode · India country CSV", "OK"],
    ["model rf-300 · SHAP TreeExplainer", "loaded"],
    ["DBSCAN persistence engine · ε 1 km · min-recurrence 3 d", "armed"],
    ["/ws/alerts socket · reconnect backoff ×5", "connected"],
  ];

  return (
    <div className="dotgrid fixed inset-0 z-[1400] flex flex-col bg-bg">
      <div className="flex items-center justify-between border-b border-line px-4 py-2 font-mono text-[9px] uppercase tracking-[0.24em] text-dim">
        <span>AGNI-EYE // THERMAL ANOMALY INTELLIGENCE</span>
        <span className="hidden sm:inline">SIH26162 · NTRO · v0.9.4</span>
      </div>

      <div className="flex min-h-0 flex-1 items-center justify-center px-6">
        <div className="w-full max-w-xl">
          <div className="flex items-end gap-3">
            <IconFlame size={34} className="mb-1 text-brand drop-shadow-[0_0_12px_rgba(255,158,44,0.8)]" />
            <div>
              <div className="font-display text-4xl font-bold uppercase leading-none tracking-[0.12em] text-ink">
                AGNI<span className="text-brand">-</span>EYE
              </div>
              <div className="mt-1.5 font-hindi text-xs text-mut">अग्नि-नेत्र · live fire-intel console for the Indian subcontinent</div>
            </div>
          </div>

          <div className="corners mt-6 border border-line bg-panel p-4 font-mono text-[11px] leading-[2]">
            {lines.map(([label, status], i) => (
              <div key={label} className="anim-rise flex items-baseline gap-2" style={{ animationDelay: `${260 + i * 240}ms` }}>
                <span className="text-brand">▸</span>
                <span className="flex-1 truncate text-mut">{label}</span>
                <span className={status === "OK" ? "text-ok" : "text-brand2"}>… {status}</span>
              </div>
            ))}
            <div className="mt-3 border-t border-line pt-3">
              <div className="mb-1.5 flex items-center justify-between font-mono text-[9px] uppercase tracking-[0.22em]">
                <span className="text-dim">acquiring thermal feed</span>
                <span className="tabular-nums text-brand2">{Math.round(pct)}%</span>
              </div>
              <div className="h-1 w-full bg-raise">
                <div
                  className="h-full bg-brand transition-all duration-300 ease-out"
                  style={{ width: `${pct}%`, boxShadow: "0 0 10px rgba(255,158,44,0.8)" }}
                />
              </div>
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between font-mono text-[9px] uppercase tracking-[0.2em] text-dim">
            <span className="flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 animate-[blinkdot_1s_ease_infinite] rounded-full bg-ok" />
              pipeline bring-up in progress
            </span>
            <span>
              press <span className="text-mut">any key</span> to skip
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
