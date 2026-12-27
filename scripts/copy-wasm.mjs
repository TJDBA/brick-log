import { copyFile, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = join(root, "node_modules/zxing-wasm/dist/reader/zxing_reader.wasm");
const destDir = join(root, "public/zxing");
const dest = join(destDir, "zxing_reader.wasm");

await mkdir(destDir, { recursive: true });
await copyFile(source, dest);
console.log("copied zxing_reader.wasm");
