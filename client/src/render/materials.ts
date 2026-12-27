import * as THREE from 'three';

/** Общие для всех материалов значения: позиция героя на экране нужна, чтобы деревья и стены не закрывали его. */
export const shared = {
  uHero: { value: new THREE.Vector3(-1e4, -1e4, 0) },
  uHole: { value: 120 },
};

type Shader = THREE.WebGLProgramParametersWithUniforms;

const RIM = /* glsl */ `
  { vec3 nn = normalize(normal), vv = normalize(vViewPosition);
    float rim = pow(1.0 - clamp(dot(nn, vv), 0.0, 1.0), 2.4) * clamp(nn.y * 0.5 + 0.6, 0.0, 1.0);
    outgoingLight = outgoingLight * 1.1 + (diffuseColor.rgb * 0.7 + vec3(0.16, 0.2, 0.42)) * rim; }`;

const FADE_HEAD = /* glsl */ `
  uniform vec3 uHero; uniform float uHole;
  float bayer(vec2 p) { ivec2 i = ivec2(mod(p, 4.0)); int k = i.x + i.y * 4;
    float m[16] = float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.); return (m[k] + .5) / 16.; }`;
const FADE = /* glsl */ `
  { float hd = length(gl_FragCoord.xy - uHero.xy) / uHole;
    if (vViewPosition.z < uHero.z - 1.6 && hd < 1.0 && bayer(gl_FragCoord.xy) > hd * hd * 1.1 + 0.12) discard; }`;

const cache = new Map<string, THREE.Material>();

/** Матовый материал с мягкими гранями, с цветом вершин и лёгким контровым светом */
export function bodyMaterial(opts: { fade?: boolean; rim?: boolean } = {}): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  const { fade = false, rim = true } = opts;
  m.onBeforeCompile = (s: Shader) => {
    if (rim) s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `${RIM}\n#include <opaque_fragment>`);
    if (fade) {
      s.uniforms.uHero = shared.uHero; s.uniforms.uHole = shared.uHole;
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${FADE_HEAD}`).replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${FADE}`);
    }
  };
  m.customProgramCacheKey = () => `body${+fade}${+rim}`;
  return m;
}

/** Светящиеся части: яркость выше 1, чтобы их подхватывало свечение (bloom) */
export function glowMaterial(power = 1.9): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(power, power, power) });
}

export function sharedMaterial(kind: 'prop' | 'solid' | 'glow'): THREE.Material {
  let m = cache.get(kind);
  if (!m) { m = kind === 'glow' ? glowMaterial(1.25) : bodyMaterial({ fade: kind === 'prop', rim: false }); cache.set(kind, m); }
  return m;
}
