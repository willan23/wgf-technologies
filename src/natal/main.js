// Christmas greeting (/natal): the WGF symbol in real 3D, where every node of the logo is a Christmas light.
// Standalone entry with no React, so the link opens fast from WhatsApp on a phone.
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DirectionalLight,
  DynamicDrawUsage,
  ExtrudeGeometry,
  Group,
  HemisphereLight,
  InstancedMesh,
  Line,
  LineBasicMaterial,
  Matrix4,
  Mesh,
  MeshPhongMaterial,
  NeutralToneMapping,
  Path,
  PerspectiveCamera,
  PlaneGeometry,
  Points,
  Quaternion,
  Scene,
  ShaderMaterial,
  Shape,
  SphereGeometry,
  SRGBColorSpace,
  TextureLoader,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import symbol from './symbol.json';
import textureUrl from './symbol.webp';
import { buildTree, TREE_BULBS } from './tree.js';

const DEPTH = 0.075;
const BEVEL = 0.01;
const FRONT = DEPTH + BEVEL;
const CAMERA_Z = 7;
const TREE_Z = -2.2;
const MAX_STRAND_BULBS = 26;
const WIRE_POINTS = 40;
const GARLAND_COLORS = ['#55cfde', '#f2b45c', '#6fc47c', '#f08a5d', '#5b9be0', '#d8cf6a'];

const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const box = document.getElementById('symbol');
const canvas = document.getElementById('scene');
const giftsBox = document.getElementById('gifts');

const clamp01 = (v) => Math.min(1, Math.max(0, v));

/** Same hue as the logo node, but as bright as a lit bulb. */
function bulbColor(hex) {
  const hsl = new Color(hex).getHSL({}, SRGBColorSpace);
  return new Color().setHSL(hsl.h, Math.max(0.8, hsl.s), 0.56, SRGBColorSpace);
}

function buildSymbol(texture, lit) {
  const toPath = (Type, ring) => new Type(ring.map(([x, y]) => new Vector2(x, y)));
  const shapes = symbol.shapes.map(({ outline, holes }) => {
    const shape = toPath(Shape, outline);
    shape.holes = holes.map((ring) => toPath(Path, ring));
    return shape;
  });
  const geometry = new ExtrudeGeometry(shapes, {
    depth: DEPTH,
    bevelThickness: BEVEL,
    bevelSize: BEVEL,
    bevelOffset: -BEVEL,
    bevelSegments: 2,
  });

  // Project the logo artwork through the whole solid, so the edges keep the colour of the face.
  const { position, uv } = geometry.attributes;
  for (let i = 0; i < position.count; i += 1) {
    uv.setXY(i, (position.getX(i) + 1) / 2, (position.getY(i) + 1) / 2);
  }

  const material = new MeshPhongMaterial({ map: texture, specular: '#7f93ad', shininess: 45 });
  const count = symbol.lights.length;
  // Each bulb spills light on the bars around it.
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uLit = { value: lit };
    shader.uniforms.uLightPos = { value: symbol.lights.map(({ p }) => new Vector2(p[0], p[1])) };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vSymbol;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSymbol = position.xy;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nvarying vec2 vSymbol;\nuniform float uLit[${count}];\nuniform vec2 uLightPos[${count}];`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        float spill = 0.0;
        for (int i = 0; i < ${count}; i++) {
          vec2 d = vSymbol - uLightPos[i];
          spill += uLit[i] * exp(-dot(d, d) * 45.0);
        }
        totalEmissiveRadiance += diffuseColor.rgb * min(spill, 1.3) * 0.75;`,
      );
  };
  return new Mesh(geometry, material);
}

function buildBulbs(total) {
  const material = new MeshPhongMaterial({ specular: '#666666', shininess: 70 });
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * 0.75;',
    );
  };
  const mesh = new InstancedMesh(new SphereGeometry(1, 20, 14), material, total);
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.setColorAt(0, new Color());
  return mesh;
}

/** Soft halo sprites, one per bulb. */
function buildGlow(total) {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(total * 3), 3).setUsage(DynamicDrawUsage));
  geometry.setAttribute('aColor', new BufferAttribute(new Float32Array(total * 3), 3).setUsage(DynamicDrawUsage));
  geometry.setAttribute('aSize', new BufferAttribute(new Float32Array(total), 1).setUsage(DynamicDrawUsage));
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    uniforms: { uScale: { value: 1 } },
    vertexShader: `
      attribute vec3 aColor;
      attribute float aSize;
      uniform float uScale;
      varying vec3 vTint;
      void main() {
        vTint = aColor;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = aSize * uScale / -mv.z;
      }`,
    fragmentShader: `
      varying vec3 vTint;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float edge = 1.0 - smoothstep(0.55, 1.0, d);
        float halo = exp(-d * d * 8.0) * 0.42;
        float core = exp(-d * d * 170.0) * 0.6;
        gl_FragColor = vec4((vTint * halo + mix(vTint, vec3(1.0), 0.75) * core * length(vTint)) * edge, 1.0);
      }`,
  });
  const points = new Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 3;
  return points;
}

/** Snow falls in the vertex shader, so it costs no JavaScript per flake. */
function buildSnow(count) {
  const geometry = new BufferGeometry();
  const seed = new Float32Array(count * 3);
  const extra = new Float32Array(count);
  for (let i = 0; i < count; i += 1) {
    seed.set([Math.random(), Math.random(), Math.random()], i * 3);
    extra[i] = Math.random();
  }
  geometry.setAttribute('position', new BufferAttribute(seed, 3));
  geometry.setAttribute('aRand', new BufferAttribute(extra, 1));
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uScale: { value: 1 },
      uScroll: { value: 0 },
      uTextTop: { value: 0 },
      uHalf: { value: new Vector2(1, 1) },
    },
    vertexShader: `
      attribute float aRand;
      uniform float uTime, uScale, uScroll, uTextTop;
      uniform vec2 uHalf;
      varying float vAlpha;
      void main() {
        float z = mix(-3.5, 2.6, position.z);
        // Fill the visible frustum at this depth, whatever the screen shape.
        vec2 area = uHalf * (${CAMERA_Z.toFixed(1)} - z) / ${CAMERA_Z.toFixed(1)} * 1.12;
        float fall = fract(position.y - uTime * mix(0.025, 0.06, aRand) + uScroll * 0.5 / area.y);
        float x = position.x * 2.0 - 1.0;
        vec3 p = vec3(x * area.x + sin(uTime * mix(0.3, 0.9, aRand) + aRand * 40.0) * 0.09, (fall * 2.0 - 1.0) * area.y, z);
        vec4 mv = viewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = mix(0.014, 0.04, aRand * aRand) * uScale / -mv.z;
        vAlpha = mix(0.35, 0.8, position.z);
        // Quieter where the message is, so it stays easy to read.
        float screenY = gl_Position.y / gl_Position.w * uHalf.y;
        vAlpha *= mix(0.3, 1.0, smoothstep(uTextTop - 0.25, uTextTop + 0.1, screenY));
      }`,
    fragmentShader: `
      varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        gl_FragColor = vec4(0.95, 0.97, 1.0, (1.0 - smoothstep(0.25, 1.0, d)) * vAlpha);
      }`,
  });
  const points = new Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 4;
  return points;
}

/** Night sky, with a little noise so the gradient does not band on phone screens. */
function buildSky() {
  const mesh = new Mesh(
    new PlaneGeometry(2, 2),
    new ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: { uFocus: { value: new Vector2(0.5, 0.7) }, uAspect: { value: 1 }, uWarm: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }',
      fragmentShader: `
        varying vec2 vUv;
        uniform vec2 uFocus;
        uniform float uAspect, uWarm;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        void main() {
          vec3 c = mix(vec3(0.071, 0.149, 0.290), vec3(0.020, 0.043, 0.122), smoothstep(0.0, 0.9, vUv.y));
          vec2 d = (vUv - uFocus) * vec2(uAspect, 1.0);
          c += vec3(0.05, 0.13, 0.22) * exp(-dot(d, d) * 9.0) * uWarm;
          gl_FragColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 160.0, 1.0);
        }`,
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;
  return mesh;
}

async function start(texture) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = NeutralToneMapping;

  const scene = new Scene();
  const camera = new PerspectiveCamera(30, 1, 0.1, 30);
  camera.position.z = CAMERA_Z;

  // Plain lights instead of an environment map: far cheaper shaders, so phones start sooner.
  scene.add(new HemisphereLight('#b9d2ff', '#1b2c55', 1.5));
  const key = new DirectionalLight('#dfe9ff', 2.2);
  key.position.set(-2, 3, 5);
  const rim = new DirectionalLight('#ffd9a8', 0.9);
  rim.position.set(3, 1, 3);
  scene.add(key, rim);

  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;

  const nodes = symbol.lights.map(({ p, r, c }) => ({ x: p[0], y: p[1], r, color: bulbColor(c) }));
  const nodeCount = nodes.length;
  const total = nodeCount + MAX_STRAND_BULBS * 3 + TREE_BULBS;
  const lit = new Array(nodeCount).fill(0);

  const rig = new Group();
  const solid = buildSymbol(texture, lit);
  solid.position.z = -DEPTH / 2;
  rig.add(solid);
  const bulbs = buildBulbs(total);
  const glow = buildGlow(total);
  const snow = buildSnow(window.innerWidth < 700 ? 260 : 480);
  const sky = buildSky();
  const garland = GARLAND_COLORS.map(bulbColor);
  const tree = buildTree(garland);
  tree.group.position.z = TREE_Z;
  scene.add(sky, tree.group, rig, bulbs, glow, snow);

  // The logo hangs in a garland: one string on each side, and one draped behind it.
  const byX = [...nodes].sort((a, b) => a.x - b.x);
  const leftNode = byX[0];
  const rightNode = byX[nodeCount - 1];
  const strands = [0, 1, 2].map(() => {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(WIRE_POINTS * 3), 3).setUsage(DynamicDrawUsage));
    const wire = new Line(geometry, new LineBasicMaterial({ color: '#33486f' }));
    wire.frustumCulled = false;
    scene.add(wire);
    return { wire, a: new Vector3(), b: new Vector3(), sag: 0, count: 0 };
  });

  const view = { width: 0, height: 0, unit: 1, halfW: 1, halfH: 1, scale: 1, x: 0, y: 0 };

  function layout() {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();

    const halfH = Math.tan((camera.fov * Math.PI) / 360) * CAMERA_Z;
    const unit = (halfH * 2) / height; // world units per CSS pixel at z = 0
    const rect = box.getBoundingClientRect();
    Object.assign(view, {
      width,
      height,
      unit,
      halfH,
      halfW: halfH * camera.aspect,
      scale: (rect.width * unit) / 2,
      x: (rect.left + rect.width / 2 - width / 2) * unit,
      y: (height / 2 - (rect.top + window.scrollY + rect.height / 2)) * unit,
    });

    // The tree is measured from the page: tip behind the symbol, foot among the presents.
    const far = (CAMERA_Z - TREE_Z) / CAMERA_Z; // page pixels look smaller at the tree's depth
    const toWorldY = (pageY) => (height / 2 - pageY) * unit * far;
    const symbolTop = rect.top + window.scrollY;
    const gifts = giftsBox.getBoundingClientRect();
    const foot = gifts.bottom + window.scrollY - gifts.height * 0.3;
    const tip = symbolTop + rect.height * 0.86;
    const half = Math.min(width * 0.54, (foot - tip) * 0.36, 400);
    view.far = far;
    tree.resize({
      tip: toWorldY(tip),
      base: toWorldY(foot),
      half: half * unit * far,
      presentHalf: Math.min(width * 0.46, 330) * unit * far,
      groundWidth: Math.max(width * 1.1, 900) * unit * far,
      groundTop: toWorldY(foot - gifts.height * 0.24),
      groundBottom: toWorldY(document.documentElement.scrollHeight + 400),
    });

    // No bulb sits behind a line of text, so the message stays easy to read.
    const lines = [...document.querySelectorAll('h1, .names, .families, .message p')].flatMap((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return [...range.getClientRects()];
    });
    tree.lights.forEach((light) => {
      const x = width / 2 + light.position.x / (unit * far);
      const y = height / 2 - light.position.y / (unit * far) - window.scrollY;
      // Lights stand nearer than the trunk, so they drift against the text while scrolling.
      const drift = (CAMERA_Z - TREE_Z) / (CAMERA_Z - TREE_Z - light.position.z) - 1;
      const gapX = 8 + (width / 2) * drift;
      const gapY = 8 + (height / 2) * drift;
      const rise = 16; // the text is measured before it finishes sliding up
      light.behindText = lines.some(
        (l) => x > l.left - gapX && x < l.right + gapX && y > l.top - rise - gapY && y < l.bottom + gapY,
      );
    });

    const pointScale = (height * ratio) / (2 * Math.tan((camera.fov * Math.PI) / 360));
    glow.material.uniforms.uScale.value = pointScale;
    snow.material.uniforms.uScale.value = pointScale;
    snow.material.uniforms.uHalf.value.set(view.halfW, view.halfH);
    sky.material.uniforms.uAspect.value = camera.aspect;
  }

  const matrix = new Matrix4();
  const quaternion = new Quaternion();
  const point = new Vector3();
  const size = new Vector3();
  const tint = new Color();
  const glowPos = glow.geometry.attributes.position;
  const glowColor = glow.geometry.attributes.aColor;
  const glowSize = glow.geometry.attributes.aSize;

  let sweepStart = 0; // seconds: when the lights began switching on, from left to right
  let slot = 0;

  /** Lights come on in order; `delay` is when this one does, in seconds. */
  function brightnessAt(delay, index, time) {
    if (still) return 1;
    const on = clamp01((time - sweepStart - delay) / 0.22);
    const flash = Math.exp(-Math.max(0, time - sweepStart - delay) * 3) * 0.7 * on;
    const twinkle = 0.84 + 0.16 * Math.sin(time * 1.7 + index * 2.4);
    return on * twinkle + flash;
  }

  const brightness = (x, index, time) =>
    brightnessAt(0.35 + ((x / Math.max(view.halfW, 0.001) + 1) / 2) * 1.9, index, time);

  function placeBulb(position, radius, flat, color, level, halo) {
    size.set(radius, radius, radius * flat);
    matrix.compose(position, quaternion, size);
    bulbs.setMatrixAt(slot, matrix);
    tint.copy(color).multiplyScalar(0.12 + level * 0.95);
    bulbs.setColorAt(slot, tint);
    glowPos.setXYZ(slot, position.x, position.y, position.z + radius);
    tint.copy(color).convertLinearToSRGB();
    glowColor.setXYZ(slot, tint.r * level, tint.g * level, tint.b * level);
    glowSize.setX(slot, halo);
    slot += 1;
  }

  function strandPoint(strand, t, target) {
    target.lerpVectors(strand.a, strand.b, t);
    target.y -= strand.sag * 4 * t * (1 - t);
    return target;
  }

  const treeUnit = () => Math.max(view.scale, 0.55);
  const spin = { x: 0, y: 0, vx: 0, vy: 0, dragging: false };

  function render(time, dt) {
    const scroll = window.scrollY * view.unit;
    const { scale } = view;

    if (!spin.dragging) {
      // Damped spring: the symbol always settles facing the reader.
      spin.vx += (-14 * spin.x - 3.4 * spin.vx) * dt;
      spin.vy += (-14 * spin.y - 3.4 * spin.vy) * dt;
      spin.x += spin.vx * dt;
      spin.y += spin.vy * dt;
    }

    rig.position.set(view.x, view.y + scroll, 0);
    rig.scale.setScalar(scale);
    rig.rotation.set(
      (still ? 0.06 : 0.05 + 0.05 * Math.sin(time * 0.7)) + spin.x,
      (still ? -0.3 : 0.32 * Math.sin(time * 0.55 - 0.9)) + spin.y,
      still ? 0 : 0.012 * Math.sin(time * 0.9),
    );
    rig.updateMatrixWorld();

    slot = 0;
    quaternion.copy(rig.quaternion);
    nodes.forEach((node, i) => {
      const level = brightness(node.x * scale + view.x, i, time);
      lit[i] = level;
      point.set(node.x, node.y, FRONT - DEPTH / 2).applyMatrix4(rig.matrixWorld);
      placeBulb(point, node.r * 0.62 * scale, 0.7, node.color, level, node.r * 7.5 * scale);
    });

    const [left, right, back] = strands;
    const rise = Math.max(0.42 * scale, 0.3);
    left.b.set(leftNode.x, leftNode.y, 0).applyMatrix4(rig.matrixWorld);
    left.a.set(-view.halfW * 1.1 - 0.1, rig.position.y + leftNode.y * scale + rise, -0.2);
    right.a.set(rightNode.x, rightNode.y, 0).applyMatrix4(rig.matrixWorld);
    right.b.set(view.halfW * 1.1 + 0.1, rig.position.y + rightNode.y * scale + rise, -0.2);
    back.a.set(-view.halfW * 1.25, rig.position.y + 1.02 * scale, -0.7);
    back.b.set(view.halfW * 1.25, rig.position.y + 1.08 * scale, -0.7);

    strands.forEach((strand, s) => {
      const length = strand.a.distanceTo(strand.b);
      strand.sag = s === 2 ? 0.26 * scale : length * 0.14;
      if (!still) strand.sag *= 1 + 0.05 * Math.sin(time * 0.8 + s * 2);
      const wirePos = strand.wire.geometry.attributes.position;
      for (let i = 0; i < WIRE_POINTS; i += 1) {
        strandPoint(strand, i / (WIRE_POINTS - 1), point);
        wirePos.setXYZ(i, point.x, point.y, point.z);
      }
      wirePos.needsUpdate = true;

      const radius = 0.027 * scale;
      const count = Math.min(MAX_STRAND_BULBS, Math.max(2, Math.round(length / (0.2 * scale))));
      for (let i = 0; i < count; i += 1) {
        strandPoint(strand, (i + 0.5) / count, point);
        point.y -= radius * 1.1;
        const index = nodeCount + s * 9 + i;
        const color = garland[(i + s * 2) % garland.length];
        const level = brightness(point.x, index, time) * (s === 2 ? 0.7 : 1);
        placeBulb(point, radius, 1, color, level, 0.32 * scale);
      }
    });

    // The tree follows the page like the symbol does, and lights up from the top down.
    tree.group.position.y = scroll * view.far;
    quaternion.identity();
    tree.lights.forEach((light, i) => {
      const level = brightnessAt(2 + (1 - light.h) * 1.4, nodeCount + 80 + i, time);
      point.copy(light.position).add(tree.group.position);
      const unit = view.far * treeUnit();
      // Behind the text only a soft glow is left, no bulb.
      if (light.behindText) placeBulb(point, 0.0001, 1, light.color, level * 0.32, 0.6 * unit);
      else placeBulb(point, 0.034 * unit, 1, light.color, level, 0.42 * unit);
    });

    bulbs.count = slot;
    glow.geometry.setDrawRange(0, slot);
    bulbs.instanceMatrix.needsUpdate = true;
    bulbs.instanceColor.needsUpdate = true;
    glowPos.needsUpdate = true;
    glowColor.needsUpdate = true;
    glowSize.needsUpdate = true;

    snow.material.uniforms.uTime.value = still ? 0 : time;
    snow.material.uniforms.uScroll.value = scroll;
    snow.material.uniforms.uTextTop.value = rig.position.y - 0.62 * scale;
    sky.material.uniforms.uFocus.value.set(0.5, 0.5 + (view.y + scroll) / (2 * view.halfH));
    sky.material.uniforms.uWarm.value = lit.reduce((sum, v) => sum + Math.min(v, 1), 0) / nodeCount;

    renderer.render(scene, camera);
  }

  // Compiles off the main thread where the browser can, so the message never freezes.
  await renderer.compileAsync(scene, camera);

  document.documentElement.classList.add('has-scene'); // reserves the room for the presents
  layout();

  if (still) {
    const draw = () => render(0, 0);
    draw();
    window.addEventListener('scroll', draw, { passive: true });
    new ResizeObserver(() => {
      layout();
      draw();
    }).observe(document.body);
  } else {
    let last = 0;
    renderer.setAnimationLoop((ms) => {
      const time = ms / 1000;
      if (!last) sweepStart = time;
      render(time, Math.min(time - (last || time), 0.04));
      last = time;
    });
    new ResizeObserver(layout).observe(document.body);
    window.addEventListener('resize', layout);
    enableTouch(spin, () => {
      sweepStart = last;
    });
  }

  canvas.addEventListener('webglcontextlost', () => document.documentElement.classList.remove('has-scene'));
  canvas.addEventListener('webglcontextrestored', () => document.documentElement.classList.add('has-scene'));
}

/** Drag to turn the symbol; tap to switch the lights on again. */
function enableTouch(spin, onTap) {
  let from = null;
  box.addEventListener('pointerdown', (event) => {
    from = { x: event.clientX, y: event.clientY, spinX: spin.x, spinY: spin.y, moved: 0 };
    box.setPointerCapture(event.pointerId);
    spin.dragging = true;
    spin.vx = 0;
    spin.vy = 0;
  });
  box.addEventListener('pointermove', (event) => {
    if (!from) return;
    const dx = event.clientX - from.x;
    const dy = event.clientY - from.y;
    from.moved = Math.max(from.moved, Math.hypot(dx, dy));
    spin.y = Math.max(-0.95, Math.min(0.95, from.spinY + dx * 0.008));
    spin.x = Math.max(-0.6, Math.min(0.6, from.spinX + dy * 0.005));
  });
  const release = (event) => {
    if (!from) return;
    if (event.type === 'pointerup' && from.moved < 6) onTap();
    from = null;
    spin.dragging = false;
  };
  box.addEventListener('pointerup', release);
  box.addEventListener('pointercancel', release);
}

// Any failure here (no WebGL, blocked texture) leaves the page as it is: the message and the logo image.
new TextureLoader().load(textureUrl, async (texture) => {
  try {
    await start(texture);
  } catch (error) {
    document.documentElement.classList.remove('has-scene');
    console.warn('Natal: 3D scene unavailable, showing the image instead.', error);
  }
});
