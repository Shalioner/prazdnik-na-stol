import { describe, expect, it } from "vitest";
import { createInitialRootState, dispatchX5Action } from "../src/core/engine";
import {
  buildDemoStorePriceCsv,
  buildHolidayBasket,
  calcItemPrice,
  decodeChecklistUrlParams,
  encodeChecklistUrlParams,
  formatFamilyMessengerText,
  getRegionById,
  matchRecipesForBasket,
  parseCustomPricesCsv,
  REGIONS_DATASET,
  suggestReplacements,
} from "../src/core/pricing";

describe("Product upgrades: recipes, replacements, custom CSV prices, and family messenger text", () => {
  it("matches structured step-by-step recipes strictly from items present in the basket and adapts to noOven/noSugar/gentleDiet", () => {
    const standard = buildHolidayBasket({
      regionId: "mow",
      settlement: "megapolis",
      budget: 5000,
      x5CharityDiscount: true,
      diet: { household: "family_kids", gentleDiet: false, noSugar: false, noOven: false },
    });
    expect(standard.matchedRecipes.length).toBeGreaterThanOrEqual(4);
    const basketIds = new Set(standard.items.map((i) => i.id));
    for (const r of standard.matchedRecipes) {
      expect(r.steps.length).toBeGreaterThanOrEqual(2);
      for (const ingId of r.ingredientIds) {
        expect(basketIds.has(ingId)).toBe(true);
      }
    }

    const noOven = buildHolidayBasket({
      regionId: "mow",
      settlement: "megapolis",
      budget: 5000,
      x5CharityDiscount: true,
      diet: { household: "family_kids", gentleDiet: false, noSugar: false, noOven: true },
    });
    expect(noOven.matchedRecipes.some((r) => r.id === "baked_fish_festive")).toBe(false);
    const poultryRecipe = noOven.matchedRecipes.find((r) => r.id === "hot_poultry_potato");
    expect(poultryRecipe?.title).toMatch(/плите/i);

    const noSugar = matchRecipesForBasket(
      [
        { id: "tea", name: "Чай чёрный", qty: 1 },
        { id: "zephyr_nosugar", name: "Пастила без сахара", qty: 1 },
      ],
      { household: "elderly", gentleDiet: true, noSugar: true, noOven: false },
    );
    expect(noSugar[0]?.title).toMatch(/без добавленного сахара/i);
  });

  it("suggests safe diet-compliant replacements with exact price delta and supports pinnedIds + qtyOverrides", () => {
    const diet = {
      household: "family_kids" as const,
      gentleDiet: false,
      noSugar: false,
      noOven: false,
      allergies: ["fish" as const],
    };
    const basket = buildHolidayBasket({
      regionId: "mow",
      settlement: "megapolis",
      budget: 2500,
      x5CharityDiscount: true,
      diet,
    });
    const firstItem = basket.items[0];
    expect(firstItem).toBeDefined();

    const options = suggestReplacements(firstItem.id, basket, diet);
    expect(options.length).toBeGreaterThan(0);
    expect(options.length).toBeLessThanOrEqual(3);

    const inBasketIds = new Set(basket.items.map((i) => i.id));
    for (const opt of options) {
      expect(inBasketIds.has(opt.id)).toBe(false);
      // Fish allergy must exclude herring and baked_fish
      expect(["herring", "baked_fish"]).not.toContain(opt.id);
      expect(opt.priceDeltaRub).toBe(opt.discountedPrice - firstItem.discountedPrice);
    }

    // Applying a replacement via excludedIds + pinnedIds swaps the item cleanly
    const chosen = options[0];
    const swapped = buildHolidayBasket({
      regionId: "mow",
      settlement: "megapolis",
      budget: 2500,
      x5CharityDiscount: true,
      diet,
      excludedIds: [firstItem.id],
      pinnedIds: [chosen.id],
      qtyOverrides: { [chosen.id]: 2 },
    });
    expect(swapped.items.some((i) => i.id === firstItem.id)).toBe(false);
    const swappedItem = swapped.items.find((i) => i.id === chosen.id);
    expect(swappedItem).toBeDefined();
    expect(swappedItem?.qty).toBeGreaterThanOrEqual(1);
    expect(swapped.totalFinal).toBeLessThanOrEqual(2500);
  });

  it("parses custom store CSV prices (comma, semicolon, BOM), rejects oversize/invalid rows, and overrides calcItemPrice", () => {
    const csvWithBomAndSemi = "\uFEFFproduct_id;price_rub\nchicken;210\npotato;42.5\nunknown_item;999\neggs;-50\nmilk;999999\n";
    const parsed = parseCustomPricesCsv(csvWithBomAndSemi, "test.csv");
    expect(parsed.ok).toBe(true);
    expect(parsed.error).toBeUndefined();
    expect(parsed.override?.matchedCount).toBe(2);
    expect(parsed.override?.prices.chicken).toBe(210);
    expect(parsed.override?.prices.potato).toBe(43);
    expect(parsed.override?.skippedCount).toBe(3);

    const oversized = "product_id,price_rub\n" + "chicken,200\n".repeat(30_000);
    expect(parseCustomPricesCsv(oversized, "huge.csv").ok).toBe(false);
    expect(parseCustomPricesCsv(oversized, "huge.csv").error).toMatch(/256 КБ/i);

    const demoCsv = buildDemoStorePriceCsv();
    const demoParsed = parseCustomPricesCsv(demoCsv, "demo-store.csv");
    expect(demoParsed.ok).toBe(true);
    expect(demoParsed.override?.matchedCount).toBe(REGIONS_DATASET.products.length);

    const chicken = REGIONS_DATASET.products.find((p) => p.id === "chicken")!;
    const region = getRegionById("mow");
    const customCalc = calcItemPrice(chicken, region, "megapolis", false, { chicken: 199 });
    expect(customCalc.regionalPrice).toBe(199);
    expect(customCalc.discountedPrice).toBe(199);

    const basketWithOverride = buildHolidayBasket({
      regionId: "mow",
      settlement: "megapolis",
      budget: 5000,
      x5CharityDiscount: true,
      diet: { household: "family_kids", gentleDiet: false, noSugar: false, noOven: false },
      customPrices: demoParsed.override?.prices ?? null,
    });
    expect(basketWithOverride.customPriceApplied).toBe(true);
  });

  it("formats a clean 0-PII family messenger text containing departments, recipes, and checklist link", () => {
    const basket = buildHolidayBasket({
      regionId: "chu",
      settlement: "city",
      budget: 5000,
      x5CharityDiscount: true,
      diet: { household: "family_kids", gentleDiet: false, noSugar: false, noOven: false },
    });
    const text = formatFamilyMessengerText(
      basket,
      "г. Анадырь",
      basket.matchedRecipes,
      "https://shalioner.github.io/prazdnik-na-stol/?r=chu&b=5000#checklist",
    );
    expect(basket.x5CharityDiscount).toBe(false);
    expect(basket.savedByDiscount).toBe(0);
    expect(text).toContain("г. Анадырь");
    expect(text).toContain("нет магазинов X5");
    expect(text).toContain("https://shalioner.github.io/prazdnik-na-stol/?r=chu&b=5000#checklist");
    // Ensure zero PII patterns
    expect(text).not.toMatch(/@|\+7\d{9}/);

    // Multi-basket 15 000 RUB messenger text must reconcile totalFinal + remaining === budget
    const multi = buildHolidayBasket({
      regionId: "kda",
      settlement: "city",
      budget: 15000,
      x5CharityDiscount: false,
      diet: { household: "family_kids", gentleDiet: false, noSugar: false, noOven: false },
    });
    expect(multi.basketCount).toBeGreaterThanOrEqual(2);
    expect(multi.totalFinal + multi.remaining).toBe(15000);
    const multiText = formatFamilyMessengerText(
      multi,
      "Краснодарский край",
      multi.matchedRecipes,
      "https://shalioner.github.io/prazdnik-na-stol/?r=kda&b=15000#checklist",
    );
    expect(multiText).toContain(`Наборов: ${multi.basketCount}`);
    expect(multiText).toContain(multi.totalFinal.toLocaleString("ru-RU"));
    expect(multiText).toContain(multi.remaining.toLocaleString("ru-RU"));
  });

  it("validates unique 0-PII @handle on /x5/family/add and rejects duplicates or phone numbers", () => {
    const s0 = createInitialRootState();
    // Seeded members all have unique @handles
    expect(s0.x5.family.members.every((m) => typeof m.handle === "string" && m.handle.startsWith("@"))).toBe(true);

    // Reject duplicate handle
    const dup = dispatchX5Action(s0, "POST", "/x5/family/add", {
      handle: "@galina_myshkin",
      name: "Бабушка Галина",
      relation: "Бабушка",
      cityId: "c_kzn",
    });
    expect(dup.payload.success).toBe(false);

    // Reject phone-like all-digit handle (152-FZ 0-PII)
    const phone = dispatchX5Action(s0, "POST", "/x5/family/add", {
      handle: "79001234567",
      name: "Бабушка Галина",
      relation: "Бабушка",
      cityId: "c_kzn",
    });
    expect(phone.payload.success).toBe(false);

    // Accept valid unique handle (normalized to lowercase with leading @)
    const ok = dispatchX5Action(s0, "POST", "/x5/family/add", {
      handle: "Galina_Kazan_5ka",
      name: "Бабушка Галина",
      relation: "Бабушка",
      cityId: "c_kzn",
    });
    expect(ok.payload.success).toBe(true);
    expect(ok.state.x5.family.members.some((m) => m.handle === "@galina_kazan_5ka")).toBe(true);
  });

  it("encodes and decodes #checklist share URL params with allergies, diets, exclusions, replacements, and qtyOverrides", () => {
    const params = encodeChecklistUrlParams({
      regionId: "sa",
      settlement: "city",
      budget: 5000,
      x5CharityDiscount: true,
      diet: {
        household: "family_kids",
        noSugar: true,
        gentleDiet: true,
        noOven: true,
        allergies: ["fish", "dairy"],
      },
      excludedIds: ["chicken", "potato"],
      pinnedIds: ["turkey_fillet"],
      qtyOverrides: { turkey_fillet: 2, eggs: 1 },
    });
    const decoded = decodeChecklistUrlParams(params);
    expect(decoded.noSugar).toBe(true);
    expect(decoded.gentleDiet).toBe(true);
    expect(decoded.noOven).toBe(true);
    expect(decoded.allergies).toEqual(["dairy", "fish"]);
    expect(decoded.excludedIds).toEqual(["chicken", "potato"]);
    expect(decoded.pinnedIds).toEqual(["turkey_fillet"]);
    expect(decoded.qtyOverrides).toEqual({ turkey_fillet: 2, eggs: 1 });

    // Unknown/malicious values must be stripped safely
    const dirty = new URLSearchParams("ns=1&al=dairy,fake_allergy,<script>&ex=chicken,unknown_id&pn=milk,bad&q=chicken:99,bad:5,eggs:-1");
    const cleanDecoded = decodeChecklistUrlParams(dirty);
    expect(cleanDecoded.allergies).toEqual(["dairy"]);
    expect(cleanDecoded.excludedIds).toEqual(["chicken"]);
    expect(cleanDecoded.pinnedIds).toEqual(["milk"]);
    expect(cleanDecoded.qtyOverrides).toEqual({ chicken: 20 });

    // Rebuilt basket preserves allergy safety (no dairy or fish)
    const rebuilt = buildHolidayBasket({
      regionId: "sa",
      settlement: "city",
      budget: 5000,
      x5CharityDiscount: true,
      diet: {
        household: "family_kids",
        noSugar: decoded.noSugar,
        gentleDiet: decoded.gentleDiet,
        noOven: decoded.noOven,
        allergies: decoded.allergies,
      },
      excludedIds: decoded.excludedIds,
      pinnedIds: decoded.pinnedIds,
      qtyOverrides: decoded.qtyOverrides,
    });
    expect(rebuilt.items.some((i) => ["milk", "cheese", "sour_cream", "cottage_cheese", "herring", "baked_fish"].includes(i.id))).toBe(false);
    expect(rebuilt.items.some((i) => i.id === "chicken")).toBe(false);
    expect(rebuilt.items.some((i) => i.id === "sweets")).toBe(false);
  });

  it("computes suggestReplacements priceDeltaRub against full row cost when qty > 1", () => {
    const diet = { household: "family_kids" as const, gentleDiet: false, noSugar: false, noOven: false };
    const basket = buildHolidayBasket({
      regionId: "sa",
      settlement: "city",
      budget: 5000,
      x5CharityDiscount: true,
      diet,
      qtyOverrides: { chicken: 2 },
    });
    const chicken = basket.items.find((i) => i.id === "chicken");
    expect(chicken).toBeDefined();
    expect(chicken!.qty).toBe(2);
    const options = suggestReplacements("chicken", basket, diet);
    expect(options.length).toBeGreaterThan(0);
    const rowCost = chicken!.discountedPrice * chicken!.qty;
    for (const opt of options) {
      expect(opt.priceDeltaRub).toBe(opt.discountedPrice - rowCost);
    }
  });
});
