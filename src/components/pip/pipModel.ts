// Pip: Presence's character, a small producer bot with a visor face, headset mic and floating hands.
// Built from primitives with toon shading + inverted-hull outlines so it stays light and fully animatable.
// The same model renders live on the website and is snapshotted to PNGs (public/pip) for the app.
import * as THREE from "three";

export type PipState = "idle" | "thinking" | "happy" | "wave" | "talk";

const ACCENT = 0xd2f54c;
const BODY = 0x2c2c31;
const BODY_LIGHT = 0x3b3b42;
const VISOR = 0x0b0b0e;
const INK = 0x050506;

function toonRamp() {
  const data = new Uint8Array([70, 70, 70, 255, 160, 160, 160, 255, 255, 255, 255, 255]);
  const tex = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return tex;
}

export function createPip() {
  const disposables: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T) => (disposables.push(x), x);
  const ramp = keep(toonRamp());
  const toon = (color: number) => keep(new THREE.MeshToonMaterial({ color, gradientMap: ramp }));
  const glow = (color = ACCENT) => keep(new THREE.MeshBasicMaterial({ color }));
  const outlineMat = keep(new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide }));

  /** mesh + a slightly larger back-face copy = cartoon outline */
  const part = (geo: THREE.BufferGeometry, mat: THREE.Material, outline = 0.035) => {
    keep(geo);
    const g = new THREE.Group();
    const m = new THREE.Mesh(geo, mat);
    g.add(m);
    if (outline > 0) {
      const o = new THREE.Mesh(geo, outlineMat);
      o.scale.setScalar(1 + outline);
      g.add(o);
    }
    return g;
  };

  const root = new THREE.Group();   // floats up and down
  const body = new THREE.Group();   // turns toward the pointer
  root.add(body);

  // body: one soft bean
  const bean = part(new THREE.CapsuleGeometry(0.7, 0.42, 12, 32), toon(BODY), 0.03);
  bean.scale.set(1, 1, 0.92);
  body.add(bean);
  // lighter belly panel
  const belly = part(new THREE.SphereGeometry(0.42, 32, 16), toon(BODY_LIGHT), 0);
  belly.scale.set(1, 0.8, 0.45);
  belly.position.set(0, -0.42, 0.5);
  body.add(belly);
  // brand mark on the belly: ring + dot
  const ring = part(new THREE.TorusGeometry(0.11, 0.025, 12, 40), glow(), 0);
  ring.position.set(0, -0.4, 0.69);
  body.add(ring);
  const dot = part(new THREE.SphereGeometry(0.035, 16, 8), glow(), 0);
  dot.position.set(0, -0.4, 0.7);
  body.add(dot);

  // head group (visor, eyes, mouth) tilts on its own
  const head = new THREE.Group();
  head.position.set(0, 0.32, 0);
  body.add(head);
  const visor = part(new THREE.CapsuleGeometry(0.3, 0.5, 10, 32), toon(VISOR), 0.04);
  visor.rotation.z = Math.PI / 2;
  visor.scale.set(1, 1, 0.42);
  visor.position.set(0, 0, 0.56);
  head.add(visor);

  const eyes = new THREE.Group();
  eyes.position.set(0, 0.02, 0.7);
  head.add(eyes);
  const eyeGeo = new THREE.CapsuleGeometry(0.06, 0.1, 6, 16);
  const eyeL = part(eyeGeo, glow(), 0);
  const eyeR = part(eyeGeo.clone(), glow(), 0);
  eyeL.position.x = -0.17;
  eyeR.position.x = 0.17;
  eyes.add(eyeL, eyeR);
  // happy eyes: little arcs  ^ ^
  const arcGeo = new THREE.TorusGeometry(0.075, 0.022, 8, 20, Math.PI);
  const happyL = part(arcGeo, glow(), 0);
  const happyR = part(arcGeo.clone(), glow(), 0);
  happyL.position.set(-0.17, -0.02, 0);
  happyR.position.set(0.17, -0.02, 0);
  const happy = new THREE.Group();
  happy.add(happyL, happyR);
  happy.visible = false;
  eyes.add(happy);
  const mouth = part(new THREE.CapsuleGeometry(0.02, 0.08, 4, 8), glow(), 0);
  mouth.rotation.z = Math.PI / 2;
  mouth.position.set(0, -0.15, 0.69);
  mouth.visible = false;
  head.add(mouth);

  // antenna
  const stalk = part(new THREE.CylinderGeometry(0.018, 0.018, 0.26, 8), toon(BODY_LIGHT), 0.08);
  stalk.position.set(0.12, 1.0, 0);
  stalk.rotation.z = -0.25;
  body.add(stalk);
  const bulb = part(new THREE.SphereGeometry(0.065, 16, 12), glow(), 0.12);
  bulb.position.set(0.155, 1.14, 0);
  body.add(bulb);

  // headset: band over the head, ear cups, mic arm
  const band = part(new THREE.TorusGeometry(0.74, 0.035, 10, 48, Math.PI), toon(BODY_LIGHT), 0.06);
  band.position.set(0, 0.32, -0.05);
  body.add(band);
  const cupGeo = new THREE.CylinderGeometry(0.17, 0.17, 0.1, 24);
  const cupL = part(cupGeo, toon(BODY_LIGHT), 0.06);
  const cupR = part(cupGeo.clone(), toon(BODY_LIGHT), 0.06);
  cupL.rotation.z = cupR.rotation.z = Math.PI / 2;
  cupL.position.set(-0.74, 0.32, -0.05);
  cupR.position.set(0.74, 0.32, -0.05);
  body.add(cupL, cupR);
  const armPath = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.8, 0.28, 0.0),
    new THREE.Vector3(-0.8, 0.02, 0.32),
    new THREE.Vector3(-0.62, -0.2, 0.58),
    new THREE.Vector3(-0.42, -0.26, 0.72),
  ]);
  const arm = part(new THREE.TubeGeometry(armPath, 32, 0.026, 8, false), toon(BODY_LIGHT), 0.12);
  body.add(arm);
  const mic = part(new THREE.CapsuleGeometry(0.05, 0.07, 6, 12), glow(), 0.12);
  mic.rotation.z = Math.PI / 2;
  mic.position.set(-0.38, -0.27, 0.74);
  body.add(mic);

  // floating hands
  const handGeo = new THREE.SphereGeometry(0.15, 24, 16);
  const handL = part(handGeo, toon(BODY_LIGHT), 0.06);
  const handR = part(handGeo.clone(), toon(BODY_LIGHT), 0.06);
  handL.position.set(-0.98, -0.32, 0.15);
  handR.position.set(0.98, -0.32, 0.15);
  root.add(handL, handR);

  // soft contact shadow
  const shadowTex = (() => {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d")!;
    const grd = g.createRadialGradient(64, 64, 4, 64, 64, 62);
    grd.addColorStop(0, "rgba(0,0,0,0.55)");
    grd.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 128);
    return keep(new THREE.CanvasTexture(c));
  })();
  const shadow = new THREE.Mesh(keep(new THREE.PlaneGeometry(1.8, 0.6)), keep(new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = -1.35;

  const scene = new THREE.Group();
  scene.add(root, shadow);

  // ---------------------------------------------------------------- animation state
  let state: PipState = "idle";
  const look = new THREE.Vector2(0, 0);   // target -1..1
  const cur = new THREE.Vector2(0, 0);
  let nextBlink = 1.5;
  let blinkT = -1;

  function setState(s: PipState) {
    state = s;
    happy.visible = s === "happy" || s === "wave";
    eyeL.visible = eyeR.visible = !happy.visible;
    mouth.visible = s === "talk" || s === "happy";
  }

  function lookAt(x: number, y: number) {
    look.set(Math.max(-1, Math.min(1, x)), Math.max(-1, Math.min(1, y)));
  }

  /** t = seconds since start; still = true renders a clean pose (for snapshots) */
  function update(t: number, dt: number, still = false) {
    const thinking = state === "thinking";
    const target = thinking ? new THREE.Vector2(0.55, 0.6) : look;
    const k = still ? 1 : 1 - Math.pow(0.001, dt);
    cur.lerp(target, k);
    body.rotation.y = cur.x * 0.55;
    body.rotation.x = -cur.y * 0.22;
    head.rotation.z = thinking ? 0.12 : -cur.x * 0.06;
    eyes.position.x = cur.x * 0.05;
    eyes.position.y = 0.02 + cur.y * 0.04;

    const bounce = state === "happy" ? Math.abs(Math.sin(t * 6)) * 0.12 : 0;
    root.position.y = (still ? 0 : Math.sin(t * 1.6) * 0.06) + bounce;
    shadow.scale.setScalar(1 - (root.position.y + 0.06) * 0.6);

    // hands drift; right hand waves
    handL.position.y = -0.32 + (still ? 0 : Math.sin(t * 1.6 + 0.8) * 0.05);
    if (state === "wave") {
      handR.position.set(1.0, 0.45 + Math.sin(t * 2) * 0.03, 0.2);
      handR.position.x = 1.0 + (still ? 0.06 : Math.sin(t * 10) * 0.08);
    } else if (thinking) {
      handR.position.set(0.42, -0.08, 0.72); // hand to "chin"
    } else {
      handR.position.set(0.98, -0.32 + (still ? 0 : Math.sin(t * 1.6 + 2) * 0.05), 0.15);
    }

    // antenna bulb pulses while thinking
    const pulse = thinking ? 1 + Math.sin(t * 8) * 0.25 : 1;
    bulb.scale.setScalar(pulse);

    // talking mouth
    if (mouth.visible) mouth.scale.set(1, state === "talk" && !still ? 1 + Math.abs(Math.sin(t * 14)) * 2.2 : 1, 1);

    // blink
    if (!still && eyeL.visible) {
      if (blinkT < 0 && t > nextBlink) blinkT = 0;
      if (blinkT >= 0) {
        blinkT += dt;
        const s = blinkT < 0.07 ? 1 - blinkT / 0.07 : Math.min(1, (blinkT - 0.07) / 0.08);
        eyeL.scale.y = eyeR.scale.y = Math.max(0.08, s);
        if (blinkT > 0.15) { blinkT = -1; nextBlink = t + 2.5 + Math.random() * 3; eyeL.scale.y = eyeR.scale.y = 1; }
      }
    } else {
      eyeL.scale.y = eyeR.scale.y = 1;
    }
  }

  function dispose() {
    for (const d of disposables) d.dispose();
  }

  setState("idle");
  return { scene, setState, lookAt, update, dispose };
}

export function addLights(scene: THREE.Scene) {
  scene.add(new THREE.HemisphereLight(0xffffff, 0x222228, 1.1));
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(2.5, 3, 4);
  scene.add(key);
  const rim = new THREE.DirectionalLight(ACCENT, 1.4);
  rim.position.set(-3, 2, -3);
  scene.add(rim);
}
