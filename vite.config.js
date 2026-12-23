import fs from "node:fs";
import path from "node:path";
import { defineConfig } from "vite";

const GAME_FILES = [
  "src/data/01-card-db-header.js",
  "src/js/01-state-and-rules.js",
  "src/js/02-sets-bt03-bt11.js",
  "src/js/03-deck-builder-banlist.js",
  "src/js/04-collection-gacha-lobby.js",
  "src/js/05-auth-cloud-sync.js",
  "src/js/06-realtime-net.js",
  "src/js/07-profile-bt11-abilities.js",
  "src/js/08-ux-audio-effects.js",
  "src/js/09-multiplayer-rooms-modes.js",
  "src/js/10-bot-ai-and-patches.js",
  "src/js/11-engine-core-loop.js"
];

function buildGameBundle(rootDir) {
  return GAME_FILES.map((rel) => {
    const abs = path.resolve(rootDir, rel);
    return `/* === ${rel} === */\n` + fs.readFileSync(abs, "utf8");
  }).join("\n\n");
}

function classicGameBundlePlugin() {
  let rootDir = process.cwd();
  return {
    name: "classic-game-bundle",
    configResolved(config) {
      rootDir = config.root;
    },
    configureServer(server) {
      server.middlewares.use("/game-bundle.js", (_req, res) => {
        res.statusCode = 200;
        res.setHeader("Content-Type", "application/javascript; charset=utf-8");
        res.setHeader("Cache-Control", "no-store");
        res.end(buildGameBundle(rootDir));
      });
      server.middlewares.use("/storage-guard.js", (_req, res) => {
        res.statusCode = 200;
        res.setHeader("Content-Type", "application/javascript; charset=utf-8");
        res.setHeader("Cache-Control", "no-store");
        res.end(fs.readFileSync(path.resolve(rootDir, "src/js/00-storage-guard.js"), "utf8"));
      });
    },
    generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: "assets/storage-guard.js",
        source: fs.readFileSync(path.resolve(rootDir, "src/js/00-storage-guard.js"), "utf8")
      });
      this.emitFile({
        type: "asset",
        fileName: "assets/game-bundle.js",
        source: buildGameBundle(rootDir)
      });
    },
    transformIndexHtml: {
      order: "post",
      handler(html, ctx) {
        if (!ctx.bundle) return html;
        return html
          .replace('src="/storage-guard.js"', 'src="./assets/storage-guard.js"')
          .replace('src="/game-bundle.js"', 'src="./assets/game-bundle.js"');
      }
    }
  };
}

export default defineConfig({
  base: "./",
  plugins: [classicGameBundlePlugin()],
  build: {
    outDir: "dist",
    emptyOutDir: true
  }
});
