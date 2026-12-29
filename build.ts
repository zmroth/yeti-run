// Builds the version that needs no server, for GitHub Pages: bun build.ts
import { cp, rm } from "node:fs/promises";

export async function buildSite(outdir = "dist", broker = "wss://0.peerjs.com") {
  await rm(outdir, { recursive: true, force: true });
  const built = await Bun.build({
    entrypoints: [`${import.meta.dir}/public/index.html`], outdir, minify: true,
    define: { ONLINE: "true", BROKER: JSON.stringify(broker) },
  });
  await cp(`${import.meta.dir}/docs/gameplay.png`, `${outdir}/gameplay.png`); // the picture shown when someone shares the link
  return built.outputs.map((o) => o.path);
}

if (import.meta.main) console.log((await buildSite()).join("\n"));
