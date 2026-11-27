interface ParsedSvg {
  markup: string;
  w: number;
  h: number;
}

export interface RasterizedSvg {
  img: HTMLImageElement;
  aspect: number;
}

export function parseSvg(str: string | null | undefined): ParsedSvg | null {
  if (!str) return null;
  const doc = new DOMParser().parseFromString(str, "image/svg+xml");
  const svg = doc.documentElement;
  if (
    !svg ||
    svg.nodeName.toLowerCase() !== "svg" ||
    doc.querySelector("parsererror")
  ) {
    return null;
  }
  for (const el of svg.querySelectorAll(
    "script, foreignObject, style, animate, set, use"
  )) {
    el.remove();
  }
  for (const el of [svg, ...svg.querySelectorAll("*")]) {
    for (const a of [...el.attributes]) {
      if (
        /^on/i.test(a.name) ||
        (/^(xlink:)?href$/i.test(a.name) && /^\s*javascript:/i.test(a.value))
      ) {
        el.removeAttribute(a.name);
      }
    }
  }
  let vb = (svg.getAttribute("viewBox") || "").split(/[\s,]+/).map(Number);
  if (vb.length !== 4 || vb.some(Number.isNaN)) {
    vb = [
      0,
      0,
      parseFloat(svg.getAttribute("width") || "100") || 100,
      parseFloat(svg.getAttribute("height") || "100") || 100,
    ];
    svg.setAttribute("viewBox", vb.join(" "));
  }
  svg.removeAttribute("width");
  svg.removeAttribute("height");
  if (!svg.getAttribute("xmlns")) {
    svg.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  }
  return {
    markup: new XMLSerializer().serializeToString(svg),
    w: vb[2],
    h: vb[3],
  };
}

const svgRoleCss = (accent: string) =>
  `[data-role~="accent"][fill]:not([fill="none"]),[data-role~="accent"] [fill]:not([fill="none"]){fill:${accent}}` +
  `[data-role~="accent"][stroke]:not([stroke="none"]),[data-role~="accent"] [stroke]:not([stroke="none"]){stroke:${accent}}`;

export function svgImage(
  str: string | null | undefined,
  { ink, accent }: { ink: string; accent: string },
  scale = 4
): Promise<RasterizedSvg | null> {
  const parsed = parseSvg(str);
  if (!parsed) return Promise.resolve(null);
  const doc = new DOMParser().parseFromString(parsed.markup, "image/svg+xml");
  const svg = doc.documentElement;
  svg.setAttribute("width", String(parsed.w * scale));
  svg.setAttribute("height", String(parsed.h * scale));
  svg.setAttribute("color", ink);
  const style = doc.createElementNS("http://www.w3.org/2000/svg", "style");
  style.textContent = `svg{color:${ink}}` + svgRoleCss(accent);
  svg.insertBefore(style, svg.firstChild);
  const img = new Image();
  img.src =
    "data:image/svg+xml;charset=utf-8," +
    encodeURIComponent(new XMLSerializer().serializeToString(svg));
  return img.decode().then(
    () => ({ img, aspect: parsed.w / parsed.h }),
    () => null
  );
}
