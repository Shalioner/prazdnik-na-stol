import type { DietProfile, PricedProduct } from "./types";

export interface MatchedRecipe {
  id: string;
  title: string;
  minutes: number;
  servings: number;
  cookwareLabel: string;
  ingredientIds: string[];
  ingredientLabels: string[];
  steps: string[];
}

interface RecipeTemplate {
  id: string;
  title: string;
  noOvenTitle?: string;
  gentleTitle?: string;
  noSugarTitle?: string;
  minutes: number;
  noOvenMinutes?: number;
  servings: number;
  cookwareLabel: string;
  noOvenCookwareLabel?: string;
  requiresOvenOnly?: boolean;
  requiredAnyGroups: string[][];
  optionalIds?: string[];
  steps: string[];
  noOvenSteps?: string[];
  gentleSteps?: string[];
  noSugarSteps?: string[];
}

const RECIPE_TEMPLATES: readonly RecipeTemplate[] = [
  {
    id: "hot_poultry_potato",
    title: "Запечённая курица или индейка с картофелем",
    noOvenTitle: "Тушёная курица или индейка с картофелем и морковью на плите",
    minutes: 50,
    noOvenMinutes: 35,
    servings: 4,
    cookwareLabel: "Духовка (противень или форма)",
    noOvenCookwareLabel: "Глубокая сковорода или кастрюля",
    requiredAnyGroups: [["chicken", "turkey_fillet"], ["potato"]],
    optionalIds: ["carrot", "onion", "sunflower_oil", "sour_cream"],
    steps: [
      "Нарежьте птицу крупными кусками, картофель дольками, морковь и лук кружочками.",
      "Смешайте всё с ложкой подсолнечного масла и щепоткой соли, выложите в форму.",
      "Запекайте 45–50 минут при 190 °C до золотистой корочки и мягкости картофеля.",
    ],
    noOvenSteps: [
      "Нарежьте птицу кусочками, обжарьте на сковороде или в кастрюле 7 минут с луком и морковью.",
      "Добавьте нарезанный картофель и стакан горячей воды.",
      "Тушите под крышкой 25 минут на слабом огне до готовности картофеля; в конце можно добавить ложку сметаны.",
    ],
  },
  {
    id: "baked_fish_festive",
    title: "Праздничная запечённая рыба с овощами",
    minutes: 35,
    servings: 3,
    cookwareLabel: "Духовка (форма или фольга)",
    requiresOvenOnly: true,
    requiredAnyGroups: [["baked_fish"]],
    optionalIds: ["potato", "onion", "sour_cream", "sunflower_oil"],
    steps: [
      "Выложите стейки рыбы в форму, слегка смажьте маслом или сметаной.",
      "Рядом разложите тонко нарезанный лук и картофель.",
      "Запекайте 25–30 минут при 180 °C, подавайте горячей.",
    ],
  },
  {
    id: "olivier_holiday",
    title: "Классический новогодний салат «Оливье»",
    gentleTitle: "Лёгкий салат «Оливье» с птицей и сметаной",
    minutes: 35,
    servings: 6,
    cookwareLabel: "Кастрюля (без духовки)",
    requiredAnyGroups: [["potato"], ["eggs"], ["peas"], ["sausage", "chicken", "turkey_fillet"]],
    optionalIds: ["carrot", "pickles", "sour_cream", "onion"],
    steps: [
      "Отварите картофель, морковь и яйца до готовности, остудите и очистите.",
      "Нарежьте овощи, яйца, огурцы и колбасу (или отварную курицу) мелкими кубиками.",
      "Добавьте зелёный горошек без жидкости и заправьте сметаной перед подачей.",
    ],
    gentleSteps: [
      "Отварите филе птицы, картофель, морковь и яйца до мягкости, остудите.",
      "Нарежьте всё кубиками, добавьте зелёный горошек без жидкости.",
      "Заправьте нежирной сметаной без острых соусов и колбасы.",
    ],
  },
  {
    id: "herring_under_fur",
    title: "Сельдь под шубой",
    minutes: 40,
    servings: 5,
    cookwareLabel: "Кастрюля (без духовки)",
    requiredAnyGroups: [["herring"], ["beetroot"], ["potato"]],
    optionalIds: ["carrot", "eggs", "onion", "sour_cream"],
    steps: [
      "Отварите свёклу, картофель, морковь и яйца, остудите и натрите на крупной тёрке.",
      "Нарежьте филе сельди мелкими кусочками и выложите первым слоем на блюдо.",
      "Соберите слоями картофель, морковь, яйца и свёклу, слегка промазывая сметаной, и дайте настояться 1 час.",
    ],
  },
  {
    id: "buckwheat_warm_dish",
    title: "Сытная гречка с овощами или молоком на неделю",
    minutes: 20,
    servings: 4,
    cookwareLabel: "Кастрюля (без духовки)",
    requiredAnyGroups: [["buckwheat"]],
    optionalIds: ["milk", "onion", "carrot", "sunflower_oil", "chicken"],
    steps: [
      "Промойте стакан гречки, залейте двумя стаканами воды и варите 15 минут под крышкой на слабом огне.",
      "Для горячего гарнира спассеруйте на масле лук и морковь и смешайте с готовой крупой.",
      "Для быстрого завтрака залейте готовую гречку тёплым молоком.",
    ],
  },
  {
    id: "cottage_apple_breakfast",
    title: "Творожный завтрак с яблоками и сметаной",
    minutes: 10,
    servings: 2,
    cookwareLabel: "Без плиты и духовки",
    requiredAnyGroups: [["cottage_cheese"], ["apples", "sour_cream"]],
    optionalIds: ["apples", "sour_cream", "zephyr_nosugar"],
    steps: [
      "Выложите творог в миску и разомните вилкой со столовой ложкой сметаны.",
      "Нарежьте свежее яблоко мелкими дольками и добавьте к творогу.",
      "Подавайте сразу — полноценный белковый завтрак без варки.",
    ],
  },
  {
    id: "fruit_plate_holiday",
    title: "Праздничная фруктовая тарелка",
    minutes: 5,
    servings: 4,
    cookwareLabel: "Без плиты и духовки",
    requiredAnyGroups: [["tangerines", "apples"]],
    optionalIds: ["tangerines", "apples"],
    steps: [
      "Хорошо вымойте фрукты тёплой водой.",
      "Очистите мандарины (если без аллергии на цитрусовые) и нарежьте яблоки дольками.",
      "Выложите на общую тарелку к праздничному столу.",
    ],
  },
  {
    id: "tea_dessert_table",
    title: "Праздничное чаепитие со сладостями",
    noSugarTitle: "Праздничное чаепитие без добавленного сахара",
    minutes: 5,
    servings: 4,
    cookwareLabel: "Чайник",
    requiredAnyGroups: [["tea"], ["sweets", "zephyr_nosugar"]],
    optionalIds: ["milk", "apples"],
    steps: [
      "Заварите чёрный чай горячей водой и дайте настояться 3–5 минут.",
      "Выложите конфеты, печенье или пастилу на отдельное блюдце.",
      "По желанию подайте молоко к чаю.",
    ],
    noSugarSteps: [
      "Заварите чёрный чай горячей водой на 3–5 минут.",
      "Подайте пастилу или зефир без добавления сахара и дольки свежих яблок.",
    ],
  },
];

/**
 * Подбирает пошаговые рецепты строго из продуктов, которые реально лежат в текущей корзине,
 * с автоматической адаптацией под «Нет духовки», «Щадящее меню» и «Без сахара».
 */
export function matchRecipesForBasket(
  items: Array<Pick<PricedProduct, "id" | "name" | "qty">>,
  diet: DietProfile,
): MatchedRecipe[] {
  const byId = new Map<string, Pick<PricedProduct, "id" | "name" | "qty">>();
  for (const item of items) {
    if ((item.qty ?? 1) > 0) {
      byId.set(item.id, item);
    }
  }

  const matched: MatchedRecipe[] = [];

  for (const tpl of RECIPE_TEMPLATES) {
    if (tpl.requiresOvenOnly && diet.noOven) continue;

    const usedIds: string[] = [];
    let allGroupsSatisfied = true;

    for (const group of tpl.requiredAnyGroups) {
      const found = group.find((id) => byId.has(id));
      if (!found) {
        allGroupsSatisfied = false;
        break;
      }
      // Берём все присутствующие из группы (например, и курицу, и индейку или яблоки+мандарины)
      for (const gid of group) {
        if (byId.has(gid) && !usedIds.includes(gid)) usedIds.push(gid);
      }
    }

    if (!allGroupsSatisfied) continue;

    for (const optId of tpl.optionalIds ?? []) {
      if (byId.has(optId) && !usedIds.includes(optId)) {
        usedIds.push(optId);
      }
    }

    let title = tpl.title;
    let steps = tpl.steps;
    let minutes = tpl.minutes;
    let cookwareLabel = tpl.cookwareLabel;

    if (diet.noOven && tpl.noOvenSteps) {
      title = tpl.noOvenTitle ?? title;
      steps = tpl.noOvenSteps;
      minutes = tpl.noOvenMinutes ?? minutes;
      cookwareLabel = tpl.noOvenCookwareLabel ?? cookwareLabel;
    } else if (diet.gentleDiet && tpl.gentleSteps) {
      title = tpl.gentleTitle ?? title;
      steps = tpl.gentleSteps;
    } else if (diet.noSugar && tpl.noSugarSteps) {
      title = tpl.noSugarTitle ?? title;
      steps = tpl.noSugarSteps;
    }

    // Уточняем заголовок фруктовой тарелки, если цитрусовые исключены
    if (tpl.id === "fruit_plate_holiday" && !byId.has("tangerines") && byId.has("apples")) {
      title = "Фруктовая тарелка из сезонных яблок (без цитрусовых)";
    }

    matched.push({
      id: tpl.id,
      title,
      minutes,
      servings: tpl.servings,
      cookwareLabel,
      ingredientIds: usedIds,
      ingredientLabels: usedIds.map((id) => byId.get(id)?.name ?? id),
      steps,
    });
  }

  return matched;
}
