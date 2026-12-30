import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { ThemeId, ThemeMode } from '../types/ledger';

/**
 * Expend split-loop emblem (single-shape mask for WebGL2 optical glass refraction).
 */
export const EXPEND_EMBLEM_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><path d="M 142 222 C 152 154 200 120 258 120 C 326 120 370 166 370 232 C 370 248 358 258 342 258 L 226 258" fill="none" stroke="#ffffff" stroke-width="64" stroke-linecap="round" stroke-linejoin="round"/><path d="M 144 294 C 156 354 202 392 264 392 C 306 392 338 376 358 352" fill="none" stroke="#ffffff" stroke-width="64" stroke-linecap="round"/></svg>`;

export const LAUNCH_REVEAL_SESSION_KEY = 'expend_launch_reveal_done_v1';

export function shouldPlayLaunchReveal(hasDeepLink: boolean): boolean {
  if (typeof window === 'undefined') return false;
  if (hasDeepLink) return false;
  try {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false;
    return window.sessionStorage.getItem(LAUNCH_REVEAL_SESSION_KEY) !== '1';
  } catch {
    return false;
  }
}

export function markLaunchRevealDone(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(LAUNCH_REVEAL_SESSION_KEY, '1');
  } catch {
    // Ignore storage denial
  }
}

interface GlassTuning {
  opticalDepth: number;
  dispersion: number;
  colorBleed: number;
  doubleBevel: number;
  bevelWidth: number;
  corner: number;
  cornerPull: number;
  cornerWidth: number;
  cornerFocus: number;
  edgeSmear: number;
  stretch: number;
  tilt: number;
  bulge: number;
  specular: number;
  halo: number;
  shadow: number;
  ripple: number;
  bounce: number;
  response: number;
  startSize: number;
  startZoom: number;
  glide: number;
  present: number;
  drift: number;
  swell: number;
  focus: number;
  sheen: number;
  lightTurn: number;
}

interface Settings extends GlassTuning {
  tileSize: number;
  logoScale: number;
  finalScale: number;
  logoOffset: [number, number];
  iconPlate: boolean;
  keepPlate: boolean;
  background: string;
  plateColor: string;
  logoColor: string;
}

// Unified ~1.18s single-timeline reveal tuned for fluid mobile ARM64 launch
const FAST_BASE: GlassTuning = {
  opticalDepth: 0.92,
  dispersion: 1.25,
  colorBleed: 0.85,
  doubleBevel: 1,
  bevelWidth: 0.16,
  corner: 4.8,
  cornerPull: 1.65,
  cornerWidth: 1.75,
  cornerFocus: 0.48,
  edgeSmear: 1.65,
  stretch: 0.05,
  tilt: 0.22,
  bulge: 0.85,
  specular: 1.0,
  halo: 0.55,
  shadow: 0.6,
  ripple: 0.72,
  bounce: 0.06,
  response: 0.34,
  startSize: 0.34,
  startZoom: 1.88,
  glide: 0.68,
  present: 0.78,
  drift: 0.05,
  swell: 0.34,
  focus: 0.65,
  sheen: 0.95,
  lightTurn: 0.8,
};

function resolveSplashSettings(themeId: ThemeId, mode: ThemeMode): Settings {
  const isDark = mode === 'dark';
  if (themeId === 'nothing-lucent') {
    return {
      ...FAST_BASE,
      tileSize: 204,
      logoScale: 0.68,
      finalScale: 0.94,
      logoOffset: [0, 0],
      iconPlate: true,
      keepPlate: false,
      opticalDepth: 0.6,
      dispersion: 0.45,
      colorBleed: 0.2,
      corner: 5.4,
      bevelWidth: 0.18,
      halo: isDark ? 0.35 : 0,
      shadow: isDark ? 0 : 0.4,
      background: isDark ? '#000000' : '#F4F4F4',
      plateColor: isDark ? '#141414' : '#FFFFFF',
      logoColor: isDark ? '#FFFFFF' : '#0B0B0B',
    };
  }
  if (themeId === 'ios-liquid') {
    return {
      ...FAST_BASE,
      tileSize: 216,
      logoScale: 0.68,
      finalScale: 0.96,
      logoOffset: [0, 0],
      iconPlate: isDark,
      keepPlate: false,
      opticalDepth: isDark ? 0.82 : 1.02,
      dispersion: isDark ? 0.95 : 1.35,
      colorBleed: isDark ? 0.5 : 0.95,
      corner: 4.9,
      bevelWidth: isDark ? 0.2 : 0.15,
      halo: isDark ? 0.7 : 0,
      shadow: isDark ? 0 : 0.75,
      background: isDark ? '#000000' : '#F2F2F7',
      plateColor: isDark ? '#1C1C1E' : '#FFFFFF',
      logoColor: isDark ? '#FFFFFF' : '#007AFF',
    };
  }
  return {
    ...FAST_BASE,
    tileSize: 212,
    logoScale: 0.68,
    finalScale: 0.94,
    logoOffset: [0, 0],
    iconPlate: isDark,
    keepPlate: false,
    opticalDepth: isDark ? 0.76 : 0.96,
    dispersion: isDark ? 0.85 : 1.2,
    colorBleed: isDark ? 0.45 : 0.8,
    halo: isDark ? 0.6 : 0,
    shadow: isDark ? 0 : 0.65,
    background: isDark ? '#0B0B0D' : '#F6F5F8',
    plateColor: isDark ? '#141418' : '#FFFFFF',
    logoColor: isDark ? '#F5F5F8' : '#111114',
  };
}

// 256px SDF runs ~16x faster (~4-6ms) on mobile ARM64 CPU while remaining silky under R16F linear filtering.
const TEX = 256;
const BOX = 0.74;
const TAIL = 0.40;

interface LogoData {
  canvas: HTMLCanvasElement;
  sdf: Float32Array;
}

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('GlassReveal: emblem failed to load'));
    img.src = src;
  });
}

function svgToDataUrl(text: string): string {
  const svg = new DOMParser().parseFromString(text, 'image/svg+xml').documentElement;
  svg.setAttribute('width', String(TEX));
  svg.setAttribute('height', String(TEX));
  const out = new XMLSerializer().serializeToString(svg).replace(/currentColor/g, '#ffffff');
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(out);
}

function fitToTexture(source: CanvasImageSource, sw: number, sh: number): HTMLCanvasElement {
  const tmp = document.createElement('canvas');
  tmp.width = tmp.height = TEX;
  const tc = tmp.getContext('2d', { willReadFrequently: true })!;
  const s0 = Math.min(TEX / sw, TEX / sh);
  const dx0 = (TEX - sw * s0) / 2;
  const dy0 = (TEX - sh * s0) / 2;
  tc.drawImage(source, dx0, dy0, sw * s0, sh * s0);
  const d = tc.getImageData(0, 0, TEX, TEX).data;

  let x0 = TEX;
  let y0 = TEX;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < TEX; y++) {
    for (let x = 0; x < TEX; x++) {
      if (d[(y * TEX + x) * 4 + 3] > 8) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return tmp;
  const bw = x1 - x0 + 1;
  const bh = y1 - y0 + 1;
  const s = (TEX * BOX) / Math.max(bw, bh);

  const out = document.createElement('canvas');
  out.width = out.height = TEX;
  const oc = out.getContext('2d', { willReadFrequently: true })!;
  oc.imageSmoothingQuality = 'high';
  oc.drawImage(source, TEX / 2 - (x0 + bw / 2 - dx0) * s, TEX / 2 - (y0 + bh / 2 - dy0) * s, sw * s0 * s, sh * s0 * s);
  return out;
}

function edt1d(grid: Float64Array, offset: number, stride: number, f: Float64Array, v: Uint16Array, z: Float64Array, INF: number) {
  v[0] = 0;
  z[0] = -INF;
  z[1] = INF;
  f[0] = grid[offset];
  for (let q = 1, k = 0, s = 0; q < TEX; q++) {
    f[q] = grid[offset + q * stride];
    const q2 = q * q;
    do {
      const r = v[k];
      s = (f[q] - f[r] + q2 - r * r) / (q - r) / 2;
    } while (s <= z[k] && --k > -1);
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = INF;
  }
  for (let q = 0, k = 0; q < TEX; q++) {
    while (z[k + 1] < q) k++;
    const r = v[k];
    const qr = q - r;
    grid[offset + q * stride] = f[r] + qr * qr;
  }
}

function buildSdf(canvas: HTMLCanvasElement): Float32Array {
  const n = TEX * TEX;
  const alpha = canvas.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, TEX, TEX).data;
  const INF = 1e20;
  const outer = new Float64Array(n);
  const inner = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = alpha[i * 4 + 3] / 255;
    if (a >= 1) {
      outer[i] = 0;
      inner[i] = INF;
    } else if (a <= 0) {
      outer[i] = INF;
      inner[i] = 0;
    } else {
      const dd = 0.5 - a;
      outer[i] = dd > 0 ? dd * dd : 0;
      inner[i] = dd < 0 ? dd * dd : 0;
    }
  }
  const f = new Float64Array(TEX);
  const z = new Float64Array(TEX + 1);
  const v = new Uint16Array(TEX);
  for (let x = 0; x < TEX; x++) edt1d(outer, x, TEX, f, v, z, INF);
  for (let y = 0; y < TEX; y++) edt1d(outer, y * TEX, 1, f, v, z, INF);
  for (let x = 0; x < TEX; x++) edt1d(inner, x, TEX, f, v, z, INF);
  for (let y = 0; y < TEX; y++) edt1d(inner, y * TEX, 1, f, v, z, INF);
  const sdf = new Float32Array(n);
  for (let i = 0; i < n; i++) sdf[i] = (Math.sqrt(outer[i]) - Math.sqrt(inner[i])) / TEX;
  return sdf;
}

let cachedLogoJob: Promise<LogoData> | null = null;
function loadEmblem(): Promise<LogoData> {
  if (!cachedLogoJob) {
    cachedLogoJob = loadImage(svgToDataUrl(EXPEND_EMBLEM_SVG)).then((img) => {
      const canvas = fitToTexture(img, img.naturalWidth || TEX, img.naturalHeight || TEX);
      return { canvas, sdf: buildSdf(canvas) };
    });
    cachedLogoJob.catch(() => {
      cachedLogoJob = null;
    });
  }
  return cachedLogoJob;
}

// Pre-warm SDF before React mounts when launch reveal is expected (0ms cost on returning reloads)
if (typeof window !== 'undefined' && shouldPlayLaunchReveal(false)) {
  void loadEmblem();
}

// Single-pass WebGL2 shader ported from zanwei/glass-icon-reveal (MIT)
const VERT = `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }`;

const FRAG = `#version 300 es
precision highp float;
out vec4 outColor;

uniform vec2 uCenter;
uniform float uTile;
uniform sampler2D uSdf;
uniform float uBoxFrac;

uniform float uPlateScale;
uniform float uShapeN;
uniform float uCornerN;
uniform float uOptics;
uniform float uPlateAlpha;
uniform float uLogoHalf;
uniform vec2 uLogoOff;
uniform float uBold;
uniform float uBlur;
uniform float uFrost;
uniform float uDome;
uniform float uDrop;
uniform float uPinch;
uniform float uTilt;
uniform float uRim;
uniform float uHalo;
uniform float uShadow;
uniform float uGhost;
uniform float uRipR;
uniform float uRipA;
uniform float uBare;
uniform float uReach;
uniform float uCornerPull;
uniform float uStreak;
uniform float uWiden;
uniform float uSlab;
uniform float uEtaSpread;
uniform float uFocus;
uniform float uFocusK;
uniform float uFocusSplit;
uniform float uRimLine;
uniform float uCornerOn;
uniform float uDissolve;
uniform float uGlow;
uniform float uFaceDisp;
uniform float uVivid;

uniform float uDisp;
uniform float uDouble;
uniform float uBevelW;
uniform float uSpec;
uniform float uIconPlate;
uniform float uLightScene;
uniform float uLightGlass;
uniform float uKeep;
uniform float uSheen;
uniform float uSweep;
uniform float uLightAng;

uniform vec3 uBg;
uniform vec3 uPlateCol;
uniform vec3 uLogoCol;

float px;

vec2 rot(vec2 v, float a) { float c = cos(a), s = sin(a); return vec2(c * v.x - s * v.y, s * v.x + c * v.y); }

float logoAlpha(vec2 q, float blur, float aa) {
  float L = uLogoHalf;
  float k = 0.5 * uBoxFrac / L;
  vec2 uv = vec2(0.5 + (q.x - uLogoOff.x) * k, 0.5 - (q.y - uLogoOff.y) * k);
  float d = texture(uSdf, uv).r / k;
  float w = 0.75 * aa + blur;
  return 1.0 - smoothstep(-w, w, d - uBold * L);
}

float shape(vec2 p, float scale, float n, out vec2 nOut, out float g, out vec2 dg) {
  vec2 pp = p / scale;
  vec2 a = max(abs(pp), vec2(1e-6));
  g = pow(pow(a.x, n) + pow(a.y, n), 1.0 / n);
  dg = sign(pp) * pow(a, vec2(n - 1.0)) * pow(max(g, 1e-6), 1.0 - n);
  float dgl = max(length(dg), 1e-6);
  nOut = dg / dgl;
  return (g - 1.0) / dgl * scale;
}

float contourRadius(vec2 p, float scale, float n) {
  vec2 a = max(abs(p / scale), vec2(1e-4));
  vec2 a1 = pow(a, vec2(n - 1.0));
  vec2 a2 = pow(a, vec2(n - 2.0));
  float k = (n - 1.0) * (a2.x * a1.y * a1.y + a2.y * a1.x * a1.x) / pow(max(dot(a1, a1), 1e-30), 1.5);
  return scale / max(k, 1e-3);
}

vec2 refractSample(float x, float bwF, float eta, float R, vec2 dirOut, vec2 p, float dome, float offMul) {
  float u = clamp(1.0 - x, 0.0, 0.995);
  float th = asin(u), thr = asin(u / eta);
  float z = uSlab + bwF * sqrt(1.0 - u * u);
  float off = offMul * z * tan(th - thr);
  off = off / (1.0 + off / (6.0 * R));
  return p - (dirOut * off + p * dome) * uOptics;
}

float gauss(float x, float c, float w) { float d = (x - c) / w; return exp(-0.5 * d * d); }
float band(float x, float a, float b, float w) { return smoothstep(a - w, a, x) * (1.0 - smoothstep(b, b + w, x)); }
float bump(float x, float c, float w) { float d = (x - c) / w; return exp(-0.5 * d * d); }
vec3 spectrum(float x) {
  return vec3(bump(x, 0.34, 0.2) + 0.08 * bump(x, 0.93, 0.05), bump(x, 0.58, 0.1), bump(x, 0.8, 0.11));
}
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

void main() {
  px = 2.0 / uTile;
  vec2 p = (gl_FragCoord.xy - uCenter) * px;

  float plainA = logoAlpha(p, uBlur, px);
  vec3 plain = mix(uBg, uLogoCol, plainA * uBare);

  vec2 nOut, dg; float g;
  float sd = shape(p, uPlateScale, uShapeN, nOut, g, dg);
  float s = -sd;
  float bw = max(uBevelW, 0.004) * uPlateScale;
  float x = clamp(s / bw, 0.0, 1.0);
  float R = contourRadius(p, uPlateScale, uShapeN);
  vec2 pq = p * p;
  float diag = 4.0 * pq.x * pq.y / max((pq.x + pq.y) * (pq.x + pq.y), 1e-6);
  float tilt = mix(1.0 - uTilt, 1.0, smoothstep(-0.02, 0.02, p.x * p.y));
  float pinchPart = uPinch * min(g * g, 1.0) * diag * diag * tilt;
  float dome = uDome * (1.0 - min(g * g, 1.0)) + pinchPart;
  vec2 dirOut = normalize(mix(nOut, p / max(length(p), 1e-4), 0.2));
  float cornerness = max(smoothstep(0.1, 0.9, 4.0 * nOut.x * nOut.x * nOut.y * nOut.y), smoothstep(0.15, 0.75, diag));
  float offMul = 1.0 + 0.4 * max(uCornerPull - 1.0, 0.0) * tilt * cornerness * uCornerOn;
  vec2 focus = sign(p) * (pow(0.5, 1.0 / uShapeN) - uFocus * 0.70710678) * uPlateScale;
  float focusW = tilt * cornerness * uOptics * uCornerOn;
  float bwF = max(uReach, 0.004) * (1.0 + uWiden * tilt * cornerness * uCornerOn);
  float xf = clamp(s / bwF, 0.0, 1.0);
  vec2 qc = refractSample(xf, bwF, 1.5, R, dirOut, p, dome, offMul);
  float foot = max(max(length(dFdx(qc)), length(dFdy(qc))), 0.25 * px);

  vec3 bg = uBg;
  vec3 lift = mix(uBg + vec3(0.06), mix(uBg, vec3(1.0), 0.55), uLightScene);
  if (uGhost > 0.001) {
    vec2 gn, gdg; float gg;
    float gsd = shape(p, 1.0, uCornerN, gn, gg, gdg);
    bg = mix(bg, lift, uGhost * 0.12 * (1.0 - smoothstep(-0.16, 0.14, gsd)));
    bg *= 1.0 - uGhost * 0.03 * uLightScene * exp(-max(gsd, 0.0) / 0.12) * step(0.0, gsd);
  }
  float outside = max(sd, 0.0);
  if (uRipA > 0.001) {
    float d0 = (uRipR - 1.0) * uPlateScale;
    float rx = (sd - d0) / 0.022;
    float ring = exp(-rx * rx);
    bg += uRipA * ring * (0.04 * (0.55 + 0.45 * dot(nOut, normalize(vec2(-0.5, 0.8))))) * mix(0.5, 1.0, uLightScene);
    bg -= uRipA * 0.016 * uLightScene * exp(-(rx - 1.6) * (rx - 1.6));
  }
  float shadowFall = max(sd, 0.0) / (0.9 * uPlateScale);
  bg *= 1.0 - uShadow * 0.03 * exp(-shadowFall * shadowFall) * step(0.0, sd);
  vec3 haloCol = mix(vec3(0.62, 0.69, 0.80), vec3(1.0), uLightScene);
  bg = mix(bg, haloCol, clamp(uHalo * (0.30 * exp(-outside / (0.025 * uPlateScale)) + 0.07 * exp(-outside / (0.12 * uPlateScale))), 0.0, 1.0) * step(0.0, sd));

  vec3 col = bg;
  float soft = px + uBlur * 0.8 + 0.06 * uDissolve * (1.0 - uKeep) * uPlateScale;
  if (sd < soft) {
    float y1 = 1.0 - x;
    const float K = 2.6;
    float base1 = max(1.0 - pow(y1, K), 1e-4);
    float db = min(pow(y1, K - 1.0) * pow(base1, 1.0 / K - 1.0), 25.0);
    float s1 = bw * 0.62;
    float w2 = bw * 0.22;
    float t2 = clamp((s - s1) / w2, -1.0, 1.0);
    float dh2 = uDouble * bw * 0.16;
    float dd = dh2 * 0.5 * cos(t2 * 1.5707963) * 1.5707963 / w2 * step(abs(t2), 0.999);
    vec2 gDome = -uDome * 2.0 * g * dg * step(g, 1.0);
    vec2 grad = -(db + dd) * nOut + gDome;

    vec3 back = mix(uBg, uPlateCol, uIconPlate);
    vec3 liftG = mix(back + vec3(0.06), mix(back, vec3(1.0), 0.55), uLightGlass);
    float rblur = uBlur + 0.05 * length(qc - p) + min(uGlow * uOptics * (1.0 - xf) * foot / px, 0.04);

    float cornerW = smoothstep(0.1, 0.9, 4.0 * nOut.x * nOut.x * nOut.y * nOut.y);
    float streak = 0.35 * uStreak * bw * mix(0.15, 1.0, cornerW) * pow(1.0 - xf, 1.5) * uOptics;
    vec2 tangent = vec2(-nOut.y, nOut.x);
    vec3 acc = vec3(0.0), wsum = vec3(0.0);
    for (int i = 0; i < 16; i++) {
      float lam = (float(i) + 0.5) / 16.0;
      float c = uDisp * (1.0 - 2.0 * lam);
      vec2 along = tangent * (streak * 2.0 * (fract(float(i) * 0.618034 + 0.31) - 0.5));
      float cf = uDisp * (1.0 - 2.0 * lam) * (lam > 0.5 ? 1.0 : 0.5);
      vec2 sp = refractSample(xf, bwF, 1.5 + uEtaSpread * c, R, dirOut, p + along,
                              dome + pinchPart * 0.3 * c, offMul);
      vec2 focusL = focus - sign(p) * (0.70710678 * uFocusSplit * c * uPlateScale);
      float wFocus = pow(1.0 - xf, uFocusK) * smoothstep(0.0, uRimLine * (1.0 + 0.6 * c), xf);
      sp = mix(sp, mix(p + along, focusL, wFocus), focusW);
      float faceOnly = smoothstep(0.7, 1.0, xf) * uOptics;
      sp *= 1.0 + uFaceDisp * cf * faceOnly;
      float la = logoAlpha(sp, rblur + 0.12 * streak + uFaceDisp * 0.5 * max(c, 0.0) * faceOnly, foot);
      vec3 w = spectrum(lam);
      acc += mix(back, uLogoCol, la) * w;
      wsum += w;
    }
    vec3 trans = acc / wsum;
    float tl = dot(trans, vec3(0.2126, 0.7152, 0.0722));
    trans = clamp(tl + (trans - tl) * (1.0 + uVivid * uOptics), 0.0, 1.0);
    float hazeLum = dot(trans, vec3(0.2126, 0.7152, 0.0722));
    float hazeGate = mix(1.0 - smoothstep(0.25, 0.75, hazeLum), smoothstep(0.25, 0.75, hazeLum), uLightGlass);
    trans = mix(trans, liftG, uFrost * 0.45 * hazeGate);

    float glassAmt = pow(1.0 - uDissolve, 1.5);
    float lit = uSpec * glassAmt;
    vec3 rimCol = mix(vec3(0.80, 0.87, 0.97), vec3(1.0), uLightGlass);

    float sc = uPlateScale;
    float tLum = dot(trans, vec3(0.2126, 0.7152, 0.0722));
    float lightOnly = smoothstep(0.35, 0.85, tLum);
    float hw = smoothstep(-0.85, 0.5, dot(nOut, rot(vec2(0.5, 0.866), uLightAng)));
    float tileBand = band(s, 0.016 * sc, 0.075 * sc, 0.022 * sc);
    float dropBand = (1.0 - smoothstep(0.06 * sc, 0.13 * sc, s)) * smoothstep(0.0, 0.004 * sc, s);
    float glow = mix(0.32 * tileBand, 0.75 * dropBand, uDrop) * lightOnly;
    float edgeLine = gauss(s, 0.005 * sc, 0.0045 * sc);
    float lip = gauss(s, 0.15 * sc, 0.007 * sc) * uDouble * (1.0 - uDrop);
    vec3 lightGlass = mix(trans, vec3(1.0), glow * glassAmt);
    lightGlass += (0.075 * hw * edgeLine + 0.06 * (0.4 + 0.6 * hw) * lip) * lit;
    lightGlass *= 1.0 - 0.05 * (1.0 - hw) * edgeLine * glassAmt * (1.0 - uDrop);
    lightGlass = mix(lightGlass, vec3(1.0), 0.55 * uDrop * glassAmt * edgeLine);

    vec3 Nl = normalize(vec3(-grad, 1.0));
    float edge = 1.0 - Nl.z;
    vec2 ldir = rot(normalize(vec2(-0.62, 0.78)), uLightAng);
    float side = dot(nOut, ldir);
    float fres = pow(edge, 1.5);
    vec3 rim = rimCol * fres * (0.35 + 0.65 * max(side, -side * 0.8)) * uRim * 0.65;
    vec3 Hv = normalize(normalize(vec3(-0.45, 0.6, 0.66)) + vec3(0.0, 0.0, 1.0));
    float spc = pow(max(dot(Nl, Hv), 0.0), 140.0) * 0.8 * smoothstep(0.0, 0.25, y1);
    vec3 darkGlass = trans * (1.0 - 0.25 * fres) + (rim + vec3(spc)) * lit;
    darkGlass = mix(darkGlass, rimCol, uDrop * 0.4 * uSpec * (1.0 - smoothstep(0.0, 0.1 * uPlateScale, s)));
    vec3 glass = mix(darkGlass, lightGlass, uLightGlass);

    float sweepD = dot(p / uPlateScale, normalize(vec2(0.8, 0.6))) - uSweep;
    float sheen = uSheen * glassAmt * exp(-sweepD * sweepD / 0.03) * (0.55 + 0.45 * (1.0 - x));
    glass = mix(glass, vec3(1.0), sheen * mix(0.22, 0.42, uLightGlass));

    float cov = clamp(0.5 - sd / soft, 0.0, 1.0);
    col = mix(bg, glass, cov);
  }

  vec3 outc = mix(plain, col, uPlateAlpha);
  outc += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
  outColor = vec4(outc, 1.0);
}`;

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const smoother = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * t * (t * (t * 6 - 15) + 10);
};
function hexToRgb(hex: string): [number, number, number] {
  let h = hex.replace('#', '');
  if (h.length === 3) h = h.replace(/./g, '$&$&');
  const v = parseInt(h.slice(0, 6), 16) || 0;
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
}
const luminance = ([r, g, b]: number[]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

function spring(t: number, response: number, damping: number): number {
  if (t <= 0) return 0;
  const w = (2 * Math.PI) / response;
  if (damping >= 1) return 1 - Math.exp(-w * t) * (1 + w * t);
  const wd = w * Math.sqrt(1 - damping * damping);
  return 1 - Math.exp(-damping * w * t) * (Math.cos(wd * t) + ((damping * w) / wd) * Math.sin(wd * t));
}

const reachCache = new Map<string, number>();
function timeToReach(level: number, response: number, damping: number): number {
  const key = `${level}/${response}/${damping}`;
  let t = reachCache.get(key);
  if (t === undefined) {
    let lo = 0;
    let hi = 2.5;
    for (let i = 0; i < 36; i++) {
      const mid = (lo + hi) / 2;
      if (spring(mid, response, damping) < level) lo = mid;
      else hi = mid;
    }
    t = hi;
    reachCache.set(key, t);
  }
  return t;
}

function frameAt(T: number, P: Settings) {
  const tx = P.present;
  const damping = 1 - P.bounce;
  const grow = spring(T + 0.01, P.response, damping);
  const tl = Math.max(0.05, timeToReach(0.85, P.response, damping) - 0.01);
  const tm = Math.max(0.08, timeToReach(0.92, P.response, damping) - 0.01);
  const morph = spring(T - tm, 0.34, 1);
  const drop = 1 - smooth(0.04, 1, morph);
  const appear = smoother(0, 0.09, T);
  const drift = P.drift * spring(T - 0.14, 1.0, 1);
  const zoomIn = 0.30 * spring(T, 0.38, 1) + 0.70 * smoother(0, P.glide, T);
  const settle = spring(T - 0.22, 1.0, 1);
  const exit = spring(T - tx, 0.40, 1);
  const release = spring(T - tx - 0.02, 0.34, 1);
  const dome = 0.14 * P.bulge * (1 - smooth(0.35, 0.9, grow));
  const view = (1 + (P.startZoom - 1) * (1 - zoomIn)) * (1 - 0.04 * settle) * mix(1, P.finalScale, exit);
  const bandW = mix(P.bevelWidth, Math.max(P.bevelWidth, 0.38), drop);
  const plateScale = mix(P.startSize, 1, grow) * (1 + drift) * (1 + 0.10 * release);
  const bg = hexToRgb(P.background);
  return {
    uPlateScale: plateScale,
    uShapeN: mix(2, P.corner, morph),
    uCornerN: P.corner,
    uOptics: 1 - smooth(0.45, 1, release),
    uPlateAlpha: appear * (1 - smooth(0.35, 1, release)),
    uLogoHalf: P.logoScale * view,
    uLogoOff: [P.logoOffset[0] * view, P.logoOffset[1] * view] as [number, number],
    uKeep: 0,
    uSheen: P.sheen,
    uSweep: mix(-1.45, 1.45, smoother(0.24, tx - 0.02, T)),
    uLightAng: P.lightTurn * smoother(0.14, tx + 0.22, T),
    uBold: P.swell * 0.028 * (1 - zoomIn),
    uBlur: P.focus * 0.036 * (1 - smooth(0.22, 0.8, grow)),
    uFrost: P.focus * (1 - smooth(0.35, 0.82, grow)),
    uPinch: 0.35 * P.stretch * smooth(0.1, 0.9, morph) * smooth(0.7, 0.96, zoomIn),
    uTilt: P.tilt,
    uDome: dome,
    uDrop: drop,
    uRim: 1 + 0.75 * drop,
    uHalo: P.halo * (0.5 + 0.5 * drop),
    uShadow: P.shadow * smooth(0.35, 0.75, grow) * (1 - smooth(0, 0.6, morph)),
    uGhost: smooth(0, 0.03, T) * (1 - smooth(0.04, 0.08, T)),
    uRipR: 1 + 1.15 * Math.max(0, T - tl),
    uRipA: P.ripple * smooth(tl, tl + 0.04, T) * Math.exp(-Math.max(0, T - tl) / 0.36),
    uBare: smooth(tx - 0.16, tx, T),
    uReach: bandW * plateScale,
    uCornerPull: P.cornerPull,
    uStreak: P.edgeSmear,
    uWiden: P.cornerWidth,
    uSlab: 0.3 * P.opticalDepth,
    uEtaSpread: 0.06,
    uFocus: P.cornerFocus,
    uFocusK: 1.0,
    uFocusSplit: 0.056 * P.colorBleed,
    uRimLine: 0.09,
    uCornerOn: smooth(0.35, 1, morph),
    uGlow: 0.012 * P.colorBleed,
    uFaceDisp: 0.012 * P.dispersion,
    uVivid: 0.85,
    uDissolve: release,
    uDisp: P.dispersion,
    uDouble: P.doubleBevel,
    uBevelW: bandW * (1 - release),
    uSpec: P.specular,
    uIconPlate: P.iconPlate ? 1 : 0,
    uLightScene: luminance(bg) > 0.5 ? 1 : 0,
    uLightGlass: luminance(P.iconPlate ? hexToRgb(P.plateColor) : bg) > 0.5 ? 1 : 0,
    uBg: bg,
    uPlateCol: hexToRgb(P.plateColor),
    uLogoCol: hexToRgb(P.logoColor),
  };
}

type Frame = ReturnType<typeof frameAt>;

function createRenderer(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl2', { antialias: false, premultipliedAlpha: false, alpha: false });
  if (!gl) return null;
  const compile = (type: number, src: string) => {
    const sh = gl.createShader(type);
    if (!sh) throw new Error('shader alloc failed');
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh) || 'shader');
    return sh;
  };
  const prog = gl.createProgram()!;
  gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) || 'program');
  gl.useProgram(prog);

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'aPos');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

  const U: Record<string, WebGLUniformLocation | null> = {};
  const count = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS) as number;
  for (let i = 0; i < count; i++) {
    const info = gl.getActiveUniform(prog, i)!;
    U[info.name] = gl.getUniformLocation(prog, info.name);
  }

  const sdfTex = gl.createTexture();
  gl.uniform1i(U.uSdf, 0);
  let hasLogo = false;

  return {
    setLogo(logo: LogoData) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, sdfTex);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, TEX, TEX, 0, gl.RED, gl.FLOAT, logo.sdf);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      hasLogo = true;
    },
    render(fr: Frame, w: number, h: number, tilePx: number) {
      if (!hasLogo) return;
      gl.viewport(0, 0, w, h);
      gl.uniform2f(U.uCenter, w / 2, h / 2);
      gl.uniform1f(U.uTile, tilePx);
      gl.uniform1f(U.uBoxFrac, BOX);
      for (const k in fr) {
        const v = fr[k as keyof Frame];
        if (typeof v === 'number' && U[k]) gl.uniform1f(U[k], v);
      }
      gl.uniform3fv(U.uBg, fr.uBg);
      gl.uniform3fv(U.uPlateCol, fr.uPlateCol);
      gl.uniform3fv(U.uLogoCol, fr.uLogoCol);
      gl.uniform2fv(U.uLogoOff, fr.uLogoOff);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}

interface GlassRevealSplashProps {
  themeId: ThemeId;
  mode: ThemeMode;
  onDone: () => void;
}

/**
 * Non-blocking single-timeline WebGL2 optical glass app-open reveal (~1.18s)
 * using Expend's emblem. Pre-warms a 256px SDF on module load, synchronizes
 * droplet morph to spring landing via timeToReach(), and fades out directly
 * inside the rAF loop with zero two-stage hitch or React re-renders.
 */
export const GlassRevealSplash: React.FC<GlassRevealSplashProps> = ({ themeId, mode, onDone }) => {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  const settings = useMemo(() => resolveSplashSettings(themeId, mode), [themeId, mode]);
  const [cssFallback, setCssFallback] = useState(false);
  const finishTimerRef = useRef<number | null>(null);
  const dismissedRef = useRef(false);

  const smoothDismiss = (durationMs = 220) => {
    if (dismissedRef.current) return;
    dismissedRef.current = true;
    markLaunchRevealDone();
    const wrap = wrapRef.current;
    if (wrap) {
      wrap.style.transition = `opacity ${durationMs}ms cubic-bezier(0.22, 1, 0.36, 1), transform ${durationMs}ms cubic-bezier(0.22, 1, 0.36, 1)`;
      wrap.style.opacity = '0';
      wrap.style.transform = 'scale(1.028)';
    }
    finishTimerRef.current = window.setTimeout(() => {
      doneRef.current();
    }, durationMs);
  };

  const finishImmediately = () => {
    if (dismissedRef.current) return;
    dismissedRef.current = true;
    markLaunchRevealDone();
    doneRef.current();
  };

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;

    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.cssText =
      'position:absolute;inset:0;width:100%;height:100%;display:block;opacity:0;transform-origin:center;will-change:transform,opacity';
    wrap.appendChild(canvas);

    let renderer: ReturnType<typeof createRenderer> = null;
    try {
      renderer = createRenderer(canvas);
    } catch {
      renderer = null;
    }

    if (!renderer) {
      canvas.remove();
      setCssFallback(true);
      const t = window.setTimeout(() => smoothDismiss(240), 720);
      return () => {
        window.clearTimeout(t);
        if (finishTimerRef.current) window.clearTimeout(finishTimerRef.current);
      };
    }

    let raf = 0;
    let cancelled = false;
    let elapsed = 0;
    let last = -1;
    const tx = settings.present;
    const end = tx + TAIL;

    const renderFrame = (t: number) => {
      if (!renderer || cancelled) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cw = wrap.clientWidth || window.innerWidth;
      const ch = wrap.clientHeight || window.innerHeight;
      const w = Math.max(1, Math.round(cw * dpr));
      const h = Math.max(1, Math.round(ch * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      const tile = Math.min(settings.tileSize, Math.min(cw, ch) / 1.88);
      renderer.render(frameAt(Math.min(t, end), settings), w, h, tile * dpr);
    };

    const tick = (now: number) => {
      if (cancelled || dismissedRef.current) return;
      if (last < 0) {
        // Ignore shader-compile / texture-upload latency on the very first animated frame
        last = now;
        renderFrame(0);
        canvas.style.opacity = '0';
        raf = window.requestAnimationFrame(tick);
        return;
      }
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      elapsed += dt;
      renderFrame(elapsed);

      // Gentle entrance cross-in during first 85ms (zero pop against matching backdrop)
      canvas.style.opacity = String(smoother(0, 0.085, elapsed));

      // Single continuous exit curve: glass dissolves simultaneously into live Pulse screen
      if (elapsed >= tx) {
        const exitT = smoother(tx, end, elapsed);
        wrap.style.opacity = String(1 - exitT);
        canvas.style.transform = `scale(${(1 + 0.03 * exitT).toFixed(4)})`;
      }

      if (elapsed >= end) {
        finishImmediately();
        return;
      }
      raf = window.requestAnimationFrame(tick);
    };

    // Hard safety cap strictly for stalled WebViews (never clips a healthy 1.18s run)
    const safetyTimer = window.setTimeout(() => smoothDismiss(200), 2800);

    loadEmblem().then(
      (data) => {
        if (cancelled || !renderer) return;
        try {
          renderer.setLogo(data);
          renderFrame(0);
          raf = window.requestAnimationFrame(tick);
        } catch {
          canvas.remove();
          setCssFallback(true);
          window.setTimeout(() => smoothDismiss(220), 560);
        }
      },
      () => {
        if (!cancelled) {
          setCssFallback(true);
          window.setTimeout(() => smoothDismiss(220), 560);
        }
      },
    );

    const onLost = (e: Event) => {
      e.preventDefault();
      if (!cancelled) smoothDismiss(160);
    };
    canvas.addEventListener('webglcontextlost', onLost);

    return () => {
      cancelled = true;
      window.clearTimeout(safetyTimer);
      if (raf) window.cancelAnimationFrame(raf);
      if (finishTimerRef.current) window.clearTimeout(finishTimerRef.current);
      canvas.removeEventListener('webglcontextlost', onLost);
      renderer?.dispose();
      canvas.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      ref={wrapRef}
      role="presentation"
      aria-label="Opening expend"
      onClick={() => smoothDismiss(180)}
      className="fixed inset-0 z-[300] flex items-center justify-center select-none cursor-pointer"
      style={{
        backgroundColor: settings.background,
        willChange: 'opacity, transform',
      }}
    >
      {cssFallback && (
        <div
          className="splash-css-glass-tile flex items-center justify-center"
          style={{
            background:
              mode === 'dark'
                ? 'linear-gradient(145deg, rgba(255,255,255,0.14), rgba(255,255,255,0.03))'
                : 'linear-gradient(145deg, rgba(255,255,255,0.92), rgba(255,255,255,0.58))',
            border: mode === 'dark' ? '1px solid rgba(255,255,255,0.22)' : '1px solid rgba(0,0,0,0.08)',
            boxShadow:
              mode === 'dark'
                ? '0 24px 60px rgba(0,0,0,0.65), inset 0 1px 0 rgba(255,255,255,0.38)'
                : '0 24px 54px rgba(0,0,0,0.12), inset 0 1px 0 rgba(255,255,255,0.95)',
          }}
        >
          <svg viewBox="0 0 512 512" className="w-[62%] h-[62%]" aria-hidden="true">
            <path
              d="M 142 222 C 152 154 200 120 258 120 C 326 120 370 166 370 232 C 370 248 358 258 342 258 L 226 258"
              fill="none"
              stroke={settings.logoColor}
              strokeWidth="62"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M 144 294 C 156 354 202 392 264 392 C 306 392 338 376 358 352"
              fill="none"
              stroke={settings.logoColor}
              strokeWidth="62"
              strokeLinecap="round"
            />
          </svg>
        </div>
      )}
    </div>
  );
};
