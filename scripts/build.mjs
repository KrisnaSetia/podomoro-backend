import { mkdirSync, writeFileSync } from "node:fs";
import { build } from "esbuild";

const commonOptions = {
  bundle: true,
  platform: "node",
  target: "node22",
  format: "esm",
  packages: "external",
  sourcemap: true,
};

await Promise.all([
  build({
    ...commonOptions,
    entryPoints: ["src/app.ts"],
    outfile: "dist/src/app.js",
  }),
  build({
    ...commonOptions,
    entryPoints: ["src/index.ts"],
    outfile: "dist/src/index.js",
  }),
]);

mkdirSync("dist", { recursive: true });
writeFileSync(
  "dist/package.json",
  JSON.stringify({ type: "module" }, null, 2) + "\n",
);
