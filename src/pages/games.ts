import { X5Sprites } from "../game/sprites";
import { X5GamesEngine } from "../game/gamesEngine.js";
import { apiClient } from "../core/transport";
import { parsePreviewVariant } from "../game/previews/types";
const byId = <T extends HTMLElement = any>(id: string): T => document.getElementById(id) as T;
import { attachSlidingPill, initX5Shell } from "../game/shell";

const activePreviewVariant = parsePreviewVariant(window.location.search);

let gender = "male";
let x5State: any = { cleanliness: 100, satiety: 64, x5Points: 2400 };
let leaderboard: any = null;
let cityLeaderboard: any = null;
let currentLeague = "all";
let currentTab = "games";
let regionsData: any = null;
let cleanupGame: any = null;
let wheelRotation = 0;
let isSpinning = false;
let wheelEntries: any[] = [];
let sliceRanges: any[] = [];
let activeModalCityId: any = null;
let newsFilter: "all" | "voted" = "all";

// Hydrate cover tiles once X5Sprites is ready
function hydrateCovers() {
  if (!X5Sprites) return;
  document.querySelectorAll<HTMLElement>("[data-cover]").forEach((cover) => {
    // Пилот: если включён ?preview=a|b|c, на карточке «Корзина доброты» плоские иконки заменяются живым canvas-превью
    if (activePreviewVariant && cover.closest('.game-card[data-play="basket"]')) return;
    if (cover.querySelector(".cover-tile")) return;
    const keys = (cover.getAttribute("data-cover") || "").split(",").filter(Boolean);
    const isAqua = cover.getAttribute("data-aqua") === "1";
    keys.forEach((k: any, idx: any) => {
      const tile = document.createElement("div");
      tile.className = "cover-tile" + (isAqua && idx !== 2 ? " aqua" : "");
      tile.innerHTML = X5Sprites.svg(k);
      cover.appendChild(tile);
    });
  });
}
window.addEventListener("DOMContentLoaded", hydrateCovers);
setTimeout(hydrateCovers, 50);

// Ленивая загрузка пилотного модуля превью ТОЛЬКО когда передан ?preview=a|b|c
if (activePreviewVariant) {
  import("../game/previews/index")
    .then(({ mountPilotGamePreviews }) => {
      mountPilotGamePreviews(activePreviewVariant);
    })
    .catch(() => {});
}

const speechEl = byId("speech-bubble");
const viewGames = byId("view-games");
const viewPersonal = byId("view-personal");
const viewCity = byId("view-city");
const tabGames = byId("tab-games");
const tabPersonal = byId("tab-personal");
const tabCity = byId("tab-city");
const stageBackdrop = byId("stage-backdrop");
const stageBox = byId("stage-box");
const stageTitle = byId("stage-title");
const stageBody = byId("stage-body");

let speechTimer: any = null;
function say(msg: any) {
  speechEl.textContent = msg;
  speechEl.classList.add("show");
  clearTimeout(speechTimer);
  speechTimer = setTimeout(() => speechEl.classList.remove("show"), 3200);
}
function mascotName() { return gender === "female" ? "Пятюша" : "Пятёрик"; }

const tabPill = attachSlidingPill(byId("main-tabs"), ".tab-btn", "active");
const leaguePill = attachSlidingPill(byId("league-filters"), "[data-league]", "active");

function setTab(name: any) {
  currentTab = name;
  const map = { games: [viewGames, "grid", tabGames], personal: [viewPersonal, "grid", tabPersonal], city: [viewCity, "grid", tabCity] };
  for (const [k, [el, disp, btn]] of Object.entries(map)) {
    const isCur = k === name;
    el.style.display = isCur ? disp : "none";
    btn.classList.toggle("active", isCur);
    if (isCur) {
      el.classList.remove("x5-view-enter");
      void el.offsetWidth;
      el.classList.add("x5-view-enter");
    }
  }
  tabPill.update(true);
  if (name === "city") requestAnimationFrame(() => leaguePill.update(false));
}
tabGames.onclick = () => setTab("games");
tabPersonal.onclick = () => setTab("personal");
tabCity.onclick = () => setTab("city");

function renderPersonalLeaderboard() {
  if (!leaderboard) return;
  byId("stat-rank-val").textContent = `#${leaderboard.userRank}`;
  byId("stat-clean-val").textContent = `${Math.round(x5State.cleanliness ?? 100)}%`;
  byId("stat-satiety-val").textContent = `${Math.round(x5State.satiety ?? 64)}%`;
  const flappyTitle = byId("flappy-card-title");
  if (flappyTitle) flappyTitle.textContent = gender === "female" ? "Полёт Пятюши" : "Полёт Пятёрика";

  const best = leaderboard.bestByGame || {};
  ["basket", "match3", "certificate", "memories", "flappy"].forEach((id) => {
    const el = byId(`best-${id}`);
    if (el) el.textContent = String(best[id] || 0);
  });

  byId("lb-week-title").textContent = `Личный рейтинг недели · ${leaderboard.weekKey}`;
  byId("lb-my-summary").textContent = `Место #${leaderboard.userRank} · ${leaderboard.userWeeklyScore} очков`;
  byId("lb-my-games").textContent = `Сыграно игр: ${leaderboard.gamesPlayed}`;
  byId("lb-rows").innerHTML = (leaderboard.entries || []).map((e: any) => `
    <div class="lb-row ${e.isMe ? "me" : ""} ${e.rank <= 3 ? "top" + e.rank : ""}">
      <div class="lb-rank">${e.rank}</div>
      <div><div class="lb-name">${e.name} ${e.isMe ? "· Ты" : ""}</div><div class="lb-sub">${e.city} · ${e.chain} · ${e.mascot}</div></div>
      <div class="lb-sub">${e.games} игр</div>
      <div class="lb-score">${e.score}</div>
    </div>
  `).join("");
  byId("lb-prizes").innerHTML = (leaderboard.prizes || []).map((p: any) => `<div class="prize-item"><b>${p.place}</b>${p.reward}</div>`).join("");
}

const WHEEL_GRADIENTS = [
  ["#72c938", "#478f1e"],
  ["#ff3847", "#bf0713"],
  ["#0fb84b", "#006e25"],
  ["#ffd138", "#d99b00"],
  ["#3b82f6", "#1d4ed8"],
  ["#14b8a6", "#0f766e"],
  ["#fb923c", "#c2410c"],
  ["#a855f7", "#6b21a8"],
  ["#22c55e", "#15803d"],
  ["#ec4899", "#9d174d"],
  ["#0ea5e9", "#0369a1"],
  ["#84cc16", "#4d7c0f"],
];

let freezeWheelAfterSpin = false;
function shortWheelCityName(name: any) {
  const clean = name.split(" (")[0].trim();
  if (clean === "Санкт-Петербург") return "СПб";
  if (clean === "Екатеринбург") return "Екб";
  return clean.slice(0, 9);
}

function renderRouletteWheel(entries: any, force = false) {
  const svg = byId("roulette-svg");
  const legend = byId("roulette-legend");
  if (!entries?.length || isSpinning) return;
  if (freezeWheelAfterSpin && !force) return;
  wheelEntries = entries.slice(0, 12);
  sliceRanges = [];
  const total = wheelEntries.reduce((s, e) => s + Math.max(1, e.fairnessPoints), 0);

  const defs = [`<defs>`];
  WHEEL_GRADIENTS.forEach(([c1, c2], idx) => {
    defs.push(`<radialGradient id="wg${idx}" cx="50%" cy="50%" r="70%"><stop offset="15%" stop-color="${c1}"/><stop offset="100%" stop-color="${c2}"/></radialGradient>`);
  });
  defs.push(`</defs>`);

  // Dark forest bezel ring & 24 lit warm rim LEDs
  const parts = [defs.join("")];
  parts.push(`<circle cx="0" cy="0" r="109" fill="#193022" stroke="#eab308" stroke-width="2.2"/>`);
  for (let b = 0; b < 24; b++) {
    const ba = (b / 24) * Math.PI * 2;
    const bx = Math.cos(ba) * 102.5, by = Math.sin(ba) * 102.5;
    parts.push(`<circle cx="${bx.toFixed(1)}" cy="${by.toFixed(1)}" r="2.2" fill="${b % 2 === 0 ? "#fde047" : "#fef9c3"}"/>`);
  }

  let curDeg = 0; // clockwise from 12 o'clock top pointer!
  const legendHtml: any[] = [];
  wheelEntries.forEach((c, idx) => {
    const share = Math.max(1, c.fairnessPoints) / total;
    const spanDeg = share * 360;
    const startDeg = curDeg;
    const endDeg = curDeg + spanDeg;
    curDeg = endDeg;
    sliceRanges.push({ id: c.id, name: c.name, startDeg, endDeg, midDeg: (startDeg + endDeg) / 2 });

    const a0 = ((startDeg - 90) * Math.PI) / 180;
    const a1 = ((endDeg - 90) * Math.PI) / 180;
    const R = 96;
    const x0 = Math.cos(a0) * R, y0 = Math.sin(a0) * R;
    const x1 = Math.cos(a1) * R, y1 = Math.sin(a1) * R;
    const large = spanDeg > 180 ? 1 : 0;
    const gIdx = idx % WHEEL_GRADIENTS.length;
    const flatCol = WHEEL_GRADIENTS[gIdx][0];
    parts.push(`<path d="M0,0 L${x0.toFixed(2)},${y0.toFixed(2)} A${R},${R} 0 ${large},1 ${x1.toFixed(2)},${y1.toFixed(2)} Z" fill="url(#wg${gIdx})" stroke="#ffffff" stroke-width="1.6"/>`);

    if (spanDeg >= 16) {
      const mathMidDeg = (startDeg + endDeg) / 2 - 90;
      const normDeg = ((mathMidDeg % 360) + 360) % 360;
      const flip = normDeg > 90 && normDeg < 270;
      const rot = flip ? normDeg + 180 : normDeg;
      const rx = flip ? -60 : 60;
      const shortName = shortWheelCityName(c.name);
      parts.push(`<g transform="rotate(${rot.toFixed(1)})"><text x="${rx}" y="1" fill="#ffffff" font-size="${spanDeg > 28 ? 8.6 : 7.4}" font-weight="800" text-anchor="middle" dominant-baseline="middle" style="text-shadow:0 1px 2px rgba(0,0,0,0.45)">${shortName}</text></g>`);
    }
    legendHtml.push(`<div style="display:flex;justify-content:space-between;align-items:center;font-size:11.5px;">
      <span style="display:flex;align-items:center;gap:6px;"><span style="width:10px;height:10px;border-radius:3px;background:${flatCol};display:inline-block;"></span><b>${c.name}</b></span>
      <span>${c.winProbabilityPct}% · ×${c.fairnessCoef}</span>
    </div>`);
  });

  // Inner highlight rim + crisp medallion hub
  parts.push(`<circle cx="0" cy="0" r="96" fill="none" stroke="rgba(255,255,255,0.45)" stroke-width="1.5"/>`);
  parts.push(`<circle cx="0" cy="0" r="22" fill="#193022" stroke="#fde047" stroke-width="2.8"/>`);
  parts.push(`<circle cx="0" cy="0" r="18" fill="none" stroke="rgba(255,255,255,0.35)" stroke-width="1"/>`);
  parts.push(`<text x="0" y="1" fill="#ffffff" font-size="10" font-weight="900" text-anchor="middle" dominant-baseline="middle">X5</text>`);
  svg.innerHTML = parts.join("");
  legend.innerHTML = legendHtml.join("");
}

const projModal = byId("city-projects-modal");
const projToggleBtn = byId("btn-toggle-propose");
const projForm = byId("proj-propose-form");
byId("proj-modal-close").onclick = () => projModal.classList.remove("open");
projModal.addEventListener("click", (e: any) => { if (e.target === projModal) projModal.classList.remove("open"); });
projToggleBtn.onclick = () => {
  const show = projForm.style.display !== "flex";
  projForm.style.display = show ? "flex" : "none";
  projToggleBtn.textContent = show ? "Скрыть форму" : "+ Новый проект";
};

function openCityProjectsModal(cityId: any) {
  activeModalCityId = cityId;
  renderCityProjectsModal();
  projModal.classList.add("open");
}

function renderCityProjectsModal() {
  if (!activeModalCityId || !cityLeaderboard) return;
  const city = (cityLeaderboard.entries || []).find((c: any) => c.id === activeModalCityId);
  if (!city) return;
  byId("proj-modal-title").textContent = `Проекты города · ${city.name}`;
  byId("proj-modal-sub").textContent = `${city.leagueLabel} · ${city.activeMembers} участников · коэф. ×${city.fairnessCoef}`;
  const list = city.projects || [];
  byId("proj-modal-list").innerHTML = list.map((p: any) => {
    const latestNews = Array.isArray(p.news) && p.news.length ? p.news[0] : null;
    return `
    <div class="proj-card ${p.source === "community" ? "community" : ""}">
      <div class="x5-card-title">
        <span>${p.title}</span>
        <span class="proj-src ${p.source === "community" ? "community" : ""}">${p.source === "community" ? "От жителей" : "От X5"}</span>
      </div>
      <div class="x5-sub">${p.summary}</div>
      <div class="proj-meta">
        <span>${p.category}</span>
        <span>· ${p.beneficiaries}</span>
        <span>· ${Number(p.budgetRub || 950000).toLocaleString("ru-RU")} ₽</span>
        <span>· ${p.author}</span>
      </div>
      ${latestNews ? `
        <div class="news-proj-box">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:3px;">
            <b>📰 ${latestNews.weekLabel} (${latestNews.date}) · ${latestNews.status}</b>
            <span style="color:var(--x5-green-action);font-weight:800;">Прогресс ${latestNews.progressPct}%</span>
          </div>
          <div style="color:var(--x5-ink);font-weight:700;">${latestNews.headline}</div>
          <div class="x5-sub">${latestNews.details}</div>
        </div>
      ` : ""}
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:4px;flex-wrap:wrap;">
        <b style="font-size:12.5px;color:var(--x5-ink);">Голосов: ${p.votes}</b>
        <div style="display:flex;align-items:center;gap:6px;">
          ${p.userVoted ? `<span class="chip-pill" style="font-size:11px;background:#dcfce7;color:#15803d;">🔔 Сводки каждую неделю</span>` : ""}
          <button type="button" class="${p.userVoted ? "btn-secondary" : "btn-primary"}" data-vote-proj="${p.id}" ${p.userVoted ? "disabled" : ""}>
            ${p.userVoted ? "✓ Голос учтён" : "👍 Голосовать · +15 ★"}
          </button>
        </div>
      </div>
    </div>
  `;
  }).join("");

  document.querySelectorAll<HTMLElement>("[data-vote-proj]").forEach((btn) => {
    btn.onclick = async () => {
      const res = await apiClient.post<any>("/x5/city/project/vote", { cityId: activeModalCityId, projectId: btn.dataset.voteProj, league: currentLeague });
      if (res?.data?.cityLeaderboard) {
        cityLeaderboard = res.data.cityLeaderboard;
        renderCityLeaderboard();
        renderCityProjectsModal();
        await shell.refreshState();
        say("Голос за проект учтён! +15 ★ и очки городу 💚");
      }
    };
  });
}

projForm.onsubmit = async (e: any) => {
  e.preventDefault();
  const title = byId("proj-new-title").value.trim();
  const category = byId("proj-new-cat").value;
  const summary = byId("proj-new-summary").value.trim();
  const res = await apiClient.post<any>("/x5/city/project/propose", { cityId: activeModalCityId, title, category, summary, league: currentLeague });
  if (!res?.success) {
    say(res?.error || "Проверь заполнение полей проекта");
    return;
  }
  byId("proj-new-title").value = "";
  byId("proj-new-summary").value = "";
  projForm.style.display = "none";
  projToggleBtn.textContent = "+ Новый проект";
  if (res.data?.cityLeaderboard) {
    cityLeaderboard = res.data.cityLeaderboard;
    renderCityLeaderboard();
    renderCityProjectsModal();
    await shell.refreshState();
    say("Проект жителей опубликован и открыт для голосования! +25 ★ 🎉");
  }
};

function renderCityLeaderboard() {
  if (!cityLeaderboard) return;
  const sup = cityLeaderboard.supportedCity;
  const home = cityLeaderboard.homeCity;
  byId("city-support-banner").innerHTML = `
    Команда: <b>${sup.name}</b> (${sup.membersCount + 1} чел.)${home.id !== sup.id ? ` · вы из <b>${home.name}</b>` : ""}
  `;

  const entries = cityLeaderboard.entries || [];
  byId("city-rows").innerHTML = entries.map((c: any) => `
    <div class="city-card ${c.isSupported ? "supported" : ""}">
      <div class="city-top">
        <div style="display:flex;align-items:center;gap:10px;">
          <span class="lb-rank" style="background:#fff;border:1px solid var(--x5-rule);">${c.rank}</span>
          <div>
            <div class="lb-name">${c.name} <span class="var-price">${c.activeMembers} чел.</span> ${c.isSupported ? '<span class="var-price eq">Твоя</span>' : ""}</div>
            <div class="lb-sub">${Number(c.liveBuyersPerHour || 0).toLocaleString("ru-RU")} чек/ч · коэф. <b>×${c.fairnessCoef}</b></div>
          </div>
        </div>
        <div style="text-align:right;">
          <div class="lb-score">${c.fairnessPoints.toLocaleString("ru-RU")}</div>
          <div class="lb-sub">Шанс: <b>${c.winProbabilityPct}%</b></div>
        </div>
      </div>
      <div class="x5-sub">Топ-проект: <b>${c.proposedProject}</b></div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:space-between;align-items:center;">
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button type="button" class="btn-secondary" data-open-proj="${c.id}">Проекты (${(c.projects || []).length})</button>
          <button type="button" class="btn-secondary" data-toggle-roster="${c.id}">Состав</button>
          ${c.isSupported ? "" : `<button type="button" class="btn-primary" data-pick-city="${c.id}">Поддержать</button>`}
        </div>
        ${c.userContribution > 0 ? `<span class="chip-pill">Твой вклад: +${c.userContribution}</span>` : ""}
      </div>
      <div class="city-roster" id="roster-${c.id}">
        ${(c.topMembers || []).map((m: any) => `
          <div class="roster-row ${m.isMe ? "me" : ""}">
            <span>${m.name} ${m.note ? `· <span style="color:var(--x5-green-action);">${m.note}</span>` : ""}</span>
            <b>${m.score.toLocaleString("ru-RU")} очк.</b>
          </div>
        `).join("")}
      </div>
    </div>
  `).join("");

  document.querySelectorAll<HTMLElement>("[data-open-proj]").forEach((b) => {
    b.onclick = () => openCityProjectsModal(b.dataset.openProj);
  });
  document.querySelectorAll<HTMLElement>("[data-toggle-roster]").forEach((b) => {
    b.onclick = () => byId(`roster-${b.dataset.toggleRoster}`)?.classList.toggle("open");
  });
  document.querySelectorAll<HTMLElement>("[data-pick-city]").forEach((b) => {
    b.onclick = async () => {
      await shell.postAction("/x5/region", { supportedRegionId: b.dataset.pickCity });
      await loadCityLeaderboard();
      say("Город поддержки обновлён 💚");
    };
  });

  const feedEl = byId("city-news-feed");
  if (feedEl) {
    const rawFeed = (cityLeaderboard.projectNewsFeed || []) as any[];
    const items = newsFilter === "voted" ? rawFeed.filter((n) => n.userVoted) : rawFeed;
    if (!items.length) {
      feedEl.innerHTML = `<div class="fact-box">Проголосуй за любой проект города выше — сюда каждую неделю будут приходить новости и прогресс работ!</div>`;
    } else {
      feedEl.innerHTML = items.slice(0, 5).map((n) => `
        <div class="news-feed-card">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <span style="font-size:11.5px;font-weight:800;color:var(--x5-green-action);">${n.cityName} · ${n.latest.weekLabel} (${n.latest.date})</span>
            <span class="chip-pill" style="font-size:10.5px;padding:2px 8px;${n.userVoted ? "background:#dcfce7;color:#15803d;" : ""}">${n.userVoted ? "Твой голос" : n.latest.status} · ${n.latest.progressPct}%</span>
          </div>
          <div style="font-size:13.5px;font-weight:800;color:var(--x5-ink);">${n.projectTitle}</div>
          <div style="font-size:12px;font-weight:700;color:var(--x5-ink);">${n.latest.headline}</div>
          <div class="x5-sub">${n.latest.details} Следующий шаг: ${n.latest.nextStep}.</div>
        </div>
      `).join("");
    }
  }

  renderRouletteWheel(entries);
  if (!isSpinning && cityLeaderboard.lastRouletteWinner) {
    const w = cityLeaderboard.lastRouletteWinner;
    byId("roulette-result").innerHTML = `
      Грант добра: <b>${w.name}</b> (вес ${w.winProbabilityPct}% · ${w.spunAt})<br/>
      Проект: <b>${w.proposedProject}</b><br/>
      <button type="button" class="btn-secondary" id="btn-inspect-winner-proj" style="margin-top:6px;">Смотреть проекты и сводки</button>
    `;
    byId("btn-inspect-winner-proj").onclick = () => openCityProjectsModal(w.id);
  }
}

document.querySelectorAll<HTMLElement>("[data-news-filter]").forEach((btn) => {
  btn.onclick = () => {
    newsFilter = btn.dataset.newsFilter === "voted" ? "voted" : "all";
    document.querySelectorAll<HTMLElement>("[data-news-filter]").forEach((b) => b.classList.toggle("active", b === btn));
    renderCityLeaderboard();
  };
});

async function loadCityLeaderboard() {
  if (isSpinning) return;
  const res = await apiClient.get<any>(`/x5/city-leaderboard?league=${encodeURIComponent(currentLeague)}`);
  if (res?.data?.cityLeaderboard) {
    cityLeaderboard = res.data.cityLeaderboard;
    renderCityLeaderboard();
    if (projModal.classList.contains("open")) renderCityProjectsModal();
  }
}

document.querySelectorAll<HTMLElement>("#league-filters [data-league]").forEach((btn) => {
  btn.onclick = async () => {
    currentLeague = btn.dataset.league || "all";
    freezeWheelAfterSpin = false;
    wheelRotation = 0;
    const svg = byId("roulette-svg");
    if (svg) {
      svg.style.transition = "none";
      svg.style.transform = "rotate(0deg)";
      void svg.getBoundingClientRect();
      svg.style.transition = "";
    }
    document.querySelectorAll<HTMLElement>("#league-filters [data-league]").forEach((b) => b.classList.toggle("active", b === btn));
    leaguePill.update(true);
    await loadCityLeaderboard();
  };
});

byId("btn-spin-roulette").onclick = async () => {
  if (isSpinning || !wheelEntries.length) return;
  const btn = byId("btn-spin-roulette");
  const svg = byId("roulette-svg");
  window.__x5LastSpin = null;
  isSpinning = true;
  freezeWheelAfterSpin = true;
  btn.disabled = true;

  const candidateIds = wheelEntries.map((c) => c.id);
  const res = await apiClient.post<any>("/x5/roulette/spin", { league: currentLeague, candidateIds }).catch(() => null);

  const winner = res?.data?.winner;
  const slice = winner ? sliceRanges.find((s) => s.id === winner.id) : null;
  if (!winner || !slice) {
    isSpinning = false;
    freezeWheelAfterSpin = false;
    btn.disabled = false;
    return;
  }

  // Exact angular landing locked to server/engine targetAngleDeg inside winning slice
  const span = Math.max(0.2, slice.endDeg - slice.startDeg);
  const safeMin = slice.startDeg + Math.min(span * 0.12, 0.8);
  const safeMax = slice.endDeg - Math.min(span * 0.12, 0.8);
  const serverDeg = Number(res?.data?.targetAngleDeg);
  const targetDeg = Number.isFinite(serverDeg) && serverDeg >= slice.startDeg && serverDeg <= slice.endDeg
    ? Math.min(safeMax, Math.max(safeMin, serverDeg))
    : slice.midDeg;
  const desiredMod = (360 - ((targetDeg % 360) + 360) % 360) % 360;
  const curMod = ((wheelRotation % 360) + 360) % 360;
  const delta = (desiredMod - curMod + 360) % 360;
  wheelRotation += 1800 + delta;
  svg.style.transform = `rotate(${wheelRotation}deg)`;

  const finalMod = ((wheelRotation % 360) + 360) % 360;
  const pointerDeg = (360 - finalMod) % 360;
  const landed = sliceRanges.find((s) => pointerDeg >= s.startDeg - 0.01 && pointerDeg <= s.endDeg + 0.01);

  setTimeout(() => {
    isSpinning = false;
    btn.disabled = false;
    if (res?.data?.cityLeaderboard) {
      cityLeaderboard = res.data.cityLeaderboard;
      renderCityLeaderboard();
    }
    window.__x5LastSpin = {
      winnerId: winner.id,
      winnerName: winner.name,
      landedSliceId: landed?.id || null,
      pointerDeg,
      targetAngleDeg: res?.data?.targetAngleDeg ?? targetDeg,
    };
    say(`🎉 Грант добра направлен в город ${winner.name}! Смотри проекты и еженедельные сводки`);
  }, 3450);
};

// Live real-time fairness update every 5s when viewing City tab
setInterval(() => {
  if (!document.hidden && currentTab === "city" && !isSpinning && !projModal.classList.contains("open")) {
    loadCityLeaderboard();
  }
}, 5000);

byId("btn-sim-reset").onclick = async () => {
  const res = await apiClient.post<any>("/x5/leaderboard/reset", {});
  if (res?.data?.leaderboard) { leaderboard = res.data.leaderboard; renderPersonalLeaderboard(); }
  if (res?.data?.cityLeaderboard) { cityLeaderboard = res.data.cityLeaderboard; renderCityLeaderboard(); }
};

function closeStage() {
  if (cleanupGame) { try { cleanupGame(); } catch {} cleanupGame = null; }
  stageBackdrop.classList.remove("open");
  stageBox.classList.remove("wide");
  stageBox.removeAttribute("data-theme");
  stageBody.innerHTML = "";
}
byId("stage-close").onclick = closeStage;
stageBackdrop.addEventListener("click", (e: any) => { if (e.target === stageBackdrop) closeStage(); });

async function onGameFinish(gameId: any, score: any, won: any, extras: Record<string, any> = {}) {
  if (cleanupGame) { try { cleanupGame(); } catch {} cleanupGame = null; }
  const res = await apiClient.post<any>("/x5/game-finish", {
    gameId,
    score,
    won,
    chizhikBoost: Boolean(extras.chizhikBoost),
    pantryDrop: extras.pantryDrop || null,
  });
  if (res?.data?.x5) x5State = res.data.x5;
  if (res?.data?.leaderboard) leaderboard = res.data.leaderboard;
  if (res?.data?.cityLeaderboard) cityLeaderboard = res.data.cityLeaderboard;
  await shell.refreshState();
  renderPersonalLeaderboard();
  renderCityLeaderboard();
  shell.maybeTriggerAutoMilestone(res);

  const rw = res?.data?.reward || { ratingGain: score, pointsEarned: 15 };
  stageBody.innerHTML = `
    <div class="result-box">
      <div class="result-art">${X5Sprites.svg(won ? "gift" : "badgeFund")}</div>
      <div class="result-big">+${rw.ratingGain} очков городу!</div>
      <div class="x5-sub">${extras.summary || `${mascotName()} зачислил(а) очки в личный и командный рейтинг!`}</div>
      <div class="result-rewards">
        <span class="reward-pill">★ +${rw.pointsEarned} баллов X5</span>
        <span class="reward-pill">Место #${leaderboard?.userRank || "—"}</span>
        <span class="reward-pill">📍 ${x5State.supportedCity?.name || "Казань"} +${rw.ratingGain}</span>
      </div>
      <div class="result-actions">
        <button type="button" class="game-play-btn" id="res-again">Сыграть ещё</button>
        <button type="button" class="btn-secondary" id="res-city">Рейтинг городов</button>
        <button type="button" class="btn-secondary" id="res-close">К играм</button>
      </div>
    </div>
  `;
  byId("res-again").onclick = () => launchGame(gameId);
  byId("res-city").onclick = () => { closeStage(); setTab("city"); };
  byId("res-close").onclick = closeStage;
}

function launchGame(gameId: any) {
  if (cleanupGame) { try { cleanupGame(); } catch {} cleanupGame = null; }
  X5GamesEngine?.sfx?.click();
  stageBox.classList.toggle("wide", gameId === "certificate");
  stageBox.setAttribute("data-theme", gameId);
  stageBody.innerHTML = "";
  stageBackdrop.classList.add("open");
  const titles: Record<string, string> = { basket: "Корзина доброты", match3: "Праздник на стол", certificate: "Стол по сертификату", memories: "Пары добра X5", flappy: gender === "female" ? "Полёт Пятюши" : "Полёт Пятёрика" };
  stageTitle.textContent = titles[gameId] || "Мини-игра";
  cleanupGame = X5GamesEngine.start(gameId, stageBody, { gender, regionsData, onFinish: onGameFinish });
}
document.querySelectorAll<HTMLElement>("[data-play]").forEach((el) => {
  el.addEventListener("click", (e: any) => { e.stopPropagation(); launchGame(el.getAttribute("data-play")); });
});

const shell = await initX5Shell({
  activePage: "games",
  onGenderChange: (g) => { gender = g; renderPersonalLeaderboard(); },
  onRegionChange: () => loadCityLeaderboard(),
  onStateSync: (st) => { gender = st.gender; x5State = st.x5; renderPersonalLeaderboard(); },
});

byId("btn-open-region-modal").onclick = () => shell.openProfile();

const [lbRes, regRes] = await Promise.all([
  apiClient.get<any>("/x5/leaderboard"),
  apiClient.get<any>("/x5/regions"),
]);
if (lbRes?.data?.leaderboard) leaderboard = lbRes.data.leaderboard;
if (lbRes?.data?.cityLeaderboard) cityLeaderboard = lbRes.data.cityLeaderboard;
if (regRes?.data?.dataset) regionsData = regRes.data.dataset;
gender = shell.getState().gender;
x5State = shell.getState().x5;
renderPersonalLeaderboard();
renderCityLeaderboard();

const tabParam = new URLSearchParams(window.location.search).get("tab");
if (tabParam === "leaderboard") setTab("personal");
if (tabParam === "city") setTab("city");