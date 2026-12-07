export type X5Chain = "5ka" | "perekrestok" | "chizhik";

export type SettlementType = "megapolis" | "city" | "town" | "village";

export type CampaignId = "prazdnik" | "korzina" | "elderly" | "future";

export type MascotGender = "male" | "female";

export type LeagueTier = "megapolis" | "medium" | "small";

export type WardrobeSlot = "top" | "pants" | "hat" | "acc";

export type DecorSlot =
  | "floor"
  | "wall"
  | "sofa"
  | "pouf"
  | "tv"
  | "chandelier"
  | "lamp"
  | "curtains"
  | "shelf"
  | "table"
  | "rug"
  | "decor"
  | "lighting";

export type AllergenKey = "nuts" | "citrus" | "dairy" | "gluten" | "fish" | "eggs" | "pork";

export type CertificateTypeId = "prazdnik" | "korzina" | "elderly" | "kids" | "free";

export interface ProductNutrition {
  /** Съедобная масса в граммах на 1 товарную единицу (`unit`) */
  edibleGrams: number;
  /** Энергетическая ценность на 100 г съедобной части (ккал) */
  kcalPer100g: number;
  /** Белки на 100 г съедобной части (г) */
  proteinPer100g: number;
  /** Жиры на 100 г съедобной части (г) */
  fatPer100g: number;
  /** Углеводы на 100 г съедобной части (г) */
  carbsPer100g: number;
  /** Кальций на 100 г съедобной части (мг, Скурихин/Тутельян 2008) */
  calciumMgPer100g?: number;
  /** Железо на 100 г съедобной части (мг, Скурихин/Тутельян 2008) */
  ironMgPer100g?: number;
  /** Витамин C на 100 г съедобной части (мг, Скурихин/Тутельян 2008) */
  vitaminCMgPer100g?: number;
  /** Витамин A / ретиноловый эквивалент на 100 г съедобной части (мкг РЭ) */
  vitaminAMcgPer100g?: number;
  /** Пищевые волокна на 100 г съедобной части (г) */
  fiberGPer100g?: number;
  /** Строка-первоисточник в справочнике Скурихина/Тутельяна */
  sourceItem: string;
  /** Признак оценочной позиции, если точной строки нет в таблицах 2008 года */
  estimated?: boolean;
}

export interface ProductItem {
  id: string;
  name: string;
  unit: string;
  basePrice: number;
  department: string;
  emoji: string;
  tags: string[];
  allergens?: AllergenKey[];
  requiresOven: boolean;
  nutrition?: ProductNutrition;
  priceSource?: "rosstat_direct" | "rosstat_indexed";
}

export interface RegionInfo {
  id: string;
  name: string;
  district: string;
  priceIndex: number;
  chains: X5Chain[];
  /** Прямые средние потребительские цены Росстата (руб. за фасовку товара в корзине) */
  prices?: Record<string, number>;
}

export interface RegionsDataset {
  meta: {
    source: string;
    sourceUrl?: string;
    dataPeriod?: string;
    updatedAt: string;
    regionsCount: number;
    productsCount: number;
    directMatchedProducts?: number;
    regionsWithDirectData?: number;
    chainsSource?: string;
    chainsUpdatedAt?: string;
    note: string;
  };
  settlementMultipliers: Record<SettlementType, { label: string; factor: number }>;
  products: ProductItem[];
  regions: RegionInfo[];
}

export interface DietProfile {
  household: "family_kids" | "elderly" | "couple";
  noSugar: boolean;
  gentleDiet: boolean;
  noOven: boolean;
  allergies?: AllergenKey[];
}

export interface PricedProduct extends ProductItem {
  regionalPrice: number;
  discountedPrice: number;
  edlpPrice: number;
  qty: number;
}

export interface BasketResult {
  region: RegionInfo;
  settlement: SettlementType;
  budget: number;
  x5CharityDiscount: boolean;
  items: PricedProduct[];
  totalRaw: number;
  totalFinal: number;
  totalEdlp: number;
  savedByDiscount: number;
  savedByEdlpPct: number;
  remaining: number;
  dishes: string[];
  basketCount: number;
  singleBasketFinal: number;
  singleBasketRaw: number;
  singleBasketEdlp: number;
  customPriceApplied?: boolean;
}

export interface RoundingCalculation {
  checkTotal: number;
  step: number;
  roundedTo: number;
  donationRub: number;
}

export interface CharityReceipt {
  id: string;
  hash: string;
  timestamp: string;
  chain: X5Chain;
  checkTotal: number;
  roundedTo: number;
  donationRub: number;
  campaignId: CampaignId;
  regionId: string;
  regionName: string;
  cityName: string;
}

export interface LeagueCommunity {
  id: string;
  name: string;
  regionId: string;
  tier: LeagueTier;
  population: number;
  chains: X5Chain[];
  fairnessCoef: number;
  rawDonationsRub: number;
  tablesFunded: number;
  activeParticipants: number;
  proposedProject: string;
  votes: number;
}

export interface RankedCommunity extends LeagueCommunity {
  fairnessPoints: number;
  winProbabilityPct: number;
}

export interface PartnerCoupon {
  id: string;
  brand: string;
  title: string;
  discountLabel: string;
  chains: ("5ka" | "perekrestok")[];
  unlockXp: number;
  promoCode: string;
  note: string;
}

export interface WardrobeGenderSpec {
  torso?: string;
  accent?: string;
  collar?: string;
  sleeves?: string;
  badge?: string;
  style?: string;
  legs?: string;
  cuff?: string;
  shoes?: string;
  skirt?: string;
  capVisor?: string;
  hairBand?: string;
  [extra: string]: unknown;
}

export interface WardrobeItem {
  id: string;
  name: string;
  price: number;
  color: string;
  glbNode?: string | null;
  mount?: string;
  male?: WardrobeGenderSpec;
  female?: WardrobeGenderSpec;
  [extra: string]: unknown;
}

export interface WardrobeCategory {
  key: WardrobeSlot;
  label: string;
  items: WardrobeItem[];
}

export interface DecorColorOption {
  id: string;
  name: string;
  color: string;
  accent?: string;
  wood?: string;
}

export interface DecorItem {
  id: string;
  name: string;
  price: number;
  studioPrice?: number;
  whiteboxOnly?: boolean;
  color: string;
  defaultColor?: string;
  colors?: DecorColorOption[];
  legacyIds?: string[];
  [extra: string]: unknown;
}

export interface DecorCategory {
  key: DecorSlot;
  label: string;
  items: DecorItem[];
}

export interface ApartmentMeta {
  id: string;
  title: string;
  subtitle: string;
  unlockPrice: number;
}

export interface CharityEventDef {
  id: string;
  title: string;
  shortDesc: string;
  thresholdRub: number;
  rewardPoints: number;
  rewardRating: number;
  propNode: string;
  badge: string;
  emoji?: string;
}

export interface ProjectNewsEntry {
  weekLabel: string;
  date: string;
  status: string;
  progressPct: number;
  headline: string;
  details: string;
  nextStep: string;
}

export interface CityProjectDef {
  id: string;
  title: string;
  category: string;
  source: string;
  author: string;
  budgetRub: number;
  beneficiaries: string;
  summary: string;
  baseVotes: number;
  news?: ProjectNewsEntry[];
}

export interface CityCommunityDef {
  id: string;
  name: string;
  league: "small" | "medium" | "megapolis" | "mega";
  leagueLabel: string;
  membersCount: number;
  activeBuyersPerHour: number;
  fairnessCoef: number;
  baseGroupPoints: number;
  proposedProject: string;
  sampleRoster: string[];
  projects: CityProjectDef[];
}

export interface AchievementDef {
  id: string;
  title: string;
  desc: string;
  emoji: string;
  svgKey?: string;
  tier?: number;
  maxTarget?: number;
  category: "section" | "action" | "charity" | "tour";
  section?: string;
  bonusPoints: number;
  charityMatchRub: number;
}

export interface ChallengeTaskDef {
  id: string;
  title: string;
  desc: string;
  rewardType: "points" | "charity";
  rewardValue: number;
  rewardLabel: string;
  actionType: "link" | "quiz" | "brand" | "suspend" | "auto";
  actionLabel: string;
  actionHref?: string;
  quizQuestion?: string;
  quizAnswer?: string;
  quizHint?: string;
  brandId?: string;
  targetCount: number;
}

export interface ChallengeDeckDef {
  id: string;
  title: string;
  cadenceLabel: string;
  cadenceType: "seasonal" | "daily" | "weekly";
  countdownLabel: string;
  emblemKey: string;
  deckBonusPoints: number;
  deckBonusCharityRub: number;
  tasks: ChallengeTaskDef[];
}

export interface BrandChallengeDef {
  id: string;
  brand: string;
  chain: X5Chain;
  emoji: string;
  tagline: string;
  thresholdRub: number;
  thresholdCount: number;
  charityPct: number;
  bonusPoints: number;
  charityMatchRub: number;
  coFundNote: string;
}

export interface PurchasedProduct {
  id: string;
  name: string;
  qty: number;
  unit: string;
  category: string;
  boughtAt: string;
}

export interface CookedMasterpiece {
  id: string;
  title: string;
  times: number;
  bestQuality: number;
  lastCookedAt: string;
}

export interface ClaimedPromo {
  id: string;
  code: string;
  claimedAt: number;
}

export interface ComputedPromo {
  id: string;
  type: "charity" | "birthday";
  badge: string;
  title: string;
  subtitle: string;
  mascotQuote: string;
  offerItem: string;
  ready: boolean;
  nextInDays: number;
  claimed: boolean;
  code: string | null;
}

export interface Campaign {
  id: CampaignId;
  title: string;
  subtitle: string;
  targetRub: number;
  collectedRub: number;
  unitLabel: string;
  unitCostRub: number;
  description: string;
  badge: string;
}

export interface ApartmentState {
  id: string;
  title?: string;
  unlocked: boolean;
  price?: number;
  ownedDecor: string[];
  cfg: Record<string, string>;
  colors?: Record<string, string>;
  modelColors?: Record<string, string>;
}

export interface FamilyMember {
  id: string;
  name: string;
  handle?: string;
  relation: string;
  cityId: string;
  gender: MascotGender;
}

export interface FamilyGift {
  id: string;
  code: string;
  memberId: string;
  memberName: string;
  cityId: string;
  cityName: string;
  amountRub: number;
  note: string;
  createdAt: string;
}

export interface PoolContributor {
  name: string;
  amount: number;
  at: string;
}

export interface FamilyPool {
  id: string;
  targetMemberId: string;
  targetName: string;
  isSelf: boolean;
  slot: string;
  itemId: string;
  itemName: string;
  targetCost: number;
  collected: number;
  completed: boolean;
  contributors: PoolContributor[];
}

export interface CharityLedgerEntry {
  receiptHash: string;
  date: string;
  source: string;
  chain: string;
  amountRub: number;
  basketsEq: number;
  cityName: string;
  /** Пометка стартовой демо-записи (исключается из публичного экспорта) */
  demo?: boolean;
  /** Внутренняя подсказка региона (не попадает в 7-ключевой публичный экспорт) */
  regionId?: string;
  /** Внутренняя подсказка профиля получателя (не попадает в публичный экспорт) */
  household?: DietProfile["household"];
}

export interface BrandProgressItem {
  spendRub: number;
  purchases: number;
  charityContributedRub: number;
  claimed: boolean;
}

export interface WeeklyRival {
  id: string;
  name: string;
  city: string;
  chain: string;
  mascot: string;
  score: number;
  games: number;
  isMe: boolean;
}

export interface WeeklyLeaderboardState {
  weekKey: string;
  startedAt: number;
  userScore: number;
  gamesPlayed: number;
  bestByGame: Record<string, number>;
  rivals: WeeklyRival[];
  lastWeek: { weekKey: string; userScore: number; gamesPlayed: number } | null;
}

export interface LastRouletteWinner {
  id: string;
  name: string;
  leagueLabel: string;
  membersCount: number;
  winProbabilityPct: number;
  proposedProject: string;
  spunAt: string;
  winnerIndex?: number;
  targetAngleDeg?: number;
}

export type DonationChannelKey = "rounding" | "shelf" | "brand" | "direct" | "auto_receipt";

export type QrAuditEventType = "issued" | "redeemed" | "revoked" | "blocked_410";

export interface QrAuditEvent {
  jti: string;
  event: QrAuditEventType;
  amountRub: number;
  regionId: string;
  atIso: string;
}

export interface X5TelemetryState {
  tamagotchiVisits: number;
  washCount: number;
  cookCount: number;
  wardrobePurchases: number;
  decorPurchases: number;
  deedsCompleted: number;
  miniGamesPlayed: number;
  miniGamesWon: number;
  playsByGame: Record<string, number>;
  chizhikBoostGames: number;
  cityVotesCast: number;
  grantSpins: number;
  basketsBuilt: number;
  checklistToggles: number;
  memosPrinted: number;
  donationsByChannel: Record<DonationChannelKey, { count: number; rub: number }>;
  qrIssued: number;
  qrRedeemed: number;
  qrRevoked: number;
  qrBlocked410: number;
  lastQrEvents: QrAuditEvent[];
  lastUpdatedAt: string;
}

export type AdminDataMode = "live" | "pilot_sim" | "imported";

export type AdminViewTab = "fund" | "analyst";

export interface AdminDonationTier {
  id: string;
  label: string;
  sublabel: string;
  opsCount: number;
  opsSharePct: number;
  amountRub: number;
  rubSharePct: number;
  color: string;
}

export interface AdminRosstatGroupSummary {
  group: "x5_present" | "no_x5";
  label: string;
  color: string;
  n: number;
  min: number;
  q1: number;
  median: number;
  q3: number;
  max: number;
  iqr: number;
  mean: number;
  familiesAtMedian: number;
}

export interface AdminRosstatComparison {
  fundBudgetRub: number;
  dataPeriod: string;
  groups: AdminRosstatGroupSummary[];
  regions: {
    regionId: string;
    regionName: string;
    district: string;
    hasX5: boolean;
    fullTableCostRub: number;
    familiesCoveredByRealCost: number;
    priceIndex: number;
  }[];
}

export interface AdminChainBreakdown {
  chain: X5Chain;
  label: string;
  amountRub: number;
  opsCount: number;
  sharePct: number;
}

export interface AdminChannelBreakdown {
  channel: DonationChannelKey;
  label: string;
  amountRub: number;
  opsCount: number;
  sharePct: number;
}

export interface AdminCityBreakdown {
  cityName: string;
  amountRub: number;
  opsCount: number;
  familiesEq: number;
}

export interface AdminFunnelStep {
  id: string;
  label: string;
  count: number;
  pctOfTop: number;
  sublabel: string;
}

export interface AdminCohortComparison {
  gamifiedUsers: number;
  nonGamifiedUsers: number;
  gamifiedD7RetentionPct: number;
  nonGamifiedD7RetentionPct: number;
  gamifiedDonorConvPct: number;
  nonGamifiedDonorConvPct: number;
  gamifiedRepeatDonorPct: number;
  nonGamifiedRepeatDonorPct: number;
  gamifiedMedianRub: number;
  nonGamifiedMedianRub: number;
  gamifiedAvgRub: number;
  nonGamifiedAvgRub: number;
  gamifiedFamiliesClosed: number;
  nonGamifiedFamiliesClosed: number;
}

export interface AdminRetentionPoint {
  day: number;
  label: string;
  gamifiedPct: number;
  gamifiedLowPct: number;
  gamifiedHighPct: number;
  controlPct: number;
  controlLowPct: number;
  controlHighPct: number;
}

export interface AdminAbMetricTest {
  id: string;
  label: string;
  gamifiedPct: number;
  controlPct: number;
  diffPp: number;
  ciLowPp: number;
  ciHighPp: number;
  zStat: number;
  pValue: number;
  significant95: boolean;
}

export interface AdminSpcSeries {
  points: {
    index: number;
    label: string;
    value: number;
    ma7: number;
    opsCount: number;
    familiesEq: number;
    zScore: number;
    status: "normal" | "warning" | "anomaly";
    isPartial?: boolean;
  }[];
  mean: number;
  stdDev: number;
  ucl2: number;
  lcl2: number;
  ucl3: number;
  lcl3: number;
  anomalyCount: number;
  warningCount: number;
}

export interface AdminDistributionSummary {
  n: number;
  min: number;
  q1: number;
  median: number;
  q3: number;
  iqr: number;
  whiskerLow: number;
  whiskerHigh: number;
  p90: number;
  p95: number;
  max: number;
  mean: number;
  variance: number;
  stdDev: number;
  cvPct: number;
  skewness: number;
  outliers: number[];
}

export type AdminRangePreset = "1h" | "24h" | "3d" | "7d" | "1m" | "3m" | "6m" | "9m" | "1y" | "custom";

export type AdminBucketUnit = "5m" | "hour" | "day" | "week" | "month";

export interface AdminDateRange {
  preset: AdminRangePreset;
  /** YYYY-MM-DD (или YYYY-MM-DDTHH:mm) по Москве (UTC+3), используется при preset === "custom" */
  fromIso?: string;
  toIso?: string;
}

export interface ResolvedAdminDateRange {
  preset: AdminRangePreset;
  fromMs: number;
  toMs: number;
  fromIso: string;
  toIso: string;
  anchorMs: number;
  anchorSource: "now" | "latest_entry" | "custom";
  bucketUnit: AdminBucketUnit;
  maWindow: number;
  label: string;
}

export type ImpactStatus = "pooled" | "issued" | "redeemed";

export interface ImpactPurchasedItem {
  productId: string;
  name: string;
  unit: string;
  department: string;
  qty: number;
  unitPriceRub: number;
  totalRub: number;
}

export interface ImpactCategoryBreakdown {
  department: string;
  totalRub: number;
  sharePct: number;
  itemsCount: number;
}

export interface ImpactTrailSummary {
  receiptHash: string;
  caseCode: string;
  status: ImpactStatus;
  statusLabel: string;
  recipientLabel: string;
  locationLabel: string;
  regionId: string;
  isPooledContribution: boolean;
  poolSharePct: number;
  basketBudgetRub: number;
  isDemoModel: boolean;
}

export interface ImpactTrailRecord extends ImpactTrailSummary {
  amountRub: number;
  chain: X5Chain | string;
  date: string;
  source: string;
  dietNote: string;
  linkedQrJtiMasked: string;
  statusHonestyNote: string;
  compositionTitle: string;
  restrictionsNote: string;
  categories: ImpactCategoryBreakdown[];
  items: ImpactPurchasedItem[];
}

export interface AdminAnalyticsSnapshot {
  mode: AdminDataMode;
  isSimulation: boolean;
  sourceLabel: string;
  disclaimer: string;
  generatedAtIso: string;
  dateRange?: ResolvedAdminDateRange;
  spcMaWindow?: number;
  medianTableCostRub: number;
  participantsCount: number;
  tamagotchiActiveCount: number;
  donorsCount: number;
  userDonatedRub: number;
  totalDonatedRub: number;
  demoSeedRub: number;
  userOperationsCount: number;
  avgDonationRub: number;
  medianDonationRub: number;
  familiesClosedReal: number;
  familiesClosedTotal: number;
  foodSetsEq: number;
  tamagotchi: {
    visits: number;
    washCount: number;
    cookCount: number;
    wardrobePurchases: number;
    decorPurchases: number;
    wardrobeOwned: number;
    studioCompletionPct: number;
    deedsCompleted: number;
    totalTouches: number;
    holidayTableDishesUnlocked: number;
    holidayTableProgressPct: number;
  };
  gamesAndLearn: {
    miniGamesPlayed: number;
    miniGamesWon: number;
    playsByGame: Record<string, number>;
    chizhikBoostGames: number;
    cityVotesCast: number;
    grantSpins: number;
    learnStepsCompleted: number;
    learnModulesCompleted: number;
    shelfInspectorPlays: number;
    shelfInspectorBestScore: number;
    basketsBuilt: number;
    checklistToggles: number;
    memosPrinted: number;
  };
  antifraud: {
    qrIssued: number;
    qrRedeemed: number;
    qrRevoked: number;
    qrBlocked410: number;
    idempotentOpsProcessed: number;
    piiViolationsCount: number;
    maxDonationLimitRub: number;
    recentQrEvents: QrAuditEvent[];
  };
  chains: AdminChainBreakdown[];
  channels: AdminChannelBreakdown[];
  topCities: AdminCityBreakdown[];
  donationTiers: AdminDonationTier[];
  funnelUnitLabel: string;
  funnel: AdminFunnelStep[];
  spcSeries: AdminSpcSeries;
  donationDistribution: AdminDistributionSummary;
  rosstatComparison: AdminRosstatComparison;
  retentionCurve: AdminRetentionPoint[] | null;
  abTests: AdminAbMetricTest[] | null;
  cohortComparison: AdminCohortComparison | null;
  ledgerEntries: CharityLedgerEntry[];
  importedMeta?: {
    filesCount: number;
    fileNames: string[];
    duplicatesSkipped: number;
  };
}

export interface X5State {
  cleanliness: number;
  satiety: number;
  satietyUpdatedAtMs?: number;
  mood: number;
  donationsRub: number;
  basketsDonated: number;
  birthday: string;
  lastCharityPromoAt: number;
  claimedPromos: ClaimedPromo[];
  x5Points: number;
  purchasedProducts: PurchasedProduct[];
  cookedMasterpieces: CookedMasterpiece[];
  wardrobe: {
    owned: string[];
    equipped: Record<WardrobeSlot, string>;
  };
  apartments: Record<string, ApartmentState>;
  activeApartment: string;
  homeRegionId: string;
  supportedRegionId: string;
  selectedCampaignIds?: CampaignId[];
  supportNote: string;
  cityContributions: Record<string, number>;
  family: {
    members: FamilyMember[];
    gifts: FamilyGift[];
    pools: FamilyPool[];
  };
  events: {
    unlockedIds: string[];
    completedIds: string[];
    playedAutoEventIds?: string[];
    pendingAutoEventId?: string | null;
    history: { id: string; title: string; rewardPoints: number; at: string }[];
    lastPlayed: string | null;
  };
  cityProjects: Record<string, CityProjectDef[]>;
  projectVotes: Record<string, number>;
  userVotedProjects: string[];
  lastRouletteWinner: LastRouletteWinner | null;
  visitedSections: string[];
  claimedAchievements: string[];
  completedChallengeTasks?: string[];
  claimedChallengeDecks?: string[];
  brandProgress: Record<string, BrandProgressItem>;
  charityLedger: CharityLedgerEntry[];
  suspendedItemsCount: number;
  roundingStep: number;
  weeklyLeaderboard?: WeeklyLeaderboardState;
  telemetry?: X5TelemetryState;
  /** Демо-переходы этапов трека помощи (ключ X5D-*, значение pooled|issued|redeemed) */
  impactStatusOverrides?: Record<string, ImpactStatus>;
  /** Локальный реестр демо-QR токенов для маршрутов POST /x5/charity/qr-token и /qr-redeem */
  qrTokenRegistry?: Record<
    string,
    {
      jti: string;
      amountRub: number;
      regionId: string;
      issuedAtMs: number;
      expiresAtMs: number;
      issuedAtIso: string;
      expiresAtIso: string;
      ttlSeconds: number;
      singleUse: true;
      status: "active" | "redeemed" | "revoked";
      redeemedAtIso?: string;
      revokedPreviousJti?: string;
      signature: string;
    }
  >;
}

export interface ApartmentCompletion {
  doneCount: number;
  total: number;
  pct: number;
  complete: boolean;
}

export interface HolidayTableMilestone {
  targetRub: number;
  currentRub: number;
  progressPct: number;
  unlockedDishesCount: number;
  garlandLit: boolean;
}

export interface X5DecoratedState extends X5State {
  studioCompletion: ApartmentCompletion;
  activeCompletion: ApartmentCompletion;
  homeCity: CityCommunityDef;
  supportedCity: CityCommunityDef;
  holidayTable: HolidayTableMilestone;
  achievements: (AchievementDef & {
    unlocked: boolean;
    claimed: boolean;
    currentCount: number;
    targetCount: number;
  })[];
  challengeDecks: (ChallengeDeckDef & {
    completedCount: number;
    totalCount: number;
    allDone: boolean;
    deckClaimed: boolean;
    tasks: (ChallengeTaskDef & {
      currentCount: number;
      done: boolean;
      claimed: boolean;
    })[];
  })[];
  brandChallenges: (BrandChallengeDef & {
    spendRub: number;
    purchases: number;
    charityContributedRub: number;
    claimed: boolean;
    progressPct: number;
    ready: boolean;
  })[];
}

export interface LiveRootState {
  mascotGender: MascotGender;
  profile: {
    username: string;
    lang: string;
    score: number;
    money: number;
  };
  x5: X5State;
  processedOpIds: string[];
  processedOpFingerprints?: Record<string, string>;
}

export interface CityLeaderboardEntry extends CityCommunityDef {
  liveBuyersPerHour: number;
  fairnessCoef: number;
  activeMembers: number;
  userContribution: number;
  groupPoints: number;
  fairnessPoints: number;
  isSupported: boolean;
  projects: (CityProjectDef & { votes: number; userVoted: boolean; news: ProjectNewsEntry[] })[];
  topProject: (CityProjectDef & { votes: number; userVoted: boolean; news: ProjectNewsEntry[] }) | null;
  topMembers: { name: string; score: number; isMe: boolean; note: string | null }[];
  winProbabilityPct: number;
  rank: number;
}

export interface ProjectNewsDigestItem {
  cityId: string;
  cityName: string;
  projectId: string;
  projectTitle: string;
  category: string;
  votes: number;
  userVoted: boolean;
  latest: ProjectNewsEntry;
}

export interface CityLeaderboardResponse {
  league: string;
  updatedAt: number;
  supportedCity: CityCommunityDef;
  homeCity: CityCommunityDef;
  supportNote: string;
  entries: CityLeaderboardEntry[];
  lastRouletteWinner: LastRouletteWinner | null;
  projectNewsFeed?: ProjectNewsDigestItem[];
}

export interface WeeklyLeaderboardResponse {
  weekKey: string;
  resetsAt: number;
  msUntilReset: number;
  userRank: number;
  userWeeklyScore: number;
  gamesPlayed: number;
  bestByGame: Record<string, number>;
  lastWeek: { weekKey: string; userScore: number; gamesPlayed: number } | null;
  entries: (WeeklyRival & { rank: number })[];
  prizes: { place: string; reward: string }[];
}

export interface RouletteSpinResult<T extends { id: string; name: string }> {
  winner: T;
  winnerIndex: number;
  sectorStartDeg: number;
  sectorEndDeg: number;
  targetAngleDeg: number;
}

export interface HolidayBasketRequest {
  regionId: string;
  settlement: SettlementType;
  familyProfile?: "all" | "elderly" | "no_sugar" | "kids";
  budget?: number;
  mode?: "donor" | "beneficiary";
  x5CharityDiscount?: boolean;
  excludedIds?: string[];
  diet?: Partial<DietProfile>;
}

export interface HolidayBasketResponse {
  region: RegionInfo;
  settlement: { label: string; factor: number };
  profileKey: string;
  items: {
    id: string;
    name: string;
    unit: string;
    emoji: string;
    department: string;
    regPrice: number;
    edlpPrice: number;
    discountedPrice: number;
    qty: number;
  }[];
  totalRegRub: number;
  totalEdlpRub: number;
  totalFinalRub: number;
  basketCount?: number;
  remaining?: number;
  savingsPct: number;
  dishes: string[];
  rosstatMeta: RegionsDataset["meta"];
}

export interface ApiEnvelope<T = Record<string, unknown>> {
  success: boolean;
  error?: string;
  data: T & { status: number; error?: string };
}

export interface TransportClient {
  get<T = Record<string, unknown>>(path: string): Promise<ApiEnvelope<T>>;
  post<T = Record<string, unknown>>(path: string, body?: Record<string, unknown>): Promise<ApiEnvelope<T>>;
  exportState(): string;
  resetState(): void;
}
