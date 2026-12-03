// Shared 3D Mascot Wardrobe Texture Engine, Bone-Mounted GLB Wearables & Hand-Carry Rig
import * as THREE from "three";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { WARDROBE_CATALOG } from "../core/catalogs";

const generatedTexCache = new Map();
let wardrobeGltfPromise: Promise<any> | null = null;
let wardrobeGltfResolved: any = null;

export function preloadWardrobeKit(loader?: GLTFLoader): Promise<any> {
  return loadWardrobeGltf(loader);
}

function buildProceduralX5Cap(): THREE.Group {
  const cap = new THREE.Group();
  cap.name = "Procedural_Cap_X5";
  const greenMat = new THREE.MeshStandardMaterial({ color: 0x3fa535, roughness: 0.62, metalness: 0.04 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x266b20, roughness: 0.72, metalness: 0.04 });
  const badgeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45 });

  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(0.168, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.54),
    greenMat,
  );
  dome.position.set(0, -0.02, 0);
  dome.scale.set(1.02, 0.88, 1.06);
  dome.castShadow = true;
  cap.add(dome);

  const brim = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.175, 0.014, 20, 1, false, -Math.PI * 0.36, Math.PI * 0.72),
    darkMat,
  );
  brim.position.set(0, -0.015, 0.085);
  brim.rotation.x = 0.14;
  brim.scale.set(0.95, 1, 1.15);
  brim.castShadow = true;
  cap.add(brim);

  const button = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 8), darkMat);
  button.position.set(0, 0.128, 0);
  cap.add(button);

  const patch = new THREE.Mesh(new THREE.CircleGeometry(0.032, 16), badgeMat);
  patch.position.set(0, 0.04, 0.176);
  patch.rotation.x = -0.22;
  cap.add(patch);

  return cap;
}

function drawChestBadge(ctx: CanvasRenderingContext2D, badge: string | undefined, accentHex: string) {
  // Exact front-chest center in new procedural UV space (u=0.50 -> x=128, v_canvas=0.63 -> y=161)
  ctx.save();
  ctx.translate(128, 161);
  ctx.scale(0.70, 0.70);

  if (badge === "heart") {
    ctx.fillStyle = accentHex || "#e30613";
    ctx.beginPath();
    ctx.moveTo(0, 14);
    ctx.bezierCurveTo(-20, 2, -22, -16, -9, -16);
    ctx.bezierCurveTo(-2, -16, 0, -9, 0, -9);
    ctx.bezierCurveTo(0, -9, 2, -16, 9, -16);
    ctx.bezierCurveTo(22, -16, 20, 2, 0, 14);
    ctx.fill();
  } else if (badge === "5ka") {
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(0, 0, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#008d30";
    ctx.beginPath();
    ctx.arc(0, 0, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = "900 18px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("5", 0, 1);
  } else if (badge === "X5" || badge === "perek" || badge === "chizhik") {
    const label = badge === "X5" ? "X5" : (badge === "perek" ? "П" : "Ч");
    ctx.fillStyle = "rgba(255,255,255,0.94)";
    ctx.beginPath();
    ctx.roundRect(-20, -13, 40, 26, 13);
    ctx.fill();
    ctx.fillStyle = badge === "chizhik" ? "#1f2428" : "#007a33";
    ctx.font = "900 15px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, 0, 1);
  }
  ctx.restore();
}

export async function generateTopTexture(gender: string, itemId: string): Promise<THREE.CanvasTexture | null> {
  const key = `top3:${gender}:${itemId}`;
  if (generatedTexCache.has(key)) return generatedTexCache.get(key);

  const cat = WARDROBE_CATALOG.find((c) => c.key === "top");
  const item: any = cat?.items.find((i) => i.id === itemId) || cat?.items[1] || {};
  const recipe: any = (gender === "female" ? item.female : item.male) || item.male || {};

  const W = 512, H = 512;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(2, 2);
  const VW = 256;

  // Top half (y=0..96) = Sleeves UV band; Bottom half (y=102..256) = Torso UV band
  ctx.fillStyle = recipe.sleeve;
  ctx.fillRect(0, 0, VW, 100);
  ctx.fillStyle = recipe.torso;
  ctx.fillRect(0, 100, VW, 156);

  // Subtle top/bottom hem & neckline shading
  const grad = ctx.createLinearGradient(0, 105, 0, 250);
  grad.addColorStop(0, "rgba(255,255,255,0.10)");
  grad.addColorStop(0.55, "rgba(0,0,0,0)");
  grad.addColorStop(1, "rgba(0,0,0,0.16)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 100, VW, 156);

  // Waist ribbing
  ctx.fillStyle = "rgba(0,0,0,0.14)";
  ctx.fillRect(0, 236, VW, 20);

  if (recipe.style === "knit") {
    ctx.strokeStyle = "rgba(255,255,255,0.16)";
    ctx.lineWidth = 2;
    for (let y = 114; y < 240; y += 14) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(VW, y + 4);
      ctx.stroke();
    }
  } else if (recipe.style === "hoodie" || recipe.style === "cropped_hoodie") {
    ctx.fillStyle = "rgba(0,0,0,0.16)";
    ctx.beginPath();
    ctx.roundRect(96, 194, 64, 30, 10);
    ctx.fill();
    ctx.strokeStyle = recipe.accent || "#ffffff";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(116, 114); ctx.lineTo(116, 144);
    ctx.moveTo(140, 114); ctx.lineTo(140, 144);
    ctx.stroke();
  } else if (recipe.style === "bomber") {
    ctx.fillStyle = recipe.accent || "#1f2428";
    ctx.fillRect(126, 112, 4, 128); // center zipper
    ctx.fillRect(0, 8, VW, 14); // sleeve wrist cuffs at vc=0.04..0.09
  } else if (recipe.style === "polo" || recipe.style === "cardigan") {
    ctx.fillStyle = recipe.accent || "#ffffff";
    ctx.fillRect(122, 110, 12, 26);
  }

  if (recipe.badge) drawChestBadge(ctx, recipe.badge, recipe.accent);
  ctx.setTransform(1, 0, 0, 1, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  generatedTexCache.set(key, tex);
  return tex;
}

export async function generatePantsTexture(gender: string, itemId: string): Promise<THREE.CanvasTexture | null> {
  const key = `pants3:${gender}:${itemId}`;
  if (generatedTexCache.has(key)) return generatedTexCache.get(key);

  const cat = WARDROBE_CATALOG.find((c) => c.key === "pants");
  const item: any = cat?.items.find((i) => i.id === itemId) || cat?.items[0] || {};
  const recipe: any = (gender === "female" ? item.female : item.male) || item.male || {};

  const W = 256, H = 256;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;

  // Top band (y=0..88) = Sneakers; Bottom band (y=88..256) = Legs & pelvis
  ctx.fillStyle = recipe.shoe;
  ctx.fillRect(0, 0, W, 88);
  ctx.fillStyle = "rgba(0,0,0,0.12)";
  ctx.fillRect(0, 68, W, 20); // sneaker sole accent

  ctx.fillStyle = recipe.legs;
  ctx.fillRect(0, 88, W, 168);

  // Subtle denim seam/stitching
  ctx.fillStyle = recipe.stitch || "rgba(255,255,255,0.22)";
  ctx.fillRect(62, 108, 3, 134);
  ctx.fillRect(190, 108, 3, 134);

  if (recipe.stripe) {
    ctx.fillStyle = recipe.stripe;
    ctx.fillRect(60, 108, 8, 136);
    ctx.fillRect(188, 108, 8, 136);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  generatedTexCache.set(key, tex);
  return tex;
}

function loadWardrobeGltf(loader?: GLTFLoader): Promise<any> {
  if (wardrobeGltfResolved) return Promise.resolve(wardrobeGltfResolved);
  if (!wardrobeGltfPromise && loader) {
    wardrobeGltfPromise = loader
      .loadAsync("./assets/x5/X5_Wardrobe_Kit.glb")
      .then((gltf) => {
        wardrobeGltfResolved = gltf;
        return gltf;
      })
      .catch(() => null);
  }
  return wardrobeGltfPromise || Promise.resolve(null);
}

/**
 * Normalizes a loaded X5_Male.glb / X5_Female.glb scene inside a fresh pivot wrapper
 * whose local origin is feet at y=0 and local forward faces strictly +Z.
 */
export function prepareMascotRig(gltfScene: THREE.Object3D, gender: string, loader?: GLTFLoader): any {

  const wrapper = new THREE.Group();
  wrapper.name = `MascotWrapper_${gender}`;

  const normalizer = new THREE.Group();
  normalizer.add(gltfScene);

  gltfScene.traverse((obj: any) => {
    if (!obj.isMesh) return;
    const n = (obj.name || "").toLowerCase();
    const p = (obj.parent?.name || "").toLowerCase();
    const keep = n.startsWith("x5-") || p.startsWith("x5-");
    obj.visible = keep;
    if (keep) {
      obj.frustumCulled = false;
      obj.castShadow = true;
      obj.receiveShadow = false;
    }
  });
  gltfScene.position.set(0, 0, 0);
  normalizer.rotation.y = 0;
  wrapper.add(normalizer);
  wrapper.updateMatrixWorld(true);

  const headBone = gltfScene.getObjectByName("Head");
  const body2Bone = gltfScene.getObjectByName("Body-02");
  const handL = gltfScene.getObjectByName("Hand-L");
  const handR = gltfScene.getObjectByName("Hand-R");
  const arm01L = gltfScene.getObjectByName("Arm-01-L");
  const arm01R = gltfScene.getObjectByName("Arm-01-R");
  const armL = gltfScene.getObjectByName("Arm-L");
  const armR = gltfScene.getObjectByName("Arm-R");

  const createCalibratedMount = (bone: any, name: string, localOffset: THREE.Vector3) => {
    if (!bone) return null;
    const mount = new THREE.Group();
    mount.name = name;
    bone.add(mount);
    wrapper.updateMatrixWorld(true);
    const boneWorldQuat = new THREE.Quaternion();
    bone.getWorldQuaternion(boneWorldQuat);
    const wrapWorldQuat = new THREE.Quaternion();
    wrapper.getWorldQuaternion(wrapWorldQuat);
    mount.quaternion.copy(boneWorldQuat).invert().multiply(wrapWorldQuat);
    mount.position.copy(localOffset);
    return mount;
  };

  const headMount = createCalibratedMount(headBone, "X5_HeadMount", new THREE.Vector3(0, 0, 0));
  const torsoMount = createCalibratedMount(body2Bone, "X5_TorsoMount", new THREE.Vector3(0, 0, 0));

  if (headBone && headMount) {
    wrapper.updateMatrixWorld(true);
    const hp = new THREE.Vector3();
    headBone.getWorldPosition(hp);
    const desired = hp.clone().add(new THREE.Vector3(0, 0.28, 0));
    headBone.worldToLocal(desired);
    headMount.position.copy(desired);
  }
  if (body2Bone && torsoMount) {
    wrapper.updateMatrixWorld(true);
    const bp = new THREE.Vector3();
    body2Bone.getWorldPosition(bp);
    const desired = bp.clone().add(new THREE.Vector3(0, 0.02, 0));
    body2Bone.worldToLocal(desired);
    torsoMount.position.copy(desired);
  }

  const nativeCapMeshes: THREE.Mesh[] = [];
  const nativeBowMeshes: THREE.Mesh[] = [];
  const nativeAccentMeshes: { badge: THREE.Mesh | null; collar: THREE.Mesh | null; cuffs: THREE.Mesh[]; hairBuns: THREE.Mesh | null } = { badge: null, collar: null, cuffs: [], hairBuns: null };
  let hairMaterial: THREE.MeshStandardMaterial | null = null;
  gltfScene.traverse((o: any) => {
    if (!o.isMesh) return;
    const n = o.name || "";
    if (n.startsWith("x5-cap-")) nativeCapMeshes.push(o);
    if (n.startsWith("x5-bow-")) nativeBowMeshes.push(o);
    if (n === "x5-chest-badge") nativeAccentMeshes.badge = o;
    if (n === "x5-collar") nativeAccentMeshes.collar = o;
    if (n.startsWith("x5-cuff-")) nativeAccentMeshes.cuffs.push(o);
    if (n === "x5-female-hair-buns") nativeAccentMeshes.hairBuns = o;
    const mats = (Array.isArray(o.material) ? o.material : [o.material]) as THREE.MeshStandardMaterial[];
    for (const m of mats) {
      if (m && (m.name === "x5-hair-brown" || m.name === "x5-hair-chestnut")) hairMaterial = m;
    }
  });

  const armRest = {
    arm01L: arm01L?.quaternion.clone(),
    arm01R: arm01R?.quaternion.clone(),
    armL: armL?.quaternion.clone(),
    armR: armR?.quaternion.clone(),
  };
  const headRest = headBone ? headBone.quaternion.clone() : null;

  return {
    wrapper,
    normalizer,
    root: gltfScene,
    gender,
    loader,
    headBone,
    headRest,
    body2Bone,
    handL,
    handR,
    arm01L,
    arm01R,
    armL,
    armR,
    armRest,
    headMount,
    torsoMount,
    hairMaterial,
    nativeCapMeshes,
    nativeBowMeshes,
    nativeAccentMeshes,
    mountedWearables: [],
  };
}

function clearMountedWearables(rig: any) {
  for (const obj of rig.mountedWearables) {
    obj.parent?.remove(obj);
  }
  rig.mountedWearables = [];
}

function attachWearableNode(kitGltf: any, nodeName: string, mount: any, pos: number[] = [0, 0, 0], scale = 1, rotY = 0, matOverride: any = null) {
  if (!kitGltf || !mount || !nodeName) return null;
  const src = kitGltf.scene.getObjectByName(nodeName);
  if (!src) return null;
  const clone = src.clone(true);
  clone.position.set(pos[0], pos[1], pos[2]);
  clone.rotation.set(0, rotY, 0);
  clone.scale.setScalar(scale);
  clone.traverse((o: any) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = false;
      if (matOverride) o.material = matOverride;
    }
  });
  mount.add(clone);
  return clone;
}

export async function applyWardrobeToRig(rig: any, equipped: Record<string, string> = {}) {
  if (!rig) return;
  const gender = rig.gender === "female" ? "female" : "male";
  const topId = equipped.top || "top_x5_classic";
  const pantsId = equipped.pants || "pants_base";
  const hatId = equipped.hat || "hat_default";
  const accId = equipped.acc || "acc_none";

  const topCat = WARDROBE_CATALOG.find((c) => c.key === "top");
  const topItem = topCat?.items.find((i) => i.id === topId);
  const hatCat = WARDROBE_CATALOG.find((c) => c.key === "hat");
  const hatItem = hatCat?.items.find((i) => i.id === hatId);
  const accCat = WARDROBE_CATALOG.find((c) => c.key === "acc");
  const accItem = accCat?.items.find((i) => i.id === accId);

  // Only fetch 491 KB X5_Wardrobe_Kit.glb when a non-default 3D wearable is equipped
  // (or once already preloaded when the user opens the Wardrobe drawer).
  const needsExternalWearable = Boolean(
    topItem?.glbNode === "Wear_Vest_Volunteer" ||
      (hatItem?.glbNode && hatItem.glbNode !== "DEFAULT") ||
      accItem?.glbNode ||
      wardrobeGltfResolved,
  );

  const [topTex, pantsTex, kitGltf] = await Promise.all([
    generateTopTexture(gender, topId),
    generatePantsTexture(gender, pantsId),
    needsExternalWearable ? loadWardrobeGltf(rig.loader) : Promise.resolve(null),
  ]);

  rig.root.traverse((obj: any) => {
    if (!obj.isMesh) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mats) {
      if (!m) continue;
      if (m.name === "x5-top" && topTex) {
        m.map = topTex;
        m.color.setHex(0xffffff);
        m.needsUpdate = true;
      }
      if (m.name === "x5-pants" && pantsTex) {
        m.map = pantsTex;
        m.color.setHex(0xffffff);
        m.needsUpdate = true;
      }
    }
  });

  if (rig.nativeAccentMeshes.collar) rig.nativeAccentMeshes.collar.visible = false;
  for (const c of rig.nativeAccentMeshes.cuffs) c.visible = false;
  if (rig.nativeAccentMeshes.badge) rig.nativeAccentMeshes.badge.visible = false;
  for (const m of rig.nativeCapMeshes) m.visible = false;

  const useFemaleBow = gender === "female" && hatId === "hat_default";
  rig.lastUseFemaleBow = useFemaleBow;
  for (const m of rig.nativeBowMeshes) m.visible = useFemaleBow;

  if (rig.nativeAccentMeshes.hairBuns) {
    rig.nativeAccentMeshes.hairBuns.visible =
      hatId === "hat_default" || hatId === "hat_none" || hatId === "hat_crown";
  }

  clearMountedWearables(rig);

  // Contoured volunteer vest
  if (topItem?.glbNode === "Wear_Vest_Volunteer") {
    const vest = attachWearableNode(kitGltf, "Wear_Vest_Volunteer", rig.torsoMount, [0, 0, 0], 1.0);
    if (vest) { vest.userData.wearSlot = "vest"; rig.mountedWearables.push(vest); }
  }

  // Hat 3D wearable (lightweight procedural X5 cap on initial load; swaps to GLB cap once Wardrobe Kit is loaded)
  if (gender === "male" && hatId === "hat_default") {
    const cap = kitGltf
      ? attachWearableNode(kitGltf, "Wear_Cap_X5", rig.headMount, [0, 0, 0], 1.0)
      : (() => {
          if (!rig.headMount) return null;
          const proc = buildProceduralX5Cap();
          rig.headMount.add(proc);
          return proc;
        })();
    if (cap) { cap.userData.wearSlot = "hat"; rig.mountedWearables.push(cap); }
  } else if (hatItem?.glbNode && hatItem.glbNode !== "DEFAULT") {
    const hObj = attachWearableNode(kitGltf, hatItem.glbNode, rig.headMount, [0, 0, 0], 1.0);
    if (hObj) { hObj.userData.wearSlot = "hat"; rig.mountedWearables.push(hObj); }
  }

  // Accessory 3D wearable
  if (accItem?.glbNode) {
    const mount = accItem.mount === "torso" ? rig.torsoMount : rig.headMount;
    const aObj = attachWearableNode(kitGltf, accItem.glbNode, mount, [0, 0, 0], 1.0);
    if (aObj) { aObj.userData.wearSlot = "acc"; rig.mountedWearables.push(aObj); }
  }
}

export function setBathWearablesHidden(rig: any, { hideHat = false, hideAcc = false }: { hideHat?: boolean; hideAcc?: boolean } = {}) {
  if (!rig) return;
  for (const obj of rig.mountedWearables || []) {
    const slot = obj.userData?.wearSlot;
    if (slot === "hat") obj.visible = !hideHat;
    else if (slot === "acc") obj.visible = !hideAcc;
  }
  for (const m of rig.nativeBowMeshes || []) {
    m.visible = Boolean(rig.lastUseFemaleBow) && !hideHat;
  }
}

export function resetHeadPose(rig: any) {
  if (rig?.headBone && rig?.headRest) {
    rig.headBone.quaternion.copy(rig.headRest);
  }
}

function rotateHeadInWrapperSpace(rig: any, wrapperWorldQuat: THREE.Quaternion, eulerX: number, eulerY: number, eulerZ: number, w: number) {
  const bone = rig?.headBone;
  if (!bone || !bone.parent || !rig?.headRest || w <= 0.001) return;
  bone.quaternion.copy(rig.headRest);
  bone.parent.updateMatrixWorld(true);
  const parentQuat = new THREE.Quaternion();
  bone.parent.getWorldQuaternion(parentQuat);
  const boneQuat = new THREE.Quaternion();
  bone.getWorldQuaternion(boneQuat);
  const deltaLocalWrap = new THREE.Quaternion().setFromEuler(new THREE.Euler(eulerX, eulerY, eulerZ, "YXZ"));
  const deltaWorld = wrapperWorldQuat.clone().multiply(deltaLocalWrap).multiply(wrapperWorldQuat.clone().invert());
  const targetWorld = deltaWorld.multiply(boneQuat);
  const slerped = boneQuat.clone().slerp(targetWorld, Math.max(0, Math.min(1, w)));
  bone.quaternion.copy(parentQuat.invert().multiply(slerped));
}

function aimArmBone(bone: any, targetWrapperDir: THREE.Vector3, wrapperWorldQuat: THREE.Quaternion, w: number) {
  if (!bone || !bone.parent) return;
  bone.parent.updateMatrixWorld(true);
  const parentQuat = new THREE.Quaternion();
  bone.parent.getWorldQuaternion(parentQuat);
  const boneQuat = new THREE.Quaternion();
  bone.getWorldQuaternion(boneQuat);
  const curDir = new THREE.Vector3(0, 1, 0).applyQuaternion(boneQuat).normalize();
  const desiredWorldDir = targetWrapperDir.clone().applyQuaternion(wrapperWorldQuat).normalize();
  const deltaWorld = new THREE.Quaternion().setFromUnitVectors(curDir, desiredWorldDir);
  const targetWorldQuat = deltaWorld.multiply(boneQuat);
  const slerpedWorld = boneQuat.clone().slerp(targetWorldQuat, w);
  bone.quaternion.copy(parentQuat.invert().multiply(slerpedWorld));
}

function aimArmBoneFromRest(
  bone: any,
  restQuat: THREE.Quaternion | undefined,
  targetWrapperDir: THREE.Vector3,
  wrapperWorldQuat: THREE.Quaternion,
  w: number,
) {
  if (!bone || !bone.parent) return;
  if (!restQuat) {
    aimArmBone(bone, targetWrapperDir, wrapperWorldQuat, w);
    return;
  }
  bone.parent.updateMatrixWorld(true);
  const parentQuat = new THREE.Quaternion();
  bone.parent.getWorldQuaternion(parentQuat);
  const restWorldQuat = parentQuat.clone().multiply(restQuat);
  const restDir = new THREE.Vector3(0, 1, 0).applyQuaternion(restWorldQuat).normalize();
  const desiredWorldDir = targetWrapperDir.clone().applyQuaternion(wrapperWorldQuat).normalize();
  const deltaWorld = new THREE.Quaternion().setFromUnitVectors(restDir, desiredWorldDir);
  const targetWorldQuat = deltaWorld.multiply(restWorldQuat);
  const targetLocalQuat = parentQuat.clone().invert().multiply(targetWorldQuat);
  bone.quaternion.slerp(targetLocalQuat, w);
}

export function applyCarryArmPose(rig: any, weight: number) {
  if (!rig || weight <= 0.001) return;
  const w = Math.max(0, Math.min(1, weight));
  rig.wrapper.updateMatrixWorld(true);
  const wrapWorldQuat = new THREE.Quaternion();
  rig.wrapper.getWorldQuaternion(wrapWorldQuat);

  const dirL = new THREE.Vector3(-0.08, -0.06, 0.99).normalize();
  const dirR = new THREE.Vector3(0.08, -0.06, 0.99).normalize();

  aimArmBone(rig.arm01L, dirL, wrapWorldQuat, w);
  aimArmBone(rig.armL, dirL, wrapWorldQuat, w);
  aimArmBone(rig.arm01R, dirR, wrapWorldQuat, w);
  aimArmBone(rig.armR, dirR, wrapWorldQuat, w);
  rig.wrapper.updateMatrixWorld(true);
}

export function applyEatArmPose(rig: any, weight: number, chewPhase = 0) {
  if (!rig || weight <= 0.001) return;
  const w = Math.max(0, Math.min(1, weight));
  rig.wrapper.updateMatrixWorld(true);
  const wrapWorldQuat = new THREE.Quaternion();
  rig.wrapper.getWorldQuaternion(wrapWorldQuat);

  const lift = Math.max(0, Math.sin(chewPhase));
  const dirL = new THREE.Vector3(-0.20, -0.22, 0.88).normalize();
  const dirRUpper = new THREE.Vector3(0.22, -0.08 + lift * 0.24, 0.94).normalize();
  const dirRFore = new THREE.Vector3(-0.06, 0.28 + lift * 0.38, 0.84).normalize();

  aimArmBone(rig.arm01L, dirL, wrapWorldQuat, w * 0.85);
  aimArmBone(rig.armL, dirL, wrapWorldQuat, w * 0.85);
  aimArmBone(rig.arm01R, dirRUpper, wrapWorldQuat, w);
  aimArmBone(rig.armR, dirRFore, wrapWorldQuat, w);
  rig.wrapper.updateMatrixWorld(true);
}

export function applyDisgustPose(rig: any, weight: number, phase = 0) {
  if (!rig || weight <= 0.001) return;
  const w = Math.max(0, Math.min(1, weight));
  rig.wrapper.updateMatrixWorld(true);
  const wrapWorldQuat = new THREE.Quaternion();
  rig.wrapper.getWorldQuaternion(wrapWorldQuat);

  const yaw = Math.sin(phase) * 0.42;
  const pitch = -0.14;
  const roll = Math.cos(phase * 0.5) * 0.08;
  rotateHeadInWrapperSpace(rig, wrapWorldQuat, pitch, yaw, roll, w);

  const wave = Math.sin(phase * 1.15);
  const dirL = new THREE.Vector3(0.52 + wave * 0.24, 0.30, 0.76).normalize();
  const dirR = new THREE.Vector3(-0.52 - wave * 0.24, 0.34, 0.76).normalize();

  aimArmBone(rig.arm01L, dirL, wrapWorldQuat, w);
  aimArmBone(rig.armL, dirL, wrapWorldQuat, w);
  aimArmBone(rig.arm01R, dirR, wrapWorldQuat, w);
  aimArmBone(rig.armR, dirR, wrapWorldQuat, w);
  rig.wrapper.updateMatrixWorld(true);
}

export function applyWalkArmPose(rig: any, weight: number, phase = 0) {
  if (!rig || weight <= 0.001) return;
  const w = Math.max(0, Math.min(1, weight));
  rig.wrapper.updateMatrixWorld(true);
  const wrapWorldQuat = new THREE.Quaternion();
  rig.wrapper.getWorldQuaternion(wrapWorldQuat);

  const swing = Math.sin(phase) * 0.58;
  const dirL = new THREE.Vector3(0.28, -0.82, swing).normalize();
  const dirR = new THREE.Vector3(-0.28, -0.82, -swing).normalize();

  aimArmBone(rig.arm01L, dirL, wrapWorldQuat, w * 0.85);
  aimArmBone(rig.armL, dirL, wrapWorldQuat, w * 0.85);
  aimArmBone(rig.arm01R, dirR, wrapWorldQuat, w * 0.85);
  aimArmBone(rig.armR, dirR, wrapWorldQuat, w * 0.85);
  rig.wrapper.updateMatrixWorld(true);
}

export function applyBathroomPose(rig: any, kind: string, weight: number, t = 0) {
  if (!rig || weight <= 0.001) return;
  const w = Math.max(0, Math.min(1, weight));
  rig.wrapper.updateMatrixWorld(true);
  const wrapWorldQuat = new THREE.Quaternion();
  rig.wrapper.getWorldQuaternion(wrapWorldQuat);

  if (kind === "foam") {
    const cx = Math.cos(t * 7.5);
    const sy = Math.sin(t * 7.5);
    const dirUpperL = new THREE.Vector3(0.62 + cx * 0.08, 0.14 + sy * 0.14, 0.77).normalize();
    const dirForearmL = new THREE.Vector3(0.50 + cx * 0.10, 0.24 + sy * 0.14, 0.83).normalize();
    const dirUpperR = new THREE.Vector3(-0.62 - cx * 0.08, 0.14 - sy * 0.14, 0.77).normalize();
    const dirForearmR = new THREE.Vector3(-0.50 - cx * 0.10, 0.24 - sy * 0.14, 0.83).normalize();
    aimArmBoneFromRest(rig.arm01L, rig.armRest?.arm01L, dirUpperL, wrapWorldQuat, w);
    aimArmBoneFromRest(rig.armL, rig.armRest?.armL, dirForearmL, wrapWorldQuat, w);
    aimArmBoneFromRest(rig.arm01R, rig.armRest?.arm01R, dirUpperR, wrapWorldQuat, w);
    aimArmBoneFromRest(rig.armR, rig.armRest?.armR, dirForearmR, wrapWorldQuat, w);
    rotateHeadInWrapperSpace(rig, wrapWorldQuat, 0.10 + Math.sin(t * 3.8) * 0.04, Math.cos(t * 3.8) * 0.08, 0, w);
  } else if (kind === "shower") {
    const scrub = Math.sin(t * 7.2);
    // Keep both arms cleanly outside the head sphere & torso while scrubbing in front of chest
    const dirUpperL = new THREE.Vector3(0.72, 0.04 + scrub * 0.22, 0.69).normalize();
    const dirForearmL = new THREE.Vector3(0.64, 0.12 + scrub * 0.24, 0.76).normalize();
    const dirUpperR = new THREE.Vector3(-0.72, 0.04 - scrub * 0.22, 0.69).normalize();
    const dirForearmR = new THREE.Vector3(-0.64, 0.12 - scrub * 0.24, 0.76).normalize();
    aimArmBoneFromRest(rig.arm01L, rig.armRest?.arm01L, dirUpperL, wrapWorldQuat, w);
    aimArmBoneFromRest(rig.armL, rig.armRest?.armL, dirForearmL, wrapWorldQuat, w);
    aimArmBoneFromRest(rig.arm01R, rig.armRest?.arm01R, dirUpperR, wrapWorldQuat, w);
    aimArmBoneFromRest(rig.armR, rig.armRest?.armR, dirForearmR, wrapWorldQuat, w);
    rotateHeadInWrapperSpace(rig, wrapWorldQuat, -0.14, 0, Math.sin(t * 2.6) * 0.08, w);
  } else if (kind === "teeth") {
    const stroke = Math.sin(t * 14.0);
    // Smooth unbroken rest-based lift forward & upward (< 9deg bend, zero shoulder/elbow twist)
    const dirUpperL = new THREE.Vector3(0.38 + stroke * 0.03, 0.40, 0.83).normalize();
    const dirForearmL = new THREE.Vector3(0.28 + stroke * 0.08, 0.48, 0.83).normalize();
    const dirR = new THREE.Vector3(-0.42, -0.84, 0.28).normalize();
    aimArmBoneFromRest(rig.arm01L, rig.armRest?.arm01L, dirUpperL, wrapWorldQuat, w * 0.96);
    aimArmBoneFromRest(rig.armL, rig.armRest?.armL, dirForearmL, wrapWorldQuat, w * 0.96);
    aimArmBoneFromRest(rig.arm01R, rig.armRest?.arm01R, dirR, wrapWorldQuat, w * 0.85);
    aimArmBoneFromRest(rig.armR, rig.armRest?.armR, dirR, wrapWorldQuat, w * 0.85);
    rotateHeadInWrapperSpace(rig, wrapWorldQuat, 0.03, -0.14 + Math.sin(t * 7.0) * 0.03, -0.02, w);
  }
  rig.wrapper.updateMatrixWorld(true);
}

export function updateHeldPropTransform(rig: any, mascotPivot: THREE.Object3D, propObj: THREE.Object3D, forwardPad = 0.22, liftY = -0.10) {
  if (!rig || !mascotPivot || !propObj) return;
  mascotPivot.updateMatrixWorld(true);
  const pL = new THREE.Vector3();
  const pR = new THREE.Vector3();
  if (rig.handL && rig.handR) {
    rig.handL.getWorldPosition(pL);
    rig.handR.getWorldPosition(pR);
    pL.lerp(pR, 0.5);
  } else {
    mascotPivot.getWorldPosition(pL);
    pL.y += 0.65;
  }
  const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(mascotPivot.quaternion).normalize();
  propObj.position.copy(pL).addScaledVector(forward, forwardPad);
  propObj.position.y += liftY;
  propObj.rotation.set(0, mascotPivot.rotation.y, 0);
}

/** Project a 3D world point (e.g. above mascot head) into clamped CSS viewport pixels. */
export function projectWorldPointToScreen(
  worldPos: THREE.Vector3,
  camera: THREE.Camera,
  viewportW = window.innerWidth,
  viewportH = window.innerHeight,
): { x: number; y: number } {
  camera.updateMatrixWorld(true);
  const ndc = worldPos.clone().project(camera);
  const rawX = ((ndc.x + 1) * 0.5) * viewportW;
  const rawY = ((-ndc.y + 1) * 0.5) * viewportH;
  return {
    x: Math.max(48, Math.min(viewportW - 48, rawX)),
    y: Math.max(84, Math.min(viewportH - 135, rawY)),
  };
}
