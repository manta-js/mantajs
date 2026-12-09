// JSON is an untrusted boundary, including manifests read from merchant projects.
import fs from "node:fs"

export function record(value: unknown, label: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`${label} must be an object`)
  }
  return value as Record<string, unknown>
}

export function readJson(file: string): unknown {
  return JSON.parse(fs.readFileSync(file, "utf8")) as unknown
}

export function stringField(value: unknown, label: string): string {
  if (typeof value !== "string") throw new Error(`${label} must be a string`)
  return value
}

export function stringMap(value: unknown, label: string): Record<string, string> {
  if (value === undefined) return {}
  return Object.fromEntries(Object.entries(record(value, label)).map(([key, item]) =>
    [key, stringField(item, `${label}.${key}`)]))
}

export interface DashboardPackage {
  name: string
  version: string
  dependencies: Record<string, string>
  peerDependencies: Record<string, string>
  medusaDashboardFork?: unknown
}

export function dashboardPackage(value: unknown): DashboardPackage {
  const data = record(value, "package.json")
  return {
    name: stringField(data.name, "package.json.name"),
    version: stringField(data.version, "package.json.version"),
    dependencies: stringMap(data.dependencies, "dependencies"),
    peerDependencies: stringMap(data.peerDependencies, "peerDependencies"),
    medusaDashboardFork: data.medusaDashboardFork,
  }
}
