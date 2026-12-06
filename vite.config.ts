import { resolve } from "node:path";
import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  build: {
    target: "es2022",
    rollupOptions: {
      input: {
        index: resolve(__dirname, "index.html"),
        holiday: resolve(__dirname, "holiday.html"),
        room: resolve(__dirname, "room.html"),
        fund: resolve(__dirname, "fund.html"),
        learn: resolve(__dirname, "learn.html"),
        games: resolve(__dirname, "games.html"),
        deeds: resolve(__dirname, "deeds.html"),
        bathroom: resolve(__dirname, "bathroom.html"),
      },
    },
  },
});
