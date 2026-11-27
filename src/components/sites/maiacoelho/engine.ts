import * as THREE from "three";
import gsap from "gsap";
import { CustomEase } from "gsap/CustomEase";
import { SplitText } from "gsap/SplitText";
import {
  CONFIG,
  KIT,
  PROJECTS,
  SERVICES,
  alpha,
  escHtml,
  fillTemplate,
  fontStack,
  safeUrl,
  type FontSpec,
  type MaiaCoelhoConfig,
  type MaiaCoelhoKit,
  type ProjectItem,
  type ServiceItem,
} from "./config";
import { parseSvg, svgImage, type RasterizedSvg } from "./logo";
import { fragmentShader, vertexShader } from "./shaders";
import { createSound } from "./sound";

let gsapRegistered = false;
function ensureGsapPlugins() {
  if (gsapRegistered) return;
  gsap.registerPlugin(CustomEase, SplitText);
  gsap.ticker.lagSmoothing(0);
  CustomEase.create("maiacoelho", "0.2,0.8,0.1,1");
  gsapRegistered = true;
}

type TileKind =
  | "hero"
  | "intro"
  | "svcHead"
  | "service"
  | "workHead"
  | "video"
  | "caption"
  | "contact"
  | "email"
  | "clock"
  | "filler";

interface LayoutItem {
  kind: TileKind;
  x: number;
  y: number;
  w: number;
  h: number;
  data?: ServiceItem | number;
  project?: ProjectItem;
}

interface LayoutUnit {
  cols: number;
  anchor?: string;
  col?: number;
  items: LayoutItem[];
}

interface PlacedTile extends LayoutItem {
  anchor?: string;
}

interface TileUniforms {
  uMap: { value: THREE.Texture };
  uSize: { value: THREE.Vector2 };
  uAspect: { value: number };
  uHover: { value: number };
  uReveal: { value: number };
  uZoom: { value: number };
  uMap2: { value: THREE.Texture };
  uAlt: { value: number };
}

interface TileRuntime extends PlacedTile {
  cx: number;
  cy: number;
  meshes: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>[];
  copies: Array<[number, number]>;
  u: TileUniforms;
  hover: number;
  pulse: number;
  onScreen: boolean;
}

interface ClipEntry {
  project: ProjectItem;
  poster: THREE.Texture;
  video: HTMLVideoElement | null;
  videoTex: THREE.VideoTexture | null;
  live: boolean;
  failed: boolean;
  users: TileRuntime[];
}

interface InkBox {
  l: number;
  r: number;
  w: number;
  a: number;
  d: number;
}

interface PutResult extends InkBox {
  x0: number;
  x1: number;
}

interface StackLine {
  text: string;
  weight: number;
  size: number;
  fam: string;
  y: number;
  color: string;
  maxW?: number;
  font?: string;
  b?: InkBox;
}

interface FlyTarget {
  cx?: number;
  cy?: number;
  y?: number;
  at?: [number, number];
}

export interface MaiaCoelhoHandle {
  destroy: () => void;
}

const pad2 = (n: number) => String(n).padStart(2, "0");

export function initMaiaCoelhoField(
  container: HTMLElement,
  baseConfig: MaiaCoelhoConfig = CONFIG,
  kit: MaiaCoelhoKit = KIT
): MaiaCoelhoHandle {
  ensureGsapPlugins();

  const config: MaiaCoelhoConfig = { ...baseConfig };
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const stage = container.querySelector<HTMLElement>("[data-stage]")!;
  const sheet = container.querySelector<HTMLElement>("[data-sheet]")!;
  const sheetBody = container.querySelector<HTMLElement>("[data-sheet-body]")!;
  const label = container.querySelector<HTMLElement>("[data-label]")!;
  const outX = container.querySelector<HTMLElement>("[data-x]")!;
  const outY = container.querySelector<HTMLElement>("[data-y]")!;
  const outClock = container.querySelector<HTMLElement>("[data-clock]");
  const workCount = container.querySelector<HTMLElement>("[data-work-count]")!;
  const hint = container.querySelector<HTMLElement>("[data-hint]")!;
  const aimEl = container.querySelector<HTMLElement>("[data-aim]")!;

  const cleanups: Array<() => void> = [];
  const on = <K extends keyof HTMLElementEventMap>(
    el: EventTarget,
    type: K | string,
    fn: EventListenerOrEventListenerObject,
    opts?: boolean | AddEventListenerOptions
  ) => {
    el.addEventListener(type, fn, opts);
    cleanups.push(() => el.removeEventListener(type, fn, opts));
  };

  let destroyed = false;

  const P = kit.palette;
  const resolveFont = (cssVar: string, spec: FontSpec) => {
    const val = getComputedStyle(document.documentElement)
      .getPropertyValue(cssVar)
      .trim();
    return val ? `${val}, ${spec.fallback}` : fontStack(spec);
  };
  const F = {
    sans: resolveFont("--font-bricolage", kit.fonts.sans),
    mono: resolveFont("--font-dm-mono", kit.fonts.mono),
  };

  const T = (key: string, vars?: Record<string, string>) =>
    fillTemplate(kit.copy[key] ?? key, vars);
  const svcName = (s: ServiceItem) => T(`service.${s.id}.name`);
  const svcItems = (s: ServiceItem) =>
    T(`service.${s.id}.items`)
      .split(" · ")
      .filter(Boolean);
  const coarse = matchMedia("(pointer: coarse)").matches;

  let fontTimeout: ReturnType<typeof setTimeout> | undefined;
  function loadFonts(): Promise<unknown> {
    if (!document.fonts) return Promise.resolve();
    const sansPrimary = F.sans.split(",")[0].trim();
    const monoPrimary = F.mono.split(",")[0].trim();
    const requests = [
      ...kit.fonts.sans.weights.map((w) => `${w} 40px ${sansPrimary}`),
      ...kit.fonts.mono.weights.map((w) => `${w} 16px ${monoPrimary}`),
    ];
    return Promise.race([
      Promise.all([
        document.fonts.ready,
        ...requests.map((f) => document.fonts.load(f).catch(() => {})),
      ]),
      new Promise<void>((r) => {
        fontTimeout = setTimeout(r, 2500);
      }),
    ])
      .catch(() => {})
      .finally(() => {
        if (fontTimeout !== undefined) {
          clearTimeout(fontTimeout);
          fontTimeout = undefined;
        }
      });
  }

  let symbolArt: RasterizedSvg | null = null;
  function loadArt(): Promise<void> {
    return svgImage(kit.logo?.symbol, {
      ink: P.ink,
      accent: P.paper,
    }).then((s) => {
      if (!destroyed) symbolArt = s;
    });
  }

  const logoHtml = () => {
    const svg = parseSvg(kit.logo?.wordmark);
    return svg
      ? `<span class="logo-svg" role="img" aria-label="MaiaCoelho" style="aspect-ratio:${svg.w}/${svg.h}">${svg.markup}</span>`
      : "<i>Maia</i>Coelho";
  };

  const markHtml = () => {
    const sym = parseSvg(kit.logo?.symbol);
    const symbol = sym
      ? `<span class="logo-svg" style="aspect-ratio:${sym.w}/${sym.h}">${sym.markup}</span>`
      : "<i>mc</i>";
    return `<span class="mark__word">${logoHtml()}</span><span class="mark__symbol" aria-hidden="true">${symbol}</span>`;
  };

  hint.textContent = T(coarse ? "hud.hintTouch" : "hud.hint");
  const markEl = container.querySelector<HTMLElement>("[data-logo]");
  if (markEl) markEl.innerHTML = markHtml();

  const sound = createSound(kit.mix, { ambient: !reducedMotion });
  const soundBtn = container.querySelector<HTMLButtonElement>("[data-sound]")!;
  const SOUND_KEY = "maiacoelho:sound";
  let soundOn = false;
  try {
    soundOn = localStorage.getItem(SOUND_KEY) === "1";
  } catch {}

  const bars = [...soundBtn.querySelectorAll<HTMLElement>(".eq i")];
  const orbitDot = container.querySelector<HTMLElement>(".hint__pad span");
  let loopsOn = false;

  function animateEq() {
    if (!loopsOn) return;
    gsap.killTweensOf(bars);
    if (!soundOn) {
      gsap.to(bars, { scaleY: 0.18, duration: 0.3, ease: "power2.out" });
      return;
    }
    for (const bar of bars) {
      gsap.to(bar, {
        scaleY: "random(0.25, 1)",
        duration: gsap.utils.random(0.45, 0.85),
        ease: "sine.inOut",
        repeat: -1,
        repeatRefresh: true,
      });
    }
  }

  const showSound = () => {
    soundBtn.classList.toggle("is-on", soundOn);
    soundBtn.setAttribute("aria-pressed", String(soundOn));
    animateEq();
  };
  showSound();

  const mm = gsap.matchMedia();
  mm.add("(prefers-reduced-motion: no-preference)", () => {
    if (orbitDot) {
      gsap
        .timeline({
          repeat: -1,
          defaults: { duration: 0.8, ease: "sine.inOut" },
        })
        .to(orbitDot, { x: 5, y: 0 })
        .to(orbitDot, { x: 0, y: 5 })
        .to(orbitDot, { x: -5, y: 0 })
        .to(orbitDot, { x: 0, y: 0 });
    }
    loopsOn = true;
    animateEq();
    return () => {
      loopsOn = false;
      gsap.killTweensOf(bars);
      gsap.set(bars, { clearProps: "transform" });
    };
  });

  on(soundBtn, "click", () => {
    soundOn = !soundOn;
    try {
      localStorage.setItem(SOUND_KEY, soundOn ? "1" : "0");
    } catch {}
    showSound();
    if (soundOn) sound.enable();
    else sound.disable();
  });

  const gestureEvents = ["pointerup", "click", "keydown"] as const;
  const detachGesture = () => {
    for (const type of gestureEvents) {
      window.removeEventListener(type, firstGesture, true);
    }
  };
  const firstGesture = (e: Event) => {
    const target = e.target as Element | null;
    if (target?.closest?.("[data-sound]")) return;
    if (!soundOn) return;
    if (sound.running && !sound.musicPaused) {
      detachGesture();
      return;
    }
    sound.enable();
  };
  for (const type of gestureEvents) {
    window.addEventListener(type, firstGesture, true);
  }
  cleanups.push(detachGesture);

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
    });
  } catch {
    container.classList.add("is-fallback");
    loadFonts();
    return {
      destroy() {
        destroyed = true;
        if (fontTimeout !== undefined) clearTimeout(fontTimeout);
        for (const fn of cleanups) fn();
        mm.revert();
        sound.destroy();
        container.classList.remove("is-fallback");
      },
    };
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(P.ink);
  stage.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera();

  const shared = {
    uView: { value: new THREE.Vector2(1, 1) },
    uBend: { value: 0 },
    uShift: { value: new THREE.Vector2() },
    uRadius: { value: config.radius },
  };

  const geometry = new THREE.PlaneGeometry(
    1,
    1,
    config.segments,
    config.segments
  );
  const textures = new Set<THREE.Texture>();
  const tiles: TileRuntime[] = [];
  let W = 1;
  let H = 1;

  let vw = 1;
  let vh = 1;
  let zoom = 1;
  let zoomEff = 1;
  const cam = { x: 0, y: 0 };
  const vel = { x: 0, y: 0 };
  const prev = { x: 0, y: 0 };
  let flight: gsap.core.Tween | null = null;
  let contactCall: gsap.core.Tween | null = null;
  let dragging = false;
  let lastInput = -1e9;
  let now = 0;
  let dirty = true;
  const stopFlight = () => {
    flight?.kill();
    flight = null;
    contactCall?.kill();
    contactCall = null;
  };

  function resize() {
    const w = container.clientWidth;
    const h = container.clientHeight;
    if (w <= 0 || h <= 0) return;
    vw = w;
    vh = h;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(vw, vh, false);
    zoom = Math.max(config.minZoom, Math.min(1, vw / config.zoomRef));
    const heroW = config.colWidth * 2 + config.gap;
    if (vw < config.heroFillBelow) {
      zoom = Math.max(0.1, Math.min(zoom, (config.heroFill * vw) / heroW));
    }
    dirty = true;
  }
  resize();
  const texScale = Math.min(
    2,
    Math.max(0.6, Math.min(window.devicePixelRatio || 1, 2) * zoom * 1.1)
  );

  const loader = new THREE.TextureLoader();
  const clips = new Map<string, ClipEntry>();
  for (const p of PROJECTS) {
    const poster = loader.load(`${p.media}-poster.jpg`, () => {
      dirty = true;
    });
    textures.add(poster);
    const clip: ClipEntry = {
      project: p,
      poster,
      video: null,
      videoTex: null,
      live: false,
      failed: false,
      users: [],
    };
    if (!reducedMotion) {
      const v = document.createElement("video");
      if (v.canPlayType("video/webm") === "") {
        clip.failed = true;
      } else {
        v.muted = true;
        v.loop = true;
        v.playsInline = true;
        v.preload = "metadata";
        v.setAttribute("muted", "");
        v.setAttribute("playsinline", "");
        const s = document.createElement("source");
        s.src = `${p.media}.webm`;
        s.type = "video/webm";
        v.appendChild(s);

        clip.video = v;
        clip.videoTex = new THREE.VideoTexture(v);
        clip.videoTex.minFilter = THREE.LinearFilter;
        clip.videoTex.generateMipmaps = false;
        textures.add(clip.videoTex);

        const onPlaying = () => {
          clip.live = true;
          if (clip.videoTex) {
            for (const t of clip.users) t.u.uMap.value = clip.videoTex;
            dirty = true;
          }
        };
        const onErr = () => {
          clip.failed = true;
          clip.live = false;
          for (const t of clip.users) t.u.uMap.value = clip.poster;
          dirty = true;
        };
        v.addEventListener("playing", onPlaying);
        v.addEventListener("error", onErr);
        s.addEventListener("error", onErr);
        cleanups.push(() => {
          v.removeEventListener("playing", onPlaying);
          v.removeEventListener("error", onErr);
          s.removeEventListener("error", onErr);
        });
      }
    }
    clips.set(p.id, clip);
  }

  function canvasTile(
    w: number,
    h: number,
    draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void
  ) {
    const c = document.createElement("canvas");
    c.width = Math.round(w * texScale);
    c.height = Math.round(h * texScale);
    const ctx = c.getContext("2d")!;
    ctx.scale(texScale, texScale);
    draw(ctx, w, h);
    const tex = new THREE.CanvasTexture(c);
    tex.anisotropy = 4;
    textures.add(tex);
    const redraw = () => {
      ctx.setTransform(texScale, 0, 0, texScale, 0, 0);
      ctx.clearRect(0, 0, w, h);
      draw(ctx, w, h);
      tex.needsUpdate = true;
    };
    return { tex, redraw, ctx };
  }

  const fnt = (weight: number, size: number, fam: string) =>
    `${weight} ${size}px ${fam}`;
  function paint(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    color: string
  ) {
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, w, h);
  }

  const PAD = 32;
  const CAP_PAD = 4;
  const inkBox = (ctx: CanvasRenderingContext2D, text: string): InkBox => {
    const m = ctx.measureText(text);
    return {
      l: m.actualBoundingBoxLeft,
      r: m.actualBoundingBoxRight,
      w: m.actualBoundingBoxLeft + m.actualBoundingBoxRight,
      a: m.actualBoundingBoxAscent,
      d: m.actualBoundingBoxDescent,
    };
  };

  function fit(
    ctx: CanvasRenderingContext2D,
    text: string,
    weight: number,
    size: number,
    fam: string,
    maxW: number
  ): number {
    ctx.font = fnt(weight, size, fam);
    let tw = inkBox(ctx, text).w;
    if (tw <= maxW) return size;
    for (let k = 0; k < 4 && tw > maxW; k++) {
      size *= (maxW / tw) * 0.995;
      ctx.font = fnt(weight, size, fam);
      tw = inkBox(ctx, text).w;
    }
    return size;
  }

  function fitWords(
    ctx: CanvasRenderingContext2D,
    texts: string[],
    maxW: number
  ) {
    const widest = Math.max(
      ...texts.flatMap((t) => t.split(" ")).map((wd) => inkBox(ctx, wd).w)
    );
    if (widest > maxW) {
      ctx.font = ctx.font.replace(
        /([\d.]+)px/,
        (_, s: string) => `${((parseFloat(s) * maxW) / widest) * 0.99}px`
      );
    }
  }

  function put(
    ctx: CanvasRenderingContext2D,
    text: string,
    x: number,
    y: number,
    align: "left" | "right" | "center" = "left"
  ): PutResult {
    ctx.textAlign = "left";
    const b = inkBox(ctx, text);
    const dx =
      align === "left" ? b.l : align === "right" ? -b.r : (b.l - b.r) / 2;
    ctx.fillText(text, x + dx, y);
    return { ...b, x0: x + dx - b.l, x1: x + dx + b.r };
  }

  function stack(
    ctx: CanvasRenderingContext2D,
    lines: StackLine[],
    x: number,
    maxW: number,
    h: number
  ): PutResult & { y: number } {
    for (const l of lines) {
      fit(ctx, l.text, l.weight, l.size, l.fam, l.maxW ?? maxW);
      l.font = ctx.font;
      l.b = inkBox(ctx, l.text);
    }
    const lift = Math.max(
      0,
      ...lines.map((l) => l.y + (l.b?.d ?? 0) - (h - PAD))
    );
    let last: (PutResult & { y: number }) | undefined;
    for (const l of lines) {
      if (l.font) ctx.font = l.font;
      ctx.fillStyle = l.color;
      last = { ...put(ctx, l.text, x, l.y - lift), y: l.y - lift };
    }
    return last!;
  }

  const spacing = (ctx: CanvasRenderingContext2D, px: number) => {
    if ("letterSpacing" in ctx) {
      (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${px}px`;
    }
  };

  function mono(
    ctx: CanvasRenderingContext2D,
    text: string,
    x: number,
    y: number,
    color: string,
    align: "left" | "right" | "center" = "left",
    size = 13,
    maxW = Infinity,
    weight = 400,
    trackEm = 0.08
  ): PutResult {
    const t = text.toUpperCase();
    ctx.fillStyle = color;
    ctx.textBaseline = "alphabetic";
    spacing(ctx, size * trackEm);
    fit(ctx, t, weight, size, F.mono, maxW);
    const b = put(ctx, t, x, y, align);
    spacing(ctx, 0);
    return b;
  }

  function wrap(
    ctx: CanvasRenderingContext2D,
    text: string,
    x: number,
    y: number,
    maxW: number,
    lh: number
  ): number {
    const words = text.split(" ");
    let line = "";
    for (const word of words) {
      const test = line ? `${line} ${word}` : word;
      if (inkBox(ctx, test).w > maxW && line) {
        put(ctx, line, x, y);
        line = word;
        y += lh;
      } else {
        line = test;
      }
    }
    if (line) put(ctx, line, x, y);
    return y + lh;
  }

  const clock = new Intl.DateTimeFormat("en-GB", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

  const DRAW = {
    intro(ctx: CanvasRenderingContext2D, w: number, h: number) {
      paint(ctx, w, h, P.ink2);
      mono(ctx, T("intro.kicker"), PAD, 48, P.muted, "left", 13, w - 2 * PAD, 400, 0.08);
      ctx.font = fnt(700, 32, F.sans);
      ctx.fillStyle = P.paper;
      spacing(ctx, -32 * 0.03);
      fitWords(ctx, [T("intro.body")], w - 2 * PAD);
      const y = wrap(ctx, T("intro.body"), PAD, 112, w - 2 * PAD, 36);
      ctx.font = fnt(700, 32, F.sans);
      ctx.fillStyle = P.signal;
      fitWords(ctx, [T("intro.accent")], w - 2 * PAD);
      wrap(ctx, T("intro.accent"), PAD, y + 16, w - 2 * PAD, 36);
      spacing(ctx, 0);
      mono(
        ctx,
        T("intro.foot"),
        PAD,
        h - 32,
        P.muted,
        "left",
        12,
        w - 2 * PAD,
        400,
        0.08
      );
    },
    svcHead(ctx: CanvasRenderingContext2D, w: number, h: number) {
      paint(ctx, w, h, P.signal);
      mono(
        ctx,
        T("services.kicker"),
        PAD,
        48,
        P.ink,
        "left",
        13,
        w - 2 * PAD,
        400,
        0.08
      );
      spacing(ctx, -60 * 0.05);
      stack(
        ctx,
        [
          {
            text: T("services.title"),
            weight: 700,
            size: 60,
            fam: F.sans,
            y: h - 32,
            color: P.ink,
          },
        ],
        PAD,
        w - 2 * PAD,
        h
      );
      spacing(ctx, 0);
    },
    service(
      ctx: CanvasRenderingContext2D,
      w: number,
      h: number,
      s: ServiceItem
    ) {
      const dark = s.n === "02" || s.n === "03";
      const bg = dark ? P.ink2 : P.paper;
      const ink = dark ? P.paper : P.ink;
      paint(ctx, w, h, bg);
      mono(
        ctx,
        T("services.index", { n: s.n }),
        PAD,
        48,
        dark ? P.muted : P.mutedPaper,
        "left",
        13,
        w - 2 * PAD,
        400,
        0.08
      );
      ctx.fillStyle = ink;
      spacing(ctx, -68 * 0.05);
      fit(ctx, svcName(s), 700, 68, F.sans, w - 2 * PAD);
      put(ctx, svcName(s), PAD, 144);
      spacing(ctx, 0);
      const indent = 32;
      ctx.font = fnt(400, 24, F.sans);
      fitWords(ctx, svcItems(s), w - 2 * PAD - indent);
      let y = 224;
      for (const item of svcItems(s)) {
        ctx.fillStyle = P.signal;
        put(ctx, "—", PAD, y);
        ctx.fillStyle = ink;
        y = wrap(ctx, item, PAD + indent, y, w - 2 * PAD - indent, 34) + 16;
      }
      spacing(ctx, 0);
    },
    workHead(ctx: CanvasRenderingContext2D, w: number, h: number) {
      paint(ctx, w, h, P.ink2);
      mono(ctx, T("work.kicker"), PAD, 48, P.muted, "left", 13, w - 2 * PAD, 400, 0.08);
      spacing(ctx, -54 * 0.05);
      stack(
        ctx,
        [
          {
            text: T("work.line1"),
            weight: 700,
            size: 54,
            fam: F.sans,
            y: h - 88,
            color: P.paper,
          },
          {
            text: T("work.line2"),
            weight: 700,
            size: 54,
            fam: F.sans,
            y: h - 32,
            color: P.signal,
          },
        ],
        PAD,
        w - 2 * PAD,
        h
      );
      spacing(ctx, 0);
    },
    caption(
      ctx: CanvasRenderingContext2D,
      w: number,
      h: number,
      p: ProjectItem,
      hot = false
    ) {
      paint(ctx, w, h, P.ink);
      const i = PROJECTS.indexOf(p) + 1;
      mono(ctx, pad2(i), CAP_PAD, 38, P.signal, "left", 13, Infinity, 400, 0.08);
      const year = mono(
        ctx,
        T("caption.year", { year: p.year }),
        w - CAP_PAD,
        38,
        hot ? P.signal : P.muted,
        "right",
        13,
        Infinity,
        400,
        0.08
      );
      ctx.fillStyle = hot ? P.hot : P.paper;
      spacing(ctx, -24 * 0.03);
      fit(ctx, p.title, 700, 24, F.sans, year.x0 - 16 - 48);
      const b = put(ctx, p.title, 48, 40);
      spacing(ctx, 0);
      if (hot) {
        ctx.fillStyle = P.signal;
        ctx.fillRect(b.x0, 48, b.w, 2);
      }
    },
    contact(ctx: CanvasRenderingContext2D, w: number, h: number) {
      const email = T("contact.email");
      paint(ctx, w, h, P.signal);
      const half = w / 2 - PAD - 24;
      mono(ctx, T("contact.kicker"), PAD, 48, P.ink, "left", 13, half, 400, 0.08);
      mono(ctx, T("contact.hint"), w - PAD, 48, P.ink, "right", 13, half, 400, 0.08);
      ctx.fillStyle = P.ink;
      spacing(ctx, -72 * 0.05);
      fit(ctx, T("contact.line1"), 700, 72, F.sans, w - 2 * PAD);
      put(ctx, T("contact.line1"), PAD, 160);
      fit(ctx, T("contact.line2"), 700, 72, F.sans, w - 2 * PAD);
      put(ctx, T("contact.line2"), PAD, 232);
      spacing(ctx, -52 * 0.05);
      const b = stack(
        ctx,
        [
          {
            text: email,
            weight: 700,
            size: 52,
            fam: F.sans,
            y: Math.min(h - 48, h - PAD - 16),
            color: P.ink,
          },
        ],
        PAD,
        w - 2 * PAD,
        h
      );
      ctx.fillRect(b.x0, b.y + 12, b.w, 4);
      spacing(ctx, 0);
    },
    email(ctx: CanvasRenderingContext2D, w: number, h: number) {
      const email = T("contact.email");
      paint(ctx, w, h, P.paper);
      const arrow = mono(ctx, "↗", w - PAD, 48, P.signal, "right", 18, Infinity, 400, 0);
      mono(
        ctx,
        T("email.kicker"),
        PAD,
        48,
        P.mutedPaper,
        "left",
        13,
        arrow.x0 - 24 - PAD,
        400,
        0.08
      );
      spacing(ctx, -32 * 0.03);
      stack(
        ctx,
        [
          {
            text: email,
            weight: 700,
            size: 32,
            fam: F.sans,
            y: h - 32,
            color: P.ink,
          },
        ],
        PAD,
        w - 2 * PAD,
        h
      );
      spacing(ctx, 0);
    },
    clock(ctx: CanvasRenderingContext2D, w: number, h: number) {
      paint(ctx, w, h, P.ink2);
      const r = 6;
      const dotX = w - PAD - r;
      mono(
        ctx,
        T("clock.label"),
        PAD,
        48,
        P.muted,
        "left",
        13,
        dotX - r - 24 - PAD,
        400,
        0.08
      );
      spacing(ctx, -96 * 0.05);
      stack(
        ctx,
        [
          {
            text: clock.format(new Date()),
            weight: 700,
            size: 96,
            fam: F.sans,
            y: h - 32,
            color: P.paper,
          },
        ],
        PAD,
        w - 2 * PAD,
        h
      );
      spacing(ctx, 0);
      ctx.fillStyle = P.signal;
      ctx.beginPath();
      ctx.arc(dotX, 44, r, 0, Math.PI * 2);
      ctx.fill();
    },
    filler(ctx: CanvasRenderingContext2D, w: number, h: number, n: number) {
      const v = n % 5;
      if (v === 0) {
        paint(ctx, w, h, P.ink);
        const lw = 1.5;
        const i = lw;
        ctx.strokeStyle = alpha(P.paper, 0.22);
        ctx.lineWidth = lw;
        ctx.beginPath();
        if (typeof ctx.roundRect === "function") {
          ctx.roundRect(
            i,
            i,
            w - 2 * i,
            h - 2 * i,
            Math.max(0, config.radius - i)
          );
        } else {
          ctx.rect(i, i, w - 2 * i, h - 2 * i);
        }
        ctx.stroke();
        ctx.fillStyle = P.paper;
        const fSize = Math.min(72, h * 0.36);
        spacing(ctx, -fSize * 0.045);
        fit(ctx, T("filler.lookAgain"), 700, fSize, F.sans, w - 2 * PAD);
        put(ctx, T("filler.lookAgain"), w / 2, h / 2 + 24, "center");
        spacing(ctx, 0);
      } else if (v === 1) {
        paint(ctx, w, h, P.signal);
        if (symbolArt) {
          const { img, aspect } = symbolArt;
          let dh = Math.min(h * 0.6, h - 2 * PAD);
          let dw = dh * aspect;
          if (dw > Math.min(w * 0.7, w - 2 * PAD)) {
            dw = Math.min(w * 0.7, w - 2 * PAD);
            dh = dw / aspect;
          }
          ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
        }
      } else if (v === 2) {
        paint(ctx, w, h, P.ink2);
        const words = SERVICES.map(svcName);
        const lh = Math.min(52, (h - 2 * PAD) / 4);
        spacing(ctx, -lh * 0.045);
        words.forEach((wd, i) => {
          fit(ctx, wd, 700, lh * 0.88, F.sans, w - 2 * PAD);
          ctx.fillStyle = i === n % 4 ? P.paper : alpha(P.paper, 0.22);
          put(ctx, wd, PAD, h / 2 - lh * 1.5 + lh * i + lh * 0.32);
        });
        spacing(ctx, 0);
      } else if (v === 3) {
        paint(ctx, w, h, P.paper);
        const eSize = Math.min(56, h * 0.34);
        spacing(ctx, -eSize * 0.05);
        stack(
          ctx,
          [
            {
              text: T("filler.everyAngle"),
              weight: 700,
              size: eSize,
              fam: F.sans,
              y: h - 32,
              color: P.ink,
            },
          ],
          PAD,
          w - 2 * PAD,
          h
        );
        spacing(ctx, 0);
        mono(
          ctx,
          T("filler.everyAngleKicker"),
          PAD,
          48,
          P.mutedPaper,
          "left",
          13,
          w - 2 * PAD,
          400,
          0.08
        );
      } else {
        paint(ctx, w, h, P.paper);
        const arrows = ["↖", "↑", "↗", "←", "", "→", "↙", "↓", "↘"];
        const step = Math.min(w, h - 40) / 4.2;
        ctx.font = fnt(400, step * 0.62, F.sans);
        ctx.textBaseline = "middle";
        arrows.forEach((a, i) => {
          ctx.fillStyle = P.ink;
          put(
            ctx,
            a,
            w / 2 + ((i % 3) - 1) * step,
            h / 2 + 8 + (Math.floor(i / 3) - 1) * step,
            "center"
          );
        });
        ctx.fillStyle = P.signal;
        ctx.beginPath();
        ctx.arc(w / 2, h / 2 + 8, step * 0.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.textBaseline = "alphabetic";
        mono(
          ctx,
          T("filler.noEdges"),
          PAD,
          48,
          P.mutedPaper,
          "left",
          13,
          w - 2 * PAD,
          400,
          0.08
        );
      }
    },
  };

  const C = config.colWidth;
  const G = config.gap;
  const C2 = C * 2 + G;
  const proj = (id: string) => PROJECTS.find((p) => p.id === id)!;

  const videoUnit = (id: string, cols: number): LayoutUnit => {
    const p = proj(id);
    const w = cols === 2 ? C2 : C;
    const vh2 = Math.round(w / p.aspect);
    return {
      cols,
      items: [
        { kind: "video", project: p, x: 0, y: 0, w, h: vh2 },
        { kind: "caption", project: p, x: 0, y: vh2 + 8, w, h: 58 },
      ],
    };
  };

  const one = (
    kind: TileKind,
    h: number,
    cols = 1,
    data?: ServiceItem | number
  ): LayoutUnit => ({
    cols,
    items: [{ kind, x: 0, y: 0, w: cols === 2 ? C2 : C, h, data }],
  });

  const svcBlock: LayoutUnit = {
    cols: 2,
    anchor: "services",
    items: [
      { kind: "svcHead", x: 0, y: 0, w: C, h: 240 },
      { kind: "service", data: SERVICES[0], x: 0, y: 240 + G, w: C, h: 430 },
      {
        kind: "service",
        data: SERVICES[2],
        x: 0,
        y: 670 + G * 2,
        w: C,
        h: 430,
      },
      { kind: "service", data: SERVICES[1], x: C + G, y: 0, w: C, h: 600 },
      {
        kind: "service",
        data: SERVICES[3],
        x: C + G,
        y: 600 + G,
        w: C,
        h: 500 + G,
      },
    ],
  };

  const pin = (u: LayoutUnit, col: number): LayoutUnit => ({ ...u, col });
  const units: LayoutUnit[] = [
    pin({ ...one("hero", 600, 2), anchor: "hero" }, 0),
    pin(one("intro", 557), 2),
    pin(videoUnit("awaken-bakery", 2), 3),
    pin(one("clock", 230), 5),
    pin(videoUnit("vivahype", 1), 6),
    pin(videoUnit("iron-physique", 2), 0),
    svcBlock,
    { ...one("workHead", 291), anchor: "work" },
    { ...one("contact", 440, 2), anchor: "contact" },
    videoUnit("frogtape", 2),
    videoUnit("vivahype", 1),
    videoUnit("awaken-bakery", 1),
    videoUnit("iron-physique", 1),
    one("email", 200),
    videoUnit("frogtape", 1),
    videoUnit("awaken-bakery", 2),
    videoUnit("iron-physique", 2),
    videoUnit("frogtape", 1),
  ];

  function pack(): PlacedTile[] {
    const n = config.columns;
    const heights = new Array<number>(n).fill(0);
    const placed: PlacedTile[] = [];
    const holes: Array<{ c: number; y: number; h: number }> = [];
    for (const u of units) {
      const uh = Math.max(...u.items.map((i) => i.y + i.h)) + G;
      const yAt = (c: number) =>
        u.cols === 2 ? Math.max(heights[c], heights[(c + 1) % n]) : heights[c];
      let best = 0;
      let bestY = Infinity;
      if (u.col !== undefined) {
        best = u.col % n;
        bestY = yAt(best);
      } else {
        for (let c = 0; c < n; c++) {
          const y = yAt(c);
          if (y < bestY - 1) {
            bestY = y;
            best = c;
          }
        }
      }
      for (let k = 0; k < u.cols; k++) {
        const c = (best + k) % n;
        if (bestY - heights[c] >= 140 + G) {
          holes.push({ c, y: heights[c], h: bestY - heights[c] - G });
        }
        heights[c] = bestY + uh;
      }
      for (const it of u.items) {
        placed.push({
          ...it,
          x: best * (C + G) + it.x,
          y: bestY + it.y,
          anchor: u.anchor,
        });
      }
    }
    H = Math.max(...heights);
    W = n * (C + G);
    for (let c = 0; c < n; c++) {
      const rest = H - heights[c] - G;
      if (rest >= 140) holes.push({ c, y: heights[c], h: rest });
    }
    let f = 0;
    for (const hole of holes) {
      placed.push({
        kind: "filler",
        data: f++,
        x: hole.c * (C + G),
        y: hole.y,
        w: C,
        h: hole.h,
      });
    }
    return placed;
  }

  let heroTile: TileRuntime | null = null;
  let clockTile: (() => void) | null = null;
  let lastClock = "";
  let revealTween: gsap.core.Tween | null = null;

  const heroIntroPlaceholder = new THREE.DataTexture(
    new Uint8Array([20, 20, 20, 255]),
    1,
    1
  );
  heroIntroPlaceholder.needsUpdate = true;
  textures.add(heroIntroPlaceholder);

  const heroIntro: {
    video: HTMLVideoElement | null;
    videoTex: THREE.VideoTexture | null;
    stillTex: THREE.Texture | null;
    frozenTex: THREE.Texture | null;
    active: boolean;
    live: boolean;
    ended: boolean;
  } = {
    video: null,
    videoTex: null,
    stillTex: null,
    frozenTex: null,
    active: false,
    live: false,
    ended: true,
  };

  if (kit.logo?.heroIntroStill) {
    const sTex = loader.load(
      kit.logo.heroIntroStill,
      () => {
        dirty = true;
      },
      undefined,
      () => {
        heroIntro.stillTex = null;
        textures.delete(sTex);
        sTex.dispose();
        dirty = true;
      }
    );
    sTex.minFilter = THREE.LinearFilter;
    sTex.anisotropy = 4;
    textures.add(sTex);
    heroIntro.stillTex = sTex;
  }

  function releaseHeroVideo() {
    const v = heroIntro.video;
    if (v) {
      v.pause();
      v.removeAttribute("src");
      v.load();
      heroIntro.video = null;
    }
    if (heroIntro.videoTex) {
      textures.delete(heroIntro.videoTex);
      heroIntro.videoTex.dispose();
      heroIntro.videoTex = null;
    }
  }

  function captureHeroLastFrame(): THREE.Texture | null {
    const v = heroIntro.video;
    if (v && v.videoWidth > 0 && v.videoHeight > 0 && v.readyState >= 2) {
      try {
        const c = document.createElement("canvas");
        c.width = v.videoWidth;
        c.height = v.videoHeight;
        const cctx = c.getContext("2d");
        if (cctx) {
          cctx.drawImage(v, 0, 0, c.width, c.height);
          const tex = new THREE.CanvasTexture(c);
          tex.minFilter = THREE.LinearFilter;
          tex.anisotropy = 4;
          tex.generateMipmaps = false;
          tex.needsUpdate = true;
          textures.add(tex);
          return tex;
        }
      } catch {}
    }
    return heroIntro.stillTex;
  }

  let detachIntroRetry: (() => void) | null = null;

  function freezeHeroIntro(useStillFallback = false) {
    if (heroIntro.ended && !heroIntro.active) return;
    heroIntro.ended = true;
    heroIntro.active = false;
    detachIntroRetry?.();
    detachIntroRetry = null;

    const v = heroIntro.video;
    const aspect =
      !useStillFallback && v && v.videoWidth > 0 && v.videoHeight > 0
        ? v.videoWidth / v.videoHeight
        : 16 / 9;
    const frozen = useStillFallback
      ? heroIntro.stillTex
      : captureHeroLastFrame() ?? heroIntro.stillTex;
    releaseHeroVideo();

    if (frozen) {
      heroIntro.frozenTex = frozen;
      if (heroTile) {
        heroTile.u.uAspect.value = aspect;
        heroTile.u.uMap.value = frozen;
        dirty = true;
      }
    }
  }

  if (kit.logo?.heroIntroVideo && !reducedMotion) {
    const v = document.createElement("video");
    v.muted = true;
    v.loop = false;
    v.playsInline = true;
    v.preload = "auto";
    v.setAttribute("muted", "");
    v.setAttribute("playsinline", "");
    v.src = kit.logo.heroIntroVideo;
    v.load();

    const vTex = new THREE.VideoTexture(v);
    vTex.minFilter = THREE.LinearFilter;
    vTex.generateMipmaps = false;
    textures.add(vTex);

    heroIntro.video = v;
    heroIntro.videoTex = vTex;
    heroIntro.active = true;
    heroIntro.ended = false;

    const onFrameReady = () => {
      if (destroyed || heroIntro.ended) return;
      heroIntro.live = true;
      if (heroTile && heroIntro.videoTex) {
        if (v.videoWidth > 0 && v.videoHeight > 0) {
          heroTile.u.uAspect.value = v.videoWidth / v.videoHeight;
        }
        heroTile.u.uMap.value = heroIntro.videoTex;
        dirty = true;
      }
    };
    const onEnded = () => freezeHeroIntro(false);
    const onError = () => freezeHeroIntro(true);

    v.addEventListener("loadeddata", onFrameReady);
    v.addEventListener("playing", onFrameReady);
    v.addEventListener("ended", onEnded);
    v.addEventListener("error", onError);
    cleanups.push(() => {
      v.removeEventListener("loadeddata", onFrameReady);
      v.removeEventListener("playing", onFrameReady);
      v.removeEventListener("ended", onEnded);
      v.removeEventListener("error", onError);
    });
  }

  function startHeroIntro() {
    const v = heroIntro.video;
    if (!v || !heroIntro.active || heroIntro.ended) return;
    try {
      v.currentTime = 0;
    } catch {}
    if (v.readyState >= 2 && heroTile && heroIntro.videoTex) {
      heroIntro.live = true;
      if (v.videoWidth > 0 && v.videoHeight > 0) {
        heroTile.u.uAspect.value = v.videoWidth / v.videoHeight;
      }
      heroTile.u.uMap.value = heroIntro.videoTex;
    }
    v.play().catch(() => {
      if (destroyed || heroIntro.ended) return;
      const retry = () => {
        detachIntroRetry?.();
        detachIntroRetry = null;
        if (!destroyed && heroIntro.active && !heroIntro.ended) {
          v.play().catch(() => freezeHeroIntro(true));
        }
      };
      detachIntroRetry = () => {
        window.removeEventListener("pointerup", retry);
        window.removeEventListener("keydown", retry);
      };
      window.addEventListener("pointerup", retry);
      window.addEventListener("keydown", retry);
      cleanups.push(() => detachIntroRetry?.());
    });
  }

  function drawSpec(
    spec: PlacedTile,
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number
  ) {
    switch (spec.kind) {
      case "intro":
        DRAW.intro(ctx, w, h);
        break;
      case "svcHead":
        DRAW.svcHead(ctx, w, h);
        break;
      case "service":
        DRAW.service(ctx, w, h, spec.data as ServiceItem);
        break;
      case "workHead":
        DRAW.workHead(ctx, w, h);
        break;
      case "caption":
        DRAW.caption(ctx, w, h, spec.project!, false);
        break;
      case "contact":
        DRAW.contact(ctx, w, h);
        break;
      case "email":
        DRAW.email(ctx, w, h);
        break;
      case "clock":
        DRAW.clock(ctx, w, h);
        break;
      case "filler":
        DRAW.filler(ctx, w, h, spec.data as number);
        break;
    }
  }

  function build() {
    if (destroyed) return;
    for (const spec of pack()) {
      let map: THREE.Texture;
      let map2: THREE.Texture | null = null;
      let aspect = spec.w / spec.h;
      let redraw: (() => void) | null = null;

      if (spec.kind === "hero") {
        map = heroIntro.active
          ? heroIntro.live && heroIntro.videoTex
            ? heroIntro.videoTex
            : heroIntroPlaceholder
          : heroIntro.frozenTex ?? heroIntro.stillTex ?? heroIntroPlaceholder;
        aspect = 16 / 9;
      } else if (spec.kind === "video") {
        const clip = clips.get(spec.project!.id)!;
        map = clip.live && clip.videoTex ? clip.videoTex : clip.poster;
        aspect = spec.project!.aspect;
      } else {
        const t = canvasTile(spec.w, spec.h, (ctx, w, h) =>
          drawSpec(spec, ctx, w, h)
        );
        map = t.tex;
        redraw = t.redraw;
        if (spec.kind === "caption") {
          map2 = canvasTile(spec.w, spec.h, (ctx, w, h) =>
            DRAW.caption(ctx, w, h, spec.project!, true)
          ).tex;
        }
      }

      const own: TileUniforms = {
        uMap: { value: map },
        uSize: { value: new THREE.Vector2(spec.w, spec.h) },
        uAspect: { value: aspect },
        uHover: { value: 0 },
        uReveal: { value: reducedMotion ? 1 : 0 },
        uZoom: { value: spec.kind === "video" ? 1 : 0 },
        uMap2: { value: map2 ?? map },
        uAlt: { value: map2 ? 1 : 0 },
      };

      const tile: TileRuntime = {
        ...spec,
        cx: spec.x + spec.w / 2,
        cy: spec.y + spec.h / 2,
        meshes: [],
        copies: [],
        u: own,
        hover: 0,
        pulse: 0,
        onScreen: false,
      };
      tiles.push(tile);
      if (spec.kind === "video") clips.get(spec.project!.id)!.users.push(tile);
      if (spec.kind === "clock") {
        clockTile = redraw;
        lastClock = clock.format(new Date());
      }
    }

    const hero = (heroTile = tiles.find((t) => t.kind === "hero") ?? null);
    if (hero) {
      cam.x = prev.x = hero.cx;
      cam.y = prev.y = hero.cy;
      if (!reducedMotion) {
        const delayOf = (t: TileRuntime) =>
          0.15 + Math.hypot(t.cx - hero.cx, t.cy - hero.cy) / 2600;
        revealTween = gsap.to(
          tiles.map((t) => t.u.uReveal),
          {
            value: 1,
            duration: 0.9,
            ease: "power2.out",
            delay: (i: number) => delayOf(tiles[i]),
          }
        );
      }
      startHeroIntro();
    }
    dirty = true;
  }

  Promise.all([loadFonts(), loadArt()]).then(build);

  function makeMesh(tile: TileRuntime) {
    const material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      side: THREE.FrontSide,
      uniforms: {
        ...tile.u,
        uOffset: { value: new THREE.Vector2() },
        ...shared,
      },
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    scene.add(mesh);
    tile.meshes.push(mesh);
    return mesh;
  }

  const wrapD = (d: number, size: number) => d - size * Math.round(d / size);
  const viewW = () => vw / zoomEff;
  const viewH = () => vh / zoomEff;

  function tileAt(sx: number, sy: number): TileRuntime | null {
    const wx = (sx - vw / 2) / zoomEff;
    const wy = (sy - vh / 2) / zoomEff;
    for (const t of tiles) {
      for (const [x, y] of t.copies) {
        if (Math.abs(wx - x) < t.w / 2 && Math.abs(wy - y) < t.h / 2) return t;
      }
    }
    return null;
  }

  const isLink = (t: TileRuntime | null): t is TileRuntime =>
    !!t && (!!t.project || t.kind === "contact" || t.kind === "email");

  const diag = () => Math.max(1, Math.hypot(vw, vh) / Math.max(0.1, zoom));
  let lastHeading: number | null = null;

  function flyTo(tile: FlyTarget | null | undefined, alignTop = false): number {
    if (!tile) return 0;
    const tx = tile.at
      ? tile.at[0]
      : cam.x + wrapD((tile.cx ?? 0) - cam.x, W);
    let ty = tile.at ? tile.at[1] : cam.y + wrapD((tile.cy ?? 0) - cam.y, H);
    if (alignTop && tile.y !== undefined) {
      const top = cam.y + wrapD(tile.y - cam.y, H);
      ty = Math.min(ty, top + viewH() / 2 - 90 / zoom);
    }
    vel.x = vel.y = 0;
    lastInput = now;
    const dist = Math.hypot(tx - cam.x, ty - cam.y);
    if (dist > 1) lastHeading = Math.atan2(ty - cam.y, tx - cam.x);
    if (reducedMotion) {
      cam.x = prev.x = tx;
      cam.y = prev.y = ty;
      dirty = true;
      sound.sweep(0.5);
      return 0;
    }
    const d = Math.min(
      config.flyMaxDuration,
      config.flyDuration * Math.max(1, Math.sqrt(dist / diag()))
    );
    flight?.kill();
    flight = gsap.to(cam, {
      x: tx,
      y: ty,
      duration: d,
      ease: "power2.inOut",
      onComplete: () => {
        flight = null;
      },
    });
    sound.sweep(d);
    return d;
  }

  const angDiff = (a: number, b: number) =>
    Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

  function workTarget(list: TileRuntime[]) {
    if (!list.length) return null;
    const D = diag();
    const lo = config.workMinDist * D;
    const hi = config.workMaxDist * D;
    const mid = (lo + hi) / 2;
    const cands: Array<{
      t: TileRuntime;
      x: number;
      y: number;
      d: number;
      a: number;
    }> = [];
    for (const t of list) {
      const bx = wrapD(t.cx - cam.x, W);
      const by = wrapD(t.cy - cam.y, H);
      for (let kx = -2; kx <= 2; kx++) {
        for (let ky = -2; ky <= 2; ky++) {
          const x = bx + kx * W;
          const y = by + ky * H;
          const d = Math.hypot(x, y);
          if (d > 1) cands.push({ t, x, y, d, a: Math.atan2(y, x) });
        }
      }
    }
    const turn = (config.workTurn * Math.PI) / 180;
    const want = lastHeading === null ? null : lastHeading + 2.39996;
    const inBand = (c: (typeof cands)[number]) => c.d >= lo && c.d <= hi;
    const turns = (c: (typeof cands)[number]) =>
      lastHeading === null || angDiff(c.a, lastHeading) >= turn;
    const off = (c: (typeof cands)[number]) =>
      (want === null ? 0 : angDiff(c.a, want) / Math.PI) +
      (Math.abs(c.d - mid) / D) * 0.35;
    const best = (
      pool: typeof cands,
      score: (c: (typeof cands)[number]) => number
    ) =>
      pool.reduce<(typeof cands)[number] | null>(
        (b, c) => (!b || score(c) < score(b) ? c : b),
        null
      );
    return (
      best(
        cands.filter((c) => inBand(c) && turns(c)),
        off
      ) ??
      best(cands.filter(inBand), (c) => -angDiff(c.a, lastHeading ?? 0)) ??
      best(cands, (c) => Math.abs(c.d - mid))
    );
  }

  const anchors = (name: string) => tiles.filter((t) => t.anchor === name);
  const nearest = (list: TileRuntime[]) =>
    list.reduce<{ t: TileRuntime; d: number } | null>((best, t) => {
      const d = Math.hypot(wrapD(t.cx - cam.x, W), wrapD(t.cy - cam.y, H));
      return !best || d < best.d ? { t, d } : best;
    }, null)?.t;

  let workIndex = 0;

  function fly(name: string) {
    if (!tiles.length) return;
    contactCall?.kill();
    contactCall = null;
    if (name === "work") {
      const p = PROJECTS[workIndex];
      workCount.textContent = `${pad2(workIndex + 1)}/${pad2(PROJECTS.length)}`;
      workIndex = (workIndex + 1) % PROJECTS.length;
      const wide = tiles.filter(
        (x) => x.kind === "video" && x.project === p && x.w > C
      );
      const list = wide.length
        ? wide
        : tiles.filter((x) => x.kind === "video" && x.project === p);
      const c = workTarget(list);
      if (c) flyTo({ at: [cam.x + c.x, cam.y + c.y] });
      for (const x of tiles) {
        if (x.project === p && x.kind === "video") x.pulse = 1.8;
      }
      return;
    }
    if (name === "services") {
      const head = tiles.find((t) => t.kind === "svcHead");
      if (head) {
        flyTo({ cx: head.x + C + G / 2, cy: head.y + 550, y: head.y }, true);
      }
      return;
    }
    const d = flyTo(nearest(anchors(name)));
    if (name === "contact") {
      contactCall = gsap.delayedCall(d * 0.7, openContact);
    }
  }

  let sheetOpen = false;
  let lastFocus: Element | null = null;
  let sheetTl: gsap.core.Timeline | null = null;
  let titleSplit: SplitText | null = null;
  let copyTl: gsap.core.Timeline | null = null;
  let sheetOpenedAt = 0;

  const sheetPanel = sheet.querySelector<HTMLElement>(".sheet__panel")!;
  const sheetBackdrop = sheet.querySelector<HTMLElement>(".sheet__backdrop")!;
  const phoneMq = matchMedia("(max-width: 640px)");
  const offstage = () =>
    phoneMq.matches
      ? { xPercent: 0, x: 0, yPercent: 100, y: 16 }
      : { xPercent: 100, x: 24, yPercent: 0, y: 0 };
  const onstage = { xPercent: 0, x: 0, yPercent: 0, y: 0 };
  const sheetDur = reducedMotion ? 0 : 0.65;
  gsap.set(sheetPanel, offstage());
  gsap.set(sheetBackdrop, { opacity: 0 });

  function releaseSheetMedia() {
    const v = sheetBody.querySelector("video");
    if (v) {
      v.pause();
      v.removeAttribute("src");
      v.replaceChildren();
      v.load();
    }
  }

  function revealSheetContent(tl: gsap.core.Timeline) {
    titleSplit?.revert();
    titleSplit = null;
    if (reducedMotion) return;
    const h2 = sheetBody.querySelector("h2");
    const rest = sheetBody.querySelectorAll(
      ".sheet__media, .sheet__kicker, .sheet__desc, dl, .sheet__cta, .sheet__mail, .copy, .sheet__small, .sheet__privacy"
    );
    if (h2) {
      titleSplit = SplitText.create(h2, { type: "lines", mask: "lines" });
      const split = titleSplit;
      tl.from(
        split.lines,
        { yPercent: 105, duration: 0.8, ease: "maiacoelho", stagger: 0.07 },
        0.18
      ).add(() => {
        if (titleSplit === split) {
          split.revert();
          titleSplit = null;
        }
      });
    }
    tl.from(
      rest,
      {
        autoAlpha: 0,
        y: 18,
        duration: 0.6,
        ease: "power2.out",
        stagger: 0.04,
        clearProps: "opacity,visibility,transform",
      },
      0.24
    );
  }

  function openSheet(html: string, cls?: string) {
    contactCall?.kill();
    contactCall = null;
    titleSplit?.revert();
    titleSplit = null;
    releaseSheetMedia();
    if (!sheetOpen) {
      lastFocus = document.activeElement;
      sound.swoosh(true);
    }
    sheetBody.innerHTML = html;
    sheet.classList.toggle("sheet--contact", cls === "contact");
    if (!sheetOpen && !sheetTl?.isActive()) gsap.set(sheetPanel, offstage());
    sheetTl?.kill();
    sheetTl = gsap
      .timeline()
      .set(sheet, { visibility: "visible" })
      .to(sheetBackdrop, { opacity: 1, duration: 0.45, ease: "none" }, 0)
      .to(
        sheetPanel,
        { ...onstage, duration: sheetDur, ease: "maiacoelho" },
        0
      );
    revealSheetContent(sheetTl);
    sheet.classList.add("is-open");
    sheet.setAttribute("aria-hidden", "false");
    sheetOpen = true;
    sheetOpenedAt = performance.now();
    sheet
      .querySelector<HTMLElement>(".sheet__close")
      ?.focus({ preventScroll: true });
    label.classList.remove("is-on");
    for (const c of clips.values()) c.video?.pause();
    if (heroIntro.active && !heroIntro.ended) heroIntro.video?.pause();
  }

  function closeSheet() {
    if (!sheetOpen) return;
    sheetOpen = false;
    sound.swoosh(false);

    const active = document.activeElement as HTMLElement | null;
    if (active && sheet.contains(active)) {
      if (
        lastFocus instanceof HTMLElement &&
        lastFocus !== document.body &&
        !sheet.contains(lastFocus) &&
        lastFocus.isConnected
      ) {
        lastFocus.focus({ preventScroll: true });
      } else {
        active.blur();
      }
    }

    sheet.classList.remove("is-open");
    sheet.setAttribute("aria-hidden", "true");
    sheetBody.querySelector("video")?.pause();

    sheetTl?.kill();
    sheetTl = gsap
      .timeline({
        onComplete: () => {
          gsap.set(sheet, { visibility: "hidden" });
          titleSplit?.revert();
          titleSplit = null;
          releaseSheetMedia();
          sheetBody.innerHTML = "";
        },
      })
      .to(sheetBackdrop, { opacity: 0, duration: 0.45, ease: "none" }, 0)
      .to(
        sheetPanel,
        { ...offstage(), duration: sheetDur, ease: "maiacoelho" },
        0
      );

    if (heroIntro.active && !heroIntro.ended && !document.hidden) {
      heroIntro.video?.play().catch(() => {});
    }
    lastInput = now;
    dirty = true;
  }

  function projectHtml(p: ProjectItem): string {
    const i = PROJECTS.indexOf(p) + 1;
    const mediaBase = escHtml(p.media);
    const media = reducedMotion
      ? `<img src="${mediaBase}-poster.jpg" alt="" />`
      : `<video muted loop playsinline autoplay preload="metadata" poster="${mediaBase}-poster.jpg"><source src="${mediaBase}.webm" type="video/webm" /></video>`;
    const mediaClass =
      p.aspect < 1 ? "sheet__media sheet__media--portrait" : "sheet__media";
    const href = safeUrl(p.url);
    const liveRow = href
      ? `<dt>${escHtml(T("sheet.live"))}</dt><dd>${escHtml(href.replace(/^https?:\/\/|\/$/g, ""))}</dd>`
      : "";
    const cta = href
      ? `<a class="sheet__cta" href="${escHtml(href)}" target="_blank" rel="noopener noreferrer">${escHtml(T("sheet.cta"))} <span aria-hidden="true">↗</span></a>`
      : "";
    return `
      <div class="${mediaClass}">${media}</div>
      <p class="sheet__kicker">${escHtml(T("sheet.projectKicker", { n: pad2(i), total: pad2(PROJECTS.length) }))}</p>
      <h2 id="sheet-title">${escHtml(p.title)}</h2>
      <p class="sheet__desc">${escHtml(T(`project.${p.id}.desc`))}</p>
      <dl><dt>${escHtml(T("sheet.role"))}</dt><dd>${escHtml(p.role)}</dd><dt>${escHtml(T("sheet.year"))}</dt><dd>${escHtml(p.year)}</dd>${liveRow}</dl>
      ${cta}`;
  }

  function contactHtml(): string {
    const email = escHtml(T("contact.email"));
    return `
      <p class="sheet__kicker">${escHtml(T("sheet.contactKicker"))}</p>
      <h2 id="sheet-title">${escHtml(T("sheet.contactTitle"))}</h2>
      <a class="sheet__mail" href="mailto:${email}">${email.replace("@", "@<wbr>")}</a>
      <button class="copy" type="button" data-copy><span class="copy__ink" aria-hidden="true"></span><span class="copy__label"><span>${escHtml(T("sheet.copy"))}</span><span>${escHtml(T("sheet.copied"))}</span></span></button>
      <p class="sheet__small">${escHtml(T("sheet.contactSmall"))}</p>
      <p class="sheet__privacy">${escHtml(T("privacy"))}</p>`;
  }

  function openProject(p: ProjectItem) {
    openSheet(projectHtml(p));
  }
  function openContact() {
    openSheet(contactHtml(), "contact");
  }

  function copyEmail(btn: HTMLElement) {
    const email = T("contact.email");
    const fallback = () => {
      const ta = Object.assign(document.createElement("textarea"), {
        value: email,
      });
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    };
    if (navigator.clipboard) {
      navigator.clipboard.writeText(email).catch(fallback);
    } else {
      fallback();
    }
    sound.chime();
    const [idle, done] = btn.querySelectorAll<HTMLElement>(
      ".copy__label > span"
    );
    const ink = btn.querySelector<HTMLElement>(".copy__ink");
    const dur = reducedMotion ? 0 : 0.45;
    const swap = { duration: dur, ease: "maiacoelho" };
    copyTl?.kill();
    copyTl = gsap
      .timeline()
      .add(() => btn.classList.add("is-copied"))
      .fromTo(
        ink,
        { scaleX: 0, opacity: 1 },
        { scaleX: 1, duration: reducedMotion ? 0 : 0.5, ease: "maiacoelho" },
        0
      )
      .fromTo(
        idle,
        { yPercent: 0, opacity: 1 },
        { yPercent: -120, opacity: 0, ...swap },
        0
      )
      .fromTo(
        done,
        { yPercent: 120, opacity: 0 },
        { yPercent: 0, opacity: 1, ...swap },
        0
      )
      .add(() => btn.classList.remove("is-copied"), 2.2)
      .to(ink, { opacity: 0, duration: 0.3, ease: "none" }, 2.2)
      .to(idle, { yPercent: 0, opacity: 1, ...swap }, 2.2)
      .to(done, { yPercent: 120, opacity: 0, ...swap }, 2.2);
  }

  on(sheet, "click", (e) => {
    const target = e.target as Element | null;
    if (
      target?.closest(".sheet__backdrop") &&
      performance.now() - sheetOpenedAt < 450
    ) {
      return;
    }
    if (target?.closest("[data-close]")) closeSheet();
    const btn = target?.closest<HTMLElement>("[data-copy]");
    if (btn) copyEmail(btn);
  });

  function activate(t: TileRuntime | null) {
    if (!t) return;
    if (t.project) openProject(t.project);
    else if (t.kind === "contact" || t.kind === "email") openContact();
  }

  let down: {
    id: number;
    x: number;
    y: number;
    lx: number;
    ly: number;
    t: number;
    moved: number;
  } | null = null;
  let hovered: TileRuntime | null = null;
  let ptr: { x: number; y: number } | null = null;
  const pending = { x: 0, y: 0 };
  const samples: Array<{ t: number; x: number; y: number }> = [];

  on(stage, "pointerdown", (ev) => {
    const e = ev as PointerEvent;
    if (sheetOpen || !e.isPrimary) return;
    try {
      stage.setPointerCapture(e.pointerId);
    } catch {}
    const ts = performance.now();
    down = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      lx: e.clientX,
      ly: e.clientY,
      t: ts,
      moved: 0,
    };
    samples.length = 0;
    samples.push({ t: ts, x: e.clientX, y: e.clientY });
    dragging = true;
    stopFlight();
    vel.x = vel.y = 0;
    lastInput = now;
    stage.classList.add("is-dragging");
    setHover(null);
  });

  on(stage, "pointermove", (ev) => {
    const e = ev as PointerEvent;
    if (e.pointerType === "mouse") ptr = { x: e.clientX, y: e.clientY };
    if (!down || !dragging) {
      updateHover();
      return;
    }
    if (!e.isPrimary || e.pointerId !== down.id) return;
    const dx = e.clientX - down.lx;
    const dy = e.clientY - down.ly;
    down.lx = e.clientX;
    down.ly = e.clientY;
    down.moved += Math.abs(dx) + Math.abs(dy);
    pending.x += dx;
    pending.y += dy;
    const ts = performance.now();
    samples.push({ t: ts, x: e.clientX, y: e.clientY });
    while (samples.length > 2 && ts - samples[0].t > config.flingWindow) {
      samples.shift();
    }
    lastInput = now;
  });

  function pointerVel(at: number) {
    if (samples.length < 2) return { x: 0, y: 0 };
    const a = samples[0];
    const b = samples[samples.length - 1];
    const dt = (b.t - a.t) / 1000;
    if (dt < 0.008 || at - b.t > 100) return { x: 0, y: 0 };
    return {
      x: -(b.x - a.x) / dt / zoomEff,
      y: -(b.y - a.y) / dt / zoomEff,
    };
  }

  function endDrag(ev: Event) {
    const e = ev as PointerEvent;
    if (!down || !e.isPrimary || e.pointerId !== down.id) return;
    const ts = performance.now();
    const quick = down.moved < 8 && ts - down.t < 500;
    if (!reducedMotion) {
      const v = pointerVel(ts);
      vel.x = Math.max(-6000, Math.min(6000, v.x));
      vel.y = Math.max(-6000, Math.min(6000, v.y));
    }
    down = null;
    dragging = false;
    stage.classList.remove("is-dragging");
    if (quick && e.type === "pointerup") {
      const hit = tileAt(e.clientX, e.clientY);
      if (hit) sound.tap();
      activate(hit);
    }
  }

  on(stage, "pointerup", endDrag);
  on(stage, "pointercancel", endDrag);
  on(stage, "pointerleave", () => {
    ptr = null;
    setHover(null);
  });

  let fieldMoving = false;
  const centreTile = () => {
    const t = tileAt(vw / 2, vh / 2);
    return isLink(t) ? t : null;
  };
  const canAim = matchMedia("(any-pointer: fine)").matches;
  let aimed: TileRuntime | null = null;
  const aimHtml = (t: TileRuntime) =>
    `<b>↵</b> ${escHtml(t.project ? T("aim.project", { title: t.project.title }) : T("aim.contact"))}`;
  const labelHtml = (t: TileRuntime) =>
    t.project
      ? `${escHtml(T("cursor.project", { title: t.project.title }))} <b>${escHtml(T("cursor.projectTag"))}</b>`
      : `${escHtml(T("cursor.contact"))} <b>${escHtml(T("cursor.contactTag"))}</b>`;

  function updateAim() {
    const t =
      canAim && !fieldMoving && !dragging && !sheetOpen && !hovered
        ? centreTile()
        : null;
    if (t === aimed) return;
    aimed = t;
    aimEl.classList.toggle("is-on", !!t);
    if (t) aimEl.innerHTML = aimHtml(t);
  }

  const labelX = gsap.quickTo(label, "x", { duration: 0.25, ease: "power3.out" });
  const labelY = gsap.quickTo(label, "y", { duration: 0.25, ease: "power3.out" });

  function setHover(t: TileRuntime | null, x = 0, y = 0) {
    const appearing = !!t && !hovered;
    if (t !== hovered) {
      if (t) sound.tick();
      hovered = t;
      stage.classList.toggle("is-link", !!t);
      label.classList.toggle("is-on", !!t);
      if (t) label.innerHTML = labelHtml(t);
    }
    if (!t) return;
    if (appearing || reducedMotion) {
      labelX(x + 18, x + 18);
      labelY(y + 18, y + 18);
      return;
    }
    labelX(x + 18);
    labelY(y + 18);
  }

  function updateHover() {
    if (!ptr || dragging || sheetOpen || fieldMoving) {
      setHover(null);
      return;
    }
    const t = tileAt(ptr.x, ptr.y);
    setHover(isLink(t) ? t : null, ptr.x, ptr.y);
  }

  on(
    stage,
    "wheel",
    (ev) => {
      const e = ev as WheelEvent;
      if (sheetOpen) return;
      e.preventDefault();
      const k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? vh : 1;
      let dx = e.deltaX * k;
      let dy = e.deltaY * k;
      if (e.shiftKey && !dx) {
        dx = dy;
        dy = 0;
      }
      stopFlight();
      lastInput = now;
      if (reducedMotion) {
        cam.x += dx / zoomEff;
        cam.y += dy / zoomEff;
        dirty = true;
        return;
      }
      vel.x += (dx * config.wheel) / zoomEff;
      vel.y += (dy * config.wheel) / zoomEff;
    },
    { passive: false }
  );

  const keys = new Set<string>();
  const DIRS: Record<string, [number, number]> = {
    ArrowLeft: [-1, 0],
    ArrowRight: [1, 0],
    ArrowUp: [0, -1],
    ArrowDown: [0, 1],
  };

  on(window, "keydown", (ev) => {
    const e = ev as KeyboardEvent;
    if (e.key === "Escape") {
      closeSheet();
      return;
    }
    if (sheetOpen) {
      if (e.key === "Tab") {
        const focusables = [
          ...sheetPanel.querySelectorAll<HTMLElement>(
            'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'
          ),
        ];
        if (!focusables.length) return;
        const first = focusables[0];
        const lastEl = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          lastEl.focus();
        } else if (!e.shiftKey && document.activeElement === lastEl) {
          e.preventDefault();
          first.focus();
        }
      }
      return;
    }
    const target = e.target as Element | null;
    if (e.key === "Enter" || e.key === " ") {
      if (e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
      if (
        target?.closest?.(
          "button, a, input, textarea, select, summary, [contenteditable], [tabindex], [data-sheet]"
        )
      ) {
        return;
      }
      const t = centreTile();
      if (!t) return;
      e.preventDefault();
      sound.tap();
      activate(t);
      return;
    }
    if (!DIRS[e.key]) return;
    if (target?.closest?.("input, textarea")) return;
    e.preventDefault();
    stopFlight();
    lastInput = now;
    if (reducedMotion) {
      const [dx, dy] = DIRS[e.key];
      cam.x += (dx * viewW()) / 3;
      cam.y += (dy * viewH()) / 3;
      dirty = true;
      return;
    }
    keys.add(e.key);
  });

  on(window, "keyup", (ev) => keys.delete((ev as KeyboardEvent).key));
  on(window, "blur", () => keys.clear());

  for (const b of container.querySelectorAll<HTMLButtonElement>("[data-fly]")) {
    const fn = (ev: Event) => {
      const e = ev as MouseEvent;
      closeSheet();
      if (b.dataset.fly) fly(b.dataset.fly);
      if (e.detail > 0) b.blur();
    };
    on(b, "click", fn);
  }

  on(window, "resize", resize);

  on(renderer.domElement, "webglcontextlost", (e) => {
    e.preventDefault();
    stop();
    container.classList.add("is-fallback");
  });
  on(renderer.domElement, "webglcontextrestored", () => {
    container.classList.remove("is-fallback");
    for (const t of textures) t.needsUpdate = true;
    dirty = true;
    start();
  });

  const clockSec = new Intl.DateTimeFormat("en-GB", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  let lastHudClock = "";
  const updateClock = () => {
    if (!outClock || document.hidden) return;
    const text = clockSec.format(new Date());
    if (text !== lastHudClock) {
      lastHudClock = text;
      outClock.textContent = text;
    }
  };
  updateClock();
  const clockTimer = setInterval(updateClock, 250);

  let running = false;
  let last = performance.now();
  let frame = 0;
  const sv = { x: 0, y: 0 };

  const fmt = (v: number) => {
    const r = Math.round(v);
    return (r < 0 ? "−" : "+") + String(Math.abs(r) % 10000).padStart(4, "0");
  };

  function tick() {
    const t = performance.now();
    const dt = Math.max(0, Math.min(0.05, (t - last) / 1000));
    last = Math.max(last, t);
    now += dt;
    frame++;
    if (!tiles.length) {
      renderer.render(scene, camera);
      return;
    }

    if (pending.x || pending.y) {
      cam.x -= pending.x / zoomEff;
      cam.y -= pending.y / zoomEff;
      pending.x = pending.y = 0;
      dirty = true;
    }

    if (flight) {
      lastInput = now;
    } else if (!dragging && !reducedMotion && !sheetOpen) {
      if (keys.size) {
        let kx = 0;
        let ky = 0;
        for (const k of keys) {
          kx += DIRS[k][0];
          ky += DIRS[k][1];
        }
        const a = 1 - 0.0025 ** dt;
        vel.x += (kx * config.keySpeed - vel.x) * a;
        vel.y += (ky * config.keySpeed - vel.y) * a;
        lastInput = now;
      } else {
        const f = config.friction ** (dt * 60);
        vel.x *= f;
        vel.y *= f;
      }
      if (now - lastInput > config.idleDelay && config.drift > 0) {
        const a = 1 - 0.985 ** (dt * 60);
        const dx = Math.cos(now * 0.05) * config.drift;
        const dy = Math.sin(now * 0.037 + 1) * config.drift * 0.7;
        vel.x += (dx - vel.x) * a;
        vel.y += (dy - vel.y) * a;
      }
      const vmax = 8000;
      vel.x = Math.max(-vmax, Math.min(vmax, vel.x));
      vel.y = Math.max(-vmax, Math.min(vmax, vel.y));
      cam.x += vel.x * dt;
      cam.y += vel.y * dt;
    }

    if (dt > 0) {
      let mx = (cam.x - prev.x) / dt;
      let my = (cam.y - prev.y) / dt;
      if (dragging) ({ x: mx, y: my } = pointerVel(t));
      const a = 1 - Math.exp(-dt / config.speedTau);
      sv.x += (mx - sv.x) * a;
      sv.y += (my - sv.y) * a;
    }
    prev.x = cam.x;
    prev.y = cam.y;

    const speedS = (Math.hypot(sv.x, sv.y) * zoom) / Math.max(1, vw, vh);
    const speed = reducedMotion ? 0 : speedS;
    zoomEff = zoom * (1 - Math.min(speed * config.speedZoom, 0.1));
    shared.uView.value.set(vw / 2 / zoomEff, vh / 2 / zoomEff);
    const bend = Math.min(speed * config.bend, config.maxBend, 0.4);
    shared.uBend.value = bend;
    const sl = Math.hypot(sv.x, sv.y) || 1;
    const sh = Math.min(speed * config.rgbShift, config.maxShift);
    shared.uShift.value.set((sv.x / sl) * sh, (-sv.y / sl) * sh);
    const moving = speed > 0.0005;

    const grow = 1 / (1 - 2 * Math.min(config.maxBend, 0.4));
    const zMin = zoom * 0.9;
    const hw = (vw / zMin) * (0.5 + config.cullMargin) * grow + C2;
    const hh = (vh / zMin) * (0.5 + config.cullMargin) * grow + C2;
    let animating = false;

    for (const tile of tiles) {
      const dx = tile.cx - cam.x;
      const dy = tile.cy - cam.y;
      const ax = hw + tile.w / 2;
      const ay = hh + tile.h / 2;
      let n = 0;
      tile.copies.length = 0;
      for (
        let kx = Math.ceil((-ax - dx) / W);
        kx <= Math.floor((ax - dx) / W);
        kx++
      ) {
        for (
          let ky = Math.ceil((-ay - dy) / H);
          ky <= Math.floor((ay - dy) / H);
          ky++
        ) {
          const x = dx + kx * W;
          const y = dy + ky * H;
          const mesh = tile.meshes[n] ?? makeMesh(tile);
          mesh.visible = true;
          mesh.material.uniforms.uOffset.value.set(x, y);
          tile.copies.push([x, y]);
          n++;
        }
      }
      for (let i = n; i < tile.meshes.length; i++) {
        tile.meshes[i].visible = false;
      }
      tile.onScreen = n > 0;
      if (tile.u.uReveal.value < 1) animating = true;
    }

    fieldMoving = !!flight || dragging || speedS > 0.05;
    updateHover();
    updateAim();
    const lit = hovered ?? aimed;
    for (const tile of tiles) {
      tile.pulse = Math.max(0, tile.pulse - dt);
      const target =
        tile === lit ||
        tile.pulse > 0 ||
        (lit?.project && lit.project === tile.project)
          ? 1
          : 0;
      tile.hover += (target - tile.hover) * (1 - 0.85 ** (dt * 60));
      if (Math.abs(target - tile.hover) > 0.002) animating = true;
      tile.u.uHover.value = tile.hover;
    }

    if (frame % 3 === 0) sound.motion(reducedMotion ? 0 : speedS);

    if (frame % 10 === 0) {
      for (const clip of clips.values()) {
        if (!clip.video || clip.failed) continue;
        const want =
          !sheetOpen &&
          !document.hidden &&
          clip.users.some((tl) => tl.onScreen);
        if (want && clip.video.paused) clip.video.play().catch(() => {});
        else if (!want && !clip.video.paused) clip.video.pause();
      }
      const c = clock.format(new Date());
      if (clockTile && c !== lastClock) {
        lastClock = c;
        clockTile();
        dirty = true;
      }
      outX.textContent = fmt(cam.x / 10);
      outY.textContent = fmt(-cam.y / 10);
    }

    let clipPlaying = false;
    for (const c of clips.values()) {
      if (c.live && c.video && !c.video.paused) {
        clipPlaying = true;
        break;
      }
    }
    const playing = heroIntro.active || clipPlaying;
    if (moving || animating || playing || dirty) {
      renderer.render(scene, camera);
      dirty = false;
    }
  }

  function start() {
    if (!running) {
      running = true;
      last = performance.now();
      gsap.ticker.add(tick);
    }
  }
  function stop() {
    running = false;
    gsap.ticker.remove(tick);
  }

  on(document, "visibilitychange", () => {
    if (document.hidden) {
      stop();
      for (const c of clips.values()) c.video?.pause();
      if (heroIntro.active && !heroIntro.ended) heroIntro.video?.pause();
      keys.clear();
    } else {
      updateClock();
      start();
      if (heroIntro.active && !heroIntro.ended && !sheetOpen) {
        heroIntro.video?.play().catch(() => {});
      }
    }
    sound.setHidden(document.hidden);
  });
  start();

  return {
    destroy() {
      destroyed = true;
      if (fontTimeout !== undefined) {
        clearTimeout(fontTimeout);
        fontTimeout = undefined;
      }
      stop();
      clearInterval(clockTimer);
      for (const fn of cleanups) fn();
      mm.revert();
      for (const tw of [
        flight,
        revealTween,
        contactCall,
        sheetTl,
        copyTl,
      ]) {
        tw?.kill();
      }
      gsap.killTweensOf([cam, label]);
      titleSplit?.revert();
      titleSplit = null;
      sheetOpen = false;
      sheet.classList.remove("is-open");
      sheet.setAttribute("aria-hidden", "true");
      releaseSheetMedia();
      sheetBody.innerHTML = "";
      gsap.set([sheet, sheetPanel, sheetBackdrop, label], {
        clearProps: "all",
      });
      sound.destroy();
      soundBtn.classList.remove("is-on");
      releaseHeroVideo();
      for (const c of clips.values()) {
        if (!c.video) continue;
        c.video.pause();
        c.video.removeAttribute("src");
        c.video.replaceChildren();
        c.video.load();
      }
      for (const t of tiles) {
        for (const m of t.meshes) {
          scene.remove(m);
          m.material.dispose();
        }
        t.meshes.length = 0;
      }
      for (const tex of textures) tex.dispose();
      textures.clear();
      geometry.dispose();
      renderer.forceContextLoss();
      renderer.dispose();
      renderer.domElement.remove();
      container.classList.remove("is-fallback");
    },
  };
}
