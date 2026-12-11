import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

type Metadata = { permissions?: string[]; requireAll?: boolean };
const name = (node: ts.PropertyName | undefined) => node && (ts.isIdentifier(node) || ts.isStringLiteral(node)) ? node.text : undefined;
const props = (node: ts.ObjectLiteralExpression) => new Map(node.properties.filter(ts.isPropertyAssignment).map(property => [name(property.name), property.initializer]));

/** Native route permissions also live on router parents, not in lazy page exports.
 * Read the declarative route tree without importing any browser module.
 */
export function readNativeRoutePermissions(dashboardRoot: string, routes: string[]): Map<string, Metadata> {
  const file = path.join(dashboardRoot, "src/dashboard-app/routes/get-route.map.tsx");
  const source = ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const result = new Map<string, Metadata>();
  const wanted = new Set(routes);
  function metadata(node: ts.Expression | undefined): Metadata {
    if (!node || !ts.isObjectLiteralExpression(node)) return {};
    const fields = props(node), permissions = fields.get("permissions");
    if (!permissions) return {};
    const values = ts.isStringLiteral(permissions) ? [permissions.text]
      : ts.isArrayLiteralExpression(permissions) ? permissions.elements.map(value => {
        if (!ts.isStringLiteral(value)) throw Error(`Review non-literal native route permissions in ${file}`);
        return value.text;
      }) : undefined;
    if (!values) throw Error(`Review non-literal native route permissions in ${file}`);
    const requireAll = fields.get("requireAll");
    if (requireAll && ![ts.SyntaxKind.TrueKeyword, ts.SyntaxKind.FalseKeyword].includes(requireAll.kind)) throw Error("Review native route permission semantics");
    return { permissions: values, requireAll: requireAll?.kind !== ts.SyntaxKind.FalseKeyword };
  }
  function imports(node: ts.Node): string[] {
    const paths: string[] = [];
    function walk(current: ts.Node) {
      if (ts.isCallExpression(current) && current.expression.kind === ts.SyntaxKind.ImportKeyword && current.arguments.length === 1 && ts.isStringLiteral(current.arguments[0])) {
        const spec = current.arguments[0].text;
        if (spec.startsWith("../../routes/")) paths.push(spec.slice("../../routes/".length).replace(/\.(?:tsx?|jsx?)$/, ""));
      }
      ts.forEachChild(current, walk);
    }
    walk(node);
    return paths;
  }
  // Async lazy routes can return their own handle after importing a page. Its
  // requirements guard that page and must also flow to its nested forms.
  function lazyMetadata(node: ts.Expression | undefined): Metadata {
    if (!node || (!ts.isArrowFunction(node) && !ts.isFunctionExpression(node))) return {};
    const returned: Metadata[] = [];
    function expression(value: ts.Expression | undefined) {
      if (!value) return;
      if (ts.isParenthesizedExpression(value) || ts.isAsExpression(value) || ts.isSatisfiesExpression(value)) return expression(value.expression);
      if (ts.isObjectLiteralExpression(value)) returned.push(metadata(props(value).get("handle")));
      else if (ts.isConditionalExpression(value)) { expression(value.whenTrue); expression(value.whenFalse); }
    }
    function statement(current: ts.Node) {
      // Breadcrumb callbacks and other nested functions are not route returns.
      if (ts.isFunctionLike(current)) return;
      if (ts.isReturnStatement(current)) { expression(current.expression); return; }
      ts.forEachChild(current, statement);
    }
    if (ts.isBlock(node.body)) statement(node.body);
    else expression(node.body);
    if (!returned.length) return {};
    if (returned.some(value => JSON.stringify(value) !== JSON.stringify(returned[0]))) throw Error("Review conditional native lazy route permission semantics");
    return returned[0];
  }
  function walk(node: ts.Node, inherited: Metadata = {}) {
    if (ts.isObjectLiteralExpression(node)) {
      const fields = props(node);
      if (fields.has("path") && (fields.has("children") || fields.has("lazy") || fields.has("element"))) {
        if (!imports(node).some(route => wanted.has(route))) return;
        const routeMetadata = metadata(fields.get("handle"));
        const returnedMetadata = lazyMetadata(fields.get("lazy"));
        if (routeMetadata.requireAll === false && returnedMetadata.permissions?.length) throw Error("Native route any-permission handle requires a composed guard");
        if (returnedMetadata.requireAll === false && routeMetadata.permissions?.length) throw Error("Native lazy any-permission handle requires a composed guard");
        const own: Metadata = {
          permissions: [...new Set([...(routeMetadata.permissions ?? []), ...(returnedMetadata.permissions ?? [])])],
          requireAll: returnedMetadata.requireAll ?? routeMetadata.requireAll,
        };
        if (own.requireAll === false && inherited.permissions?.length) throw Error("Nested native any-permission route requires a composed guard");
        const combined = { permissions: [...new Set([...(inherited.permissions ?? []), ...(own.permissions ?? [])])], requireAll: own.requireAll ?? inherited.requireAll ?? true };
        const lazy = fields.get("lazy");
        if (lazy) for (const route of imports(lazy).filter(route => wanted.has(route))) {
          if (result.has(route)) throw Error(`Duplicate native route metadata for ${route}`);
          result.set(route, combined.permissions.length ? combined : {});
        }
        const children = fields.get("children");
        if (children) walk(children, combined);
        return;
      }
    }
    ts.forEachChild(node, child => walk(child, inherited));
  }
  walk(source);
  return result;
}
