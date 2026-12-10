const path = require("node:path")
const { spawn } = require("node:child_process")
const { existsSync } = require("node:fs")

function launchConfiguration(command, env = process.env, fileValues = {}) {
  if (!["start", "develop"].includes(command))
    throw new Error("Usage: node scripts/start-medusa.cjs start|develop")
  const values = { ...fileValues, ...env }
  values.NODE_ENV ||= command === "start" ? "production" : "development"
  const port = Number(values.PORT || 9000)
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error("PORT must be an integer between 1 and 65535")
  const args = [command, "--port", String(port)]
  if (values.MEDUSA_BIND_HOST) {
    if (!/^[a-zA-Z0-9:][a-zA-Z0-9:._-]{0,252}$/.test(values.MEDUSA_BIND_HOST))
      throw new Error("MEDUSA_BIND_HOST must be a hostname or IP address")
    args.push("--host", values.MEDUSA_BIND_HOST)
  }
  const backend = path.resolve(__dirname, "..")
  return {
    args,
    env: values,
    cwd: command === "start" ? path.join(backend, ".medusa/server") : backend,
  }
}

function main(args = process.argv.slice(2)) {
  if (args.length !== 1)
    throw new Error("Usage: node scripts/start-medusa.cjs start|develop")
  const backend = path.resolve(__dirname, "..")
  const { loadEnv } = require("@medusajs/framework/utils")
  loadEnv(process.env.NODE_ENV || (args[0] === "start" ? "production" : "development"), backend)
  const config = launchConfiguration(args[0], process.env)
  if (args[0] === "start" && !existsSync(path.join(config.cwd, "medusa-config.js")))
    throw new Error("Build the backend with pnpm build before pnpm start")
  const cli = require.resolve("@medusajs/cli/cli.js")
  const child = spawn(process.execPath, [cli, ...config.args], {
    cwd: config.cwd,
    env: config.env,
    stdio: "inherit",
  })
  for (const signal of ["SIGINT", "SIGTERM"])
    process.on(signal, () => child.kill(signal))
  child.on("error", error => { console.error(error.message); process.exitCode = 1 })
  child.on("exit", (code, signal) => {
    process.exitCode = code ?? (signal === "SIGINT" ? 130 : 143)
  })
}

module.exports = { launchConfiguration }
if (require.main === module) main()
