import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const profiles = JSON.parse(
  await fs.readFile(path.join(root, "starters/profiles.json"), "utf8"),
);
// The suite ships the B2B dashboard by default. It replaces the admin bundle
// through medusa-config and is not a backend plugin. `dashboard: false`
// (CLI --native-admin) keeps the stock Medusa admin.
export const DASHBOARD = ["@mantajs/dashboard", "dashboard"];
const DASHBOARD_BUILD = "packages/dashboard/dist/app.mjs";
export async function createStarter(
  id,
  destination,
  {
    workspace = false,
    index = profiles.findIndex((p) => p.id === id),
    packs = null,
    backendPort: requestedBackendPort,
    frontPort: requestedFrontPort,
    dashboard = true,
  } = {},
) {
  const profile = profiles.find((p) => p.id === id);
  if (!profile) throw Error("Unknown starter: " + id);
  const dest = path.resolve(destination);
  try {
    await fs.access(dest);
    throw Error("Destination must not exist: " + dest);
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
  const plugins = [
    ["@mantajs/core", "core"],
    ...(profile.quotes
      ? [
          ["@b2b/bank-transfer", "bank-transfer"],
          ["@b2b/company-payment-options", "b2b-company-payment-options"],
          ["@mantajs/quotation", "quotation"],
          ["@mantajs/sales-proposals", "sales-proposals"],
        ]
      : []),
  ];
  const packages = dashboard ? [...plugins, DASHBOARD] : plugins;
  // Refuse before writing anything: no silent fallback to the native admin.
  for (const [name] of packages)
    if (packs && !packs[name])
      throw Error(
        "Missing built archive: " +
          name +
          (name === DASHBOARD[0]
            ? " (pass dashboard: false or --native-admin for the native admin)"
            : ""),
      );
  if (dashboard && !packs) {
    try {
      await fs.access(path.join(root, DASHBOARD_BUILD));
    } catch {
      throw Error(
        "@mantajs/dashboard is not built (" +
          DASHBOARD_BUILD +
          " missing): run npm run build -w @mantajs/dashboard, or generate with --native-admin",
      );
    }
  }
  await fs.mkdir(dest, { recursive: true });
  await fs.cp(path.join(root, "starters/shared/backend"), dest, {
    recursive: true,
  });
  await fs.writeFile(
    path.join(dest, "starter.json"),
    JSON.stringify(profile, null, 2),
  );
  await fs.cp(
    path.join(root, "starters/shared/storefront"),
    path.join(dest, "storefront"),
    { recursive: true },
  );
  await fs.cp(
    path.join(root, "apps/demo-storefront/public"),
    path.join(dest, "storefront/public"),
    { recursive: true },
  );
  // One shared storefront, ordinary source files in each generated distribution.
  for (const f of ["index.html", "tsconfig.json"])
    await fs.copyFile(
      path.join(root, "apps/demo-storefront", f),
      path.join(dest, "storefront", f),
    );
  await fs.cp(
    path.join(root, "apps/demo-storefront/src"),
    path.join(dest, "storefront/src"),
    { recursive: true },
  );
  await fs.copyFile(
    path.join(root, "starters/shared/storefront/vite-env.d.ts"),
    path.join(dest, "storefront/src/vite-env.d.ts"),
  );
  await fs.copyFile(
    path.join(root, "starters/shared/storefront/adapter.ts"),
    path.join(dest, "storefront/src/starter.ts"),
  );
  await fs.copyFile(
    path.join(root, "starters/shared/storefront/main.ts"),
    path.join(dest, "storefront/src/main.ts"),
  );
  const deps = {
    "@medusajs/cli": "2.23.1",
    "@medusajs/framework": "2.23.1",
    "@medusajs/medusa": "2.23.1",
    "@medusajs/draft-order": "2.23.1",
    "@medusajs/dashboard": "2.23.1",
    "@medusajs/admin-sdk": "2.23.1",
    "@medusajs/ui": "4.3.1",
    "@medusajs/icons": "2.23.1",
    react: "19.3.1",
    "react-dom": "19.3.1",
    "react-router-dom": "7.18.5",
    vite: "7.3.7",
    typescript: "6.0.3",
    tsx: "4.20.6",
  };
  // The dashboard config helper resolves the admin bundler from the project.
  if (dashboard) deps["@medusajs/admin-bundler"] = "2.23.1";
  await fs.mkdir(path.join(dest, "vendor"));
  for (const [name, dir] of packages) {
    if (packs) {
      const source = packs[name];
      await fs.copyFile(
        source,
        path.join(dest, "vendor", path.basename(source)),
      );
      deps[name] = "file:vendor/" + path.basename(source);
      continue;
    }
    const r = spawnSync(
      "npm",
      [
        "pack",
        "--json",
        "--ignore-scripts",
        "--pack-destination",
        path.join(dest, "vendor"),
      ],
      { cwd: path.join(root, "packages", dir), encoding: "utf8" },
    );
    if (r.status) throw Error(r.stderr);
    const [pack] = JSON.parse(r.stdout);
    if (
      name === DASHBOARD[0] &&
      !pack.files.some((f) => f.path === "dist/app.mjs")
    )
      throw Error(
        "@mantajs/dashboard archive has no dist/app.mjs: " + pack.filename,
      );
    deps[name] = "file:vendor/" + pack.filename;
  }
  const backendPort = requestedBackendPort ?? 9201 + index,
    frontPort = requestedFrontPort ?? 8301 + index;
  const adminOptions = "{disable:process.env.STARTER_ADMIN!=='true'}";
  await fs.writeFile(
    path.join(dest, "medusa-config.ts"),
    `import {defineConfig,loadEnv} from '@medusajs/framework/utils';${dashboard ? "import {withB2BDashboard} from '@mantajs/dashboard/config';" : ""}import {localHttpDemoCookies} from './src/lib/http-demo';loadEnv(process.env.NODE_ENV||'development',process.cwd());const db=new URL(process.env.DATABASE_URL!);if(!['127.0.0.1','localhost'].includes(db.hostname)||db.pathname!=='/b2b_starter_${id.replaceAll("-", "_")}')throw Error('Synthetic starter database required');module.exports=defineConfig({admin:${dashboard ? `withB2BDashboard(${adminOptions})` : adminOptions},projectConfig:{databaseUrl:db.toString(),cookieOptions:localHttpDemoCookies({enabled:process.env.STARTER_HTTP_DEMO==='true',databaseUrl:db,backendUrl:new URL('http://127.0.0.1:${backendPort}'),databaseName:'b2b_starter_${id.replaceAll("-", "_")}',argv:process.argv}),http:{storeCors:'http://127.0.0.1:${frontPort}',adminCors:'http://127.0.0.1:${backendPort}',authCors:'http://127.0.0.1:${frontPort}',jwtSecret:process.env.JWT_SECRET!,cookieSecret:process.env.COOKIE_SECRET!}},plugins:${JSON.stringify(plugins.map(([resolve]) => ({ resolve, options: {} })))}});\n`,
  );
  await fs.copyFile(
    path.join(root, "apps/core-demo/tsconfig.json"),
    path.join(dest, "tsconfig.json"),
  );
  await fs.writeFile(
    path.join(dest, "package.json"),
    JSON.stringify(
      {
        name: `b2b-starter-${id}`,
        version: "0.1.0",
        private: true,
        scripts: {
          migrate: "medusa db:migrate",
          seed: "medusa exec ./src/scripts/seed.ts",
          build: "medusa build",
          backend: `medusa develop --host 127.0.0.1 --port ${backendPort}`,
          storefront: `vite storefront --host 127.0.0.1 --port ${frontPort}`,
          test: "node test.mjs",
        },
        dependencies: deps,
        devDependencies: {
          esbuild: "0.28.2",
          "@swc/core": "1.16.22",
          "ts-node": "10.9.2",
        },
      },
      null,
      2,
    ),
  );
  await fs.copyFile(
    path.join(root, "starters/shared/test.mjs"),
    path.join(dest, "test.mjs"),
  );
  await fs.writeFile(
    path.join(dest, "storefront/vite.config.mjs"),
    `import {defineConfig} from 'vite';export default defineConfig({base:'/starters/${id}/',server:{strictPort:true,proxy:{'/starters/${id}/api':{target:'http://127.0.0.1:${backendPort}',changeOrigin:true,rewrite:p=>p.replace('/starters/${id}/api','')}}}});`,
  );
  const tsconfig = JSON.parse(
    await fs.readFile(path.join(dest, "tsconfig.json"), "utf8"),
  );
  tsconfig.compilerOptions ??= {};
  tsconfig.compilerOptions.strict = true;
  tsconfig.exclude = [...(tsconfig.exclude || []), "storefront"];
  await fs.writeFile(
    path.join(dest, "tsconfig.json"),
    JSON.stringify(tsconfig, null, 2),
  );
  let env = `DATABASE_URL=postgres://postgres@127.0.0.1:55592/b2b_starter_${id.replaceAll("-", "_")}\nJWT_SECRET=${randomBytes(32).toString("hex")}\nCOOKIE_SECRET=${randomBytes(32).toString("hex")}\nMEDUSA_DISABLE_TELEMETRY=true\n`;
  await fs.writeFile(path.join(dest, ".env"), env, { mode: 0o600 });
  await fs.writeFile(
    path.join(dest, ".env.example"),
    env.replace(
      /(JWT_SECRET|COOKIE_SECRET)=.+/g,
      "$1=replace-with-a-random-secret",
    ),
  );
  await fs.writeFile(
    path.join(dest, ".gitignore"),
    "node_modules/\n.env\n.demo.json\n.medusa/\nstorefront/dist/\n",
  );
  await fs.writeFile(
    path.join(dest, "README.md"),
    `# ${profile.title}\n\n${profile.description}\n\nNode >=22.22 et PostgreSQL16. Données synthétiques et paiement manuel uniquement. Adapter DATABASE_URL dans .env en conservant le nom de base. Créer cette base vide puis :\n\n\`\`\`sh\nnpm install\nnpm run migrate\nnpm run seed\nnpm run backend\n# autre terminal\nnpm run storefront\n\`\`\`\n\nStorefront http://127.0.0.1:${frontPort}/starters/${id}/. Backend http://127.0.0.1:${backendPort}. Exécuter BACKEND_URL=http://127.0.0.1:${backendPort} npm test pour les assertions de la recette. ${dashboard ? "STARTER_ADMIN=true construit et sert le dashboard B2B (@mantajs/dashboard, archive dans vendor/) à la place du dashboard natif ; les extensions Admin des plugins restent chargées. medusa-config le sélectionne par withB2BDashboard ; ce n’est pas un plugin backend." : "STARTER_ADMIN=true permet de construire et démarrer les extensions Admin natives existantes, sans fork de dashboard."} Pour relire le serveur compilé en HTTP local :\n\n\`\`\`sh\nSTARTER_ADMIN=true npm run build\ncp .env .demo.json starter.json .medusa/server/\ncd .medusa/server\nSTARTER_ADMIN=true STARTER_HTTP_DEMO=true node ../../node_modules/@medusajs/cli/cli.js start --host 127.0.0.1 --port ${backendPort}\n\`\`\`\n\nSTARTER_HTTP_DEMO autorise le cookie de session sur HTTP uniquement pour cette base synthétique et une écoute loopback explicite. Conserver les paramètres HTTPS natifs pour un déploiement réel. La référence du plugin se trouve dans node_modules/@mantajs/core/docs/index.md.\n\nAlice alice@example.test / AliceDemo!2026 ; Bob bob@example.test / BobDemo!2026 ; collègue colleague@example.test / ColleagueDemo!2026 ; marchand demo-admin@example.test / DemoAdmin!2026. Comptes de démonstration uniquement.\n\nLes sources src/lib/starter.ts portent les conventions d’accès de cette recette ; le Core porte les ressources Company. Les canaux ne sont pas des permissions. Les devis ne sont installés que dans le fournisseur professionnel. Aucune facture PDF ni invitation e-mail n’est livrée.\n`,
  );
  if (workspace)
    await fs.symlink(
      path.join(root, "node_modules"),
      path.join(dest, "node_modules"),
      "dir",
    );
  return { id, dir: dest, backendPort, frontPort, dashboard };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const flags = args.filter((a) => a.startsWith("--"));
  const [id, dest, extra] = args.filter((a) => !a.startsWith("--"));
  if (!id || !dest || extra || flags.some((f) => f !== "--native-admin"))
    throw Error(
      "Usage: node scripts/create-b2b-starter.mjs <profile> <new-directory> [--native-admin]",
    );
  console.log(
    await createStarter(id, dest, {
      dashboard: !flags.includes("--native-admin"),
    }),
  );
}
