/**
 * Original lightweight inline SVG badges & trophy artwork for X5 Charity Hub
 * ("Челленджи и Ачивки") — 100% X5 / БФ "Выручаем" identity.
 */

export function renderX5BannerArtSvg(): string {
  return `<svg viewBox="0 0 220 96" width="220" height="96" fill="none" aria-hidden="true">
    <defs>
      <linearGradient id="x5c1" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#f8fafc"/>
        <stop offset="55%" stop-color="#cbd5e1"/>
        <stop offset="100%" stop-color="#94a3b8"/>
      </linearGradient>
      <linearGradient id="x5g1" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#5faf2d"/>
        <stop offset="100%" stop-color="#008d30"/>
      </linearGradient>
    </defs>
    <!-- Green & crimson charity hearts -->
    <path d="M26 24c3-4 9-3 11 2 2 4 0 9-11 16C15 35 13 30 15 26c2-5 8-6 11-2z" fill="#5faf2d"/>
    <path d="M52 14c2.4-3.2 7.2-2.4 8.8 1.6 1.6 3.2 0 7.2-8.8 12.8C43.2 22.8 41.6 18.8 43.2 15.6c1.6-4 6.4-4.8 8.8-1.6z" fill="#84cc16"/>
    <path d="M188 52c3.2-4.2 9.6-3.2 11.6 2.1 2.1 4.2 0 9.5-11.6 17-11.6-7.5-13.7-12.8-11.6-17 2-5.3 8.4-6.3 11.6-2.1z" fill="#e30613"/>
    <!-- Foreground X5 silver club coin -->
    <g transform="translate(110 52) rotate(-14)">
      <circle cx="0" cy="0" r="35" fill="url(#x5c1)" stroke="#ffffff" stroke-width="2.5"/>
      <circle cx="0" cy="0" r="27" fill="#e2e8f0" stroke="#94a3b8" stroke-width="1.5"/>
      <path d="M-12 -10 L-4 0 L-12 10 M-2 -10 L-10 0 L-2 10" stroke="url(#x5g1)" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M13 -10 H4 V-1 H9.5 C13 -1 15 1.5 15 4.8 C15 8.5 12.2 10.5 8 10.5 C5 10.5 3.2 9.4 2 7.8" stroke="url(#x5g1)" stroke-width="3.8" stroke-linecap="round" stroke-linejoin="round"/>
    </g>
    <!-- Small floating coin -->
    <g transform="translate(160 27) rotate(12)">
      <circle cx="0" cy="0" r="20" fill="url(#x5c1)" stroke="#ffffff" stroke-width="1.8"/>
      <circle cx="0" cy="0" r="14.5" fill="none" stroke="#94a3b8" stroke-width="1.2"/>
      <path d="M-4 -4 L4 4 M4 -4 L-4 4" stroke="#008d30" stroke-width="2.8" stroke-linecap="round"/>
    </g>
  </svg>`;
}

export function renderDeckEmblemSvg(key: string): string {
  const icons: Record<string, string> = {
    holiday_basket: `<svg viewBox="0 0 48 48" width="44" height="44" fill="none"><rect width="48" height="48" rx="14" fill="#fde8ea"/><path d="M12 22h24l-2.5 13a3 3 0 0 1-3 2.5h-13a3 3 0 0 1-3-2.5L12 22z" fill="#e30613"/><path d="M9 20h30v4H9z" rx="2" fill="#008d30"/><path d="M24 20V37M18 14l6 6 6-6" stroke="#ffffff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    care_heart: `<svg viewBox="0 0 48 48" width="44" height="44" fill="none"><rect width="48" height="48" rx="14" fill="#e8f5df"/><path d="M24 36s-11-6.8-11-14.5a6.5 6.5 0 0 1 11-4.6 6.5 6.5 0 0 1 11 4.6C35 29.2 24 36 24 36z" fill="#5faf2d"/><circle cx="19" cy="20" r="2.2" fill="#ffffff" opacity="0.7"/></svg>`,
    games_wheel: `<svg viewBox="0 0 48 48" width="44" height="44" fill="none"><rect width="48" height="48" rx="14" fill="#e0f2fe"/><circle cx="24" cy="24" r="13" fill="#008d30" stroke="#fde047" stroke-width="2.5"/><path d="M24 11v26M11 24h26" stroke="#ffffff" stroke-width="2"/><circle cx="24" cy="24" r="4.5" fill="#fde047"/></svg>`,
    deeds_car: `<svg viewBox="0 0 48 48" width="44" height="44" fill="none"><rect width="48" height="48" rx="14" fill="#eef7ec"/><path d="M10 27l3-9h22l3 9v6H10v-6z" fill="#008d30"/><circle cx="16" cy="34" r="4" fill="#193022"/><circle cx="32" cy="34" r="4" fill="#193022"/><rect x="15" y="20" width="18" height="5" rx="2" fill="#dcfce7"/></svg>`,
    stm_shelf: `<svg viewBox="0 0 48 48" width="44" height="44" fill="none"><rect width="48" height="48" rx="14" fill="#fef3c7"/><rect x="11" y="26" width="26" height="4" rx="2" fill="#92400e"/><rect x="14" y="13" width="8" height="13" rx="2" fill="#5faf2d"/><rect x="25" y="16" width="9" height="10" rx="2" fill="#e30613"/></svg>`,
    xp_stars: `<svg viewBox="0 0 48 48" width="44" height="44" fill="none"><rect width="48" height="48" rx="14" fill="#ecfdf5"/><circle cx="24" cy="24" r="14" fill="#008d30"/><path d="M24 14l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L24 28.8l-5.8 3.1 1.1-6.5-4.7-4.6 6.5-.9L24 14z" fill="#fde047"/></svg>`,
  };
  return icons[key] || icons.xp_stars;
}

export function renderAchievementTrophySvg(svgKey = "holiday"): string {
  const art: Record<string, string> = {
    room: `<svg viewBox="0 0 96 86" width="90" height="80" fill="none"><rect x="18" y="34" width="60" height="28" rx="10" fill="#5faf2d"/><rect x="14" y="42" width="12" height="22" rx="6" fill="#008d30"/><rect x="70" y="42" width="12" height="22" rx="6" fill="#008d30"/><rect x="26" y="20" width="44" height="20" rx="8" fill="#8ae34d"/><rect x="24" y="62" width="7" height="9" rx="3" fill="#78350f"/><rect x="65" y="62" width="7" height="9" rx="3" fill="#78350f"/></svg>`,
    bathroom: `<svg viewBox="0 0 96 86" width="90" height="80" fill="none"><circle cx="48" cy="48" r="22" fill="#bae6fd"/><circle cx="34" cy="30" r="10" fill="#e0f2fe" stroke="#38bdf8" stroke-width="2"/><circle cx="64" cy="28" r="7" fill="#dcfce7" stroke="#5faf2d" stroke-width="2"/><circle cx="56" cy="56" r="11" fill="#ffffff" opacity="0.85"/><path d="M36 48c0-6.6 5.4-12 12-12" stroke="#ffffff" stroke-width="3" stroke-linecap="round"/></svg>`,
    games: `<svg viewBox="0 0 96 86" width="90" height="80" fill="none"><rect x="16" y="26" width="64" height="36" rx="18" fill="#193022"/><circle cx="32" cy="44" r="9" fill="#5faf2d"/><path d="M32 39v10M27 44h10" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round"/><circle cx="60" cy="40" r="3.5" fill="#fde047"/><circle cx="68" cy="47" r="3.5" fill="#e30613"/><circle cx="57" cy="48" r="3.5" fill="#38bdf8"/></svg>`,
    deeds: `<svg viewBox="0 0 96 86" width="90" height="80" fill="none"><path d="M16 50l8-20h48l8 20v14H16V50z" fill="#f8fafc" stroke="#cbd5e1" stroke-width="2"/><path d="M26 34h44l5 12H21l5-12z" fill="#bae6fd"/><rect x="16" y="51" width="64" height="6" fill="#5faf2d"/><circle cx="30" cy="66" r="9" fill="#193022"/><circle cx="30" cy="66" r="4" fill="#e2e8f0"/><circle cx="66" cy="66" r="9" fill="#193022"/><circle cx="66" cy="66" r="4" fill="#e2e8f0"/></svg>`,
    shelf: `<svg viewBox="0 0 96 86" width="90" height="80" fill="none"><rect x="16" y="56" width="64" height="9" rx="4" fill="#d97706"/><rect x="24" y="24" width="18" height="32" rx="5" fill="#5faf2d"/><rect x="46" y="29" width="26" height="27" rx="5" fill="#e30613"/><circle cx="33" cy="37" r="4.5" fill="#ffffff"/><path d="M59 38c1.5-2 4.5-1.5 5.5 1 1 2 0 4.5-5.5 8.5-5.5-4-6.5-6.5-5.5-8.5 1-2.5 4-3 5.5-1z" fill="#ffffff"/></svg>`,
    kitchen: `<svg viewBox="0 0 96 86" width="90" height="80" fill="none"><circle cx="44" cy="48" r="24" fill="#334155"/><circle cx="44" cy="48" r="19" fill="#475569"/><rect x="64" y="45" width="20" height="7" rx="3.5" fill="#1e293b"/><circle cx="40" cy="47" r="8" fill="#ffffff"/><circle cx="41" cy="47" r="4.5" fill="#f59e0b"/><circle cx="52" cy="42" r="4" fill="#5faf2d"/></svg>`,
    holiday: `<svg viewBox="0 0 96 86" width="90" height="80" fill="none"><rect x="22" y="34" width="52" height="36" rx="8" fill="#e30613"/><rect x="18" y="26" width="60" height="12" rx="5" fill="#ef4444"/><rect x="44" y="26" width="8" height="44" fill="#fde047"/><rect x="22" y="47" width="52" height="7" fill="#fde047"/><path d="M48 26c-8-10-18-6-13 0M48 26c8-10 18-6 13 0" stroke="#fde047" stroke-width="4" stroke-linecap="round"/></svg>`,
    ecosystem: `<svg viewBox="0 0 96 86" width="90" height="80" fill="none"><circle cx="48" cy="44" r="26" fill="#008d30"/><path d="M48 22l6.2 12.6 13.8 2-10 9.7 2.4 13.7L48 53.5 35.6 60 38 46.3l-10-9.7 13.8-2L48 22z" fill="#fde047"/><circle cx="72" cy="24" r="6" fill="#e30613" stroke="#ffffff" stroke-width="2"/></svg>`,
  };
  return art[svgKey] || art.holiday;
}

export function renderTierStarBadgeSvg(tier = 1, claimed = false): string {
  const fill = claimed ? "#16a34a" : tier >= 3 ? "#f59e0b" : tier === 2 ? "#008d30" : "#b45309";
  const rim = claimed ? "#dcfce7" : "#fef3c7";
  return `<svg viewBox="0 0 36 36" width="32" height="32" fill="none" aria-label="Уровень ${tier}">
    <path d="M18 3l4.3 8.7 9.6 1.4-6.9 6.8 1.6 9.6L18 25l-8.6 4.5 1.6-9.6-6.9-6.8 9.6-1.4L18 3z" fill="${fill}" stroke="${rim}" stroke-width="1.8" stroke-linejoin="round"/>
    <text x="18" y="20.5" text-anchor="middle" fill="#ffffff" font-size="11" font-weight="900">${claimed ? "✓" : tier}</text>
  </svg>`;
}
