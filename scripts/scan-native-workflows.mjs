import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const digest = (bytes) => crypto.createHash("sha256").update(bytes).digest("hex");
const unwrap = (node) => {
  while (ts.isParenthesizedExpression(node)) node = node.expression;
  if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.CommaToken)
    return unwrap(node.right);
  return node;
};

// Include nested native installations too; never follow workspace symlinks.
function nativePackages(modules, found = []) {
  if (!fs.existsSync(modules)) return found;
  for (const entry of fs.readdirSync(modules, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    if (entry.name.startsWith("@")) {
      for (const pkg of fs.readdirSync(path.join(modules, entry.name), { withFileTypes: true })) {
        if (!pkg.isDirectory()) continue;
        const dir = path.join(modules, entry.name, pkg.name);
        if (entry.name === "@medusajs") found.push(dir);
        nativePackages(path.join(dir, "node_modules"), found);
      }
    } else nativePackages(path.join(modules, entry.name, "node_modules"), found);
  }
  return found;
}

function javascriptFiles(dir, found = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules") continue;
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) javascriptFiles(file, found);
    else if (entry.isFile() && /\.(?:cjs|mjs|js)$/.test(entry.name)) found.push(file);
  }
  return found;
}

// Reviewed against exact installed bytes. These are not fixed native registrations.
const NON_RUNTIME_PLAYGROUND = {
  suffix: "@medusajs/workflows-sdk/dist/utils/_playground.js",
  sha256: "8552a2cbfd032c2fcfe661fc3e9384faf99ad45e249dc247a3253775b552f961",
  manifestSha256: "e67473458d97f90308e3f7dfed2abc245fc31d2b14237a2e721d887a401ab2d5",
  reason: "SDK test:run-only playground; absent from public exports and all installed JS imports",
};
const JOB_FACTORY = {
  suffix: "@medusajs/framework/dist/jobs/job-loader.js",
  sha256: "3b05a0a8bff446be8cb09be74cc21bb764c4bfb719b893e89a118c181352d2c4",
  reason: "Generic scheduled-job factory: workflow name is job-${config.name} from application configuration, not a fixed native registration. Application/plugin jobs retain their own HTTP policy.",
};

export function scanNativeWorkflows(repo) {
  const packages = [], files = [], unresolvedCalls = [], reviewedDynamicFactories = [], excludedNonRuntimeFiles = [], ids = new Set();
  for (const dir of nativePackages(path.join(repo, "node_modules")).sort()) {
    const manifestFile = path.join(dir, "package.json");
    const manifestBytes = fs.readFileSync(manifestFile);
    const manifest = JSON.parse(manifestBytes);
    packages.push({ name: manifest.name, version: manifest.version,
      path: path.relative(repo, dir), manifestSha256: digest(manifestBytes) });
    for (const file of javascriptFiles(dir).sort()) {
      const bytes = fs.readFileSync(file), text = bytes.toString("utf8");
      const record = { path: path.relative(repo, file), sha256: digest(bytes), workflowIds: [] };
      files.push(record);
      if (record.path.endsWith(NON_RUNTIME_PLAYGROUND.suffix) && record.sha256 === NON_RUNTIME_PLAYGROUND.sha256 && digest(manifestBytes) === NON_RUNTIME_PLAYGROUND.manifestSha256) {
        excludedNonRuntimeFiles.push({ ...record, reason: NON_RUNTIME_PLAYGROUND.reason });
        continue;
      }
      if (!text.includes("createWorkflow")) continue;
      const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
      const strings = new Map();
      const remember = (node) => {
        if (ts.isVariableDeclaration(node) && node.initializer && ts.isStringLiteralLike(node.initializer))
          strings.set(node.name.getText(source), node.initializer.text);
        if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isStringLiteralLike(node.right))
          strings.set(node.left.getText(source), node.right.text);
        ts.forEachChild(node, remember);
      };
      remember(source);
      const resolve = (node) => {
        node = unwrap(node);
        if (ts.isStringLiteralLike(node)) return node.text;
        return strings.get(node.getText(source));
      };
      const visit = (node) => {
        if (ts.isCallExpression(node)) {
          const callee = unwrap(node.expression);
          const name = ts.isPropertyAccessExpression(callee) ? callee.name.text : ts.isIdentifier(callee) ? callee.text : "";
          if (name === "createWorkflow") {
            let arg = node.arguments[0];
            if (arg && ts.isObjectLiteralExpression(arg)) {
              const prop = arg.properties.find((p) => ts.isPropertyAssignment(p) && p.name.getText(source) === "name");
              arg = prop?.initializer;
            }
            const id = arg && resolve(arg);
            if (id) { ids.add(id); record.workflowIds.push(id); }
            else {
              const site = { path: record.path, sha256: record.sha256,
                line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1,
                expression: node.expression.getText(source), argument: arg?.getText(source) ?? "<absent>" };
              if (record.path.endsWith(JOB_FACTORY.suffix) && record.sha256 === JOB_FACTORY.sha256 && site.argument === "workflowConfig")
                reviewedDynamicFactories.push({ ...site, reason: JOB_FACTORY.reason });
              else unresolvedCalls.push(site);
            }
          }
        }
        ts.forEachChild(node, visit);
      };
      visit(source);
    }
  }
  return { packages, files, ids: [...ids].sort(), unresolvedCalls, reviewedDynamicFactories, excludedNonRuntimeFiles };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const repo = fileURLToPath(new URL("..", import.meta.url));
  const result = scanNativeWorkflows(repo);
  const output = process.argv[2];
  if (output) fs.writeFileSync(output, JSON.stringify(result, null, 2) + "\n");
  console.log(JSON.stringify({ packages: result.packages.length, files: result.files.length,
    ids: result.ids.length, unresolvedCalls: result.unresolvedCalls }));
}
