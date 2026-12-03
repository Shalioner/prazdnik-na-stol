/* X5 · Выручаем — Glossy 2.5D/3D Vector Sprite Library (Glossy X5 Dobro aesthetic)
   Zero system emojis inside games; pre-rendered to offscreen canvases for 60 FPS! */

const SVG_DEFS: Record<string, string> = {
    mandarin: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <radialGradient id="mG" cx="35%" cy="30%" r="70%"><stop offset="0%" stop-color="#ffd166"/><stop offset="55%" stop-color="#ff8c1a"/><stop offset="100%" stop-color="#e05a00"/></radialGradient>
        <linearGradient id="mL" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#8ce043"/><stop offset="100%" stop-color="#3c8a16"/></linearGradient>
      </defs>
      <ellipse cx="50" cy="88" rx="28" ry="6" fill="rgba(180,80,0,0.18)"/>
      <circle cx="50" cy="54" r="32" fill="url(#mG)"/>
      <ellipse cx="38" cy="40" rx="11" ry="7" transform="rotate(-25 38 40)" fill="rgba(255,255,255,0.45)"/>
      <circle cx="66" cy="64" r="3" fill="rgba(255,255,255,0.22)"/>
      <path d="M50 24 C50 16 55 12 60 12" stroke="#5a3812" stroke-width="4" stroke-linecap="round" fill="none"/>
      <path d="M52 22 C62 10 78 14 76 26 C67 30 56 28 52 22Z" fill="url(#mL)"/>
      <path d="M55 21 C63 17 70 19 72 23" stroke="rgba(255,255,255,0.45)" stroke-width="1.8" stroke-linecap="round" fill="none"/>
    </svg>`,

    milk: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="mkB" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="#ffffff"/><stop offset="55%" stop-color="#eef7ff"/><stop offset="100%" stop-color="#cde5ff"/></linearGradient>
        <linearGradient id="mkC" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#48b8ff"/><stop offset="100%" stop-color="#0284c7"/></linearGradient>
      </defs>
      <ellipse cx="50" cy="90" rx="22" ry="5" fill="rgba(2,132,199,0.16)"/>
      <g transform="rotate(-8 50 54)">
        <rect x="33" y="34" width="34" height="52" rx="12" fill="url(#mkB)" stroke="#d8ecff" stroke-width="1.5"/>
        <path d="M38 35 L42 22 L58 22 L62 35 Z" fill="url(#mkB)"/>
        <rect x="40" y="14" width="20" height="10" rx="4" fill="url(#mkC)"/>
        <rect x="36" y="48" width="28" height="22" rx="6" fill="url(#mkC)"/>
        <rect x="42" y="54" width="16" height="4" rx="2" fill="rgba(255,255,255,0.9)"/>
        <rect x="45" y="61" width="10" height="3" rx="1.5" fill="rgba(255,255,255,0.65)"/>
        <rect x="38" y="38" width="5" height="40" rx="2.5" fill="rgba(255,255,255,0.75)"/>
      </g>
    </svg>`,

    chicken: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <radialGradient id="ckG" cx="35%" cy="30%" r="70%"><stop offset="0%" stop-color="#f7b267"/><stop offset="55%" stop-color="#d97724"/><stop offset="100%" stop-color="#9a4308"/></radialGradient>
      </defs>
      <ellipse cx="52" cy="86" rx="26" ry="6" fill="rgba(154,67,8,0.18)"/>
      <g transform="rotate(-22 50 52)">
        <rect x="14" y="45" width="30" height="11" rx="5.5" fill="#fff7ed" stroke="#fed7aa" stroke-width="1.5"/>
        <circle cx="15" cy="46" r="6" fill="#fff7ed"/>
        <circle cx="15" cy="55" r="6" fill="#fff7ed"/>
        <path d="M36 40 C48 24 84 26 84 50 C84 74 48 76 36 60 C31 54 31 46 36 40Z" fill="url(#ckG)"/>
        <ellipse cx="56" cy="40" rx="12" ry="6" transform="rotate(-14 56 40)" fill="rgba(255,255,255,0.34)"/>
      </g>
    </svg>`,

    salad: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="slB" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#ffffff"/><stop offset="100%" stop-color="#dce8d5"/></linearGradient>
        <radialGradient id="slM" cx="45%" cy="35%" r="65%"><stop offset="0%" stop-color="#fff8d6"/><stop offset="100%" stop-color="#e9d8a6"/></radialGradient>
      </defs>
      <ellipse cx="50" cy="86" rx="30" ry="6" fill="rgba(36,87,14,0.16)"/>
      <ellipse cx="50" cy="47" rx="33" ry="18" fill="url(#slM)"/>
      <circle cx="38" cy="44" r="5" fill="#5faf2d"/>
      <circle cx="52" cy="40" r="5" fill="#5faf2d"/>
      <circle cx="63" cy="46" r="4.5" fill="#5faf2d"/>
      <rect x="43" y="44" width="7" height="7" rx="2" fill="#f97316"/>
      <rect x="55" y="47" width="6" height="6" rx="2" fill="#f97316"/>
      <circle cx="48" cy="51" r="4" fill="#ef4444"/>
      <path d="M16 49 C16 74 31 84 50 84 C69 84 84 74 84 49 Z" fill="url(#slB)" stroke="#cde0c2" stroke-width="1.5"/>
      <path d="M22 54 C30 62 70 62 78 54" stroke="#5faf2d" stroke-width="4" stroke-linecap="round" fill="none"/>
      <ellipse cx="32" cy="66" rx="5" ry="11" transform="rotate(-18 32 66)" fill="rgba(255,255,255,0.65)"/>
    </svg>`,

    tea: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="teB" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#7cd643"/><stop offset="100%" stop-color="#3c8a16"/></linearGradient>
      </defs>
      <ellipse cx="48" cy="88" rx="24" ry="5" fill="rgba(60,138,22,0.18)"/>
      <path d="M36 28 C33 21 39 17 37 11" stroke="#94d82d" stroke-width="3.2" stroke-linecap="round" fill="none" opacity="0.7"/>
      <path d="M49 26 C46 19 52 15 50 9" stroke="#94d82d" stroke-width="3.2" stroke-linecap="round" fill="none" opacity="0.85"/>
      <path d="M62 28 C59 21 65 17 63 11" stroke="#94d82d" stroke-width="3.2" stroke-linecap="round" fill="none" opacity="0.7"/>
      <path d="M70 44 C82 44 84 66 70 68" stroke="#4d9d22" stroke-width="7" stroke-linecap="round" fill="none"/>
      <rect x="24" y="34" width="48" height="48" rx="16" fill="url(#teB)"/>
      <ellipse cx="48" cy="36" rx="22" ry="6" fill="#d9f99d"/>
      <ellipse cx="48" cy="36" rx="17" ry="4" fill="#b45309"/>
      <rect x="30" y="46" width="6" height="26" rx="3" fill="rgba(255,255,255,0.38)"/>
      <circle cx="52" cy="58" r="9" fill="rgba(255,255,255,0.25)"/>
      <text x="52" y="62" text-anchor="middle" font-family="Inter,sans-serif" font-weight="800" font-size="10" fill="#fff">X5</text>
    </svg>`,

    cake: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="caI" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#ff85a1"/><stop offset="100%" stop-color="#e30613"/></linearGradient>
        <linearGradient id="caS" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#fff1d0"/><stop offset="100%" stop-color="#f3c677"/></linearGradient>
      </defs>
      <ellipse cx="50" cy="87" rx="30" ry="6" fill="rgba(227,6,19,0.16)"/>
      <path d="M18 46 L82 46 L82 78 C82 81 79 83 75 83 L25 83 C21 83 18 81 18 78 Z" fill="url(#caS)"/>
      <rect x="18" y="61" width="64" height="7" fill="#ff758f"/>
      <path d="M16 46 C16 36 30 30 50 30 C70 30 84 36 84 46 C84 52 76 54 72 49 C68 55 58 55 54 49 C48 56 38 55 34 49 C28 54 16 53 16 46 Z" fill="#ffffff" stroke="#ffe4e6" stroke-width="1.5"/>
      <circle cx="50" cy="25" r="11" fill="url(#caI)"/>
      <ellipse cx="46" cy="21" rx="3.5" ry="2.2" transform="rotate(-25 46 21)" fill="rgba(255,255,255,0.6)"/>
      <path d="M51 14 C55 9 62 10 64 14" stroke="#5faf2d" stroke-width="3" stroke-linecap="round" fill="none"/>
    </svg>`,

    gift: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="gfB" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#ff4d6d"/><stop offset="100%" stop-color="#c9184a"/></linearGradient>
        <linearGradient id="gfR" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#ffe066"/><stop offset="100%" stop-color="#f59e0b"/></linearGradient>
      </defs>
      <ellipse cx="50" cy="89" rx="28" ry="6" fill="rgba(201,24,74,0.18)"/>
      <rect x="22" y="40" width="56" height="44" rx="10" fill="url(#gfB)"/>
      <rect x="18" y="31" width="64" height="16" rx="7" fill="#ff5c7a"/>
      <rect x="44" y="31" width="12" height="53" fill="url(#gfR)"/>
      <rect x="22" y="56" width="56" height="10" fill="url(#gfR)"/>
      <path d="M50 31 C38 14 24 22 33 31 Z" fill="url(#gfR)"/>
      <path d="M50 31 C62 14 76 22 67 31 Z" fill="url(#gfR)"/>
      <circle cx="50" cy="30" r="6" fill="#ffd166"/>
      <rect x="26" y="45" width="5" height="32" rx="2.5" fill="rgba(255,255,255,0.28)"/>
    </svg>`,

    apple: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <radialGradient id="apG" cx="35%" cy="30%" r="72%"><stop offset="0%" stop-color="#a3e635"/><stop offset="55%" stop-color="#5faf2d"/><stop offset="100%" stop-color="#2e6f10"/></radialGradient>
      </defs>
      <ellipse cx="50" cy="88" rx="25" ry="5.5" fill="rgba(46,111,16,0.18)"/>
      <path d="M50 31 C34 24 18 38 22 60 C26 78 39 86 50 82 C61 86 74 78 78 60 C82 38 66 24 50 31Z" fill="url(#apG)"/>
      <ellipse cx="36" cy="44" rx="8" ry="13" transform="rotate(-18 36 44)" fill="rgba(255,255,255,0.36)"/>
      <path d="M50 31 C50 21 54 15 59 13" stroke="#6b4226" stroke-width="4" stroke-linecap="round" fill="none"/>
      <path d="M52 24 C63 14 75 18 72 28 C64 31 56 29 52 24Z" fill="#84cc16"/>
    </svg>`,

    cheese: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="chG" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#ffe66d"/><stop offset="100%" stop-color="#f59e0b"/></linearGradient>
      </defs>
      <ellipse cx="50" cy="86" rx="30" ry="6" fill="rgba(245,158,11,0.18)"/>
      <path d="M18 48 L74 26 L84 48 L84 74 C84 78 80 80 76 80 L24 80 C20 80 18 77 18 73 Z" fill="url(#chG)"/>
      <path d="M18 48 L74 26 L84 48 Z" fill="#fff3b0"/>
      <circle cx="38" cy="62" r="7" fill="#d97706" opacity="0.45"/>
      <circle cx="62" cy="58" r="5" fill="#d97706" opacity="0.45"/>
      <circle cx="52" cy="71" r="4" fill="#d97706" opacity="0.45"/>
      <circle cx="72" cy="70" r="3.5" fill="#d97706" opacity="0.45"/>
    </svg>`,

    chizhik: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <radialGradient id="czG" cx="35%" cy="28%" r="70%"><stop offset="0%" stop-color="#fff3b0"/><stop offset="55%" stop-color="#facc15"/><stop offset="100%" stop-color="#ca8a04"/></radialGradient>
      </defs>
      <circle cx="50" cy="50" r="40" fill="url(#czG)" stroke="#ffffff" stroke-width="4"/>
      <circle cx="50" cy="50" r="31" fill="none" stroke="rgba(255,255,255,0.55)" stroke-width="2" stroke-dasharray="6 4"/>
      <circle cx="50" cy="43" r="15" fill="#fef08a"/>
      <circle cx="44" cy="41" r="2.5" fill="#1c1917"/>
      <circle cx="56" cy="41" r="2.5" fill="#1c1917"/>
      <polygon points="50,45 45,50 55,50" fill="#ea580c"/>
      <rect x="26" y="57" width="48" height="17" rx="8.5" fill="#1c1917"/>
      <text x="50" y="69" text-anchor="middle" font-family="Inter,sans-serif" font-weight="800" font-size="11" fill="#fde047">×1.1</text>
    </svg>`,

    magnet: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="mgG" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#6366f1"/><stop offset="100%" stop-color="#4338ca"/></linearGradient>
      </defs>
      <circle cx="50" cy="50" r="40" fill="#eef2ff" stroke="#6366f1" stroke-width="3.5"/>
      <path d="M32 30 L32 54 C32 65 40 73 50 73 C60 73 68 65 68 54 L68 30" stroke="url(#mgG)" stroke-width="14" stroke-linecap="butt" fill="none"/>
      <rect x="25" y="24" width="14" height="11" rx="3" fill="#e2e8f0"/>
      <rect x="61" y="24" width="14" height="11" rx="3" fill="#e2e8f0"/>
    </svg>`,

    // Spiky hazard sphere sprite
    bad: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <radialGradient id="bdG" cx="35%" cy="30%" r="72%"><stop offset="0%" stop-color="#ff8fa3"/><stop offset="55%" stop-color="#e30613"/><stop offset="100%" stop-color="#880410"/></radialGradient>
      </defs>
      <g stroke="#e30613" stroke-width="5" stroke-linecap="round">
        <line x1="50" y1="12" x2="50" y2="24"/><line x1="50" y1="76" x2="50" y2="88"/>
        <line x1="12" y1="50" x2="24" y2="50"/><line x1="76" y1="50" x2="88" y2="50"/>
        <line x1="23" y1="23" x2="31" y2="31"/><line x1="69" y1="69" x2="77" y2="77"/>
        <line x1="77" y1="23" x2="69" y2="31"/><line x1="31" y1="69" x2="23" y2="77"/>
      </g>
      <circle cx="50" cy="11" r="4.5" fill="#ff758f"/><circle cx="50" cy="89" r="4.5" fill="#ff758f"/>
      <circle cx="11" cy="50" r="4.5" fill="#ff758f"/><circle cx="89" cy="50" r="4.5" fill="#ff758f"/>
      <circle cx="22" cy="22" r="4" fill="#ff758f"/><circle cx="78" cy="78" r="4" fill="#ff758f"/>
      <circle cx="78" cy="22" r="4" fill="#ff758f"/><circle cx="22" cy="78" r="4" fill="#ff758f"/>
      <circle cx="50" cy="50" r="28" fill="url(#bdG)"/>
      <ellipse cx="40" cy="39" rx="9" ry="5.5" transform="rotate(-25 40 39)" fill="rgba(255,255,255,0.4)"/>
      <path d="M41 44 L59 56 M59 44 L41 56" stroke="#ffffff" stroke-width="4.5" stroke-linecap="round"/>
    </svg>`,

    badge5ka: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <defs><radialGradient id="b5" cx="35%" cy="30%" r="72%"><stop offset="0%" stop-color="#ff4d5a"/><stop offset="100%" stop-color="#c90612"/></radialGradient></defs>
      <circle cx="50" cy="52" r="36" fill="url(#b5)" stroke="#fff" stroke-width="4"/>
      <path d="M52 16 C64 8 75 13 71 23 C63 26 55 24 52 16Z" fill="#5faf2d"/>
      <text x="50" y="65" text-anchor="middle" font-family="Inter,sans-serif" font-weight="900" font-size="38" fill="#fff">5</text>
    </svg>`,

    badgePerek: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <defs><radialGradient id="bp" cx="35%" cy="30%" r="72%"><stop offset="0%" stop-color="#7cd643"/><stop offset="100%" stop-color="#2e7d14"/></radialGradient></defs>
      <circle cx="50" cy="50" r="36" fill="url(#bp)" stroke="#fff" stroke-width="4"/>
      <circle cx="50" cy="36" r="10" fill="#fff" opacity="0.92"/>
      <circle cx="36" cy="52" r="10" fill="#fff" opacity="0.92"/>
      <circle cx="64" cy="52" r="10" fill="#fff" opacity="0.92"/>
      <circle cx="50" cy="64" r="10" fill="#fff" opacity="0.92"/>
    </svg>`,

    badgeFund: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <defs><radialGradient id="bf" cx="35%" cy="30%" r="72%"><stop offset="0%" stop-color="#6ee7b7"/><stop offset="100%" stop-color="#059669"/></radialGradient></defs>
      <circle cx="50" cy="50" r="36" fill="url(#bf)" stroke="#fff" stroke-width="4"/>
      <path d="M50 69 C50 69 29 56 29 42 C29 34 35 29 42 29 C46 29 49 31 50 34 C51 31 54 29 58 29 C65 29 71 34 71 42 C71 56 50 69 50 69Z" fill="#fff"/>
    </svg>`,

    basketIcon: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <defs><linearGradient id="bkG" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#76cf3c"/><stop offset="100%" stop-color="#448c19"/></linearGradient></defs>
      <path d="M30 42 C30 22 70 22 70 42" stroke="#24570e" stroke-width="6" fill="none" stroke-linecap="round"/>
      <path d="M16 42 L84 42 L74 82 C73 85 70 87 67 87 L33 87 C30 87 27 85 26 82 Z" fill="url(#bkG)" stroke="#fff" stroke-width="3"/>
      <rect x="33" y="56" width="34" height="16" rx="8" fill="#fff"/>
      <text x="50" y="68" text-anchor="middle" font-family="Inter,sans-serif" font-weight="800" font-size="11" fill="#448c19">X5</text>
    </svg>`,

    // Match-3 Special (4 in a row): Festive 3D Pyaterochka Line-Blaster
    special5ka: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <radialGradient id="s5G" cx="35%" cy="28%" r="72%"><stop offset="0%" stop-color="#ff6b78"/><stop offset="55%" stop-color="#e30613"/><stop offset="100%" stop-color="#99020b"/></radialGradient>
        <linearGradient id="s5Ring" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#ffe066"/><stop offset="100%" stop-color="#f59e0b"/></linearGradient>
      </defs>
      <circle cx="50" cy="52" r="42" fill="url(#s5Ring)" opacity="0.32"/>
      <path d="M6 52 L20 43 L20 61 Z" fill="#f59e0b"/>
      <path d="M94 52 L80 43 L80 61 Z" fill="#f59e0b"/>
      <circle cx="50" cy="52" r="33" fill="url(#s5G)" stroke="#ffe066" stroke-width="4"/>
      <path d="M51 19 C64 9 77 15 73 26 C64 29 55 27 51 19Z" fill="#65c429" stroke="#fff" stroke-width="1.5"/>
      <ellipse cx="38" cy="39" rx="9" ry="5" transform="rotate(-25 38 39)" fill="rgba(255,255,255,0.35)"/>
      <text x="50" y="65" text-anchor="middle" font-family="Inter,sans-serif" font-weight="900" font-size="38" fill="#ffffff">5</text>
    </svg>`,

    // Match-3 Special (5 in a row): Festive 3D Perekrestok Super-Star Blaster
    specialPerek: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <radialGradient id="spG" cx="35%" cy="28%" r="72%"><stop offset="0%" stop-color="#a3f054"/><stop offset="55%" stop-color="#5faf2d"/><stop offset="100%" stop-color="#24570e"/></radialGradient>
        <linearGradient id="spStar" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#fff3b0"/><stop offset="100%" stop-color="#f59e0b"/></linearGradient>
      </defs>
      <polygon points="50,4 61,32 92,32 67,50 76,80 50,62 24,80 33,50 8,32 39,32" fill="url(#spStar)" opacity="0.55"/>
      <circle cx="50" cy="50" r="33" fill="url(#spG)" stroke="#ffe066" stroke-width="4.5"/>
      <circle cx="50" cy="37" r="9.5" fill="#ffffff" opacity="0.95"/>
      <circle cx="37" cy="50" r="9.5" fill="#ffffff" opacity="0.95"/>
      <circle cx="63" cy="50" r="9.5" fill="#ffffff" opacity="0.95"/>
      <circle cx="50" cy="63" r="9.5" fill="#ffffff" opacity="0.95"/>
      <circle cx="50" cy="50" r="7" fill="#ffe066"/>
    </svg>`,
  };

  // Pre-rendered offscreen Image objects for zero-lag 60 FPS Canvas drawImage()
  const imageCache: Record<string, HTMLImageElement> = {};
  const readyPromises: Promise<HTMLImageElement | null>[] = [];

  if (typeof Image !== "undefined") {
    for (const [key, svg] of Object.entries(SVG_DEFS)) {
      const img = new Image();
      const url = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
      const p = new Promise<HTMLImageElement | null>((resolve) => {
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
      });
      img.src = url;
      imageCache[key] = img;
      readyPromises.push(p);
    }
  }

  export function productSpriteKey(product?: { id?: string; tags?: string[] } | null): string {
    const id = String(product?.id || "");
    const tags = product?.tags || [];
    if (id.includes("mandarin") || id.includes("tangerin") || id.includes("orange")) return "mandarin";
    if (id.includes("apple")) return "apple";
    if (id.includes("bread") || id.includes("buckwheat")) return "bread";
    if (id.includes("sweet")) return "gift";
    if (id.includes("cake") || id.includes("cookie") || id.includes("chocolate") || id.includes("zephyr")) return "cake";
    if (id.includes("chicken") || id.includes("turkey") || id.includes("meat") || id.includes("fish") || id.includes("sausage") || id.includes("herring")) return "chicken";
    if (id.includes("milk") || id.includes("kefir") || id.includes("cream") || id.includes("butter") || id.includes("oil")) return "milk";
    if (id.includes("cheese") || id.includes("tvorog") || id.includes("egg")) return "cheese";
    if (id.includes("tea") || id.includes("coffee") || id.includes("juice")) return "tea";
    if (tags.includes("salad") || tags.includes("base")) return "salad";
    if (tags.includes("hot") || tags.includes("protein")) return "chicken";
    if (tags.includes("fruit")) return "mandarin";
    return "apple";
  }


export const X5Sprites = {
  svg(key: string): string { return SVG_DEFS[key] || SVG_DEFS.apple; },
  img(key: string): HTMLImageElement { return imageCache[key] || imageCache.apple; },
  ready: Promise.all(readyPromises),
  productSpriteKey,
};

if (typeof window !== "undefined") {
  (window as unknown as Record<string, unknown>).X5Sprites = X5Sprites;
}
