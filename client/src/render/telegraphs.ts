import * as THREE from 'three';
import { SHAPES, type ZoneRow } from '../../../shared/protocol';

const FRAG = /* glsl */ `
  uniform vec3 uColor; uniform vec4 uP; uniform float uFill, uTime, uAlpha; uniform int uShape; varying vec2 v;
  void main() {
    float r = uP.x, w = uP.y, arc = uP.z, L = length(v), sd, prog, a = 0.;
    if (uShape == 2) { vec2 q = vec2(abs(v.x) - w, abs(v.y - r * .5) - r * .5); sd = max(q.x, q.y); prog = v.y / r; }
    else if (uShape == 1) { float ang = abs(atan(v.x, v.y)) - arc * .5; sd = max(L - r, ang * L); prog = L / r; }
    else { sd = L - r; prog = L / r; }
    if (sd > 0.) discard;
    // Мягкая заливка, которая растёт к моменту удара, и яркая тонкая кромка
    float line = smoothstep(-.17, -.07, sd) , soft = smoothstep(-1.5, 0., sd), front = smoothstep(uFill - .1, uFill, prog) * step(prog, uFill) * step(uFill, .995);
    a = .2 + .16 * soft + step(prog, uFill) * .2 + front * .22 + line * .7;
    if (uShape == 4) a = .2 + .2 * soft + line * .8 + .1 * sin(L * 5. - uTime * 6.);
    gl_FragColor = vec4(mix(uColor * (1. + soft * .3), uColor * 1.5 + vec3(.5, .34, .3), line), clamp(a, 0., 1.) * uAlpha);
  }`;
const VERT = 'varying vec2 v; void main(){ v = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }';
const BLOCK = new THREE.BoxGeometry(1, 1, 1).translate(0, 0, 0.5);

const COLORS: Record<string, string> = { safe: '#5dffb0', frost: '#8fe4ff', meteor: '#ffb04a', arrows: '#c8f58a', tempest: '#8fc8ff', hex: '#b06cff', toxic: '#7ac83a', cataclysm: '#ff3010' };

interface View { mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>; beam?: THREE.Mesh; seen: number }

/** Предупреждения об атаках и активные области на земле. */
export class Telegraphs {
  readonly group = new THREE.Group();
  private readonly views = new Map<number, View>();
  private readonly beamMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 1.3, 0.3), transparent: true, opacity: 0.9 });
  private readonly darkMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.15, 0.3, 1.7), transparent: true, opacity: 0.9 });
  private frame = 0;

  /** ahead: на сколько секунд снимок старше момента отрисовки */
  update(zones: ZoneRow[], ahead: number, time: number) {
    this.frame++;
    for (const z of zones) {
      const [id, look, shape, x, zz, r0, w, ang, arc, age, delay, , hostile] = z;
      if (look === 'flame') continue; // огненный след рисуют только языки пламени
      const r = SHAPES[shape] === 'field' ? 23 : r0;
      let v = this.views.get(id);
      if (!v) {
        const size = SHAPES[shape] === 'line' ? r * 2 : r * 2;
        const mat = new THREE.ShaderMaterial({
          vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false,
          uniforms: { uColor: { value: new THREE.Color(COLORS[look] ?? (hostile ? '#ff2f4a' : '#ffd27a')) }, uP: { value: new THREE.Vector4(r, w, arc, 0) }, uFill: { value: 0 }, uTime: { value: 0 }, uAlpha: { value: hostile || look === 'safe' ? 0.9 : 0.42 }, uShape: { value: shape } },
        });
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2), mat);
        mesh.renderOrder = look === 'safe' ? 3 : 2;
        v = { mesh, seen: 0 };
        if (look === 'beam' || look === 'darkbeam') { v.beam = new THREE.Mesh(BLOCK, look === 'beam' ? this.beamMat : this.darkMat); v.beam.scale.set(w * 1.1, 0.5, r); v.beam.position.y = 0.9; v.beam.visible = false; mesh.add(v.beam); }
        this.views.set(id, v); this.group.add(mesh);
      }
      v.seen = this.frame;
      const now = age + ahead, u = v.mesh.material.uniforms;
      v.mesh.position.set(x, look === 'safe' ? 0.09 : 0.06, zz); v.mesh.rotation.y = ang;
      u.uFill.value = delay > 0 ? Math.min(1, now / delay) : 1; u.uTime.value = time;
      if (v.beam) { v.beam.visible = now >= delay; v.beam.scale.y = 0.5 + Math.sin(time * 30) * 0.1; }
    }
    for (const [id, v] of this.views) if (v.seen !== this.frame) { v.mesh.removeFromParent(); v.mesh.geometry.dispose(); v.mesh.material.dispose(); this.views.delete(id); }
  }
}
