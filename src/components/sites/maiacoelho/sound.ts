import type { MaiaCoelhoMix } from "./config";

interface SoundToolkit {
  ctx: AudioContext;
  out: GainNode;
  t: number;
  keep: <T extends AudioScheduledSourceNode>(node: T) => T;
  loopNoise: () => AudioBufferSourceNode;
  blip: (
    type: OscillatorType,
    f: number,
    f2: number,
    t: number,
    peak: number,
    a: number,
    d: number,
    dest?: AudioNode
  ) => void;
  noiseSweep: (
    f1: number,
    f2: number,
    t: number,
    dur: number,
    peak: number,
    q?: number,
    dest?: AudioNode
  ) => void;
}

interface ContinuousVoiceResult {
  motion?: (level: number, t: number) => void;
}

interface VoiceEntry {
  gain: GainNode;
  sources: AudioScheduledSourceNode[];
  motion?: (level: number, t: number) => void;
}

export interface SoundEngine {
  readonly running: boolean;
  readonly musicPaused: boolean;
  enable: () => void;
  disable: () => void;
  setHidden: (hidden: boolean) => void;
  motion: (speed: number) => void;
  tick: () => void;
  tap: () => void;
  swoosh: (open: boolean) => void;
  chime: () => void;
  sweep: (dur: number) => void;
  destroy: () => void;
}

const pickOf = <T,>(list: T[]): T =>
  list[Math.floor(Math.random() * list.length)];
const PENTA = [392, 440, 523.25, 587.33, 659.25];

const SOUNDS = {
  whoosh(a: SoundToolkit): ContinuousVoiceResult {
    const wn = a.loopNoise();
    const f = a.ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = 140;
    f.Q.value = 1.6;
    const g = a.ctx.createGain();
    g.gain.value = 0;
    wn.connect(f).connect(g).connect(a.out);
    a.keep(wn);
    return {
      motion(level: number, t: number) {
        g.gain.setTargetAtTime(level ** 1.3 * 0.75, t, 0.12);
        f.frequency.setTargetAtTime(140 + 860 * level, t, 0.15);
      },
    };
  },
  tick(a: SoundToolkit) {
    a.blip("sine", 3520, 0, a.t, 0.03, 0.001, 0.07);
    a.blip("sine", 3520 * 2.76, 0, a.t, 0.008, 0.001, 0.03);
  },
  tap(a: SoundToolkit) {
    const f = pickOf(PENTA);
    a.blip("sine", f, 0, a.t, 0.1, 0.002, 0.4);
    a.blip("sine", f * 4, 0, a.t, 0.025, 0.001, 0.06);
    a.blip("sine", f * 10, 0, a.t, 0.006, 0.001, 0.02);
  },
  swoosh(a: SoundToolkit, opts: { open?: boolean } = {}) {
    const open = opts.open ?? true;
    a.noiseSweep(open ? 450 : 2200, open ? 2200 : 450, a.t, 0.55, 0.09);
  },
  chime(a: SoundToolkit) {
    for (const [f, at] of [
      [659.25, 0],
      [830.61, 0.035],
    ] as const) {
      a.blip("sine", f, 0, a.t + at, 0.06, 0.004, 1.3);
      a.blip("sine", f * 2, 0, a.t + at, 0.012, 0.003, 0.5);
    }
  },
  sweep(a: SoundToolkit, opts: { dur?: number } = {}) {
    const dur = opts.dur ?? 1.5;
    a.blip("sine", 220, 520, a.t, 0.05, 0.18, Math.max(0.4, dur * 0.6));
    a.noiseSweep(300, 1600, a.t, Math.max(0.4, dur * 0.6), 0.035, 0.8);
  },
};

export function createSound(
  mix: MaiaCoelhoMix,
  { ambient = true }: { ambient?: boolean } = {}
): SoundEngine {
  const AC =
    window.AudioContext ||
    (window as Window & { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let comp: DynamicsCompressorNode | null = null;
  let verb: ConvolverNode | null = null;
  let noise: AudioBuffer | null = null;
  let musicEl: HTMLAudioElement | null = null;
  let musicSource: MediaElementAudioSourceNode | null = null;
  let suspendTimer: ReturnType<typeof setTimeout> | undefined;
  let enabled = false;
  let lastTick = 0;
  const buses: Partial<Record<"ui" | "amb" | "whoosh", GainNode>> = {};
  let whooshVoice: VoiceEntry | null = null;

  function noiseBuffer(seconds: number): AudioBuffer {
    if (!ctx) throw new Error("AudioContext not initialized");
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  function impulse(seconds: number, decay: number): AudioBuffer {
    const buf = noiseBuffer(seconds);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < d.length; i++) d[i] *= (1 - i / d.length) ** decay;
    }
    return buf;
  }

  function env(
    param: AudioParam,
    t: number,
    peak: number,
    a: number,
    d: number
  ) {
    param.setValueAtTime(0, t);
    param.linearRampToValueAtTime(peak, t + a);
    param.exponentialRampToValueAtTime(0.0001, t + a + d);
  }

  function toolkit(
    out: GainNode,
    sources: AudioScheduledSourceNode[]
  ): SoundToolkit {
    if (!ctx || !noise) throw new Error("AudioContext not initialized");
    const audioCtx = ctx;
    const noiseBuf = noise;
    const keep = <T extends AudioScheduledSourceNode>(node: T): T => {
      node.start();
      sources.push(node);
      return node;
    };
    return {
      ctx: audioCtx,
      out,
      t: audioCtx.currentTime,
      keep,
      loopNoise() {
        const s = audioCtx.createBufferSource();
        s.buffer = noiseBuf;
        s.loop = true;
        return s;
      },
      blip(type, f, f2, t, peak, a, d, dest = out) {
        const o = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        o.type = type;
        o.frequency.setValueAtTime(f, t);
        if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + a + d * 0.5);
        env(g.gain, t, peak, a, d);
        o.connect(g).connect(dest);
        o.start(t);
        o.stop(t + a + d + 0.05);
      },
      noiseSweep(f1, f2, t, dur, peak, q = 1.2, dest = out) {
        const s = audioCtx.createBufferSource();
        const f = audioCtx.createBiquadFilter();
        const g = audioCtx.createGain();
        s.buffer = noiseBuf;
        s.loop = true;
        f.type = "bandpass";
        f.Q.value = q;
        f.frequency.setValueAtTime(f1, t);
        f.frequency.exponentialRampToValueAtTime(f2, t + dur);
        env(g.gain, t, peak, dur * 0.35, dur * 0.65);
        s.connect(f).connect(g).connect(dest);
        s.start(t, Math.random() * 3);
        s.stop(t + dur + 0.05);
      },
    };
  }

  function build() {
    if (!AC) return;
    ctx = new AC();
    comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -20;
    comp.knee.value = 18;
    comp.ratio.value = 3;
    comp.attack.value = 0.01;
    comp.release.value = 0.3;

    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -4;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.12;

    master = ctx.createGain();
    master.gain.value = 0;
    master.connect(comp).connect(limiter).connect(ctx.destination);

    verb = ctx.createConvolver();
    verb.buffer = impulse(3.4, 2.8);
    verb.connect(master);

    const bus = (volume: number, send: number) => {
      const g = ctx!.createGain();
      g.gain.value = volume;
      g.connect(master!);
      if (send > 0) {
        const s = ctx!.createGain();
        s.gain.value = send;
        g.connect(s).connect(verb!);
      }
      return g;
    };

    noise = noiseBuffer(5);
    buses.ui = bus(mix.ui, 0.3);

    if (mix.track) {
      buses.amb = bus(mix.ambient, 0);
      musicEl = new Audio();
      musicEl.crossOrigin = "anonymous";
      musicEl.loop = true;
      musicEl.preload = "auto";
      musicEl.src = mix.track;
      musicSource = ctx.createMediaElementSource(musicEl);
      musicSource.connect(buses.amb);
    }

    if (ambient) {
      buses.whoosh = bus(mix.whoosh, 0.12);
    }
  }

  function startWhoosh() {
    if (!ctx || !buses.whoosh || whooshVoice) return;
    const gain = ctx.createGain();
    gain.connect(buses.whoosh);
    const sources: AudioScheduledSourceNode[] = [];
    const res = SOUNDS.whoosh(toolkit(gain, sources));
    whooshVoice = { gain, sources, motion: res.motion };
  }

  const live = () => enabled && !!ctx && ctx.state === "running";

  return {
    get running() {
      return !!ctx && ctx.state === "running";
    },
    get musicPaused() {
      return !!musicEl && musicEl.paused;
    },
    enable() {
      enabled = true;
      if (suspendTimer !== undefined) clearTimeout(suspendTimer);
      if (!ctx) build();
      if (!ctx || !master) return;
      if (buses.whoosh && !whooshVoice) startWhoosh();
      const resumePromise =
        ctx.state !== "running" ? ctx.resume() : Promise.resolve();
      resumePromise
        .then(() => {
          if (enabled && musicEl && musicEl.paused) {
            musicEl.play().catch(() => {});
          }
        })
        .catch(() => {});
      master.gain.cancelScheduledValues(ctx.currentTime);
      master.gain.setTargetAtTime(mix.master, ctx.currentTime, 0.45);
    },
    disable() {
      enabled = false;
      if (!ctx || !master) return;
      master.gain.cancelScheduledValues(ctx.currentTime);
      master.gain.setTargetAtTime(0, ctx.currentTime, 0.12);
      if (suspendTimer !== undefined) clearTimeout(suspendTimer);
      suspendTimer = setTimeout(() => {
        if (!enabled) {
          musicEl?.pause();
          if (ctx?.state === "running") ctx.suspend().catch(() => {});
        }
      }, 650);
    },
    setHidden(hidden: boolean) {
      if (!ctx || ctx.state === "closed") return;
      if (hidden) {
        musicEl?.pause();
        ctx.suspend().catch(() => {});
      } else if (enabled) {
        ctx
          .resume()
          .then(() => {
            if (enabled && musicEl?.paused) musicEl.play().catch(() => {});
          })
          .catch(() => {});
      }
    },
    motion(speed: number) {
      if (!live() || !ctx || !whooshVoice?.motion) return;
      const level = Math.min(1, Math.max(0, (speed - 0.06) / 2.5));
      whooshVoice.motion(level, ctx.currentTime);
    },
    tick() {
      if (!live() || !ctx || !buses.ui || ctx.currentTime - lastTick < 0.06) {
        return;
      }
      lastTick = ctx.currentTime;
      SOUNDS.tick(toolkit(buses.ui, []));
    },
    tap() {
      if (live() && buses.ui) SOUNDS.tap(toolkit(buses.ui, []));
    },
    swoosh(open: boolean) {
      if (live() && buses.ui) SOUNDS.swoosh(toolkit(buses.ui, []), { open });
    },
    chime() {
      if (live() && buses.ui) SOUNDS.chime(toolkit(buses.ui, []));
    },
    sweep(dur: number) {
      if (live() && buses.ui) SOUNDS.sweep(toolkit(buses.ui, []), { dur });
    },
    destroy() {
      if (suspendTimer !== undefined) {
        clearTimeout(suspendTimer);
        suspendTimer = undefined;
      }
      enabled = false;
      if (musicEl) {
        musicEl.pause();
        musicEl.removeAttribute("src");
        musicEl.load();
        musicEl = null;
      }
      if (musicSource) {
        try {
          musicSource.disconnect();
        } catch {}
        musicSource = null;
      }
      if (whooshVoice) {
        for (const s of whooshVoice.sources) {
          try {
            s.stop();
          } catch {}
        }
        try {
          whooshVoice.gain.disconnect();
        } catch {}
        whooshVoice = null;
      }
      const closing = ctx;
      ctx = null;
      master = null;
      comp = null;
      verb = null;
      noise = null;
      buses.ui = undefined;
      buses.amb = undefined;
      buses.whoosh = undefined;
      closing?.close().catch(() => {});
    },
  };
}
