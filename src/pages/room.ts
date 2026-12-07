const byId = <T extends HTMLElement = any>(id: string): T => document.getElementById(id) as T;
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { createSafeWebGLRenderer, mountWebGLFallback } from "../game/webglFallback";
import { safeStorageGet, safeStorageSet } from "../game/safeStorage";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import {
  CAMPAIGNS,
  DECOR_CATALOG,
  WARDROBE_CATALOG,
  getDecorColorOption,
  getDecorPrice,
  isDecorModelOwned,
  resolveDecorSelection,
} from "../core/catalogs";
import {
  buildClassicSofaThrowAddon,
  buildRoomChandelier,
  buildRoomCoffeeTable,
  buildRoomCurtains,
  buildRoomFloorLamp,
  buildRoomPouf,
  buildRoomRug,
  buildRoomSofa,
  buildWindowSillProps,
  disposeObject3D,
  enrichBookshelfGroup,
  getWarmHaloTex,
  getWarmMirrorTex,
  makeClockFaceTex,
  makeGalleryArtTex,
  makeRoomFloorMaps,
  makeRoomWallMaps,
  makeSunGoboTex,
  makeTvScreenTex,
} from "../game/decor3d";
import { initX5Shell, attachSlidingPill } from "../game/shell";
import { applyWardrobeToRig, applyEatArmPose, applyDisgustPose, resetHeadPose, prepareMascotRig, preloadWardrobeKit, projectWorldPointToScreen } from "../game/wardrobe";
import { apiClient } from "../core/transport";
import { calculateRounding } from "../core/rounding";
import { computeHolidayTableMilestones } from "../core/engine";
import { escapeHtml } from "../core/sanitize";
import { playSfx } from "../core/sound";

const wrap = byId("scene-wrap");
const speechEl = byId("speech-bubble");
const roomDrawer = byId("room-drawer");
const catTabsEl = byId("cat-tabs");
const variantsEl = byId("variants-row");
const colorSwatchesBar = byId("color-swatches-bar");
const wardrobeCharBar = byId("wardrobe-char-bar");
const statCleanVal = byId("stat-clean-val");
const statCleanDot = byId("stat-clean-dot");
const statSatietyVal = byId("stat-satiety-val");
const statSatietyDot = byId("stat-satiety-dot");
const statSatietyFill = byId("stat-satiety-fill");
const statAptName = byId("stat-apt-name");
const edgeFeedTab = byId("btn-feed-tab");
const edgeFeedVal = byId("edge-feed-val");
const edgeFeedFill = byId("edge-feed-fill");
const cookSatietyBadge = byId("cook-satiety-badge");

const cookModal = byId("cook-modal");
const cookClose = byId("cook-close");
const pantryChipsEl = byId("pantry-chips");
const cookBodyEl = byId("cook-body");
const btnScanReceipt = byId("btn-scan-receipt");

const modePill = attachSlidingPill(byId("mode-switch"), ".seg-btn", "active");
const aptPill = attachSlidingPill(byId("apt-switch"), ".seg-btn", "active");
const dwGenderPill = attachSlidingPill(byId("dw-gender-switch"), ".chip-pill", "active");
const catTabsPill = attachSlidingPill(catTabsEl, ".cat-tab", "active");
const catPrevBtn = byId("cat-prev");
const catNextBtn = byId("cat-next");
function updateCatArrows() {
  const overflow = catTabsEl.scrollWidth > catTabsEl.clientWidth + 6;
  if (catPrevBtn) catPrevBtn.style.display = overflow ? "inline-flex" : "none";
  if (catNextBtn) catNextBtn.style.display = overflow ? "inline-flex" : "none";
}
if (catPrevBtn) catPrevBtn.onclick = () => catTabsEl.scrollBy({ left: -210, behavior: "smooth" });
if (catNextBtn) catNextBtn.onclick = () => catTabsEl.scrollBy({ left: 210, behavior: "smooth" });
for (const scroller of [catTabsEl, variantsEl, colorSwatchesBar].filter(Boolean)) {
  scroller.addEventListener("wheel", (e: any) => {
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && scroller.scrollWidth > scroller.clientWidth) {
      e.preventDefault();
      scroller.scrollLeft += e.deltaY;
    }
  }, { passive: false });
}
window.addEventListener("resize", updateCatArrows);

let drawerMode = "wardrobe"; // "wardrobe" | "decor"
let activeWardrobeCat = "top";
let activeDecorCat = "sofa";

let appState: any = {
  gender: "male",
  x5: {
    cleanliness: 100,
    satiety: 64,
    x5Points: 2400,
    donationsRub: 450,
    activeApartment: "studio",
    wardrobe: {
      owned: ["top_base", "top_x5_classic", "pants_base", "hat_none", "hat_default", "acc_none"],
      equipped: { top: "top_x5_classic", pants: "pants_base", hat: "hat_default", acc: "acc_none" },
    },
    apartments: {
      studio: { id: "studio", unlocked: true, ownedDecor: [], cfg: { floor: "oak", wall: "cream", sofa: "cream_plaid", pouf: "none", tv: "none", chandelier: "bulb", lamp: "classic", curtains: "linen_cream", shelf: "bookshelf", table: "none", rug: "none", decor: "none", lighting: "auto" } },
      whitebox_jk: { id: "whitebox_jk", unlocked: false, ownedDecor: [], cfg: { floor: "concrete_whitebox", wall: "whitebox_plaster", sofa: "none", pouf: "none", tv: "none", chandelier: "bulb", lamp: "none", curtains: "none", shelf: "none", table: "none", rug: "none", decor: "none", lighting: "day" } },
    },
    purchasedProducts: [] as any[],
    cookedMasterpieces: [] as any[],
  },
  promos: [],
};

function getCurrentApt() {
  const id = appState.x5?.activeApartment || "studio";
  return appState.x5?.apartments?.[id] || appState.x5?.apartments?.studio;
}
function getCfg() {
  return getCurrentApt()?.cfg || {};
}
function getSlotColor(slot: string, modelId: string) {
  const apt = getCurrentApt();
  const rawColor = apt?.colors?.[slot] || apt?.modelColors?.[`${slot}:${modelId}`];
  return getDecorColorOption(slot, modelId, rawColor);
}

// --- Adaptive Camera ---
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x28201a);

const CAM_BASE = new THREE.Vector3(0.0, 1.88, 6.70);
const CAM_TARGET = new THREE.Vector3(0.0, 1.15, -0.35);
const camera = new THREE.PerspectiveCamera(36, window.innerWidth / window.innerHeight, 0.1, 100);
camera.position.copy(CAM_BASE);
camera.lookAt(CAM_TARGET);

function getCameraMetrics() {
  const aspect = window.innerWidth / Math.max(1, window.innerHeight);
  const portrait = Math.max(0, Math.min(1, (1.15 - aspect) / 0.70));
  return {
    aspect,
    portrait,
    fov: 36 + portrait * 13,
    baseZ: CAM_BASE.z + portrait * 0.95,
    maxPanX: 0.65 + portrait * 2.25,
  };
}
let camMetrics = getCameraMetrics();
camera.fov = camMetrics.fov;
camera.position.z = camMetrics.baseZ;
camera.updateProjectionMatrix();

const camPan = { current: 0, target: 0, vel: 0, zoomTarget: 0, zoomCurrent: 0, fovBoostTarget: 0, fovBoostCurrent: 0, yOffsetTarget: 0, yOffsetCurrent: 0, dragging: false, pointerId: null as number | null, lastX: 0 };
const clampPan = (v: any) => Math.max(-camMetrics.maxPanX, Math.min(camMetrics.maxPanX, v));
const CAT_PAN_X: Record<string, number> = {
  sofa: -1.55, table: -0.85, lamp: -1.65, pouf: 0.95, tv: 1.75, shelf: 1.55,
  decor: -0.45, rug: 0, floor: 0, wall: 0, chandelier: 0, curtains: 0, lighting: 0,
};
function focusCameraOnCategory(catKey: any) {
  const isOpen = roomDrawer.classList.contains("open");
  if (!isOpen) {
    camPan.zoomTarget = 0;
    camPan.yOffsetTarget = 0;
    return;
  }
  if (drawerMode === "wardrobe") {
    camPan.target = 0;
    camPan.zoomTarget = -0.85;
    camPan.yOffsetTarget = -0.86;
    return;
  }
  camPan.zoomTarget = 0.30;
  camPan.yOffsetTarget = -0.24;
  if (camMetrics.portrait < 0.15) return;
  camPan.target = clampPan(CAT_PAN_X[catKey] ?? 0);
  camPan.vel = 0;
}

const isMobileGpu = window.innerWidth < 768 || (navigator.maxTouchPoints || 0) > 0;
const renderer = createSafeWebGLRenderer({ antialias: !isMobileGpu, alpha: true, powerPreference: "high-performance" });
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
  renderer.toneMappingExposure = 0.98;
  renderer.shadowMap.enabled = !isSoftwareGpu;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.domElement.style.touchAction = "none";
  wrap.appendChild(renderer.domElement);

  // Defer PMREM RoomEnvironment cubemap generation on hardware GPUs (skip on software SwiftShader to avoid compositor stalls)
  const schedulePmrem = () => {
    if (isSoftwareGpu) return;
    void import("three/examples/jsm/environments/RoomEnvironment.js")
      .then(({ RoomEnvironment }) => {
        const pmrem = new THREE.PMREMGenerator(renderer);
        const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
        scene.environment = envRT.texture;
        scene.environmentIntensity = 0.30;
        pmrem.dispose();
      })
      .catch(() => {});
  };
  const ric = (window as any).requestIdleCallback as ((cb: () => void, opts?: { timeout: number }) => void) | undefined;
  window.setTimeout(() => {
    if (ric) ric(schedulePmrem, { timeout: 1200 });
    else schedulePmrem();
  }, 800);
} else {
  mountWebGLFallback(wrap, "Квартира и гардероб");
}

const pointer = { nx: 0, ny: 0 };
window.addEventListener("pointermove", (e) => {
  if (e.pointerType !== "mouse") return;
  pointer.nx = (e.clientX / window.innerWidth) * 2 - 1;
  pointer.ny = (e.clientY / window.innerHeight) * 2 - 1;
});

const swipeHintEl = document.getElementById("room-swipe-hint");
const dismissSwipeHint = () => {
  if (swipeHintEl) swipeHintEl.classList.remove("visible");
  safeStorageSet("x5_room_swipe_seen", "1");
};
if (swipeHintEl && safeStorageGet("x5_room_swipe_seen") !== "1") {
  swipeHintEl.classList.add("visible");
}

const mobileCamBtns = [...document.querySelectorAll<HTMLButtonElement>("#room-mobile-cam-bar [data-cam-view]")];
const setMobileCamActive = (view: string | null) => {
  mobileCamBtns.forEach((b) => b.classList.toggle("active", b.dataset.camView === view));
};
mobileCamBtns.forEach((btn) => {
  btn.onclick = () => {
    const view = btn.dataset.camView || "center";
    dismissSwipeHint();
    camPan.vel = 0;
    if (view === "sofa") {
      camPan.target = -camMetrics.maxPanX;
      camPan.zoomTarget = 0.15;
      camPan.fovBoostTarget = 3;
      camPan.yOffsetTarget = 0;
    } else if (view === "shelf") {
      camPan.target = camMetrics.maxPanX;
      camPan.zoomTarget = 0.15;
      camPan.fovBoostTarget = 3;
      camPan.yOffsetTarget = 0;
    } else if (view === "wide") {
      camPan.target = 0;
      camPan.zoomTarget = 0.42;
      camPan.fovBoostTarget = 16;
      camPan.yOffsetTarget = 0.10;
    } else {
      camPan.target = 0;
      camPan.zoomTarget = 0;
      camPan.fovBoostTarget = 0;
      camPan.yOffsetTarget = 0;
    }
    setMobileCamActive(view);
    playSfx("click");
  };
});

if (renderer) {
  const activeTouches = new Map<number, { x: number; y: number }>();
  let lastPinchDist: number | null = null;

  renderer.domElement.addEventListener("pointerdown", (e) => {
    if (e.button !== undefined && e.button !== 0 && e.pointerType === "mouse") return;
    if (e.pointerType === "touch") {
      activeTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activeTouches.size === 2) {
        const pts = [...activeTouches.values()];
        lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        camPan.dragging = false;
        return;
      }
    }
    camPan.dragging = true;
    camPan.pointerId = e.pointerId;
    camPan.lastX = e.clientX;
    camPan.vel = 0;
    try { renderer.domElement.setPointerCapture(e.pointerId); } catch {}
  });
  renderer.domElement.addEventListener("pointermove", (e) => {
    if (e.pointerType === "touch" && activeTouches.has(e.pointerId)) {
      activeTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activeTouches.size === 2 && lastPinchDist !== null) {
        const pts = [...activeTouches.values()];
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        const diff = (lastPinchDist - dist) * 0.012;
        lastPinchDist = dist;
        camPan.zoomTarget = Math.max(-0.85, Math.min(0.65, camPan.zoomTarget + diff));
        camPan.fovBoostTarget = Math.max(0, Math.min(18, camPan.fovBoostTarget + diff * 14));
        dismissSwipeHint();
        setMobileCamActive(null);
        return;
      }
    }
    if (!camPan.dragging || e.pointerId !== camPan.pointerId) return;
    const dx = e.clientX - camPan.lastX;
    camPan.lastX = e.clientX;
    if (Math.abs(dx) > 1.5) {
      dismissSwipeHint();
      setMobileCamActive(null);
    }
    const scale = (camMetrics.maxPanX * 1.45) / Math.max(260, Math.min(window.innerWidth, 560));
    const delta = -dx * scale;
    camPan.target = clampPan(camPan.target + delta);
    camPan.vel = delta * 0.45;
  });
  const endCamDrag = (e: any) => {
    if (e.pointerId !== undefined) activeTouches.delete(e.pointerId);
    if (activeTouches.size < 2) lastPinchDist = null;
    if (!camPan.dragging || (e.pointerId !== undefined && e.pointerId !== camPan.pointerId)) return;
    camPan.dragging = false;
    camPan.pointerId = null;
  };
  renderer.domElement.addEventListener("pointerup", endCamDrag);
  renderer.domElement.addEventListener("pointercancel", endCamDrag);
}

// --- Lighting ---
const hemi = new THREE.HemisphereLight(0xffe9c7, 0x6b4f39, 0.55);
scene.add(hemi);

const windowSun = new THREE.DirectionalLight(0xffcf8c, 1.45);
windowSun.position.set(1.2, 4.2, -5.2);
(windowSun as any).castShadow = true;
const roomShadowRes = isMobileGpu ? 512 : 1024;
windowSun.shadow.mapSize.set(roomShadowRes, roomShadowRes);
windowSun.shadow.camera.near = 0.5;
windowSun.shadow.camera.far = 18;
windowSun.shadow.camera.left = -5.5;
windowSun.shadow.camera.right = 5.5;
windowSun.shadow.camera.top = 4.8;
windowSun.shadow.camera.bottom = -3.5;
windowSun.shadow.bias = -0.0006;
scene.add(windowSun);

const frontFill = new THREE.DirectionalLight(0xfff1dc, 0.46);
frontFill.position.set(2.2, 3.2, 6.5);
scene.add(frontFill);

const lampLight = new THREE.PointLight(0xffb454, 3.0, 8.2, 1.6);
lampLight.position.set(-3.15, 2.02, -2.05);
scene.add(lampLight);

const chandelierLight = new THREE.PointLight(0xffddaa, 1.8, 9.0, 1.5);
chandelierLight.position.set(0, 3.25, -0.35);
scene.add(chandelierLight);

const fairyGlow = new THREE.PointLight(0xffc970, 1.0, 6.0, 1.8);
fairyGlow.position.set(0, 3.15, -2.55);
scene.add(fairyGlow);

// --- Room Architecture Shell (512px Desktop / 256px Mobile PBR + Wall Moldings + Sun Gobo) ---
const roomW = 8.4, roomD = 6.2, roomH = 4.05;
const initWallMaps = makeRoomWallMaps("cream", getDecorColorOption("wall", "cream"), isMobileGpu);
const initFloorMaps = makeRoomFloorMaps("oak", getDecorColorOption("floor", "oak"), isMobileGpu);
const wallMat = new THREE.MeshStandardMaterial({
  map: initWallMaps.map,
  bumpMap: initWallMaps.bumpMap ?? null,
  bumpScale: 0.008,
  roughness: 0.90,
});
const floorMat = new THREE.MeshStandardMaterial({
  map: initFloorMaps.map,
  bumpMap: initFloorMaps.bumpMap ?? null,
  bumpScale: 0.009,
  roughness: 0.58,
});
const ceilingMat = new THREE.MeshStandardMaterial({ color: 0xf6f0e6, emissive: 0xf6efe4, emissiveIntensity: 0.14, roughness: 0.92 });
const moldingMat = new THREE.MeshStandardMaterial({ color: 0xf6f0e6, roughness: 0.64 });

const floor = new THREE.Mesh(new THREE.BoxGeometry(roomW + 2.4, 0.16, roomD + 5.2), floorMat);
floor.position.set(0, -0.08, 2.6);
(floor as any).receiveShadow = true;
scene.add(floor);

// Soft golden sunlit windowpane gobo projected onto the floor
const sunGoboMat = new THREE.MeshBasicMaterial({
  map: makeSunGoboTex(),
  color: 0xfff1c4,
  transparent: true,
  opacity: 0.18,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
});
const sunGoboMesh = new THREE.Mesh(new THREE.PlaneGeometry(3.25, 3.45), sunGoboMat);
sunGoboMesh.rotation.x = -Math.PI / 2;
sunGoboMesh.rotation.z = -0.14;
sunGoboMesh.position.set(0.24, 0.011, -0.82);
scene.add(sunGoboMesh);

const ceiling = new THREE.Mesh(new THREE.BoxGeometry(roomW + 2.4, 0.16, roomD + 5.2), ceilingMat);
ceiling.position.set(0, roomH + 0.08, 2.6);
scene.add(ceiling);

const backWall = new THREE.Mesh(new THREE.BoxGeometry(roomW, roomH, 0.18), wallMat);
backWall.position.set(0, roomH / 2, -roomD / 2);
(backWall as any).receiveShadow = true;
scene.add(backWall);

const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.18, roomH, roomD), wallMat);
leftWall.position.set(-roomW / 2, roomH / 2, 0);
(leftWall as any).receiveShadow = true;
scene.add(leftWall);

const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.18, roomH, roomD), wallMat);
rightWall.position.set(roomW / 2, roomH / 2, 0);
(rightWall as any).receiveShadow = true;
scene.add(rightWall);

const trimGroup = new THREE.Group();
// Raised taller warm baseboards (0.18m), chair rail, and crown cornice
for (const [yPos, h] of [[0.09, 0.18], [0.98, 0.055], [roomH - 0.07, 0.14]]) {
  const bBack = new THREE.Mesh(new THREE.BoxGeometry(roomW, h, 0.22), moldingMat);
  bBack.position.set(0, yPos, -roomD / 2 + 0.02);
  const bLeft = new THREE.Mesh(new THREE.BoxGeometry(0.22, h, roomD), moldingMat);
  bLeft.position.set(-roomW / 2 + 0.02, yPos, 0);
  const bRight = new THREE.Mesh(new THREE.BoxGeometry(0.22, h, roomD), moldingMat);
  bRight.position.set(roomW / 2 - 0.02, yPos, 0);
  trimGroup.add(bBack, bLeft, bRight);
}
// Delicate rectangular wall panel moldings flanking the panoramic window on backWall
for (const cx of [-2.88, 2.88]) {
  const fw = 1.66, fh = 2.04, cy = 2.30, t = 0.032, d = 0.024, z = -roomD / 2 + 0.098;
  const topBar = new THREE.Mesh(new THREE.BoxGeometry(fw, t, d), moldingMat); topBar.position.set(cx, cy + fh / 2, z);
  const botBar = new THREE.Mesh(new THREE.BoxGeometry(fw, t, d), moldingMat); botBar.position.set(cx, cy - fh / 2, z);
  const lBar = new THREE.Mesh(new THREE.BoxGeometry(t, fh, d), moldingMat); lBar.position.set(cx - fw / 2, cy, z);
  const rBar = new THREE.Mesh(new THREE.BoxGeometry(t, fh, d), moldingMat); rBar.position.set(cx + fw / 2, cy, z);
  trimGroup.add(topBar, botBar, lBar, rBar);
}
scene.add(trimGroup);

// Panoramic Window (lazy-loads only the active time-of-day texture to save ~215-274 KB on first screen)
const texLoader = new THREE.TextureLoader();
const winTexUrls = {
  day: "./assets/x5/x5_window_day.webp",
  sunset: "./assets/x5/x5_window_sunset.webp",
  night: "./assets/x5/x5_window_night.webp",
} as const;
const winTexCache: Partial<Record<"day" | "sunset" | "night", THREE.Texture>> = {};
const winMatDay = new THREE.MeshBasicMaterial({ color: 0xcbe2f5, transparent: true, opacity: 0.0, depthWrite: false });
const winMatSunset = new THREE.MeshBasicMaterial({ color: 0xf4c795, transparent: true, opacity: 1.0, depthWrite: false });
const winMatNight = new THREE.MeshBasicMaterial({ color: 0x243356, transparent: true, opacity: 0.0, depthWrite: false });
const winMats = { day: winMatDay, sunset: winMatSunset, night: winMatNight } as const;
function ensureWindowTex(kind: "day" | "sunset" | "night"): THREE.Texture {
  if (!winTexCache[kind]) {
    const tex = texLoader.load(winTexUrls[kind], (t) => {
      t.colorSpace = THREE.SRGBColorSpace;
      const mat = winMats[kind];
      mat.map = t;
      mat.color.setHex(0xffffff);
      mat.needsUpdate = true;
    });
    tex.userData.__shared = true;
    winTexCache[kind] = tex;
    const mat = winMats[kind];
    mat.map = tex;
    mat.color.setHex(0xffffff);
    mat.needsUpdate = true;
  }
  return winTexCache[kind]!;
}
const winGeo = new THREE.PlaneGeometry(2.86, 2.20);
const winPlaneDay = new THREE.Mesh(winGeo, winMatDay); winPlaneDay.position.set(0, 2.12, -roomD / 2 + 0.105);
const winPlaneSunset = new THREE.Mesh(winGeo, winMatSunset); winPlaneSunset.position.set(0, 2.12, -roomD / 2 + 0.108);
const winPlaneNight = new THREE.Mesh(winGeo, winMatNight); winPlaneNight.position.set(0, 2.12, -roomD / 2 + 0.111);
scene.add(winPlaneDay, winPlaneSunset, winPlaneNight);

const frameT = 0.09;
for (const [w, h, d, x, y] of [
  [3.04, frameT, 0.15, 0, 3.22],
  [3.14, 0.12, 0.28, 0, 1.02],
  [frameT, 2.22, 0.15, -1.46, 2.12],
  [frameT, 2.22, 0.15,  1.46, 2.12],
  [0.07, 2.18, 0.12,  0.00, 2.12],
]) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), moldingMat);
  m.position.set(x, y, -roomD / 2 + 0.13);
  (m as any).castShadow = true;
  scene.add(m);
}

// Cozy Window Sill Props (mini succulent + X5 ceramic mug — hidden in raw whitebox)
const windowSillProps = buildWindowSillProps(roomD);
scene.add(windowSillProps);

// Upgraded Fairy Lights: curved dark bronze wire + brass sockets + glowing bulbs + soft glow sprites!
const fairyGroup = new THREE.Group();
scene.add(fairyGroup);
const bulbMat = new THREE.MeshStandardMaterial({ color: 0xfff5c0, emissive: 0xffc04d, emissiveIntensity: 3.0 });
const fairyWirePts: THREE.Vector3[] = [];
const fairySocketMat = new THREE.MeshStandardMaterial({ color: 0xd4ae5c, metalness: 0.8, roughness: 0.28 });
for (let i = 0; i <= 12; i++) {
  const t = i / 12;
  const bx = -1.92 + t * 3.84;
  const by = 3.32 - Math.abs(Math.sin(t * Math.PI * 2) * 0.16);
  fairyWirePts.push(new THREE.Vector3(bx, by + 0.036, -roomD / 2 + 0.30));
  const sock = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.013, 0.022, 8), fairySocketMat);
  sock.position.set(bx, by + 0.022, -roomD / 2 + 0.30);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.034, 10, 8), bulbMat);
  bulb.position.set(bx, by, -roomD / 2 + 0.30);
  const halo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: getWarmHaloTex(),
      color: 0xffd27a,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  halo.scale.set(0.24, 0.24, 1);
  halo.position.set(bx, by, -roomD / 2 + 0.31);
  fairyGroup.add(sock, bulb, halo);
}
const fairyWireCurve = new THREE.CatmullRomCurve3(fairyWirePts);
const fairyWire = new THREE.Mesh(
  new THREE.TubeGeometry(fairyWireCurve, 32, 0.005, 6, false),
  new THREE.MeshStandardMaterial({ color: 0x453528, roughness: 0.65 }),
);
fairyGroup.add(fairyWire);

// --- All Swappable 3D Slots ---
const slots = {
  sofa: new THREE.Group(),
  pouf: new THREE.Group(),
  tv: new THREE.Group(),
  chandelier: new THREE.Group(),
  lamp: new THREE.Group(),
  curtains: new THREE.Group(),
  rug: new THREE.Group(),
  table: new THREE.Group(),
  shelf: new THREE.Group(),
  decor: new THREE.Group(),
  whitebox: new THREE.Group(),
};
Object.values(slots).forEach((g) => scene.add(g));
const wallDecorGroup = new THREE.Group();
slots.decor.add(wallDecorGroup);

const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);

const kit: Record<string, any> = {};
function popAnim(obj: any) { if (obj) obj.userData.popT = 0.01; }

let oakVeneerTex: THREE.Texture | null = null;
function ensureOakVeneerTex(): THREE.Texture {
  if (!oakVeneerTex) {
    oakVeneerTex = texLoader.load("./assets/x5/x5_oak_veneer.webp", (t) => {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(2, 2);
      t.colorSpace = THREE.SRGBColorSpace;
    });
    oakVeneerTex.userData.__shared = true;
  }
  return oakVeneerTex;
}

function makeFabricBumpTex() {
  const c = document.createElement("canvas");
  c.width = 256; c.height = 256;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#808080";
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 4) {
    for (let x = 0; x < 256; x += 4) {
      const v = ((x + y) % 8 === 0) ? 168 : 96;
      const n = Math.floor(Math.random() * 24 - 12);
      ctx.fillStyle = `rgb(${v + n},${v + n},${v + n})`;
      ctx.fillRect(x, y, 3, 3);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.userData.__shared = true;
  return tex;
}
const fabricBumpTex = makeFabricBumpTex();

function clearSlotGroup(g: THREE.Group, keep?: Set<THREE.Object3D>) {
  for (let i = g.children.length - 1; i >= 0; i--) {
    const ch = g.children[i];
    if (keep?.has(ch)) continue;
    disposeObject3D(ch);
    g.remove(ch);
  }
}

function applySofaStyle(id: any, animate = true) {
  const resolved = resolveDecorSelection("sofa", String(id || "none"), getCurrentApt()?.colors?.sofa);
  const modelId = resolved?.modelId || String(id || "none");
  const colorOpt = getSlotColor("sofa", modelId);

  if (kit.altSofa) {
    disposeObject3D(kit.altSofa);
    slots.sofa.remove(kit.altSofa);
    kit.altSofa = null;
  }

  if (modelId === "none") {
    if (kit.sofa) kit.sofa.visible = false;
    return;
  }

  if ((modelId === "sofa_cloud" || modelId === "sofa_retro60") && colorOpt) {
    if (kit.sofa) kit.sofa.visible = false;
    const alt = buildRoomSofa(modelId, colorOpt, isMobileGpu);
    alt.position.set(-2.72, 0, -0.05);
    alt.rotation.y = Math.PI / 2 - 0.14;
    slots.sofa.add(alt);
    kit.altSofa = alt;
    if (animate) popAnim(alt);
    return;
  }

  // Upgraded Classic Sofa (X5_Sofa.glb): 1:1 synced color + fabric bump + warm oak legs + draped plaid throw!
  if (!kit.sofa) return;
  kit.sofa.visible = true;
  const fabricHex = colorOpt?.color || "#ddd0bc";
  const accentHex = colorOpt?.accent || "#588c54";
  const woodHex = colorOpt?.wood || "#9e6d42";
  const oakTex = ensureOakVeneerTex();

  kit.sofa.traverse((o: any) => {
    if (!o.isMesh || !o.material) return;
    if (o.parent?.name === "ClassicSofaAddon") return;
    const matName = o.material.name || "";
    if (/fabric/i.test(matName)) {
      o.material.color.set(fabricHex);
      o.material.bumpMap = fabricBumpTex;
      o.material.bumpScale = 0.022;
      o.material.roughness = 0.92;
      o.material.needsUpdate = true;
    } else if (/oak/i.test(matName)) {
      o.material.map = oakTex;
      o.material.color.set(woodHex);
      o.material.roughness = 0.50;
      o.material.needsUpdate = true;
    } else if (/pillowsage/i.test(matName)) {
      o.material.color.set(accentHex);
      o.material.bumpMap = fabricBumpTex;
      o.material.bumpScale = 0.016;
      o.material.roughness = 0.92;
      o.material.needsUpdate = true;
    } else if (/pillowcream/i.test(matName)) {
      o.material.color.set("#f4ede0");
      o.material.bumpMap = fabricBumpTex;
      o.material.bumpScale = 0.015;
      o.material.roughness = 0.92;
      o.material.needsUpdate = true;
    }
  });

  if (kit.sofaThrowAddon) {
    disposeObject3D(kit.sofaThrowAddon);
    kit.sofa.remove(kit.sofaThrowAddon);
  }
  const addon = buildClassicSofaThrowAddon(fabricHex, accentHex, isMobileGpu);
  kit.sofa.add(addon);
  kit.sofaThrowAddon = addon;

  if (animate) popAnim(kit.sofa);
}

function applyPouf(id: any, animate = true) {
  clearSlotGroup(slots.pouf);
  kit.poufActive = null;
  const resolved = resolveDecorSelection("pouf", String(id || "none"), getCurrentApt()?.colors?.pouf);
  const modelId = resolved?.modelId || String(id || "none");
  if (modelId === "none") return;
  const colorOpt = getSlotColor("pouf", modelId) || { id: "default", name: "Базовый", color: "#ebe0ce" };
  const kind = (["pouf_knit", "pouf_velvet", "pouf_beanbag", "armchair"].includes(modelId)
    ? modelId
    : "pouf_knit") as "pouf_knit" | "pouf_velvet" | "pouf_beanbag" | "armchair";
  const obj = buildRoomPouf(kind, colorOpt, isMobileGpu);
  if (kind === "armchair") {
    obj.position.set(1.86, 0, 1.15);
    obj.rotation.y = -Math.PI / 2 + 0.42;
  } else {
    obj.position.set(1.68, 0, 1.32);
    obj.rotation.y = -0.52;
  }
  slots.pouf.add(obj);
  kit.poufActive = obj;
  if (animate) popAnim(obj);
}

function applyTV(id: any, animate = true) {
  if (!kit.tvs) return;
  const resolved = resolveDecorSelection("tv", String(id || "none"), getCurrentApt()?.colors?.tv);
  const modelId = resolved?.modelId || String(id || "none");
  const colorOpt = getSlotColor("tv", modelId);
  for (const [k, obj] of Object.entries(kit.tvs as Record<string, any>)) {
    if (!obj) continue;
    obj.visible = k === modelId;
    if (k === modelId && colorOpt) {
      const screenTex = makeTvScreenTex(colorOpt.accent || "#2e9b3a", isMobileGpu);
      obj.traverse((o: any) => {
        if (!o.isMesh || !o.material) return;
        const mn = o.material.name || "";
        if (mn === "Dec_TVScreen") {
          if (o.material.map && !o.material.map.userData?.__shared) o.material.map.dispose?.();
          o.material.map = screenTex;
          o.material.emissive = new THREE.Color("#ffffff");
          o.material.emissiveMap = screenTex;
          o.material.emissiveIntensity = 0.28;
          o.material.color.setHex(0xffffff);
          o.material.roughness = 0.24;
          o.material.needsUpdate = true;
        } else if (/wood|oak|console|walnut|cab/i.test(mn) || /stand|cab|leg|frame/i.test(o.name || "")) {
          if (!/screen|glass|vinyl|metal|black/i.test(mn) && !/screen|vinyl/i.test(o.name || "")) {
            o.material.color.set(colorOpt.color);
            o.material.needsUpdate = true;
          }
        }
      });
    }
  }
  if (animate && kit.tvs[modelId]) popAnim(kit.tvs[modelId]);
}

function applyChandelier(id: any, animate = true) {
  clearSlotGroup(slots.chandelier);
  kit.chandelierActive = null;
  const resolved = resolveDecorSelection("chandelier", String(id || "bulb"), getCurrentApt()?.colors?.chandelier);
  const modelId = (resolved?.modelId || "bulb") as "bulb" | "rattan" | "sputnik" | "ring_led";
  const colorOpt = getSlotColor("chandelier", modelId);
  const obj = buildRoomChandelier(modelId, colorOpt, isMobileGpu);
  obj.position.set(0, roomH - 0.02, -0.35);
  slots.chandelier.add(obj);
  kit.chandelierActive = obj;
  chandelierLight.intensity = modelId === "bulb" ? 1.45 : 2.05;
  if (animate) popAnim(obj);
}

function applyLamp(id: any, animate = true) {
  clearSlotGroup(slots.lamp);
  kit.lampActive = null;
  const resolved = resolveDecorSelection("lamp", String(id || "none"), getCurrentApt()?.colors?.lamp);
  const modelId = resolved?.modelId || String(id || "none");
  if (modelId === "none") return;
  const colorOpt = getSlotColor("lamp", modelId) || { id: "linen_cream", name: "Кремовый лён", color: "#f6ead4", accent: "#2e9b3a", wood: "#b68452" };
  const kind = (["classic", "tripod", "arc", "lamp_mushroom"].includes(modelId)
    ? modelId
    : "classic") as "classic" | "tripod" | "arc" | "lamp_mushroom";
  const obj = buildRoomFloorLamp(kind, colorOpt, isMobileGpu);
  if (kind === "arc") {
    // Lean sweeping brass arc gracefully over sofa corner, clear of back-left plant
    obj.position.set(-3.52, 0, -1.78);
    obj.rotation.y = 0.22;
  } else {
    obj.position.set(-3.26, 0, -2.06);
    obj.rotation.y = 0.52;
  }
  slots.lamp.add(obj);
  kit.lampActive = obj;
  if (animate) popAnim(obj);
}

function applyCurtains(id: any, animate = true) {
  clearSlotGroup(slots.curtains);
  kit.curtainsActive = null;
  const resolved = resolveDecorSelection("curtains", String(id || "none"), getCurrentApt()?.colors?.curtains);
  const modelId = resolved?.modelId || String(id || "none");
  if (modelId === "none") return;
  const colorOpt = getSlotColor("curtains", modelId) || { id: "linen_cream", name: "Кремовый лён", color: "#efe6d6", accent: "#7a9c74" };
  const kind = (["linen_cream", "curtains_roman", "blinds"].includes(modelId)
    ? modelId
    : "linen_cream") as "linen_cream" | "curtains_roman" | "blinds";
  const obj = buildRoomCurtains(kind, colorOpt, roomD, isMobileGpu);
  slots.curtains.add(obj);
  kit.curtainsActive = obj;
  if (animate) popAnim(obj);
}

function applyRug(id: any, animate = true) {
  clearSlotGroup(slots.rug);
  const resolved = resolveDecorSelection("rug", String(id || "none"), getCurrentApt()?.colors?.rug);
  const modelId = resolved?.modelId || String(id || "none");
  if (modelId === "none") return;
  const colorOpt = getSlotColor("rug", modelId);
  const g = buildRoomRug(modelId, colorOpt, isMobileGpu);
  slots.rug.add(g);
  if (animate) popAnim(g);
}

function applyTable(id: any, animate = true) {
  clearSlotGroup(slots.table);
  kit.tableActive = null;
  const resolved = resolveDecorSelection("table", String(id || "none"), getCurrentApt()?.colors?.table);
  const modelId = resolved?.modelId || String(id || "none");
  if (modelId === "none") return;
  const colorOpt = getSlotColor("table", modelId) || { id: "honey_oak", name: "Медовый дуб", color: "#c48e57", accent: "#2e9b3a" };
  const kind = (["tea_pie", "fruit_basket", "books_candle", "table_chabudai"].includes(modelId)
    ? modelId
    : "tea_pie") as "tea_pie" | "fruit_basket" | "books_candle" | "table_chabudai";
  const obj = buildRoomCoffeeTable(kind, colorOpt, isMobileGpu);
  obj.position.set(-1.26, 0, 1.02);
  obj.rotation.y = 0.22;
  slots.table.add(obj);
  kit.tableActive = obj;
  if (animate) popAnim(obj);
}

function applyShelf(id: any, animate = true) {
  if (!kit.shelfWrap) return;
  const resolved = resolveDecorSelection("shelf", String(id || "none"), getCurrentApt()?.colors?.shelf);
  const modelId = resolved?.modelId || String(id || "none");
  kit.shelfWrap.visible = modelId !== "none";
  if (modelId === "none") return;
  if (kit.shelfBooks) kit.shelfBooks.visible = modelId === "bookshelf";
  if (kit.shelfDresser) kit.shelfDresser.visible = modelId === "dresser";
  if (kit.shelfWardrobe) kit.shelfWardrobe.visible = modelId === "wardrobe_rack";

  const colorOpt = getSlotColor("shelf", modelId);
  const activeObj = modelId === "bookshelf" ? kit.shelfBooks : modelId === "dresser" ? kit.shelfDresser : kit.shelfWardrobe;
  if (activeObj && colorOpt) {
    const oakTex = ensureOakVeneerTex();
    activeObj.traverse((o: any) => {
      if (!o.isMesh || !o.material) return;
      if (o.parent?.name === "BookshelfEnrichAddon") return;
      const mn = o.material.name || "";
      if (mn === "Shelf_Oak" || mn === "Mat_Oak" || mn === "Mat_DarkOak") {
        o.material.map = oakTex;
        o.material.color.set(colorOpt.color);
        o.material.roughness = 0.48;
        o.material.needsUpdate = true;
      } else if (mn === "Shelf_Back") {
        o.material.color.set(colorOpt.accent || "#e3d5be");
        o.material.roughness = 0.85;
        o.material.needsUpdate = true;
      }
    });
  }
  if (animate) popAnim(kit.shelfWrap);
}

function applyDecor(id: any, animate = true) {
  const resolved = resolveDecorSelection("decor", String(id || "none"), getCurrentApt()?.colors?.decor);
  const modelId = resolved?.modelId || String(id || "none");
  const colorOpt = getSlotColor("decor", modelId);

  if (kit.plantMonstera) kit.plantMonstera.visible = modelId === "gallery_monstera";
  if (kit.plantFicus) kit.plantFicus.visible = modelId === "clock_ficus";
  if (kit.basket) kit.basket.visible = modelId === "shelf_basket";

  // Tint pot / basket accent cleanly with chosen free palette
  const floorProp = modelId === "gallery_monstera" ? kit.plantMonstera : modelId === "clock_ficus" ? kit.plantFicus : kit.basket;
  if (floorProp && colorOpt) {
    let leafIdx = 0;
    const leafTones = [0x3d8b44, 0x4c9e52, 0x327538];
    floorProp.traverse((o: any) => {
      if (!o.isMesh || !o.material) return;
      const mn = (o.material.name || "").toLowerCase();
      const on = (o.name || "").toLowerCase();
      if (/pot|planter|ceramic|vase/.test(mn) || /pot|planter/.test(on)) {
        o.material.color.set(colorOpt.color);
        o.material.needsUpdate = true;
      } else if (/blanket|plaid|throw/.test(mn) || /blanket|plaid/.test(on)) {
        o.material.color.set(colorOpt.color);
        o.material.needsUpdate = true;
      } else if (/leaf|foliage|plant|green/.test(mn) || /leaf/.test(on)) {
        o.material.color.setHex(leafTones[leafIdx++ % leafTones.length]);
        o.material.needsUpdate = true;
      }
    });
  }

  clearSlotGroup(wallDecorGroup);
  if (modelId === "none") return;

  // Bug (в) FIX: Mount all wall decor on the VISIBLE back wall left of the window (z = -roomD/2 + 0.11, facing +Z)!
  const g = new THREE.Group();
  const wz = -roomD / 2 + 0.11;
  const pal: [string, string, string] = [
    colorOpt?.color || "#2e9b3a",
    colorOpt?.accent || "#cf7a5b",
    "#e6b54a",
  ];
  const frameWoodCol = colorOpt?.wood || "#c49462";

  if (modelId === "gallery_monstera") {
    const frameMat = new THREE.MeshStandardMaterial({ map: ensureOakVeneerTex(), color: frameWoodCol, roughness: 0.45 });
    const matBoard = new THREE.MeshStandardMaterial({ color: 0xf9f4ea, roughness: 0.86 });
    const frames: Array<[number, number, number, number]> = [
      [-3.18, 2.58, 0.56, 0.72],
      [-2.48, 2.74, 0.48, 0.52],
      [-2.48, 2.12, 0.48, 0.52],
    ];
    frames.forEach(([x, y, w, h], idx) => {
      const t = 0.042, d = 0.045;
      for (const [bw, bh, dx, dy] of [
        [w, t, 0, h / 2 - t / 2],
        [w, t, 0, -h / 2 + t / 2],
        [t, h, -w / 2 + t / 2, 0],
        [t, h, w / 2 - t / 2, 0],
      ] as const) {
        const bar = new THREE.Mesh(new RoundedBoxGeometry(bw, bh, d, 2, 0.008), frameMat);
        bar.position.set(x + dx, y + dy, wz);
        (bar as any).castShadow = true;
        g.add(bar);
      }
      const back = new THREE.Mesh(new THREE.BoxGeometry(w - t * 1.4, h - t * 1.4, 0.014), matBoard);
      back.position.set(x, y, wz - 0.008);
      const art = new THREE.Mesh(
        new THREE.PlaneGeometry(w - t * 3.1, h - t * 3.1),
        new THREE.MeshStandardMaterial({ map: makeGalleryArtTex(idx, pal), roughness: 0.32 }),
      );
      art.position.set(x, y, wz + 0.004);
      g.add(back, art);
    });
  } else if (modelId === "clock_ficus") {
    const rimMat = new THREE.MeshStandardMaterial({ color: colorOpt?.color || "#d4ae5c", metalness: 0.78, roughness: 0.26 });
    const faceMat = new THREE.MeshStandardMaterial({ map: makeClockFaceTex(pal[1]), roughness: 0.42 });
    const handMat = new THREE.MeshStandardMaterial({ color: 0x3b3128, roughness: 0.45 });
    const cx = -2.84, cy = 2.58;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.026, 12, 32), rimMat);
    rim.position.set(cx, cy, wz + 0.02);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.045, 28), rimMat);
    body.rotation.x = Math.PI / 2;
    body.position.set(cx, cy, wz + 0.005);
    (body as any).castShadow = true;
    const dial = new THREE.Mesh(new THREE.CircleGeometry(0.295, 28), faceMat);
    dial.position.set(cx, cy, wz + 0.032);
    const hHour = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.14, 0.012), handMat);
    hHour.position.set(cx + 0.03, cy + 0.045, wz + 0.042);
    hHour.rotation.z = -0.55;
    const hMin = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.21, 0.012), handMat);
    hMin.position.set(cx - 0.02, cy + 0.075, wz + 0.048);
    hMin.rotation.z = 0.22;
    const pin = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 8), rimMat);
    pin.position.set(cx, cy, wz + 0.052);
    g.add(body, rim, dial, hHour, hMin, pin);
  } else {
    // Stocked Floating Oak Wall Shelf (3 mini books + glowing candle + ceramic trailing pot)
    const shelfMat = new THREE.MeshStandardMaterial({ map: ensureOakVeneerTex(), color: frameWoodCol, roughness: 0.48 });
    const sx = -2.84, sy = 2.42;
    const sh = new THREE.Mesh(new RoundedBoxGeometry(1.16, 0.055, 0.24, 2, 0.012), shelfMat);
    sh.position.set(sx, sy, wz + 0.10);
    (sh as any).castShadow = true;
    g.add(sh);
    // 2 wooden under-brackets
    for (const dx of [-0.42, 0.42]) {
      const br = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.10, 0.16), shelfMat);
      br.position.set(sx + dx, sy - 0.07, wz + 0.08);
      g.add(br);
    }
    // 4 colorful mini books
    const bCols = [pal[0], pal[1], "#e6b54a", "#5c8096"];
    bCols.forEach((col, i) => {
      const bh = 0.20 + (i % 2) * 0.045;
      const b = new THREE.Mesh(
        new RoundedBoxGeometry(0.042, bh, 0.14, 2, 0.005),
        new THREE.MeshStandardMaterial({ color: col, roughness: 0.7 }),
      );
      b.position.set(sx - 0.40 + i * 0.052, sy + 0.028 + bh / 2, wz + 0.09);
      b.rotation.z = i === 3 ? -0.18 : 0;
      g.add(b);
    });
    // Scented candle with soft flame
    const candle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.042, 0.10, 14),
      new THREE.MeshStandardMaterial({ color: 0xf7efe0, emissive: 0xffb85c, emissiveIntensity: 0.25, roughness: 0.45 }),
    );
    candle.position.set(sx + 0.04, sy + 0.078, wz + 0.11);
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.036, 8), new THREE.MeshBasicMaterial({ color: 0xffe49e }));
    flame.position.set(sx + 0.04, sy + 0.142, wz + 0.11);
    // Mini terracotta pot + cascading green leaves
    const pot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.068, 0.052, 0.11, 14),
      new THREE.MeshStandardMaterial({ color: pal[1], roughness: 0.6 }),
    );
    pot.position.set(sx + 0.36, sy + 0.082, wz + 0.10);
    const lMat = new THREE.MeshStandardMaterial({ color: 0x3f8f47, roughness: 0.48 });
    for (let i = 0; i < 6; i++) {
      const lf = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), lMat);
      lf.scale.set(1.2, 0.26, 0.8);
      lf.position.set(sx + 0.36 + Math.sin(i * 1.4) * 0.07, sy + 0.14 - i * 0.032, wz + 0.14 + (i % 2) * 0.03);
      g.add(lf);
    }
    g.add(candle, flame, pot);
  }

  wallDecorGroup.add(g);
  if (animate && floorProp) {
    popAnim(floorProp);
  }
}

function applyWall(id: any) {
  const colorOpt = getSlotColor("wall", String(id || "cream"));
  const maps = makeRoomWallMaps(String(id || "cream"), colorOpt, isMobileGpu);
  wallMat.map?.dispose?.();
  wallMat.bumpMap?.dispose?.();
  wallMat.map = maps.map;
  wallMat.bumpMap = maps.bumpMap ?? null;
  wallMat.needsUpdate = true;
  const isRaw = id === "whitebox_plaster";
  trimGroup.visible = !isRaw;
  windowSillProps.visible = !isRaw;
}
function applyFloor(id: any) {
  const colorOpt = getSlotColor("floor", String(id || "oak"));
  const maps = makeRoomFloorMaps(String(id || "oak"), colorOpt, isMobileGpu);
  floorMat.map?.dispose?.();
  floorMat.bumpMap?.dispose?.();
  floorMat.map = maps.map;
  floorMat.bumpMap = maps.bumpMap ?? null;
  floorMat.roughness = id === "concrete_whitebox" ? 0.90 : id === "terrazzo" ? 0.34 : 0.56;
  floorMat.needsUpdate = true;
}

const colDay = new THREE.Color(0xfffaf0), colSunset = new THREE.Color(0xffcf8c), colNight = new THREE.Color(0x6e8fd4);
const bgDay = new THREE.Color(0xd6e6f4), bgSunset = new THREE.Color(0x28201a), bgNight = new THREE.Color(0x141826);

function setTimeBlend(dayW: any, sunsetW: any, nightW: any) {
  const cfg = getCfg();
  if (dayW > 0.04) ensureWindowTex("day");
  if (sunsetW > 0.04) ensureWindowTex("sunset");
  if (nightW > 0.04) ensureWindowTex("night");
  winMatDay.opacity = dayW;
  winMatSunset.opacity = sunsetW;
  winMatNight.opacity = nightW;
  (scene.background as THREE.Color)?.setRGB(
    bgDay.r * dayW + bgSunset.r * sunsetW + bgNight.r * nightW,
    bgDay.g * dayW + bgSunset.g * sunsetW + bgNight.g * nightW,
    bgDay.b * dayW + bgSunset.b * sunsetW + bgNight.b * nightW
  );
  scene.environmentIntensity = 0.46 * dayW + 0.30 * sunsetW + 0.16 * nightW;
  hemi.intensity = 0.85 * dayW + 0.54 * sunsetW + 0.30 * nightW;
  windowSun.color.setRGB(
    colDay.r * dayW + colSunset.r * sunsetW + colNight.r * nightW,
    colDay.g * dayW + colSunset.g * sunsetW + colNight.g * nightW,
    colDay.b * dayW + colSunset.b * sunsetW + colNight.b * nightW
  );
  windowSun.intensity = 1.95 * dayW + 1.45 * sunsetW + 0.48 * nightW;
  frontFill.intensity = 0.55 * dayW + 0.42 * sunsetW + 0.24 * nightW;
  const warmFactor = sunsetW + nightW * 1.25;
  const hasLamp = cfg.lamp && cfg.lamp !== "none";
  lampLight.intensity = hasLamp ? (0.3 + warmFactor * 3.0) : 0;
  const isRawWhitebox = appState.x5?.activeApartment === "whitebox_jk" && cfg.wall === "whitebox_plaster";
  fairyGroup.visible = !isRawWhitebox && (sunsetW + nightW) > 0.12;
  fairyGlow.intensity = fairyGroup.visible ? warmFactor * 1.15 : 0;
  windowSillProps.visible = !isRawWhitebox;
  sunGoboMesh.visible = (dayW + sunsetW) > 0.08;
  sunGoboMat.opacity = 0.15 * dayW + 0.22 * sunsetW;
  sunGoboMat.color.setHex(sunsetW > dayW ? 0xffcb80 : 0xfff3c8);
}

function smoothstep01(t: any) {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

function getTargetClockHour() {
  if (typeof window.__x5ForceHour === "number" && Number.isFinite(window.__x5ForceHour)) {
    return ((window.__x5ForceHour % 24) + 24) % 24;
  }
  const now = new Date();
  return now.getHours() + now.getMinutes() / 60 + now.getSeconds() / 3600;
}

function formatHourClock(hour: any) {
  const totalMin = Math.floor((((hour % 24) + 24) % 24) * 60);
  const hh = String(Math.floor(totalMin / 60) % 24).padStart(2, "0");
  const mm = String(totalMin % 60).padStart(2, "0");
  return `${hh}:${mm}`;
}

function computeDeviceTimeWeights(hour: any) {
  const h = ((hour % 24) + 24) % 24;
  let day = 0, sunset = 0, night = 0, label = "День";
  if (h < 5.5) {
    night = 1; label = "Ночь";
  } else if (h < 7.25) {
    const t = smoothstep01((h - 5.5) / 1.75);
    day = t * 0.35; sunset = t * 0.65; night = 1 - t;
    label = "Рассвет";
  } else if (h < 9.25) {
    const t = smoothstep01((h - 7.25) / 2.0);
    day = 0.35 + t * 0.65; sunset = 0.65 * (1 - t); night = 0;
    label = "Утро";
  } else if (h < 17.5) {
    day = 1; label = "День";
  } else if (h < 20.0) {
    const t = smoothstep01((h - 17.5) / 2.5);
    day = 1 - t; sunset = t; night = 0;
    label = "Вечер";
  } else if (h < 22.0) {
    const t = smoothstep01((h - 20.0) / 2.0);
    day = 0; sunset = 1 - t; night = t;
    label = "Поздний вечер";
  } else {
    night = 1; label = "Ночь";
  }
  return { hour: h, day, sunset, night, label };
}

function updateTimeInfo(mode: any, hour: any, periodLabel: any, dayW: any, sunsetW: any, nightW: any) {
  const usedHour = typeof hour === "number" ? hour : getTargetClockHour();
  window.__x5TimeInfo = {
    mode,
    hour: Number(usedHour.toFixed(2)),
    formattedTime: formatHourClock(usedHour),
    periodLabel,
    dayW: Number(dayW.toFixed(3)),
    sunsetW: Number(sunsetW.toFixed(3)),
    nightW: Number(nightW.toFixed(3)),
  };
}

function applyLighting(id: any) {
  if (id === "day") {
    setTimeBlend(1, 0, 0);
    updateTimeInfo("day", null, "День", 1, 0, 0);
  } else if (id === "evening") {
    setTimeBlend(0, 1, 0);
    updateTimeInfo("evening", null, "Закат", 0, 1, 0);
  } else if (id === "night") {
    setTimeBlend(0, 0, 1);
    updateTimeInfo("night", null, "Ночь", 0, 0, 1);
  } else {
    const w = computeDeviceTimeWeights(getTargetClockHour());
    setTimeBlend(w.day, w.sunset, w.night);
    updateTimeInfo("auto", w.hour, w.label, w.day, w.sunset, w.night);
  }
}

function syncDeviceLighting() {
  const cfg = getCfg();
  if ((cfg.lighting || "auto") === "auto") {
    applyLighting("auto");
    try { if (appState?.x5 && typeof syncRoomUI === "function") syncRoomUI(); } catch {}
  }
}
window.syncDeviceLighting = syncDeviceLighting;
setInterval(syncDeviceLighting, 30000);

function applyWhiteboxStage() {
  if (!kit.whiteboxProps) return;
  const isWb = appState.x5?.activeApartment === "whitebox_jk";
  const cfg = getCfg();
  const placedCount = ["sofa", "tv", "shelf", "table"].filter((s) => cfg[s] && cfg[s] !== "none").length;
  kit.whiteboxProps.visible = isWb && placedCount < 2;
}

function applySingleSlotDecor(slot: string, animate = true) {
  const cfg = getCfg();
  switch (slot) {
    case "wall": applyWall(cfg.wall || "cream"); break;
    case "floor": applyFloor(cfg.floor || "oak"); break;
    case "sofa": applySofaStyle(cfg.sofa || "none", animate); break;
    case "pouf": applyPouf(cfg.pouf || "none", animate); break;
    case "tv": applyTV(cfg.tv || "none", animate); break;
    case "chandelier": applyChandelier(cfg.chandelier || "bulb", animate); break;
    case "lamp": applyLamp(cfg.lamp || "none", animate); break;
    case "curtains": applyCurtains(cfg.curtains || "none", animate); break;
    case "rug": applyRug(cfg.rug || "none", animate); break;
    case "table": applyTable(cfg.table || "none", animate); break;
    case "shelf": applyShelf(cfg.shelf || "none", animate); break;
    case "decor": applyDecor(cfg.decor || "none", animate); break;
    case "lighting": applyLighting(cfg.lighting || "auto"); break;
    default: applyAllApartmentDecor(animate); return;
  }
  applyWhiteboxStage();
  if (slot === "lamp" || slot === "wall") {
    applyLighting(cfg.lighting || "auto");
  }
}

let lastAppliedDecorSig = "";
function applyAllApartmentDecor(animate = false) {
  const apt = getCurrentApt();
  const cfg = getCfg();
  const sig = JSON.stringify({
    apt: appState.x5?.activeApartment || "studio",
    cfg,
    colors: apt?.colors || null,
    modelColors: apt?.modelColors || null,
    hasSofa: Boolean(kit.sofa),
    hasShelf: Boolean(kit.shelfBooks),
    hasDresser: Boolean(kit.shelfDresser),
    hasTv: Boolean(kit.tvs && Object.keys(kit.tvs).length),
  });
  if (!animate && sig === lastAppliedDecorSig) return;
  lastAppliedDecorSig = sig;
  applyWall(cfg.wall || "cream");
  applyFloor(cfg.floor || "oak");
  applySofaStyle(cfg.sofa || "none", animate);
  applyPouf(cfg.pouf || "none", animate);
  applyTV(cfg.tv || "none", animate);
  applyChandelier(cfg.chandelier || "bulb", animate);
  applyLamp(cfg.lamp || "none", animate);
  applyCurtains(cfg.curtains || "none", animate);
  applyRug(cfg.rug || "none", animate);
  applyTable(cfg.table || "none", animate);
  applyShelf(cfg.shelf || "none", animate);
  applyDecor(cfg.decor || "none", animate);
  applyLighting(cfg.lighting || "auto");
  applyWhiteboxStage();
}

let hhChain: "5ka" | "perekrestok" | "chizhik" = "5ka";
let hhStep: 1 | 10 | 50 | 100 = 10;

function clampCheckTotal(raw: string | number | undefined): number {
  if (raw === undefined || String(raw).trim() === "") return 463;
  const n = Number(raw);
  if (!Number.isFinite(n)) return 463;
  return Math.min(20000, Math.max(50, Math.round(n)));
}

function syncHolidayTableUI() {
  const x5 = appState?.x5 || {};
  const donationsRub = Number(x5.donationsRub || 0);
  const milestone = x5.holidayTable || computeHolidayTableMilestones(donationsRub);

  const rubEl = byId("hh-progress-rub");
  const dishesEl = byId("hh-dishes-count");
  const fillEl = byId("hh-progress-fill");
  const ringEl = document.getElementById("hh-ring-progress");
  if (rubEl) rubEl.textContent = `${milestone.currentRub.toLocaleString("ru-RU")} ₽`;
  if (dishesEl) dishesEl.textContent = `${milestone.unlockedDishesCount} / 6 блюд`;
  if (fillEl) fillEl.style.width = `${milestone.progressPct}%`;
  if (ringEl) {
    const circumference = 2 * Math.PI * 17;
    const clamped = Math.max(0, Math.min(100, milestone.progressPct));
    ringEl.setAttribute("stroke-dasharray", circumference.toFixed(1));
    ringEl.setAttribute("stroke-dashoffset", (circumference * (1 - clamped / 100)).toFixed(1));
  }

  const checkInp = byId<HTMLInputElement>("hh-check-input");
  const prevEl = byId("hh-round-preview");
  if (checkInp && prevEl) {
    const rawTotal = clampCheckTotal(checkInp.value);
    const calc = calculateRounding(rawTotal, hhStep);
    const multTag = hhChain === "chizhik" ? " · ×1.1 ★" : "";
    prevEl.textContent = `+${calc.donationRub} ₽${multTag}`;
  }
  const campsEl = byId("hh-active-campaigns");
  if (campsEl) {
    const ids = Array.isArray(x5.selectedCampaignIds) && x5.selectedCampaignIds.length ? x5.selectedCampaignIds : ["prazdnik"];
    const names = ids.map((id: string) => CAMPAIGNS.find((c) => c.id === id)?.title).filter(Boolean);
    campsEl.textContent = names.length > 1
      ? `Акции (${names.length}, поровну): ${names.join(" + ")}`
      : `Акция: ${names[0] || "Праздник на стол"} · 01.12.2026–15.01.2027`;
  }

  const ht = kit?.holidayTable;
  if (ht) {
    ht.dishes.forEach((d: any, idx: number) => {
      if (d) d.visible = idx < milestone.unlockedDishesCount;
    });
    if (ht.garland) {
      ht.garland.visible = Boolean(milestone.garlandLit);
      ht.garland.traverse((m: any) => {
        if (m.isMesh && m.material && "emissiveIntensity" in m.material) {
          m.material.emissiveIntensity = milestone.garlandLit ? 1.8 : 0.1;
        }
      });
    }
  }
}

let roomKitPromise: Promise<void> | null = null;
let decorPackPromise: Promise<void> | null = null;
let holidayTablePromise: Promise<void> | null = null;

function ensureRoomKitLoaded(): Promise<void> {
  if (!renderer) return Promise.resolve();
  if (roomKitPromise) return roomKitPromise;
  roomKitPromise = (async () => {
    try {
      const kitGltf = await loader.loadAsync("./assets/x5/X5_Room_Kit.glb");
      const root = kitGltf?.scene || null;
      if (!root) return;
      const oakTex = ensureOakVeneerTex();
      const warmMirrorMat = new THREE.MeshStandardMaterial({
        map: getWarmMirrorTex(),
        roughness: 0.14,
        metalness: 0.22,
        envMapIntensity: 0.35,
      });
      const brassMirrorFrameMat = new THREE.MeshStandardMaterial({
        color: 0xd2ad62,
        metalness: 0.80,
        roughness: 0.26,
      });
      root.traverse((o: any) => {
        if ((o as any).isMesh) {
          (o as any).castShadow = true; (o as any).receiveShadow = true;
          const mn = (o as any).material?.name || "";
          // P0.1 FIX: Replace gray RoomEnvironment debug mirror glass ONLY (keep/upgrade frame to brushed brass!)
          if (/mirrorframe|mirror_frame/i.test(o.name || "")) {
            (o as any).material = brassMirrorFrameMat;
            return;
          }
          if (mn === "Mat_Mirror" || /mirrorglass/i.test(o.name || "")) {
            (o as any).material = warmMirrorMat;
            return;
          }
          if (mn === "Mat_Oak" || mn === "Mat_DarkOak") {
            (o as any).material.map = oakTex;
            (o as any).material.color.setHex(mn === "Mat_DarkOak" ? 0xa3856b : 0xe3cbb0);
            (o as any).material.roughness = 0.50; (o as any).material.needsUpdate = true;
          }
          if (mn === "Mat_Armchair" || mn === "Mat_CurtainLinen") {
            (o as any).material.bumpMap = fabricBumpTex; (o as any).material.bumpScale = 0.018;
            (o as any).material.roughness = 0.90; (o as any).material.needsUpdate = true;
          }
        }
      });

      if (kit.shelfWrap) {
        const sDresser = root.getObjectByName("Kit_Shelf_Dresser");
        const sWardrobe = root.getObjectByName("Kit_Shelf_Wardrobe");
        if (sDresser) kit.shelfWrap.add(sDresser);
        if (sWardrobe) kit.shelfWrap.add(sWardrobe);
        kit.shelfDresser = sDresser;
        kit.shelfWardrobe = sWardrobe;
      }

      // Bug (б) FIX: Place plants & blanket basket cleanly on back-left between lamp and left curtain,
      // completely clear of both the holiday table (right-center) and bookshelf (back-right)!
      const pMon = root.getObjectByName("Kit_Plant_Monstera");
      const pFic = root.getObjectByName("Kit_Plant_Ficus");
      const bsk = root.getObjectByName("Kit_Basket_Blankets");
      [pMon, pFic, bsk].forEach((obj) => {
        if (obj) {
          obj.position.set(-2.08, 0, -2.40);
          slots.decor.add(obj);
        }
      });
      kit.plantMonstera = pMon; kit.plantFicus = pFic; kit.basket = bsk;

      applySingleSlotDecor("shelf", false);
      applySingleSlotDecor("decor", false);
    } catch (err) {
      console.error("RoomKit GLB load error", err);
    }
  })();
  return roomKitPromise;
}

function ensureDecorPackLoaded(): Promise<void> {
  if (!renderer) return Promise.resolve();
  if (decorPackPromise) return decorPackPromise;
  decorPackPromise = (async () => {
    try {
      const decorGltf = await loader.loadAsync("./assets/x5/X5_Decor_Pack.glb");
      const dRoot = decorGltf?.scene || null;
      if (!dRoot) return;
      dRoot.traverse((o: any) => { if ((o as any).isMesh) { (o as any).castShadow = true; (o as any).receiveShadow = true; } });

      kit.tvs = {};
      for (const [key, nm] of [["tv_modern", "Kit_TV_Modern"], ["tv_easel", "Kit_TV_Easel"], ["tv_retro", "Kit_TV_Retro"]]) {
        const obj = dRoot.getObjectByName(nm);
        if (obj) {
          if (key === "tv_easel") {
            obj.position.set(3.18, 0, -0.45);
            obj.rotation.y = -Math.PI / 2 - 0.34;
          } else {
            obj.position.set(3.64, 0, -0.18);
            obj.rotation.y = -Math.PI / 2;
          }
          if (key === "tv_retro") {
            kit.tvVinyl = obj.getObjectByName("TVR_Vinyl") || null;
          }
          slots.tv.add(obj);
          kit.tvs[key] = obj;
        }
      }

      const wbProps = dRoot.getObjectByName("Kit_Whitebox_Stage");
      if (wbProps) { wbProps.position.set(-2.25, 0, -1.65); slots.whitebox.add(wbProps); kit.whiteboxProps = wbProps; }

      applySingleSlotDecor("tv", false);
      applyWhiteboxStage();
    } catch (err) {
      console.error("DecorPack GLB load error", err);
    }
  })();
  return decorPackPromise;
}

function ensureHolidayTableLoaded(): Promise<void> {
  if (!renderer) return Promise.resolve();
  if (holidayTablePromise) return holidayTablePromise;
  holidayTablePromise = loader
    .loadAsync("./assets/x5/X5_Holiday_Table.glb")
    .then((htGltf) => {
      const htRoot = htGltf?.scene;
      if (!htRoot) return;
      // Cleanly spaced right-center position clear of plants (now back-left) and bookshelf
      htRoot.position.set(1.16, 0, -0.56);
      htRoot.rotation.y = -0.22;
      htRoot.scale.setScalar(0.94);
      const dishes: any[] = [];
      let garland: any = null;
      htRoot.traverse((o: any) => {
        if (o.isMesh) {
          o.castShadow = true;
          o.receiveShadow = true;
          const mn = o.material?.name || "";
          if (mn === "HT_Tablecloth" || /cloth/i.test(o.name || "")) {
            o.material.bumpMap = fabricBumpTex;
            o.material.bumpScale = 0.015;
            o.material.roughness = 0.92;
            o.material.needsUpdate = true;
          } else if (mn === "HT_Plate" || /plate/i.test(o.name || "")) {
            o.material.roughness = 0.22;
            o.material.needsUpdate = true;
          }
        }
        if (/^Holiday_Dish_[1-6]$/.test(o.name || "")) {
          const idx = Number(o.name.split("_").pop()) - 1;
          dishes[idx] = o;
        }
        if (o.name === "Holiday_Garland") garland = o;
      });
      scene.add(htRoot);
      kit.holidayTable = { root: htRoot, dishes, garland };
      syncHolidayTableUI();
    })
    .catch((err) => {
      console.error("HolidayTable GLB error", err);
    });
  return holidayTablePromise;
}

function maybeHydrateDeferredDecorPacks() {
  const cfg = getCfg();
  const needsRoomKit =
    cfg.shelf === "dresser" ||
    cfg.shelf === "wardrobe_rack" ||
    (cfg.decor && cfg.decor !== "none");
  const needsDecorPack =
    appState.x5?.activeApartment === "whitebox_jk" ||
    (cfg.tv && cfg.tv !== "none");
  if (needsRoomKit) void ensureRoomKitLoaded();
  if (needsDecorPack) void ensureDecorPackLoaded();
}

// Procedural hero furniture (curtains, chandelier, lamp, pouf, table, rug) builds instantly on applyAllApartmentDecor!
kit.tvs = {};

const shelfWrap = new THREE.Group();
shelfWrap.position.set(2.78, 0, -2.08);
shelfWrap.rotation.y = -0.36;
slots.shelf.add(shelfWrap);
kit.shelfWrap = shelfWrap;

window.__x5RoomLoaded = !renderer;
if (renderer) Promise.allSettled([
  loader.loadAsync("./assets/x5/X5_Sofa.glb"),
  loader.loadAsync("./assets/x5/X5_Bookshelf.glb"),
]).then((results) => {
  const [sofaRes, shelfRes] = results;
  const sofaGltf = sofaRes.status === "fulfilled" ? sofaRes.value : null;
  const shelfGltf = shelfRes.status === "fulfilled" ? shelfRes.value : null;
  results.forEach((r, idx) => {
    if (r.status === "rejected") console.error("Room GLB load error idx=" + idx, r.reason);
  });

  const refSofa = sofaGltf?.scene || null;
  if (refSofa) {
    refSofa.traverse((o: any) => { if ((o as any).isMesh) { (o as any).castShadow = true; (o as any).receiveShadow = true; } });
    refSofa.position.set(-2.72, 0, -0.05);
    refSofa.rotation.y = Math.PI / 2 - 0.14;
    slots.sofa.add(refSofa);
    kit.sofa = refSofa;
  }

  const refShelf = shelfGltf?.scene || null;
  if (refShelf) {
    const oakTex = ensureOakVeneerTex();
    refShelf.traverse((o: any) => {
      if ((o as any).isMesh) {
        (o as any).castShadow = false;
        (o as any).receiveShadow = true;
        const mats = Array.isArray((o as any).material) ? (o as any).material : [(o as any).material];
        for (const m of mats) {
          if (m && "transmission" in m && m.transmission > 0) {
            m.transmission = 0;
            m.needsUpdate = true;
          }
          if (m && m.name === "Shelf_Back") {
            m.color.set("#e3d5be");
            m.roughness = 0.85;
            m.needsUpdate = true;
          } else if (m && m.name === "Shelf_Oak") {
            m.map = oakTex;
            m.roughness = 0.48;
            m.needsUpdate = true;
          }
        }
      }
    });
    // P0.2 FIX: Enrich 70%-empty bookshelf with 20 varied books, 2 woven baskets, ceramic vase, mini frame & trailing ivy!
    refShelf.add(enrichBookshelfGroup(refShelf, oakTex));
    shelfWrap.add(refShelf);
    kit.shelfBooks = refShelf;
  }

  applyAllApartmentDecor(false);
  maybeHydrateDeferredDecorPacks();
  window.__x5RoomLoaded = true;
});

// Defer Holiday Table GLB until first user interaction on the 3D scene
if (renderer) {
  renderer.domElement.addEventListener("pointerdown", () => { void ensureHolidayTableLoaded(); }, { once: true });
}

// --- Load X5 3D Mascot with Dynamic Wardrobe Rig ---
const mascotPivot = new THREE.Group();
mascotPivot.position.set(0.0, 0.03, 0.35);
scene.add(mascotPivot);

let mascotMixer: any = null;
let mascotActions = new Map();
let activeRig: any = null;
const mascotCache = new Map();
let mascotLoadToken = 0;
let currentAction: any = null;
let currentActionName = "";
let autoBlendingOut = false;
let petTimer: any = null;
let speechTimer: any = null;
let nextIdleAt = 8.0;
let isWashing = false;

const dirtGroup = new THREE.Group();
const dirtMat = new THREE.MeshBasicMaterial({ color: 0xb09a82, transparent: true, opacity: 0.45 });
const dirtSpecks: any[] = [];
for (let i = 0; i < 16; i++) {
  const s = new THREE.Mesh(new THREE.SphereGeometry(0.012 + (i % 3) * 0.005, 8, 8), dirtMat);
  const ang = (i / 16) * Math.PI * 2;
  s.position.set(Math.cos(ang) * 0.36, 0.25 + (i % 6) * 0.16, Math.sin(ang) * 0.36);
  s.userData = { ang, rad: 0.34 + (i % 4) * 0.07, baseY: 0.25 + (i % 6) * 0.16, speed: 0.45 + (i % 3) * 0.2 };
  dirtGroup.add(s); dirtSpecks.push(s);
}
mascotPivot.add(dirtGroup);

const foamGroup = new THREE.Group();
foamGroup.visible = false;
const foamMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.18, metalness: 0.05, transparent: true, opacity: 0.88 });
const foamBubbles: any[] = [];
for (let i = 0; i < 22; i++) {
  const b = new THREE.Mesh(new THREE.SphereGeometry(0.035 + (i % 4) * 0.015, 14, 14), foamMat);
  const ang = (i / 22) * Math.PI * 2;
  b.position.set(Math.cos(ang) * 0.24, 0.3 + (i % 6) * 0.18, Math.sin(ang) * 0.24);
  b.userData = { ang, rad: 0.22 + (i % 5) * 0.06, baseY: 0.3 + (i % 6) * 0.18, phase: i * 0.45 };
  foamGroup.add(b); foamBubbles.push(b);
}
mascotPivot.add(foamGroup);

// --- 3D Dining Pedestal & Lazy X5_Dishes Tasting Animation ---
const dishesTemplates = new Map();
let dishesPromise: any = null;
function ensureDishesLoaded() {
  if (!renderer) return Promise.resolve(dishesTemplates);
  if (dishesTemplates.size > 0) return Promise.resolve(dishesTemplates);
  if (!dishesPromise) {
    dishesPromise = loader.loadAsync("./assets/x5/X5_Dishes.glb")
      .then((gltf) => {
        for (const ch of [...gltf.scene.children]) {
          if (ch.name?.startsWith("Dish_")) dishesTemplates.set(ch.name, ch);
        }
        return dishesTemplates;
      })
      .catch(() => dishesTemplates);
  }
  return dishesPromise;
}

const eatingGroup = new THREE.Group();
eatingGroup.position.set(0.0, 0.03, 0.84);
eatingGroup.visible = false;
eatingGroup.scale.setScalar(0.55);
scene.add(eatingGroup);

const eatOakMat = new THREE.MeshStandardMaterial({ map: ensureOakVeneerTex(), color: 0xc99662, roughness: 0.45, metalness: 0.05 });
const eatBaseDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.20, 0.032, 24), eatOakMat);
eatBaseDisc.position.y = 0.016;
(eatBaseDisc as any).receiveShadow = true;
eatingGroup.add(eatBaseDisc);
// Turned bistro pedestal stem (LatheGeometry — P2.3)
const stemPts = [
  new THREE.Vector2(0.068, 0.025),
  new THREE.Vector2(0.044, 0.09),
  new THREE.Vector2(0.032, 0.22),
  new THREE.Vector2(0.046, 0.30),
  new THREE.Vector2(0.030, 0.38),
  new THREE.Vector2(0.058, 0.485),
];
const eatStem = new THREE.Mesh(new THREE.LatheGeometry(stemPts, 20), eatOakMat);
(eatStem as any).castShadow = true;
eatingGroup.add(eatStem);
const eatTopPlate = new THREE.Mesh(new THREE.CylinderGeometry(0.245, 0.225, 0.032, 28), eatOakMat);
eatTopPlate.position.y = 0.50;
(eatTopPlate as any).castShadow = true;
(eatTopPlate as any).receiveShadow = true;
eatingGroup.add(eatTopPlate);
// Raised tray rim + X5 green woven placemat under the dish
const eatRim = new THREE.Mesh(new THREE.TorusGeometry(0.236, 0.011, 8, 28), eatOakMat);
eatRim.rotation.x = Math.PI / 2;
eatRim.position.y = 0.52;
const eatPlacemat = new THREE.Mesh(
  new THREE.CylinderGeometry(0.185, 0.185, 0.005, 24),
  new THREE.MeshStandardMaterial({ color: 0x4f8a4b, bumpMap: fabricBumpTex, bumpScale: 0.012, roughness: 0.92 }),
);
eatPlacemat.position.y = 0.517;
eatingGroup.add(eatRim, eatPlacemat);

const dishMount = new THREE.Group();
dishMount.position.set(0, 0.522, 0);
eatingGroup.add(dishMount);

const steamPuffs: any[] = [];
const steamMat = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.28, roughness: 0.85, depthWrite: false });
for (let i = 0; i < 4; i++) {
  const puff = new THREE.Mesh(new THREE.SphereGeometry(0.022 + (i % 2) * 0.008, 10, 10), steamMat);
  puff.position.set((i - 1.5) * 0.035, 0.58 + i * 0.03, 0);
  puff.userData = { baseX: (i - 1.5) * 0.035, phase: i * 1.4 };
  eatingGroup.add(puff);
  steamPuffs.push(puff);
}

const eatingState = {
  active: false,
  t: 0,
  duration: 4.5,
  bitesTaken: 0,
  portionNodes: [] as any[],
  emoji: "🍽",
  title: "Блюдо",
  outcome: "ideal",
  reacted: false,
};

async function startEatingSequence(dishNodeName = "Dish_Syrniki", dishTitle = "Кулинарный шедевр", dishEmoji = "🍽", outcome = "ideal") {
  await ensureDishesLoaded();
  closeDrawer();
  while (dishMount.children.length) dishMount.remove(dishMount.children[0]);
  const safeOutcome = ["ideal", "raw", "burnt", "spoiled"].includes(outcome) ? outcome : "ideal";
  let portionNodes: any[] = [];
  const tmpl = dishesTemplates.get(dishNodeName) || [...dishesTemplates.values()][0];
  const applyMatOutcome = (m: any) => {
    if (!m || safeOutcome === "ideal") return m;
    const c = m.clone();
    if (safeOutcome === "raw") {
      c.color.lerp(new THREE.Color(0xeae6d2), 0.68);
      c.roughness = 0.24;
    } else if (safeOutcome === "burnt") {
      c.color.multiplyScalar(0.13);
      c.roughness = 0.96;
    } else if (safeOutcome === "spoiled") {
      c.color.lerp(new THREE.Color(0x95a86d), 0.58);
      c.roughness = 0.55;
    }
    return c;
  };
  if (tmpl) {
    const clone = tmpl.clone(true);
    clone.scale.set(safeOutcome === "raw" ? 1.06 : 1.05, safeOutcome === "raw" ? 0.72 : 1.05, safeOutcome === "raw" ? 1.06 : 1.05);
    clone.position.set(0, 0, 0);
    clone.traverse((o: any) => {
      if ((o as any).isMesh) {
        (o as any).castShadow = true; (o as any).receiveShadow = true;
        const nm = (o.name || "").toLowerCase();
        if (!nm.includes("plate") && !nm.includes("fork") && !nm.includes("steel")) {
          if (Array.isArray((o as any).material)) {
            (o as any).material = (o as any).material.map((m: any) => /plate|steel/i.test(m?.name || "") ? m : applyMatOutcome(m));
          } else if ((o as any).material && !/plate|steel/i.test((o as any).material.name || "")) {
            (o as any).material = applyMatOutcome((o as any).material);
          }
        }
      }
      if (o.name?.startsWith("Portion_")) portionNodes.push(o);
    });
    portionNodes.forEach((p) => { p.visible = true; p.scale.setScalar(1); });
    dishMount.add(clone);
  } else {
    const fallbackCol = safeOutcome === "burnt" ? 0x262322 : safeOutcome === "raw" ? 0xf1ebd0 : safeOutcome === "spoiled" ? 0x95a86d : 0xfef3c7;
    const fallbackMat = new THREE.MeshStandardMaterial({ color: fallbackCol, roughness: safeOutcome === "burnt" ? 0.95 : 0.4 });
    for (let i = 0; i < 3; i++) {
      const p = new THREE.Mesh(new THREE.SphereGeometry(0.042, 12, 10), fallbackMat);
      p.position.set((i - 1) * 0.06, 0.03, 0);
      dishMount.add(p);
      portionNodes.push(p);
    }
  }
  if (safeOutcome === "burnt") {
    steamMat.color.setHex(0x2f3136);
    steamMat.opacity = 0.65;
  } else if (safeOutcome === "spoiled") {
    steamMat.color.setHex(0x95b864);
    steamMat.opacity = 0.45;
  } else {
    steamMat.color.setHex(0xffffff);
    steamMat.opacity = 0.55;
  }
  for (const p of steamPuffs) p.visible = safeOutcome !== "raw";

  eatingState.active = true;
  eatingState.t = 0;
  eatingState.duration = safeOutcome === "ideal" ? 4.5 : 4.2;
  eatingState.bitesTaken = 0;
  eatingState.portionNodes = portionNodes;
  eatingState.emoji = dishEmoji;
  eatingState.title = dishTitle;
  eatingState.outcome = safeOutcome;
  eatingState.reacted = false;
  eatingGroup.position.set(0.0, 0.03, 0.84);
  eatingGroup.visible = true;
  eatingGroup.scale.setScalar(0.55);
  camPan.target = 0;
  camPan.zoomTarget = -0.78;
  camPan.yOffsetTarget = -0.15;
  resetHeadPose(activeRig);
  playAnim(safeOutcome === "ideal" ? "x5-idle-01" : getBaseIdleName(), 0.25);
  if (safeOutcome === "burnt") showSpeech(`Ой... кажется, подгорело? Попробую кусочек... ${dishEmoji}`, 2400);
  else if (safeOutcome === "raw" || safeOutcome === "spoiled") showSpeech(`Хм, выглядит странновато... попробую осторожно! ${dishEmoji}`, 2400);
  else showSpeech(`Ммм, пробуем «${dishTitle}»! ${dishEmoji}`, 4200);
}
window.__x5DebugEat = startEatingSequence;
window.__x5EatTime = () => (eatingState.active ? eatingState.t : -1);

const IDLE_VARIATIONS = ["x5-idle-02", "x5-idle-03", "x5-idle-04"];
const ONE_SHOT_CLIPS = new Set(["x5-greet", "x5-celebrate", "x5-wash-sparkle", "x5-react-wave", "x5-react-jump", "x5-admire-room", "x5-twirl-outfit", "x5-idle-02", "x5-idle-03", "x5-idle-04"]);
const PINGPONG_CLIPS = new Set(["x5-wash-lather"]);

function mascotDisplayName() { return appState.gender === "female" ? "Пятюша" : "Пятёрик"; }
function mascotDativeName() { return appState.gender === "female" ? "Пятюше" : "Пятёрику"; }
function showSpeech(text: any, ms = 3200) {
  speechEl.textContent = text;
  speechEl.classList.add("show");
  if (speechTimer) clearTimeout(speechTimer);
  speechTimer = setTimeout(() => speechEl.classList.remove("show"), ms);
}
function spawnParticles(icons = ["💚", "✨"], count = 5) {
  scene.updateMatrixWorld(true);
  const headWorld = new THREE.Vector3();
  if (activeRig?.headMount) {
    activeRig.headMount.getWorldPosition(headWorld);
    headWorld.y += 0.28;
  } else {
    mascotPivot.getWorldPosition(headWorld);
    headWorld.y += 1.05;
  }
  const anchor = projectWorldPointToScreen(headWorld, camera);
  for (let i = 0; i < count; i++) {
    const el = document.createElement("div");
    el.className = "float-heart";
    el.textContent = icons[i % icons.length];
    el.style.left = `${Math.round(anchor.x + (Math.random() - 0.5) * 74)}px`;
    el.style.top = `${Math.round(anchor.y + (Math.random() - 0.5) * 34)}px`;
    el.style.animationDelay = `${i * 0.1}s`;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 1650);
  }
}

function getBaseIdleName() {
  return (appState.x5?.cleanliness ?? 100) < 55 || (appState.x5?.satiety ?? 68) < 35 ? "x5-sad" : "x5-idle-01";
}
function playAnim(name: any, fadeSec = 0.55) {
  if (!mascotActions.size) return;
  const resolvedName = mascotActions.has(name) ? name : (mascotActions.has("x5-idle-01") ? "x5-idle-01" : mascotActions.keys().next().value);
  const target = mascotActions.get(resolvedName);
  if (!target) return;
  const isOneShot = ONE_SHOT_CLIPS.has(resolvedName);
  if (currentAction === target && target.isRunning() && !isOneShot) return;
  if (isOneShot) { target.setLoop(THREE.LoopOnce, 1); target.clampWhenFinished = true; }
  else if (PINGPONG_CLIPS.has(resolvedName)) { target.setLoop(THREE.LoopPingPong, Infinity); target.clampWhenFinished = false; }
  else { target.setLoop(THREE.LoopRepeat, Infinity); target.clampWhenFinished = false; }
  const speed = resolvedName === "x5-idle-01" || resolvedName === "x5-sad" ? 0.88 : PINGPONG_CLIPS.has(resolvedName) ? 0.85 : 0.92;
  target.reset().setEffectiveTimeScale(speed).setEffectiveWeight(1).play();
  if (currentAction && currentAction !== target) currentAction.crossFadeTo(target, fadeSec, false);
  else target.fadeIn(Math.min(0.4, fadeSec));
  currentAction = target; currentActionName = resolvedName; autoBlendingOut = false;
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

  await applyWardrobeToRig(entry.rig, appState.x5?.wardrobe?.equipped);
  if (token !== mascotLoadToken) return;

  for (let i = mascotPivot.children.length - 1; i >= 0; i--) {
    const ch = mascotPivot.children[i];
    if (ch !== dirtGroup && ch !== foamGroup) mascotPivot.remove(ch);
  }
  currentAction = null;
  activeRig = entry.rig;
  mascotMixer = entry.mixer;
  mascotActions.clear();
  for (const [k, v] of entry.actions) { v.stop(); mascotActions.set(k, v); }
  mascotPivot.add(activeRig.wrapper);
  mascotPivot.scale.setScalar(1.04);

  playAnim(getBaseIdleName(), 0.25);
}

// --- UI Rendering (Wardrobe, 12-Category Decor & Whitebox JK Progression) ---
let shell: any = null;

function syncRoomUI() {
  const x5 = appState.x5 || {};
  const clean = Math.round(x5.cleanliness ?? 100);
  const sat = Math.max(0, Math.min(100, Math.round(x5.satiety ?? 68)));
  const isDirty = clean < 55;
  const isStarving = sat < 30;
  const isHungry = sat < 55 && !isStarving;
  statCleanVal.textContent = `${clean}%`;
  statCleanDot.classList.toggle("warn", isDirty);
  statSatietyVal.textContent = `${sat}%`;
  if (statSatietyDot) {
    statSatietyDot.classList.toggle("hungry", isHungry);
    statSatietyDot.classList.toggle("starving", isStarving);
  }
  if (statSatietyFill) {
    statSatietyFill.style.width = `${sat}%`;
    statSatietyFill.classList.toggle("hungry", isHungry);
    statSatietyFill.classList.toggle("starving", isStarving);
  }
  if (edgeFeedVal) edgeFeedVal.textContent = `${sat}%`;
  if (edgeFeedFill) edgeFeedFill.style.width = `${sat}%`;
  if (edgeFeedTab) {
    edgeFeedTab.classList.toggle("is-hungry", isHungry);
    edgeFeedTab.classList.toggle("is-starving", isStarving);
    edgeFeedTab.setAttribute(
      "title",
      isStarving
        ? `Пятёрик очень голодный (${sat}%) — нажмите, чтобы покормить`
        : isHungry
          ? `Пятёрик проголодался (${sat}%) — нажмите, чтобы покормить`
          : `Покормить Пятёрика · сытость ${sat}%`,
    );
  }
  const feedQuickBtn = byId("btn-open-kitchen");
  if (feedQuickBtn) {
    feedQuickBtn.classList.toggle("is-hungry", isHungry);
    feedQuickBtn.classList.toggle("is-starving", isStarving);
  }
  if (cookSatietyBadge) {
    cookSatietyBadge.textContent = `Сытость: ${sat}%`;
    cookSatietyBadge.classList.toggle("is-hungry", isHungry);
    cookSatietyBadge.classList.toggle("is-starving", isStarving);
  }
  if (sat >= 55) hungerWarned = false;
  dirtGroup.visible = isDirty && !isWashing;
  byId("btn-wash-room")?.classList.toggle("needs-wash", isDirty);

  const activeId = x5.activeApartment || "studio";
  const cfgNow = getCfg();
  const tInfo = window.__x5TimeInfo;
  const clockTag = (cfgNow.lighting || "auto") === "auto" && tInfo ? ` · ${tInfo.formattedTime}` : "";
  statAptName.textContent = (activeId === "whitebox_jk" ? "Whitebox ЖК" : "Студия") + clockTag;

  byId("mode-wardrobe").classList.toggle("active", drawerMode === "wardrobe");
  byId("mode-decor").classList.toggle("active", drawerMode === "decor");
  wardrobeCharBar.style.display = drawerMode === "wardrobe" ? "flex" : "none";
  byId("dw-male").classList.toggle("active", appState.gender !== "female");
  byId("dw-female").classList.toggle("active", appState.gender === "female");

  const aptStudioBtn = byId("apt-studio");
  const aptWbBtn = byId("apt-whitebox");
  const wbApt = x5.apartments?.whitebox_jk;
  const studioComp = x5.studioCompletion || { doneCount: 6, total: 12, pct: 50, complete: false };
  const activeComp = x5.activeCompletion || studioComp;

  aptStudioBtn.classList.toggle("active", activeId === "studio");
  aptWbBtn.classList.toggle("active", activeId === "whitebox_jk");
  aptWbBtn.textContent = wbApt?.unlocked ? "Whitebox ЖК" : "🔒 Whitebox ЖК";
  aptWbBtn.title = wbApt?.unlocked
    ? "Новая пустая квартира"
    : studioComp.complete
      ? "Студия обустроена — можно купить новую квартиру"
      : `Откроется, когда студия будет обустроена на ${studioComp.total}/${studioComp.total} (сейчас ${studioComp.doneCount}/${studioComp.total})`;

  const activePct = activeComp.pct ?? activeComp.percent ?? 0;
  byId("apt-prog-text").textContent = `${activeComp.doneCount}/${activeComp.total}`;
  byId("apt-prog-fill").style.width = `${activePct}%`;

  const buyWbBtn = byId("btn-buy-whitebox");
  buyWbBtn.style.display = !wbApt?.unlocked && studioComp.complete ? "inline-flex" : "none";

  syncHolidayTableUI();
  renderDrawerItems();
  requestAnimationFrame(() => {
    modePill.update(true);
    aptPill.update(true);
    dwGenderPill.update(true);
    catTabsPill.update(true);
  });
}

function renderDrawerItems() {
  const x5 = appState.x5 || {};
  catTabsEl.querySelectorAll(".cat-tab").forEach((n: any) => n.remove());
  variantsEl.innerHTML = "";

  if (drawerMode === "wardrobe") {
    if (colorSwatchesBar) colorSwatchesBar.style.display = "none";
    const eq = x5.wardrobe?.equipped || {};
    const owned = new Set(x5.wardrobe?.owned || []);

    WARDROBE_CATALOG.forEach((cat) => {
      const b = document.createElement("button");
      b.className = "cat-tab" + (cat.key === activeWardrobeCat ? " active" : "");
      b.textContent = cat.label;
      b.onclick = () => { activeWardrobeCat = cat.key; renderDrawerItems(); };
      catTabsEl.appendChild(b);
    });

    const cur = WARDROBE_CATALOG.find((c) => c.key === activeWardrobeCat) || WARDROBE_CATALOG[0];
    cur.items.forEach((item) => {
      const isEquipped = eq[cur.key] === item.id;
      const isOwned = owned.has(item.id) || (item.price || 0) === 0;
      const card = document.createElement("button");
      card.className = "var-card" + (isEquipped ? " selected" : "");
      const badge = isEquipped
        ? `<span class="var-price eq">Надето</span>`
        : isOwned
          ? `<span class="var-price">${item.price === 0 && item.id.includes("none") ? "Снять" : "Надеть"}</span>`
          : `<span class="var-price buy">Купить · ${item.price} ★</span>`;
      card.innerHTML = `<span class="swatch" style="background:${item.color}"></span><span>${item.name}</span>${badge}`;
      card.onclick = async () => {
        const endpoint = isOwned ? "/x5/wardrobe/equip" : "/x5/wardrobe/buy";
        const res = await shell.postAction(endpoint, { category: cur.key, itemId: item.id });
        if (!res?.success && res?.error) { showSpeech(res.error, 2600); return; }
        if (activeRig) await applyWardrobeToRig(activeRig, appState.x5.wardrobe.equipped);
        playAnim("x5-twirl-outfit");
        mascotPivot.userData.jumpT = 0.01;
        showSpeech(isOwned ? `Примеряем: ${item.name}! ✨` : `Куплено в гардероб: ${item.name}! 🛍`, 2400);
      };
      variantsEl.appendChild(card);
    });
    catTabsPill.update(true);
    catTabsEl.querySelector(".cat-tab.active")?.scrollIntoView({ inline: "nearest", block: "nearest", behavior: "smooth" });
    requestAnimationFrame(updateCatArrows);
    return;
  }

  // Decor mode (Slot -> Models -> Free Color Swatches)
  const apt = getCurrentApt();
  const aptId = apt.id || "studio";
  const cfg = apt.cfg || {};
  const modelColors = apt.modelColors || {};

  DECOR_CATALOG.forEach((cat) => {
    const b = document.createElement("button");
    b.className = "cat-tab" + (cat.key === activeDecorCat ? " active" : "");
    b.textContent = cat.label;
    b.onclick = () => { activeDecorCat = cat.key; renderDrawerItems(); focusCameraOnCategory(cat.key); };
    catTabsEl.appendChild(b);
  });
  catTabsPill.update(true);
  catTabsEl.querySelector(".cat-tab.active")?.scrollIntoView({ inline: "nearest", block: "nearest", behavior: "smooth" });
  requestAnimationFrame(updateCatArrows);

  const cur = DECOR_CATALOG.find((c) => c.key === activeDecorCat) || DECOR_CATALOG[0];
  const equippedRaw = cfg[cur.key] || "none";
  const equippedResolved = resolveDecorSelection(cur.key, equippedRaw, apt.colors?.[cur.key]);
  const equippedModelId = equippedResolved?.modelId || equippedRaw;

  cur.items.forEach((item) => {
    if (item.whiteboxOnly && aptId !== "whitebox_jk") return;
    const isEquipped = equippedModelId === item.id;
    const price = getDecorPrice(aptId, cur.key, item.id);
    const isOwned = isDecorModelOwned(apt, aptId, cur.key, item.id);
    const savedColId = isEquipped ? apt.colors?.[cur.key] : modelColors[`${cur.key}:${item.id}`];
    const activeColOpt = getDecorColorOption(cur.key, item.id, savedColId);
    const displayColor = activeColOpt?.color || item.color;

    const card = document.createElement("button");
    card.type = "button";
    card.className = "var-card" + (isEquipped ? " selected" : "");
    card.dataset.modelId = item.id;
    const badge = isEquipped
      ? `<span class="var-price eq">Стоит</span>`
      : isOwned
        ? `<span class="var-price">${item.id === "none" ? "Убрать" : "Выбрать"}</span>`
        : `<span class="var-price buy">Купить · ${price} ★</span>`;
    const colorHint =
      item.colors && item.colors.length > 1
        ? `<span class="var-colors-hint" title="Доступно цветов: ${item.colors.length}">${item.colors.slice(0, 3).map((c) => `<i style="background:${c.color}"></i>`).join("")}</span>`
        : "";
    card.innerHTML = `<span class="swatch" style="background:${displayColor}"></span><span>${item.name}</span>${colorHint}${badge}`;
    card.onclick = async () => {
      const endpoint = isOwned ? "/x5/decor/equip" : "/x5/decor/buy";
      const res = await shell.postAction(endpoint, { apartmentId: aptId, slot: cur.key, itemId: item.id });
      if (!res?.success && res?.error) { showSpeech(res.error, 2600); return; }
      applySingleSlotDecor(cur.key, true);
      maybeHydrateDeferredDecorPacks();
      playAnim("x5-admire-room");
      mascotPivot.userData.jumpT = 0.01;
      const comp = appState.x5?.studioCompletion;
      if (aptId === "studio" && comp?.complete && !appState.x5?.apartments?.whitebox_jk?.unlocked) {
        showSpeech("🎉 Студия обустроена на 12/12! Открылась покупка новой квартиры Whitebox в ЖК!", 4200);
      } else if (!isOwned && item.colors && item.colors.length > 1) {
        showSpeech(`Куплено: ${item.name}! Все ${item.colors.length} цвета теперь бесплатны ✨`, 2600);
      } else {
        showSpeech(`Обновили интерьер: ${item.name}! ✨`, 2200);
      }
    };
    variantsEl.appendChild(card);
  });

  // Render free circular color swatches row for the currently equipped owned model
  if (colorSwatchesBar) {
    const equippedItem = cur.items.find((i) => i.id === equippedModelId);
    const canColor = Boolean(
      equippedItem &&
      equippedItem.colors &&
      equippedItem.colors.length > 1 &&
      isDecorModelOwned(apt, aptId, cur.key, equippedItem.id),
    );
    if (!canColor || !equippedItem?.colors) {
      colorSwatchesBar.style.display = "none";
      colorSwatchesBar.innerHTML = "";
    } else {
      const activeCol = getDecorColorOption(cur.key, equippedItem.id, apt.colors?.[cur.key]) || equippedItem.colors[0];
      colorSwatchesBar.style.display = "flex";
      colorSwatchesBar.innerHTML = "";

      const meta = document.createElement("span");
      meta.className = "color-swatches-meta";
      meta.innerHTML = `<span>Цвет</span><span class="color-free-pill">бесплатно</span><b>${activeCol.name}</b>`;
      colorSwatchesBar.appendChild(meta);

      const dotsRow = document.createElement("div");
      dotsRow.className = "color-dots-row";
      equippedItem.colors.forEach((col) => {
        const isActive = col.id === activeCol.id;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "color-dot-btn" + (isActive ? " active" : "");
        btn.title = `${col.name} (бесплатно)`;
        btn.setAttribute("aria-label", `Цвет: ${col.name}`);
        btn.setAttribute("aria-pressed", isActive ? "true" : "false");
        btn.dataset.colorId = col.id;
        btn.innerHTML = `<span class="color-dot-fill" style="background:${col.color}"></span>`;
        btn.onclick = async () => {
          if (col.id === activeCol.id) return;
          const res = await shell.postAction("/x5/decor/color", {
            apartmentId: aptId,
            slot: cur.key,
            modelId: equippedItem.id,
            colorId: col.id,
          });
          if (!res?.success && res?.error) { showSpeech(res.error, 2400); return; }
          applySingleSlotDecor(cur.key, true);
          playSfx("click");
        };
        dotsRow.appendChild(btn);
      });
      colorSwatchesBar.appendChild(dotsRow);
    }
  }
}

// Drawer toggle & mode switches
function openDrawer(mode: any) {
  if (mode) drawerMode = mode;
  roomDrawer.classList.add("open");
  if (drawerMode === "decor") {
    void ensureRoomKitLoaded();
    void ensureDecorPackLoaded();
  } else {
    void preloadWardrobeKit(loader);
  }
  syncRoomUI();
  focusCameraOnCategory(drawerMode === "wardrobe" ? "wardrobe" : activeDecorCat);
}
function closeDrawer() {
  roomDrawer.classList.remove("open");
  camPan.target = 0; camPan.zoomTarget = 0; camPan.yOffsetTarget = 0; camPan.vel = 0;
}

byId("mode-wardrobe").onclick = () => openDrawer("wardrobe");
byId("mode-decor").onclick = () => openDrawer("decor");
byId("dw-male").onclick = () => shell?.switchGender("male");
byId("dw-female").onclick = () => shell?.switchGender("female");
byId("dw-undress").onclick = async () => {
  await shell.postAction("/x5/wardrobe/equip", { category: "top", itemId: "top_base" });
  await shell.postAction("/x5/wardrobe/equip", { category: "hat", itemId: "hat_none" });
  await shell.postAction("/x5/wardrobe/equip", { category: "acc", itemId: "acc_none" });
  if (activeRig) await applyWardrobeToRig(activeRig, appState.x5.wardrobe.equipped);
  showSpeech("Сняли верхний слой и аксессуары — базовая футболка!", 2200);
};

byId("apt-studio").onclick = async () => {
  await shell.postAction("/x5/apartment/switch", { apartmentId: "studio" });
  applyAllApartmentDecor(true);
  showSpeech("Переключились в уютную студию X5!", 2200);
};
byId("apt-whitebox").onclick = async () => {
  const wb = appState.x5?.apartments?.whitebox_jk;
  if (wb?.unlocked) {
    await shell.postAction("/x5/apartment/switch", { apartmentId: "whitebox_jk" });
    applyAllApartmentDecor(true);
    showSpeech("Добро пожаловать в новую квартиру ЖК «Зелёный Квартал» · Whitebox!", 3000);
  } else {
    const comp = appState.x5?.studioCompletion || { doneCount: 0, total: 12 };
    if (comp.complete) {
      await byId("btn-buy-whitebox").onclick();
    } else {
      openDrawer("decor");
      showSpeech(`Чтобы открыть Whitebox в новом ЖК, докупи декор в студии (${comp.doneCount}/${comp.total})`, 3600);
    }
  }
};
byId("btn-buy-whitebox").onclick = async () => {
  const res = await shell.postAction("/x5/apartment/buy", { apartmentId: "whitebox_jk" });
  if (!res?.success && res?.error) { showSpeech(res.error, 3000); return; }
  applyAllApartmentDecor(true);
  openDrawer("decor");
  spawnParticles(["🏠", "🔑", "✨"], 8);
  showSpeech("Поздравляем с ключами от Whitebox в новом ЖК! Обустраивай паркет, обои, мебель и свет с нуля!", 4400);
};

// --- Cooking Mini-Game (Interactive Unpacking + Subtle Partial-Defect Inspection) ---
const PACKAGES_DB: Record<string, any> = {
  tvorog_bulge: {
    title: "Творог 5% · пластиковая баночка",
    img: "./assets/x5/food/tray_tvorog_bulge.webp",
    packType: "foil",
    packLabel: "Фольгированная мембрана",
    hx: 43, hy: 22,
    partBtn: "✂️ Снять только верхний слой",
    look: "Сам творог кажется белым, но мембрана припухла и у ободка видны жёлтые капли сыворотки.",
    smell: "Слабокислый дрожжевой оттенок газов брожения.",
    feel: "Плёнка натянута, проступает липкая жидкость по краю.",
    correct: "toss_all",
    explain: "Выбрасываем всю баночку! Хотя зёрна творога выглядят нормально, вздутие и жёлтая сыворотка означают активное брожение и рост бактерий внутри всей массы — термообработка токсины не уберёт.",
  },
  eggs_one_crack: {
    title: "Яйца С0 · картонная коробка 6 шт",
    img: "./assets/x5/food/tray_eggs_one_crack.webp",
    packType: "carton",
    packLabel: "Закрытая картонная ячейка",
    hx: 70, hy: 68,
    partBtn: "✂️ Убрать только 1 треснутое яйцо",
    look: "5 яиц абсолютно ровные и чистые, но на правом нижнем видна тонкая трещинка.",
    smell: "Постороннего тухлого запаха нет.",
    feel: "Скорлупа вокруг сухая, соседние ячейки чистые.",
    correct: "remove_part",
    explain: "Убираем только 1 треснутое яйцо! Через скол внутрь легко проникает Salmonella, но сухие целые яйца в соседних ячейках коробки полностью безопасны.",
  },
  eggs_speckled: {
    title: "Яйца С1 · картонная коробка 6 шт",
    img: "./assets/x5/food/tray_eggs_speckled.webp",
    packType: "carton",
    packLabel: "Закрытая картонная ячейка",
    hx: 27, hy: 35,
    partBtn: "✂️ Отложить 1 яйцо в крапинку",
    look: "На левом верхнем яйце заметны тёмно-коричневые точки, остальные однотонные.",
    smell: "Чистый нейтральный запах скорлупы.",
    feel: "Твёрдая гладкая неповреждённая скорлупа без трещин.",
    correct: "keep_all",
    explain: "Берём все 6 штук! Тёмные веснушки-крапинки — это натуральный кальциевый пигмент курицы. Скорлупа полностью целая, дефекта нет.",
  },
  flour_web: {
    title: "Мука пшеничная · крафт-пакет 1 кг",
    img: "./assets/x5/food/tray_flour_web.webp",
    packType: "paper",
    packLabel: "Заклеенный бумажный пакет",
    hx: 65, hy: 29,
    partBtn: "✂️ Убрать ложкой только комочки",
    look: "95% муки белоснежная, но в правом углу у сгиба заметны серые комочки и тонкая паутинка.",
    smell: "Сырой, слегка затхлый оттенок от сгиба пакета.",
    feel: "В уголке слипшиеся плотные крупинки.",
    correct: "toss_all",
    explain: "Выбрасываем весь пакет! Тонкие нити и комочки — след пищевой моли. Личинки, экскременты и споры плесени легко рассыпаются по всему сыпучему объёму.",
  },
  chicken_spot: {
    title: "Филе куриной грудки · лоток с подложкой",
    img: "./assets/x5/food/tray_chicken_spot.webp",
    packType: "film",
    packLabel: "Пищевая стрейч-плёнка",
    hx: 71, hy: 69,
    partBtn: "✂️ Срезать только 1,5 см с краю",
    look: "Почти всё филе нежно-розовое, но на нижнем правом краю есть небольшое тускло-серое глянцевое пятно.",
    smell: "Лёгкий сладковато-кислый запах у края лотка.",
    feel: "Влажная скользкая плёнка на проблемном участке.",
    correct: "toss_all",
    explain: "Выбрасываем весь лоток! Оба филе лежат на общей влажной подложке — бактерии из испорченного участка уже попали в общий мясной сок по всему лотку. Срезать уголок опасно!",
  },
  mushrooms_peat: {
    title: "Шампиньоны · пластиковый контейнер",
    img: "./assets/x5/food/tray_mushrooms_peat.webp",
    packType: "film",
    packLabel: "Перфорированная плёнка",
    hx: 69, hy: 50,
    partBtn: "✂️ Выкинуть 1 шляпку с крошками",
    look: "Грибы белые и упругие, лишь на одной шляпке справа 3 сухие бурые крупинки.",
    smell: "Свежий чистый лесной аромат шампиньонов.",
    feel: "Крупинки сухие и рассыпчатые, никакой слизи.",
    correct: "keep_all",
    explain: "Берём весь контейнер! Тёмные сухие крупинки — это остатки чистого торфяного грунта, в котором росли грибы. Протираем салфеткой или быстро ополаскиваем.",
  },
  cream_flakes: {
    title: "Сливки 20% · проверка ложкой из пакета",
    img: "./assets/x5/food/tray_cream_flakes.webp",
    packType: "foil",
    packLabel: "Винтовая крышка тетрапака",
    hx: 31, hy: 77,
    partBtn: "✂️ Процедить комочки через сито",
    look: "В целом сливки белые, но на поверхности в ложке видны 3–4 мелких белых хлопка.",
    smell: "Чуть заметная кислинка вместо сладких сливок.",
    feel: "Мелкая зернистая взвесь.",
    correct: "toss_all",
    explain: "Выбрасываем пакет! В жидких молочных продуктах единичные белковые хлопья означают начавшееся скисание во всём объёме — процеживание через сито бактерии не остановит.",
  },
  apples_mold_spot: {
    title: "Яблоки Гала · картонный лоток 4 шт",
    img: "./assets/x5/food/tray_apples_mold_spot.webp",
    packType: "film",
    packLabel: "Защитная плёнка лотка",
    hx: 65, hy: 70,
    partBtn: "✂️ Убрать 1 порченое, взять 3 целых",
    look: "3 яблока гладкие и целые, у 1 справа внизу вмятина и белая пушистая точка.",
    smell: "От проблемного бочка пахнет прелой сыростью.",
    feel: "На 3 яблоках кожица твёрдая, без сколов.",
    correct: "remove_part",
    explain: "Убираем 1 больное яблоко целиком (срезать бочок нельзя — токсин патулин пронизывает весь плод), а 3 неповреждённых соседа с целой кожицей моем и смело берём в шарлотку!",
  },
  cheese_corner_mold: {
    title: "Сыр полутвёрдый · вакуумный лоток",
    img: "./assets/x5/food/tray_cheese_corner_mold.webp",
    packType: "film",
    packLabel: "Вакуумная плёнка",
    hx: 65, hy: 60,
    partBtn: "✂️ Срезать только зелёный уголок",
    look: "Весь брусок аппетитный золотистый, только на правом нижнем углу 1 см зеленоватого пушка.",
    smell: "Затхлый землистый оттенок у уголка.",
    feel: "Мягковатый налёт у края.",
    correct: "toss_all",
    explain: "Выбрасываем весь брусок! У полутвёрдых сыров (в отличие от пармезана) корни бытовой плесени и микотоксины прорастают невидимо глубоко внутрь от края.",
  },
  tomatoes_one_burst: {
    title: "Томаты черри · пластиковый лоток",
    img: "./assets/x5/food/tray_tomatoes_one_burst.webp",
    packType: "film",
    packLabel: "Прозрачная крышка-плёнка",
    hx: 34, hy: 53,
    partBtn: "✂️ Убрать 1 лопнувший, 11 помыть",
    look: "11 помидорок упругие и блестящие, и лишь 1 в левом нижнем углу лопнул с белым пушком.",
    smell: "Свежий томатный аромат, лёгкая кислинка у лопнувшего.",
    feel: "Соседние томаты плотные, с целой блестящей кожицей.",
    correct: "remove_part",
    explain: "Выбрасываем только 1 лопнувший томат! У остальных 11 целая глянцевая кожица не пустила споры внутрь — тщательно промываем их под проточной водой и готовим.",
  },
};

const RECIPES: any[] = [
  {
    id: "syrniki", emoji: "🥞", dishNode: "Dish_Syrniki",
    dishImg: "./assets/x5/food/dish_syrniki.webp",
    rawImg: "./assets/x5/food/dish_syrniki_raw.webp",
    burntImg: "./assets/x5/food/dish_syrniki_burnt.webp",
    title: "Пышные сырники из творога", time: "15 мин · 240 ккал",
    ingredients: ["tvorog", "eggs", "flour"], ingLabels: { tvorog: "Творог 5%", eggs: "Яйца", flour: "Мука" },
    packages: ["tvorog_bulge", "eggs_one_crack", "flour_web"],
    heatTip: "💡 Сырники жарят на среднем огне (~150°C): внутри творог пропаривается, а снаружи не горит.",
    summary: "Отобрали чистые яйца без треснутого, отсеяли вздутый творог и моль в муке — получилось безопасно и вкусно!",
    rawSummary: "Снято слишком рано: внутри осталась сырая творожная масса, сырники бледные и разваливаются.",
    burntSummary: "Сковорода перегрелась: корочка обуглилась и горчит, а внутри творог пересох.",
  },
  {
    id: "pasta-chicken", emoji: "🍝", dishNode: "Dish_Pasta",
    dishImg: "./assets/x5/food/dish_pasta.webp",
    rawImg: "./assets/x5/food/dish_pasta_raw.webp",
    burntImg: "./assets/x5/food/dish_pasta_burnt.webp",
    title: "Паста с курицей и грибами", time: "20 мин · 380 ккал",
    ingredients: ["pasta", "chicken", "mushrooms", "cream"], ingLabels: { pasta: "Паста", chicken: "Филе", mushrooms: "Шампиньоны", cream: "Сливки" },
    packages: ["chicken_spot", "mushrooms_peat", "cream_flakes"],
    heatTip: "💡 Грибы выкладывают в один слой на разогретую сковороду и солят только в конце, чтобы не пустили воду.",
    summary: "Спасли свежие грибы от лишнего выброса (это лишь торф!) и вовремя отсеяли лоток с филе и скисшие сливки.",
    rawSummary: "Слишком слабый жар: соус расслоился, макароны жёсткие, а курица не дожарилась.",
    burntSummary: "Перегрели сковороду: сливочный соус выкипел и пригорел, а филе и грибы обуглились.",
  },
  {
    id: "charlotte", emoji: "🥧", dishNode: "Dish_Charlotte",
    dishImg: "./assets/x5/food/dish_charlotte.webp",
    rawImg: "./assets/x5/food/dish_charlotte_raw.webp",
    burntImg: "./assets/x5/food/dish_charlotte_burnt.webp",
    title: "Воздушная шарлотка", time: "35 мин · 215 ккал",
    ingredients: ["apples", "eggs", "flour"], ingLabels: { apples: "Яблоки Гала", eggs: "Яйца", flour: "Мука" },
    packages: ["apples_mold_spot", "eggs_speckled", "flour_web"],
    heatTip: "💡 Шарлотку пекут при 180°C в зелёной зоне: ниже 150°C бисквит осядет, выше 200°C корочка сгорит.",
    summary: "Оставили целые яблоки и свежее яйцо в крапинку — бисквит поднялся пышно и без риска.",
    rawSummary: "Недопекли в духовке: бисквит осел, а внутри потекло сырое жидкое тесто.",
    burntSummary: "Передержали на сильном жару: верх и края почернели до угольков и пахнут дымом.",
  },
  {
    id: "omelette", emoji: "🍳", dishNode: "Dish_Omelette",
    dishImg: "./assets/x5/food/dish_omelette.webp",
    rawImg: "./assets/x5/food/dish_omelette_raw.webp",
    burntImg: "./assets/x5/food/dish_omelette_burnt.webp",
    title: "Омлет с черри и сыром", time: "8 мин · 260 ккал",
    ingredients: ["eggs", "tomatoes", "cheese"], ingLabels: { eggs: "Яйца", tomatoes: "Черри", cheese: "Сыр" },
    packages: ["cheese_corner_mold", "tomatoes_one_burst", "eggs_speckled"],
    heatTip: "💡 Омлет готовят деликатно (~135°C) и добавляют сыр в зелёной зоне готовности, пока верх чуть влажный.",
    summary: "Убрали сыр с плесенью на углу, отобрали 11 крепких черри и свежие яйца в крапинку!",
    rawSummary: "Сняли слишком рано: на тарелке жидкая сырая яичная масса и нерасплавленный сыр.",
    burntSummary: "Пережарили омлет: он сморщился, подгорел снизу и горчит вместе с обугленными черри.",
  },
];
const EXTRA_RECEIPTS = [
  [{ id: "beetroot", name: "Свёкла мытая", qty: 2, unit: "шт" }, { id: "potato", name: "Картофель", qty: 1, unit: "кг" }],
  [{ id: "avocado", name: "Авокадо Хасс", qty: 2, unit: "шт" }],
];
let receiptCycle = 0;
let activeCooking: any = null;
let heatAnimRaf: any = null;

function stopHeatSlider() {
  if (heatAnimRaf) {
    cancelAnimationFrame(heatAnimRaf);
    heatAnimRaf = null;
  }
}

function ownedPantrySet() { return new Set((appState.x5?.purchasedProducts || []).map((p: any) => p.id)); }
function hasAllIngredients(r: any) { const s = ownedPantrySet(); return r.ingredients.every((id: any) => s.has(id)); }

function renderCookModal() {
  stopHeatSlider();
  const products = appState.x5?.purchasedProducts || [];
  pantryChipsEl.innerHTML = products.map((p: any) => `<span class="pantry-chip">🛒 ${escapeHtml(p.name)}</span>`).join("");
  if (!activeCooking) {
    const owned = ownedPantrySet();
    cookBodyEl.innerHTML = `<div class="recipe-grid">${RECIPES.map((r) => {
      const can = hasAllIngredients(r);
      return `<div class="recipe-card ${can ? "" : "locked"}">
        <img class="recipe-thumb" src="${r.dishImg}" alt="${r.title}" />
        <div class="recipe-name">${r.emoji} ${r.title}</div>
        <div class="recipe-meta">${r.time}</div>
        <div class="recipe-ings">${r.ingredients.map((id: string) => `<span class="${owned.has(id) ? "ing-ok" : "ing-miss"}">${owned.has(id) ? "✓" : "✕"} ${(r.ingLabels as Record<string, string>)[id]}</span>`).join(" · ")}</div>
        <button class="btn-primary" data-cook-id="${r.id}" ${can ? "" : "disabled"}>Готовить с ${mascotDisplayName()}</button>
      </div>`;
    }).join("")}</div>`;
    cookBodyEl.querySelectorAll("[data-cook-id]").forEach((b: any) => {
      b.onclick = () => {
        const recipe = RECIPES.find((r) => r.id === b.dataset.cookId);
        activeCooking = {
          recipe,
          stage: "inspect",
          pkgIdx: 0,
          pkgStates: recipe.packages.map(() => ({ unpacked: false, hotspotInspected: false, decision: null, isCorrect: false })),
          correctPicks: 0,
          inspectionScore: 100,
          timingScore: 100,
          ptsEarned: 35,
        };
        renderCookModal();
      };
    });
    return;
  }

  const { recipe, stage, pkgIdx, pkgStates } = activeCooking;
  if (stage === "done") {
    const outcome = activeCooking.outcome || "ideal";
    const imgSrc = outcome === "burnt"
      ? (recipe.burntImg || recipe.dishImg)
      : (outcome === "raw" || outcome === "spoiled" ? (recipe.rawImg || recipe.dishImg) : recipe.dishImg);
    const badgeCfg = outcome === "ideal"
      ? { cls: "ok", text: "✅ Идеальная прожарка!" }
      : outcome === "burnt"
        ? { cls: "burnt", text: "🔥 Перегрето и подгорело" }
        : outcome === "raw"
          ? { cls: "raw", text: "❄️ Сырое внутри — не дожарили" }
          : { cls: "raw", text: "⚠️ Вкус испорчен плохим отбором" };
    const titleLine = outcome === "ideal"
      ? `Готово: «${recipe.title}» (+${activeCooking.ptsEarned} ★)`
      : outcome === "burnt"
        ? `Подгорело: «${recipe.title}» (+${activeCooking.ptsEarned} ★)`
        : outcome === "raw"
          ? `Недожарено: «${recipe.title}» (+${activeCooking.ptsEarned} ★)`
          : `Неудачное блюдо: «${recipe.title}» (+${activeCooking.ptsEarned} ★)`;
    const summaryTxt = outcome === "burnt"
      ? recipe.burntSummary
      : outcome === "raw"
        ? recipe.rawSummary
        : outcome === "spoiled"
          ? "Попались испорченные продукты при проверке упаковок — такое питомец есть не захочет!"
          : recipe.summary;
    const factCls = outcome === "burnt" ? "danger" : outcome === "ideal" ? "" : "warn";
    const feedBtnText = outcome === "ideal"
      ? `🍽 Подать ${mascotDativeName()}!`
      : outcome === "burnt"
        ? `😖 Дать попробовать ${mascotDativeName()}`
        : `🤢 Дать попробовать ${mascotDativeName()}`;

    cookBodyEl.innerHTML = `<div class="cook-stage x5-view-enter">
      <img class="recipe-thumb" src="${imgSrc}" alt="${recipe.title}" style="height:130px;max-width:240px;margin:0 auto;" />
      <div class="cook-outcome-badge ${badgeCfg.cls}">${badgeCfg.text}</div>
      <div style="font-size:16.5px;font-weight:700;text-align:center;">${titleLine}</div>
      <div style="display:flex;justify-content:center;gap:12px;font-size:12.5px;color:var(--x5-secondary);font-weight:600;">
        <span>🛡 Отбор: ${activeCooking.inspectionScore}%</span>
        <span>🔥 Прожарка: ${activeCooking.timingScore}%</span>
      </div>
      <div class="fact-box ${factCls}">${summaryTxt}</div>
      <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;">
        <button class="btn-primary" id="btn-feed-mascot">${feedBtnText}</button>
        ${outcome !== "ideal" ? `<button class="btn-secondary" id="btn-cook-retry">🔥 Пожарить снова</button>` : ""}
        <button class="btn-secondary" id="btn-cook-another">Другое блюдо</button>
      </div></div>`;
    byId("btn-feed-mascot").onclick = () => {
      const dNode = recipe.dishNode;
      const dTitle = recipe.title;
      const dEmoji = recipe.emoji;
      const dOutcome = outcome;
      activeCooking = null;
      cookModal.classList.remove("open");
      startEatingSequence(dNode, dTitle, dEmoji, dOutcome);
    };
    const retryBtn = byId("btn-cook-retry");
    if (retryBtn) {
      retryBtn.onclick = () => {
        activeCooking.stage = "heat";
        renderCookModal();
      };
    }
    byId("btn-cook-another").onclick = () => { activeCooking = null; renderCookModal(); };
    return;
  }

  if (stage === "inspect") {
    const total = recipe.packages.length;
    const pkgId = recipe.packages[pkgIdx];
    const pkg = PACKAGES_DB[pkgId];
    const ps = pkgStates[pkgIdx];

    cookBodyEl.innerHTML = `<div class="cook-stage unpack-stage">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
        <b>📦 Упаковка ${pkgIdx + 1} из ${total} · ${pkg.title}</b>
        <button class="btn-secondary" id="btn-cook-back">← К рецептам</button>
      </div>
      <div class="cook-progress">
        ${recipe.packages.map((_: any, idx: any) => `<div class="cook-dot ${pkgStates[idx].decision ? "done" : (idx === pkgIdx ? "active" : "")}"></div>`).join("")}
      </div>

      <div class="tray-viewport ${ps.unpacked && !ps.zoomed ? "can-loupe" : ""} ${ps.zoomed ? "zoomed" : ""}" id="tray-viewport" style="--zoom-x:${pkg.hx}%;--zoom-y:${pkg.hy}%;">
        <img class="tray-photo" src="${pkg.img}" alt="${pkg.title}" />
        <div class="tray-loupe" id="tray-loupe" aria-hidden="true"></div>
        ${ps.unpacked ? `
          <button type="button" class="defect-hotspot ${ps.hotspotInspected ? "checked" : ""}" id="btn-defect-hotspot" style="left:${pkg.hx}%;top:${pkg.hy}%;" title="${ps.zoomed ? "Вернуть общий вид 1×" : "Приблизить участок 2.4×"}">
            ${ps.hotspotInspected ? "" : "🔍"}
          </button>
          <button type="button" class="tray-zoom-toggle" id="btn-toggle-tray-zoom">
            ${ps.zoomed ? "🔍 1× весь лоток" : "🔍 2.4× приблизить"}
          </button>
        ` : ""}
        <div class="pack-overlay pack-${pkg.packType} ${ps.unpacked ? "peeled" : ""}" id="pack-overlay">
          <div class="pack-sticker">
            <b>${pkg.title}</b>
            <span>✋ Нажми, чтобы снять: ${pkg.packLabel}</span>
          </div>
        </div>
      </div>

      ${!ps.unpacked ? `
        <div style="display:flex;justify-content:center;">
          <button type="button" class="btn-primary" id="btn-peel-pack">✋ Снять упаковку (${pkg.packLabel})</button>
        </div>
      ` : !ps.hotspotInspected ? `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;background:#fff;padding:10px 12px;border-radius:12px;border:1px solid var(--x5-rule);">
          <span style="font-size:12px;color:var(--x5-secondary);">Водите <b>🔍 лупой 2.8×</b> по лотку или нажмите на пульсирующую точку, чтобы приблизить подозрительный участок в 2.4×!</span>
          <button type="button" class="btn-secondary" id="btn-inspect-spot">🔍 Приблизить 2.4×</button>
        </div>
      ` : `
        <div class="hotspot-clues-box">
          <div><b>👁 Вблизи (2.4×)</b>${pkg.look}</div>
          <div><b>👃 Запах</b>${pkg.smell}</div>
          <div><b>✋ На ощупь</b>${pkg.feel}</div>
        </div>
      `}

      <div class="decision-row">
        <button type="button" class="decision-btn ${ps.decision === "keep_all" ? (pkg.correct === "keep_all" ? "chosen-ok" : "chosen-bad") : (ps.decision && pkg.correct === "keep_all" ? "chosen-ok" : "")}" data-dec="keep_all" ${!ps.hotspotInspected || ps.decision ? "disabled" : ""}>
          🍳 Берём всё<br/><span style="font-weight:500;font-size:11px;color:var(--x5-secondary);">продукт нормальный</span>
        </button>
        <button type="button" class="decision-btn ${ps.decision === "remove_part" ? (pkg.correct === "remove_part" ? "chosen-ok" : "chosen-bad") : (ps.decision && pkg.correct === "remove_part" ? "chosen-ok" : "")}" data-dec="remove_part" ${!ps.hotspotInspected || ps.decision ? "disabled" : ""}>
          ${pkg.partBtn}<br/><span style="font-weight:500;font-size:11px;color:var(--x5-secondary);">остальное оставляем</span>
        </button>
        <button type="button" class="decision-btn ${ps.decision === "toss_all" ? (pkg.correct === "toss_all" ? "chosen-ok" : "chosen-bad") : (ps.decision && pkg.correct === "toss_all" ? "chosen-ok" : "")}" data-dec="toss_all" ${!ps.hotspotInspected || ps.decision ? "disabled" : ""}>
          🗑 Выбросить всё<br/><span style="font-weight:500;font-size:11px;color:var(--x5-secondary);">всю упаковку/лоток</span>
        </button>
      </div>

      ${ps.decision ? `
        <div class="verdict-banner ${ps.isCorrect ? "ok" : "warn"}">
          <div><b>${ps.isCorrect ? "✅ Верное решение!" : "⚠️ Не совсем так:"}</b> ${pkg.explain}</div>
          <div style="display:flex;justify-content:flex-end;">
            ${pkgIdx + 1 < total
              ? `<button type="button" class="btn-primary" id="btn-next-pkg">Следующая упаковка →</button>`
              : `<button type="button" class="btn-primary" id="btn-to-heat">🔥 Перейти к жарке →</button>`
            }
          </div>
        </div>
      ` : ""}
    </div>`;

    byId("btn-cook-back").onclick = () => { activeCooking = null; renderCookModal(); };

    const doUnpack = () => {
      if (ps.unpacked) return;
      const ov = byId("pack-overlay");
      if (ov) ov.classList.add("peeled");
      setTimeout(() => { ps.unpacked = true; renderCookModal(); }, 280);
    };
    const ovEl = byId("pack-overlay");
    const peelBtn = byId("btn-peel-pack");
    if (ovEl && !ps.unpacked) ovEl.onclick = doUnpack;
    if (peelBtn) peelBtn.onclick = doUnpack;

    const doInspect = () => {
      ps.hotspotInspected = true;
      ps.zoomed = true;
      renderCookModal();
    };
    const toggleZoom = () => {
      ps.hotspotInspected = true;
      ps.zoomed = !ps.zoomed;
      renderCookModal();
    };
    const hsBtn = byId("btn-defect-hotspot");
    const inspBtn = byId("btn-inspect-spot");
    const zoomBtn = byId("btn-toggle-tray-zoom");
    if (hsBtn) hsBtn.onclick = ps.hotspotInspected ? toggleZoom : doInspect;
    if (inspBtn) inspBtn.onclick = doInspect;
    if (zoomBtn) zoomBtn.onclick = toggleZoom;

    const vpEl = byId("tray-viewport");
    const loupeEl = byId("tray-loupe");
    if (vpEl && loupeEl && ps.unpacked && !ps.zoomed) {
      const LOUPE_ZOOM = 2.8;
      const LOUPE_HALF = 66;
      const updateLoupe = (ev: PointerEvent) => {
        const rect = vpEl.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        const rx = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
        const ry = Math.max(0, Math.min(1, (ev.clientY - rect.top) / rect.height));
        const zoomW = rect.width * LOUPE_ZOOM;
        const zoomH = rect.height * LOUPE_ZOOM;
        loupeEl.style.left = `${(rx * 100).toFixed(2)}%`;
        loupeEl.style.top = `${(ry * 100).toFixed(2)}%`;
        loupeEl.style.backgroundImage = `url("${pkg.img}")`;
        loupeEl.style.backgroundSize = `${zoomW.toFixed(1)}px ${zoomH.toFixed(1)}px`;
        loupeEl.style.backgroundPosition = `${(-(rx * zoomW - LOUPE_HALF)).toFixed(1)}px ${(-(ry * zoomH - LOUPE_HALF)).toFixed(1)}px`;
        loupeEl.classList.add("active");
      };
      vpEl.onpointermove = updateLoupe;
      vpEl.onpointerdown = updateLoupe;
      vpEl.onpointerleave = () => loupeEl.classList.remove("active");
    }

    cookBodyEl.querySelectorAll("[data-dec]").forEach((btn: any) => {
      btn.onclick = () => {
        if (!ps.hotspotInspected || ps.decision) return;
        ps.decision = btn.dataset.dec;
        ps.isCorrect = ps.decision === pkg.correct;
        const okCount = pkgStates.filter((s: any) => s.isCorrect).length;
        activeCooking.correctPicks = okCount;
        activeCooking.inspectionScore = Math.round((okCount / total) * 100);
        renderCookModal();
      };
    });

    const nextPkgBtn = byId("btn-next-pkg");
    if (nextPkgBtn) {
      nextPkgBtn.onclick = () => {
        activeCooking.pkgIdx += 1;
        renderCookModal();
      };
    }
    const toHeatBtn = byId("btn-to-heat");
    if (toHeatBtn) {
      toHeatBtn.onclick = () => {
        activeCooking.stage = "heat";
        renderCookModal();
      };
    }
    return;
  }

  // Stage 2: Interactive Heat & Timing Gauge
  cookBodyEl.innerHTML = `<div class="cook-stage">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
      <b>🔥 Шаг 2 · Контроль жара · ${recipe.emoji} ${recipe.title}</b>
      <button class="btn-secondary" id="btn-cook-back">← К рецептам</button>
    </div>
    <div class="fact-box">${recipe.heatTip}</div>
    <div class="heat-live-pill ideal" id="heat-live-status">★ Идеальная температура — снимай!</div>
    <div class="heat-gauge-wrap">
      <div style="display:flex;justify-content:space-between;font-size:12px;font-weight:600;color:var(--x5-secondary);">
        <span>❄️ Сыро</span>
        <span style="color:#16a34a;">★ Идеальная температура</span>
        <span>🔥 Пригорает</span>
      </div>
      <div class="heat-bar">
        <div class="heat-sweet-zone"></div>
        <div class="heat-cursor" id="cook-heat-cursor" style="left:50%"></div>
      </div>
    </div>
    <div style="display:flex;justify-content:center;">
      <button class="btn-primary" id="btn-heat-stop">🍽 Снять с огня!</button>
    </div>
  </div>`;
  byId("btn-cook-back").onclick = () => { activeCooking = null; renderCookModal(); };

  const cursorEl = byId("cook-heat-cursor");
  const statusEl = byId("heat-live-status");
  let curPos = 50;
  const startTime = performance.now();
  function syncHeatIndicator(pos: any) {
    if (cursorEl) cursorEl.style.left = `${pos.toFixed(1)}%`;
    if (!statusEl) return;
    if (pos < 42) {
      statusEl.className = "heat-live-pill raw";
      statusEl.textContent = "❄️ Сыро — ещё не пропеклось!";
    } else if (pos > 64) {
      statusEl.className = "heat-live-pill burnt";
      statusEl.textContent = "🔥 Пригорает — слишком жарко!";
    } else {
      statusEl.className = "heat-live-pill ideal";
      statusEl.textContent = "★ Идеальная температура — жми!";
    }
  }
  function stepHeat(now: any) {
    if (!activeCooking || activeCooking.stage !== "heat" || !cookModal.classList.contains("open")) {
      heatAnimRaf = null;
      return;
    }
    const t = (now - startTime) * 0.0028;
    curPos = typeof window.__x5ForceHeatPos === "number" ? window.__x5ForceHeatPos : (50 + Math.sin(t) * 43);
    syncHeatIndicator(curPos);
    heatAnimRaf = requestAnimationFrame(stepHeat);
  }
  heatAnimRaf = requestAnimationFrame(stepHeat);

  byId("btn-heat-stop").onclick = async () => {
    stopHeatSlider();
    const finalPos = typeof window.__x5ForceHeatPos === "number" ? window.__x5ForceHeatPos : curPos;
    const heatOutcome = finalPos < 42 ? "raw" : (finalPos > 64 ? "burnt" : "ideal");
    const timingScore = heatOutcome === "ideal"
      ? Math.round(100 - Math.abs(finalPos - 53) * 1.4)
      : heatOutcome === "raw"
        ? Math.max(5, Math.round((finalPos / 42) * 45))
        : Math.max(5, Math.round(((100 - finalPos) / 36) * 45));
    const outcome = heatOutcome !== "ideal"
      ? heatOutcome
      : (activeCooking.inspectionScore < 50 ? "spoiled" : "ideal");
    const quality = outcome === "ideal"
      ? Math.round((activeCooking.inspectionScore * 0.6) + (timingScore * 0.4))
      : Math.min(42, Math.round((activeCooking.inspectionScore * 0.4) + (timingScore * 0.6)));
    const res = await shell.postAction("/x5/cook", {
      recipeId: recipe.id,
      title: recipe.title,
      inspectionScore: activeCooking.inspectionScore,
      timingScore,
      quality,
      outcome,
    });
    if (!res?.success) {
      playSfx("error");
      showSpeech(res?.error || "Не удалось сохранить блюдо — попробуйте ещё раз", 3200);
      renderCookModal();
      return;
    }
    activeCooking.heatOutcome = heatOutcome;
    activeCooking.outcome = outcome;
    activeCooking.timingScore = timingScore;
    activeCooking.ptsEarned = Number(res.data?.ptsEarned ?? 0);
    activeCooking.stage = "done";
    playAnim(outcome === "ideal" ? "x5-celebrate" : "x5-sad");
    if (outcome === "burnt") spawnParticles(["🔥", "💨", "😖"], 6);
    else if (outcome === "raw" || outcome === "spoiled") spawnParticles(["❄️", "🤢"], 6);
    else spawnParticles([recipe.emoji, "✨"], 6);
    renderCookModal();
  };
}

cookClose.onclick = () => { stopHeatSlider(); cookModal.classList.remove("open"); };
btnScanReceipt.onclick = async () => {
  const batch = EXTRA_RECEIPTS[receiptCycle++ % EXTRA_RECEIPTS.length];
  await shell.postAction("/x5/receipt", { items: batch });
  renderCookModal();
};

// --- Washing & Petting ---
async function washMascot() {
  if (isWashing) return;
  isWashing = true;
  dirtGroup.visible = false; foamGroup.visible = true;
  playAnim("x5-wash-lather"); spawnParticles(["🫧", "🧼"], 7);
  showSpeech("Умываемся! Мягкая пенка 🫧", 2400);
  await shell.postAction("/x5/wash", { dirty: false });
  setTimeout(() => {
    foamGroup.visible = false; isWashing = false;
    syncRoomUI(); playAnim("x5-wash-sparkle"); mascotPivot.userData.jumpT = 0.01;
    showSpeech("Свежо и чисто! +15 ★ ✨", 3000);
    if (petTimer) clearTimeout(petTimer);
    petTimer = setTimeout(() => playAnim("x5-idle-01"), 2400);
  }, 2200);
}

let hungerWarned = false;
async function runHungerTick(burn = 0) {
  if (burn === 0 && (document.hidden || eatingState.active || cookModal.classList.contains("open"))) return;
  try {
    const res = await apiClient.post<any>("/x5/hunger-tick", burn > 0 ? { burn } : {});
    if (res?.success && res.data?.x5) {
      appState.x5 = res.data.x5;
      syncRoomUI();
      const sat = Math.round(appState.x5?.satiety ?? 68);
      if (sat < 35 && !hungerWarned && !eatingState.active && !cookModal.classList.contains("open")) {
        hungerWarned = true;
        playAnim("x5-sad", 0.45);
        showSpeech("Животик урчит! Покорми меня — вилка и нож слева", 3400);
      }
    }
  } catch {
    // Non-critical live decay tick
  }
}

function interactMascot() {
  if (isWashing) return;
  if ((appState.x5?.cleanliness ?? 100) < 55) { washMascot(); return; }
  const sat = Math.round(appState.x5?.satiety ?? 68);
  playAnim("x5-react-jump", 0.18);
  mascotPivot.userData.jumpT = 0.01;
  playSfx("jump");
  spawnParticles(["+"], 4);
  if (sat < 30) {
    showSpeech(`Я очень проголодался (${sat}%) — нажми на вилку и нож слева!`, 3400);
  } else {
    showSpeech(`Привет! Я ${mascotDisplayName()} — помогаем городу ${appState.x5?.supportedCity?.name || "Казань"}!`, 3200);
    void runHungerTick(2);
  }
  if (petTimer) clearTimeout(petTimer);
  petTimer = setTimeout(() => playAnim(getBaseIdleName()), 2400);
}

const raycaster = new THREE.Raycaster();
const clickNdc = new THREE.Vector2();
if (renderer) {
  renderer.domElement.addEventListener("pointerdown", (e) => {
    clickNdc.x = (e.clientX / window.innerWidth) * 2 - 1;
    clickNdc.y = -(e.clientY / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(clickNdc, camera);
    const hits = raycaster.intersectObjects(mascotPivot.children, true).filter((h) => h.object.visible);
    if (hits.length > 0) interactMascot();
  });
}

// --- Start Render Loop Immediately (First Frame Painted Before Network/GLB Await!) ---
const clock = new THREE.Clock();
function animate() {
  requestAnimationFrame(animate);
  if (document.hidden || document.querySelector(".modal-backdrop.open")) { clock.getDelta(); return; }
  const dt = Math.min(clock.getDelta(), 0.10);
  const elapsed = clock.elapsedTime;
  if (mascotMixer) mascotMixer.update(dt);

  if (dirtGroup.visible) {
    for (const s of dirtSpecks) {
      const a = s.userData.ang + elapsed * s.userData.speed;
      s.position.set(Math.cos(a) * s.userData.rad, s.userData.baseY + Math.sin(elapsed * 2.2 + s.userData.ang) * 0.04, Math.sin(a) * s.userData.rad);
    }
  }
  if (foamGroup.visible) {
    for (const b of foamBubbles) {
      const a = b.userData.ang + elapsed * 1.6;
      b.position.set(Math.cos(a) * b.userData.rad, 0.25 + ((b.userData.baseY + elapsed * 0.55) % 1.15), Math.sin(a) * b.userData.rad);
      b.scale.setScalar(0.75 + Math.sin(elapsed * 5 + b.userData.phase) * 0.25);
    }
  }

  const popTargets = [
    kit.sofa,
    kit.altSofa,
    kit.poufActive,
    kit.tableActive,
    kit.lampActive,
    kit.curtainsActive,
    kit.chandelierActive,
    kit.shelfWrap,
    kit.plantMonstera,
    kit.plantFicus,
    kit.basket,
    slots.rug.children[0],
  ];
  Object.values(kit.tvs || {}).forEach((o) => popTargets.push(o));
  for (const obj of popTargets) {
    if (obj && obj.userData.popT > 0) {
      obj.userData.popT += dt * 4.8;
      if (obj.userData.popT >= 1) { obj.userData.popT = 0; obj.scale.setScalar(1); }
      else obj.scale.setScalar(Math.min(1.06, 0.88 + Math.sin(obj.userData.popT * Math.PI) * 0.16 + obj.userData.popT * 0.12));
    }
  }
  if (kit.tvVinyl && kit.tvs?.tv_retro?.visible) {
    kit.tvVinyl.rotation.y += dt * 0.45;
  }

  if (mascotPivot.userData.jumpT > 0) {
    mascotPivot.userData.jumpT += dt * 2.6;
    if (mascotPivot.userData.jumpT >= 1) { mascotPivot.userData.jumpT = 0; mascotPivot.position.y = 0.03; }
    else mascotPivot.position.y = 0.03 + Math.sin(mascotPivot.userData.jumpT * Math.PI) * 0.35;
  }

  if (fairyGroup.visible) bulbMat.emissiveIntensity = 2.8 + Math.sin(elapsed * 3.0) * 0.5;

  if (currentAction && ONE_SHOT_CLIPS.has(currentActionName) && !autoBlendingOut && !isWashing) {
    const dur = currentAction.getClip()?.duration || 1.5;
    if (currentAction.time >= Math.max(0.2, dur - 0.42)) {
      autoBlendingOut = true;
      playAnim(getBaseIdleName(), 0.55);
    }
  }
  if (elapsed > nextIdleAt && mascotActions.size && !isWashing && !eatingState.active) {
    nextIdleAt = elapsed + 7 + Math.random() * 5;
    if ((appState.x5?.cleanliness ?? 100) < 55 || (appState.x5?.satiety ?? 68) < 35) playAnim("x5-sad", 0.6);
    else if (currentActionName === "x5-idle-01") playAnim(IDLE_VARIATIONS[Math.floor(Math.random() * IDLE_VARIATIONS.length)], 0.55);
  }

  const targetYaw = typeof window.__x5YawOverride === "number" ? window.__x5YawOverride : (eatingState.active ? 0 : (pointer.nx * 0.18 + Math.sin(elapsed * 0.85) * 0.035));
  mascotPivot.rotation.y += (targetYaw - mascotPivot.rotation.y) * Math.min(1, dt * 2.6);
  mascotPivot.rotation.z = eatingState.active ? Math.sin(elapsed * 2.2) * 0.015 : Math.sin(elapsed * 1.35) * 0.012;

  if (eatingState.active) {
    eatingState.t += dt;
    const et = eatingState.t;
    const dur = eatingState.duration;

    const popIn = 0.55 + 0.45 * Math.min(1, et / 0.25);
    const popOut = et > dur - 0.38 ? Math.max(0.001, (dur - et) / 0.38) : 1;
    eatingGroup.scale.setScalar(Math.max(0.001, Math.min(popIn, popOut)));

    for (const p of steamPuffs) {
      if (!p.visible) continue;
      const cy = (elapsed * 0.25 + p.userData.phase) % 1;
      p.position.set(p.userData.baseX + Math.sin(elapsed * 3 + p.userData.phase) * 0.015, 0.57 + cy * 0.20, 0);
      p.scale.setScalar(1.0 - cy * 0.55);
    }

    if (eatingState.outcome === "ideal") {
      if (eatingState.bitesTaken === 0 && et >= 1.20) {
        eatingState.bitesTaken = 1;
        if (eatingState.portionNodes[0]) eatingState.portionNodes[0].visible = false;
        spawnParticles(["😋", eatingState.emoji], 3);
      } else if (eatingState.bitesTaken === 1 && et >= 2.30) {
        eatingState.bitesTaken = 2;
        if (eatingState.portionNodes[1]) eatingState.portionNodes[1].visible = false;
        spawnParticles(["✨", eatingState.emoji], 3);
      } else if (eatingState.bitesTaken === 2 && et >= 3.35) {
        eatingState.bitesTaken = 3;
        if (eatingState.portionNodes[2]) eatingState.portionNodes[2].visible = false;
        spawnParticles(["💚", "😋", "✨"], 5);
        showSpeech(`Ммм, «${eatingState.title}» — объеденье! Спасибо! 💚`, 3200);
      }

      const armIn = Math.min(1, Math.max(0, (et - 0.25) / 0.35));
      const armOut = et > dur - 0.5 ? Math.max(0, (dur - et) / 0.5) : 1;
      const eatW = Math.min(armIn, armOut);
      mascotPivot.rotation.x = Math.max(0, Math.sin(et * 5.2)) * 0.055 * eatW;
      if (activeRig && eatW > 0.01) applyEatArmPose(activeRig, eatW, et * 5.2);
    } else {
      // Raw / burnt / spoiled failure: cautious first nibble -> gag/head-shake recoil -> push plate away
      if (eatingState.bitesTaken === 0 && et >= 1.15) {
        eatingState.bitesTaken = 1;
        if (eatingState.portionNodes[0]) eatingState.portionNodes[0].scale.setScalar(0.65);
      }
      if (!eatingState.reacted && et >= 1.35) {
        eatingState.reacted = true;
        playAnim("x5-sad", 0.25);
        if (eatingState.outcome === "burnt") {
          spawnParticles(["💨", "😖", "🔥"], 5);
          showSpeech("Кхе-кхе, сплошные угольки! Горько и дымно 😖💨", 3400);
        } else if (eatingState.outcome === "raw") {
          spawnParticles(["🤢", "😖", "❄️"], 5);
          showSpeech("Брр, внутри совсем сыро! Не могу это доесть... 🤢", 3400);
        } else {
          spawnParticles(["🤢", "😖"], 5);
          showSpeech("Фу, попался испорченный продукт! 🤢", 3400);
        }
      }

      if (et < 1.35) {
        const armIn = Math.min(1, Math.max(0, (et - 0.20) / 0.35));
        const armOut = Math.min(1, Math.max(0, (1.35 - et) / 0.25));
        const eatW = Math.min(armIn, armOut);
        mascotPivot.rotation.x = Math.max(0, Math.sin(et * 4.2)) * 0.04 * eatW;
        if (activeRig && eatW > 0.01) applyEatArmPose(activeRig, eatW, et * 4.2);
      } else {
        eatingGroup.position.z += (0.98 - eatingGroup.position.z) * Math.min(1, dt * 4.5);
        const dIn = Math.min(1, (et - 1.35) / 0.22);
        const dOut = et > dur - 0.45 ? Math.max(0, (dur - et) / 0.45) : 1;
        const disgustW = Math.min(dIn, dOut);
        mascotPivot.rotation.x = -0.09 * disgustW;
        if (activeRig && disgustW > 0.01) applyDisgustPose(activeRig, disgustW, (et - 1.35) * 9.5);
      }
    }

    if (et >= dur) {
      const wasIdeal = eatingState.outcome === "ideal";
      eatingState.active = false;
      eatingGroup.visible = false;
      eatingGroup.position.z = 0.84;
      mascotPivot.rotation.x = 0;
      resetHeadPose(activeRig);
      if (!roomDrawer.classList.contains("open")) {
        camPan.zoomTarget = 0;
        camPan.yOffsetTarget = 0;
      }
      if (wasIdeal) {
        playAnim("x5-celebrate", 0.35);
        mascotPivot.userData.jumpT = 0.01;
      } else {
        playAnim("x5-sad", 0.35);
        setTimeout(() => {
          if (!eatingState.active) playAnim(getBaseIdleName(), 0.55);
        }, 1150);
      }
    }
  } else {
    mascotPivot.rotation.x = 0;
  }

  if (!camPan.dragging && Math.abs(camPan.vel) > 0.0004) {
    camPan.target = clampPan(camPan.target + camPan.vel);
    camPan.vel *= Math.pow(0.08, dt * 3.0);
  }
  camPan.current += (camPan.target - camPan.current) * Math.min(1, dt * 7.5);
  camPan.zoomCurrent += (camPan.zoomTarget - camPan.zoomCurrent) * Math.min(1, dt * 5.0);
  camPan.fovBoostCurrent += (camPan.fovBoostTarget - camPan.fovBoostCurrent) * Math.min(1, dt * 5.0);
  camPan.yOffsetCurrent += (camPan.yOffsetTarget - camPan.yOffsetCurrent) * Math.min(1, dt * 5.0);

  const desiredFov = camMetrics.fov + camPan.fovBoostCurrent;
  if (Math.abs(camera.fov - desiredFov) > 0.05) {
    camera.fov = desiredFov;
    camera.updateProjectionMatrix();
  }
  camera.position.x += (CAM_BASE.x + camPan.current + pointer.nx * 0.12 - camera.position.x) * Math.min(1, dt * 5.0);
  camera.position.y += (CAM_BASE.y - pointer.ny * 0.05 + camPan.yOffsetCurrent * 0.25 - camera.position.y) * Math.min(1, dt * 3.5);
  camera.position.z += (camMetrics.baseZ + camPan.zoomCurrent - camera.position.z) * Math.min(1, dt * 5.0);
  camera.lookAt(CAM_TARGET.x + camPan.current * 0.90, CAM_TARGET.y + camPan.yOffsetCurrent, CAM_TARGET.z);

  renderer?.render(scene, camera);
}

window.addEventListener("resize", () => {
  camMetrics = getCameraMetrics();
  camPan.target = clampPan(camPan.target);
  camera.fov = camMetrics.fov;
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer?.setSize(window.innerWidth, window.innerHeight);
});

window.__x5Ready = () => Boolean((!renderer || (window.__x5RoomLoaded && activeRig)) && appState?.x5?.wardrobe);

// --- Init Unified Shell & Non-Blocking Mascot Load ---
const urlDrawer = new URLSearchParams(window.location.search).get("drawer");
if (urlDrawer === "wardrobe" || urlDrawer === "decor") {
  openDrawer(urlDrawer);
  camPan.zoomCurrent = camPan.zoomTarget;
  camPan.yOffsetCurrent = camPan.yOffsetTarget;
}

const openKitchenModal = () => {
  ensureDishesLoaded().catch(() => {});
  activeCooking = null;
  renderCookModal();
  cookModal.classList.add("open");
};
const kitchenQuickBtn = byId("btn-open-kitchen");
if (kitchenQuickBtn) kitchenQuickBtn.onclick = openKitchenModal;
if (edgeFeedTab) edgeFeedTab.onclick = openKitchenModal;
window.setInterval(() => {
  void runHungerTick(0);
}, 60_000);

// Start loading mascot in parallel with Sofa/Bookshelf BEFORE awaiting initX5Shell!
let bootMascotGender = "male";
try {
  const savedRoot = safeStorageGet("x5_vyruchaem_state_v2");
  if (savedRoot) {
    const parsed = JSON.parse(savedRoot);
    if (parsed?.gender === "female") bootMascotGender = "female";
    if (parsed?.x5?.wardrobe?.equipped) {
      appState.x5.wardrobe.equipped = parsed.x5.wardrobe.equipped;
    }
  }
} catch {}
const initialMascotPromise = renderer ? loadMascot(bootMascotGender).catch(console.error) : Promise.resolve();

shell = await initX5Shell({
  activePage: "room",
  onInteriorClick: (action) => {
    if (action === "close") closeDrawer();
    else if (action === "wardrobe") openDrawer("wardrobe");
    else if (roomDrawer.classList.contains("open")) closeDrawer();
    else openDrawer(drawerMode);
  },
  onCookClick: openKitchenModal,
  onGenderChange: async (newGender) => {
    appState.gender = newGender;
    await loadMascot(newGender);
    syncRoomUI();
    playAnim("x5-greet");
    showSpeech(`Привет! Теперь с тобой ${mascotDisplayName()}`, 2600);
  },
  onWardrobeChange: async (wardrobe) => {
    if (activeRig) await applyWardrobeToRig(activeRig, wardrobe?.equipped);
    syncRoomUI();
  },
  onRegionChange: () => {
    showSpeech(`Теперь очки идут в команду города ${appState.x5?.supportedCity?.name || ""}`, 3200);
  },
  onStateSync: async (nextState) => {
    const prevApt = appState.x5?.activeApartment;
    appState = nextState;
    if (activeRig) await applyWardrobeToRig(activeRig, appState.x5?.wardrobe?.equipped);
    if (prevApt !== appState.x5?.activeApartment) applyAllApartmentDecor(true);
    maybeHydrateDeferredDecorPacks();
    syncRoomUI();
  },
});
appState = shell.getState();
applyAllApartmentDecor(false);
maybeHydrateDeferredDecorPacks();

// --- Compact First-Screen Pill & Expandable Popover + Interactive Mascots ---
const hhCard = byId("holiday-hero-card");
const hhToggle = byId("btn-holiday-card-toggle");
const hhPillTrigger = document.getElementById("hh-pill-trigger");

const hhSessionNonce = Math.random().toString(36).slice(2, 8);
let hhOpSeq = 0;
let hhDonateBusy = false;
let hhPendingOpId = `room_round_${hhSessionNonce}_${++hhOpSeq}_${Date.now()}`;
function resetHhPendingOpId() {
  hhPendingOpId = `room_round_${hhSessionNonce}_${++hhOpSeq}_${Date.now()}`;
}

function setHolidayPopoverOpen(open: boolean) {
  if (!hhCard || !hhToggle) return;
  hhCard.classList.toggle("collapsed", !open);
  hhToggle.textContent = open ? "Свернуть" : "Открыть";
  hhToggle.setAttribute("aria-expanded", open ? "true" : "false");
  if (open) resetHhPendingOpId();
}

if (hhCard && hhToggle) {
  // Always start compact on both desktop and mobile so the 3D scene stays open
  setHolidayPopoverOpen(false);
  hhToggle.onclick = (e: MouseEvent) => {
    e.stopPropagation();
    const nextOpen = hhCard.classList.contains("collapsed");
    setHolidayPopoverOpen(nextOpen);
    playSfx("click");
  };
  if (hhPillTrigger) {
    hhPillTrigger.onclick = () => {
      const nextOpen = hhCard.classList.contains("collapsed");
      setHolidayPopoverOpen(nextOpen);
      playSfx("click");
    };
    hhPillTrigger.addEventListener("mouseenter", () => {
      const pillImg = document.getElementById("hh-pill-mascot") as HTMLImageElement | null;
      if (pillImg && hhCard.classList.contains("collapsed")) {
        pillImg.src = "./assets/mascots/squirrel-jump-wave.webp";
      }
    });
    hhPillTrigger.addEventListener("mouseleave", () => {
      const pillImg = document.getElementById("hh-pill-mascot") as HTMLImageElement | null;
      if (pillImg && hhCard.classList.contains("collapsed")) {
        pillImg.src = "./assets/mascots/squirrel-neutral-34.webp";
      }
    });
  }
  if (renderer) {
    renderer.domElement.addEventListener("pointerdown", () => {
      if (!hhCard.classList.contains("collapsed")) setHolidayPopoverOpen(false);
    });
  }
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !hhCard.classList.contains("collapsed")) {
      setHolidayPopoverOpen(false);
    }
  });
}

document.querySelectorAll<HTMLElement>("[data-hh-chain]").forEach((btn) => {
  btn.onclick = () => {
    hhChain = (btn.dataset.hhChain as "5ka" | "perekrestok" | "chizhik") || "5ka";
    document.querySelectorAll<HTMLElement>("[data-hh-chain]").forEach((b) => b.classList.toggle("active", b === btn));
    resetHhPendingOpId();
    playSfx("click");
    syncHolidayTableUI();
  };
});
document.querySelectorAll<HTMLElement>("[data-hh-step]").forEach((btn) => {
  btn.onclick = () => {
    const val = Number(btn.dataset.hhStep || 10);
    hhStep = ([1, 10, 50, 100].includes(val) ? val : 10) as 1 | 10 | 50 | 100;
    document.querySelectorAll<HTMLElement>("[data-hh-step]").forEach((b) => b.classList.toggle("active", b === btn));
    resetHhPendingOpId();
    playSfx("click");
    syncHolidayTableUI();
  };
});
const hhInp = byId<HTMLInputElement>("hh-check-input");
if (hhInp) hhInp.oninput = () => {
  resetHhPendingOpId();
  syncHolidayTableUI();
};

const hhDonateBtn = byId("btn-quick-round-donate");
let hhMascotResetTimer: number | null = null;
type HeroMascotPose = "neutral" | "jump" | "heart";
function setHeroMascotsPose(pose: HeroMascotPose, note?: string) {
  const sq = document.getElementById("hh-mascot-squirrel") as HTMLImageElement | null;
  const hh = document.getElementById("hh-mascot-hedgehog") as HTMLImageElement | null;
  const pill = document.getElementById("hh-pill-mascot") as HTMLImageElement | null;
  const line = document.getElementById("hh-mascot-line");
  const map: Record<HeroMascotPose, [string, string]> = {
    neutral: ["./assets/mascots/squirrel-neutral-34.webp", "./assets/mascots/hedgehog-neutral-34.webp"],
    jump: ["./assets/mascots/squirrel-jump-wave.webp", "./assets/mascots/hedgehog-jump-wave.webp"],
    heart: ["./assets/mascots/squirrel-hand-heart.webp", "./assets/mascots/hedgehog-hand-heart.webp"],
  };
  const [sqSrc, hhSrc] = map[pose];
  if (sq) sq.src = sqSrc;
  if (hh) hh.src = hhSrc;
  if (pill) pill.src = sqSrc;
  if (line && note) line.textContent = note;
}

const SQ_HINTS = [
  "В конструкторе «Праздник на стол» ориентировочные цены пересчитываются по индексной модели по методике Росстата (85 субъектов РФ).",
  "Попробуйте привязать карту в демо-режиме и симулировать покупку — зачисление сразу попадёт в фонд.",
  "Нажмите на Пятёрика в комнате — он подпрыгнет и порадуется.",
];
const HH_HINTS = [
  "В разделе «Праздник на стол» сразу видно, на сколько дней хватит сертификата по нормам МР 2.3.1.0253-21.",
  "Любое округление чека фиксируется обезличенным кодом X5D-* без персональных данных.",
  "Звук для всего сайта можно выключить в меню профиля в левом верхнем углу.",
];
let sqHintIdx = 0;
let hhHintIdx = 0;

function bindHeroMascotInteractive(
  btnId: string,
  imgId: string,
  hoverSrc: string,
  neutralSrc: string,
  onTap: () => void,
) {
  const btn = document.getElementById(btnId);
  const img = document.getElementById(imgId) as HTMLImageElement | null;
  if (!btn || !img) return;
  btn.addEventListener("mouseenter", () => {
    if (!hhMascotResetTimer) img.src = hoverSrc;
  });
  btn.addEventListener("mouseleave", () => {
    if (!hhMascotResetTimer) img.src = neutralSrc;
  });
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    onTap();
  });
}

bindHeroMascotInteractive(
  "hh-btn-squirrel",
  "hh-mascot-squirrel",
  "./assets/mascots/squirrel-jump-wave.webp",
  "./assets/mascots/squirrel-neutral-34.webp",
  () => {
    const tip = SQ_HINTS[sqHintIdx++ % SQ_HINTS.length];
    setHeroMascotsPose("jump", tip);
    playSfx("jump");
    if (hhMascotResetTimer) window.clearTimeout(hhMascotResetTimer);
    hhMascotResetTimer = window.setTimeout(() => {
      hhMascotResetTimer = null;
      setHeroMascotsPose("neutral");
    }, 3400);
  },
);

bindHeroMascotInteractive(
  "hh-btn-hedgehog",
  "hh-mascot-hedgehog",
  "./assets/mascots/hedgehog-jump-wave.webp",
  "./assets/mascots/hedgehog-neutral-34.webp",
  () => {
    const tip = HH_HINTS[hhHintIdx++ % HH_HINTS.length];
    setHeroMascotsPose("heart", tip);
    playSfx("click");
    if (hhMascotResetTimer) window.clearTimeout(hhMascotResetTimer);
    hhMascotResetTimer = window.setTimeout(() => {
      hhMascotResetTimer = null;
      setHeroMascotsPose("neutral");
    }, 3400);
  },
);

if (hhDonateBtn) {
  hhDonateBtn.onclick = async () => {
    if (hhDonateBusy) return;
    hhDonateBusy = true;
    (hhDonateBtn as HTMLButtonElement).disabled = true;
    try {
      void ensureHolidayTableLoaded();
      const rawTotal = clampCheckTotal(hhInp?.value);
      if (hhInp && String(rawTotal) !== hhInp.value) {
        hhInp.value = String(rawTotal);
        syncHolidayTableUI();
      }
      const calc = calculateRounding(rawTotal, hhStep);
      const opId = hhPendingOpId;
      const res = await apiClient.post<any>("/x5/event-donate", {
        amountRub: calc.donationRub,
        receiptTotal: rawTotal,
        step: hhStep,
        chain: hhChain,
        source: `Округление чека ${rawTotal} ₽`,
        operationId: opId,
      });
      if (res?.success) {
        resetHhPendingOpId();
        await shell.refreshState();
        appState = shell.getState();
        syncRoomUI();
        playAnim("x5-celebrate");
        mascotPivot.userData.jumpT = 0.01;
        playSfx("success");
        spawnParticles(["+"], 4);
        const creditedRub =
          typeof res.data?.amountRub === "number" && Number.isFinite(res.data.amountRub)
            ? res.data.amountRub
            : calc.donationRub;
        setHeroMascotsPose("heart", `Спасибо! +${creditedRub} ₽ уже в фонде (${res.data?.receiptHash || "X5D"}).`);
        if (hhMascotResetTimer) window.clearTimeout(hhMascotResetTimer);
        hhMascotResetTimer = window.setTimeout(() => {
          hhMascotResetTimer = null;
          setHeroMascotsPose("neutral", "Поможем собрать корзину по ценам вашего региона и посчитать запас дней.");
        }, 3600);
        showSpeech(`Чек округлён (+${creditedRub} ₽ · ${res.data?.receiptHash || "X5D"}). Поровну в выбранные акции`, 3200);
        shell.maybeTriggerAutoMilestone(res);
      } else {
        playSfx("error");
        showSpeech(res?.error || "Не удалось учесть — проверьте сумму", 3200);
      }
    } finally {
      hhDonateBusy = false;
      (hhDonateBtn as HTMLButtonElement).disabled = false;
    }
  };
}

syncRoomUI();
if (urlDrawer === "wardrobe" || urlDrawer === "decor") openDrawer(urlDrawer);
if (new URLSearchParams(window.location.search).get("open") === "kitchen") byId("btn-open-kitchen")?.click();
if (renderer) {
  requestAnimationFrame(animate);
  void initialMascotPromise.then(() => {
    if (appState.gender !== bootMascotGender) {
      return loadMascot(appState.gender);
    }
    if (activeRig) {
      return applyWardrobeToRig(activeRig, appState.x5?.wardrobe?.equipped);
    }
    return undefined;
  }).catch(console.error);
}