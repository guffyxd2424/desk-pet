// Character builders. Every character returns the same "rig" so one set of animations drives them all.
import * as THREE from './vendor/three.module.js';

export const CHARACTERS = [
  { id: 'redpanda', name: 'Red panda' },
  { id: 'duck', name: 'Duck' },
  { id: 'crab', name: 'Crab' },
  { id: 'turtle', name: 'Turtle' },
  { id: 'rabbit', name: 'Rabbit' },
  { id: 'otter', name: 'Otter' },
  { id: 'whale', name: 'Whale' },
  { id: 'koala', name: 'Koala' },
];

// ---------- shared look ----------
function clayTexture() {
  const s = 256, c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d');
  g.fillStyle = '#808080'; g.fillRect(0, 0, s, s);
  for (let i = 0; i < 2600; i++) {
    const x = Math.random() * s, y = Math.random() * s, r = 1 + Math.random() * 5;
    const v = 110 + Math.random() * 40;
    g.fillStyle = `rgba(${v},${v},${v},0.18)`;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2, 2);
  return t;
}
const bump = clayTexture();
const matCache = new Map();
export function clay(color, opts = {}) {
  const k = color + JSON.stringify(opts);
  if (matCache.has(k)) return matCache.get(k);
  const m = new THREE.MeshPhysicalMaterial({
    color, roughness: opts.roughness ?? 0.78, metalness: 0,
    sheen: 0.6, sheenColor: new THREE.Color(opts.sheen ?? 0xffe2cc), sheenRoughness: 0.6,
    bumpMap: opts.smooth ? null : bump, bumpScale: opts.bumpScale ?? 0.6,
    clearcoat: opts.clearcoat ?? 0, clearcoatRoughness: 0.3,
    emissive: new THREE.Color(color), emissiveIntensity: opts.glow ?? 0.04,
  });
  if (opts.fur) m.userData.fur = color;
  matCache.set(k, m);
  return m;
}
// ---------- plush fur (shell fur: a few see-through layers around each furry part) ----------
const hairTex = (() => {
  // each pixel is one hair: its brightness is how far out it reaches
  const n = 512, c = document.createElement('canvas'); c.width = c.height = n;
  const g = c.getContext('2d'); const img = g.createImageData(n, n);
  // hairs grow in little clumps, like a plush toy's pile
  const L = 48, low = Array.from({ length: L * L }, () => Math.random());
  const lowAt = (x, y) => {
    const fx = x / n * L, fy = y / n * L, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
    const q = (i, j) => low[((j + L) % L) * L + ((i + L) % L)];
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    return (q(x0, y0) * (1 - sx) + q(x0 + 1, y0) * sx) * (1 - sy) + (q(x0, y0 + 1) * (1 - sx) + q(x0 + 1, y0 + 1) * sx) * sy;
  };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x, clump = 0.35 + 0.65 * lowAt(x, y);
    const v = Math.random() < 0.6 ? Math.min(255, (50 + Math.pow(Math.random(), 0.7) * 205) * clump) : 0;
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 2);
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
  return t;
})();
const FUR_LAYERS = 10;
const SPH_LO = new THREE.SphereGeometry(1, 22, 14);   // fur layers don't need a smooth mesh
const furMats = new Map();
function furMat(color, i) {
  const k = color + ':' + i;
  if (!furMats.has(k)) {
    const f = i / (FUR_LAYERS - 1);
    const c = new THREE.Color(color).multiplyScalar(0.72 + 0.4 * f);
    furMats.set(k, new THREE.MeshStandardMaterial({
      color: c, roughness: 1, metalness: 0, alphaMap: hairTex, alphaTest: 0.05 + 0.9 * f,
      emissive: new THREE.Color(color), emissiveIntensity: 0.05, side: THREE.FrontSide,
    }));
  }
  return furMats.get(k);
}
// wrap every mesh that uses a furry material in a few fur layers, `len` thick
function addFur(root, len) {
  const targets = [];
  root.traverse((o) => { if (o.isMesh && o.material.userData.fur) targets.push(o); });
  for (const m of targets) {
    if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
    const bb = m.geometry.boundingBox, hx = (bb.max.x - bb.min.x) / 2, hy = (bb.max.y - bb.min.y) / 2, hz = (bb.max.z - bb.min.z) / 2;
    const col = m.material.userData.fur;
    for (let i = 0; i < FUR_LAYERS; i++) {
      const d = len * (i + 1) / FUR_LAYERS;
      const sh = new THREE.Mesh(m.geometry === SPH ? SPH_LO : m.geometry, furMat(col, i));
      sh.scale.set(1 + d / Math.max(0.01, hx * m.scale.x), 1 + d / Math.max(0.01, hy * m.scale.y), 1 + d / Math.max(0.01, hz * m.scale.z));
      sh.userData.furShell = true;
      m.add(sh);
    }
  }
}
const BASIC = (c) => new THREE.MeshBasicMaterial({ color: c });
const COMMON = {
  black: clay(0x1c120e, { roughness: 0.25, clearcoat: 1, smooth: true }),
  white: BASIC(0xffffff),
  pink: clay(0xff9a95, { glow: 0.15 }),
  nose: clay(0x2a1712, { roughness: 0.35, clearcoat: 0.8, smooth: true }),
  mouthIn: clay(0x7a2c22, { smooth: true }),
  yellow: clay(0xffc93d, { sheen: 0xfff1b0 }),
  yellowDark: clay(0xe8a91f),
  wood: clay(0xb5713f),
  cream: clay(0xfff4e6, { sheen: 0xffffff }),
  cloud: clay(0xffffff, { sheen: 0xffffff, glow: 0.12 }),
  dot: clay(0x8a6a5e),
  phone: clay(0x2d3550, { roughness: 0.4 }),
  star: clay(0xffd54a, { glow: 0.35 }),
  water: clay(0x8fd0ff, { sheen: 0xffffff, glow: 0.3, roughness: 0.3, clearcoat: 1 }),
};

const SPH = new THREE.SphereGeometry(1, 40, 28);
function blob(mat, sx, sy, sz, x = 0, y = 0, z = 0, parent) {
  const m = new THREE.Mesh(SPH, mat);
  m.scale.set(sx, sy, sz);
  m.position.set(x, y, z);
  if (parent) parent.add(m);
  return m;
}
function group(parent, x = 0, y = 0, z = 0) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  if (parent) parent.add(g);
  return g;
}
function capsule(mat, r, len, parent) {
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 8, 16), mat);
  if (parent) parent.add(m);
  return m;
}

const shadowTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  grd.addColorStop(0, 'rgba(60,25,10,0.35)'); grd.addColorStop(1, 'rgba(60,25,10,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
})();

const STAR = (() => {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2, r = i % 2 ? 0.05 : 0.13;
    i ? s.lineTo(Math.cos(a) * r, Math.sin(a) * r) : s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  return new THREE.ExtrudeGeometry(s, { depth: 0.04, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 2 });
})();

// ---------- character definitions ----------
const DEFS = {
  redpanda: {
    body: 0xd2622f, limb: 0x4a2618, belly: 0x4a2618,
    muzzle: 'panda', ears: 'pointy', earOuter: 0xfff4e6, earInner: 0x4a2618,
    tail: 'ringed', arms: 'paw', legs: 'paw',
  },
  duck: {
    // a fluffy plush chick: big round head sunk into a round body
    body: 0xf0b800, head: 0xf2bd00, limb: 0xeab000, belly: 0xf0b800, fur: 0.08,
    bodyScale: [0.9, 0.82, 0.82], headY: 1.46, HR: [0.96, 0.88, 0.88],
    muzzle: 'beak', beak: 0xff9a1a, beakScale: 0.62, ears: 'none', tail: 'tuft', arms: 'wing', legs: 'feet', feet: 0xff9a2e,
    shoulder: [0.8, 0.92, 0.1], eyeU: 0.38, eyeV: 0.06, eyeScale: 0.95, noBlush: true,
  },
  crab: {
    body: 0xec5a3e, head: 0xec5a3e, limb: 0xe14b31, belly: 0xffb49c,
    single: true, headY: 0.92, HR: [1.25, 0.82, 0.95], bodyScale: [0.01, 0.01, 0.01],
    muzzle: 'plain', ears: 'none', eyeStalks: true, tail: 'none', arms: 'claw', legs: 'crab',
    shoulder: [1.05, 0.95, 0.25], blush: [0.5, -0.15], eyeU: 0.3,
  },
  turtle: {
    body: 0x8fcf7a, head: 0x9bd987, limb: 0x86c46f, belly: 0xf1e2a9,
    muzzle: 'plain', ears: 'none', tail: 'stub', arms: 'paw', legs: 'paw', shell: true,
    HR: [0.98, 0.84, 0.86], blush: [0.55, -0.15],
  },
  rabbit: {
    body: 0xf7efe6, head: 0xfbf4ec, limb: 0xefe4d8, belly: 0xffffff,
    muzzle: 'snout', muzzleColor: 0xffffff, noseColor: 0xff8f9c, noseSize: [0.08, 0.06, 0.05], teeth: true,
    ears: 'bunny', earOuter: 0xfbf4ec, earInner: 0xffb3c0, tail: 'puff', arms: 'paw', legs: 'paw',
  },
  otter: {
    body: 0x8a5a3c, head: 0x956446, limb: 0x6e432b, belly: 0xe9d3b6,
    muzzle: 'snout', muzzleColor: 0xeedbc0, noseColor: 0x2a1712, noseSize: [0.13, 0.09, 0.07], whiskers: true,
    ears: 'round', earOuter: 0x7a4c31, tail: 'otter', arms: 'paw', legs: 'paw',
  },
  whale: {
    body: 0x6fa8e8, head: 0x76b0ef, limb: 0x5d97d8, belly: 0xdbeeff,
    single: true, headY: 1.02, HR: [1.18, 1.0, 1.05], bodyScale: [0.01, 0.01, 0.01],
    muzzle: 'plain', ears: 'none', tail: 'whale', arms: 'fin', legs: 'none', spout: true,
    shoulder: [1.02, 0.85, 0.2], blush: [0.55, -0.2], eyeV: 0.02, eyeU: 0.36,
  },
  koala: {
    body: 0x9ea3ab, head: 0xa8adb5, limb: 0x868b93, belly: 0xefe7dc,
    muzzle: 'snout', muzzleColor: null, noseColor: 0x3a3436, noseSize: [0.17, 0.22, 0.12], koalaNose: true,
    ears: 'koala', earOuter: 0xa8adb5, earInner: 0xf4efe9, tail: 'none', arms: 'paw', legs: 'paw',
  },
};

// ---------- builder ----------
export function buildCharacter(id) {
  const d = Object.assign({
    bodyScale: [0.78, 0.72, 0.68], headY: 1.72, HR: [1.05, 0.88, 0.9], eyeU: 0.3, eyeV: 0.08,
    shoulder: [0.62, 1.0, 0.22], blush: [0.66, -0.2],
  }, DEFS[id] || DEFS.redpanda);
  const C = (c) => clay(c, d.fur ? { fur: true, bumpScale: 0.3 } : {});
  const bodyM = C(d.body), headM = C(d.head ?? d.body), limbM = C(d.limb), bellyM = C(d.belly);

  const root = new THREE.Group();
  const bodyG = group(root);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.2), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.01;
  root.add(shadow);
  if (d.single) shadow.scale.set(1.15, 1, 1.1);

  // body
  const [bx, by, bz] = d.bodyScale;
  if (!d.single) {
    blob(bodyM, bx, by, bz, 0, 0.72, 0, bodyG);
    blob(bellyM, bx * 0.7, by * 0.69, 0.4, 0, 0.6, bz * 0.5, bodyG);
  }

  // legs
  if (d.legs === 'paw') {
    blob(limbM, 0.26, 0.2, 0.32, -0.38, 0.17, 0.32, bodyG);
    blob(limbM, 0.26, 0.2, 0.32, 0.38, 0.17, 0.32, bodyG);
  } else if (d.legs === 'feet') {
    const f = C(d.feet);
    blob(f, 0.24, 0.08, 0.34, -0.3, 0.07, 0.38, bodyG);
    blob(f, 0.24, 0.08, 0.34, 0.3, 0.07, 0.38, bodyG);
  } else if (d.legs === 'crab') {
    for (const side of [-1, 1]) for (let i = 0; i < 3; i++) {
      const g = group(bodyG, side * 0.95, 0.45, 0.2 - i * 0.32);
      g.rotation.z = side * (0.9 + i * 0.1);
      g.rotation.y = side * (0.2 - i * 0.25);
      const l = capsule(limbM, 0.07, 0.42, g); l.position.y = -0.24;
    }
  }

  // head
  const HR = d.HR;
  const headG = group(bodyG, 0, d.headY, 0.05);
  blob(headM, HR[0], HR[1], HR[2], 0, 0, 0, headG);
  if (d.single) blob(bellyM, HR[0] * 0.72, HR[1] * 0.55, HR[2] * 0.5, 0, -HR[1] * 0.42, HR[2] * 0.52, headG);

  const furPush = d.fur ? d.fur * 0.7 : 0;
  const onHead = (u, v, push = 0) => (push += furPush, new THREE.Vector3(Math.sin(u) * Math.cos(v) * (HR[0] + push), Math.sin(v) * (HR[1] + push), Math.cos(u) * Math.cos(v) * (HR[2] + push)));
  function stick(mesh, u, v, push = 0) {
    const p = onHead(u, v, push);
    mesh.position.copy(p);
    const n = new THREE.Vector3(p.x / (HR[0] ** 2), p.y / (HR[1] ** 2), p.z / (HR[2] ** 2)).normalize();
    mesh.lookAt(p.clone().add(n));
    return mesh;
  }

  // eyes
  function makeEye(side) {
    let g;
    let stalk = null;
    if (d.eyeStalks) {
      stalk = group(headG, side * 0.42, HR[1] * 0.78, 0.25);
      stalk.rotation.z = -side * 0.18;
      const s = capsule(C(d.body), 0.07, 0.32, stalk); s.position.y = 0.2;
      g = group(stalk, 0, 0.5, 0.02);
      blob(COMMON.cream, 0.2, 0.2, 0.17, 0, 0, -0.06, g);
      g.position.z = 0.08;
    } else {
      g = group(headG);
      stick(g, side * d.eyeU, d.eyeV, 0.0);
    }
    const open = group(g, 0, 0, d.eyeStalks ? 0.09 : 0);
    if (d.fur) {
      // shiny black bead eyes, like a plush toy's
      blob(COMMON.black, 0.115, 0.115, 0.09, 0, 0, 0.02, open);
      blob(COMMON.white, 0.028, 0.028, 0.015, 0.035, 0.045, 0.1, open);
    } else {
      blob(COMMON.black, 0.11, 0.135, 0.06, 0, 0, 0, open);
      blob(COMMON.white, 0.035, 0.04, 0.02, 0.035, 0.05, 0.05, open);
      blob(COMMON.white, 0.015, 0.015, 0.01, -0.03, -0.045, 0.055, open);
    }
    if (d.eyeScale) open.scale.setScalar(d.eyeScale);
    const happy = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.025, 8, 20, Math.PI), COMMON.black);
    if (d.eyeScale) happy.scale.setScalar(d.eyeScale);
    happy.position.set(0, -0.03, d.eyeStalks ? 0.12 : 0.03);
    happy.visible = false;
    g.add(happy);
    return { g, open, happy, stalk };
  }
  const eyes = [makeEye(-1), makeEye(1)];

  // face / mouth
  let mouthAnchor;      // position on the face for the mouth
  let mouthSet = () => {};
  const smileCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.12, 0.02, -0.02), new THREE.Vector3(-0.065, -0.035, 0.0), new THREE.Vector3(0, -0.05, 0.01),
    new THREE.Vector3(0.065, -0.035, 0.0), new THREE.Vector3(0.12, 0.02, -0.02),
  ]);
  function smileMouth(pos, scale = 1) {
    const mouthG = group(headG); mouthG.position.copy(pos); mouthG.scale.setScalar(scale);
    const smile = new THREE.Mesh(new THREE.TubeGeometry(smileCurve, 24, 0.017, 6), COMMON.nose);
    mouthG.add(smile);
    const open = blob(COMMON.mouthIn, 0.075, 0.06, 0.03, 0, -0.06, 0, mouthG);
    open.scale.setScalar(0.001);
    let teeth = null;
    if (d.teeth) {
      teeth = group(mouthG, 0, -0.035, 0.02);
      for (const x of [-0.028, 0.028]) { const t = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.06, 0.02), COMMON.white); t.position.set(x, -0.02, 0); teeth.add(t); }
    }
    mouthSet = (m) => {
      m = Math.max(0.001, m);
      open.scale.set(0.075 * (0.6 + m * 0.4), 0.06 * m, 0.03);
      smile.visible = m < 0.5;
      if (teeth) teeth.visible = m < 0.5;
    };
    return mouthG;
  }

  if (d.muzzle === 'panda') {
    const muzzle = stick(blob(COMMON.cream, 0.5, 0.36, 0.34, 0, 0, 0, headG), 0, -0.36, -0.22);
    stick(blob(COMMON.cream, 0.36, 0.3, 0.26, 0, 0, 0, headG), -0.78, -0.28, -0.13);
    stick(blob(COMMON.cream, 0.36, 0.3, 0.26, 0, 0, 0, headG), 0.78, -0.28, -0.13);
    stick(blob(COMMON.cream, 0.15, 0.1, 0.05, 0, 0, 0, headG), -0.34, 0.36, -0.01);
    stick(blob(COMMON.cream, 0.15, 0.1, 0.05, 0, 0, 0, headG), 0.34, 0.36, -0.01);
    stick(blob(C(0xa8441d), 0.09, 0.2, 0.06, 0, 0, 0, headG), -0.47, -0.3, 0.03).rotateZ(-0.3);
    stick(blob(C(0xa8441d), 0.09, 0.2, 0.06, 0, 0, 0, headG), 0.47, -0.3, 0.03).rotateZ(0.3);
    const nose = blob(COMMON.nose, 0.1, 0.07, 0.06, 0, 0, 0, headG);
    nose.position.copy(muzzle.position).add(new THREE.Vector3(0, 0.12, 0.31));
    smileMouth(muzzle.position.clone().add(new THREE.Vector3(0, -0.02, 0.33)));
  } else if (d.muzzle === 'snout') {
    let front;
    if (d.muzzleColor != null) {
      const muzzle = stick(blob(C(d.muzzleColor), 0.42, 0.3, 0.3, 0, 0, 0, headG), 0, -0.34, -0.17);
      front = muzzle.position.clone().add(new THREE.Vector3(0, 0, 0.27));
    } else front = onHead(0, -0.22, 0);
    const nose = blob(C(d.noseColor), ...d.noseSize, 0, 0, 0, headG);
    nose.material = clay(d.noseColor, { roughness: 0.35, clearcoat: 0.8, smooth: true });
    nose.position.copy(front).add(new THREE.Vector3(0, d.koalaNose ? 0.08 : 0.1, d.koalaNose ? 0.04 : 0.03));
    const mpos = d.koalaNose ? onHead(0, -0.5, 0.0) : front.clone().add(new THREE.Vector3(0, -0.05, 0.04));
    smileMouth(mpos);
    if (d.whiskers) {
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++)
        blob(COMMON.nose, 0.018, 0.018, 0.01, s * (0.12 + (i % 2) * 0.06), -0.02 - i * 0.05, 0, headG).position.add(front).add(new THREE.Vector3(0, 0.04, -0.02 + (i === 1 ? 0.01 : -0.01)));
    }
  } else if (d.muzzle === 'beak') {
    const beakM = clay(d.beak, { roughness: 0.5 });
    const k = d.beakScale ?? 1;
    const p = onHead(0, -0.22, -0.08);
    const upper = blob(beakM, 0.34 * k, 0.11 * k, 0.26 * k, p.x, p.y, p.z + 0.12 * k + 0.02 * (1 - k), headG);
    const lowerG = group(headG, p.x, p.y - 0.06 * k, p.z + 0.05);
    const lower = blob(beakM, 0.26 * k, 0.08 * k, 0.2 * k, 0, -0.02 * k, 0.06 * k, lowerG);
    const inside = blob(COMMON.mouthIn, 0.22 * k, 0.05 * k, 0.16 * k, 0, 0.02 * k, 0.05 * k, lowerG);
    inside.visible = false;
    mouthSet = (m) => { lowerG.rotation.x = m * 0.45; inside.visible = m > 0.2; };
  } else {
    // plain: smile right on the face
    smileMouth(onHead(0, d.single ? -0.12 : -0.2, 0.0), 1.1);
  }

  // blush
  if (!d.noBlush) for (const s of [-1, 1]) stick(blob(COMMON.pink, 0.12, 0.075, 0.04, 0, 0, 0, headG), s * d.blush[0], d.blush[1], d.muzzle === 'panda' ? 0.1 : 0.0);

  // ears
  const ears = [];
  for (const side of [-1, 1]) {
    let pivot = null, base = 0;
    if (d.ears === 'pointy') {
      pivot = group(headG); pivot.position.copy(onHead(side * 0.62, 0.72, -0.12));
      base = -side * 0.45;
      blob(C(d.earOuter), 0.3, 0.33, 0.13, 0, 0.18, 0, pivot);
      blob(C(d.earInner), 0.2, 0.22, 0.08, 0, 0.16, 0.07, pivot);
    } else if (d.ears === 'bunny') {
      pivot = group(headG); pivot.position.copy(onHead(side * 0.32, 0.9, -0.1));
      base = -side * 0.22;
      blob(C(d.earOuter), 0.19, 0.62, 0.12, 0, 0.55, 0, pivot);
      blob(C(d.earInner), 0.1, 0.48, 0.06, 0, 0.55, 0.075, pivot);
    } else if (d.ears === 'koala') {
      pivot = group(headG); pivot.position.copy(onHead(side * 0.95, 0.5, -0.05));
      base = -side * 0.25;
      blob(C(d.earOuter), 0.42, 0.4, 0.16, 0, 0.12, 0, pivot);
      blob(C(d.earInner), 0.28, 0.27, 0.1, 0, 0.1, 0.08, pivot);
    } else if (d.ears === 'round') {
      pivot = group(headG); pivot.position.copy(onHead(side * 0.78, 0.5, -0.06));
      base = -side * 0.3;
      blob(C(d.earOuter), 0.17, 0.15, 0.1, 0, 0.04, 0, pivot);
    } else if (d.ears === 'tuft' && side === 1) {
      pivot = group(headG, 0, HR[1] * 0.92, 0.05);
      blob(headM, 0.06, 0.2, 0.06, 0, 0.15, 0, pivot).rotation.z = 0.3;
      blob(headM, 0.05, 0.16, 0.05, 0.08, 0.1, -0.02, pivot).rotation.z = -0.5;
    }
    if (pivot) { pivot.rotation.z = base; ears.push({ pivot, base, side: d.ears === 'tuft' ? 0 : side }); }
  }
  // crab eye stalks wiggle like ears
  for (const e of eyes) if (e.stalk) ears.push({ pivot: e.stalk, base: e.stalk.rotation.z, side: -Math.sign(e.stalk.position.x) * 0.6 });

  // arms
  function makeArm(side) {
    const [sx, sy, sz] = d.shoulder;
    const pivot = group(bodyG, side * sx, sy, sz);
    if (d.arms === 'paw') { const a = capsule(limbM, 0.17, 0.32, pivot); a.position.y = -0.27; }
    else if (d.arms === 'wing') { const a = blob(limbM, 0.14, 0.36, 0.26, 0, -0.26, -0.05, pivot); a.rotation.z = side * 0.15; }
    else if (d.arms === 'fin') { const a = blob(limbM, 0.13, 0.38, 0.26, 0, -0.28, 0, pivot); a.rotation.z = side * 0.25; }
    else if (d.arms === 'claw') {
      const a = capsule(limbM, 0.1, 0.26, pivot); a.position.y = -0.22;
      const c = group(pivot, 0, -0.52, 0.02);
      blob(bodyM, 0.22, 0.26, 0.17, 0, -0.06, 0, c);
      const top = blob(bodyM, 0.1, 0.2, 0.12, side * 0.1, -0.32, 0, c); top.rotation.z = side * 0.35;
      const bot = blob(bodyM, 0.08, 0.16, 0.1, -side * 0.1, -0.29, 0, c); bot.rotation.z = -side * 0.3;
    }
    const hand = group(pivot, 0, d.arms === 'claw' ? -0.6 : -0.5, 0.04);
    pivot.rotation.z = side * 0.35;
    return { pivot, hand };
  }
  const armL = makeArm(-1), armR = makeArm(1);

  // tail
  let tailUpdate = () => {};
  function chainTail(path, radii, mats, end, dense = 1) {
    if (dense > 1) {
      const curve = new THREE.CatmullRomCurve3(path.map((q) => new THREE.Vector3(...q)));
      const n = (path.length - 1) * dense + 1, r0 = radii, n0 = path.length;
      path = curve.getPoints(n - 1).map((v) => [v.x, v.y, v.z]);
      radii = (i) => r0((i / (n - 1)) * (n0 - 1));
    }
    const segs = path.map((_, i) => blob(mats(i), radii(i), radii(i), radii(i), 0, 0, 0, bodyG));
    let endG = null;
    if (end) { endG = group(bodyG); end(endG); }
    tailUpdate = (t, amp, speed) => {
      for (let i = 0; i < segs.length; i++) {
        const [x, y, z] = path[i], f = i / (segs.length - 1);
        const sway = Math.sin(t * speed - i * 0.45) * amp * f * 2.2;
        segs[i].position.set(x + sway * 0.4, y + Math.abs(sway) * 0.15, z - sway * 0.6);
      }
      if (endG) { endG.position.copy(segs[segs.length - 1].position); endG.rotation.z = Math.sin(t * speed - segs.length * 0.45) * amp * 1.5; }
    };
  }
  if (d.tail === 'ringed') {
    const ring = C(0xf0a46a), dark = C(0xa8441d);
    chainTail([[0.35, 0.42, -0.55], [0.72, 0.5, -0.55], [1.0, 0.68, -0.48], [1.18, 0.92, -0.4], [1.24, 1.18, -0.34], [1.2, 1.44, -0.3], [1.08, 1.66, -0.28], [0.92, 1.82, -0.28], [0.76, 1.9, -0.3]],
      (i) => 0.34 - i * 0.012, (i) => (i % 3 === 2 ? ring : i === 8 ? dark : bodyM));
  } else if (d.tail === 'otter') {
    chainTail([[0.3, 0.3, -0.6], [0.65, 0.25, -0.6], [0.98, 0.25, -0.5], [1.25, 0.32, -0.38], [1.45, 0.45, -0.28], [1.58, 0.6, -0.2]],
      (i) => 0.27 - i * 0.03, () => bodyM, null, 5);
  } else if (d.tail === 'whale') {
    chainTail([[0.7, 0.45, -0.8], [1.05, 0.55, -0.75], [1.32, 0.75, -0.65], [1.48, 1.0, -0.55]],
      (i) => 0.36 - i * 0.07, () => bodyM,
      (g) => { const l = blob(bodyM, 0.36, 0.13, 0.2, -0.22, 0.2, 0, g); l.rotation.z = 0.6; const r = blob(bodyM, 0.36, 0.13, 0.2, 0.22, 0.2, 0, g); r.rotation.z = -0.6; }, 3);
  } else if (d.tail === 'puff') {
    const p = blob(COMMON.cream, 0.24, 0.24, 0.24, 0.55, 0.42, -0.5, bodyG);
    tailUpdate = (t, amp, speed) => { p.position.x = 0.55 + Math.sin(t * speed * 2) * amp * 0.3; };
  } else if (d.tail === 'tuft') {
    const g = group(bodyG, 0.45, 0.55, -0.5);
    blob(bodyM, 0.16, 0.3, 0.14, 0, 0.2, 0, g).rotation.z = -0.6;
    tailUpdate = (t, amp, speed) => { g.rotation.z = Math.sin(t * speed * 2) * amp * 1.5; };
  } else if (d.tail === 'stub') {
    const g = group(bodyG, 0.3, 0.3, -0.6);
    blob(limbM, 0.12, 0.1, 0.2, 0, 0, -0.1, g);
    tailUpdate = (t, amp, speed) => { g.rotation.y = Math.sin(t * speed * 2) * amp * 2; };
  }

  // extras
  let extraUpdate = () => {};
  if (d.shell) {
    const shellM = C(0x5a8f3c), spotM = C(0x7cb35a), rimM = C(0x4a7a30);
    const sh = group(bodyG, 0, 0.78, -0.18);
    blob(shellM, 0.92, 0.82, 0.72, 0, 0, -0.1, sh);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.86, 0.09, 12, 40), rimM);
    rim.scale.set(1, 1, 0.9); rim.position.z = 0.12; sh.add(rim);
    for (const [u, v] of [[0, 0.3], [0.9, 0.2], [-0.9, 0.2], [0.5, 0.75], [-0.5, 0.75], [Math.PI, 0.2], [2.2, 0.4], [-2.2, 0.4]]) {
      const p = new THREE.Vector3(Math.sin(u) * Math.cos(v) * 0.92, Math.sin(v) * 0.82, -0.1 + Math.cos(u) * Math.cos(v) * -0.72);
      const s = blob(spotM, 0.2, 0.2, 0.06, p.x, p.y, p.z, sh);
      s.lookAt(p.clone().multiplyScalar(2));
    }
    // cream belly plate in front of the shell rim
    blob(C(d.belly), 0.6, 0.62, 0.3, 0, 0.66, 0.42, bodyG);
  }
  if (d.spout) {
    const sp = group(headG, 0, HR[1] * 0.98, -0.05);
    const drops = [[0, 0.25, 0.09], [-0.18, 0.42, 0.07], [0.18, 0.42, 0.07], [0, 0.5, 0.08], [-0.3, 0.28, 0.06], [0.3, 0.28, 0.06]]
      .map(([x, y, r]) => blob(COMMON.water, r, r * 1.2, r, x, y, 0, sp));
    extraUpdate = (t, st) => {
      const on = st === 'done' || st === 'asking' || (t % 20) < 2.5;
      drops.forEach((m, i) => { const b = (t * 2 + i * 0.3) % 1; m.visible = on; m.position.y = 0.15 + b * 0.45; m.scale.setScalar(on ? (0.06 + 0.04 * (1 - b)) : 0.001); });
    };
  }

  if (d.fur) addFur(bodyG, d.fur);

  // ---------- props shared by every character ----------
  const hat = group(headG, 0, HR[1] * 0.75, -0.06);
  const hatDome = new THREE.Mesh(new THREE.SphereGeometry(0.82, 36, 20, 0, Math.PI * 2, 0, Math.PI / 2), COMMON.yellow);
  hatDome.scale.set(1.08, 0.78, 1.02); hat.add(hatDome);
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.02, 0.08, 40), COMMON.yellowDark);
  brim.scale.set(1.0, 1, 0.95); brim.position.set(0, 0.0, 0.08); hat.add(brim);
  blob(COMMON.yellowDark, 0.1, 0.1, 0.1, 0, 0.05, 0, hat).scale.set(0.1, 0.62, 0.84);
  hat.rotation.x = -0.12; hat.userData.s = 0;
  if (d.eyeStalks) hat.position.y = HR[1] * 0.62;

  const hammer = group(armR.hand);
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.62, 12), COMMON.wood);
  handle.position.set(0, -0.22, 0); hammer.add(handle);
  const hHead = capsule(COMMON.cream, 0.14, 0.26, hammer); hHead.rotation.z = Math.PI / 2; hHead.position.set(0, -0.52, 0);
  hammer.userData.s = 0;

  const topY = d.headY + HR[1] + (d.ears === 'bunny' ? 1.0 : d.eyeStalks ? 0.75 : 0.45);
  const cloud = group(root, -0.95, Math.max(3.25, topY + 0.55), 0.2);
  cloud.userData.y = cloud.position.y;
  [[0, 0, 0.42], [0.42, 0.06, 0.34], [-0.42, 0.04, 0.34], [0.2, 0.28, 0.32], [-0.2, 0.26, 0.3], [0.0, -0.16, 0.34]]
    .forEach(([x, y, r]) => blob(COMMON.cloud, r * 1.15, r, r * 0.75, x, y, 0, cloud));
  const cloudDots = [-0.3, 0, 0.3].map((x) => blob(COMMON.dot, 0.075, 0.075, 0.06, x, 0.02, 0.3, cloud));
  blob(COMMON.cloud, 0.12, 0.11, 0.1, 0.45, -0.55, 0.1, cloud);
  blob(COMMON.cloud, 0.07, 0.065, 0.06, 0.7, -0.82, 0.1, cloud);
  cloud.userData.s = 0;

  const phone = group(bodyG, 0, d.single ? 0.75 : 0.86, d.single ? HR[2] + 0.12 : 0.84);
  phone.add(new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.86, 0.08), COMMON.phone));
  const scrMat = BASIC(0x9fd3ff);
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.74), scrMat); scr.position.z = 0.045; phone.add(scr);
  const card = new THREE.Mesh(new THREE.PlaneGeometry(0.38, 0.16), BASIC(0xffffff)); card.position.set(0, 0.18, 0.05); phone.add(card);
  blob(COMMON.star, 0.07, 0.07, 0.03, -0.12, 0.18, 0.06, phone);
  [0.03, -0.02].forEach((y, i) => { const l = new THREE.Mesh(new THREE.PlaneGeometry(i ? 0.14 : 0.2, 0.025), BASIC(0x9aa9c0)); l.position.set(0.05 + (i ? -0.03 : 0), 0.18 + y, 0.055); phone.add(l); });
  phone.rotation.x = 0.12; phone.userData.s = 0;

  const sparkles = [];
  for (let i = 0; i < 6; i++) {
    const m = new THREE.Mesh(STAR, COMMON.star);
    m.userData = { a: (i / 6) * Math.PI * 2, s: 0 };
    root.add(m); sparkles.push(m);
  }

  const bang = group(headG, HR[0] * 0.92, HR[1] * 1.05, 0.2);
  blob(COMMON.yellow, 0.07, 0.2, 0.07, 0, 0.12, 0, bang);
  blob(COMMON.yellow, 0.07, 0.07, 0.07, 0, -0.18, 0, bang);
  bang.rotation.z = -0.3; bang.userData.s = 0;
  if (d.ears === 'bunny') bang.position.set(HR[0] * 1.15, HR[1] * 0.6, 0.2);

  // laptop (Claude is writing / generating)
  const laptop = group(bodyG, 0, d.single ? 0.32 : 0.42, d.single ? HR[2] + 0.35 : 0.98);
  const lapBase = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.06, 0.55), clay(0xc9ced8, { roughness: 0.4 }));
  laptop.add(lapBase);
  const keys = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.3), BASIC(0x8a909c)); keys.rotation.x = -Math.PI / 2; keys.position.set(0, 0.035, 0.05); laptop.add(keys);
  const lid = group(laptop, 0, 0.03, -0.27); lid.rotation.x = 0.35;
  const lidM = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.58, 0.04), clay(0xc9ced8, { roughness: 0.4 })); lidM.position.y = 0.29; lid.add(lidM);
  // the screen faces the character; we see the back of the lid with a little logo
  blob(COMMON.star, 0.07, 0.07, 0.02, 0, 0.3, 0.025, lid);
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.5), BASIC(0xbfe6ff)); glow.position.set(0, 0.29, -0.025); glow.rotation.y = Math.PI; lid.add(glow);
  laptop.userData.s = 0;

  // magnifying glass (Claude is reading / searching)
  const magnifier = group(armR.hand);
  const mh = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.055, 0.34, 12), COMMON.wood); mh.rotation.x = Math.PI / 2; mh.position.z = 0.15; magnifier.add(mh);
  const ringG = group(magnifier, 0, 0, 0.5);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.045, 12, 32), clay(0xffc93d, { roughness: 0.35, clearcoat: 1 })); ringG.add(ring);
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.19, 32), new THREE.MeshPhysicalMaterial({ color: 0xcfeeff, transparent: true, opacity: 0.45, roughness: 0.05, clearcoat: 1 }));
  ringG.add(lens);
  ringG.rotation.x = Math.PI / 2;
  magnifier.userData.s = 0;

  // nightcap (late at night)
  const nightcap = group(headG, 0, HR[1] * 0.7, 0.05);
  const capCone = new THREE.Mesh(new THREE.ConeGeometry(0.62, 1.0, 32, 1, true), clay(0x6c7fd8));
  capCone.position.y = 0.42; capCone.rotation.z = -0.35; capCone.position.x = 0.15; nightcap.add(capCone);
  const capBand = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.11, 12, 36), clay(0xf4efe9)); capBand.rotation.x = Math.PI / 2; capBand.scale.set(1.05, 1, 1); nightcap.add(capBand);
  blob(clay(0xf4efe9), 0.15, 0.15, 0.15, 0.52, 0.82, 0, nightcap);
  blob(COMMON.star, 0.06, 0.06, 0.02, -0.05, 0.4, 0.42, nightcap);
  nightcap.rotation.x = 0.15; nightcap.rotation.z = 0.15; nightcap.userData.s = 0;
  if (d.ears === 'bunny' || d.eyeStalks) nightcap.position.y = HR[1] * 0.62;

  // sweat drop (something failed)
  const sweat = group(headG, -HR[0] * 0.78, HR[1] * 0.45, HR[2] * 0.45);
  blob(COMMON.water, 0.09, 0.13, 0.07, 0, 0, 0, sweat);
  const sTip = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.12, 16), COMMON.water); sTip.position.y = 0.13; sweat.add(sTip);
  sweat.userData.s = 0;

  const pickables = [];
  bodyG.traverse((o) => { if (o.isMesh) pickables.push(o); });

  return {
    id, root, bodyG, headG, shadow, armL, armR, ears, eyes, mouthSet, tailUpdate, extraUpdate,
    laptop, lid, glow, magnifier, nightcap, sweat,
    hat, hammer, cloud, cloudDots, phone, scr, sparkles, bang, pickables,
    sparkleY: d.single ? 1.2 : 1.6,
    dispose() {
      root.traverse((o) => { if (o.isMesh && o.geometry !== SPH && o.geometry !== SPH_LO && o.geometry !== STAR) o.geometry.dispose(); });
    },
  };
}
