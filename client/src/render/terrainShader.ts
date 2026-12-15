// Carte façon parchemin / aquarelle, calculée par pixel sur la carte graphique :
// contours nets à tous les zooms (anticrénelage par fwidth), eau animée avec dégradé vers les rives,
// bosquets d'arbres stylisés, relief des montagnes ombré, grain du papier.
import { BufferImageSource, Geometry, Mesh, Shader, Texture } from 'pixi.js';
import { CONFIG, T, distToSegment, typeAt, type Terrain } from '@tdr/shared';

/** Résolution de la texture de données (altitude, humidité, rivières, gués). */
const DATA_PX = 1024;
/** Distance (unités) encodée dans le canal « rivière ». */
const RIVER_RANGE = 90;
/** Échantillons par côté de texel pour la part couverte par des cases de gué. */
const FORD_SAMPLES = 3;

const vertex = /* glsl */ `#version 300 es
in vec2 aPosition;
in vec2 aUV;
out vec2 vUV;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
void main() {
  mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
  gl_Position = vec4((mvp * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
  vUV = aUV;
}`;

const fragment = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUV;
out vec4 finalColor;
uniform sampler2D uData;
uniform sampler2D uWater;
uniform float uTime;
uniform float uSize;
uniform float uLake;
uniform float uMountain;
uniform float uPeak;
uniform float uForest;
uniform float uRiverHalf;
uniform float uRiverRange;
uniform float uTexel;
uniform float uRockShade;
uniform float uShadeMin;
uniform float uShadeMax;
uniform float uHillShade;
uniform float uHillMin;
uniform float uHillMax;
uniform float uContour;
uniform float uMountEdge;
uniform float uPaperMix;
uniform float uRockDark;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec2 hash2(vec2 p) { return vec2(hash(p), hash(p + 17.31)); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { s += a * vnoise(p); p *= 2.03; a *= 0.5; }
  return s;
}
/** Seuil anticrénelé : net quel que soit le zoom. */
float edge(float v, float th) {
  float w = max(fwidth(v), 1e-5) * 0.75;
  return smoothstep(th - w, th + w, v);
}

const vec3 PAPER = vec3(0.925, 0.878, 0.776);
const vec3 INK = vec3(0.30, 0.24, 0.18);
const vec3 PLAIN = vec3(0.84, 0.86, 0.66);
const vec3 PLAIN2 = vec3(0.90, 0.88, 0.71);
const vec3 FOREST_GROUND = vec3(0.58, 0.68, 0.48);
const vec3 TREE = vec3(0.30, 0.45, 0.30);
const vec3 TREE_LIGHT = vec3(0.55, 0.66, 0.45);
const vec3 MOUNTAIN = vec3(0.72, 0.66, 0.57);
const vec3 PEAK = vec3(0.95, 0.93, 0.89);
const vec3 SAND = vec3(0.87, 0.80, 0.62);
const vec3 WATER_SHALLOW = vec3(0.62, 0.76, 0.76);
const vec3 WATER_DEEP = vec3(0.35, 0.53, 0.64);
const vec3 FORD_WATER = vec3(0.78, 0.86, 0.80);
const vec3 FORD_STONE = vec3(0.86, 0.81, 0.68);

// interpolation bilinéaire faite à la main (indépendante du filtrage de l'échantillonneur)
vec4 bil(sampler2D s, vec2 uv) {
  ivec2 n = textureSize(s, 0);
  vec2 t = uv * vec2(n) - 0.5;
  vec2 f = fract(t);
  ivec2 i = ivec2(floor(t));
  ivec2 mx = n - 1;
  vec4 a = texelFetch(s, clamp(i, ivec2(0), mx), 0);
  vec4 b = texelFetch(s, clamp(i + ivec2(1, 0), ivec2(0), mx), 0);
  vec4 c = texelFetch(s, clamp(i + ivec2(0, 1), ivec2(0), mx), 0);
  vec4 d = texelFetch(s, clamp(i + ivec2(1, 1), ivec2(0), mx), 0);
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
/** (altitude 16 bits, humidité, distance rivière, gué) */
vec4 dataAt(vec2 uv) {
  vec4 a = bil(uData, uv);
  vec4 w = bil(uWater, uv);
  return vec4((a.r * 65280.0 + a.g * 255.0) / 65535.0, a.b, w.r, w.g);
}
float elevAt(vec2 uv) { vec4 a = bil(uData, uv); return (a.r * 65280.0 + a.g * 255.0) / 65535.0; }
/** Échantillon au plus proche (arbres) : moins coûteux. */
vec4 dataNear(vec2 uv) {
  ivec2 n = textureSize(uData, 0);
  ivec2 i = clamp(ivec2(uv * vec2(n)), ivec2(0), n - 1);
  vec4 a = texelFetch(uData, i, 0);
  vec4 w = texelFetch(uWater, i, 0);
  return vec4((a.r * 65280.0 + a.g * 255.0) / 65535.0, a.b, w.r, w.g);
}

void main() {
  vec2 p = vUV * uSize;
  float px = max(fwidth(p.x), fwidth(p.y)); // unités monde par pixel écran
  vec4 d = dataAt(vUV);
  // un peu de bruit fin rend les contours organiques
  float e = d.r + (vnoise(p * 0.045) - 0.5) * 0.006;
  float m = d.g + (vnoise(p * 0.03 + 7.0) - 0.5) * 0.02;
  float rd = d.b * uRiverRange;
  float ford = d.a;

  // relief : ombrage par la pente (lumière du nord-ouest)
  float ex = elevAt(vUV + vec2(uTexel, 0.0)) - elevAt(vUV - vec2(uTexel, 0.0));
  float ey = elevAt(vUV + vec2(0.0, uTexel)) - elevAt(vUV - vec2(0.0, uTexel));
  float slope = (ex + ey);

  float paper = fbm(p * 0.012) * 0.6 + fbm(p * 0.09) * 0.4;
  vec3 col = mix(PLAIN, PLAIN2, smoothstep(0.35, 0.75, fbm(p * 0.004 + 3.0)));

  // forêts : sol plus vert puis arbres
  float forest = edge(m, uForest) * (1.0 - edge(e, uMountain));
  col = mix(col, FOREST_GROUND, forest * 0.85);

  // montagnes et sommets, avec ombrage marqué et courbes de niveau à l'encre
  float mount = edge(e, uMountain);
  float peak = edge(e, uPeak);
  vec3 rock = mix(MOUNTAIN * uRockDark, PEAK, peak);
  float shade = clamp(1.0 - slope * uRockShade, uShadeMin, uShadeMax);
  rock *= shade;
  col = mix(col, rock, mount);
  col *= mix(clamp(1.0 - slope * uHillShade, uHillMin, uHillMax), 1.0, mount);
  float lv = e * 46.0;
  float cl = abs(fract(lv) - 0.5);
  float cw = fwidth(lv);
  float contourLine = 1.0 - smoothstep(cw * 0.6, cw * 1.4, 0.5 - cl);
  col = mix(col, INK, contourLine * mount * uContour);
  // liseré à la limite de la montagne
  float mEdge = 1.0 - smoothstep(0.0, fwidth(e) * 1.6, abs(e - uMountain));
  col = mix(col, INK, mEdge * uMountEdge);

  // arbres stylisés : un point par cellule, conservé si la cellule est en forêt
  // (évalué un peu au-delà du masque pour que les houppiers débordent sans être coupés)
  if (m > uForest - 0.08 && e < uMountain + 0.02) {
    float cell = 19.0;
    vec2 g = floor(p / cell);
    float best = 0.0; vec3 tc = col;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 c = g + vec2(i, j);
      vec2 h = hash2(c);
      vec2 tp = (c + 0.2 + h * 0.6) * cell;
      // échantillon bilinéaire : le bord de forêt suit la rive en courbe, sans créneaux
      vec4 td = dataAt(tp / uSize);
      if (td.g < uForest + 0.004 || td.r >= uMountain || td.r < uLake + 0.005 || td.b * uRiverRange < uRiverHalf + 8.0) continue;
      float r = cell * (0.42 + hash(c + 3.3) * 0.22);
      vec2 dv = p - tp;
      // ombre portée vers le sud-est
      float sd = length(dv - vec2(3.0, 4.0)) - r;
      float shadowA = 1.0 - smoothstep(-2.0, 2.0, sd);
      float dd = length(dv) - r;
      float aa = px;
      float inside = 1.0 - smoothstep(-aa, aa, dd);
      float rim = 1.0 - smoothstep(0.0, aa * 1.5, abs(dd + 0.8));
      if (shadowA > 0.0 && inside < 0.5) tc = mix(tc, tc * 0.78, shadowA * 0.6);
      if (inside > best) {
        float light = clamp(dot(normalize(-dv + vec2(0.001)), normalize(vec2(-1.0, -1.2))), 0.0, 1.0) * clamp(length(dv) / r, 0.0, 1.0);
        vec3 crown = mix(TREE, TREE_LIGHT, light * 0.8 + hash(c) * 0.15);
        tc = mix(tc, crown, inside);
        tc = mix(tc, INK, rim * 0.45);
        best = inside;
      }
    }
    col = tc;
  }

  // eau : lacs et rivières, rives sablonneuses, dégradé de profondeur, reflets animés
  float lakeW = 1.0 - edge(e, uLake);
  float shoreBand = 1.0 - edge(e, uLake + 0.005); // rive étroite : plus de grand halo de sable dans les vallées plates
  float riverW = 1.0 - edge(rd, uRiverHalf);
  float riverBank = 1.0 - edge(rd, uRiverHalf + 6.0);
  float water = max(lakeW, riverW);
  col = mix(col, SAND, max(shoreBand, riverBank) * (1.0 - water) * 0.9);
  float depth = max(clamp((uLake - e) * 14.0, 0.0, 1.0), clamp(1.0 - rd / uRiverHalf, 0.0, 1.0) * 0.55 * riverW);
  vec3 wc = mix(WATER_SHALLOW, WATER_DEEP, smoothstep(0.0, 1.0, depth));
  float t = uTime;
  float wave = sin(p.x * 0.045 + sin(p.y * 0.021 + t * 0.6) * 2.2 + t * 0.9) * sin(p.y * 0.05 - t * 0.7 + sin(p.x * 0.018) * 1.7);
  float ripple = smoothstep(0.82, 0.97, wave) * (0.35 + 0.65 * (1.0 - depth));
  wc = mix(wc, vec3(0.88, 0.94, 0.93), ripple * 0.35);
  // gués : exactement les cases de gué de la logique (ford = part couverte), eau claire peu profonde semée de
  // petites pierres de passage, bordée d'un trait d'encre ; même dessin pour la mer et les rivières
  float fordIn = edge(ford, 0.5);
  if (ford > 0.01) {
    wc = mix(wc, FORD_WATER, fordIn);
    vec2 sg = floor(p / 12.0);
    vec2 sp = (sg + 0.5 + (hash2(sg) - 0.5) * 0.4) * 12.0;
    float sd = length(p - sp) - (3.4 + hash(sg + 2.7) * 1.2);
    float keep = step(0.4, hash(sg + 9.1)) * fordIn;
    wc = mix(wc, FORD_STONE, (1.0 - smoothstep(-px, px, sd)) * keep);
    wc = mix(wc, INK, (1.0 - smoothstep(0.0, px * 1.2, abs(sd))) * keep * 0.5);
    float fordLine = 1.0 - smoothstep(0.0, max(fwidth(ford), 1e-5) * 1.5, abs(ford - 0.5));
    wc = mix(wc, INK, fordLine * 0.6);
  }
  col = mix(col, wc, water);
  // trait d'encre le long des rives (interrompu là où un gué touche la terre : le passage continue)
  float lakeLine = 1.0 - smoothstep(0.0, fwidth(e) * 1.5, abs(e - uLake));
  float riverLine = 1.0 - smoothstep(0.0, fwidth(rd) * 1.5, abs(rd - uRiverHalf));
  col = mix(col, INK, max(lakeLine, riverLine) * (1.0 - fordIn) * 0.55);

  // grain du papier et teinte aquarelle
  col *= 0.96 + paper * 0.08;
  col = mix(col, PAPER, uPaperMix);
  float blot = fbm(p * 0.0025 + 11.0);
  col *= 0.97 + blot * 0.06;
  finalColor = vec4(col, 1.0);
}`;

/** Part du carré (x, y, côté s) couverte par des cases de gué de la logique (grille du terrain) : ce que la carte
 *  montre comme gué est exactement ce sur quoi la règle du gué s'applique. */
function fordCover(t: Terrain, x: number, y: number, s: number): number {
  // rework « routes » (Paul, 2026-12-15) : les gués sont devenus des ponts, l'eau n'a plus de pierres
  if (CONFIG.routes.fordsAsBridges) return 0;
  // un texel est plus petit qu'une case : s'il ne touche aucune case de gué par ses coins, il n'en contient pas
  if (typeAt(t, x, y) !== T.ford && typeAt(t, x + s, y) !== T.ford && typeAt(t, x, y + s) !== T.ford && typeAt(t, x + s, y + s) !== T.ford) return 0;
  let n = 0;
  for (let b = 0; b < FORD_SAMPLES; b++) for (let a = 0; a < FORD_SAMPLES; a++) {
    if (typeAt(t, x + ((a + 0.5) / FORD_SAMPLES) * s, y + ((b + 0.5) / FORD_SAMPLES) * s) === T.ford) n++;
  }
  return n / (FORD_SAMPLES * FORD_SAMPLES);
}

/** Encode altitude, humidité, distance aux rivières et cases de gué dans une texture RGBA. */
function buildData(t: Terrain): { data: Uint8Array; water: Uint8Array; emin: number; emax: number } {
  const n = DATA_PX;
  const s = t.size / n;
  const E = new Float32Array(n * n);
  const data = new Uint8Array(n * n * 4);
  const water = new Uint8Array(n * n * 4);
  let emin = Infinity, emax = -Infinity;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const e = t.fields.elev((i + 0.5) * s, (j + 0.5) * s);
      E[j * n + i] = e;
      if (e < emin) emin = e;
      if (e > emax) emax = e;
    }
  }
  const river = new Float32Array(n * n).fill(RIVER_RANGE);
  for (const r of t.rivers) {
    for (let k = 0; k + 1 < r.length; k++) {
      const a = r[k], b = r[k + 1];
      const x0 = Math.max(0, Math.floor((Math.min(a.x, b.x) - RIVER_RANGE) / s)), x1 = Math.min(n - 1, Math.ceil((Math.max(a.x, b.x) + RIVER_RANGE) / s));
      const y0 = Math.max(0, Math.floor((Math.min(a.y, b.y) - RIVER_RANGE) / s)), y1 = Math.min(n - 1, Math.ceil((Math.max(a.y, b.y) + RIVER_RANGE) / s));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const d = distToSegment((x + 0.5) * s, (y + 0.5) * s, a.x, a.y, b.x, b.y);
        if (d < river[y * n + x]) river[y * n + x] = d;
      }
    }
  }
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      const x = (i + 0.5) * s, y = (j + 0.5) * s;
      const ford = fordCover(t, i * s, j * s, s);
      const e16 = Math.round(((E[k] - emin) / (emax - emin)) * 65535);
      data[k * 4] = e16 >> 8;
      data[k * 4 + 1] = e16 & 255;
      data[k * 4 + 2] = Math.round(Math.min(1, Math.max(0, t.fields.moist(x, y))) * 255);
      data[k * 4 + 3] = 255;
      water[k * 4] = Math.round((river[k] / RIVER_RANGE) * 255);
      water[k * 4 + 1] = Math.round(ford * 255);
      water[k * 4 + 3] = 255;
    }
  }
  return { data, water, emin, emax };
}

export class TerrainMesh {
  readonly mesh: Mesh<Geometry, Shader>;
  private shader: Shader;

  constructor(t: Terrain) {
    const { data, water, emin, emax } = buildData(t);
    const norm = (e: number) => (e - emin) / (emax - emin);
    const tex = (resource: Uint8Array) => new Texture({ source: new BufferImageSource({
      resource, width: DATA_PX, height: DATA_PX, format: 'rgba8unorm', alphaMode: 'no-premultiply-alpha', scaleMode: 'nearest',
    }) });
    const texture = tex(data), waterTex = tex(water);
    const S = t.size, L = CONFIG.terrainLook;
    const geometry = new Geometry({
      attributes: { aPosition: [0, 0, S, 0, S, S, 0, S], aUV: [0, 0, 1, 0, 1, 1, 0, 1] },
      indexBuffer: [0, 1, 2, 0, 2, 3],
    });
    this.shader = Shader.from({
      gl: { vertex, fragment },
      resources: {
        uData: texture.source,
        uWater: waterTex.source,
        terrain: {
          uTime: { value: 0, type: 'f32' },
          uSize: { value: S, type: 'f32' },
          uLake: { value: norm(t.thresholds.lake), type: 'f32' },
          uMountain: { value: norm(t.thresholds.mountain), type: 'f32' },
          uPeak: { value: norm(t.thresholds.peak), type: 'f32' },
          uForest: { value: t.thresholds.forest, type: 'f32' },
          uRiverHalf: { value: CONFIG.terrain.riverWidth / 2, type: 'f32' },
          uRiverRange: { value: RIVER_RANGE, type: 'f32' },
          uTexel: { value: 1.5 / DATA_PX, type: 'f32' },
          uRockShade: { value: L.rockShade, type: 'f32' },
          uShadeMin: { value: L.shadeMin, type: 'f32' },
          uShadeMax: { value: L.shadeMax, type: 'f32' },
          uHillShade: { value: L.hillShade, type: 'f32' },
          uHillMin: { value: L.hillMin, type: 'f32' },
          uHillMax: { value: L.hillMax, type: 'f32' },
          uContour: { value: L.contourAlpha, type: 'f32' },
          uMountEdge: { value: L.mountainEdgeAlpha, type: 'f32' },
          uPaperMix: { value: L.paperMix, type: 'f32' },
          uRockDark: { value: L.rockDark, type: 'f32' },
        },
      },
    });
    this.mesh = new Mesh({ geometry, shader: this.shader });
  }

  update(timeSec: number) {
    this.shader.resources.terrain.uniforms.uTime = timeSec;
  }
}
