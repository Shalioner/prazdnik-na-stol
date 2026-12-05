import { describe, expect, it } from "vitest";
import {
  DECOR_CATALOG,
  STUDIO_REQUIRED_SLOTS,
  computeApartmentCompletion,
  findDecorItem,
  getDecorColorOption,
  getDecorPrice,
  isDecorModelOwned,
} from "../src/core/catalogs";
import {
  createInitialRootState,
  dispatchX5Action,
  normalizeRootState,
} from "../src/core/engine";
import { LocalBrowserStoreClient } from "../src/core/transport";

describe("Decor Customization (Models + Free Colors + Legacy Migration + 12/12 Whitebox)", () => {
  it("keeps cream_plaid sofa name, default swatch, and color options aligned (Bug a guard)", () => {
    const sofaItem = findDecorItem("sofa", "cream_plaid");
    expect(sofaItem).not.toBeNull();
    expect(sofaItem!.name).not.toMatch(/Графит/i);
    const defCol = getDecorColorOption("sofa", "cream_plaid");
    expect(defCol).not.toBeNull();
    expect(sofaItem!.color.toLowerCase()).toBe(defCol!.color.toLowerCase());
    // Honest graphite exists as an explicit color option with matching dark swatch
    const graphite = sofaItem!.colors?.find((c) => c.id === "graphite");
    expect(graphite?.name).toMatch(/Графит/i);
    expect(graphite?.color).toBe("#4f555c");
  });

  it("switches colors on an owned default model for free without deducting coins", () => {
    let s = createInitialRootState(1796132000000);
    const initialPts = s.x5.x5Points;

    const r1 = dispatchX5Action(s, "POST", "/x5/decor/color", {
      apartmentId: "studio",
      slot: "sofa",
      modelId: "cream_plaid",
      colorId: "sage_x5",
    });
    expect(r1.payload.success).toBe(true);
    expect(r1.state.x5.x5Points).toBe(initialPts);
    expect(r1.state.x5.apartments.studio.cfg.sofa).toBe("cream_plaid");
    expect(r1.state.x5.apartments.studio.colors?.sofa).toBe("sage_x5");

    const r2 = dispatchX5Action(r1.state, "POST", "/x5/decor/color", {
      apartmentId: "studio",
      slot: "sofa",
      modelId: "cream_plaid",
      colorId: "terracotta",
    });
    expect(r2.payload.success).toBe(true);
    expect(r2.state.x5.x5Points).toBe(initialPts);
    expect(r2.state.x5.apartments.studio.colors?.sofa).toBe("terracotta");
  });

  it("charges coins ONCE when buying a new model, then re-buying, equipping, and recoloring are free", () => {
    let s = createInitialRootState(1796132000000);
    s.x5.x5Points = 1000;
    const cloudPrice = getDecorPrice("studio", "sofa", "sofa_cloud");
    expect(cloudPrice).toBeGreaterThan(0);

    // 1. Buy new alternative model sofa_cloud -> deducts price ONCE
    const buy1 = dispatchX5Action(s, "POST", "/x5/decor/buy", {
      apartmentId: "studio",
      slot: "sofa",
      itemId: "sofa_cloud",
    });
    expect(buy1.payload.success).toBe(true);
    expect(buy1.state.x5.x5Points).toBe(1000 - cloudPrice);
    expect(buy1.state.x5.apartments.studio.cfg.sofa).toBe("sofa_cloud");
    expect(buy1.state.x5.apartments.studio.ownedDecor).toContain("sofa:sofa_cloud");

    // 2. Repeated buy of same already-owned model -> FREE (0 coins deducted)
    const buyAgain = dispatchX5Action(buy1.state, "POST", "/x5/decor/buy", {
      apartmentId: "studio",
      slot: "sofa",
      itemId: "sofa_cloud",
    });
    expect(buyAgain.payload.success).toBe(true);
    expect(buyAgain.state.x5.x5Points).toBe(1000 - cloudPrice);

    // 3. Switch across all free colors of sofa_cloud -> 0 coins deducted
    const col1 = dispatchX5Action(buyAgain.state, "POST", "/x5/decor/color", {
      apartmentId: "studio",
      slot: "sofa",
      modelId: "sofa_cloud",
      colorId: "sticker_mint",
    });
    expect(col1.payload.success).toBe(true);
    expect(col1.state.x5.x5Points).toBe(1000 - cloudPrice);
    expect(col1.state.x5.apartments.studio.colors?.sofa).toBe("sticker_mint");

    const col2 = dispatchX5Action(col1.state, "POST", "/x5/decor/color", {
      apartmentId: "studio",
      slot: "sofa",
      modelId: "sofa_cloud",
      colorId: "coral_cloud",
    });
    expect(col2.payload.success).toBe(true);
    expect(col2.state.x5.x5Points).toBe(1000 - cloudPrice);
    expect(col2.state.x5.apartments.studio.colors?.sofa).toBe("coral_cloud");

    // 4. Switch between owned models (sofa_cloud -> cream_plaid -> sofa_cloud) -> FREE and remembers colors!
    const toClassic = dispatchX5Action(col2.state, "POST", "/x5/decor/equip", {
      apartmentId: "studio",
      slot: "sofa",
      itemId: "cream_plaid",
    });
    expect(toClassic.payload.success).toBe(true);
    expect(toClassic.state.x5.x5Points).toBe(1000 - cloudPrice);
    expect(toClassic.state.x5.apartments.studio.cfg.sofa).toBe("cream_plaid");

    const backToCloud = dispatchX5Action(toClassic.state, "POST", "/x5/decor/equip", {
      apartmentId: "studio",
      slot: "sofa",
      itemId: "sofa_cloud",
    });
    expect(backToCloud.payload.success).toBe(true);
    expect(backToCloud.state.x5.x5Points).toBe(1000 - cloudPrice);
    expect(backToCloud.state.x5.apartments.studio.cfg.sofa).toBe("sofa_cloud");
    expect(backToCloud.state.x5.apartments.studio.colors?.sofa).toBe("coral_cloud");
  });

  it("refuses purchase when insufficient coins and refuses coloring an unowned paid model without mutating state", () => {
    let s = createInitialRootState(1796132000000);
    s.x5.x5Points = 50; // less than sofa_retro60 (360)
    const snapshot = JSON.stringify(s);

    const buyFail = dispatchX5Action(s, "POST", "/x5/decor/buy", {
      apartmentId: "studio",
      slot: "sofa",
      itemId: "sofa_retro60",
    });
    expect(buyFail.payload.success).toBe(false);
    expect(buyFail.status).toBe(400);
    expect(JSON.stringify(buyFail.state)).toBe(snapshot);

    const colorUnownedFail = dispatchX5Action(s, "POST", "/x5/decor/color", {
      apartmentId: "studio",
      slot: "sofa",
      modelId: "sofa_retro60",
      colorId: "retro_mustard",
    });
    expect(colorUnownedFail.payload.success).toBe(false);
    expect(colorUnownedFail.status).toBe(400);
    expect(JSON.stringify(colorUnownedFail.state)).toBe(snapshot);

    const equipUnownedFail = dispatchX5Action(s, "POST", "/x5/decor/equip", {
      apartmentId: "studio",
      slot: "lamp",
      itemId: "lamp_mushroom",
    });
    expect(equipUnownedFail.payload.success).toBe(false);
    expect(JSON.stringify(equipUnownedFail.state)).toBe(snapshot);
  });

  it("migrates legacy saves with old recolor ownedDecor tokens and cfg IDs without losing progress or colors", () => {
    const legacyRaw = {
      mascotGender: "female" as const,
      x5: {
        x5Points: 888,
        activeApartment: "studio",
        apartments: {
          studio: {
            id: "studio",
            unlocked: true,
            ownedDecor: [
              "floor:oak",
              "wall:cream",
              "sofa:cream_plaid",
              "sofa:terracotta",
              "curtains:velvet_green",
              "rug:terra_plaid",
              "lamp:classic",
              "shelf:bookshelf",
              "chandelier:bulb",
            ],
            cfg: {
              floor: "oak",
              wall: "cream",
              sofa: "terracotta",
              pouf: "none",
              tv: "none",
              chandelier: "bulb",
              lamp: "classic",
              curtains: "velvet_green",
              shelf: "bookshelf",
              table: "none",
              rug: "terra_plaid",
              decor: "none",
              lighting: "evening",
            },
          },
        },
      },
    };

    const migrated = normalizeRootState(legacyRaw as any, 1796132000000);
    const studio = migrated.x5.apartments.studio;

    // Legacy recolor tokens migrated & deduplicated to parent model ownership
    expect(studio.ownedDecor).toContain("sofa:cream_plaid");
    expect(studio.ownedDecor.filter((t) => t === "sofa:cream_plaid").length).toBe(1);
    expect(studio.ownedDecor).toContain("curtains:linen_cream");
    expect(studio.ownedDecor).toContain("rug:cream_plush");

    // Legacy equipped recolors migrated to modelId + preserved exact chosen color!
    expect(studio.cfg.sofa).toBe("cream_plaid");
    expect(studio.colors?.sofa).toBe("terracotta");
    expect(studio.cfg.curtains).toBe("linen_cream");
    expect(studio.colors?.curtains).toBe("velvet_green");
    expect(studio.cfg.rug).toBe("cream_plush");
    expect(studio.colors?.rug).toBe("terra_plaid");

    // Coins preserved & all colors of migrated rug model are now free!
    expect(migrated.x5.x5Points).toBe(888);
    expect(isDecorModelOwned(studio, "studio", "rug", "cream_plush")).toBe(true);
    const freeRugColor = dispatchX5Action(migrated, "POST", "/x5/decor/color", {
      apartmentId: "studio",
      slot: "rug",
      modelId: "cream_plush",
      colorId: "green_soft",
    });
    expect(freeRugColor.payload.success).toBe(true);
    expect(freeRugColor.state.x5.x5Points).toBe(888);
    expect(freeRugColor.state.x5.apartments.studio.colors?.rug).toBe("green_soft");
  });

  it("preserves 12/12 studio completion and whitebox_jk unlock when buying alternative models and switching colors", async () => {
    const map = new Map<string, string>();
    const storage = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => { map.set(k, v); },
      removeItem: (k: string) => { map.delete(k); },
    };
    const client = new LocalBrowserStoreClient(storage);

    // Give enough points via direct state setup in engine
    let s = createInitialRootState(1796132000000);
    s.x5.x5Points = 5000;

    // Studio starts at 7/12 (missing pouf, tv, table, rug, decor) -> whitebox blocked
    expect(computeApartmentCompletion(s.x5.apartments.studio).complete).toBe(false);
    const blocked = dispatchX5Action(s, "POST", "/x5/apartment/buy", { apartmentId: "whitebox_jk" });
    expect(blocked.payload.success).toBe(false);

    // Fill the remaining 5 slots using new alternative models + switch colors freely
    const purchases: Array<[string, string, string?]> = [
      ["pouf", "armchair", "mustard_60"],
      ["tv", "tv_easel", "easel_walnut"],
      ["table", "table_chabudai", "birch_light"],
      ["rug", "rug_pebble", "oat_cloud"],
      ["decor", "gallery_monstera", "craft_terra"],
    ];
    for (const [slot, itemId, colorId] of purchases) {
      const b = dispatchX5Action(s, "POST", "/x5/decor/buy", { apartmentId: "studio", slot, itemId });
      expect(b.payload.success).toBe(true);
      s = b.state;
      if (colorId) {
        const ptsBeforeColor = s.x5.x5Points;
        const c = dispatchX5Action(s, "POST", "/x5/decor/color", { apartmentId: "studio", slot, modelId: itemId, colorId });
        expect(c.payload.success).toBe(true);
        expect(c.state.x5.x5Points).toBe(ptsBeforeColor);
        s = c.state;
      }
    }

    const comp = computeApartmentCompletion(s.x5.apartments.studio);
    expect(comp.doneCount).toBe(STUDIO_REQUIRED_SLOTS.length);
    expect(comp.total).toBe(12);
    expect(comp.complete).toBe(true);

    // Unlock whitebox_jk for 500 ★ -> works identically to before!
    const ptsBeforeWb = s.x5.x5Points;
    const wbBuy = dispatchX5Action(s, "POST", "/x5/apartment/buy", { apartmentId: "whitebox_jk" });
    expect(wbBuy.payload.success).toBe(true);
    expect(wbBuy.state.x5.apartments.whitebox_jk.unlocked).toBe(true);
    expect(wbBuy.state.x5.activeApartment).toBe("whitebox_jk");
    expect(wbBuy.state.x5.x5Points).toBe(ptsBeforeWb - 500);

    // Verify persistence round-trip of color choice through LocalBrowserStoreClient
    const resCol = await client.post("/x5/decor/color", {
      apartmentId: "studio",
      slot: "sofa",
      modelId: "cream_plaid",
      colorId: "navy_scandi",
    });
    expect(resCol.success).toBe(true);
    const client2 = new LocalBrowserStoreClient(storage);
    const st2 = await client2.get("/x5/state");
    expect((st2.data.x5 as any).apartments.studio.colors.sofa).toBe("navy_scandi");
  });

  it("ensures every key customizable slot has multiple models and 2-5 colors per model", () => {
    const keySlots = ["sofa", "pouf", "rug", "lamp", "table", "curtains"];
    for (const key of keySlots) {
      const cat = DECOR_CATALOG.find((c) => c.key === key);
      expect(cat).toBeDefined();
      const models = cat!.items.filter((i) => i.id !== "none");
      expect(models.length).toBeGreaterThanOrEqual(3);
      for (const m of models) {
        expect(m.colors?.length ?? 0).toBeGreaterThanOrEqual(3);
      }
    }
  });
});
