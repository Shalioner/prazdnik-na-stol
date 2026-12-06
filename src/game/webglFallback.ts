import * as THREE from "three";

export const WEBGL_FALLBACK_TEXT =
  "3D недоступно на этом устройстве — все функции доступны через меню";

/**
 * Safely creates a Three.js WebGLRenderer, returning null instead of throwing
 * when WebGL is disabled, unsupported, or immediately lost.
 */
export function createSafeWebGLRenderer(
  options: THREE.WebGLRendererParameters,
): THREE.WebGLRenderer | null {
  try {
    const renderer = new THREE.WebGLRenderer(options);
    const gl = renderer.getContext?.();
    if (!gl || gl.isContextLost?.()) {
      try {
        renderer.dispose();
      } catch {
        // ignore disposal errors on broken context
      }
      return null;
    }
    // Disable synchronous gl.getProgramInfoLog / LINK_STATUS stalls in production builds
    if (import.meta.env.PROD) {
      renderer.debug.checkShaderErrors = false;
    }
    return renderer;
  } catch {
    return null;
  }
}

/**
 * Renders a light 2D fallback scene with mascots inside #scene-wrap when WebGL
 * is unavailable, leaving the top HUD, side tabs, drawers, and bottom dock intact.
 */
export function mountWebGLFallback(container: HTMLElement, sectionLabel?: string): void {
  container.textContent = "";

  const stage = document.createElement("div");
  stage.className = "x5-webgl-fallback";
  stage.setAttribute("role", "status");
  stage.setAttribute("aria-live", "polite");
  stage.style.position = "absolute";
  stage.style.inset = "0";
  stage.style.display = "flex";
  stage.style.flexDirection = "column";
  stage.style.alignItems = "center";
  stage.style.justifyContent = "center";
  stage.style.padding = "88px 74px 132px";
  stage.style.boxSizing = "border-box";
  stage.style.background =
    "radial-gradient(circle at 50% 35%, #ffffff 0%, #eef7ec 52%, #e3efe0 100%)";

  const card = document.createElement("div");
  card.style.maxWidth = "440px";
  card.style.width = "100%";
  card.style.padding = "20px 16px";
  card.style.boxSizing = "border-box";
  card.style.borderRadius = "24px";
  card.style.background = "rgba(255, 255, 255, 0.92)";
  card.style.border = "1px solid rgba(36, 110, 29, 0.14)";
  card.style.boxShadow = "0 14px 36px rgba(24, 58, 29, 0.08)";
  card.style.textAlign = "center";
  card.style.display = "flex";
  card.style.flexDirection = "column";
  card.style.alignItems = "center";
  card.style.gap = "12px";

  const mascotsRow = document.createElement("div");
  mascotsRow.style.display = "flex";
  mascotsRow.style.alignItems = "flex-end";
  mascotsRow.style.justifyContent = "center";
  mascotsRow.style.gap = "16px";

  const mascots: Array<{ src: string; alt: string }> = [
    { src: "./assets/mascots/hedgehog-jump-wave.webp", alt: "Ёжик X5" },
    { src: "./assets/mascots/squirrel-hand-heart.webp", alt: "Белочка X5" },
  ];
  for (const m of mascots) {
    const img = document.createElement("img");
    img.src = m.src;
    img.alt = m.alt;
    img.width = 112;
    img.height = 112;
    img.style.width = "clamp(72px, 18vw, 112px)";
    img.style.height = "auto";
    img.style.objectFit = "contain";
    img.style.filter = "drop-shadow(0 8px 14px rgba(25, 48, 34, 0.14))";
    mascotsRow.appendChild(img);
  }
  card.appendChild(mascotsRow);

  if (sectionLabel) {
    const badge = document.createElement("span");
    badge.textContent = `${sectionLabel} · 2D-режим`;
    badge.style.display = "inline-block";
    badge.style.padding = "4px 12px";
    badge.style.borderRadius = "999px";
    badge.style.background = "#eaf6e8";
    badge.style.color = "#246e1d";
    badge.style.fontSize = "12px";
    badge.style.fontWeight = "700";
    card.appendChild(badge);
  }

  const msg = document.createElement("p");
  msg.textContent = WEBGL_FALLBACK_TEXT;
  msg.style.margin = "0";
  msg.style.fontSize = "clamp(13.5px, 3.6vw, 15px)";
  msg.style.lineHeight = "1.45";
  msg.style.fontWeight = "700";
  msg.style.color = "#1b3122";
  card.appendChild(msg);

  stage.appendChild(card);
  container.appendChild(stage);
}
