export type GLTextureSource =
  | HTMLCanvasElement
  | HTMLImageElement
  | HTMLVideoElement;

export interface GLTexture {
  solidColor: string;
  solidRgba: [number, number, number, number];
  readonly mipmaps: boolean;
  needsUpload: boolean;
  source: GLTextureSource | null;
  lastVideoTime: number;
  videoFramePending: boolean;
  glTex: WebGLTexture | null;
  disposed: boolean;
}

export interface TileDrawUniforms {
  uMap: GLTexture;
  uMap2: GLTexture;
  uAlt: number;
  uSizeX: number;
  uSizeY: number;
  uAspect: number;
  uHover: number;
  uReveal: number;
  uZoom: number;
}

export interface TileDrawCall {
  u: TileDrawUniforms;
  x: number;
  y: number;
}

export interface SharedUniforms {
  viewX: number;
  viewY: number;
  bend: number;
  shiftX: number;
  shiftY: number;
  radius: number;
}

export interface FieldRenderer {
  readonly domElement: HTMLCanvasElement;
  readonly isWebGL: boolean;
  setPixelRatio: (dpr: number) => void;
  setSize: (w: number, h: number) => void;
  setClearColor: (hex: string) => void;
  createSolidTexture: (rgba: [number, number, number, number]) => GLTexture;
  createCanvasTexture: (canvas: HTMLCanvasElement, mipmaps?: boolean) => GLTexture;
  createImageTexture: (img: HTMLImageElement, mipmaps?: boolean) => GLTexture;
  createVideoTexture: (video: HTMLVideoElement) => GLTexture;
  disposeTexture: (tex: GLTexture) => void;
  markAllDirty: () => void;
  upgradeToWebGL: () => void;
  render: (shared: SharedUniforms, drawList: TileDrawCall[]) => void;
  dispose: () => void;
}

interface ParallelCompileExt {
  readonly COMPLETION_STATUS_KHR: number;
}

function hexToRgb01(hex: string): [number, number, number] {
  let h = hex.trim().replace("#", "");
  if (h.length === 3) h = h.replace(/./g, "$&$&");
  const n = parseInt(h.slice(0, 6), 16) || 0;
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function rgbaToCss(rgba: [number, number, number, number]): string {
  return `rgb(${rgba[0]} ${rgba[1]} ${rgba[2]})`;
}

function sourceSize(src: GLTextureSource): [number, number] | null {
  if (src instanceof HTMLVideoElement) {
    if (src.readyState < 2 || src.videoWidth === 0) return null;
    return [src.videoWidth, src.videoHeight];
  }
  if (src instanceof HTMLImageElement) {
    if (!src.complete || src.naturalWidth === 0) return null;
    return [src.naturalWidth, src.naturalHeight];
  }
  if (src.width === 0 || src.height === 0) return null;
  return [src.width, src.height];
}

const yieldTask = () => new Promise<void>((r) => setTimeout(r, 0));

export function createHybridFieldRenderer(
  mountParent: HTMLElement,
  vertexSource: string,
  fragmentSource: string,
  segments: number,
  callbacks: {
    onContextLost?: () => void;
    onContextRestored?: () => void;
    onWebGLReady?: () => void;
  } = {}
): FieldRenderer {
  // Phase 1: Instant, zero-stall 2D Canvas renderer for immediate first paint
  const canvas2d = document.createElement("canvas");
  const ctx2d = canvas2d.getContext("2d", { alpha: false });
  if (!ctx2d) {
    throw new Error("2D Canvas not supported");
  }
  mountParent.appendChild(canvas2d);

  let activeCanvas: HTMLCanvasElement = canvas2d;
  let glCanvas: HTMLCanvasElement | null = null;
  let gl: WebGLRenderingContext | null = null;
  let isWebGL2 = false;
  let webglReady = false;
  let webglRequested = false;
  let disposed = false;

  let pixelRatio = 1;
  let width = 1;
  let height = 1;
  let clearHex = "#0f0f0e";
  let clearRgb: [number, number, number] = [0.06, 0.06, 0.055];

  const managedTextures = new Set<GLTexture>();

  // WebGL state (populated only after upgradeToWebGL)
  let program: WebGLProgram | null = null;
  let vbo: WebGLBuffer | null = null;
  let ibo: WebGLBuffer | null = null;
  let flatIbo: WebGLBuffer | null = null;
  let activeIbo: WebGLBuffer | null = null;
  let indexCount = 0;
  let anisoExt: EXT_texture_filter_anisotropic | null = null;
  let maxAniso = 1;
  let loc: Record<string, WebGLUniformLocation | null> | null = null;

  let lastShared: SharedUniforms | null = null;
  let lastDrawList: TileDrawCall[] | null = null;

  function applyCanvasSize(c: HTMLCanvasElement) {
    const pw = Math.max(1, Math.round(width * pixelRatio));
    const ph = Math.max(1, Math.round(height * pixelRatio));
    if (c.width !== pw || c.height !== ph) {
      c.width = pw;
      c.height = ph;
    }
    if (c === glCanvas && gl) {
      gl.viewport(0, 0, pw, ph);
    }
  }

  function initTexParams(glTex: WebGLTexture, mipmaps: boolean) {
    if (!gl) return;
    gl.bindTexture(gl.TEXTURE_2D, glTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const useMips = mipmaps && isWebGL2;
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_MIN_FILTER,
      useMips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR
    );
    if (useMips && anisoExt && maxAniso > 1) {
      gl.texParameterf(
        gl.TEXTURE_2D,
        anisoExt.TEXTURE_MAX_ANISOTROPY_EXT,
        maxAniso
      );
    }
  }

  function ensureGlTexture(tex: GLTexture): WebGLTexture | null {
    if (!gl || tex.disposed) return null;
    if (!tex.glTex) {
      const t = gl.createTexture();
      if (!t) return null;
      tex.glTex = t;
      initTexParams(t, tex.mipmaps);
      if (!tex.source) {
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.RGBA,
          1,
          1,
          0,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          new Uint8Array(tex.solidRgba)
        );
      } else {
        tex.needsUpload = true;
      }
    }
    return tex.glTex;
  }

  function uploadGlTexture(tex: GLTexture) {
    if (!gl || tex.disposed || !tex.source) return;
    const glTex = ensureGlTexture(tex);
    if (!glTex) return;
    if (tex.source instanceof HTMLVideoElement) {
      if (tex.source.readyState < 2 || tex.source.videoWidth === 0) return;
      const t = tex.source.currentTime;
      if (!tex.needsUpload && !tex.videoFramePending && t === tex.lastVideoTime) {
        return;
      }
      tex.lastVideoTime = t;
      tex.videoFramePending = false;
      tex.needsUpload = false;
      gl.bindTexture(gl.TEXTURE_2D, glTex);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        tex.source
      );
      return;
    }
    if (tex.source instanceof HTMLImageElement) {
      if (!tex.source.complete || tex.source.naturalWidth === 0) return;
    }
    tex.needsUpload = false;
    gl.bindTexture(gl.TEXTURE_2D, glTex);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      tex.source
    );
    if (tex.mipmaps && isWebGL2) {
      gl.generateMipmap(gl.TEXTURE_2D);
    }
  }

  // Draw one texture onto 2D canvas with exact shader coverAspect + hover zoom math
  function drawTex2d(
    ctx: CanvasRenderingContext2D,
    tex: GLTexture,
    u: TileDrawUniforms,
    rx: number,
    ry: number,
    tw: number,
    th: number,
    alphaMul: number
  ) {
    const src = tex.source;
    const dim = src ? sourceSize(src) : null;
    ctx.globalAlpha = alphaMul;
    if (!src || !dim) {
      ctx.fillStyle = tex.solidColor;
      ctx.fillRect(rx, ry, tw, th);
      return;
    }
    const [sw0, sh0] = dim;
    const ta = u.uSizeX / u.uSizeY;
    const aspect = u.uAspect;
    let sxFrac = 1;
    let syFrac = 1;
    if (ta > aspect) {
      syFrac = aspect / ta;
    } else {
      sxFrac = ta / aspect;
    }
    const zoomFactor = 1 - 0.04 * u.uHover * u.uZoom;
    sxFrac *= zoomFactor;
    syFrac *= zoomFactor;
    const sw = sw0 * sxFrac;
    const sh = sh0 * syFrac;
    const sx = (sw0 - sw) * 0.5;
    const sy = (sh0 - sh) * 0.5;
    ctx.drawImage(src, sx, sy, sw, sh, rx, ry, tw, th);
  }

  function render2D(shared: SharedUniforms, drawList: TileDrawCall[]) {
    if (!ctx2d) return;
    const pw = canvas2d.width;
    const ph = canvas2d.height;
    ctx2d.setTransform(1, 0, 0, 1, 0, 0);
    ctx2d.globalAlpha = 1;
    ctx2d.fillStyle = clearHex;
    ctx2d.fillRect(0, 0, pw, ph);
    if (!drawList.length || shared.viewX <= 0) return;

    const zoomEff = width / (2 * shared.viewX);
    const scaleX = pw / Math.max(1, width);
    const scaleY = ph / Math.max(1, height);
    ctx2d.setTransform(scaleX, 0, 0, scaleY, 0, 0);

    const halfW = width * 0.5;
    const halfH = height * 0.5;
    const hasRoundRect = typeof ctx2d.roundRect === "function";

    for (let i = 0; i < drawList.length; i++) {
      const { u, x, y } = drawList[i];
      if (u.uReveal <= 0.001) continue;

      // Update video frame tracking cleanly in 2D mode too
      if (u.uMap.source instanceof HTMLVideoElement) {
        u.uMap.lastVideoTime = u.uMap.source.currentTime;
        u.uMap.videoFramePending = false;
      }

      const s = 0.92 + 0.08 * u.uReveal;
      const tw = u.uSizeX * s * zoomEff;
      const th = u.uSizeY * s * zoomEff;
      const rx = halfW + x * zoomEff - tw * 0.5;
      const ry = halfH + y * zoomEff - th * 0.5;
      const rad = Math.min(shared.radius * zoomEff, tw * 0.5, th * 0.5);

      ctx2d.save();
      ctx2d.beginPath();
      if (hasRoundRect && rad > 0.5) {
        ctx2d.roundRect(rx, ry, tw, th, rad);
      } else {
        ctx2d.rect(rx, ry, tw, th);
      }
      ctx2d.clip();

      drawTex2d(ctx2d, u.uMap, u, rx, ry, tw, th, u.uReveal);
      if (u.uAlt > 0.5 && u.uHover > 0.01) {
        drawTex2d(ctx2d, u.uMap2, u, rx, ry, tw, th, u.uReveal * u.uHover);
      }
      ctx2d.restore();
    }
    ctx2d.globalAlpha = 1;
  }

  function renderWebGL(shared: SharedUniforms, drawList: TileDrawCall[]) {
    if (!gl || !loc) return;
    gl.clearColor(clearRgb[0], clearRgb[1], clearRgb[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (!drawList.length) return;

    gl.uniform2f(loc.uView, shared.viewX, shared.viewY);
    gl.uniform1f(loc.uBend, shared.bend);
    gl.uniform2f(loc.uShift, shared.shiftX, shared.shiftY);
    gl.uniform1f(loc.uRadius, shared.radius);

    const useBend = Math.abs(shared.bend) > 0.0005;
    const targetIbo = useBend ? ibo : flatIbo;
    if (activeIbo !== targetIbo) {
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, targetIbo);
      activeIbo = targetIbo;
    }
    const drawCount = useBend ? indexCount : 6;

    let boundTex0: WebGLTexture | null = null;
    let boundTex1: WebGLTexture | null = null;

    for (let i = 0; i < drawList.length; i++) {
      const { u, x, y } = drawList[i];
      if (u.uReveal <= 0.001) continue;

      const t0 = ensureGlTexture(u.uMap);
      if (!t0) continue;

      if (u.uMap.source instanceof HTMLVideoElement) {
        if (
          u.uMap.videoFramePending ||
          u.uMap.needsUpload ||
          u.uMap.source.currentTime !== u.uMap.lastVideoTime
        ) {
          gl.activeTexture(gl.TEXTURE0);
          uploadGlTexture(u.uMap);
          boundTex0 = t0;
        }
      } else if (u.uMap.needsUpload && u.uMap.source) {
        gl.activeTexture(gl.TEXTURE0);
        uploadGlTexture(u.uMap);
        boundTex0 = t0;
      }

      if (boundTex0 !== t0) {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, t0);
        boundTex0 = t0;
      }

      if (u.uAlt > 0.5) {
        const t1 = ensureGlTexture(u.uMap2);
        if (t1) {
          if (u.uMap2.needsUpload && u.uMap2.source) {
            gl.activeTexture(gl.TEXTURE1);
            uploadGlTexture(u.uMap2);
            boundTex1 = t1;
          }
          if (boundTex1 !== t1) {
            gl.activeTexture(gl.TEXTURE1);
            gl.bindTexture(gl.TEXTURE_2D, t1);
            boundTex1 = t1;
          }
        }
      } else if (boundTex1 !== t0) {
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, t0);
        boundTex1 = t0;
      }

      gl.uniform2f(loc.uOffset, x, y);
      gl.uniform2f(loc.uSize, u.uSizeX, u.uSizeY);
      gl.uniform1f(loc.uAspect, u.uAspect);
      gl.uniform1f(loc.uHover, u.uHover);
      gl.uniform1f(loc.uReveal, u.uReveal);
      gl.uniform1f(loc.uZoom, u.uZoom);
      gl.uniform1f(loc.uAlt, u.uAlt);

      gl.drawElements(gl.TRIANGLES, drawCount, gl.UNSIGNED_SHORT, 0);
    }
  }

  async function bootWebGL() {
    if (disposed || webglReady) return;
    const c = document.createElement("canvas");
    const ctxOpts: WebGLContextAttributes = {
      antialias: false,
      alpha: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: false,
      preserveDrawingBuffer: false,
      powerPreference: "high-performance",
    };

    let ctx: WebGLRenderingContext | null = c.getContext(
      "webgl2",
      ctxOpts
    ) as WebGLRenderingContext | null;
    if (ctx) {
      isWebGL2 = true;
    } else {
      ctx =
        (c.getContext("webgl", ctxOpts) as WebGLRenderingContext | null) ||
        (c.getContext(
          "experimental-webgl",
          ctxOpts
        ) as WebGLRenderingContext | null);
    }
    if (!ctx || disposed) return;

    glCanvas = c;
    gl = ctx;

    await yieldTask();
    if (disposed || !gl) return;

    const parallelExt = gl.getExtension(
      "KHR_parallel_shader_compile"
    ) as ParallelCompileExt | null;

    const vs = gl.createShader(gl.VERTEX_SHADER);
    const fs = gl.createShader(gl.FRAGMENT_SHADER);
    const prog = gl.createProgram();
    if (!vs || !fs || !prog) return;

    gl.shaderSource(vs, vertexSource);
    gl.compileShader(vs);
    gl.shaderSource(fs, fragmentSource);
    gl.compileShader(fs);
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);

    const segs = Math.max(1, Math.round(segments));
    const cols = segs + 1;
    const vertices = new Float32Array(cols * cols * 4);
    let vIdx = 0;
    for (let iy = 0; iy <= segs; iy++) {
      const v = iy / segs;
      const y = 0.5 - v;
      const uvY = 1 - v;
      for (let ix = 0; ix <= segs; ix++) {
        const u = ix / segs;
        const x = u - 0.5;
        vertices[vIdx++] = x;
        vertices[vIdx++] = y;
        vertices[vIdx++] = u;
        vertices[vIdx++] = uvY;
      }
    }

    const indices = new Uint16Array(segs * segs * 6);
    let iIdx = 0;
    for (let iy = 0; iy < segs; iy++) {
      for (let ix = 0; ix < segs; ix++) {
        const a = iy * cols + ix;
        const b = (iy + 1) * cols + ix;
        const cIdx = iy * cols + (ix + 1);
        const d = (iy + 1) * cols + (ix + 1);
        indices[iIdx++] = a;
        indices[iIdx++] = b;
        indices[iIdx++] = cIdx;
        indices[iIdx++] = b;
        indices[iIdx++] = d;
        indices[iIdx++] = cIdx;
      }
    }
    indexCount = indices.length;

    const flatIndices = new Uint16Array([
      0,
      segs * cols,
      segs,
      segs * cols,
      segs * cols + segs,
      segs,
    ]);

    vbo = gl.createBuffer();
    ibo = gl.createBuffer();
    flatIbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, flatIbo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, flatIndices, gl.STATIC_DRAW);
    activeIbo = flatIbo;

    if (parallelExt) {
      let tries = 0;
      while (
        !disposed &&
        tries < 60 &&
        !gl.getProgramParameter(prog, parallelExt.COMPLETION_STATUS_KHR)
      ) {
        tries++;
        await yieldTask();
      }
    } else {
      await yieldTask();
    }

    if (disposed || !gl) {
      gl?.deleteBuffer(vbo);
      gl?.deleteBuffer(ibo);
      gl?.deleteBuffer(flatIbo);
      gl?.deleteProgram(prog);
      gl?.deleteShader(vs);
      gl?.deleteShader(fs);
      return;
    }

    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      gl = null;
      glCanvas = null;
      return;
    }
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    program = prog;
    gl.useProgram(program);

    anisoExt =
      gl.getExtension("EXT_texture_filter_anisotropic") ||
      gl.getExtension("WEBKIT_EXT_texture_filter_anisotropic") ||
      gl.getExtension("MOZ_EXT_texture_filter_anisotropic");
    maxAniso = anisoExt
      ? Math.min(4, gl.getParameter(anisoExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 1)
      : 1;

    const aPos = gl.getAttribLocation(program, "position");
    const aUv = gl.getAttribLocation(program, "uv");
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(aUv);
    gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 16, 8);

    loc = {
      uOffset: gl.getUniformLocation(program, "uOffset"),
      uSize: gl.getUniformLocation(program, "uSize"),
      uView: gl.getUniformLocation(program, "uView"),
      uBend: gl.getUniformLocation(program, "uBend"),
      uReveal: gl.getUniformLocation(program, "uReveal"),
      uMap: gl.getUniformLocation(program, "uMap"),
      uMap2: gl.getUniformLocation(program, "uMap2"),
      uAspect: gl.getUniformLocation(program, "uAspect"),
      uRadius: gl.getUniformLocation(program, "uRadius"),
      uShift: gl.getUniformLocation(program, "uShift"),
      uHover: gl.getUniformLocation(program, "uHover"),
      uZoom: gl.getUniformLocation(program, "uZoom"),
      uAlt: gl.getUniformLocation(program, "uAlt"),
    };

    gl.uniform1i(loc.uMap, 0);
    gl.uniform1i(loc.uMap2, 1);

    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    c.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      callbacks.onContextLost?.();
    });
    c.addEventListener("webglcontextrestored", () => {
      for (const tex of managedTextures) {
        tex.glTex = null;
        if (tex.source) tex.needsUpload = true;
      }
      callbacks.onContextRestored?.();
    });

    applyCanvasSize(c);

    // Draw first WebGL frame seamlessly before swapping canvases (zero flicker!)
    if (lastShared && lastDrawList) {
      renderWebGL(lastShared, lastDrawList);
    }

    mountParent.appendChild(c);
    canvas2d.remove();
    activeCanvas = c;
    webglReady = true;
    callbacks.onWebGLReady?.();
  }

  function createSolidTexture(rgba: [number, number, number, number]): GLTexture {
    const entry: GLTexture = {
      solidColor: rgbaToCss(rgba),
      solidRgba: rgba,
      mipmaps: false,
      needsUpload: false,
      source: null,
      lastVideoTime: -1,
      videoFramePending: false,
      glTex: null,
      disposed: false,
    };
    managedTextures.add(entry);
    return entry;
  }

  function createCanvasTexture(
    srcCanvas: HTMLCanvasElement,
    mipmaps = false
  ): GLTexture {
    const entry: GLTexture = {
      solidColor: "#141414",
      solidRgba: [20, 20, 20, 255],
      mipmaps,
      needsUpload: true,
      source: srcCanvas,
      lastVideoTime: -1,
      videoFramePending: false,
      glTex: null,
      disposed: false,
    };
    managedTextures.add(entry);
    if (webglReady) uploadGlTexture(entry);
    return entry;
  }

  function createImageTexture(
    img: HTMLImageElement,
    mipmaps = true
  ): GLTexture {
    const entry: GLTexture = {
      solidColor: "#141414",
      solidRgba: [20, 20, 20, 255],
      mipmaps,
      needsUpload: true,
      source: img,
      lastVideoTime: -1,
      videoFramePending: false,
      glTex: null,
      disposed: false,
    };
    managedTextures.add(entry);
    if (webglReady && img.complete && img.naturalWidth > 0) {
      uploadGlTexture(entry);
    }
    return entry;
  }

  function createVideoTexture(video: HTMLVideoElement): GLTexture {
    const entry: GLTexture = {
      solidColor: "#141414",
      solidRgba: [20, 20, 20, 255],
      mipmaps: false,
      needsUpload: true,
      source: video,
      lastVideoTime: -1,
      videoFramePending: false,
      glTex: null,
      disposed: false,
    };
    managedTextures.add(entry);
    return entry;
  }

  function disposeTexture(tex: GLTexture) {
    if (tex.disposed) return;
    tex.disposed = true;
    managedTextures.delete(tex);
    if (gl && tex.glTex) {
      gl.deleteTexture(tex.glTex);
    }
    tex.glTex = null;
    tex.source = null;
  }

  return {
    get domElement() {
      return activeCanvas;
    },
    get isWebGL() {
      return webglReady;
    },
    setPixelRatio(dpr: number) {
      pixelRatio = dpr;
      applyCanvasSize(canvas2d);
      if (glCanvas) applyCanvasSize(glCanvas);
    },
    setSize(w: number, h: number) {
      width = w;
      height = h;
      applyCanvasSize(canvas2d);
      if (glCanvas) applyCanvasSize(glCanvas);
    },
    setClearColor(hex: string) {
      clearHex = hex;
      clearRgb = hexToRgb01(hex);
    },
    createSolidTexture,
    createCanvasTexture,
    createImageTexture,
    createVideoTexture,
    disposeTexture,
    markAllDirty() {
      for (const tex of managedTextures) {
        if (tex.source) tex.needsUpload = true;
      }
    },
    upgradeToWebGL() {
      if (webglRequested || webglReady || disposed) return;
      webglRequested = true;
      void bootWebGL();
    },
    render(shared: SharedUniforms, drawList: TileDrawCall[]) {
      lastShared = shared;
      lastDrawList = drawList;
      if (webglReady) {
        renderWebGL(shared, drawList);
      } else {
        render2D(shared, drawList);
      }
    },
    dispose() {
      disposed = true;
      for (const tex of [...managedTextures]) {
        disposeTexture(tex);
      }
      if (gl) {
        if (vbo) gl.deleteBuffer(vbo);
        if (ibo) gl.deleteBuffer(ibo);
        if (flatIbo) gl.deleteBuffer(flatIbo);
        if (program) gl.deleteProgram(program);
        gl.getExtension("WEBGL_lose_context")?.loseContext();
        gl = null;
      }
      canvas2d.remove();
      glCanvas?.remove();
    },
  };
}
