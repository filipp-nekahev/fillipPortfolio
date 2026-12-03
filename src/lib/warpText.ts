// WarpText from React Bits (reactbits.dev), ported from React to a plain script:
// the text is drawn into a WebGL texture and bent like glass under the cursor.
import { Renderer, Program, Mesh, Triangle, Texture } from "ogl";

const LENS_MODES: Record<string, number> = { bulge: 0, pinch: 1, swirl: 2 };
const INTRO_MS = 1600;
const RIPPLE_LIFE = 1.6;
const MAX_CLICKS = 4;

const vertex = `#version 300 es
in vec2 position;
in vec2 uv;
out vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position, 0.0, 1.0);
}
`;

const fragment = `#version 300 es
precision highp float;

uniform sampler2D uTextTexture;
uniform vec2 uResolution;
uniform vec2 uPointer;
uniform float uPointerActive;
uniform float uTime;
uniform float uWarpStrength;
uniform float uWarpScale;
uniform float uSpeed;
uniform float uPointerInfluence;
uniform float uPointerStrength;
uniform float uRefraction;
uniform float uChromatic;
uniform float uRipple;
uniform float uMotion;
uniform float uLens;
uniform float uIntro;
uniform float uReveal;
uniform float uBackdrop;
uniform vec4 uClicks[4];

in vec2 vUv;
out vec4 fragColor;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p) {
  float value = 0.0;
  float amplitude = 0.5;
  for (int i = 0; i < 4; i++) {
    value += amplitude * noise(p);
    p *= 2.02;
    amplitude *= 0.5;
  }
  return value;
}

vec4 sampleText(vec2 uv) {
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
    return vec4(0.0);
  }
  return texture(uTextTexture, uv);
}

void main() {
  vec2 uv = vUv;
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  float time = uTime * uSpeed;
  float scale = max(uWarpScale, 0.001);

  vec2 drift = vec2(time * 0.055, -time * 0.045);
  float n1 = fbm(uv * scale * 3.1 + drift);
  float n2 = fbm((uv + 19.17) * scale * 3.4 - drift.yx);
  vec2 ambient = (vec2(n1, n2) - 0.5) * (uWarpStrength * 0.045 * uMotion + uIntro * 0.18);

  vec2 pointerDelta = uv - uPointer;
  vec2 aspectDelta = vec2(pointerDelta.x * aspect, pointerDelta.y);
  float dist = length(aspectDelta);
  float radius = max(uPointerInfluence, 0.001);
  float t = clamp(dist / radius, 0.0, 1.0);
  float lens = smoothstep(radius, 0.0, dist) * uPointerActive;
  float bulge = t * (1.0 - t) * (1.0 - t) * 6.75 * uPointerActive;
  vec2 dir = dist > 0.0001 ? vec2(aspectDelta.x / aspect, aspectDelta.y) / dist : vec2(0.0);

  float rippleWave = sin(dist * 28.0 - time * 4.2) * 0.5 + 0.5;
  float rippleRing = (rippleWave - 0.5) * uRipple;
  vec2 pointerWarp = dir * rippleRing * bulge * uPointerStrength * 0.016;

  if (uLens > 1.5) {
    float twist = (1.0 - t) * (1.0 - t) * uPointerActive * uPointerStrength * 2.4;
    float s = sin(twist);
    float c = cos(twist);
    vec2 turned = vec2(aspectDelta.x * c - aspectDelta.y * s, aspectDelta.x * s + aspectDelta.y * c);
    pointerWarp += vec2(turned.x / aspect, turned.y) - pointerDelta;
  } else {
    float side = uLens > 0.5 ? -1.0 : 1.0;
    pointerWarp -= dir * side * bulge * uPointerStrength * 0.045;
  }

  vec2 shock = vec2(0.0);
  float shockLight = 0.0;
  for (int i = 0; i < 4; i++) {
    vec4 click = uClicks[i];
    if (click.w <= 0.0) continue;
    vec2 clickDelta = uv - click.xy;
    vec2 clickAspect = vec2(clickDelta.x * aspect, clickDelta.y);
    float clickDist = length(clickAspect);
    float age = click.z;
    float offset = (clickDist - age * 0.9) / (0.06 + age * 0.06);
    float fade = 1.0 - smoothstep(0.0, 1.6, age);
    float energy = exp(-offset * offset) * fade * smoothstep(0.0, 0.08, age) * click.w;
    vec2 clickDir = clickDist > 0.0001 ? vec2(clickAspect.x / aspect, clickAspect.y) / clickDist : vec2(0.0);
    shock -= clickDir * offset * energy * 0.09;
    shockLight += energy;
  }

  vec2 bend = pointerWarp + shock;
  vec2 rest = uv + ambient;
  // The split is measured in screen proportions: in plain uv it is stretched by the aspect
  // ratio, and on a wide strip of text the lens turned into a flat horizontal smear.
  vec2 splitDir = ambient + bend;
  splitDir.x *= aspect;
  float splitLen = length(splitDir);
  splitDir = splitLen > 0.00001 ? splitDir / splitLen : vec2(0.7071, 0.7071);
  splitDir.x /= aspect;
  vec2 split = splitDir * uRefraction * 0.16 * (0.35 + lens * 1.65 + uIntro * 3.0);
  float dispersion = uChromatic * 0.5;

  vec3 ink = vec3(0.0);
  vec3 cover = vec3(0.0);
  vec3 weight = vec3(0.0);
  for (int i = 0; i < 7; i++) {
    float k = 1.0 - float(i) / 3.0;
    vec4 tap = sampleText(rest + bend * (1.0 + dispersion * k) + split * k);
    vec3 band = vec3(max(k, 0.0), 1.0 - abs(k), max(-k, 0.0));
    ink += tap.rgb * band;
    cover += tap.a * band;
    weight += band;
  }
  ink /= weight;
  cover /= weight;
  float a = max(max(cover.r, cover.g), cover.b);
  vec3 color = ink + (a - cover) * uBackdrop;
  color = min(color + (lens + shockLight * 0.5) * cover.g * 0.055, vec3(a));
  fragColor = vec4(color, a) * uReveal;
}
`;

const smooth = (v: number) => v * v * (3 - 2 * v);

const getLuminance = (color: string) => {
  const probe = document.createElement("canvas");
  probe.width = 1;
  probe.height = 1;
  const ctx = probe.getContext("2d", { willReadFrequently: true });
  if (!ctx) return 1;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
};

const measureLine = (ctx: CanvasRenderingContext2D, line: string, spacing: number) => {
  const chars = Array.from(line);
  return chars.reduce((w, c) => w + ctx.measureText(c).width, 0) + Math.max(0, chars.length - 1) * spacing;
};

const drawLine = (ctx: CanvasRenderingContext2D, line: string, x: number, y: number, spacing: number) => {
  const chars = Array.from(line);
  let cursor = x - measureLine(ctx, line, spacing) / 2;
  chars.forEach((c, i) => {
    ctx.fillText(c, cursor, y);
    cursor += ctx.measureText(c).width + (i === chars.length - 1 ? 0 : spacing);
  });
};

// Draws the text with the font, size, weight and spacing of `source`.
const buildTextCanvas = (source: HTMLElement, text: string, ink: string, width: number, height: number, dpr: number) => {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.floor(width * dpr));
  canvas.height = Math.max(1, Math.floor(height * dpr));
  const ctx = canvas.getContext("2d");
  const cs = getComputedStyle(source);
  if (!ctx) return { canvas, ink };

  let fontSize = parseFloat(cs.fontSize) || 96;
  let spacing = cs.letterSpacing === "normal" ? 0 : parseFloat(cs.letterSpacing) || 0;
  let lineHeight = parseFloat(cs.lineHeight);
  if (!Number.isFinite(lineHeight)) lineHeight = fontSize * 0.92;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = ink;
  const lines = text.split("\n");
  const applyFont = () => (ctx.font = `${cs.fontWeight} ${fontSize}px ${cs.fontFamily}`);
  applyFont();

  const widest = Math.max(...lines.map((l) => measureLine(ctx, l, spacing)), 1);
  const fit = Math.min(1, (width * 0.96) / widest, (height * 0.9) / Math.max(lineHeight * lines.length, 1));
  if (fit < 1) {
    fontSize *= fit;
    spacing *= fit;
    lineHeight *= fit;
    applyFont();
  }
  const startY = height / 2 - (lineHeight * (lines.length - 1)) / 2;
  lines.forEach((l, i) => drawLine(ctx, l, width / 2, startY + i * lineHeight, spacing));
  return { canvas, ink };
};

type Options = {
  warpStrength: number;
  warpScale: number;
  speed: number;
  lens: string;
  pointerInfluence: number;
  pointerStrength: number;
  refraction: number;
  chromatic: number;
  idleDrift: number;
  ripple: boolean;
  clickRipple: boolean;
  intro: boolean;
};

const DEFAULTS: Options = {
  warpStrength: 0.08,
  warpScale: 1.7,
  speed: 0.55,
  lens: "bulge",
  pointerInfluence: 0.42,
  pointerStrength: 0.38,
  refraction: 0.018,
  chromatic: 0,
  idleDrift: 0.2,
  ripple: true,
  clickRipple: true,
  intro: true,
};

// `container` holds the visible text (`source`); the canvas is laid over it and the
// source text turns transparent only once WebGL works, so without it nothing changes.
export function mountWarpText(container: HTMLElement, source: HTMLElement, opts: Partial<Options> = {}) {
  if (container.dataset.warpInit === "1") return;
  container.dataset.warpInit = "1";
  const o = { ...DEFAULTS, ...opts };
  const text = source.textContent?.trim() || "";
  // read before the source text is made transparent below
  const ink = getComputedStyle(source).color;

  let renderer: Renderer;
  try {
    renderer = new Renderer({ webgl: 2, alpha: true, premultipliedAlpha: true, antialias: true, dpr: Math.min(devicePixelRatio || 1, 2) });
  } catch {
    return;
  }
  const gl = renderer.gl;
  if (!(gl instanceof WebGL2RenderingContext)) return;
  gl.clearColor(0, 0, 0, 0);
  const canvas = gl.canvas as HTMLCanvasElement;
  Object.assign(canvas.style, { position: "absolute", inset: "0", width: "100%", height: "100%", display: "block" });
  canvas.setAttribute("aria-hidden", "true");
  container.appendChild(canvas);

  let reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const clicks = Array.from({ length: MAX_CLICKS }, () => [0.5, 0.5, 0, 0]);
  const texture = new Texture(gl, { generateMipmaps: false, premultiplyAlpha: true, minFilter: gl.LINEAR, magFilter: gl.LINEAR, wrapS: gl.CLAMP_TO_EDGE, wrapT: gl.CLAMP_TO_EDGE });
  const program = new Program(gl, {
    vertex,
    fragment,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      uTextTexture: { value: texture },
      uResolution: { value: new Float32Array([1, 1]) },
      uPointer: { value: new Float32Array([0.5, 0.5]) },
      uPointerActive: { value: 0 },
      uTime: { value: 0 },
      uWarpStrength: { value: o.warpStrength },
      uWarpScale: { value: o.warpScale },
      uSpeed: { value: o.speed },
      uPointerInfluence: { value: o.pointerInfluence },
      uPointerStrength: { value: o.pointerStrength },
      uRefraction: { value: o.refraction },
      uChromatic: { value: o.chromatic },
      uRipple: { value: o.ripple ? 1 : 0 },
      uMotion: { value: reduceMotion ? 0 : 1 },
      uLens: { value: LENS_MODES[o.lens] ?? 0 },
      uIntro: { value: 0 },
      uReveal: { value: 0 },
      uBackdrop: { value: 0 },
      uClicks: { value: clicks },
    },
  });
  const mesh = new Mesh(gl, { geometry: new Triangle(gl), program });
  const render = () => renderer.render({ scene: mesh });

  let textReady = false;
  let introProgress = o.intro && !reduceMotion ? 0 : 1;
  const rasterize = async () => {
    await document.fonts?.ready;
    const rect = container.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const raster = buildTextCanvas(source, text, ink, rect.width, rect.height, Math.min(devicePixelRatio || 1, 2));
    texture.image = raster.canvas;
    texture.needsUpdate = true;
    program.uniforms.uBackdrop.value = getLuminance(raster.ink) < 0.5 ? 1 : 0;
    textReady = true;
    source.style.color = "transparent";
    render();
  };

  const resize = () => {
    const rect = container.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    renderer.dpr = Math.min(devicePixelRatio || 1, 2);
    renderer.setSize(rect.width, rect.height);
    program.uniforms.uResolution.value[0] = gl.drawingBufferWidth;
    program.uniforms.uResolution.value[1] = gl.drawingBufferHeight;
    rasterize();
  };

  const pointer = { x: 0.5, y: 0.5, tx: 0.5, ty: 0.5, active: 0, target: 0 };
  canvas.addEventListener("pointermove", (e) => {
    if (e.pointerType === "touch") return;
    const r = canvas.getBoundingClientRect();
    pointer.tx = (e.clientX - r.left) / r.width;
    pointer.ty = 1 - (e.clientY - r.top) / r.height;
    pointer.target = 1;
  });
  canvas.addEventListener("pointerleave", () => (pointer.target = 0));
  let clickSlot = 0;
  canvas.addEventListener("pointerdown", (e) => {
    if (!o.clickRipple) return;
    const r = canvas.getBoundingClientRect();
    const c = clicks[clickSlot];
    clickSlot = (clickSlot + 1) % clicks.length;
    c[0] = (e.clientX - r.left) / r.width;
    c[1] = 1 - (e.clientY - r.top) / r.height;
    c[2] = 0;
    c[3] = reduceMotion ? 0.35 : 1;
  });
  matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change", (e) => {
    reduceMotion = e.matches;
    program.uniforms.uMotion.value = reduceMotion ? 0 : 1;
  });

  const start = performance.now();
  let last = 0;
  let raf = 0;
  let visible = true;
  const loop = (now: number) => {
    if (!container.isConnected) return;
    const elapsed = (now - start) / 1000;
    const delta = last ? Math.min(now - last, 50) : 16;
    last = now;
    if (textReady && introProgress < 1) introProgress = Math.min(1, introProgress + delta / INTRO_MS);
    const settle = 1 - introProgress;
    const drift = Math.min(Math.max(o.idleDrift, 0), 1);
    const engaged = pointer.target > 0;
    const idleX = 0.5 + Math.sin(elapsed * 0.33) * (0.08 + drift * 0.2);
    const idleY = 0.5 + Math.cos(elapsed * 0.27) * (0.06 + drift * 0.2);
    const follow = 1 - Math.exp(-delta / (engaged ? 130 : 470));
    pointer.x += ((engaged ? pointer.tx : idleX) - pointer.x) * follow;
    pointer.y += ((engaged ? pointer.ty : idleY) - pointer.y) * follow;
    pointer.active += ((engaged ? 1 : drift) - pointer.active) * (1 - Math.exp(-delta / 270));
    clicks.forEach((c) => {
      if (c[3] <= 0) return;
      c[2] += delta / 1000;
      if (c[2] > RIPPLE_LIFE) c[3] = 0;
    });
    const u = program.uniforms;
    u.uPointer.value[0] = pointer.x;
    u.uPointer.value[1] = pointer.y;
    u.uPointerActive.value = reduceMotion ? pointer.active * 0.35 : pointer.active;
    u.uTime.value = reduceMotion ? 0 : elapsed;
    u.uIntro.value = settle * settle * settle;
    u.uReveal.value = textReady ? smooth(Math.min(1, introProgress / 0.45)) : 0;
    render();
    raf = visible && !document.hidden ? requestAnimationFrame(loop) : 0;
  };
  const wake = () => {
    if (!raf && visible && !document.hidden) raf = requestAnimationFrame(loop);
  };
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    wake();
  }).observe(container);
  document.addEventListener("visibilitychange", wake);
  new ResizeObserver(resize).observe(container);
  resize();
  wake();
}
