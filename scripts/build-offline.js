import { Glob } from "bun";
import { join } from "node:path";

const PUBLIC = join(import.meta.dir, "../public");
const WORKER = join(import.meta.dir, "offline-worker.js");

const files = [...new Glob("**/*.{html,css,js,svg,webp,png,woff2,webmanifest}").scanSync(PUBLIC)]
  .filter((file) => file !== "sw.js")
  .sort();
const hash = new Bun.CryptoHasher("sha256");
for (const file of files) hash.update(file).update(await Bun.file(join(PUBLIC, file)).bytes());
const worker = await Bun.file(WORKER).text();
hash.update(worker);

const version = `charadas-${hash.digest("hex").slice(0, 12)}`;
const urls = files.map((file) => (file === "index.html" ? "./" : file));
await Bun.write(
  join(PUBLIC, "sw.js"),
  `const VERSION = ${JSON.stringify(version)};\nconst FILES = ${JSON.stringify(urls)};\n\n${worker}`,
);
console.log(`${version}: ${files.length} files`);
