import regionsData from "./regions.json";
import type { SettlementType } from "../core/types";

export interface SettlementOption {
  id: string;
  name: string;
  kindLabel: string;
  regionId: string;
  regionName: string;
  district: string;
  settlement: SettlementType;
}

type RawSettlementTuple = [
  id: string,
  name: string,
  kindLabel: string,
  regionId: string,
  settlement: SettlementType,
];

const CURATED_TUPLES: RawSettlementTuple[] = [
  // Москва, Санкт-Петербург, Севастополь
  ["stl_mow", "г. Москва", "Мегаполис", "mow", "megapolis"],
  ["stl_spe", "г. Санкт-Петербург", "Мегаполис", "spe", "megapolis"],
  ["stl_sev", "г. Севастополь", "Город", "sev", "city"],

  // Московская область (включая на «Мо»)
  ["stl_mos_mozhaysk", "г. Можайск", "Малый город", "mos", "town"],
  ["stl_mos_mytishchi", "г. Мытищи", "Город", "mos", "city"],
  ["stl_mos_kolomna", "г. Коломна", "Город", "mos", "city"],
  ["stl_mos_ostrovtsy", "д. Островцы", "Село / деревня", "mos", "village"],

  // Краснодарский край (включая варианты на «Мо» / села / станицы / города)
  ["stl_kda_morevka", "с. Моревка (Ейский р-н)", "Село", "kda", "village"],
  ["stl_kda_mostovskoy", "пгт Мостовской", "Посёлок / ПГТ", "kda", "village"],
  ["stl_kda_moldavanovka", "с. Молдавановка", "Село", "kda", "village"],
  ["stl_kda_dinskaya", "ст. Динская", "Станица / село", "kda", "village"],
  ["stl_kda_krasnodar", "г. Краснодар", "Мегаполис", "kda", "megapolis"],
  ["stl_kda_sochi", "г. Сочи", "Город", "kda", "city"],
  ["stl_kda_anapa", "г. Анапа", "Малый город", "kda", "town"],

  // Крым, Ростов, Ставрополь, Адыгея, Волгоград, Астрахань, Калмыкия
  ["stl_cri_morskoe", "с. Морское (Судак)", "Село", "cri", "village"],
  ["stl_cri_simferopol", "г. Симферополь", "Город", "cri", "city"],
  ["stl_ros_morozovsk", "г. Морозовск", "Малый город", "ros", "town"],
  ["stl_ros_rostov", "г. Ростов-на-Дону", "Мегаполис", "ros", "megapolis"],
  ["stl_sta_stavropol", "г. Ставрополь", "Город", "sta", "city"],
  ["stl_sta_pyatigorsk", "г. Пятигорск", "Город", "sta", "city"],
  ["stl_ad_maykop", "г. Майкоп", "Город", "ad", "city"],
  ["stl_vgg_volgograd", "г. Волгоград", "Мегаполис", "vgg", "megapolis"],
  ["stl_ast_astrakhan", "г. Астрахань", "Город", "ast", "city"],
  ["stl_kl_elista", "г. Элиста", "Малый город", "kl", "town"],

  // Поволжье (Татарстан, Мордовия, Удмуртия, Башкирия, Самара, Нижний и др.)
  ["stl_ta_kazan", "г. Казань", "Мегаполис", "ta", "megapolis"],
  ["stl_ta_bolgar", "г. Болгар", "Малый город", "ta", "town"],
  ["stl_ta_tri_ozera", "с. Три Озера", "Село", "ta", "village"],
  ["stl_mo_saransk", "г. Саранск (Респ. Мордовия)", "Город", "mo", "city"],
  ["stl_mo_kovylkino", "г. Ковылкино (Респ. Мордовия)", "Малый город", "mo", "town"],
  ["stl_ud_mozhga", "г. Можга", "Малый город", "ud", "town"],
  ["stl_ud_izhevsk", "г. Ижевск", "Город", "ud", "city"],
  ["stl_per_perm", "г. Пермь", "Мегаполис", "per", "megapolis"],
  ["stl_niz_nn", "г. Нижний Новгород", "Мегаполис", "niz", "megapolis"],
  ["stl_sam_samara", "г. Самара", "Мегаполис", "sam", "megapolis"],
  ["stl_ba_ufa", "г. Уфа", "Мегаполис", "ba", "megapolis"],
  ["stl_sar_saratov", "г. Саратов", "Город", "sar", "city"],
  ["stl_pnz_penza", "г. Пенза", "Город", "pnz", "city"],
  ["stl_uly_ulyanovsk", "г. Ульяновск", "Город", "uly", "city"],
  ["stl_ore_orenburg", "г. Оренбург", "Город", "ore", "city"],
  ["stl_kir_kirov", "г. Киров", "Город", "kir", "city"],
  ["stl_cu_cheboksary", "г. Чебоксары", "Город", "cu", "city"],
  ["stl_me_yoshkar", "г. Йошкар-Ола", "Город", "me", "city"],

  // Урал & Сибирь & Дальний Восток
  ["stl_sve_ekb", "г. Екатеринбург", "Мегаполис", "sve", "megapolis"],
  ["stl_sve_irbit", "г. Ирбит", "Малый город", "sve", "town"],
  ["stl_che_chelyabinsk", "г. Челябинск", "Мегаполис", "che", "megapolis"],
  ["stl_tyu_tyumen", "г. Тюмень", "Город", "tyu", "city"],
  ["stl_khm_surgut", "г. Сургут", "Город", "khm", "city"],
  ["stl_yan_salekhard", "г. Салехард", "Малый город", "yan", "town"],
  ["stl_kgn_kurgan", "г. Курган", "Город", "kgn", "city"],
  ["stl_nvs_nsk", "г. Новосибирск", "Мегаполис", "nvs", "megapolis"],
  ["stl_oms_omsk", "г. Омск", "Мегаполис", "oms", "megapolis"],
  ["stl_kya_krasnoyarsk", "г. Красноярск", "Мегаполис", "kya", "megapolis"],
  ["stl_irk_irkutsk", "г. Иркутск", "Город", "irk", "city"],
  ["stl_kem_kemerovo", "г. Кемерово", "Город", "kem", "city"],
  ["stl_tom_tomsk", "г. Томск", "Город", "tom", "city"],
  ["stl_alt_barnaul", "г. Барнаул", "Город", "alt", "city"],
  ["stl_al_gorno", "г. Горно-Алтайск", "Малый город", "al", "town"],
  ["stl_kk_abakan", "г. Абакан", "Город", "kk", "city"],
  ["stl_ty_kyzyl", "г. Кызыл", "Малый город", "ty", "town"],
  ["stl_sa_yakutsk", "г. Якутск", "Город", "sa", "city"],
  ["stl_sa_churapcha", "с. Чурапча (Якутия)", "Село", "sa", "village"],
  ["stl_sa_tiksi", "пос. Тикси (Якутия)", "Посёлок", "sa", "village"],
  ["stl_kam_pk", "г. Петропавловск-Камчатский", "Город", "kam", "city"],
  ["stl_chu_anadyr", "г. Анадырь", "Малый город", "chu", "town"],
  ["stl_mag_magadan", "г. Магадан", "Город", "mag", "city"],
  ["stl_sak_yuzhno", "г. Южно-Сахалинск", "Город", "sak", "city"],
  ["stl_pri_vlad", "г. Владивосток", "Город", "pri", "city"],
  ["stl_kha_khab", "г. Хабаровск", "Город", "kha", "city"],
  ["stl_amu_blag", "г. Благовещенск", "Город", "amu", "city"],
  ["stl_yev_birobidzhan", "г. Биробиджан", "Малый город", "yev", "town"],
  ["stl_zab_chita", "г. Чита", "Город", "zab", "city"],
  ["stl_bu_ulan", "г. Улан-Удэ", "Город", "bu", "city"],

  // Северо-Запад, Центр, Кавказ (включая ещё «Мо»)
  ["stl_mur_monchegorsk", "г. Мончегорск", "Малый город", "mur", "town"],
  ["stl_mur_murmansk", "г. Мурманск", "Город", "mur", "city"],
  ["stl_ark_arkhangelsk", "г. Архангельск", "Город", "ark", "city"],
  ["stl_nen_naryan", "г. Нарьян-Мар", "Малый город", "nen", "town"],
  ["stl_ko_syktyvkar", "г. Сыктывкар", "Город", "ko", "city"],
  ["stl_kr_petrozavodsk", "г. Петрозаводск", "Город", "kr", "city"],
  ["stl_kgd_kaliningrad", "г. Калининград", "Город", "kgd", "city"],
  ["stl_len_gatchina", "г. Гатчина", "Малый город", "len", "town"],
  ["stl_vlg_vologda", "г. Вологда", "Город", "vlg", "city"],
  ["stl_ngr_velikiy", "г. Великий Новгород", "Город", "ngr", "city"],
  ["stl_psk_pskov", "г. Псков", "Город", "psk", "city"],
  ["stl_yar_myshkin", "г. Мышкин", "Малый город", "yar", "town"],
  ["stl_yar_yaroslavl", "г. Ярославль", "Город", "yar", "city"],
  ["stl_vor_voronezh", "г. Воронеж", "Мегаполис", "vor", "megapolis"],
  ["stl_tam_morshansk", "г. Моршанск", "Малый город", "tam", "town"],
  ["stl_tam_tambov", "г. Тамбов", "Город", "tam", "city"],
  ["stl_tve_tver", "г. Тверь", "Город", "tve", "city"],
  ["stl_tul_tula", "г. Тула", "Город", "tul", "city"],
  ["stl_klu_kaluga", "г. Калуга", "Город", "klu", "city"],
  ["stl_vla_vladimir", "г. Владимир", "Город", "vla", "city"],
  ["stl_rya_ryazan", "г. Рязань", "Город", "rya", "city"],
  ["stl_smo_smolensk", "г. Смоленск", "Город", "smo", "city"],
  ["stl_bry_bryansk", "г. Брянск", "Город", "bry", "city"],
  ["stl_bel_belgorod", "г. Белгород", "Город", "bel", "city"],
  ["stl_krs_kursk", "г. Курск", "Город", "krs", "city"],
  ["stl_orl_orel", "г. Орёл", "Город", "orl", "city"],
  ["stl_lip_lipetsk", "г. Липецк", "Город", "lip", "city"],
  ["stl_iva_ivanovo", "г. Иваново", "Город", "iva", "city"],
  ["stl_kos_kostroma", "г. Кострома", "Город", "kos", "city"],
  ["stl_se_mozdok", "г. Моздок", "Малый город", "se", "town"],
  ["stl_se_vladikavkaz", "г. Владикавказ", "Город", "se", "city"],
  ["stl_da_makhachkala", "г. Махачкала", "Город", "da", "city"],
  ["stl_ce_grozny", "г. Грозный", "Город", "ce", "city"],
  ["stl_in_magas", "г. Магас", "Малый город", "in", "town"],
  ["stl_kb_nalchik", "г. Нальчик", "Город", "kb", "city"],
  ["stl_kc_cherkessk", "г. Черкесск", "Город", "kc", "city"],
];

const regionMap = new Map(regionsData.regions.map((r) => [r.id, r]));

function buildSettlementCatalog(): SettlementOption[] {
  const out: SettlementOption[] = [];
  const seenRegionIds = new Set<string>();

  for (const [id, name, kindLabel, regionId, settlement] of CURATED_TUPLES) {
    const reg = regionMap.get(regionId);
    if (!reg) continue;
    seenRegionIds.add(regionId);
    out.push({
      id,
      name,
      kindLabel,
      regionId,
      regionName: reg.name,
      district: reg.district,
      settlement,
    });
  }

  // Ensure every single one of the 85 Rosstat regions is directly searchable even by region name
  for (const reg of regionsData.regions) {
    if (!seenRegionIds.has(reg.id)) {
      out.push({
        id: `stl_${reg.id}_center`,
        name: reg.name,
        kindLabel: "Региональный центр",
        regionId: reg.id,
        regionName: reg.name,
        district: reg.district,
        settlement: "city",
      });
    } else if (reg.id !== "mow" && reg.id !== "spe" && reg.id !== "sev") {
      out.push({
        id: `stl_${reg.id}_rural`,
        name: `Район / сёла (${reg.name})`,
        kindLabel: "Село / район",
        regionId: reg.id,
        regionName: reg.name,
        district: reg.district,
        settlement: "village",
      });
    }
  }
  return out;
}

export const RUSSIAN_SETTLEMENTS: SettlementOption[] = buildSettlementCatalog();

function normalizeQuery(str: string): string {
  return str.trim().toLowerCase().replace(/ё/g, "е");
}

function stripPrefix(name: string): string {
  return name.replace(/^(?:г\.|с\.|пгт|пос\.|ст\.|д\.)\s+/i, "");
}

export function getDefaultSettlementForRegion(regionId: string): SettlementOption {
  return (
    RUSSIAN_SETTLEMENTS.find((s) => s.regionId === regionId) ||
    RUSSIAN_SETTLEMENTS[0]
  );
}

export function searchSettlements(query: string, limit = 14): SettlementOption[] {
  const q = normalizeQuery(query);
  if (!q) return RUSSIAN_SETTLEMENTS.slice(0, limit);

  const scored: { opt: SettlementOption; score: number }[] = [];
  for (const opt of RUSSIAN_SETTLEMENTS) {
    const bareName = normalizeQuery(stripPrefix(opt.name));
    const fullName = normalizeQuery(opt.name);
    const regName = normalizeQuery(opt.regionName);

    let score = -1;
    if (bareName.startsWith(q) || fullName.startsWith(q)) score = 100;
    else if (regName.startsWith(q)) score = 80;
    else if (bareName.includes(q) || fullName.includes(q)) score = 60;
    else if (regName.includes(q)) score = 40;

    if (score >= 0) {
      // Boost Moscow & concrete villages/towns ahead of generic fallback rural entries
      if (!opt.id.endsWith("_rural")) score += 5;
      scored.push({ opt, score });
    }
  }
  scored.sort((a, b) => b.score - a.score || a.opt.name.localeCompare(b.opt.name, "ru"));
  return scored.slice(0, limit).map((s) => s.opt);
}
