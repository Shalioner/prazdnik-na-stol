const byId = <T extends HTMLElement = any>(id: string): T => document.getElementById(id) as T;
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { CHARITY_EVENTS } from "../core/catalogs";
import { sanitizeReturnTo } from "../core/safeReturn";
import { attachSlidingPill, initX5Shell } from "../game/shell";
import { createSafeWebGLRenderer, mountWebGLFallback } from "../game/webglFallback";
import {
  applyCarryArmPose,
  applyWardrobeToRig,
  prepareMascotRig,
  updateHeldPropTransform,
} from "../game/wardrobe";

const wrap = byId("scene-wrap");
const statusEl = byId("status-banner");
const eventsDrawer = byId("events-drawer");
const eventsRow = byId("events-row");
const evDonationsVal = byId("ev-donations-val");
const evCountVal = byId("ev-count-val");

let selectedChain = "5ka";
const urlParams = new URLSearchParams(window.location.search);
const autoEventParam = urlParams.get("autoEvent") || urlParams.get("event") || "";
const rawReturnTo = urlParams.get("returnTo") || "";
const sanitizedReturnTo = rawReturnTo.trim() ? sanitizeReturnTo(rawReturnTo) : "";
let autoPlayedInitial = false;
let appState: any = { gender: "male", x5: { donationsRub: 450, events: { unlockedIds: [] as string[], completedIds: [] as string[], playedAutoEventIds: [] as string[], pendingAutoEventId: null } } };
let shell: any = null;

// --- 3D Scene ---
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xc5e1fa);
scene.fog = new THREE.Fog(0xc5e1fa, 34, 85);

const camera = new THREE.PerspectiveCamera(35, window.innerWidth / window.innerHeight, 0.1, 200);
camera.position.set(7.2, 6.2, 21.0);

const isMobileGpu = window.innerWidth < 768 || (navigator.maxTouchPoints || 0) > 0;
const renderer = createSafeWebGLRenderer({ antialias: !isMobileGpu, powerPreference: "high-performance" });
const CAM_TARGET_Y_CLOSED = 0.85;
const CAM_TARGET_Y_OPEN = -0.75;
let controls: OrbitControls | null = null;
if (renderer) {
  const isSoftwareGpu = (() => {
    try {
      const gl = renderer.getContext();
      const dbg = gl.getExtension("WEBGL_debug_renderer_info");
      const glRenderer = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || "") : "";
      return /swiftshader|llvmpipe|software/i.test(glRenderer);
    } catch {
      return false;
    }
  })();
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, (isMobileGpu || isSoftwareGpu) ? 1.0 : 1.25));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;
  renderer.shadowMap.enabled = !isSoftwareGpu;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  wrap.appendChild(renderer.domElement);

  const schedulePmrem = () => {
    if (isSoftwareGpu) return;
    void import("three/examples/jsm/environments/RoomEnvironment.js")
      .then(({ RoomEnvironment }) => {
        const pmrem = new THREE.PMREMGenerator(renderer);
        scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
        pmrem.dispose();
      })
      .catch(() => {});
  };
  const ric = (window as any).requestIdleCallback as ((cb: () => void, opts?: { timeout: number }) => void) | undefined;
  window.setTimeout(() => {
    if (ric) ric(schedulePmrem, { timeout: 1200 });
    else schedulePmrem();
  }, 800);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.target.set(0.15, CAM_TARGET_Y_CLOSED, 4.35);
  controls.maxPolarAngle = Math.PI / 2 - 0.03;
  controls.minDistance = 7;
  controls.maxDistance = 42;
  controls.update();
} else {
  mountWebGLFallback(wrap, "События и добрые дела");
}

const hemi = new THREE.HemisphereLight(0xeef6ff, 0x7da362, 0.78);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff5e4, 2.35);
sun.position.set(14, 22, 16);
(sun as any).castShadow = true;
const gdShadow = isMobileGpu ? 512 : 1024;
sun.shadow.mapSize.set(gdShadow, gdShadow);
sun.shadow.camera.near = 2; sun.shadow.camera.far = 65;
sun.shadow.camera.left = -18; sun.shadow.camera.right = 18;
sun.shadow.camera.top = 18; sun.shadow.camera.bottom = -14;
sun.shadow.bias = -0.0005;
scene.add(sun);

function makeAsphaltTex() {
  const c = document.createElement("canvas"); c.width = 256; c.height = 128;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#363940"; ctx.fillRect(0, 0, 256, 128);
  for (let i = 0; i < 2400; i++) {
    const v = 42 + Math.floor(Math.random() * 28);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    ctx.fillRect(Math.random() * 256, Math.random() * 128, 2, 2);
  }
  ctx.fillStyle = "rgba(245,245,245,0.85)";
  for (let x = 10; x < 256; x += 48) ctx.fillRect(x, 61, 26, 5);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(5, 1); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
function makePavingTex() {
  const c = document.createElement("canvas"); c.width = 256; c.height = 256;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#c8c5be"; ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = "#a7a39b"; ctx.lineWidth = 3;
  for (let y = 0; y < 256; y += 32) {
    const shift = (y / 32) % 2 === 0 ? 0 : 32;
    for (let x = -32; x < 288; x += 64) {
      const shade = 192 + Math.floor(Math.random() * 18);
      ctx.fillStyle = `rgb(${shade},${shade - 2},${shade - 6})`;
      ctx.fillRect(x + shift + 2, y + 2, 60, 28); ctx.strokeRect(x + shift, y, 64, 32);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(14, 3); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
function makeGrassTex() {
  const c = document.createElement("canvas"); c.width = 256; c.height = 256;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#5f9442"; ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 8000; i++) {
    const g = 125 + Math.floor(Math.random() * 45);
    ctx.fillStyle = `rgb(${Math.floor(g * 0.62)},${g},${Math.floor(g * 0.42)})`;
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 3);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(16, 16); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const lawn = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), new THREE.MeshStandardMaterial({ map: makeGrassTex(), roughness: 0.92 }));
lawn.rotation.x = -Math.PI / 2; (lawn as any).receiveShadow = true; scene.add(lawn);
const sidewalk = new THREE.Mesh(new THREE.BoxGeometry(36, 0.16, 5.2), new THREE.MeshStandardMaterial({ map: makePavingTex(), roughness: 0.85 }));
sidewalk.position.set(0, 0.08, 3.0); (sidewalk as any).receiveShadow = true; scene.add(sidewalk);
const curb = new THREE.Mesh(new THREE.BoxGeometry(36, 0.22, 0.24), new THREE.MeshStandardMaterial({ color: 0xb5b2aa, roughness: 0.88 }));
curb.position.set(0, 0.11, 5.65); (curb as any).receiveShadow = true; (curb as any).castShadow = true; scene.add(curb);
const road = new THREE.Mesh(new THREE.BoxGeometry(44, 0.08, 5.6), new THREE.MeshStandardMaterial({ map: makeAsphaltTex(), roughness: 0.88 }));
road.position.set(0, 0.04, 8.5); (road as any).receiveShadow = true; scene.add(road);

function addStylizedTree(x: any, z: any, scale = 1.0) {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16 * scale, 0.24 * scale, 1.5 * scale, 10), new THREE.MeshStandardMaterial({ color: 0x7b5438, roughness: 0.9 }));
  trunk.position.y = 0.75 * scale; (trunk as any).castShadow = true;
  const c1 = new THREE.Mesh(new THREE.SphereGeometry(1.05 * scale, 14, 12), new THREE.MeshStandardMaterial({ color: 0x6ba83e, roughness: 0.78 }));
  c1.scale.set(1.0, 1.25, 1.0); c1.position.set(0, 2.35 * scale, 0); (c1 as any).castShadow = true;
  const c2 = new THREE.Mesh(new THREE.SphereGeometry(0.75 * scale, 12, 10), new THREE.MeshStandardMaterial({ color: 0x86c44e, roughness: 0.75 }));
  c2.position.set(0.45 * scale, 2.75 * scale, 0.35 * scale); (c2 as any).castShadow = true;
  g.add(trunk, c1, c2); g.position.set(x, 0, z); scene.add(g);
}
function addStreetLamp(x: any, z: any) {
  const g = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0x2f353d, metalness: 0.65, roughness: 0.35 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 3.6, 10), metal); pole.position.y = 1.8; (pole as any).castShadow = true;
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.08, 0.08), metal); arm.position.set(0.22, 3.55, 0);
  const globe = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), new THREE.MeshStandardMaterial({ color: 0xfff6dc, emissive: 0xffd78a, emissiveIntensity: 0.65 }));
  globe.position.set(0.46, 3.45, 0);
  g.add(pole, arm, globe); g.position.set(x, 0.16, z); scene.add(g);
}
function addBench(x: any, z: any) {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0xa66f42, roughness: 0.78 });
  const iron = new THREE.MeshStandardMaterial({ color: 0x2e3238, metalness: 0.6, roughness: 0.4 });
  const seat = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.08, 0.48), wood); seat.position.y = 0.45; (seat as any).castShadow = true;
  const back = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.34, 0.07), wood); back.position.set(0, 0.76, -0.22); back.rotation.x = -0.18; (back as any).castShadow = true;
  g.add(seat, back);
  for (const lx of [-0.68, 0.68]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.45, 0.44), iron); leg.position.set(lx, 0.225, 0); (leg as any).castShadow = true; g.add(leg); }
  g.position.set(x, 0.16, z); scene.add(g);
}
addStylizedTree(-7.6, -2.2, 1.15); addStylizedTree(-10.4, 0.4, 0.92);
addStylizedTree(7.4, -2.0, 1.1); addStylizedTree(10.2, 0.6, 0.88);
addStylizedTree(-5.2, -9.2, 1.35); addStylizedTree(5.6, -8.8, 1.25);
addStreetLamp(-6.8, 5.1); addStreetLamp(6.4, 5.1); addBench(5.4, 2.0);

// --- Load Building, Fixed Sedan, Event Props GLB & Active Mascot ---
const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);

let sedanRoot: any = null, trunkPivot: any = null, trunkCargoAnchor: any = null, wheels: any = [];
let eventPropsGltf: any = null;
let locationsLoaded = false;
let resBuilding: any = null;
const locGroups = {
  residential: new THREE.Group(),
  orphanage: new THREE.Group(),
  chef: new THREE.Group(),
  elderly: new THREE.Group(),
};
Object.values(locGroups).forEach((g) => scene.add(g));
locGroups.orphanage.visible = false;
locGroups.chef.visible = false;
locGroups.elderly.visible = false;

let activeNpcGroup: any = null;
let activeNpcArms: any[] = [];
let mascotPivot = new THREE.Group();
scene.add(mascotPivot);
let activeRig: any = null, mascotMixer: any = null, mascotActions = new Map(), activeClip: any = null;
let mascotChefHat: any = null;
const mascotCache = new Map();
let mascotLoadToken = 0;
const propsGroup = new THREE.Group();
scene.add(propsGroup);

// Steam particles over cooking station pot
const steamGroup = new THREE.Group();
steamGroup.visible = false;
const steamPuffs: any[] = [];
for (let i = 0; i < 8; i++) {
  const s = new THREE.Mesh(
    new THREE.SphereGeometry(0.11, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45, depthWrite: false })
  );
  s.userData.phase = i / 8;
  s.userData.ox = i % 2 === 0 ? 0 : 1.35;
  steamGroup.add(s); steamPuffs.push(s);
}
scene.add(steamGroup);

if (renderer) {
  loader.load("./assets/x5/X5_Residential.glb", (gltf) => {
    resBuilding = gltf.scene;
    resBuilding.position.set(0, 0, -2.6);
    resBuilding.traverse((o: any) => { if ((o as any).isMesh) { (o as any).castShadow = true; (o as any).receiveShadow = true; } });
    locGroups.residential.add(resBuilding);
  });

  loader.load("./assets/x5/X5_Sedan.glb", (gltf) => {
    sedanRoot = gltf.scene;
    sedanRoot.position.set(0.6, 0.08, 7.6);
    sedanRoot.rotation.y = Math.PI; // rear trunk (+X) opens cleanly toward camera
    sedanRoot.traverse((o: any) => {
      if ((o as any).isMesh) {
        (o as any).castShadow = true;
        (o as any).receiveShadow = true;
        if ((o as any).material?.name === "X5_TintedGlass") {
          (o as any).material = (o as any).material.clone();
          (o as any).material.transparent = true;
          (o as any).material.opacity = 0.34;
          (o as any).material.depthWrite = false;
          (o as any).material.roughness = 0.12;
          (o as any).material.needsUpdate = true;
        }
      }
    });
    scene.add(sedanRoot);
    trunkPivot = sedanRoot.getObjectByName("TrunkPivot");
    trunkCargoAnchor = sedanRoot.getObjectByName("TrunkCargoAnchor");
    wheels = ["Wheel_FL", "Wheel_FR", "Wheel_RL", "Wheel_RR"].map((n) => sedanRoot.getObjectByName(n)).filter(Boolean);
  });

  loader.load("./assets/x5/X5_Event_Props.glb", (gltf) => {
    eventPropsGltf = gltf;
  });

  loader.load("./assets/x5/X5_Event_Locations.glb", (gltf) => {
    const root = gltf.scene;
    root.traverse((o: any) => { if ((o as any).isMesh) { (o as any).castShadow = true; (o as any).receiveShadow = true; } });

    const orph = root.getObjectByName("Loc_Orphanage");
    const kids = root.getObjectByName("NPC_Kids_Group");
    if (orph) { orph.position.set(0, 0, -2.6); locGroups.orphanage.add(orph); }
    if (kids) { kids.position.set(-1.15, 0.16, 1.80); kids.name = "NPC_Kids_Group"; locGroups.orphanage.add(kids); }

    const kit = root.getObjectByName("Loc_CharityKitchen");
    const chefs = root.getObjectByName("NPC_Chefs_Group");
    if (kit) { kit.position.set(-0.95, 0.12, 0.25); locGroups.chef.add(kit); }
    if (chefs) { chefs.position.set(-0.95, 0.16, 1.70); chefs.name = "NPC_Chefs_Group"; locGroups.chef.add(chefs); }

    const eld = root.getObjectByName("Loc_ElderlyProps");
    const elders = root.getObjectByName("NPC_Elderly_Group");
    if (eld) { eld.position.set(3.8, 0.16, 1.35); locGroups.elderly.add(eld); }
    if (elders) { elders.position.set(-1.10, 0.16, 2.05); elders.name = "NPC_Elderly_Group"; locGroups.elderly.add(elders); }

    locationsLoaded = true;
    if (!missionState) switchEventLocation("family");
  });
}

function switchEventLocation(evId: any) {
  const isOrph = evId === "orphanage";
  const isChef = evId === "chef";
  locGroups.residential.visible = !isOrph && !isChef;
  locGroups.orphanage.visible = isOrph;
  locGroups.chef.visible = isChef;
  locGroups.elderly.visible = !isOrph && !isChef;

  const skyHex = isOrph ? 0xcbe8ff : (isChef ? 0xdbe7f4 : 0xc5e1fa);
  (scene.background as THREE.Color)?.setHex(skyHex);
  (scene.fog as THREE.Fog)?.color.setHex(skyHex);

  activeNpcGroup = isOrph
    ? locGroups.orphanage.getObjectByName("NPC_Kids_Group")
    : isChef
      ? locGroups.chef.getObjectByName("NPC_Chefs_Group")
      : locGroups.elderly.getObjectByName("NPC_Elderly_Group");
  activeNpcArms = [];
  if (activeNpcGroup) {
    activeNpcGroup.traverse((o: any) => {
      if (o.name && (o.name.endsWith("_ArmL") || o.name.endsWith("_ArmR"))) {
        activeNpcArms.push(o);
        o.rotation.set(0, 0, 0);
      }
    });
  }
}

function playMascotAnim(name: any, loop = false) {
  const next = mascotActions.get(name) || mascotActions.get("x5-idle-01");
  if (!next) return;
  next.reset();
  next.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
  next.clampWhenFinished = !loop;
  if (activeClip && activeClip !== next) activeClip.crossFadeTo(next, 0.25, false);
  next.play();
  activeClip = next;
}

async function loadMascot(gender: any) {
  if (!renderer) return;
  const token = ++mascotLoadToken;
  const g = gender === "female" ? "female" : "male";
  let entry = mascotCache.get(g);
  if (!entry) {
    const gltf = await loader.loadAsync(g === "female" ? "./assets/x5/X5_Female.glb" : "./assets/x5/X5_Male.glb");
    const rig = prepareMascotRig(gltf.scene, g, loader);
    const mixer = new THREE.AnimationMixer(rig.root);
    const actions = new Map();
    for (const clip of gltf.animations) actions.set(clip.name, mixer.clipAction(clip));
    entry = { rig, mixer, actions };
    mascotCache.set(g, entry);
  }
  if (token !== mascotLoadToken) return;

  // Apply human skin + wardrobe BEFORE attaching wrapper so mascot never flashes green/unstyled
  await applyWardrobeToRig(entry.rig, appState.x5?.wardrobe?.equipped);
  if (token !== mascotLoadToken) return;

  while (mascotPivot.children.length) mascotPivot.remove(mascotPivot.children[0]);
  activeClip = null;
  activeRig = entry.rig;
  mascotMixer = entry.mixer;
  mascotActions.clear();
  for (const [k, v] of entry.actions) { v.stop(); mascotActions.set(k, v); }

  mascotPivot.add(activeRig.wrapper);
  mascotPivot.scale.setScalar(1.45);
  mascotPivot.position.set(2.9, 0.16, 4.9);
  mascotPivot.rotation.y = -0.35;

  // Attach calibrated chef hat for chef mission
  if (mascotChefHat?.parent) mascotChefHat.parent.remove(mascotChefHat);
  if (eventPropsGltf && activeRig.headMount) {
    const hatSrc = eventPropsGltf.scene.getObjectByName("Prop_ChefHat");
    if (hatSrc) {
      mascotChefHat = hatSrc.clone(true);
      mascotChefHat.position.set(0, 0.14, 0);
      mascotChefHat.scale.setScalar(1.35);
      mascotChefHat.visible = missionState?.type === "chef";
      activeRig.headMount.add(mascotChefHat);
    }
  }

  playMascotAnim("x5-idle-01", true);
}

function cloneEventProp(nodeName: any, scale = 1.0) {
  if (!eventPropsGltf) {
    const fallback = new THREE.Mesh(
      new THREE.BoxGeometry(0.45, 0.36, 0.45),
      new THREE.MeshStandardMaterial({ color: 0x5faf2d, roughness: 0.4 })
    );
    fallback.geometry.translate(0, 0.18, 0);
    return fallback;
  }
  const src = eventPropsGltf.scene.getObjectByName(nodeName);
  if (!src) return new THREE.Group();
  const clone = src.clone(true);
  clone.position.set(0, 0, 0);
  clone.scale.setScalar(scale);
  clone.traverse((o: any) => { if ((o as any).isMesh) { (o as any).castShadow = true; (o as any).receiveShadow = true; } });
  return clone;
}

// --- 6-Phase Grounded Choreography (Exit SIDE DOOR -> Open Trunk -> Non-Overlapping Celebration!) ---
let missionState: any = null;
let carryWeight = 0;

const DOOR_CABIN_POS = new THREE.Vector3(0.42, 0.56, 7.62);
const DOOR_SIDE_STEP = new THREE.Vector3(0.42, 0.20, 6.32);
const SIDEWALK_CORNER = new THREE.Vector3(0.42, 0.16, 5.76);
const SIDEWALK_REAR = new THREE.Vector3(2.85, 0.16, 5.95);
const TRUNK_PICKUP_POS = new THREE.Vector3(3.32, 0.16, 7.42);
const ORPH_DROP_STOP = new THREE.Vector3(1.85, 0.16, 2.35);
const ELDERLY_DROP_STOP = new THREE.Vector3(1.55, 0.16, 2.45);
const CHEF_WALK_POS = new THREE.Vector3(1.75, 0.16, 2.25);

function getTrunkWorldPos(out = new THREE.Vector3()) {
  if (trunkCargoAnchor) {
    sedanRoot.updateMatrixWorld(true);
    trunkCargoAnchor.getWorldPosition(out);
    return out;
  }
  return out.set((sedanRoot?.position.x ?? 0.6) + 1.69, 0.64, 7.6);
}

function setBanner(text: any) {
  statusEl.textContent = "";
  statusEl.appendChild(document.createTextNode(String(text)));
  if (sanitizedReturnTo) {
    statusEl.appendChild(document.createTextNode(" "));
    const link = document.createElement("a");
    link.id = "btn-deeds-back";
    link.className = "btn-secondary";
    link.setAttribute("href", sanitizedReturnTo);
    link.style.display = "inline-flex";
    link.style.marginLeft = "8px";
    link.style.padding = "3px 10px";
    link.style.fontSize = "11.5px";
    link.style.textDecoration = "none";
    link.textContent = "← Вернуться";
    statusEl.appendChild(link);
  }
}

function startEventAnimation(evId: any) {
  const ev = CHARITY_EVENTS.find((e) => e.id === evId) || CHARITY_EVENTS[0];
  if (!renderer) {
    eventsDrawer.classList.remove("open");
    const togBtn = byId("btn-toggle-ev-drawer");
    if (togBtn) togBtn.textContent = "События и пополнение";
    missionState = { type: ev.id, ev, t: 0, rewarded: true };
    setBanner(`✅ «${ev.title}» выполнено! +${ev.rewardPoints} ★ и +${ev.rewardRating} очков городу!`);
    renderEventsUI();
    void shell?.postAction?.("/x5/event-complete", { eventId: ev.id }).then(() => {
      appState = shell.getState();
      renderEventsUI();
    });
    return;
  }
  switchEventLocation(ev.id);
  while (propsGroup.children.length) propsGroup.remove(propsGroup.children[0]);
  steamGroup.visible = ev.id === "chef";
  if (ev.id === "chef") steamGroup.position.set(-1.8, 1.74, 1.07);
  carryWeight = 0;

  // Auto-collapse drawer during animation so courtyard, sedan trunk, and mascot are 100% unobstructed
  eventsDrawer.classList.remove("open");
  const togBtn = byId("btn-toggle-ev-drawer");
  if (togBtn) togBtn.textContent = "Развернуть ивенты";

  if (!mascotChefHat && eventPropsGltf && activeRig?.headMount) {
    const hatSrc = eventPropsGltf.scene.getObjectByName("Prop_ChefHat");
    if (hatSrc) {
      mascotChefHat = hatSrc.clone(true);
      mascotChefHat.position.set(0, 0.14, 0);
      mascotChefHat.scale.setScalar(1.35);
      activeRig.headMount.add(mascotChefHat);
    }
  }
  if (mascotChefHat) mascotChefHat.visible = ev.id === "chef";

  const cargo = cloneEventProp(ev.propNode, 1.24);
  propsGroup.add(cargo);

  const startLabels: Record<string, string> = {
    family: "Едем во двор к пожилым соседям с «Корзиной доброты»",
    chef: "Везём свежие продукты в социальную кухню",
    orphanage: "Едем с подарками в детский дом «Солнышко»",
    festive: "Праздник на стол · 5 000 ₽ — доставка во двор",
  };
  setBanner(startLabels[ev.id] || ev.title);
  if (eventsDrawer.classList.contains("open")) {
    eventsDrawer.classList.remove("open");
    const toggleBtn = document.getElementById("btn-toggle-ev-drawer");
    if (toggleBtn) toggleBtn.textContent = "События и пополнение";
  }

  if (sedanRoot) sedanRoot.position.set(13.5, 0.08, 7.6);
  if (trunkPivot) trunkPivot.rotation.z = 0;
  mascotPivot.scale.setScalar(0.54);
  mascotPivot.position.set(13.5 - 0.12, 0.56, 7.62);
  mascotPivot.rotation.y = -Math.PI / 2;
  playMascotAnim("x5-idle-01", true);

  const targetStop = ev.id === "chef" ? CHEF_WALK_POS : (ev.id === "orphanage" ? ORPH_DROP_STOP : ELDERLY_DROP_STOP);
  const dropTarget = ev.id === "chef"
    ? new THREE.Vector3(0.45, 1.24, 1.30) // serving counter right between kitchen chefs & mascot
    : ev.id === "orphanage"
      ? new THREE.Vector3(0.55, 0.16, 2.05) // between waiting kids & mascot
      : new THREE.Vector3(0.32, 0.16, 2.25); // between elderly couple & mascot

  missionState = {
    type: ev.id,
    ev,
    t: 0,
    prevCarX: 13.5,
    cargo,
    pickupWorld: new THREE.Vector3(),
    targetStop,
    dropTarget,
    nextCelebrateAnimAt: 7.5,
    rewarded: false,
  };
  renderEventsUI();
}

// Expose helper for debugging/QA
window.__x5DebugEvent = startEventAnimation;
window.__x5DebugTime = () => missionState?.t ?? -1;

// --- UI Rendering & Receipt Rounding ---
function renderEventsUI() {
  const x5 = appState.x5 || {};
  const donRub = x5.donationsRub || 0;
  const unlocked = new Set(x5.events?.unlockedIds || []);
  const completed = new Set(x5.events?.completedIds || []);

  evDonationsVal.textContent = `${donRub.toLocaleString("ru-RU")} ₽`;
  evCountVal.textContent = `${completed.size}/${CHARITY_EVENTS.length}`;

  eventsRow.innerHTML = CHARITY_EVENTS.map((ev) => {
    const isUnlocked = donRub >= ev.thresholdRub || unlocked.has(ev.id);
    const isActive = missionState?.type === ev.id;
    const isDone = completed.has(ev.id);
    const pct = Math.min(100, Math.round((donRub / ev.thresholdRub) * 100));
    const leftRub = Math.max(0, ev.thresholdRub - donRub);
    return `
      <div class="event-card ${isActive ? "active" : ""} ${isUnlocked ? "" : "locked"}" data-event-id="${ev.id}">
        <div class="event-badge">${isDone ? "✓ Состоялся · " : ""}${ev.badge}</div>
        <div class="event-title">${ev.title}</div>
        <div class="event-sub">${isDone ? `Готово (+${ev.rewardPoints} ★)` : isUnlocked ? "Автозапуск на следующем пороге" : `Осталось ${leftRub} ₽`}</div>
        <div class="pool-bar" style="height:5px;"><div class="pool-bar-fill" style="width:${pct}%"></div></div>
      </div>
    `;
  }).join("");
}

const deedsSessionNonce = Math.random().toString(36).slice(2, 8);
let deedsOpSeq = 0;
let roundBusy = false;
const roundOpIds = new Map<string, string>();
function resetRoundOpIds() {
  roundOpIds.clear();
}
function getRoundOpId(key: string) {
  let id = roundOpIds.get(key);
  if (!id) {
    id = `deeds_round_${deedsSessionNonce}_${++deedsOpSeq}_${Date.now()}`;
    roundOpIds.set(key, id);
  }
  return id;
}

const chainPill = attachSlidingPill(byId("chain-switch"), "[data-chain]", "active");
document.querySelectorAll<HTMLElement>("#chain-switch [data-chain]").forEach((btn) => {
  btn.onclick = () => {
    selectedChain = btn.dataset.chain || "5ka";
    document.querySelectorAll<HTMLElement>("#chain-switch [data-chain]").forEach((b) => b.classList.toggle("active", b === btn));
    resetRoundOpIds();
    chainPill.update(true);
  };
});

const roundBtns = Array.from(document.querySelectorAll<HTMLButtonElement>("[data-round]"));
roundBtns.forEach((btn) => {
  btn.onclick = async () => {
    if (roundBusy) return;
    roundBusy = true;
    roundBtns.forEach((b) => { b.disabled = true; });
    try {
      const amt = Number(btn.dataset.round || 500);
      const opKey = `${selectedChain}:${amt}`;
      const operationId = getRoundOpId(opKey);
      const res = await shell.postAction("/x5/event-donate", { amountRub: amt, chain: selectedChain, operationId });
      if (!res?.success) {
        setBanner(res?.error || "Не удалось учесть пополнение — попробуйте ещё раз.");
        return;
      }
      roundOpIds.delete(opKey);
      const creditedRub =
        typeof res?.data?.amountRub === "number" && Number.isFinite(res.data.amountRub)
          ? res.data.amountRub
          : amt;
      const autoEv = res?.data?.autoTriggerEvent || res?.data?.newlyUnlockedEvents?.slice(-1)?.[0];
      if (autoEv?.id) {
        startEventAnimation(autoEv.id);
      } else {
        setBanner(`Пополнение +${creditedRub} ₽ учтено! Новая анимация запустится автоматически на следующем пороге.`);
      }
    } finally {
      roundBusy = false;
      roundBtns.forEach((b) => { b.disabled = false; });
    }
  };
});

byId("btn-toggle-ev-drawer").onclick = (e: any) => {
  const open = eventsDrawer.classList.toggle("open");
  if (open) resetRoundOpIds();
  (e.target as any).textContent = open ? "Свернуть" : "События и пополнение";
};

// --- Start Animation Loop Immediately ---
const clock = new THREE.Clock();
const tmpV = new THREE.Vector3();

function animate() {
  requestAnimationFrame(animate);
  if (document.hidden || document.querySelector(".modal-backdrop.open")) { clock.getDelta(); return; }
  const dt = Math.min(clock.getDelta(), 0.11);
  const elapsed = clock.elapsedTime;
  if (mascotMixer) mascotMixer.update(dt);

  if (steamGroup.visible) {
    for (const st of steamPuffs) {
      const p = (elapsed * 0.45 + st.userData.phase) % 1.0;
      st.position.set(st.userData.ox + Math.sin(elapsed * 2 + p * 5) * 0.08, p * 0.85, Math.cos(elapsed * 1.8 + p * 4) * 0.06);
      st.scale.setScalar(0.6 + p * 1.1);
      (st as any).material.opacity = Math.sin(p * Math.PI) * 0.42;
    }
  }

  // Gentle waving & cheering animation on active location NPCs!
  if (activeNpcArms.length) {
    const tNow = missionState?.t ?? 0;
    const isCheer = tNow > 6.2 || (tNow > 1.6 && tNow < 3.5);
    const amp = isCheer ? 0.42 : 0.14;
    const baseRaise = isCheer ? 1.85 : 0.45;
    activeNpcArms.forEach((arm, idx) => {
      const sign = arm.name.endsWith("_ArmL") ? -1 : 1;
      arm.rotation.z = sign * (baseRaise + Math.sin(elapsed * 7.5 + idx * 0.9) * amp);
    });
    if (activeNpcGroup && tNow > 6.4) {
      activeNpcGroup.position.y = 0.16 + Math.abs(Math.sin(elapsed * 6.5)) * 0.08;
    } else if (activeNpcGroup) {
      activeNpcGroup.position.y = 0.16;
    }
  }

  if (missionState && sedanRoot) {
    missionState.t += dt;
    const t = missionState.t;
    const { cargo, targetStop, dropTarget } = missionState;

    // Phase 1: 0 -> 2.0s: Mascot drives INSIDE sedan cabin from right (+13.5 -> +0.6)
    if (t < 2.0) {
      const k = 1 - Math.pow(1 - t / 2.0, 3);
      const curX = 13.5 - k * 12.9; // ends at +0.6
      const dx = curX - missionState.prevCarX;
      missionState.prevCarX = curX;
      sedanRoot.position.x = curX;
      for (const w of wheels) w.rotation.z += dx / 0.36;
      mascotPivot.scale.setScalar(0.54);
      mascotPivot.position.set(curX - 0.12, 0.56, 7.62);
      mascotPivot.rotation.y = -Math.PI / 2;
      getTrunkWorldPos(tmpV);
      cargo.position.copy(tmpV);
      cargo.visible = false;
      carryWeight = 0;
    }
    // Phase 2a: 2.0 -> 2.70s: Mascot steps out SIDE CABIN DOOR onto sidewalk (compact until outside car width!)
    else if (t < 2.70) {
      sedanRoot.position.x = 0.6;
      if (trunkPivot) trunkPivot.rotation.z = 0;
      const k = Math.min(1, (t - 2.0) / 0.70);
      if (k < 0.45) {
        const outK = k / 0.45;
        mascotPivot.scale.setScalar(0.54 + (0.72 - 0.54) * outK);
        mascotPivot.position.lerpVectors(DOOR_CABIN_POS, DOOR_SIDE_STEP, outK);
      } else {
        const walkK = (k - 0.45) / 0.55;
        mascotPivot.scale.setScalar(0.72 + (1.42 - 0.72) * walkK);
        mascotPivot.position.lerpVectors(DOOR_SIDE_STEP, SIDEWALK_CORNER, walkK);
      }
      mascotPivot.position.y = Math.max(0.16, mascotPivot.position.y) + Math.abs(Math.sin(t * 9.0)) * 0.05;
      mascotPivot.rotation.y = Math.PI; // facing sidewalk while stepping out
      carryWeight = 0;
    }
    // Phase 2b: 2.70 -> 3.65s: Walks along sidewalk around rear bumper to open trunk
    else if (t < 3.65) {
      sedanRoot.position.x = 0.6;
      const wk = Math.min(1, (t - 2.70) / 0.95);
      const easeTrunk = Math.max(0, Math.min(1, (wk - 0.20) / 0.75));
      if (trunkPivot) trunkPivot.rotation.z = -(1 - Math.pow(1 - easeTrunk, 2)) * 1.15;
      cargo.visible = easeTrunk > 0.15;
      getTrunkWorldPos(missionState.pickupWorld);
      cargo.position.copy(missionState.pickupWorld);
      cargo.rotation.set(0, 0, 0);

      if (wk < 0.62) {
        mascotPivot.position.lerpVectors(SIDEWALK_CORNER, SIDEWALK_REAR, wk / 0.62);
        mascotPivot.rotation.y = Math.PI * 0.5;
      } else {
        mascotPivot.position.lerpVectors(SIDEWALK_REAR, TRUNK_PICKUP_POS, (wk - 0.62) / 0.38);
        mascotPivot.rotation.y = 0.32;
      }
      mascotPivot.scale.setScalar(1.42);
      mascotPivot.position.y = 0.16 + Math.abs(Math.sin(t * 9.5)) * 0.09;
      carryWeight = Math.max(0, (wk - 0.70) / 0.30) * 0.45;
    }
    // Phase 3: 3.65 -> 4.30s: Lifts cargo cleanly out of trunk into front of hands
    else if (t < 4.30) {
      mascotPivot.scale.setScalar(1.42);
      const k = Math.min(1, (t - 3.65) / 0.65);
      mascotPivot.position.copy(TRUNK_PICKUP_POS);
      mascotPivot.rotation.y = -Math.PI * 0.62;
      carryWeight = 0.45 + 0.55 * k;
      applyCarryArmPose(activeRig, carryWeight);
      updateHeldPropTransform(activeRig, mascotPivot, cargo, 0.22, -0.10);
      const handTarget = cargo.position.clone();
      cargo.position.lerpVectors(missionState.pickupWorld, handTarget, k);
      cargo.position.y += Math.sin(k * Math.PI) * 0.18;
    }
    // Phase 4: 4.30 -> 6.30s: Trunk closes, walks cargo cleanly across courtyard to recipient zone
    else if (t < 6.30) {
      const u = Math.min(1, (t - 4.30) / 2.0);
      const closeK = Math.min(1, (t - 4.30) / 0.65);
      if (trunkPivot) trunkPivot.rotation.z = -1.15 * (1 - closeK);

      const wp1 = new THREE.Vector3(3.15, 0.16, 4.9);
      const wp2 = new THREE.Vector3(targetStop.x, 0.16, 4.4);
      let segStart, segEnd, segK;
      if (u < 0.24) {
        segStart = TRUNK_PICKUP_POS; segEnd = wp1; segK = u / 0.24;
      } else if (u < 0.70) {
        segStart = wp1; segEnd = wp2; segK = (u - 0.24) / 0.46;
      } else {
        segStart = wp2; segEnd = targetStop; segK = (u - 0.70) / 0.30;
      }
      mascotPivot.position.lerpVectors(segStart, segEnd, segK);
      mascotPivot.position.y = 0.16 + Math.abs(Math.sin(t * 9.5)) * 0.10;
      const targetYaw = Math.atan2(segEnd.x - segStart.x, segEnd.z - segStart.z);
      let diffYaw = targetYaw - mascotPivot.rotation.y;
      while (diffYaw > Math.PI) diffYaw -= Math.PI * 2;
      while (diffYaw < -Math.PI) diffYaw += Math.PI * 2;
      mascotPivot.rotation.y += diffYaw * Math.min(1, dt * 10);
      carryWeight = 1.0;
      applyCarryArmPose(activeRig, carryWeight);
      updateHeldPropTransform(activeRig, mascotPivot, cargo, 0.22, -0.10);
    }
    // Phase 5: 6.30 -> 6.95s: Places cargo BETWEEN mascot and waiting recipients
    else if (t < 6.95) {
      if (trunkPivot) trunkPivot.rotation.z = 0;
      const k = Math.min(1, (t - 6.30) / 0.65);
      mascotPivot.position.copy(targetStop);
      const faceYaw = Math.atan2(dropTarget.x - targetStop.x, dropTarget.z - targetStop.z);
      mascotPivot.rotation.y += (faceYaw - mascotPivot.rotation.y) * Math.min(1, dt * 8);
      carryWeight = 1.0 - k;
      applyCarryArmPose(activeRig, carryWeight);
      updateHeldPropTransform(activeRig, mascotPivot, cargo, 0.22, -0.10);
      const heldNow = cargo.position.clone();
      cargo.position.lerpVectors(heldNow, dropTarget, k);
      cargo.rotation.set(0, 0, 0);
    }
    // Phase 6: 6.95s+: Faces recipients alongside gift/crate, lively dance & wave (never stiff/overlapping!)
    else {
      carryWeight = 0;
      const celebrateYaw = -0.82 + Math.sin(elapsed * 2.1) * 0.14;
      mascotPivot.position.set(targetStop.x, 0.16 + Math.abs(Math.sin(elapsed * 5.2)) * 0.055, targetStop.z);
      mascotPivot.rotation.y += (celebrateYaw - mascotPivot.rotation.y) * Math.min(1, dt * 6);
      cargo.position.copy(dropTarget);
      cargo.rotation.set(0, 0, 0);
      if (missionState.type === "chef") steamGroup.visible = true;
      if (!missionState.rewarded) {
        missionState.rewarded = true;
        playMascotAnim("x5-celebrate", false);
        const ev = missionState.ev;
        setBanner(`✅ «${ev.title}» выполнено! +${ev.rewardPoints} ★ и +${ev.rewardRating} очков городу!`);
        shell.postAction("/x5/event-complete", { eventId: ev.id });
      } else if (t >= missionState.nextCelebrateAnimAt) {
        missionState.nextCelebrateAnimAt = t + 3.0;
        const cheerClips = ["x5-react-wave", "x5-greet", "x5-react-jump", "x5-celebrate"];
        playMascotAnim(cheerClips[Math.floor(t) % cheerClips.length], false);
      }
    }
  }

  const desiredTargetY = eventsDrawer.classList.contains("open") ? CAM_TARGET_Y_OPEN : CAM_TARGET_Y_CLOSED;
  if (controls) {
    controls.target.y += (desiredTargetY - controls.target.y) * Math.min(1, dt * 6);
    controls.update();
  }
  renderer?.render(scene, camera);
}
if (renderer) animate();

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer?.setSize(window.innerWidth, window.innerHeight);
});

window.__x5Ready = () => Boolean((!renderer || (sedanRoot && trunkPivot && eventPropsGltf && locationsLoaded && activeRig)) && appState?.x5?.wardrobe);

// --- Init Shell & Non-Blocking Mascot ---
shell = await initX5Shell({
  activePage: "deeds",
  onGenderChange: async (newGender) => {
    appState.gender = newGender;
    await loadMascot(newGender);
  },
  onWardrobeChange: async (w) => {
    if (activeRig) await applyWardrobeToRig(activeRig, w?.equipped);
  },
  onStateSync: async (nextState) => {
    appState = nextState;
    if (activeRig) await applyWardrobeToRig(activeRig, appState.x5?.wardrobe?.equipped);
    renderEventsUI();
  },
});
appState = shell.getState();
if (sanitizedReturnTo) {
  setBanner("Пороги выездов: 500 · 1 000 · 1 500 · 3 000 ₽");
}
renderEventsUI();
if (renderer) loadMascot(appState.gender).catch(console.error);

const pendingId = autoEventParam || appState.x5?.events?.pendingAutoEventId || "";
if (pendingId && !autoPlayedInitial) {
  const waitAutoTimer = window.setInterval(() => {
    if (autoPlayedInitial) {
      window.clearInterval(waitAutoTimer);
      return;
    }
    if (typeof (window as any).__x5Ready === "function" && (window as any).__x5Ready()) {
      autoPlayedInitial = true;
      window.clearInterval(waitAutoTimer);
      startEventAnimation(pendingId);
    }
  }, 120);
}