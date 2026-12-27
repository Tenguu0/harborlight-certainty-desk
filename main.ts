// Race entry point: publish the bind-by-receipt record to /output.
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const src = join(here, "PREDICTED.json");
const outDir = existsSync("/output") ? "/output" : join(here, "output");
mkdirSync(outDir, { recursive: true });
copyFileSync(src, join(outDir, "PREDICTED.json"));
console.log(`PREDICTED.json copied to ${join(outDir, "PREDICTED.json")}`);
