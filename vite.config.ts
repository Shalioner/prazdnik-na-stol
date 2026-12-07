import fs from "node:fs";
import { resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";

const isFundCoreOnly = process.env.VITE_FUNDCORE_ONLY === "1";

const FULL_INPUTS = {
  index: resolve(__dirname, "index.html"),
  holiday: resolve(__dirname, "holiday.html"),
  room: resolve(__dirname, "room.html"),
  fund: resolve(__dirname, "fund.html"),
  learn: resolve(__dirname, "learn.html"),
  games: resolve(__dirname, "games.html"),
  deeds: resolve(__dirname, "deeds.html"),
  bathroom: resolve(__dirname, "bathroom.html"),
};

const FUNDCORE_INPUTS = {
  index: resolve(__dirname, "index.html"),
  holiday: resolve(__dirname, "holiday.html"),
  fund: resolve(__dirname, "fund.html"),
};

function pruneStage2AssetsInFundCoreBuild(): Plugin {
  let outDirAbs = resolve(__dirname, "dist");
  return {
    name: "x5-fundcore-prune-stage2-assets",
    apply: "build",
    configResolved(config) {
      outDirAbs = resolve(config.root, config.build.outDir);
    },
    transformIndexHtml(html) {
      if (!isFundCoreOnly) return html;
      return html
        .replace(/<span\s+data-stage2-only="1">[\s\S]*?<\/span>/g, "")
        .replace(/<span\s+data-fundcore-only="1"\s+hidden>/g, "<span data-fundcore-only=\"1\">");
    },
    closeBundle() {
      if (!isFundCoreOnly) return;
      // Remove Stage-2 3D/game-only copied public assets from the FundCore build output only (never touches public/)
      const stage2RelPaths = [
        "assets/x5",
        "assets/games",
        "assets/iso",
        "assets/mascots",
        "draco",
      ];
      for (const rel of stage2RelPaths) {
        const target = resolve(outDirAbs, rel);
        if (fs.existsSync(target)) {
          fs.rmSync(target, { recursive: true, force: true });
        }
      }
    },
  };
}

export default defineConfig({
  base: "./",
  plugins: [pruneStage2AssetsInFundCoreBuild()],
  build: {
    target: "es2022",
    rollupOptions: {
      input: isFundCoreOnly ? FUNDCORE_INPUTS : FULL_INPUTS,
    },
  },
});
