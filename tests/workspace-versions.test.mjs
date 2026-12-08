import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const root = fileURLToPath(new URL('../', import.meta.url));
const json = file => JSON.parse(readFileSync(file, 'utf8'));
const semver = createRequire(new URL('../packages/dashboard/package.json', import.meta.url))('semver');
test('all local workspace dependency and peer ranges accept the actual candidate versions and match the lock', () => {
  const manifests = ['apps', 'packages'].flatMap(base => readdirSync(path.join(root, base), { withFileTypes: true }).filter(x => x.isDirectory()).map(x => ({ folder: `${base}/${x.name}`, value: json(path.join(root, base, x.name, 'package.json')) })));
  const versions = new Map(manifests.map(({ value }) => [value.name, value.version]));
  const lock = json(path.join(root, 'package-lock.json'));
  for (const { folder, value } of manifests) {
    assert.equal(lock.packages[folder].version, value.version, folder);
    for (const kind of ['dependencies', 'devDependencies', 'peerDependencies']) for (const [name, range] of Object.entries(value[kind] ?? {})) {
      if (!versions.has(name)) continue;
      assert.ok(semver.satisfies(versions.get(name), range, { includePrerelease: true }), `${value.name} ${kind} ${name}@${range} rejects workspace ${versions.get(name)}`);
      assert.equal(lock.packages[folder][kind]?.[name], range, `${folder}: locked ${kind} ${name}`);
    }
  }
});
