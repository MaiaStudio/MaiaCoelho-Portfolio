export interface MaiaCoelhoConfig {
  colWidth: number;
  gap: number;
  columns: number;
  zoomRef: number;
  minZoom: number;
  heroFill: number;
  heroFillBelow: number;
  friction: number;
  wheel: number;
  keySpeed: number;
  drift: number;
  idleDelay: number;
  bend: number;
  maxBend: number;
  speedTau: number;
  flingWindow: number;
  rgbShift: number;
  maxShift: number;
  speedZoom: number;
  radius: number;
  segments: number;
  flyDuration: number;
  flyMaxDuration: number;
  workMinDist: number;
  workMaxDist: number;
  workTurn: number;
  cullMargin: number;
}

export interface Palette {
  ink: string;
  ink2: string;
  paper: string;
  muted: string;
  signal: string;
  mutedPaper: string;
  inkSoft: string;
  paperSoft: string;
  hot: string;
}

export interface FontSpec {
  family: string;
  fallback: string;
  weights: number[];
}

export interface MaiaCoelhoMix {
  master: number;
  ambient: number;
  whoosh: number;
  ui: number;
  track?: string;
}

export interface MaiaCoelhoKit {
  copy: Record<string, string>;
  palette: Palette;
  fonts: {
    sans: FontSpec;
    mono: FontSpec;
  };
  logo: {
    wordmark: string;
    symbol: string;
    heroIntroVideo?: string;
    heroIntroStill?: string;
  };
  mix: MaiaCoelhoMix;
}

export interface ProjectItem {
  id: string;
  title: string;
  url?: string;
  year: string;
  role: string;
  media: string;
  aspect: number;
}

export interface ServiceItem {
  n: string;
  id: string;
}

export const CONFIG: MaiaCoelhoConfig = {
  colWidth: 420,
  gap: 32,
  columns: 7,
  zoomRef: 1840,
  minZoom: 0.44,
  heroFill: 0.78,
  heroFillBelow: 700,
  friction: 0.925,
  wheel: 7,
  keySpeed: 1500,
  drift: 22,
  idleDelay: 1.8,
  bend: 0.11,
  maxBend: 0.2,
  speedTau: 0.12,
  flingWindow: 80,
  rgbShift: 0.006,
  maxShift: 0.014,
  speedZoom: 0.045,
  radius: 10,
  segments: 12,
  flyDuration: 1.5,
  flyMaxDuration: 2.4,
  workMinDist: 0.6,
  workMaxDist: 1.2,
  workTurn: 60,
  cullMargin: 0.25,
};

export const KIT: MaiaCoelhoKit = {
  copy: {
    "hud.markLabel": "MaiaCoelho, back to start",
    "hud.flyTo": "Fly to",
    "hud.services": "Services",
    "hud.work": "Work",
    "hud.contact": "Contact",
    "hud.sound": "Sound",
    "hud.hint": "Drag · arrows · ↵ open",
    "hud.hintTouch": "Swipe to explore",
    "hud.clock": "BRT",
    "cursor.project": "{title}",
    "cursor.projectTag": "· View",
    "cursor.contact": "Write to us",
    "cursor.contactTag": "↗",
    "aim.project": "Open {title}",
    "aim.contact": "Write to us",
    "intro.kicker": "About us",
    "intro.body": "We design, build, look after and transform websites.",
    "intro.accent": "And we're still here after launch.",
    "intro.foot": "Design · Build · Care · Transform",
    "services.kicker": "Services · 04",
    "services.title": "How we help.",
    "services.index": "{n} / 04",
    "service.design.name": "Design",
    "service.design.items": "Social media · Brand · Motion",
    "service.build.name": "Build",
    "service.build.items": "Websites · Landing pages · Digital experiences",
    "service.care.name": "Care",
    "service.care.items": "Hosting · Maintenance · Upgrades",
    "service.transform.name": "Transform",
    "service.transform.items": "Redesigns · Migrations · Rebuilds",
    "work.kicker": "Work · 2026",
    "work.line1": "Work we're",
    "work.line2": "proud of.",
    "caption.year": "{year}  ↗",
    "project.riverhawks.desc":
      "A concept redesign for a college and its athletics department, the Umpqua River Hawks.\n\nWe modernized the layout and improved the information hierarchy, making the site more fluid—both in terms of navigation and the presentation of information.",
    "project.awaken-bakery.desc":
      "A redesign project, making the 100% gluten-free bakery more modern and welcoming.",
    "project.iron-physique.desc":
      'A redesign project for an authentic, "old-school" gym, conveying the strong culture they embody.',
    "project.frogtape.desc":
      "A conceptual, fun, and cheerful project that interactively demonstrates the power of FrogTape.",
    "project.vivahype.desc":
      "Presentation of the new Hype beverage line in motion",
    "contact.kicker": "Contact",
    "contact.hint": "Tap to write or copy",
    "contact.line1": "Ready for a",
    "contact.line2": "new project?",
    "contact.email": "hello@maiacoelho.design",
    "email.kicker": "Say hello",
    "clock.label": "Our time · BRT",
    "filler.lookAgain": "MaiaCoelho.",
    "filler.everyAngle": "With care.",
    "filler.everyAngleKicker": "MaiaCoelho",
    "filler.noEdges": "No edges",
    "sheet.close": "Close",
    "sheet.projectKicker": "Project {n} / {total}",
    "sheet.role": "Our role",
    "sheet.year": "Year",
    "sheet.live": "Live",
    "sheet.cta": "Visit the live site",
    "sheet.contactKicker": "Contact",
    "sheet.contactTitle": "Ready for a new project?",
    "sheet.copy": "Copy address",
    "sheet.copied": "Copied ✓",
    "sheet.contactSmall":
      "Send us a line or a whole brief, whether it's a new site, a redesign, or one that just needs some looking after.",
    privacy: "MaiaCoelho — Design, motion and web engineering.",
    "index.lede": "Websites, made with real care. MaiaCoelho design & motion studio.",
  },
  palette: {
    ink: "#0f0f0e",
    ink2: "#1b1a18",
    paper: "#ebe8e1",
    muted: "#8a877f",
    signal: "#ff4f1a",
    mutedPaper: "#6f6c65",
    inkSoft: "#4b4943",
    paperSoft: "#c9c6be",
    hot: "#ffffff",
  },
  fonts: {
    sans: {
      family: "Bricolage Grotesque",
      fallback: 'system-ui, -apple-system, "Segoe UI", sans-serif',
      weights: [400, 500, 600, 700],
    },
    mono: {
      family: "DM Mono",
      fallback: "ui-monospace, monospace",
      weights: [400, 500],
    },
  },
  logo: {
    wordmark:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-8 -4 746 112"><title>MaiaCoelho</title><g fill="none" stroke-width="14" stroke-linecap="round" stroke-linejoin="round" stroke="currentColor"><path d="M0 100 V60 A20 20 0 0 1 40 60 V100 M40 60 A20 20 0 0 1 80 60 V100"/><circle cx="138" cy="70" r="30"/><path d="M168 40 V100"/><path d="M200 40 V100"/><circle cx="258" cy="70" r="30"/><path d="M288 40 V100"/><path d="M369 50.7 A30 30 0 1 0 369 89.3"/><circle cx="428" cy="70" r="30"/><path d="M482 70 H542 A30 30 0 1 0 535 89.3"/><path d="M602 60 A20 20 0 0 1 642 60 V100"/><circle cx="700" cy="70" r="30"/><path d="M570 4 V100" data-role="accent" stroke="#ff4f1a"/><path d="M602 100 V26 C602 12 609 4 619 7" data-role="accent" stroke="#ff4f1a"/></g><circle cx="200" cy="14" r="7.5" data-role="accent" fill="#ff4f1a"/></svg>',
    symbol:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="10 5 88 88"><title>MaiaCoelho</title><g fill="none" stroke="currentColor" stroke-width="18" stroke-linecap="round"><path d="M30 76 V24"/><path d="M58 76 V44 C58 30 66 21 79 25"/></g></svg>',
    heroIntroVideo: "/sites/maiacoelho/brand/maiacoelho-abertura-buck-web.mp4",
    heroIntroStill:
      "/sites/maiacoelho/brand/maiacoelho-abertura-buck-last-frame.webp",
  },
  mix: {
    master: 0.7,
    ambient: 0.45,
    whoosh: 0.5,
    ui: 0.7,
    track: "/sites/maiacoelho/audio/1413_Latin_Guitars_60sec.mp3",
  },
};

export const PROJECTS: ProjectItem[] = [
  {
    id: "riverhawks",
    title: "River Hawks",
    url: "https://maiacoelho.design/riverhawks",
    year: "2026",
    role: "Website Redesign",
    media: "/sites/maiacoelho/media/riverhawks",
    aspect: 2416 / 1440,
  },
  {
    id: "awaken-bakery",
    title: "Awaken Bakery",
    url: "https://maiacoelho.design/awaken",
    year: "2026",
    role: "Website Redesign",
    media: "/sites/maiacoelho/media/awaken-bakery",
    aspect: 2416 / 1440,
  },
  {
    id: "iron-physique",
    title: "Iron Physique",
    url: "https://maiacoelho.design/ironphysique",
    year: "2026",
    role: "Website Redesign",
    media: "/sites/maiacoelho/media/iron-physique",
    aspect: 2416 / 1440,
  },
  {
    id: "frogtape",
    title: "FrogTape",
    url: "https://maiacoelho.design/frogtape",
    year: "2026",
    role: "Interactive Website",
    media: "/sites/maiacoelho/media/frogtape",
    aspect: 2416 / 1440,
  },
  {
    id: "vivahype",
    title: "VivaHype",
    year: "2026",
    role: "Motion Design",
    media: "/sites/maiacoelho/media/vivahype",
    aspect: 9 / 16,
  },
];

export const SERVICES: ServiceItem[] = [
  { n: "01", id: "design" },
  { n: "02", id: "build" },
  { n: "03", id: "care" },
  { n: "04", id: "transform" },
];

function hexRgb(hex: string): [number, number, number] {
  let h = String(hex).trim().replace("#", "");
  if (h.length === 3) h = h.replace(/./g, "$&$&");
  const n = parseInt(h.slice(0, 6), 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function alpha(hex: string, a: number): string {
  return `rgb(${hexRgb(hex).join(" ")} / ${a})`;
}

export function fontStack(spec: FontSpec): string {
  return `"${spec.family}", ${spec.fallback}`;
}

export function fillTemplate(
  template: string,
  vars?: Record<string, string>
): string {
  return template.replace(/\{(\w+)\}/g, (_, k: string) => vars?.[k] ?? "");
}

export function escHtml(s: string): string {
  return String(s).replace(
    /[&<>"']/g,
    (c) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[c] ?? c
  );
}

export function safeUrl(url: string | undefined): string | null {
  if (!url) return null;
  return /^https?:\/\//i.test(url) ? url : null;
}
