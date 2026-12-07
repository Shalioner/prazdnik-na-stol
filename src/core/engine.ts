import {
  ACHIEVEMENTS_CATALOG,
  BRAND_CHALLENGES,
  CAMPAIGNS,
  CHALLENGE_DECKS,
  CHARITY_EVENTS,
  CITY_COMMUNITIES,
  DECOR_CATALOG,
  WARDROBE_CATALOG,
  computeApartmentCompletion,
  defaultStudioApartment,
  defaultWhiteboxApartment,
  findDecorItem,
  getCityById,
  getDecorPrice,
  isDecorModelOwned,
  resolveDecorSelection,
} from "./catalogs";
import {
  buildLiveAdminAnalytics,
  createInitialTelemetryState,
  normalizeTelemetryState,
} from "./analytics";
import { buildImpactTrail, resolveEffectiveImpactStatus } from "./impactTrail";
import { computeLiveFairness, spinGrantRoulette } from "./leagues";
import {
  DEFAULT_QR_TTL_SECONDS,
  MAX_QR_TTL_SECONDS,
  MIN_QR_TTL_SECONDS,
  encodeDemoQrPayload,
  issueDemoQrToken,
  redeemDemoQrToken,
} from "./qrToken";
import { formatMskDateRu } from "./timeWindow";
import { REGIONS_DATASET, buildHolidayApiResponse, computeFundRegionalImpact } from "./pricing";
import {
  FOOD_SET_UNIT_RUB,
  RECEIPT_HASH_RE,
  calculateRounding,
  computeReceiptHash,
  fnv1aHash,
  ledgerToCsvExport,
  ledgerToJsonExport,
  VALID_ROUNDING_STEPS,
} from "./rounding";
import { INITIAL_COMMUNITIES } from "../data/campaigns";
import { isValidOperationId, stripPiiFromText } from "./sanitize";
import type {
  AchievementDef,
  AdminDateRange,
  AdminRangePreset,
  ApartmentState,
  ApiEnvelope,
  CampaignId,
  ChallengeTaskDef,
  CharityEventDef,
  CharityLedgerEntry,
  CityLeaderboardEntry,
  CityLeaderboardResponse,
  CityProjectDef,
  ComputedPromo,
  DietProfile,
  HolidayTableMilestone,
  ImpactStatus,
  LiveRootState,
  MascotGender,
  ProjectNewsDigestItem,
  ProjectNewsEntry,
  WardrobeSlot,
  WeeklyLeaderboardResponse,
  WeeklyRival,
  X5DecoratedState,
  X5State,
} from "./types";

const HOLIDAY_DISH_THRESHOLDS = [100, 500, 1000, 2000, 3000, 4500] as const;

export function computeHolidayTableMilestones(
  donationsRub: number,
): HolidayTableMilestone {
  const targetRub = 5000;
  const currentRub = Math.max(0, Math.round(donationsRub || 0));
  const unlockedDishesCount = HOLIDAY_DISH_THRESHOLDS.filter(
    (t) => currentRub >= t,
  ).length;
  return {
    targetRub,
    currentRub,
    progressPct: Math.min(100, Math.round((currentRub / targetRub) * 100)),
    unlockedDishesCount,
    garlandLit: currentRub >= 3000 || unlockedDishesCount >= 6,
  };
}

function defaultPurchasedProducts() {
  return [
    { id: "eggs", name: "Яйца С1 «Красная цена»", qty: 10, unit: "шт", category: "fresh", boughtAt: "Вчера · Пятёрочка" },
    { id: "tvorog", name: "Творог 5% «Станция Молочная»", qty: 2, unit: "уп", category: "dairy", boughtAt: "Вчера · Пятёрочка" },
    { id: "flour", name: "Мука пшеничная высший сорт", qty: 1, unit: "кг", category: "grocery", boughtAt: "3 дня назад · Пятёрочка" },
    { id: "apples", name: "Яблоки сезонные «Гала»", qty: 5, unit: "шт", category: "produce", boughtAt: "Вчера · Пятёрочка" },
    { id: "chicken", name: "Филе куриной грудки охлаждённое", qty: 1, unit: "уп", category: "meat", boughtAt: "Сегодня · Перекрёсток" },
    { id: "mushrooms", name: "Шампиньоны свежие", qty: 1, unit: "уп", category: "produce", boughtAt: "Сегодня · Перекрёсток" },
    { id: "cream", name: "Сливки 20% «Село Зелёное»", qty: 1, unit: "шт", category: "dairy", boughtAt: "Сегодня · Перекрёсток" },
    { id: "pasta", name: "Паста феттуччине из твёрдых сортов", qty: 1, unit: "уп", category: "grocery", boughtAt: "3 дня назад · Пятёрочка" },
    { id: "tomatoes", name: "Томаты черри сладкие", qty: 1, unit: "уп", category: "produce", boughtAt: "Вчера · Пятёрочка" },
    { id: "cheese", name: "Сыр российский полутвёрдый", qty: 1, unit: "уп", category: "dairy", boughtAt: "Вчера · Пятёрочка" },
  ];
}

function getIsoWeekInfo(nowMs: number): {
  weekKey: string;
  resetsAt: number;
  msUntilReset: number;
} {
  const now = new Date(nowMs);
  const utc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const dayNum = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((utc.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  const weekKey = `${utc.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
  const nextMon = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const curDay = nextMon.getUTCDay() || 7;
  nextMon.setUTCDate(nextMon.getUTCDate() + (8 - curDay));
  return {
    weekKey,
    resetsAt: nextMon.getTime(),
    msUntilReset: Math.max(0, nextMon.getTime() - nowMs),
  };
}

function buildWeeklyRivals(weekKey: string): WeeklyRival[] {
  const seed = fnv1aHash(weekKey);
  const pool = [
    { name: "Добряк_Казань", city: "Казань", chain: "Пятёрочка", mascot: "Пятёрик", base: 1420 },
    { name: "Пятюша_Сочи", city: "Сочи", chain: "Перекрёсток", mascot: "Пятюша", base: 1180 },
    { name: "Чижик_Пермь", city: "Пермь", chain: "Чижик ×1.1", mascot: "Пятёрик", base: 990 },
    { name: "Выручай_Якутск", city: "Якутск", chain: "Пятёрочка", mascot: "Пятюша", base: 860 },
    { name: "СтолДобра_Москва", city: "Москва", chain: "Перекрёсток", mascot: "Пятёрик", base: 720 },
    { name: "Корзина_СПБ", city: "Санкт-Петербург", chain: "Пятёрочка", mascot: "Пятюша", base: 540 },
    { name: "Оливье_Екб", city: "Екатеринбург", chain: "Чижик ×1.1", mascot: "Пятёрик", base: 390 },
    { name: "Мандарин_Кунгур", city: "Кунгур", chain: "Пятёрочка", mascot: "Пятюша", base: 240 },
  ];
  return pool.map((p, idx) => {
    const jitter = ((seed >> (idx * 3)) & 0x7f) - 45;
    return {
      id: `rival_${weekKey}_${idx}`,
      name: p.name,
      city: p.city,
      chain: p.chain,
      mascot: p.mascot,
      score: Math.max(120, p.base + jitter * 2),
      games: 3 + ((seed + idx) % 9),
      isMe: false,
    };
  });
}

// 1% каждые 6 минут (10%/час): от 100% до голодного (<35%) за ~6.5–7 часов — идеально для 2–3 заходов в день
export const HUNGER_STEP_MS = 360_000;
export const MIN_SATIETY = 5;

export function applySatietyDecay(x5: X5State, nowMs: number, extraBurn = 0): boolean {
  let changed = false;
  const cur = typeof x5.satiety === "number" && Number.isFinite(x5.satiety) ? Math.round(x5.satiety) : 68;
  const prevTs =
    typeof x5.satietyUpdatedAtMs === "number" && Number.isFinite(x5.satietyUpdatedAtMs) && x5.satietyUpdatedAtMs > 0
      ? x5.satietyUpdatedAtMs
      : nowMs;
  if (x5.satietyUpdatedAtMs !== prevTs) {
    x5.satietyUpdatedAtMs = prevTs;
    changed = true;
  }
  const elapsed = Math.max(0, nowMs - prevTs);
  const timeSteps = Math.floor(elapsed / HUNGER_STEP_MS);
  const burn = Number.isFinite(extraBurn) && extraBurn > 0 ? Math.min(20, Math.round(extraBurn)) : 0;
  const totalDrop = timeSteps + burn;
  if (timeSteps > 0) {
    x5.satietyUpdatedAtMs = prevTs + timeSteps * HUNGER_STEP_MS;
    changed = true;
  }
  if (totalDrop > 0) {
    const next = Math.max(MIN_SATIETY, Math.min(100, cur - totalDrop));
    if (next !== cur) {
      x5.satiety = next;
      changed = true;
    }
  }
  return changed;
}

export function createInitialRootState(nowMs = Date.now()): LiveRootState {
  const today = new Date(nowMs);
  const bdayMonth = String(today.getMonth() + 1).padStart(2, "0");
  const bdayDay = String(today.getDate()).padStart(2, "0");
  const initialDonations = 1750;
  const { weekKey } = getIsoWeekInfo(nowMs);

  const preUnlocked = CHARITY_EVENTS.filter((e) => initialDonations >= e.thresholdRub).map((e) => e.id);

  return {
    mascotGender: "male",
    profile: {
      username: "Добряк_X5",
      lang: "ru",
      score: 1250,
      money: 2150,
    },
    processedOpIds: [],
    processedOpFingerprints: {},
    x5: {
      cleanliness: 100,
      satiety: 68,
      satietyUpdatedAtMs: nowMs,
      mood: 92,
      donationsRub: initialDonations,
      basketsDonated: 9,
      birthday: `2000-${bdayMonth}-${bdayDay}`,
      lastCharityPromoAt: 0,
      claimedPromos: [],
      x5Points: 1250,
      purchasedProducts: defaultPurchasedProducts(),
      cookedMasterpieces: [],
      wardrobe: {
        owned: ["top_base", "top_x5_classic", "pants_base", "hat_none", "hat_default", "acc_none"],
        equipped: { top: "top_x5_classic", pants: "pants_base", hat: "hat_default", acc: "acc_none" },
      },
      apartments: {
        studio: defaultStudioApartment(),
        whitebox_jk: defaultWhiteboxApartment(),
      },
      activeApartment: "studio",
      homeRegionId: "c_msk",
      supportedRegionId: "c_kzn",
      selectedCampaignIds: ["prazdnik"],
      supportNote: "Играю за город мамы, чтобы помочь выиграть проект X5!",
      cityContributions: { c_kzn: 640 },
      family: {
        members: [
          { id: "fam_mom", name: "Мама Елена", handle: "@elena_kzn", relation: "Мама", cityId: "c_kzn", gender: "female" },
          { id: "fam_grandma", name: "Бабушка Галина", handle: "@galina_myshkin", relation: "Бабушка", cityId: "c_myshkin", gender: "female" },
          { id: "fam_brother", name: "Брат Артём", handle: "@artem_spb", relation: "Брат", cityId: "c_spb", gender: "male" },
          { id: "fam_dad", name: "Папа Сергей", handle: "@sergey_perm", relation: "Папа", cityId: "c_perm", gender: "male" },
        ],
        gifts: [],
        pools: [
          {
            id: "pool_mom_sputnik",
            targetMemberId: "fam_mom",
            targetName: "Мама Елена",
            isSelf: false,
            slot: "chandelier",
            itemId: "sputnik",
            itemName: "Люстра «Спутник»",
            targetCost: 260,
            collected: 180,
            completed: false,
            contributors: [
              { name: "Брат Артём", amount: 100, at: formatMskDateTime(nowMs - 86_400_000) },
              { name: "Папа Сергей", amount: 80, at: formatMskDateTime(nowMs) },
            ],
          },
        ],
      },
      events: {
        unlockedIds: preUnlocked,
        completedIds: [],
        playedAutoEventIds: [],
        pendingAutoEventId: null,
        history: [],
        lastPlayed: null,
      },
      cityProjects: {},
      projectVotes: {},
      userVotedProjects: [],
      lastRouletteWinner: null,
      visitedSections: ["room"],
      claimedAchievements: [],
      completedChallengeTasks: [],
      claimedChallengeDecks: [],
      brandProgress: {
        stanciya_molochnaya: { spendRub: 920, purchases: 2, charityContributedRub: 46, claimed: false },
        krasnaya_cena: { spendRub: 1350, purchases: 3, charityContributedRub: 81, claimed: false },
        prostokvashino: { spendRub: 640, purchases: 1, charityContributedRub: 32, claimed: false },
        chizhik_edlp: { spendRub: 480, purchases: 1, charityContributedRub: 34, claimed: false },
      },
      charityLedger: [
        {
          receiptHash: "X5D-7K2M-9P",
          date: formatMskDateTime(nowMs),
          source: "Округление чеков Пятёрочки (демо-пример)",
          chain: "5ka",
          amountRub: 270,
          basketsEq: 0,
          cityName: "Казань",
          demo: true,
        },
        {
          receiptHash: "X5D-4N8R-3L",
          date: formatMskDateTime(nowMs - 86_400_000),
          source: "Чижик · Полка добра (демо-пример)",
          chain: "chizhik",
          amountRub: 180,
          basketsEq: 0,
          cityName: "Казань",
          demo: true,
        },
      ],
      suspendedItemsCount: 3,
      roundingStep: 10,
      weeklyLeaderboard: {
        weekKey,
        startedAt: nowMs,
        userScore: 640,
        gamesPlayed: 2,
        bestByGame: {},
        rivals: buildWeeklyRivals(weekKey),
        lastWeek: null,
      },
      telemetry: createInitialTelemetryState(nowMs),
    },
  };
}

function normalizeApartmentState(
  rawApt: Partial<ApartmentState> | null | undefined,
  baseApt: ApartmentState,
): ApartmentState {
  if (!rawApt || typeof rawApt !== "object") {
    return {
      ...baseApt,
      ownedDecor: [...baseApt.ownedDecor],
      cfg: { ...baseApt.cfg },
      colors: { ...(baseApt.colors || {}) },
      modelColors: { ...(baseApt.modelColors || {}) },
    };
  }

  const ownedSet = new Set<string>();
  const rawOwned = Array.isArray(rawApt.ownedDecor) ? rawApt.ownedDecor : baseApt.ownedDecor;
  for (const tok of rawOwned) {
    if (typeof tok !== "string") continue;
    const sep = tok.indexOf(":");
    if (sep <= 0) {
      ownedSet.add(tok);
      continue;
    }
    const slot = tok.slice(0, sep);
    const rawId = tok.slice(sep + 1);
    const resolved = resolveDecorSelection(slot, rawId);
    if (resolved) {
      ownedSet.add(`${slot}:${resolved.modelId}`);
    } else {
      ownedSet.add(tok);
    }
  }

  const rawCfg: Record<string, string> = { ...baseApt.cfg, ...(rawApt.cfg || {}) };
  const rawColors: Record<string, string> = { ...(baseApt.colors || {}), ...(rawApt.colors || {}) };
  const rawModelColors: Record<string, string> = {
    ...(baseApt.modelColors || {}),
    ...(rawApt.modelColors || {}),
  };

  const nextCfg: Record<string, string> = {};
  const nextColors: Record<string, string> = {};
  const nextModelColors: Record<string, string> = { ...rawModelColors };

  for (const [slot, rawVal] of Object.entries(rawCfg)) {
    const val = String(rawVal || "");
    if (!val || val === "none") {
      nextCfg[slot] = val || "none";
      continue;
    }
    const explicitColor = rawApt.colors?.[slot];
    const resolved = resolveDecorSelection(slot, val, explicitColor);
    if (!resolved) {
      // Preserve non-catalog values (e.g. tests or future slots) untouched
      nextCfg[slot] = val;
      if (rawColors[slot]) nextColors[slot] = rawColors[slot];
      continue;
    }
    nextCfg[slot] = resolved.modelId;
    const modelTok = `${slot}:${resolved.modelId}`;
    // If legacy itemId mapped to a color (e.g. sofa:terracotta), preserve that color!
    const migratedFromLegacy = val !== resolved.modelId;
    if (resolved.item.colors && resolved.item.colors.length > 0) {
      const validIds = new Set(resolved.item.colors.map((c) => c.id));
      let chosenColor =
        (explicitColor && validIds.has(explicitColor) ? explicitColor : undefined) ||
        (migratedFromLegacy && resolved.colorId && validIds.has(resolved.colorId)
          ? resolved.colorId
          : undefined) ||
        (rawModelColors[modelTok] && validIds.has(rawModelColors[modelTok])
          ? rawModelColors[modelTok]
          : undefined) ||
        (rawColors[slot] && validIds.has(rawColors[slot]) ? rawColors[slot] : undefined) ||
        resolved.colorId ||
        resolved.item.defaultColor ||
        resolved.item.colors[0].id;
      nextColors[slot] = chosenColor;
      nextModelColors[modelTok] = chosenColor;
    }
    // If the user already had this legacy variant equipped, ensure ownership token covers its model
    if (migratedFromLegacy && rawOwned.includes(`${slot}:${val}`)) {
      ownedSet.add(modelTok);
    }
  }

  return {
    ...baseApt,
    ...rawApt,
    ownedDecor: Array.from(ownedSet),
    cfg: nextCfg,
    colors: nextColors,
    modelColors: nextModelColors,
  };
}

export function normalizeRootState(
  raw: Partial<LiveRootState> | null | undefined,
  nowMs = Date.now(),
): LiveRootState {
  const base = createInitialRootState(nowMs);
  if (!raw || typeof raw !== "object") return base;
  const rx5 = (raw.x5 || {}) as Partial<X5State>;
  const gender: MascotGender = raw.mascotGender === "female" ? "female" : "male";
  const x5: X5State = {
    ...base.x5,
    ...rx5,
    wardrobe: {
      owned: Array.isArray(rx5.wardrobe?.owned) ? [...rx5.wardrobe.owned] : [...base.x5.wardrobe.owned],
      equipped: { ...base.x5.wardrobe.equipped, ...(rx5.wardrobe?.equipped || {}) },
    },
    apartments: {
      studio: normalizeApartmentState(rx5.apartments?.studio, defaultStudioApartment()),
      whitebox_jk: normalizeApartmentState(rx5.apartments?.whitebox_jk, defaultWhiteboxApartment()),
    },
    family: {
      members: Array.isArray(rx5.family?.members)
        ? rx5.family.members.map((m) => {
            if (m && typeof m === "object" && !m.handle) {
              const seeded = base.x5.family.members.find((b) => b.id === m.id);
              return {
                ...m,
                handle: seeded?.handle || `@x5_${fnv1aHash(String(m.id || m.name || "user")).toString(36).slice(0, 6)}`,
              };
            }
            return m;
          })
        : base.x5.family.members,
      gifts: Array.isArray(rx5.family?.gifts) ? rx5.family.gifts : [],
      pools: Array.isArray(rx5.family?.pools) ? rx5.family.pools : base.x5.family.pools,
    },
    events: {
      unlockedIds: Array.isArray(rx5.events?.unlockedIds) ? rx5.events.unlockedIds : base.x5.events.unlockedIds,
      completedIds: Array.isArray(rx5.events?.completedIds) ? rx5.events.completedIds : [],
      playedAutoEventIds: Array.isArray(rx5.events?.playedAutoEventIds) ? rx5.events.playedAutoEventIds : [],
      pendingAutoEventId: rx5.events?.pendingAutoEventId ?? null,
      history: Array.isArray(rx5.events?.history) ? rx5.events.history : [],
      lastPlayed: rx5.events?.lastPlayed ?? null,
    },
    selectedCampaignIds: normalizeCampaignIds(rx5.selectedCampaignIds),
    purchasedProducts: Array.isArray(rx5.purchasedProducts)
      ? rx5.purchasedProducts
      : base.x5.purchasedProducts,
    cookedMasterpieces: Array.isArray(rx5.cookedMasterpieces)
      ? rx5.cookedMasterpieces
      : [],
    claimedPromos: Array.isArray(rx5.claimedPromos) ? rx5.claimedPromos : [],
    visitedSections: Array.isArray(rx5.visitedSections)
      ? rx5.visitedSections
      : ["room"],
    claimedAchievements: Array.isArray(rx5.claimedAchievements)
      ? rx5.claimedAchievements
      : [],
    completedChallengeTasks: Array.isArray(rx5.completedChallengeTasks)
      ? rx5.completedChallengeTasks
      : [],
    claimedChallengeDecks: Array.isArray(rx5.claimedChallengeDecks)
      ? rx5.claimedChallengeDecks
      : [],
    charityLedger: Array.isArray(rx5.charityLedger)
      ? rx5.charityLedger
      : base.x5.charityLedger,
    telemetry: normalizeTelemetryState(rx5.telemetry, nowMs),
    ...(rx5.impactStatusOverrides && typeof rx5.impactStatusOverrides === "object"
      ? (() => {
          const cleanOverrides: Record<string, ImpactStatus> = {};
          for (const [k, v] of Object.entries(rx5.impactStatusOverrides).slice(0, 60)) {
            if (
              RECEIPT_HASH_RE.test(k) &&
              (v === "pooled" || v === "issued" || v === "redeemed")
            ) {
              cleanOverrides[k] = v;
            }
          }
          return Object.keys(cleanOverrides).length
            ? { impactStatusOverrides: cleanOverrides }
            : {};
        })()
      : {}),
  };
  if (!x5.activeApartment || !x5.apartments[x5.activeApartment]?.unlocked) {
    x5.activeApartment = "studio";
  }
  const processedOpIds = Array.isArray(raw.processedOpIds) ? raw.processedOpIds.slice(-200) : [];
  const rawFingerprints =
    raw.processedOpFingerprints && typeof raw.processedOpFingerprints === "object"
      ? raw.processedOpFingerprints
      : {};
  const processedOpFingerprints: Record<string, string> = {};
  for (const id of processedOpIds) {
    const fp = rawFingerprints[id];
    if (typeof fp === "string" && /^[0-9a-f]{8,32}$/.test(fp)) {
      processedOpFingerprints[id] = fp;
    }
  }
  return {
    mascotGender: gender,
    profile: { ...base.profile, ...(raw.profile || {}) },
    processedOpIds,
    processedOpFingerprints,
    x5,
  };
}

function isAchievementUnlocked(ach: AchievementDef, x5: X5State): boolean {
  const visited = new Set(x5.visitedSections || []);
  if (ach.category === "section" && ach.section) return visited.has(ach.section);
  if (ach.id === "cook_master") return (x5.cookedMasterpieces || []).length >= 1;
  if (ach.id === "charity_300") return (x5.donationsRub || 0) >= 300;
  if (ach.id === "all_sections_tour") {
    return ["room", "bathroom", "games", "deeds", "achievements"].every((s) =>
      visited.has(s),
    );
  }
  return false;
}

function getAchievementCurrentCount(ach: AchievementDef, x5: X5State): number {
  const visited = new Set(x5.visitedSections || []);
  if (ach.category === "section" && ach.section) return visited.has(ach.section) ? 1 : 0;
  if (ach.id === "cook_master") return Math.min(1, (x5.cookedMasterpieces || []).length);
  if (ach.id === "charity_300") return Math.min(ach.maxTarget ?? 2500, x5.donationsRub || 0);
  if (ach.id === "all_sections_tour") {
    return ["room", "bathroom", "games", "deeds", "achievements"].filter((s) =>
      visited.has(s),
    ).length;
  }
  return 0;
}

function getChallengeTaskStatus(
  task: ChallengeTaskDef,
  x5: X5State,
  studioDoneCount: number,
  doneSet: Set<string>,
): { currentCount: number; done: boolean } {
  const visited = new Set(x5.visitedSections || []);
  const ledger = x5.charityLedger || [];
  let cur = doneSet.has(task.id) ? task.targetCount : 0;
  switch (task.id) {
    case "ch_build_basket":
      cur = Math.max(cur, ledger.some((e) => /Корзина «Праздник на стол»/i.test(e.source)) ? 1 : 0);
      break;
    case "ch_round_receipt":
      cur = Math.max(cur, ledger.length);
      break;
    case "ch_route_remainder":
      cur = Math.max(cur, ledger.some((e) => /Остаток сертификата/i.test(e.source)) ? 1 : 0);
      break;
    case "ch_wash_bath":
      cur = Math.max(cur, visited.has("bathroom") ? 1 : 0);
      break;
    case "ch_cook_kitchen":
      cur = Math.max(cur, (x5.cookedMasterpieces || []).length);
      break;
    case "ch_clean_home":
      cur = Math.max(cur, Math.round(x5.cleanliness ?? 100));
      break;
    case "ch_games_played":
      cur = Math.max(cur, x5.weeklyLeaderboard?.gamesPlayed || 0);
      break;
    case "ch_spin_roulette":
      cur = Math.max(cur, x5.lastRouletteWinner ? 1 : 0);
      break;
    case "ch_vote_project":
      cur = Math.max(cur, (x5.userVotedProjects || []).length);
      break;
    case "ch_wardrobe_item":
      cur = Math.max(cur, (x5.wardrobe?.owned || []).length);
      break;
    case "ch_decor_upgrade":
      cur = Math.max(cur, studioDoneCount);
      break;
    case "ch_volunteer_ride":
      cur = Math.max(cur, (x5.events?.completedIds || []).length);
      break;
    case "ch_brand_stanciya":
      cur = Math.max(cur, x5.brandProgress?.stanciya_molochnaya?.spendRub || 0);
      break;
    case "ch_brand_chizhik":
      cur = Math.max(cur, x5.brandProgress?.chizhik_edlp?.spendRub || 0);
      break;
    case "ch_shelf_item":
      cur = Math.max(cur, x5.suspendedItemsCount || 0);
      break;
    case "ch_xp_1500":
    case "ch_xp_3000":
    case "ch_xp_5000":
      cur = Math.max(cur, Math.round(x5.x5Points || 0));
      break;
    default:
      break;
  }
  const done = doneSet.has(task.id) || cur >= task.targetCount;
  return { currentCount: Math.min(task.targetCount, cur), done };
}

export function decorateX5State(x5: X5State): X5DecoratedState {
  const studioCompletion = computeApartmentCompletion(x5.apartments?.studio);
  const activeCompletion = computeApartmentCompletion(x5.apartments?.[x5.activeApartment]);
  const homeCity = getCityById(x5.homeRegionId);
  const supportedCity = getCityById(x5.supportedRegionId);
  const holidayTable = computeHolidayTableMilestones(x5.donationsRub);
  const claimedSet = new Set(x5.claimedAchievements || []);
  const doneTaskSet = new Set(x5.completedChallengeTasks || []);
  const claimedDeckSet = new Set(x5.claimedChallengeDecks || []);

  const achievements = ACHIEVEMENTS_CATALOG.map((a) => ({
    ...a,
    unlocked: isAchievementUnlocked(a, x5),
    claimed: claimedSet.has(a.id),
    currentCount: getAchievementCurrentCount(a, x5),
    targetCount: a.maxTarget ?? 1,
  }));

  const challengeDecks = CHALLENGE_DECKS.map((deck) => {
    const tasks = deck.tasks.map((task) => {
      const st = getChallengeTaskStatus(task, x5, studioCompletion.doneCount, doneTaskSet);
      return {
        ...task,
        currentCount: st.currentCount,
        done: st.done,
        claimed: doneTaskSet.has(task.id),
      };
    });
    const completedCount = tasks.filter((t) => t.done).length;
    return {
      ...deck,
      tasks,
      completedCount,
      totalCount: tasks.length,
      allDone: completedCount === tasks.length,
      deckClaimed: claimedDeckSet.has(deck.id),
    };
  });

  const brandChallenges = BRAND_CHALLENGES.map((b) => {
    const p = x5.brandProgress?.[b.id] || {
      spendRub: 0,
      purchases: 0,
      charityContributedRub: 0,
      claimed: false,
    };
    return {
      ...b,
      spendRub: p.spendRub || 0,
      purchases: p.purchases || 0,
      charityContributedRub: p.charityContributedRub || 0,
      claimed: Boolean(p.claimed),
      progressPct: Math.min(100, Math.round(((p.spendRub || 0) / b.thresholdRub) * 100)),
      ready: (p.spendRub || 0) >= b.thresholdRub || (p.purchases || 0) >= b.thresholdCount,
    };
  });

  return {
    ...x5,
    studioCompletion,
    activeCompletion,
    homeCity,
    supportedCity,
    holidayTable,
    achievements,
    challengeDecks,
    brandChallenges,
  };
}

export function computeX5Promos(x5: X5State, nowMs = Date.now()): ComputedPromo[] {
  const promos: ComputedPromo[] = [];
  const now = new Date(nowMs);
  const daysSinceCharity = (nowMs - (x5.lastCharityPromoAt || 0)) / (24 * 3600 * 1000);
  const biweeklyReady = daysSinceCharity >= 14;

  if (x5.donationsRub >= 300) {
    const claimed = x5.claimedPromos.find((p) => p.id === "charity-fresh-50");
    promos.push({
      id: "charity-fresh-50",
      type: "charity",
      badge: "Раз в 2 недели · За доброту",
      title: "−50% на свежий товар в Пятёрочке",
      subtitle: `Ты уже пожертвовал ${x5.donationsRub.toLocaleString("ru-RU")} ₽ (${x5.basketsDonated} корзин доброты)!`,
      mascotQuote: `Воу, ты такой щедрый! Уже ${x5.donationsRub.toLocaleString("ru-RU")} ₽ на добрые дела 💚 Держи −50% на свежие продукты!`,
      offerItem: "Свежие ягоды, фермерский творог или горячая выпечка — на выбор за полцены",
      ready: biweeklyReady || Boolean(claimed),
      nextInDays: biweeklyReady ? 0 : Math.ceil(14 - daysSinceCharity),
      claimed: Boolean(claimed),
      code: claimed?.code || null,
    });
  }

  if (x5.birthday && /^\d{4}-\d{2}-\d{2}$/.test(x5.birthday)) {
    const [, bm, bd] = x5.birthday.split("-").map(Number);
    const bdayThisYear = new Date(now.getFullYear(), bm - 1, bd);
    const diffDays = Math.round(
      (bdayThisYear.getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) /
        (24 * 3600 * 1000),
    );
    if (Math.abs(diffDays) <= 3) {
      const claimed = x5.claimedPromos.find((p) => p.id === "birthday-cashback-15");
      promos.push({
        id: "birthday-cashback-15",
        type: "birthday",
        badge: diffDays === 0 ? "🎂 С Днём Рождения!" : "🎂 Скоро День Рождения!",
        title: "Повышенный кэшбэк 15% баллами X5 Клуба",
        subtitle: "Персональный подарок на все свежие продукты и торты к праздничному столу",
        mascotQuote:
          diffDays === 0
            ? "С днём рождения!! 🎉 Я подготовил для тебя повышенный кэшбэк 15% баллами X5 Клуба!"
            : "Скоро твой день рождения! 🎂 Уже открыл повышенный кэшбэк 15% баллами X5 Клуба!",
        offerItem: "+15% баллами на всю корзину + 30% на праздничную выпечку",
        ready: true,
        nextInDays: 0,
        claimed: Boolean(claimed),
        code: claimed?.code || null,
      });
    }
  }
  return promos;
}

const MAX_DONATION_RUB = 100_000;
const VALID_CHAINS = new Set(["5ka", "perekrestok", "chizhik"]);
const CHAIN_LABELS: Record<string, string> = {
  "5ka": "Пятёрочка",
  perekrestok: "Перекрёсток",
  chizhik: "Чижик",
};

const SUSPENDED_PRODUCT_BY_ID = new Map<string, string>([
  ["veg_soup", "Набор свежих овощей к супу"],
  ["veg_challenge", "Набор свежих овощей (Челлендж)"],
  ["dairy_breakfast", "Молочный завтрак детям"],
  ["holiday_basket", "Корзина «Праздник на стол»"],
  ["points_pack", "Набор за баллы X5 Клуба"],
  ["cert_remainder", "Остаток сертификата"],
  ...REGIONS_DATASET.products.map((p): [string, string] => [p.id, p.name]),
]);

const ALLOWED_SUSPENDED_PRODUCT_NAMES = new Map<string, string>(
  Array.from(SUSPENDED_PRODUCT_BY_ID.values()).map((name) => [name.toLowerCase(), name]),
);

function resolveSuspendedProductLabel(
  body: Record<string, any> | undefined,
  usePoints: boolean,
): string {
  const byId =
    typeof body?.productId === "string"
      ? SUSPENDED_PRODUCT_BY_ID.get(body.productId.trim())
      : undefined;
  if (byId) return byId;
  if (typeof body?.productName === "string") {
    const trimmed = body.productName.trim();
    const exact = ALLOWED_SUSPENDED_PRODUCT_NAMES.get(trimmed.toLowerCase());
    if (exact) return exact;
    if (trimmed.startsWith("Корзина «Праздник на стол»")) {
      return "Корзина «Праздник на стол»";
    }
  }
  return usePoints ? "Набор за баллы X5 Клуба" : "Подвешенная продуктовая корзина";
}
const ALLOWED_FAMILY_RELATIONS = new Map<string, string>([
  ["мама", "Мама"],
  ["папа", "Папа"],
  ["бабушка", "Бабушка"],
  ["дедушка", "Дедушка"],
  ["брат", "Брат"],
  ["сестра", "Сестра"],
  ["сын", "Сын"],
  ["дочь", "Дочь"],
  ["тётя", "Тётя"],
  ["тетя", "Тётя"],
  ["дядя", "Дядя"],
  ["семья", "Семья"],
]);

function parseFiniteInt(raw: unknown, min: number, max: number): number | null {
  if (typeof raw !== "number") return null;
  if (!Number.isFinite(raw)) return null;
  if (raw < min || raw > max) return null;
  return Math.round(raw);
}

function parseFinitePositiveInt(raw: unknown, min: number, max: number): number | null {
  return parseFiniteInt(raw, Math.max(1, min), max);
}

function sanitizeShortLabel(raw: unknown, maxLen = 80): string {
  const withoutTags = String(raw ?? "")
    .replace(/<\/?[a-zA-Z!][^>]*>/g, "")
    .replace(/[<>]/g, "");
  return stripPiiFromText(withoutTags)
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

const MSK_DATE_TIME_FMT = new Intl.DateTimeFormat("ru-RU", {
  timeZone: "Europe/Moscow",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

export function formatMskDateTime(nowMs: number): string {
  const parts = MSK_DATE_TIME_FMT.formatToParts(new Date(nowMs));
  const get = (t: string) => parts.find((p) => p.type === t)?.value || "00";
  const hour = get("hour") === "24" ? "00" : get("hour");
  return `${get("day")}.${get("month")}.${get("year")} ${hour}:${get("minute")}`;
}

function normalizeCampaignIds(raw: unknown): CampaignId[] {
  const validIds = new Set<CampaignId>(CAMPAIGNS.map((c) => c.id));
  if (!Array.isArray(raw)) return ["prazdnik"];
  const picked: CampaignId[] = [];
  for (const item of raw) {
    const cid = String(item) as CampaignId;
    if (validIds.has(cid) && !picked.includes(cid)) picked.push(cid);
  }
  return picked.length ? picked : ["prazdnik"];
}

export function splitAmountEqually(
  totalRub: number,
  campaignIds: CampaignId[] | unknown,
): { campaignId: CampaignId; title: string; dateRangeLabel: string; amountRub: number }[] {
  const cleanTotal = Math.max(0, Math.round(totalRub || 0));
  const ids = normalizeCampaignIds(campaignIds);
  const n = ids.length;
  const base = Math.floor(cleanTotal / n);
  const rem = cleanTotal % n;
  return ids
    .map((id, idx) => {
      const cfg = CAMPAIGNS.find((c) => c.id === id) || CAMPAIGNS[0];
      return {
        campaignId: id,
        title: cfg.title,
        dateRangeLabel: cfg.dateRangeLabel,
        amountRub: base + (idx < rem ? 1 : 0),
      };
    })
    .filter((row) => row.amountRub > 0 || cleanTotal === 0);
}

function applyDonationAndCheckMilestones(
  x5: X5State,
  addRub: number,
): { newlyUnlockedEvents: CharityEventDef[]; autoTriggerEvent: CharityEventDef | null } {
  const prevRub = Number(x5.donationsRub || 0);
  const add = Math.max(0, Math.round(addRub || 0));
  x5.donationsRub = prevRub + add;
  x5.events = x5.events || { unlockedIds: [], completedIds: [], playedAutoEventIds: [], pendingAutoEventId: null, history: [], lastPlayed: null };
  x5.events.unlockedIds = x5.events.unlockedIds || [];
  x5.events.completedIds = x5.events.completedIds || [];
  x5.events.playedAutoEventIds = x5.events.playedAutoEventIds || [];

  const newlyUnlockedEvents: CharityEventDef[] = [];
  for (const ev of CHARITY_EVENTS) {
    if (x5.donationsRub >= ev.thresholdRub) {
      if (!x5.events.unlockedIds.includes(ev.id)) {
        x5.events.unlockedIds.push(ev.id);
        newlyUnlockedEvents.push(ev);
      } else if (
        prevRub < ev.thresholdRub &&
        !x5.events.completedIds.includes(ev.id) &&
        !x5.events.playedAutoEventIds.includes(ev.id)
      ) {
        newlyUnlockedEvents.push(ev);
      }
    }
  }
  const playable = newlyUnlockedEvents.filter(
    (ev) => !x5.events.completedIds.includes(ev.id) && !x5.events.playedAutoEventIds!.includes(ev.id),
  );
  const autoTriggerEvent = playable.length ? playable[playable.length - 1] : null;
  if (autoTriggerEvent) {
    x5.events.pendingAutoEventId = autoTriggerEvent.id;
  }
  return { newlyUnlockedEvents, autoTriggerEvent };
}

const VALID_REGION_IDS = new Set(REGIONS_DATASET.regions.map((r) => r.id));
const VALID_HOUSEHOLDS = new Set<DietProfile["household"]>(["family_kids", "elderly", "couple"]);
const VALID_RANGE_PRESETS = new Set<AdminRangePreset>([
  "1h",
  "24h",
  "3d",
  "7d",
  "1m",
  "3m",
  "6m",
  "9m",
  "1y",
  "custom",
]);

function normalizeOptionalRegionId(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const s = raw.trim();
  return VALID_REGION_IDS.has(s) ? s : undefined;
}

function normalizeOptionalHousehold(raw: unknown): DietProfile["household"] | undefined {
  if (typeof raw !== "string") return undefined;
  const s = raw.trim() as DietProfile["household"];
  return VALID_HOUSEHOLDS.has(s) ? s : undefined;
}

function resolveCityNameForRegionHint(x5: X5State, regionId?: string): string {
  if (regionId) {
    const comm = INITIAL_COMMUNITIES.find((c) => c.regionId === regionId);
    if (comm) return comm.name;
    const reg = REGIONS_DATASET.regions.find((r) => r.id === regionId);
    if (reg) return reg.name;
  }
  return getCityById(x5.supportedRegionId).name;
}

function appendSplitCampaignLedger(
  x5: X5State,
  {
    prefix,
    chain,
    totalRub,
    campaignIds,
    basketsEqTotal,
    nowMs,
    operationId,
    regionId,
    household,
  }: {
    prefix: string;
    chain: string;
    totalRub: number;
    campaignIds: CampaignId[] | unknown;
    basketsEqTotal: number;
    nowMs: number;
    operationId?: string;
    regionId?: string;
    household?: DietProfile["household"];
  },
): CharityLedgerEntry[] {
  const shares = splitAmountEqually(totalRub, campaignIds);
  const entries: CharityLedgerEntry[] = [];
  let remBaskets = Math.max(0, Math.round(basketsEqTotal));
  shares.forEach((s, idx) => {
    const shareBaskets = idx === 0 ? remBaskets : 0;
    remBaskets = Math.max(0, remBaskets - shareBaskets);
    const label = `${prefix} → «${s.title}» (${s.dateRangeLabel})`;
    entries.push(
      appendLedgerEntry(x5, {
        source: label.slice(0, 88),
        chain,
        amountRub: s.amountRub,
        basketsEq: shareBaskets,
        nowMs,
        operationId: operationId ? `${operationId}_${s.campaignId}` : undefined,
        regionId,
        household,
      }),
    );
  });
  return entries;
}

function appendLedgerEntry(
  x5: X5State,
  {
    source,
    chain,
    amountRub,
    basketsEq,
    nowMs,
    operationId,
    regionId,
    household,
  }: {
    source: string;
    chain: string;
    amountRub: number;
    basketsEq: number;
    nowMs: number;
    operationId?: string;
    regionId?: string;
    household?: DietProfile["household"];
  },
): CharityLedgerEntry {
  const safeRegionId = normalizeOptionalRegionId(regionId);
  const safeHousehold = normalizeOptionalHousehold(household);
  const city = getCityById(x5.supportedRegionId);
  const cityName = resolveCityNameForRegionHint(x5, safeRegionId);
  const receiptHash = computeReceiptHash(
    new Date(nowMs).toISOString(),
    chain,
    amountRub,
    safeRegionId || city.id,
    operationId || `${source}:${x5.donationsRub}`,
  );
  const entry: CharityLedgerEntry = {
    receiptHash,
    date: formatMskDateTime(nowMs),
    source,
    chain,
    amountRub: Math.round(amountRub),
    basketsEq: Math.max(0, Math.round(basketsEq)),
    cityName,
    ...(safeRegionId ? { regionId: safeRegionId } : {}),
    ...(safeHousehold ? { household: safeHousehold } : {}),
  };
  x5.charityLedger = [entry, ...(x5.charityLedger || [])].slice(0, 60);
  return entry;
}

function creditRegionalScore(x5: X5State, points: number, targetCityId?: string) {
  const pts = Math.max(0, Math.round(points));
  if (!pts) return;
  const rawCityId = targetCityId || x5.supportedRegionId || "c_kzn";
  const cityId = CITY_COMMUNITIES.some((c) => c.id === rawCityId) ? rawCityId : "c_kzn";
  x5.cityContributions[cityId] = (x5.cityContributions[cityId] || 0) + pts;
}

function ensureWeeklyLeaderboard(
  x5: X5State,
  nowMs: number,
  forceWeekKey?: string,
) {
  const info = getIsoWeekInfo(nowMs);
  const targetKey = forceWeekKey || info.weekKey;
  if (!x5.weeklyLeaderboard || x5.weeklyLeaderboard.weekKey !== targetKey) {
    const prev = x5.weeklyLeaderboard;
    const prevWinner = prev?.weekKey
      ? {
          weekKey: prev.weekKey,
          userScore: prev.userScore || 0,
          gamesPlayed: prev.gamesPlayed || 0,
        }
      : null;
    x5.weeklyLeaderboard = {
      weekKey: targetKey,
      startedAt: nowMs,
      userScore: 0,
      gamesPlayed: 0,
      bestByGame: {},
      rivals: buildWeeklyRivals(targetKey),
      lastWeek: prevWinner,
    };
  }
  return { lb: x5.weeklyLeaderboard, info };
}

export function buildLeaderboardResponse(
  state: LiveRootState,
  nowMs = Date.now(),
  forceWeekKey?: string,
): WeeklyLeaderboardResponse {
  const x5 = state.x5;
  const { lb, info } = ensureWeeklyLeaderboard(x5, nowMs, forceWeekKey);
  const mascotLabel = state.mascotGender === "female" ? "Пятюша" : "Пятёрик";
  const supCity = getCityById(x5.supportedRegionId);
  const homeCity = getCityById(x5.homeRegionId);
  const me: WeeklyRival = {
    id: "me",
    name: state.profile.username || `Ты (${mascotLabel})`,
    city: supCity.id === homeCity.id ? supCity.name : `${supCity.name} (из ${homeCity.name})`,
    chain: "X5 Клуб",
    mascot: mascotLabel,
    score: lb.userScore || 0,
    games: lb.gamesPlayed || 0,
    isMe: true,
  };
  const entries = [...(lb.rivals || []), me]
    .sort((a, b) => b.score - a.score)
    .map((entry, idx) => ({ ...entry, rank: idx + 1 }));
  const meRow = entries.find((e) => e.isMe);
  return {
    weekKey: lb.weekKey,
    resetsAt: info.resetsAt,
    msUntilReset: info.msUntilReset,
    userRank: meRow ? meRow.rank : entries.length,
    userWeeklyScore: me.score,
    gamesPlayed: me.games,
    bestByGame: lb.bestByGame || {},
    lastWeek: lb.lastWeek || null,
    entries,
    prizes: [
      { place: "1 место", reward: "+500 ★ X5 Клуба · Бейдж «Герой недели»" },
      { place: "2–3 место", reward: "+250 ★ X5 Клуба · Купон на свежие фрукты" },
      { place: "Топ-10", reward: "+100 ★ X5 Клуба · Вклад в Корзину доброты" },
    ],
  };
}

function buildProjectWeeklyNews(
  p: CityProjectDef,
  cityName: string,
  votes: number,
  weekNum: number,
  nowMs = Date.now(),
): ProjectNewsEntry[] {
  const hash = fnv1aHash(`${p.id}:${cityName}`);
  const basePct = 18 + (hash % 24) + Math.min(28, Math.round(votes / 25));
  const simWeek = Math.max(1, (weekNum % 52) || 1);
  const stages = [
    {
      offset: 0,
      status: "На этой неделе",
      pct: Math.min(96, basePct + 14),
      headline: `Неделя #${simWeek}: активная фаза работ (${cityName})`,
      details: `По проекту «${p.title}» (${p.category}) согласованы поставки и график с подрядчиком; охват: ${p.beneficiaries}.`,
      nextStep: "Публикация фотоотчёта и сметы на следующей неделе",
    },
    {
      offset: -1,
      status: "Отчёт волонтёров",
      pct: Math.min(82, basePct + 6),
      headline: `Поддержка жителей (${votes} голосов) и запуск сметы`,
      details: `Команда БФ «Выручаем» и активисты «Пятёрочки» провели выездную встречу по площадке в г. ${cityName}.`,
      nextStep: "Приёмка первой партии материалов",
    },
    {
      offset: -2,
      status: "Старт инициативы",
      pct: Math.max(10, basePct - 6),
      headline: "Старт сбора голосов и паспорт проекта",
      details: `${p.summary} Запланированный бюджет фонда X5: ${Number(p.budgetRub || 950000).toLocaleString("ru-RU")} ₽.`,
      nextStep: "Формирование рабочей группы жителей",
    },
  ];
  return stages.map((st, idx) => {
    const entryMs = nowMs - idx * 7 * 86_400_000;
    return {
      weekLabel: `Неделя ${Math.max(1, simWeek + st.offset)}`,
      date: formatMskDateRu(entryMs),
      status: st.status,
      progressPct: st.pct,
      headline: st.headline,
      details: st.details,
      nextStep: st.nextStep,
    };
  });
}

export function buildCityLeaderboardResponse(
  state: LiveRootState,
  leagueFilter = "all",
  nowMs = Date.now(),
): CityLeaderboardResponse {
  const x5 = state.x5;
  const supId = x5.supportedRegionId || "c_kzn";
  const homeCity = getCityById(x5.homeRegionId);
  const mascotLabel = state.mascotGender === "female" ? "Пятюша" : "Пятёрик";
  const userName = state.profile.username || `Ты (${mascotLabel})`;
  const contribs = x5.cityContributions || {};
  const tickSlice = Math.floor(nowMs / 5000);
  const baseWeekKey = getIsoWeekInfo(nowMs).weekKey;
  const activeKey = x5.weeklyLeaderboard?.weekKey;
  const preservedSimKey =
    activeKey && activeKey.startsWith(`${baseWeekKey}-S`) ? activeKey : undefined;
  const { info } = ensureWeeklyLeaderboard(x5, nowMs, preservedSimKey);
  const weekNum =
    Number((x5.weeklyLeaderboard?.weekKey || info.weekKey).match(/W(\d+)/)?.[1] || 49) +
    ((x5.weeklyLeaderboard?.weekKey || "").includes("-S") ? 1 : 0);

  const filtered = CITY_COMMUNITIES.filter(
    (c) => leagueFilter === "all" || c.league === leagueFilter,
  );
  const minLeagueBuyers =
    filtered.reduce(
      (m, c) => Math.min(m, Number(c.activeBuyersPerHour || 2000)),
      Infinity,
    ) || 420;

  const rawList = filtered.map((c) => {
    const userContrib = Number(contribs[c.id] || 0);
    const { liveBuyersPerHour, fairnessCoef } = computeLiveFairness(
      c.id,
      c.activeBuyersPerHour,
      leagueFilter,
      minLeagueBuyers,
      tickSlice,
    );
    const groupPoints = c.baseGroupPoints + userContrib;
    const fairnessPoints = Math.max(100, Math.round(groupPoints * fairnessCoef));
    const isSupported = c.id === supId;
    const base = Array.isArray(c.projects) ? c.projects : [];
    const custom = Array.isArray(x5.cityProjects?.[c.id]) ? x5.cityProjects[c.id] : [];
    const votesMap = x5.projectVotes || {};
    const userVoted = new Set(x5.userVotedProjects || []);
    const projects = [...custom, ...base]
      .map((p) => {
        const votes = (p.baseVotes || 0) + Number(votesMap[p.id] || 0);
        const news = Array.isArray(p.news) && p.news.length
          ? p.news
          : buildProjectWeeklyNews(p, c.name, votes, weekNum, nowMs);
        return {
          ...p,
          votes,
          userVoted: userVoted.has(p.id),
          news,
        };
      })
      .sort((a, b) => b.votes - a.votes);

    const roster: { name: string; score: number; isMe: boolean; note: string | null }[] =
      c.sampleRoster.map((r, i) => ({
        name: r,
        score: Math.max(
          420,
          Math.round((c.baseGroupPoints / Math.max(10, c.membersCount)) * (1.5 - i * 0.14)),
        ),
        isMe: false,
        note: null,
      }));
    if (isSupported || userContrib > 0) {
      roster.unshift({
        name: userName,
        score: userContrib,
        isMe: true,
        note: homeCity.id !== c.id ? `Из: ${homeCity.name}` : "Местный",
      });
    }
    return {
      ...c,
      liveBuyersPerHour,
      fairnessCoef,
      activeMembers: c.membersCount + (isSupported ? 1 : 0),
      userContribution: userContrib,
      groupPoints,
      fairnessPoints,
      isSupported,
      projects,
      topProject: projects[0] || null,
      proposedProject: projects[0]?.title || c.proposedProject,
      topMembers: roster.slice(0, 6),
    };
  });

  const totalFairness = rawList.reduce((acc, c) => acc + c.fairnessPoints, 0);
  const entries: CityLeaderboardEntry[] = rawList
    .map((c) => ({
      ...c,
      winProbabilityPct:
        totalFairness > 0 ? Number(((c.fairnessPoints / totalFairness) * 100).toFixed(1)) : 0,
    }))
    .sort((a, b) => b.fairnessPoints - a.fairnessPoints)
    .map((c, idx) => ({ ...c, rank: idx + 1 }));

  const projectNewsFeed: ProjectNewsDigestItem[] = [];
  for (const c of entries) {
    for (const p of c.projects) {
      if (p.userVoted || c.isSupported) {
        projectNewsFeed.push({
          cityId: c.id,
          cityName: c.name,
          projectId: p.id,
          projectTitle: p.title,
          category: p.category,
          votes: p.votes,
          userVoted: p.userVoted,
          latest: p.news[0],
        });
      }
    }
  }
  projectNewsFeed.sort((a, b) => Number(b.userVoted) - Number(a.userVoted) || b.votes - a.votes);

  return {
    league: leagueFilter,
    updatedAt: nowMs,
    supportedCity: getCityById(supId),
    homeCity,
    supportNote: x5.supportNote || "",
    entries,
    lastRouletteWinner: x5.lastRouletteWinner || null,
    projectNewsFeed,
  };
}

function ok(data: Record<string, unknown>): {
  status: number;
  payload: ApiEnvelope<Record<string, unknown>>;
} {
  return {
    status: 200,
    payload: { success: true, data: { ...data, status: 200 } },
  };
}

function fail(
  message: string,
  code = 400,
): { status: number; payload: ApiEnvelope<Record<string, unknown>> } {
  return {
    status: code,
    payload: { success: false, error: message, data: { status: code, error: message } },
  };
}

const VALID_WARDROBE_CATS = new Set<WardrobeSlot>(["top", "pants", "hat", "acc"]);

const OP_FINGERPRINT_KEYS = [
  "amountRub",
  "receiptTotal",
  "step",
  "remainderRub",
  "pointsCost",
  "usePoints",
  "addDonationRub",
  "amount",
  "chain",
  "brandId",
  "itemId",
  "category",
  "slot",
  "apartmentId",
  "poolId",
  "memberId",
  "eventId",
  "projectId",
  "taskId",
  "deckId",
  "promoId",
  "recipeId",
  "gameId",
  "id",
  "receiptHash",
  "targetStatus",
] as const;

function buildOperationFingerprint(pathname: string, body?: Record<string, unknown>): string {
  const parts: string[] = [pathname];
  if (body && typeof body === "object") {
    for (const key of OP_FINGERPRINT_KEYS) {
      const val = body[key];
      if (val === undefined || val === null) continue;
      if (typeof val === "number") {
        parts.push(`${key}=${Number.isFinite(val) ? Math.round(val * 100) / 100 : "NaN"}`);
      } else if (typeof val === "boolean") {
        parts.push(`${key}=${val ? "1" : "0"}`);
      } else if (typeof val === "string") {
        parts.push(`${key}=${val.trim().slice(0, 64)}`);
      }
    }
  }
  const canonical = parts.join("|");
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < canonical.length; i++) {
    const ch = canonical.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, "0")}${(h2 >>> 0).toString(16).padStart(8, "0")}`;
}

export function dispatchX5Action(
  prevState: LiveRootState,
  method: string,
  rawPath: string,
  body: Record<string, unknown> = {},
  nowMs = Date.now(),
): {
  state: LiveRootState;
  status: number;
  payload: ApiEnvelope<Record<string, unknown>>;
} {
  const [rawPathname, rawQuery = ""] = rawPath.split("?");
  const pathname = rawPathname.replace(/^\/api\/v1/, "").replace(/\/+$/, "") || "/";
  const searchParams = new URLSearchParams(rawQuery);
  const isMutation =
    method.toUpperCase() !== "GET" &&
    pathname !== "/x5/charity/holiday-basket" &&
    pathname !== "/x5/leaderboard" &&
    pathname !== "/x5/city-leaderboard" &&
    pathname !== "/x5/admin/analytics" &&
    pathname !== "/x5/charity/impact";

  const state = normalizeRootState(
    JSON.parse(JSON.stringify(prevState)) as Partial<LiveRootState>,
    nowMs,
  );
  const x5 = state.x5;
  const tel = (x5.telemetry = normalizeTelemetryState(x5.telemetry, nowMs));
  const touchTel = () => {
    tel.lastUpdatedAt = new Date(nowMs).toISOString();
  };

  let opId = "";
  if (isMutation && body?.operationId !== undefined && body?.operationId !== null) {
    if (typeof body.operationId !== "string") {
      return {
        state: prevState,
        ...fail("Некорректный формат operationId (допустимы латиница, цифры и _ : . - до 128 символов)"),
      };
    }
    const trimmedOpId = body.operationId.trim();
    if (trimmedOpId.length > 0 && !isValidOperationId(trimmedOpId)) {
      return {
        state: prevState,
        ...fail("Некорректный формат operationId (допустимы латиница, цифры и _ : . - до 128 символов)"),
      };
    }
    opId = trimmedOpId;
  }
  if (isMutation && opId) {
    const opFp = buildOperationFingerprint(pathname, body);
    const prevFpMap = state.processedOpFingerprints || {};
    if (state.processedOpIds.includes(opId)) {
      const existingFp = prevFpMap[opId];
      if (existingFp && existingFp !== opFp) {
        return {
          state: prevState,
          ...fail("operationId уже использован для другой операции"),
        };
      }
      return {
        state: prevState,
        ...ok({
          idempotentReplay: true,
          operationId: opId,
          gender: state.mascotGender,
          x5: decorateX5State(prevState.x5),
          promos: computeX5Promos(prevState.x5, nowMs),
          leaderboard: buildLeaderboardResponse(prevState, nowMs),
          cityLeaderboard: buildCityLeaderboardResponse(prevState, "all", nowMs),
        }),
      };
    }
    const nextOpIds = [...state.processedOpIds, opId].slice(-200);
    const nextFpMap: Record<string, string> = {};
    for (const id of nextOpIds) {
      if (id === opId) {
        nextFpMap[id] = opFp;
      } else if (prevFpMap[id]) {
        nextFpMap[id] = prevFpMap[id];
      }
    }
    state.processedOpIds = nextOpIds;
    state.processedOpFingerprints = nextFpMap;
  }

  if (pathname === "/x5/mascot") {
    if (body?.gender === "male" || body?.gender === "female") {
      state.mascotGender = body.gender;
    }
    return { state, ...ok({ gender: state.mascotGender }) };
  }

  if (pathname === "/x5/state") {
    applySatietyDecay(x5, nowMs);
    return {
      state,
      ...ok({
        gender: state.mascotGender,
        x5: decorateX5State(x5),
        promos: computeX5Promos(x5, nowMs),
      }),
    };
  }

  if (pathname === "/x5/hunger-tick") {
    const burn = typeof body?.burn === "number" ? body.burn : 0;
    applySatietyDecay(x5, nowMs, burn);
    return {
      state,
      ...ok({
        satiety: x5.satiety,
        satietyUpdatedAtMs: x5.satietyUpdatedAtMs,
        x5: decorateX5State(x5),
      }),
    };
  }

  if (pathname === "/x5/wardrobe/buy") {
    const category = String(body?.category || "") as WardrobeSlot;
    const itemId = String(body?.itemId || "");
    const cat = WARDROBE_CATALOG.find((c) => c.key === category);
    const item = cat?.items.find((i) => i.id === itemId);
    if (!item || !VALID_WARDROBE_CATS.has(category)) {
      return { state: prevState, ...fail("Предмет гардероба не найден") };
    }
    if (!x5.wardrobe.owned.includes(itemId)) {
      if ((x5.x5Points || 0) < (item.price || 0)) {
        return { state: prevState, ...fail("Недостаточно баллов X5 Клуба") };
      }
      x5.x5Points -= item.price || 0;
      x5.wardrobe.owned.push(itemId);
      tel.wardrobePurchases += 1;
      touchTel();
    }
    x5.wardrobe.equipped[category] = itemId;
    return {
      state,
      ...ok({
        gender: state.mascotGender,
        x5: decorateX5State(x5),
        promos: computeX5Promos(x5, nowMs),
      }),
    };
  }

  if (pathname === "/x5/wardrobe/equip") {
    const category = String(body?.category || "") as WardrobeSlot;
    const itemId = String(body?.itemId || "");
    const cat = WARDROBE_CATALOG.find((c) => c.key === category);
    const item = cat?.items.find((i) => i.id === itemId);
    if (!item || !VALID_WARDROBE_CATS.has(category)) {
      return { state: prevState, ...fail("Предмет гардероба не найден") };
    }
    if ((item.price || 0) > 0 && !x5.wardrobe.owned.includes(itemId)) {
      return { state: prevState, ...fail("Сначала купите предмет в гардеробе") };
    }
    if (!x5.wardrobe.owned.includes(itemId)) x5.wardrobe.owned.push(itemId);
    x5.wardrobe.equipped[category] = itemId;
    return {
      state,
      ...ok({
        gender: state.mascotGender,
        x5: decorateX5State(x5),
        promos: computeX5Promos(x5, nowMs),
      }),
    };
  }

  if (pathname === "/x5/decor/buy") {
    const aptId = String(body?.apartmentId || x5.activeApartment || "studio");
    const slot = String(body?.slot || "");
    const itemId = String(body?.itemId || "");
    const reqColorId = typeof body?.colorId === "string" ? body.colorId : undefined;
    const apt = x5.apartments?.[aptId];
    const resolved = resolveDecorSelection(slot, itemId, reqColorId);
    if (!apt || !apt.unlocked) return { state: prevState, ...fail("Квартира недоступна") };
    if (!resolved || !DECOR_CATALOG.some((c) => c.key === slot)) {
      return { state: prevState, ...fail("Элемент декора не найден") };
    }
    const { item, modelId } = resolved;
    const token = `${slot}:${modelId}`;
    const price = getDecorPrice(aptId, slot, modelId);
    const alreadyOwned = isDecorModelOwned(apt, aptId, slot, modelId);
    if (!alreadyOwned) {
      if ((x5.x5Points || 0) < price) {
        return { state: prevState, ...fail("Недостаточно баллов X5 Клуба") };
      }
      x5.x5Points -= price;
      tel.decorPurchases += 1;
      touchTel();
    }
    if (!apt.ownedDecor.includes(token)) {
      apt.ownedDecor.push(token);
    }
    apt.cfg[slot] = modelId;
    apt.colors = apt.colors || {};
    apt.modelColors = apt.modelColors || {};
    if (item.colors && item.colors.length > 0) {
      const validIds = new Set(item.colors.map((c) => c.id));
      const nextColor =
        (reqColorId && validIds.has(reqColorId) ? reqColorId : undefined) ||
        (itemId !== modelId && resolved.colorId && validIds.has(resolved.colorId) ? resolved.colorId : undefined) ||
        (apt.modelColors[token] && validIds.has(apt.modelColors[token]) ? apt.modelColors[token] : undefined) ||
        item.defaultColor ||
        item.colors[0].id;
      apt.colors[slot] = nextColor;
      apt.modelColors[token] = nextColor;
    } else {
      delete apt.colors[slot];
    }
    return {
      state,
      ...ok({
        gender: state.mascotGender,
        x5: decorateX5State(x5),
        promos: computeX5Promos(x5, nowMs),
      }),
    };
  }

  if (pathname === "/x5/decor/equip") {
    const aptId = String(body?.apartmentId || x5.activeApartment || "studio");
    const slot = String(body?.slot || "");
    const itemId = String(body?.itemId || "");
    const reqColorId = typeof body?.colorId === "string" ? body.colorId : undefined;
    const apt = x5.apartments?.[aptId];
    const resolved = resolveDecorSelection(slot, itemId, reqColorId);
    if (!apt || !apt.unlocked) return { state: prevState, ...fail("Квартира недоступна") };
    if (!resolved) return { state: prevState, ...fail("Элемент декора не найден") };
    const { item, modelId } = resolved;
    const token = `${slot}:${modelId}`;
    const price = getDecorPrice(aptId, slot, modelId);
    const owned = isDecorModelOwned(apt, aptId, slot, modelId);
    if (price > 0 && !owned) {
      return { state: prevState, ...fail("Сначала купите эту модель декора") };
    }
    if (!apt.ownedDecor.includes(token)) apt.ownedDecor.push(token);
    apt.cfg[slot] = modelId;
    apt.colors = apt.colors || {};
    apt.modelColors = apt.modelColors || {};
    if (item.colors && item.colors.length > 0) {
      const validIds = new Set(item.colors.map((c) => c.id));
      const nextColor =
        (reqColorId && validIds.has(reqColorId) ? reqColorId : undefined) ||
        (itemId !== modelId && resolved.colorId && validIds.has(resolved.colorId) ? resolved.colorId : undefined) ||
        (apt.modelColors[token] && validIds.has(apt.modelColors[token]) ? apt.modelColors[token] : undefined) ||
        item.defaultColor ||
        item.colors[0].id;
      apt.colors[slot] = nextColor;
      apt.modelColors[token] = nextColor;
    } else {
      delete apt.colors[slot];
    }
    return {
      state,
      ...ok({
        gender: state.mascotGender,
        x5: decorateX5State(x5),
        promos: computeX5Promos(x5, nowMs),
      }),
    };
  }

  if (pathname === "/x5/decor/color") {
    const aptId = String(body?.apartmentId || x5.activeApartment || "studio");
    const slot = String(body?.slot || "");
    const rawModelId = String(body?.modelId || body?.itemId || x5.apartments?.[aptId]?.cfg?.[slot] || "");
    const colorId = String(body?.colorId || "");
    const apt = x5.apartments?.[aptId];
    if (!apt || !apt.unlocked) return { state: prevState, ...fail("Квартира недоступна") };
    if (!DECOR_CATALOG.some((c) => c.key === slot)) {
      return { state: prevState, ...fail("Категория декора не найдена") };
    }
    const resolved = resolveDecorSelection(slot, rawModelId, colorId);
    if (!resolved || !resolved.item.colors || resolved.item.colors.length === 0) {
      return { state: prevState, ...fail("Для этой модели нет палитры цветов") };
    }
    const colorOpt = resolved.item.colors.find((c) => c.id === colorId);
    if (!colorOpt) {
      return { state: prevState, ...fail("Цвет не найден в палитре модели") };
    }
    const modelId = resolved.modelId;
    const token = `${slot}:${modelId}`;
    const price = getDecorPrice(aptId, slot, modelId);
    if (price > 0 && !isDecorModelOwned(apt, aptId, slot, modelId)) {
      return { state: prevState, ...fail("Сначала купите эту модель, чтобы менять цвет") };
    }
    if (!apt.ownedDecor.includes(token)) apt.ownedDecor.push(token);
    apt.cfg[slot] = modelId;
    apt.colors = apt.colors || {};
    apt.modelColors = apt.modelColors || {};
    apt.colors[slot] = colorOpt.id;
    apt.modelColors[token] = colorOpt.id;
    return {
      state,
      ...ok({
        gender: state.mascotGender,
        x5: decorateX5State(x5),
        promos: computeX5Promos(x5, nowMs),
      }),
    };
  }

  if (pathname === "/x5/apartment/buy") {
    const aptId = String(body?.apartmentId || "whitebox_jk");
    const apt = x5.apartments?.[aptId];
    if (!apt) return { state: prevState, ...fail("Квартира не найдена") };
    if (!apt.unlocked) {
      const studioDone = computeApartmentCompletion(x5.apartments.studio);
      if (!studioDone.complete) {
        return {
          state: prevState,
          ...fail(`Сначала обустрой все категории в студии (${studioDone.doneCount}/${studioDone.total})`),
        };
      }
      const price = apt.price || 500;
      if ((x5.x5Points || 0) < price) {
        return { state: prevState, ...fail("Недостаточно баллов X5 Клуба для покупки квартиры") };
      }
      x5.x5Points -= price;
      apt.unlocked = true;
    }
    x5.activeApartment = aptId;
    return {
      state,
      ...ok({
        gender: state.mascotGender,
        x5: decorateX5State(x5),
        promos: computeX5Promos(x5, nowMs),
      }),
    };
  }

  if (pathname === "/x5/apartment/switch") {
    const aptId = String(body?.apartmentId || "studio");
    const apt = x5.apartments?.[aptId];
    if (!apt || !apt.unlocked) {
      return { state: prevState, ...fail("Эта квартира ещё не открыта") };
    }
    x5.activeApartment = aptId;
    return {
      state,
      ...ok({
        gender: state.mascotGender,
        x5: decorateX5State(x5),
        promos: computeX5Promos(x5, nowMs),
      }),
    };
  }

  if (pathname === "/x5/region") {
    if (body?.homeRegionId && CITY_COMMUNITIES.some((c) => c.id === body.homeRegionId)) {
      x5.homeRegionId = String(body.homeRegionId);
    }
    if (
      body?.supportedRegionId &&
      CITY_COMMUNITIES.some((c) => c.id === body.supportedRegionId)
    ) {
      x5.supportedRegionId = String(body.supportedRegionId);
    }
    if (typeof body?.supportNote === "string") {
      x5.supportNote = sanitizeShortLabel(body.supportNote, 140);
    }
    return {
      state,
      ...ok({
        gender: state.mascotGender,
        x5: decorateX5State(x5),
        cityLeaderboard: buildCityLeaderboardResponse(state, "all", nowMs),
      }),
    };
  }

  if (pathname === "/x5/family/add") {
    const name = sanitizeShortLabel(body?.name, 24);
    const relation = sanitizeShortLabel(body?.relation || "Семья", 24) || "Семья";
    const cityId = CITY_COMMUNITIES.some((c) => c.id === body?.cityId)
      ? String(body.cityId)
      : "c_kzn";
    const gender: MascotGender = body?.gender === "male" ? "male" : "female";
    if (!name) return { state: prevState, ...fail("Укажите имя близкого") };

    let handle: string;
    const rawHandle = typeof body?.handle === "string" ? body.handle.trim() : "";
    if (rawHandle) {
      const stripped = rawHandle.replace(/^@+/, "").toLowerCase();
      if (!/^[a-z0-9_]{3,24}$/.test(stripped) || /^\d{7,}$/.test(stripped)) {
        return {
          state: prevState,
          ...fail("Никнейм должен содержать 3–24 символа (латиница, цифры, _), без номера телефона и email"),
        };
      }
      handle = `@${stripped}`;
      const exists = x5.family.members.some(
        (m) => String(m.handle || "").toLowerCase() === handle,
      );
      if (exists) {
        return {
          state: prevState,
          ...fail(`Участник ${handle} уже есть в списке семьи`),
        };
      }
    } else {
      handle = `@x5_${fnv1aHash(`${name}:${nowMs}`).toString(36).slice(0, 6)}`;
    }

    const member = {
      id: `fam_${fnv1aHash(`${name}:${handle}:${nowMs}`).toString(36)}`,
      name,
      handle,
      relation,
      cityId,
      gender,
    };
    x5.family.members.push(member);
    return { state, ...ok({ member, x5: decorateX5State(x5) }) };
  }

  if (pathname === "/x5/family/gift-food") {
    const memberId = String(body?.memberId || "fam_mom");
    const member =
      x5.family.members.find((m) => m.id === memberId) || x5.family.members[0];
    if (!member) {
      return {
        state: prevState,
        ...fail("В списке семьи нет получателей для подарка"),
      };
    }
    const amountRub = parseFinitePositiveInt(
      body?.amountRub === undefined ? 5000 : body.amountRub,
      500,
      25000,
    );
    if (amountRub === null) {
      return {
        state: prevState,
        ...fail("Сумма сертификата должна быть конечным числом от 500 до 25 000 ₽"),
      };
    }
    const note =
      sanitizeShortLabel(body?.note, 120) ||
      "На продукты в Пятёрочке и Перекрёстке от семьи";
    const city = getCityById(member.cityId);
    const giftNum = 1000 + (fnv1aHash(`${member.id}:${nowMs}:${amountRub}`) % 9000);
    const gift = {
      id: `gift_${fnv1aHash(`${nowMs}:${giftNum}`).toString(36)}`,
      code: `X5GIFT-${giftNum}`,
      memberId: member.id,
      memberName: member.name,
      cityId: city.id,
      cityName: city.name,
      amountRub,
      note,
      createdAt: formatMskDateTime(nowMs),
    };
    x5.family.gifts.unshift(gift);
    const { newlyUnlockedEvents, autoTriggerEvent } = applyDonationAndCheckMilestones(x5, amountRub);
    x5.basketsDonated = (x5.basketsDonated || 0) + 1;
    const bonusPoints = Math.min(250, Math.max(40, Math.round(amountRub / 60)));
    const cityPts = Math.round(amountRub / 20);
    x5.x5Points = (x5.x5Points || 0) + bonusPoints;
    creditRegionalScore(x5, cityPts, city.id);
    const whitelistedRelation = ALLOWED_FAMILY_RELATIONS.get(
      String(member.relation || "").trim().toLowerCase(),
    );
    appendLedgerEntry(x5, {
      source: whitelistedRelation ? `Подарок семье · ${whitelistedRelation}` : "Подарок семье · сертификат",
      chain: "5ka",
      amountRub,
      basketsEq: 1,
      nowMs,
      operationId: opId,
    });
    const { lb } = ensureWeeklyLeaderboard(x5, nowMs);
    lb.userScore = (lb.userScore || 0) + cityPts;
    return {
      state,
      ...ok({
        gift,
        bonusPoints,
        cityPts,
        newlyUnlockedEvents,
        autoTriggerEvent,
        x5: decorateX5State(x5),
        promos: computeX5Promos(x5, nowMs),
        cityLeaderboard: buildCityLeaderboardResponse(state, "all", nowMs),
      }),
    };
  }

  if (pathname === "/x5/family/pool/create") {
    const isSelf = Boolean(body?.isSelf);
    const member = !isSelf
      ? x5.family.members.find((m) => m.id === body?.targetMemberId)
      : null;
    const targetName = isSelf
      ? "Твоя квартира"
      : member?.name || sanitizeShortLabel(body?.targetName, 32) || "Мама Елена";
    const slot = String(body?.slot || "tv");
    const itemId = String(body?.itemId || "tv_modern");
    const item = findDecorItem(slot, itemId);
    if (!item) return { state: prevState, ...fail("Элемент декора не найден") };
    const targetCost = Math.max(
      80,
      getDecorPrice(x5.activeApartment || "studio", slot, itemId) || item.price || 240,
    );
    const pool = {
      id: `pool_${fnv1aHash(`${slot}:${itemId}:${nowMs}`).toString(36)}`,
      targetMemberId: member?.id || (isSelf ? "me" : "fam_mom"),
      targetName,
      isSelf,
      slot,
      itemId,
      itemName: item.name,
      targetCost,
      collected: 0,
      completed: false,
      contributors: [],
    };
    x5.family.pools.unshift(pool);
    return { state, ...ok({ pool, x5: decorateX5State(x5) }) };
  }

  if (pathname === "/x5/family/pool/contribute") {
    const poolId = String(body?.poolId || "");
    const pool = x5.family.pools.find((p) => p.id === poolId);
    if (!pool) return { state: prevState, ...fail("Сбор семьи не найден") };
    if (pool.completed) return { state, ...ok({ pool, x5: decorateX5State(x5) }) };

    const isFamilyChipIn = Boolean(body?.isFamilyChipIn);
    const remaining = Math.max(0, pool.targetCost - pool.collected);
    const rawAmount = parseFinitePositiveInt(
      body?.amount === undefined ? 60 : body.amount,
      10,
      MAX_DONATION_RUB,
    );
    if (rawAmount === null) {
      return {
        state: prevState,
        ...fail("Сумма вклада в сбор должна быть конечным числом от 10 до 100 000 ★"),
      };
    }
    const amount = Math.min(remaining || rawAmount, rawAmount);
    if (!isFamilyChipIn) {
      if ((x5.x5Points || 0) < amount) {
        return { state: prevState, ...fail("Недостаточно баллов X5 Клуба") };
      }
      x5.x5Points -= amount;
    }
    const familyFallback =
      x5.family.members[fnv1aHash(`${poolId}:${nowMs}`) % Math.max(1, x5.family.members.length)]?.name ||
      "Семья";
    const fallbackContributor =
      sanitizeShortLabel(isFamilyChipIn ? familyFallback : "Ты", 24) || "Ты";
    const contributorName =
      sanitizeShortLabel(body?.contributorName, 24) || fallbackContributor;
    pool.collected += amount;
    pool.contributors.push({ name: contributorName, amount, at: formatMskDateTime(nowMs) });
    creditRegionalScore(x5, Math.round(amount / 2));
    if (pool.collected >= pool.targetCost) {
      pool.collected = pool.targetCost;
      pool.completed = true;
      if (pool.isSelf) {
        const apt = x5.apartments?.[x5.activeApartment || "studio"];
        const resolved = resolveDecorSelection(pool.slot, pool.itemId);
        const modelId = resolved?.modelId || pool.itemId;
        const token = `${pool.slot}:${modelId}`;
        if (apt) {
          if (!apt.ownedDecor.includes(token)) apt.ownedDecor.push(token);
          apt.cfg[pool.slot] = modelId;
          if (resolved?.colorId) {
            apt.colors = apt.colors || {};
            apt.modelColors = apt.modelColors || {};
            apt.colors[pool.slot] = resolved.colorId;
            apt.modelColors[token] = resolved.colorId;
          }
        }
      }
    }
    return { state, ...ok({ pool, x5: decorateX5State(x5) }) };
  }

  if (pathname === "/x5/event-donate") {
    let validReceiptTotal: number | null = null;
    if (body?.receiptTotal !== undefined && body?.receiptTotal !== null) {
      if (
        typeof body.receiptTotal !== "number" ||
        !Number.isFinite(body.receiptTotal) ||
        body.receiptTotal <= 0 ||
        body.receiptTotal > MAX_DONATION_RUB * 10
      ) {
        return {
          state: prevState,
          ...fail("Сумма чека должна быть конечным положительным числом"),
        };
      }
      validReceiptTotal = body.receiptTotal;
    }

    let amountRub: number | null = null;
    if (validReceiptTotal !== null) {
      const stepNum = body?.step === undefined ? (x5.roundingStep || 10) : body.step;
      const validStep =
        typeof stepNum === "number" && (VALID_ROUNDING_STEPS as readonly number[]).includes(stepNum)
          ? (stepNum as 1 | 10 | 50 | 100)
          : 10;
      const roundedDonation = Math.max(
        1,
        Math.round(calculateRounding(validReceiptTotal, validStep).donationRub),
      );
      if (roundedDonation > MAX_DONATION_RUB) {
        return {
          state: prevState,
          ...fail(`Сумма взноса не может превышать ${MAX_DONATION_RUB} ₽`),
        };
      }
      amountRub = roundedDonation;
    } else if (body?.amountRub !== undefined && body?.amountRub !== null) {
      if (
        typeof body.amountRub !== "number" ||
        !Number.isFinite(body.amountRub) ||
        body.amountRub < 1 ||
        body.amountRub > MAX_DONATION_RUB
      ) {
        return {
          state: prevState,
          ...fail(`Сумма взноса должна быть конечным числом от 1 до ${MAX_DONATION_RUB} ₽`),
        };
      }
      amountRub = Math.round(body.amountRub);
    }

    if (amountRub === null) {
      return {
        state: prevState,
        ...fail("Укажите корректную положительную сумму взноса или чека"),
      };
    }

    const rawChain = body?.chain === undefined ? "5ka" : body.chain;
    if (typeof rawChain !== "string" || !VALID_CHAINS.has(rawChain)) {
      return {
        state: prevState,
        ...fail("Недопустимая торговая сеть (допустимы: 5ka, perekrestok, chizhik)"),
      };
    }
    const chain = rawChain;
    const mult = chain === "chizhik" ? 1.1 : 1.0;
    const activeCampaignIds = body?.campaignIds
      ? normalizeCampaignIds(body.campaignIds)
      : normalizeCampaignIds(x5.selectedCampaignIds);

    const { newlyUnlockedEvents, autoTriggerEvent } = applyDonationAndCheckMilestones(x5, amountRub);
    const addBaskets = Math.floor(amountRub / FOOD_SET_UNIT_RUB);
    x5.basketsDonated = (x5.basketsDonated || 0) + addBaskets;
    const ptsEarned = Math.max(4, Math.round((amountRub / 12) * mult));
    const ratingEarned = Math.max(4, Math.round((amountRub / 8) * mult));
    x5.x5Points = (x5.x5Points || 0) + ptsEarned;
    creditRegionalScore(x5, ratingEarned);
    const isAutoCheck =
      typeof body?.source === "string" && body.source.trim().startsWith("Авточек (демо)");
    const prefix = isAutoCheck
      ? `Авточек (демо) · ${CHAIN_LABELS[chain] || "X5"}`
      : validReceiptTotal !== null
        ? `Округление чека · ${CHAIN_LABELS[chain] || "X5"}`
        : `Прямой взнос · ${CHAIN_LABELS[chain] || "X5"}`;
    const regionHint = normalizeOptionalRegionId(body?.regionId);
    const householdHint = normalizeOptionalHousehold(body?.dietHousehold);
    const entries = appendSplitCampaignLedger(x5, {
      prefix,
      chain,
      totalRub: amountRub,
      campaignIds: activeCampaignIds,
      basketsEqTotal: addBaskets,
      nowMs,
      operationId: opId,
      regionId: regionHint,
      household: householdHint,
    });
    const entry = entries[0];
    const donateChannel = isAutoCheck ? "auto_receipt" : validReceiptTotal !== null ? "rounding" : "direct";
    tel.donationsByChannel[donateChannel].count += 1;
    tel.donationsByChannel[donateChannel].rub = Number(
      (tel.donationsByChannel[donateChannel].rub + amountRub).toFixed(2),
    );
    touchTel();
    const { lb } = ensureWeeklyLeaderboard(x5, nowMs);
    lb.userScore = (lb.userScore || 0) + ratingEarned;

    return {
      state,
      ...ok({
        amountRub,
        ptsEarned,
        ratingEarned,
        receiptHash: entry.receiptHash,
        ledgerEntry: entry,
        splitEntries: entries,
        campaignIds: activeCampaignIds,
        newlyUnlockedEvents,
        autoTriggerEvent,
        x5: decorateX5State(x5),
        promos: computeX5Promos(x5, nowMs),
      }),
    };
  }

  if (pathname === "/x5/event-complete") {
    const eventId = String(body?.eventId || "orphanage");
    const ev = CHARITY_EVENTS.find((e) => e.id === eventId) || CHARITY_EVENTS[0];
    x5.x5Points = (x5.x5Points || 0) + ev.rewardPoints;
    x5.mood = Math.min(100, (x5.mood || 70) + 15);
    if (!x5.events.completedIds.includes(ev.id)) x5.events.completedIds.push(ev.id);
    x5.events.playedAutoEventIds = x5.events.playedAutoEventIds || [];
    if (!x5.events.playedAutoEventIds.includes(ev.id)) x5.events.playedAutoEventIds.push(ev.id);
    if (x5.events.pendingAutoEventId === ev.id) x5.events.pendingAutoEventId = null;
    x5.events.lastPlayed = ev.id;
    tel.deedsCompleted += 1;
    touchTel();
    x5.events.history = [
      { id: ev.id, title: ev.title, rewardPoints: ev.rewardPoints, at: formatMskDateTime(nowMs) },
      ...(x5.events.history || []),
    ].slice(0, 12);
    creditRegionalScore(x5, ev.rewardRating);
    const { lb } = ensureWeeklyLeaderboard(x5, nowMs);
    lb.userScore = (lb.userScore || 0) + ev.rewardRating;
    return {
      state,
      ...ok({
        event: ev,
        x5: decorateX5State(x5),
        leaderboard: buildLeaderboardResponse(state, nowMs),
      }),
    };
  }

  if (pathname === "/x5/city-leaderboard") {
    const league = String(searchParams.get("league") || body?.league || "all");
    return {
      state,
      ...ok({
        cityLeaderboard: buildCityLeaderboardResponse(state, league, nowMs),
        x5: decorateX5State(x5),
      }),
    };
  }

  if (pathname === "/x5/city/project/propose") {
    const cityId = CITY_COMMUNITIES.some((c) => c.id === body?.cityId)
      ? String(body.cityId)
      : x5.supportedRegionId || "c_kzn";
    const title = sanitizeShortLabel(body?.title, 120);
    const category = sanitizeShortLabel(body?.category, 40) || "Инициатива жителей";
    const summary = sanitizeShortLabel(body?.summary, 120);
    const author =
      sanitizeShortLabel(body?.author || state.profile.username, 24) || "Житель города";
    if (title.length < 6 || summary.length < 10) {
      return {
        state: prevState,
        ...fail("Опиши название и суть проекта подробнее (от 10 символов)"),
      };
    }
    const project = {
      id: `p_user_${fnv1aHash(`${cityId}:${title}:${nowMs}`).toString(36)}`,
      title,
      category,
      source: "community",
      author: `${author} · Сообщество`,
      budgetRub: 950000,
      beneficiaries: "Жители района",
      summary,
      baseVotes: 1,
    };
    x5.cityProjects[cityId] = [project, ...(x5.cityProjects[cityId] || [])];
    x5.userVotedProjects.push(project.id);
    x5.x5Points = (x5.x5Points || 0) + 25;
    creditRegionalScore(x5, 25, cityId);
    const league = String(body?.league || "all");
    return {
      state,
      ...ok({
        project: { ...project, votes: 1, userVoted: true },
        cityLeaderboard: buildCityLeaderboardResponse(state, league, nowMs),
        x5: decorateX5State(x5),
      }),
    };
  }

  if (pathname === "/x5/city/project/vote") {
    const projectId = typeof body?.projectId === "string" ? body.projectId.trim() : "";
    const cityId =
      body?.cityId !== undefined && body?.cityId !== null && String(body.cityId).trim() !== ""
        ? String(body.cityId).trim()
        : x5.supportedRegionId || "c_kzn";
    const city = CITY_COMMUNITIES.find((c) => c.id === cityId);
    if (!city) {
      return { state: prevState, ...fail("Город не найден") };
    }
    const cityProjects = [
      ...(Array.isArray(city.projects) ? city.projects : []),
      ...(Array.isArray(x5.cityProjects?.[city.id]) ? x5.cityProjects[city.id] : []),
    ];
    if (!projectId || !cityProjects.some((p) => p.id === projectId)) {
      return { state: prevState, ...fail("Проект города не найден") };
    }
    let bonus = 0;
    if (!x5.userVotedProjects.includes(projectId)) {
      x5.userVotedProjects.push(projectId);
      x5.projectVotes[projectId] = (x5.projectVotes[projectId] || 0) + 1;
      x5.x5Points = (x5.x5Points || 0) + 15;
      bonus = 15;
      creditRegionalScore(x5, 15, city.id);
      tel.cityVotesCast += 1;
      touchTel();
    }
    const league = String(body?.league || "all");
    return {
      state,
      ...ok({
        bonusPoints: bonus,
        cityLeaderboard: buildCityLeaderboardResponse(state, league, nowMs),
        x5: decorateX5State(x5),
      }),
    };
  }

  if (pathname === "/x5/roulette/spin") {
    const league = String(body?.league || "all");
    const data = buildCityLeaderboardResponse(state, league, nowMs);
    let ranked = data.entries || [];
    if (Array.isArray(body?.candidateIds) && body.candidateIds.length) {
      const idSet = new Set(body.candidateIds.map(String));
      const filtered = ranked.filter((c) => idSet.has(c.id));
      if (filtered.length) ranked = filtered;
    }
    if (!ranked.length) return { state: prevState, ...fail("Нет городов в выбранной лиге") };

    const roll =
      typeof body?.roll === "number" && Number.isFinite(body.roll)
        ? body.roll
        : 0.001;
    const spin = spinGrantRoulette(ranked, roll);
    if (!spin) return { state: prevState, ...fail("Нет городов в выбранной лиге") };

    const winner = spin.winner;
    x5.lastRouletteWinner = {
      id: winner.id,
      name: winner.name,
      leagueLabel: winner.leagueLabel,
      membersCount: winner.activeMembers,
      winProbabilityPct: winner.winProbabilityPct,
      proposedProject: winner.topProject?.title || winner.proposedProject,
      spunAt: formatMskDateTime(nowMs),
      winnerIndex: spin.winnerIndex,
      targetAngleDeg: spin.targetAngleDeg,
    };
    tel.grantSpins += 1;
    touchTel();
    return {
      state,
      ...ok({
        winner,
        winnerIndex: spin.winnerIndex,
        sectorStartDeg: spin.sectorStartDeg,
        sectorEndDeg: spin.sectorEndDeg,
        targetAngleDeg: spin.targetAngleDeg,
        cityLeaderboard: buildCityLeaderboardResponse(state, league, nowMs),
        x5: decorateX5State(x5),
      }),
    };
  }

  if (pathname === "/x5/wash") {
    if (body?.dirty) {
      x5.cleanliness = 20;
      x5.mood = Math.max(40, x5.mood - 20);
    } else {
      x5.cleanliness = 100;
      x5.mood = Math.min(100, x5.mood + 18);
      x5.x5Points = (x5.x5Points || 0) + 15;
      creditRegionalScore(x5, 15);
      tel.washCount += 1;
      touchTel();
    }
    return {
      state,
      ...ok({ x5: decorateX5State(x5), promos: computeX5Promos(x5, nowMs) }),
    };
  }

  if (pathname === "/x5/cook") {
    const hasRecipeId =
      body?.recipeId !== undefined && body?.recipeId !== null && body?.recipeId !== "";
    const recipeId = typeof body?.recipeId === "string" ? body.recipeId.trim() : "";
    if (hasRecipeId && !/^[a-z0-9_-]{1,64}$/.test(recipeId)) {
      return {
        state: prevState,
        ...fail("Некорректный идентификатор рецепта"),
      };
    }
    const title = sanitizeShortLabel(body?.title, 80) || "Кулинарный шедевр";
    const inspectionScore = parseFiniteInt(
      body?.inspectionScore === undefined ? 100 : body.inspectionScore,
      0,
      100,
    );
    const timingScore = parseFiniteInt(
      body?.timingScore === undefined ? 100 : body.timingScore,
      0,
      100,
    );
    const explicitQuality =
      body?.quality !== undefined && body?.quality !== null
        ? parseFiniteInt(body.quality, 0, 100)
        : null;
    if (
      inspectionScore === null ||
      timingScore === null ||
      (body?.quality !== undefined && body?.quality !== null && explicitQuality === null)
    ) {
      return {
        state: prevState,
        ...fail("Оценки готовки должны быть конечными числами от 0 до 100"),
      };
    }
    const outcome = ["ideal", "raw", "burnt", "spoiled"].includes(String(body?.outcome))
      ? String(body?.outcome)
      : "ideal";
    const quality = Math.round(
      explicitQuality !== null ? explicitQuality : inspectionScore * 0.6 + timingScore * 0.4,
    );
    const ptsEarned =
      outcome === "ideal" ? Math.max(35, Math.min(70, Math.round(30 + quality * 0.4))) : 10;

    if (outcome === "ideal") {
      if (recipeId) {
        const existing = x5.cookedMasterpieces.find((r) => r.id === recipeId);
        if (existing) {
          existing.times = (existing.times || 1) + 1;
          existing.bestQuality = Math.max(existing.bestQuality || 0, quality);
          existing.lastCookedAt = new Date(nowMs).toISOString();
        } else {
          x5.cookedMasterpieces.push({
            id: recipeId,
            title,
            times: 1,
            bestQuality: quality,
            lastCookedAt: new Date(nowMs).toISOString(),
          });
        }
      }
      x5.satiety = 100;
      x5.satietyUpdatedAtMs = nowMs;
      x5.mood = Math.min(100, (x5.mood ?? 80) + 22);
      x5.cleanliness = Math.max(25, (x5.cleanliness ?? 100) - 18);
    } else {
      x5.satiety = Math.min(100, (x5.satiety ?? 68) + 8);
      x5.satietyUpdatedAtMs = nowMs;
      x5.mood = Math.max(25, (x5.mood ?? 80) - 10);
      x5.cleanliness = Math.max(
        20,
        (x5.cleanliness ?? 100) - (outcome === "burnt" ? 26 : 15),
      );
    }
    x5.x5Points = (x5.x5Points || 0) + ptsEarned;
    creditRegionalScore(x5, ptsEarned);
    tel.cookCount += 1;
    touchTel();
    return {
      state,
      ...ok({
        ptsEarned,
        quality,
        outcome,
        x5: decorateX5State(x5),
        promos: computeX5Promos(x5, nowMs),
      }),
    };
  }

  if (pathname === "/x5/receipt") {
    const incoming = Array.isArray(body?.items) ? body.items : [];
    for (const rawItem of incoming) {
      const item = rawItem as {
        id?: string;
        name?: string;
        qty?: number;
        unit?: string;
        category?: string;
      };
      const cleanId = item?.id ? sanitizeShortLabel(item.id, 80) : "";
      if (!cleanId) continue;
      const cleanName = sanitizeShortLabel(item.name || cleanId, 80) || cleanId;
      const cleanUnit = sanitizeShortLabel(item.unit || "шт", 80) || "шт";
      const cleanCategory = sanitizeShortLabel(item.category || "fresh", 80) || "fresh";
      const safeQty = parseFinitePositiveInt(item.qty === undefined ? 1 : item.qty, 1, 99) ?? 1;
      const found = x5.purchasedProducts.find((p) => p.id === cleanId);
      if (found) {
        found.qty = (found.qty || 1) + safeQty;
        found.boughtAt = `${formatMskDateTime(nowMs)} · Чек X5`;
      } else {
        x5.purchasedProducts.push({
          id: cleanId,
          name: cleanName,
          qty: safeQty,
          unit: cleanUnit,
          category: cleanCategory,
          boughtAt: `${formatMskDateTime(nowMs)} · Чек X5`,
        });
      }
    }
    return {
      state,
      ...ok({ x5: decorateX5State(x5), promos: computeX5Promos(x5, nowMs) }),
    };
  }

  if (pathname === "/x5/profile") {
    if (typeof body?.username === "string") {
      const cleanUsername = sanitizeShortLabel(body.username, 32);
      if (cleanUsername) {
        state.profile.username = cleanUsername;
      }
    }
    if (typeof body?.birthday === "string") {
      const m = /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.exec(body.birthday);
      if (m) {
        x5.birthday = `2000-${m[2]}-${m[3]}`;
      }
    }
    if (Array.isArray(body?.selectedCampaignIds)) {
      x5.selectedCampaignIds = normalizeCampaignIds(body.selectedCampaignIds);
    }
    const autoTriggerEvent: CharityEventDef | null = null;
    if (body?.addDonationRub !== undefined) {
      return {
        state: prevState,
        ...fail("Для учёта пожертвований используйте отдельный эндпоинт /x5/event-donate"),
      };
    }
    if (
      typeof body?.roundingStep === "number" &&
      (VALID_ROUNDING_STEPS as readonly number[]).includes(Number(body.roundingStep))
    ) {
      x5.roundingStep = Number(body.roundingStep);
    }
    return {
      state,
      ...ok({
        profile: state.profile,
        autoTriggerEvent,
        x5: decorateX5State(x5),
        promos: computeX5Promos(x5, nowMs),
      }),
    };
  }

  if (pathname === "/x5/visit") {
    const section = String(body?.section || "").trim();
    const valid = new Set(["room", "bathroom", "games", "deeds", "achievements"]);
    const newlyVisited = valid.has(section) && !x5.visitedSections.includes(section);
    if (newlyVisited) x5.visitedSections.push(section);
    if (section === "room" || section === "bathroom") {
      tel.tamagotchiVisits += 1;
      touchTel();
    }
    return {
      state,
      ...ok({
        section,
        newlyVisited,
        x5: decorateX5State(x5),
        promos: computeX5Promos(x5, nowMs),
      }),
    };
  }

  if (pathname === "/x5/achievements/claim" || pathname === "/x5/achievement/claim") {
    const id = String(body?.id || "");
    const ach = ACHIEVEMENTS_CATALOG.find((a) => a.id === id);
    if (!ach) return { state: prevState, ...fail("Достижение не найдено") };
    if (!isAchievementUnlocked(ach, x5)) {
      return { state: prevState, ...fail("Условие достижения ещё не выполнено") };
    }
    if (x5.claimedAchievements.includes(id)) {
      return {
        state,
        ...ok({
          alreadyClaimed: true,
          x5: decorateX5State(x5),
          promos: computeX5Promos(x5, nowMs),
        }),
      };
    }
    x5.claimedAchievements.push(id);
    x5.x5Points = (x5.x5Points || 0) + ach.bonusPoints;
    const autoTriggerEvent: CharityEventDef | null = null;
    creditRegionalScore(x5, Math.round(ach.bonusPoints / 2));
    return {
      state,
      ...ok({
        claimed: { ...ach, charityMatchRub: 0 },
        autoTriggerEvent,
        x5: decorateX5State(x5),
        promos: computeX5Promos(x5, nowMs),
      }),
    };
  }

  if (
    pathname === "/x5/charity/brand-purchase" ||
    pathname === "/x5/brand/purchase"
  ) {
    const brandId = String(body?.brandId || "stanciya_molochnaya");
    const brand =
      BRAND_CHALLENGES.find((b) => b.id === brandId) || BRAND_CHALLENGES[0];
    const amountRub = parseFinitePositiveInt(
      body?.amountRub === undefined ? 650 : body.amountRub,
      50,
      MAX_DONATION_RUB,
    );
    if (amountRub === null) {
      return {
        state: prevState,
        ...fail("Сумма чека бренда должна быть конечным числом от 50 до 100 000 ₽"),
      };
    }
    const cur = x5.brandProgress[brand.id] || {
      spendRub: 0,
      purchases: 0,
      charityContributedRub: 0,
      claimed: false,
    };
    cur.spendRub += amountRub;
    cur.purchases += 1;
    const charityCut = Math.max(15, Math.round((amountRub * brand.charityPct) / 100));
    cur.charityContributedRub = (cur.charityContributedRub || 0) + charityCut;
    let totalCharityAdd = charityCut;
    appendLedgerEntry(x5, {
      source: `${brand.brand} (${brand.charityPct}% от чека)`,
      chain: brand.chain,
      amountRub: charityCut,
      basketsEq: 0,
      nowMs,
      operationId: opId,
    });

    let milestoneBonusPts = 0;
    let milestoneCharityRub = 0;
    if ((cur.spendRub >= brand.thresholdRub || cur.purchases >= brand.thresholdCount) && !cur.claimed) {
      cur.claimed = true;
      milestoneBonusPts = brand.bonusPoints;
      milestoneCharityRub = brand.charityMatchRub || 0;
      x5.x5Points = (x5.x5Points || 0) + milestoneBonusPts;
      if (milestoneCharityRub > 0) {
        totalCharityAdd += milestoneCharityRub;
        const milestoneBasketsEq = Math.floor(milestoneCharityRub / FOOD_SET_UNIT_RUB);
        x5.basketsDonated = (x5.basketsDonated || 0) + milestoneBasketsEq;
        appendLedgerEntry(x5, {
          source: `Бонус марки ${brand.brand} за месяц`,
          chain: brand.chain,
          amountRub: milestoneCharityRub,
          basketsEq: milestoneBasketsEq,
          nowMs,
          operationId: opId ? `${opId}_bonus` : undefined,
        });
      }
    }
    const { autoTriggerEvent, newlyUnlockedEvents } = applyDonationAndCheckMilestones(x5, totalCharityAdd);
    tel.donationsByChannel.brand.count += 1;
    tel.donationsByChannel.brand.rub = Number(
      (tel.donationsByChannel.brand.rub + totalCharityAdd).toFixed(2),
    );
    touchTel();
    x5.brandProgress[brand.id] = cur;
    const basePts = Math.round(amountRub / 25);
    x5.x5Points = (x5.x5Points || 0) + basePts;
    creditRegionalScore(x5, Math.round(charityCut + milestoneBonusPts / 4));
    return {
      state,
      ...ok({
        brandId: brand.id,
        amountRub,
        charityAdded: charityCut + milestoneCharityRub,
        pointsAdded: basePts + milestoneBonusPts,
        milestoneReached: milestoneBonusPts > 0,
        newlyUnlockedEvents,
        autoTriggerEvent,
        x5: decorateX5State(x5),
        promos: computeX5Promos(x5, nowMs),
      }),
    };
  }

  if (pathname === "/x5/brand/claim") {
    const brandId = String(body?.brandId || "stanciya_molochnaya");
    const brand = BRAND_CHALLENGES.find((b) => b.id === brandId);
    if (!brand) return { state: prevState, ...fail("Бренд не найден") };
    const cur = x5.brandProgress[brand.id];
    if (!cur || (cur.spendRub < brand.thresholdRub && cur.purchases < brand.thresholdCount)) {
      return { state: prevState, ...fail("Условие челленджа марки ещё не выполнено") };
    }
    let autoTriggerEvent: CharityEventDef | null = null;
    if (!cur.claimed) {
      cur.claimed = true;
      x5.x5Points = (x5.x5Points || 0) + brand.bonusPoints;
      autoTriggerEvent = applyDonationAndCheckMilestones(x5, brand.charityMatchRub).autoTriggerEvent;
      const brandBasketsEq = Math.floor((brand.charityMatchRub || 0) / FOOD_SET_UNIT_RUB);
      x5.basketsDonated += brandBasketsEq;
      appendLedgerEntry(x5, {
        source: `Бонус марки ${brand.brand}`,
        chain: brand.chain,
        amountRub: brand.charityMatchRub,
        basketsEq: brandBasketsEq,
        nowMs,
        operationId: opId,
      });
    }
    return {
      state,
      ...ok({ autoTriggerEvent, x5: decorateX5State(x5), promos: computeX5Promos(x5, nowMs) }),
    };
  }

  if (pathname === "/x5/charity/suspend" || pathname === "/x5/charity/suspend-item") {
    const rawChain = body?.chain === undefined ? "5ka" : body.chain;
    if (typeof rawChain !== "string" || !VALID_CHAINS.has(rawChain)) {
      return {
        state: prevState,
        ...fail("Недопустимая торговая сеть (допустимы: 5ka, perekrestok, chizhik)"),
      };
    }
    const chain = rawChain;
    const usePoints = Boolean(body?.usePoints);
    const productName = resolveSuspendedProductLabel(body, usePoints);

    let pointsCost = 100;
    if (usePoints) {
      const parsedPts =
        body?.pointsCost === undefined
          ? 100
          : parseFinitePositiveInt(body.pointsCost, 40, 50_000);
      if (parsedPts === null) {
        return {
          state: prevState,
          ...fail("Количество баллов должно быть конечным числом от 40 до 50 000 ★"),
        };
      }
      pointsCost = parsedPts;
    }

    const parsedRem =
      body?.remainderRub === undefined
        ? 0
        : parseFiniteInt(body.remainderRub, 0, MAX_DONATION_RUB);
    if (parsedRem === null) {
      return {
        state: prevState,
        ...fail(`Остаток сертификата должен быть конечным числом от 0 до ${MAX_DONATION_RUB} ₽`),
      };
    }
    const remainderRub = parsedRem;

    let amountRub = 0;
    if (!usePoints) {
      if (body?.amountRub === undefined) {
        amountRub = remainderRub > 0 ? 0 : 150;
      } else if (body.amountRub === 0 && remainderRub > 0) {
        amountRub = 0;
      } else {
        const parsedAmt = parseFinitePositiveInt(body.amountRub, 1, MAX_DONATION_RUB);
        if (parsedAmt === null) {
          return {
            state: prevState,
            ...fail(`Сумма подвешенного товара должна быть конечным числом от 1 до ${MAX_DONATION_RUB} ₽`),
          };
        }
        amountRub = parsedAmt;
      }
      if (amountRub === 0 && remainderRub === 0) {
        return {
          state: prevState,
          ...fail(`Укажите корректную сумму от 1 до ${MAX_DONATION_RUB} ₽`),
        };
      }
    }
    const targetCampaignIds = Array.isArray(body?.remainderCampaignIds) && body.remainderCampaignIds.length
      ? normalizeCampaignIds(body.remainderCampaignIds)
      : body?.remainderCampaignId
        ? normalizeCampaignIds([body.remainderCampaignId])
        : normalizeCampaignIds(x5.selectedCampaignIds);
    const remainderCampaign =
      CAMPAIGNS.find((c) => c.id === targetCampaignIds[0]) || CAMPAIGNS[0];

    const effectiveAmountRub = usePoints
      ? Math.max(25, Math.round(pointsCost / 4))
      : amountRub;
    if (effectiveAmountRub + remainderRub > MAX_DONATION_RUB) {
      return {
        state: prevState,
        ...fail(`Суммарный взнос операции не может превышать ${MAX_DONATION_RUB} ₽`),
      };
    }

    if (usePoints) {
      if ((x5.x5Points || 0) < pointsCost) {
        return { state: prevState, ...fail(`Нужно минимум ${pointsCost} ★ X5 Клуба`) };
      }
      x5.x5Points -= pointsCost;
      amountRub = effectiveAmountRub;
    }

    x5.suspendedItemsCount = (x5.suspendedItemsCount || 0) + 1;
    const { newlyUnlockedEvents, autoTriggerEvent } = applyDonationAndCheckMilestones(x5, amountRub + remainderRub);
    tel.donationsByChannel.shelf.count += 1;
    tel.donationsByChannel.shelf.rub = Number(
      (tel.donationsByChannel.shelf.rub + amountRub + remainderRub).toFixed(2),
    );
    touchTel();
    const basketsEq = amountRub > 0 ? Math.floor(amountRub / FOOD_SET_UNIT_RUB) : 0;
    const remainderBasketsEq = remainderRub > 0 ? Math.floor(remainderRub / FOOD_SET_UNIT_RUB) : 0;
    x5.basketsDonated = (x5.basketsDonated || 0) + basketsEq + remainderBasketsEq;
    const mult = chain === "chizhik" ? 1.1 : 1.0;
    creditRegionalScore(x5, Math.round(((amountRub + remainderRub) / 4) * mult));
    const regionHint = normalizeOptionalRegionId(body?.regionId);
    const householdHint = normalizeOptionalHousehold(body?.dietHousehold);
    const entry = amountRub > 0
      ? appendLedgerEntry(x5, {
          source: usePoints ? `Конверсия ${pointsCost} ★ · ${productName}` : `Полка добра · ${productName}`,
          chain,
          amountRub,
          basketsEq,
          nowMs,
          operationId: opId,
          regionId: regionHint,
          household: householdHint,
        })
      : null;
    const remainderEntries =
      remainderRub > 0
        ? appendSplitCampaignLedger(x5, {
            prefix: "Остаток сертификата",
            chain,
            totalRub: remainderRub,
            campaignIds: targetCampaignIds,
            basketsEqTotal: remainderBasketsEq,
            nowMs,
            operationId: opId ? `${opId}_rem` : undefined,
            regionId: regionHint,
            household: householdHint,
          })
        : [];
    const remainderEntry = remainderEntries[0] || null;
    return {
      state,
      ...ok({
        entry: entry || remainderEntry,
        remainderEntry,
        remainderEntries,
        remainderCampaignTitle: targetCampaignIds
          .map((id) => CAMPAIGNS.find((c) => c.id === id)?.title)
          .filter(Boolean)
          .join(" + ") || remainderCampaign.title,
        amountRub,
        remainderRub,
        usePoints,
        pointsCost,
        newlyUnlockedEvents,
        autoTriggerEvent,
        x5: decorateX5State(x5),
        promos: computeX5Promos(x5, nowMs),
      }),
    };
  }

  if (pathname === "/x5/challenges/complete") {
    const taskId = typeof body?.taskId === "string" ? body.taskId.trim() : "";
    const deckId = typeof body?.deckId === "string" ? body.deckId.trim() : "";
    x5.completedChallengeTasks = x5.completedChallengeTasks || [];
    x5.claimedChallengeDecks = x5.claimedChallengeDecks || [];

    if (deckId) {
      const deck = CHALLENGE_DECKS.find((d) => d.id === deckId);
      if (!deck) return { state: prevState, ...fail("Челлендж не найден") };
      if (x5.claimedChallengeDecks.includes(deckId)) {
        return { state, ...ok({ alreadyClaimed: true, x5: decorateX5State(x5) }) };
      }
      const decoratedBefore = decorateX5State(x5);
      const foundDeck = decoratedBefore.challengeDecks.find((d) => d.id === deckId);
      if (!foundDeck?.allDone) {
        return { state: prevState, ...fail("Выполните все задания блока") };
      }
      x5.claimedChallengeDecks.push(deckId);
      x5.x5Points = (x5.x5Points || 0) + deck.deckBonusPoints;
      creditRegionalScore(x5, deck.deckBonusPoints);
      return {
        state,
        ...ok({
          deckClaimed: deck.id,
          bonusPoints: deck.deckBonusPoints,
          charityMatchRub: 0,
          autoTriggerEvent: null,
          x5: decorateX5State(x5),
          promos: computeX5Promos(x5, nowMs),
        }),
      };
    }

    const foundTask = CHALLENGE_DECKS.flatMap((d) => d.tasks).find((t) => t.id === taskId);
    if (!foundTask) return { state: prevState, ...fail("Задание не найдено") };
    if (x5.completedChallengeTasks.includes(foundTask.id)) {
      return {
        state: prevState,
        ...ok({
          taskId: foundTask.id,
          alreadyClaimed: true,
          rewardValue: 0,
          rewardType: foundTask.rewardType,
          autoTriggerEvent: null,
          x5: decorateX5State(x5),
          promos: computeX5Promos(x5, nowMs),
        }),
      };
    }
    if (foundTask.actionType === "quiz") {
      const rawAns = String(body?.answer ?? "")
        .trim()
        .replace(",", ".")
        .replace(/[% ₽]/g, "");
      if (rawAns.toLowerCase() !== String(foundTask.quizAnswer || "").toLowerCase()) {
        return { state: prevState, ...fail(foundTask.quizHint || "Ответ не совпал — проверь подсказку") };
      }
    } else {
      const studioCompletion = computeApartmentCompletion(x5.apartments?.studio);
      const doneTaskSet = new Set(x5.completedChallengeTasks);
      const taskStatus = getChallengeTaskStatus(foundTask, x5, studioCompletion.doneCount, doneTaskSet);
      if (!taskStatus.done || taskStatus.currentCount < foundTask.targetCount) {
        return { state: prevState, ...fail("Сначала выполните условие задания") };
      }
    }
    x5.completedChallengeTasks.push(foundTask.id);
    const awardedPoints = Math.max(50, Number(foundTask.rewardValue || 0));
    x5.x5Points = (x5.x5Points || 0) + awardedPoints;
    creditRegionalScore(x5, awardedPoints);
    return {
      state,
      ...ok({
        taskId: foundTask.id,
        rewardValue: awardedPoints,
        rewardType: "points",
        autoTriggerEvent: null,
        x5: decorateX5State(x5),
        promos: computeX5Promos(x5, nowMs),
      }),
    };
  }

  if (pathname === "/x5/charity/ledger") {
    const entries = x5.charityLedger || [];
    return {
      state,
      ...ok({
        ledger: entries,
        totalDonatedRub: x5.donationsRub,
        basketsDonated: x5.basketsDonated,
        suspendedItemsCount: x5.suspendedItemsCount,
        csv: ledgerToCsvExport(entries, x5.donationsRub),
        json: ledgerToJsonExport(entries, new Date(nowMs).toISOString(), x5.donationsRub),
      }),
    };
  }

  if (pathname === "/x5/charity/holiday-basket") {
    const settlementRaw = String(body?.settlement || searchParams.get("settlement") || "city");
    const settlement =
      settlementRaw in REGIONS_DATASET.settlementMultipliers
        ? (settlementRaw as "megapolis" | "city" | "town" | "village")
        : "city";
    const profileRaw = String(body?.familyProfile || searchParams.get("familyProfile") || "all");
    const familyProfile = (["all", "elderly", "no_sugar", "kids"].includes(profileRaw)
      ? profileRaw
      : "all") as "all" | "elderly" | "no_sugar" | "kids";

    const resp = buildHolidayApiResponse({
      regionId: String(body?.regionId || searchParams.get("regionId") || "mow"),
      settlement,
      familyProfile,
      budget: typeof body?.budget === "number" ? body.budget : undefined,
      x5CharityDiscount:
        typeof body?.x5CharityDiscount === "boolean" ? body.x5CharityDiscount : undefined,
      excludedIds: Array.isArray(body?.excludedIds)
        ? body.excludedIds.map(String)
        : undefined,
      diet: typeof body?.diet === "object" && body.diet ? (body.diet as Record<string, unknown>) : undefined,
    });
    return { state: prevState, ...ok({ ...resp }) };
  }

  if (pathname === "/x5/promo/claim") {
    const promoId = typeof body?.promoId === "string" ? body.promoId.trim() : "";
    const availablePromos = computeX5Promos(x5, nowMs);
    const targetPromo = availablePromos.find((p) => p.id === promoId);
    if (!targetPromo) {
      return {
        state: prevState,
        ...fail("Промокод не найден или ещё не доступен"),
      };
    }
    if (!x5.claimedPromos.find((p) => p.id === promoId)) {
      if (!targetPromo.ready) {
        return {
          state: prevState,
          ...fail("Промокод временно недоступен"),
        };
      }
      const codeNum = 1000 + (fnv1aHash(`${promoId}:${nowMs}`) % 9000);
      const code =
        promoId === "charity-fresh-50" ? `X5DOBRO50-${codeNum}` : `X5BDAY15-${codeNum}`;
      x5.claimedPromos.push({ id: promoId, code, claimedAt: nowMs });
      if (promoId === "charity-fresh-50") x5.lastCharityPromoAt = nowMs;
    }
    return {
      state,
      ...ok({ x5: decorateX5State(x5), promos: computeX5Promos(x5, nowMs) }),
    };
  }

  if (pathname === "/x5/regions") {
    return { state, ...ok({ dataset: REGIONS_DATASET }) };
  }

  if (pathname === "/x5/leaderboard") {
    return {
      state,
      ...ok({
        leaderboard: buildLeaderboardResponse(state, nowMs),
        cityLeaderboard: buildCityLeaderboardResponse(state, "all", nowMs),
      }),
    };
  }

  if (pathname === "/x5/leaderboard/reset") {
    const nextSimKey = `${getIsoWeekInfo(nowMs).weekKey}-S${(nowMs % 900) + 100}`;
    const lb = buildLeaderboardResponse(state, nowMs, nextSimKey);
    return {
      state,
      ...ok({
        leaderboard: lb,
        cityLeaderboard: buildCityLeaderboardResponse(state, "all", nowMs),
      }),
    };
  }

  if (pathname === "/x5/game-finish") {
    const ALLOWED_GAME_TITLES: Record<string, string> = {
      basket: "Корзина доброты",
      match3: "Праздник на стол",
      certificate: "Стол по сертификату",
      memories: "Пары добра",
      flappy: "Полёт маскота",
      shelf_inspector: "Ревизор полки",
      rescue_basket: "Спаси корзину семьи",
    };
    const rawGameId = String(body?.gameId || "basket");
    const gameId = Object.prototype.hasOwnProperty.call(ALLOWED_GAME_TITLES, rawGameId)
      ? rawGameId
      : "basket";
    const parsedScore = Number(body?.score ?? 0);
    const rawScore = Number.isFinite(parsedScore)
      ? Math.min(100_000, Math.max(0, Math.round(parsedScore)))
      : 0;
    const won = Boolean(body?.won);
    const chizhikBoost = Boolean(body?.chizhikBoost);
    const multiplier = chizhikBoost ? 1.1 : 1.0;
    const ratingGain = Math.round(rawScore * multiplier);
    const pointsEarned = Math.max(
      10,
      Math.min(180, Math.round((rawScore / 4 + (won ? 20 : 5)) * multiplier)),
    );

    x5.x5Points = (x5.x5Points || 0) + pointsEarned;
    x5.mood = Math.min(100, (x5.mood || 60) + (won ? 16 : 8));
    x5.satiety = Math.max(MIN_SATIETY, (x5.satiety || 60) - 10);
    x5.satietyUpdatedAtMs = nowMs;
    x5.cleanliness = Math.max(15, (x5.cleanliness || 60) - 5);

    // Игры начисляют только игровые баллы ★ и рейтинг, но не генерируют рубли фонда и записи реестра
    const donatedAdded = 0;
    const gameAutoEvent: CharityEventDef | null = null;

    let pantryDrop: { id: string; name: string; unit?: string; category?: string } | null =
      null;
    const rawDrop = body?.pantryDrop as
      | { id?: string; name?: string; unit?: string; category?: string }
      | undefined;
    if (rawDrop?.id && rawDrop.name) {
      const cleanId = sanitizeShortLabel(rawDrop.id, 80);
      const cleanName = sanitizeShortLabel(rawDrop.name, 80);
      const cleanUnit = rawDrop.unit ? sanitizeShortLabel(rawDrop.unit, 80) : undefined;
      const cleanCategory = rawDrop.category
        ? sanitizeShortLabel(rawDrop.category, 80)
        : undefined;
      if (cleanId && cleanName) {
        pantryDrop = {
          id: cleanId,
          name: cleanName,
          unit: cleanUnit,
          category: cleanCategory,
        };
        const found = x5.purchasedProducts.find((p) => p.id === cleanId);
        if (found) {
          found.qty = (found.qty || 1) + 1;
          found.boughtAt = "Приз из мини-игры X5";
        } else {
          x5.purchasedProducts.push({
            id: cleanId,
            name: cleanName,
            qty: 1,
            unit: cleanUnit || "шт",
            category: cleanCategory || "produce",
            boughtAt: "Приз из мини-игры X5",
          });
        }
      }
    }

    const { lb } = ensureWeeklyLeaderboard(x5, nowMs);
    lb.userScore = (lb.userScore || 0) + ratingGain;
    lb.gamesPlayed = (lb.gamesPlayed || 0) + 1;
    tel.miniGamesPlayed += 1;
    if (won) tel.miniGamesWon += 1;
    if (chizhikBoost) tel.chizhikBoostGames += 1;
    tel.playsByGame[gameId] = (tel.playsByGame[gameId] || 0) + 1;
    touchTel();
    const prevBest = lb.bestByGame[gameId] || 0;
    const isNewRecord = ratingGain > prevBest;
    if (isNewRecord) lb.bestByGame[gameId] = ratingGain;

    creditRegionalScore(x5, ratingGain);
    state.profile.score = (state.profile.score || 0) + ratingGain;
    state.profile.money = (state.profile.money || 0) + pointsEarned;

    return {
      state,
      ...ok({
        reward: {
          gameId,
          ratingGain,
          pointsEarned,
          donatedAdded,
          chizhikBoost,
          isNewRecord,
          pantryDrop,
        },
        autoTriggerEvent: gameAutoEvent,
        x5: decorateX5State(x5),
        promos: computeX5Promos(x5, nowMs),
        leaderboard: buildLeaderboardResponse(state, nowMs),
        cityLeaderboard: buildCityLeaderboardResponse(state, "all", nowMs),
      }),
    };
  }

  if (pathname === "/x5/charity/impact" || pathname.startsWith("/x5/charity/impact/")) {
    if (pathname === "/x5/charity/impact/simulate-step") {
      const hash = String(body?.receiptHash || "").trim().toUpperCase();
      if (!RECEIPT_HASH_RE.test(hash)) {
        return { state: prevState, ...fail("Некорректный код операции X5D-*") };
      }
      const targetEntry = (x5.charityLedger || []).find((e) => e.receiptHash === hash);
      if (!targetEntry) {
        return { state: prevState, ...fail("Операция не найдена в локальном реестре", 404) };
      }
      const currentStatus = resolveEffectiveImpactStatus(
        targetEntry,
        x5.impactStatusOverrides?.[hash],
      );
      const rawTarget = typeof body?.targetStatus === "string" ? body.targetStatus.trim() : "";
      let nextStatus: ImpactStatus;
      if (rawTarget === "pooled" || rawTarget === "issued" || rawTarget === "redeemed") {
        nextStatus = rawTarget;
      } else if (rawTarget) {
        return { state: prevState, ...fail("Недопустимый статус трека помощи") };
      } else {
        nextStatus = currentStatus === "pooled" ? "issued" : "redeemed";
      }
      const nextOverrides: Record<string, ImpactStatus> = {
        ...(x5.impactStatusOverrides || {}),
        [hash]: nextStatus,
      };
      const keys = Object.keys(nextOverrides);
      if (keys.length > 60) {
        for (const k of keys.slice(0, keys.length - 60)) delete nextOverrides[k];
      }
      x5.impactStatusOverrides = nextOverrides;
      const medianRub = computeFundRegionalImpact(1_000_000).medianTableCostRub;
      const impact = buildImpactTrail(targetEntry, nextStatus, medianRub);
      return {
        state,
        ...ok({
          receiptHash: hash,
          impactStatus: nextStatus,
          impact,
          x5: decorateX5State(x5),
        }),
      };
    }

    const pathHash =
      pathname.startsWith("/x5/charity/impact/")
        ? pathname.slice("/x5/charity/impact/".length).trim().toUpperCase()
        : "";
    const hash = (pathHash || String(body?.receiptHash || searchParams.get("receiptHash") || "")).trim().toUpperCase();
    if (!RECEIPT_HASH_RE.test(hash)) {
      return { state: prevState, ...fail("Некорректный код операции X5D-*") };
    }
    const targetEntry = (x5.charityLedger || []).find((e) => e.receiptHash === hash);
    if (!targetEntry) {
      return { state: prevState, ...fail("Операция не найдена в локальном реестре", 404) };
    }
    const medianRub = computeFundRegionalImpact(1_000_000).medianTableCostRub;
    const impact = buildImpactTrail(targetEntry, x5.impactStatusOverrides?.[hash], medianRub);
    return {
      state: prevState,
      ...ok({ impact }),
    };
  }

  if (pathname === "/x5/admin/analytics") {
    const rawPreset = String(body?.preset || searchParams.get("preset") || "").trim() as AdminRangePreset;
    const rawFrom = typeof (body?.from ?? searchParams.get("from")) === "string"
      ? String(body?.from ?? searchParams.get("from")).trim()
      : undefined;
    const rawTo = typeof (body?.to ?? searchParams.get("to")) === "string"
      ? String(body?.to ?? searchParams.get("to")).trim()
      : undefined;
    const range: AdminDateRange | undefined = VALID_RANGE_PRESETS.has(rawPreset)
      ? { preset: rawPreset, fromIso: rawFrom, toIso: rawTo }
      : undefined;
    const impact = computeFundRegionalImpact(1_000_000);
    const analytics = buildLiveAdminAnalytics(state, null, impact.medianTableCostRub, nowMs, range);
    return {
      state: prevState,
      ...ok({ analytics }),
    };
  }

  if (pathname === "/x5/admin/telemetry") {
    const eventType = String(body?.eventType || "").trim();
    const ALLOWED_EVENTS = new Set([
      "basket_built",
      "checklist_toggle",
      "memo_printed",
      "qr_issued",
      "qr_redeemed",
      "qr_revoked",
      "qr_blocked_410",
    ]);
    if (!ALLOWED_EVENTS.has(eventType)) {
      return {
        state: prevState,
        ...fail("Неизвестный тип события телеметрии"),
      };
    }
    if (eventType === "basket_built") tel.basketsBuilt += 1;
    if (eventType === "checklist_toggle") tel.checklistToggles += 1;
    if (eventType === "memo_printed") tel.memosPrinted += 1;
    if (
      eventType === "qr_issued" ||
      eventType === "qr_redeemed" ||
      eventType === "qr_revoked" ||
      eventType === "qr_blocked_410"
    ) {
      const qrMap = {
        qr_issued: "issued",
        qr_redeemed: "redeemed",
        qr_revoked: "revoked",
        qr_blocked_410: "blocked_410",
      } as const;
      const evKey = qrMap[eventType];
      if (evKey === "issued") tel.qrIssued += 1;
      if (evKey === "redeemed") tel.qrRedeemed += 1;
      if (evKey === "revoked") tel.qrRevoked += 1;
      if (evKey === "blocked_410") tel.qrBlocked410 += 1;
      const safeJti = String(body?.jti || "")
        .replace(/[^A-Z0-9-]/gi, "")
        .slice(0, 24)
        .toUpperCase();
      const safeRegion =
        String(body?.regionId || "mow")
          .replace(/[^a-z0-9_-]/gi, "")
          .slice(0, 12) || "mow";
      const safeAmount = Math.max(0, Math.min(500_000, Math.round(Number(body?.amountRub || 0) || 0)));
      if (safeJti) {
        tel.lastQrEvents = [
          {
            jti: safeJti,
            event: evKey,
            amountRub: safeAmount,
            regionId: safeRegion,
            atIso: new Date(nowMs).toISOString(),
          },
          ...tel.lastQrEvents,
        ].slice(0, 20);
      }
    }
    touchTel();
    const impact = computeFundRegionalImpact(1_000_000);
    return {
      state,
      ...ok({
        recorded: eventType,
        analytics: buildLiveAdminAnalytics(state, null, impact.medianTableCostRub, nowMs),
      }),
    };
  }

  // --- OpenAPI FundCore: POST /x5/charity/qr-token (выпуск одноразового динамического QR с TTL) ---
  if (method === "POST" && pathname === "/x5/charity/qr-token") {
    const rawAmt = Number(body?.amountRub);
    if (!Number.isFinite(rawAmt) || !Number.isInteger(rawAmt) || rawAmt < 1 || rawAmt > 500_000) {
      return {
        state: prevState,
        ...fail("Invalid amountRub: must be an integer between 1 and 500000", 400),
      };
    }
    const rawTtl = body?.ttlSeconds === undefined ? DEFAULT_QR_TTL_SECONDS : Number(body.ttlSeconds);
    if (
      !Number.isFinite(rawTtl) ||
      !Number.isInteger(rawTtl) ||
      rawTtl < MIN_QR_TTL_SECONDS ||
      rawTtl > MAX_QR_TTL_SECONDS
    ) {
      return {
        state: prevState,
        ...fail(`Invalid ttlSeconds: must be between ${MIN_QR_TTL_SECONDS} and ${MAX_QR_TTL_SECONDS}`, 400),
      };
    }
    const regionStr = String(body?.regionId || "").trim();
    if (!regionStr) {
      return {
        state: prevState,
        ...fail("regionId is required", 400),
      };
    }
    if (!x5.qrTokenRegistry || typeof x5.qrTokenRegistry !== "object") {
      x5.qrTokenRegistry = {};
    }

    const prevJtiRaw = typeof body?.revokePreviousJti === "string" ? body.revokePreviousJti.trim() : "";
    let revokedPreviousJti: string | undefined;
    if (prevJtiRaw && x5.qrTokenRegistry[prevJtiRaw]?.status === "active") {
      x5.qrTokenRegistry[prevJtiRaw].status = "revoked";
      revokedPreviousJti = prevJtiRaw;
      tel.qrRevoked += 1;
      tel.lastQrEvents = [
        {
          jti: prevJtiRaw,
          event: "revoked" as const,
          amountRub: x5.qrTokenRegistry[prevJtiRaw].amountRub,
          regionId: x5.qrTokenRegistry[prevJtiRaw].regionId,
          atIso: new Date(nowMs).toISOString(),
        },
        ...tel.lastQrEvents,
      ].slice(0, 20);
    }

    const tok = issueDemoQrToken({
      amountRub: rawAmt,
      regionId: regionStr,
      ttlSeconds: rawTtl,
      nowMs,
    });
    const sigHex = fnv1aHash(`${tok.jti}:${tok.amountRub}:${tok.regionId}:${tok.expiresAtMs}`)
      .toString(16)
      .toUpperCase()
      .padStart(8, "0");
    const signature = `DEMO_HMAC_${sigHex}`;
    tok.signature = signature;
    if (revokedPreviousJti) tok.revokedPreviousJti = revokedPreviousJti;

    x5.qrTokenRegistry[tok.jti] = {
      ...tok,
      signature,
    };
    const regKeys = Object.keys(x5.qrTokenRegistry);
    if (regKeys.length > 60) {
      for (const oldKey of regKeys.slice(0, regKeys.length - 60)) {
        delete x5.qrTokenRegistry[oldKey];
      }
    }

    tel.qrIssued += 1;
    tel.lastQrEvents = [
      {
        jti: tok.jti,
        event: "issued" as const,
        amountRub: tok.amountRub,
        regionId: tok.regionId,
        atIso: new Date(nowMs).toISOString(),
      },
      ...tel.lastQrEvents,
    ].slice(0, 20);
    touchTel();

    return {
      state,
      ...ok({
        jti: tok.jti,
        amountRub: tok.amountRub,
        regionId: tok.regionId,
        issuedAt: tok.issuedAtIso,
        expiresAt: tok.expiresAtIso,
        issuedAtMs: tok.issuedAtMs,
        expiresAtMs: tok.expiresAtMs,
        ttlSeconds: tok.ttlSeconds,
        singleUse: true as const,
        status: "active" as const,
        ...(revokedPreviousJti ? { revokedPreviousJti } : {}),
        signature,
        qrPayload: encodeDemoQrPayload(tok),
      }),
    };
  }

  // --- OpenAPI FundCore: POST /x5/charity/qr-redeem (атомарное одноразовое гашение QR) ---
  if (method === "POST" && pathname === "/x5/charity/qr-redeem") {
    const jti = typeof body?.jti === "string" ? body.jti.trim() : "";
    const signature = typeof body?.signature === "string" ? body.signature.trim() : "";
    if (!jti || !signature) {
      return {
        state: prevState,
        ...fail("Invalid cryptographic signature (missing jti or signature)", 403),
      };
    }
    const stored = x5.qrTokenRegistry?.[jti];
    if (!stored || stored.signature !== signature) {
      return {
        state: prevState,
        ...fail("Invalid cryptographic signature (forged or tampered QR)", 403),
      };
    }
    const redeemRes = redeemDemoQrToken(stored, nowMs);
    if (!redeemRes.ok) {
      tel.qrBlocked410 += 1;
      tel.lastQrEvents = [
        {
          jti: stored.jti,
          event: "blocked_410" as const,
          amountRub: stored.amountRub,
          regionId: stored.regionId,
          atIso: new Date(nowMs).toISOString(),
        },
        ...tel.lastQrEvents,
      ].slice(0, 20);
      touchTel();
      return {
        state,
        status: 410,
        payload: {
          success: false,
          error: redeemRes.message,
          data: {
            status: 410,
            code: redeemRes.code,
            httpStatus: 410,
            jti: stored.jti,
          },
        },
      };
    }

    tel.qrRedeemed += 1;
    tel.lastQrEvents = [
      {
        jti: stored.jti,
        event: "redeemed" as const,
        amountRub: stored.amountRub,
        regionId: stored.regionId,
        atIso: new Date(nowMs).toISOString(),
      },
      ...tel.lastQrEvents,
    ].slice(0, 20);
    touchTel();

    return {
      state,
      ...ok({
        redeemed: true,
        code: redeemRes.code,
        jti: stored.jti,
        amountRub: stored.amountRub,
        regionId: stored.regionId,
        redeemedAtIso: redeemRes.redeemedAtIso,
        message: redeemRes.message,
      }),
    };
  }

  return {
    state: prevState,
    ...fail(`Unknown API endpoint: ${pathname}`, 404),
  };
}
