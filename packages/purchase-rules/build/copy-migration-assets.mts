import { cp, mkdir, readdir } from "node:fs/promises";
import { join } from "node:path";
const source = "src/modules";
const target = ".medusa/server/src/modules";
async function copyAssets(path: string) {
  for (const entry of await readdir(join(source, path), {
    withFileTypes: true,
  })) {
    const relative = join(path, entry.name);
    if (entry.isDirectory()) await copyAssets(relative);
    else if (entry.name.endsWith(".json") || entry.name.endsWith(".sql")) {
      await mkdir(join(target, path), { recursive: true });
      await cp(join(source, relative), join(target, relative));
    }
  }
}
await copyAssets("");
