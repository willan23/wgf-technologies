// The Christmas tree behind the message, the presents under it and the snow it stands on.
// Everything is sized in page pixels (converted to world units by main.js), so the tree always
// runs from the WGF symbol, its star, down to the end of the page.
import {
  BoxGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Euler,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  PlaneGeometry,
  Quaternion,
  ShaderMaterial,
  TorusGeometry,
  Vector3,
} from 'three';

const TIERS = 9;
const NEEDLES = 2600;
const TREE_LIGHTS = 120;
export const TREE_BULBS = TREE_LIGHTS;

/** Deterministic, so the tree looks the same on every phone. */
function random(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Radius of the tree at height h (0 = lowest branches, 1 = tip): each tier flares out at its hem. */
function radiusAt(h) {
  const tier = (h * TIERS) % 1;
  return ((1 - h) * 0.94 + 0.03) * (1.04 - 0.36 * tier);
}

function buildFoliage() {
  const cone = new ConeGeometry(1, 1, 5, 1);
  cone.translate(0, 0.5, 0); // grow from the branch outwards
  const mesh = new InstancedMesh(cone, new MeshLambertMaterial(), NEEDLES);
  mesh.frustumCulled = false;
  const rand = random(24);
  const shades = ['#0f4a3a', '#156048', '#0c3f38', '#1c7050'].map((c) => new Color(c));
  const snow = new Color('#a9c4dd');
  const needles = [];
  for (let i = 0; i < NEEDLES; i += 1) {
    // sqrt keeps the density even over a cone.
    const h = 1 - Math.sqrt(rand());
    const hem = (h * TIERS) % 1;
    const angle = (rand() * 2 - 1) * 1.75;
    needles.push({ h, angle, depth: 0.86 + rand() * 0.2, size: 0.75 + rand() * 0.6, droop: 0.35 + rand() * 0.5 });
    const color = shades[Math.floor(rand() * shades.length)].clone().multiplyScalar(0.55 + 0.6 * (1 - hem));
    // Snow only on the lowest branches; higher up it would sit behind the message.
    if (h > 0.2) color.multiplyScalar(0.72);
    else if (hem < 0.3 && rand() < 0.2) color.lerp(snow, 0.75);
    mesh.setColorAt(i, color);
  }
  return { mesh, needles };
}

function buildPresent({ w, h, d, color, ribbon }) {
  const present = new Group();
  const paper = new MeshLambertMaterial({ color });
  const satin = new MeshLambertMaterial({ color: ribbon });
  const add = (geometry, material, x, y, z) => {
    const mesh = new Mesh(geometry, material);
    mesh.position.set(x, y, z);
    present.add(mesh);
    return mesh;
  };
  const lid = 0.2 * h;
  add(new BoxGeometry(w, h - lid, d), paper, 0, (h - lid) / 2, 0);
  add(new BoxGeometry(w * 1.07, lid, d * 1.07), paper, 0, h - lid / 2, 0);
  const band = Math.min(w, d) * 0.17;
  add(new BoxGeometry(band, h * 1.012, d * 1.09), satin, 0, h / 2, 0);
  add(new BoxGeometry(w * 1.09, h * 1.012, band), satin, 0, h / 2, 0);
  const loop = new TorusGeometry(band * 0.85, band * 0.3, 8, 20);
  [-1, 1].forEach((side) => {
    const bow = add(loop, satin, side * band * 0.95, h + band * 0.62, 0);
    bow.scale.set(1.25, 0.8, 1.7);
    bow.rotation.z = side * 0.45;
  });
  add(new BoxGeometry(band * 0.75, band * 0.75, band * 0.9), satin, 0, h + band * 0.36, 0);
  return present;
}

// x and z in tree half-widths, sizes likewise. The three in front, one per person, wear the colours of the names.
const PRESENTS = [
  { x: -0.6, z: 0.05, w: 0.3, h: 0.46, d: 0.3, color: '#23408f', ribbon: '#f6bd6a', turn: 0.35 },
  { x: 0.12, z: 0.0, w: 0.36, h: 0.4, d: 0.3, color: '#b8432f', ribbon: '#f7f1e6', turn: -0.2 },
  { x: 0.68, z: 0.05, w: 0.28, h: 0.42, d: 0.28, color: '#5a3a8c', ribbon: '#6fdcea', turn: -0.45 },
  { x: -0.4, z: 0.42, w: 0.34, h: 0.27, d: 0.32, color: '#2ba7bd', ribbon: '#f7f1e6', turn: 0.22 },
  { x: 0.02, z: 0.56, w: 0.32, h: 0.24, d: 0.3, color: '#4f9f4a', ribbon: '#f6bd6a', turn: -0.12 },
  { x: 0.43, z: 0.42, w: 0.33, h: 0.29, d: 0.31, color: '#e39a35', ribbon: '#23408f', turn: -0.3 },
];

function buildGround() {
  return new Mesh(
    new PlaneGeometry(1, 1),
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `
        varying vec2 vUv;
        void main() {
          float x = vUv.x - 0.5;
          float top = 0.93 - x * x * 0.55 + 0.012 * sin(x * 19.0);
          float drift = 1.0 - smoothstep(0.0, 0.42, top - vUv.y);
          float glow = exp(-x * x * 26.0) * drift;
          vec3 c = mix(vec3(0.085, 0.165, 0.320), vec3(0.420, 0.560, 0.760), drift * 0.8);
          c += vec3(0.24, 0.17, 0.07) * glow;
          gl_FragColor = vec4(c, smoothstep(top + 0.006, top - 0.006, vUv.y));
        }`,
    }),
  );
}

export function buildTree(bulbColors) {
  const group = new Group();
  const { mesh: foliage, needles } = buildFoliage();
  const heart = new Mesh(
    new ConeGeometry(1, 1, 24, 1, true),
    new MeshLambertMaterial({ color: '#07281f' }),
  );
  const trunk = new Mesh(new CylinderGeometry(1, 1.15, 1, 14), new MeshLambertMaterial({ color: '#4a3024' }));
  const ground = buildGround();
  const presents = new Group();
  PRESENTS.forEach((spec) => {
    const present = buildPresent(spec);
    present.position.set(spec.x, 0, spec.z);
    present.rotation.y = spec.turn;
    presents.add(present);
  });
  ground.renderOrder = 1;
  group.add(heart, trunk, foliage, ground, presents);

  // Lights scattered evenly over the visible side.
  const lights = Array.from({ length: TREE_LIGHTS }, (_, i) => {
    const h = 1 - Math.sqrt((i + 1.5) / (TREE_LIGHTS + 1));
    const angle = Math.asin(Math.sin(i * 2.399)) * 0.92; // golden angle, folded to the visible side
    return { h, angle, color: bulbColors[i % bulbColors.length], position: new Vector3() };
  });

  const matrix = new Matrix4();
  const quaternion = new Quaternion();
  const euler = new Euler();
  const position = new Vector3();
  const scale = new Vector3();
  const FLAT = 0.55; // shallower than it is wide, so it stays behind the symbol
  let size = '';

  /** All in world units at the tree's depth: tip and base are heights, half is half the width. */
  function resize({ tip, base, half, presentHalf, groundWidth, groundTop, groundBottom }) {
    const key = [tip, base, half, presentHalf, groundWidth, groundTop, groundBottom].map((v) => v.toFixed(3)).join();
    if (key === size) return;
    size = key;
    const hem = base + half * 0.3; // lowest branches, a little above the snow
    const height = tip - hem;

    needles.forEach((n, i) => {
      const r = radiusAt(n.h) * n.depth * half;
      position.set(Math.sin(n.angle) * r, hem + n.h * height, Math.cos(n.angle) * r * FLAT);
      // Point outwards along the branch and slightly down.
      euler.set(0, n.angle, 0);
      quaternion.setFromEuler(euler);
      const lean = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 2 + n.droop);
      quaternion.multiply(lean);
      const reach = half * (0.05 + 0.13 * (1 - n.h)) * n.size;
      scale.set(reach * 0.2, reach, reach * 0.2);
      matrix.compose(position, quaternion, scale);
      foliage.setMatrixAt(i, matrix);
    });
    foliage.instanceMatrix.needsUpdate = true;

    heart.position.set(0, hem + height / 2, 0);
    heart.scale.set(half * 0.78, height, half * 0.78 * FLAT);
    trunk.scale.set(half * 0.09, half * 0.4, half * 0.09);
    trunk.position.set(0, base + half * 0.16, 0);
    presents.position.set(0, base - half * 0.02, half * 0.62);
    presents.scale.setScalar(presentHalf);
    presents.rotation.x = 0.16; // show a little of the lids
    ground.position.set(0, (groundTop + groundBottom) / 2, -half * 0.05);
    ground.scale.set(groundWidth, groundTop - groundBottom, 1);

    lights.forEach((light) => {
      const r = radiusAt(light.h) * half * 1.03;
      light.position.set(Math.sin(light.angle) * r, hem + light.h * height, Math.cos(light.angle) * r * FLAT + half * 0.03);
    });
  }

  return { group, lights, resize };
}
