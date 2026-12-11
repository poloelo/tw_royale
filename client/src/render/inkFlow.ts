// Encre qui coule : la carte politique affichée par la carte graphique. À chaque changement du territoire, l'encre
// part des lieux qui ont changé de main et recouvre les cases gagnées (front au bord bruité) ; juste derrière le
// front, elle est humide (teinte foncée du royaume, plus opaque) puis sèche en quelques secondes jusqu'à la teinte
// de la tache d'encre. Les cases perdues se découvrent de la même façon. Images : `PoliticalMap` (avant / après) ;
// retard de chaque case : `PoliticalMap.delayTexture`.
import { Geometry, Mesh, Shader } from 'pixi.js';
import { CONFIG, INK_COLOR } from '@tdr/shared';
import { PoliticalMap } from './politics';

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
uniform sampler2D uCur;
uniform sampler2D uPrev;
uniform sampler2D uDelay;
uniform float uElapsed;
uniform float uWorld;
uniform float uAlpha;
uniform float uSpan;
uniform float uPast;
uniform float uSpeed;
uniform float uNoiseU;
uniform float uNoiseAmp;
uniform float uWarpU;
uniform float uWarpAmp;
uniform float uDry;
uniform float uWetDark;
uniform float uWetAlpha;
uniform float uPoolU;
uniform float uRimU;
uniform float uRimDark;
uniform float uLineU;
uniform vec3 uInk;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { s += a * vnoise(p); p *= 2.07; a *= 0.5; }
  return s;
}

void main() {
  vec4 cur = texture(uCur, vUV);
  vec4 prev = texture(uPrev, vUV);
  vec2 w = vUV * uWorld;
  // état des cases lu à travers un champ de déformation : le front et la limite de l'encre humide ne suivent pas
  // la grille des cases
  vec2 warp = (vec2(fbm(w / uWarpU), fbm(w / uWarpU + vec2(17.3, -9.1))) - 0.5) * 2.0 * uWarpAmp;
  vec4 st = texture(uDelay, vUV + warp / uWorld);
  float arrive = st.r * uSpan - uPast;
  // distance parcourue par le front au-delà de ce pixel (u) : positive une fois l'encre arrivée
  float front = (uElapsed - arrive) * uSpeed + (fbm(w / uNoiseU) - 0.5) * uNoiseAmp;
  float aa = max(fwidth(front), 1e-3);
  float m = smoothstep(-aa, aa, front);
  vec4 col = mix(prev, cur, m);
  // encre humide, seulement sur les cases qui viennent d'être gagnées : teinte foncée du royaume derrière le front,
  // qui sèche en uDry secondes, plus vite ou moins vite par endroits (flaques)
  float gained = smoothstep(0.35, 0.65, st.g + (fbm(w / (uNoiseU * 0.5) + 5.0) - 0.5) * 0.4);
  if (cur.a > 0.001 && gained > 0.0 && m > 0.0) {
    vec3 hue = cur.rgb / cur.a;
    float since = max(front, 0.0) / uSpeed;
    float pool = 0.7 + 0.6 * fbm(w / uPoolU + 3.0);
    float wet = m * gained * clamp((1.0 - smoothstep(0.0, uDry * pool, since)), 0.0, 1.0);
    col = mix(col, vec4(hue * uWetDark, 1.0) * uWetAlpha, wet);
    // filet plus foncé juste derrière le front, là où le pigment s'accumule
    float rim = m * gained * (1.0 - smoothstep(0.0, uRimU, front));
    col = mix(col, vec4(hue * uWetDark * (1.0 - uRimDark), 1.0) * min(1.0, uWetAlpha + 0.2), rim);
  }
  // trait d'encre sur le front, tant qu'il avance (la frontière vectorielle apparaît au même rythme)
  float fresh = step(0.0, uDry - (uElapsed - arrive)) * step(0.001, max(cur.a, prev.a));
  float line = fresh * (1.0 - smoothstep(0.0, uLineU, abs(front)));
  col = mix(col, vec4(uInk, 1.0) * 0.85, line * 0.85);
  finalColor = col * uAlpha;
}`;

export class InkFlow {
  readonly mesh: Mesh<Geometry, Shader>;
  private shader: Shader;

  constructor(private politics: PoliticalMap) {
    const S = politics.n * CONFIG.territory.cell, F = CONFIG.politics.flow, { past, span } = PoliticalMap.flowSpan();
    const geometry = new Geometry({
      attributes: { aPosition: [0, 0, S, 0, S, S, 0, S], aUV: [0, 0, 1, 0, 1, 1, 0, 1] },
      indexBuffer: [0, 1, 2, 0, 2, 3],
    });
    this.shader = Shader.from({
      gl: { vertex, fragment },
      resources: {
        uCur: politics.texture.source,
        uPrev: politics.prevTexture.source,
        uDelay: politics.delayTexture.source,
        flow: {
          uElapsed: { value: 1e6, type: 'f32' },
          uWorld: { value: S, type: 'f32' },
          uAlpha: { value: 1, type: 'f32' },
          uSpan: { value: span, type: 'f32' },
          uPast: { value: past, type: 'f32' },
          uSpeed: { value: F.speedU, type: 'f32' },
          uNoiseU: { value: F.noiseU, type: 'f32' },
          uNoiseAmp: { value: F.noiseAmpU, type: 'f32' },
          uWarpU: { value: F.warpU, type: 'f32' },
          uWarpAmp: { value: F.warpAmpU, type: 'f32' },
          uPoolU: { value: F.poolU, type: 'f32' },
          uDry: { value: F.drySeconds, type: 'f32' },
          uWetDark: { value: F.wetDark, type: 'f32' },
          uWetAlpha: { value: F.wetAlpha, type: 'f32' },
          uRimU: { value: F.rimU, type: 'f32' },
          uRimDark: { value: F.rimDark, type: 'f32' },
          uLineU: { value: F.lineU, type: 'f32' },
          uInk: { value: [((INK_COLOR >> 16) & 255) / 255, ((INK_COLOR >> 8) & 255) / 255, (INK_COLOR & 255) / 255], type: 'vec3<f32>' },
        },
      },
    });
    this.mesh = new Mesh({ geometry, shader: this.shader });
  }

  /** À chaque image : temps écoulé depuis le dernier changement du territoire, opacité selon le zoom. */
  update(alpha: number) {
    const u = this.shader.resources.flow.uniforms;
    u.uElapsed = performance.now() / 1000 - this.politics.changedAt;
    u.uAlpha = alpha;
  }
}
