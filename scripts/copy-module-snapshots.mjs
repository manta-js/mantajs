import { readdir, mkdir, copyFile } from "node:fs/promises";
import { join } from "node:path";

// Medusa's plugin compiler emits code; canonical ORM snapshots are build assets.
const root = process.cwd();
const modules = join(root, "src/modules");
for (const entry of await readdir(modules, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  const source = join(modules, entry.name, "migrations");
  let files;
  try {
    files = await readdir(source);
  } catch (error) {
    if (error.code === "ENOENT") continue;
    throw error;
  }
  const target = join(
    root,
    ".medusa/server/src/modules",
    entry.name,
    "migrations",
  );
  for (const name of files.filter((name) =>
    /^\.snapshot.*\.json$/.test(name),
  )) {
    await mkdir(target, { recursive: true });
    await copyFile(join(source, name), join(target, name));
  }
}
