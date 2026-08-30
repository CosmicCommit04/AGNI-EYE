/* ─────────────────────────────────────────────────────────────────────────
   Alert audio — tiny WebAudio synth (no assets). The AudioContext is
   created lazily on the first user gesture; calls before unlock are
   silently skipped (browser autoplay policy).
   ───────────────────────────────────────────────────────────────────────── */

let ctx: AudioContext | null = null;

function ensureCtx(): AudioContext | null {
  try {
    const AC =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx ??= new AC();
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function tone(c: AudioContext, freq: number, at: number, dur: number, peak: number, type: OscillatorType) {
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, at);
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(peak, at + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  osc.connect(gain).connect(c.destination);
  osc.start(at);
  osc.stop(at + dur + 0.03);
}

export function playAlertChime(severity: "critical" | "warning"): void {
  const c = ensureCtx();
  if (!c || c.state !== "running") return;
  const t = c.currentTime + 0.02;
  try {
    if (severity === "critical") {
      tone(c, 932, t, 0.09, 0.055, "square");
      tone(c, 932, t + 0.13, 0.09, 0.055, "square");
      tone(c, 622, t + 0.26, 0.2, 0.05, "sine");
    } else {
      tone(c, 740, t, 0.11, 0.045, "sine");
      tone(c, 587, t + 0.14, 0.16, 0.04, "sine");
    }
  } catch {
    /* never let audio break the console */
  }
}

const MUTE_KEY = "agni-eye-muted";

export function isMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === "1";
  } catch {
    return false;
  }
}

export function setMuted(muted: boolean): void {
  try {
    localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
  } catch {
    /* ignore */
  }
}
