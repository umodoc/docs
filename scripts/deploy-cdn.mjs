import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, delimiter, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const rootDir = fileURLToPath(new URL('../', import.meta.url))
const dryRun = process.argv.includes('--dry-run')
const extraBins = [
  process.env.PNPM_HOME && join(process.env.PNPM_HOME, 'bin'),
  process.env.PNPM_HOME,
  join(homedir(), 'Library/pnpm/bin'),
  join(homedir(), '.local/share/pnpm'),
  '/opt/homebrew/bin',
  '/usr/local/bin',
].filter(Boolean)
const execEnv = {
  ...process.env,
  PATH: [...extraBins, process.env.PATH].filter(Boolean).join(delimiter),
  NODE_OPTIONS: [process.env.NODE_OPTIONS, '--network-family-autoselection-attempt-timeout=5000']
    .filter(Boolean)
    .join(' '),
}

function createAssetsFilter(sourceDir) {
  const ignoreFile = join(sourceDir, '.assetsignore')
  const rules = existsSync(ignoreFile)
    ? readFileSync(ignoreFile, 'utf8')
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line && !line.startsWith('#'))
    : []

  const matchers = rules.map((rule) => {
    if (rule.startsWith('**/')) {
      const name = rule.slice(3)
      return (rel) => basename(rel) === name || rel.endsWith('/' + name)
    }
    if (rule.startsWith('/')) {
      const trimmed = rule.slice(1)
      if (trimmed.endsWith('/*')) {
        const prefix = trimmed.slice(0, -1)
        return (rel) => rel.startsWith(prefix) || rel === prefix.slice(0, -1)
      }
      return (rel) => rel === trimmed || rel.startsWith(trimmed + '/')
    }
    return (rel) => basename(rel) === rule || rel === rule
  })

  return (sourcePath) => {
    const rel = relative(sourceDir, sourcePath).split(sep).join('/')
    if (!rel) return true
    const name = basename(sourcePath)
    if (name === '.DS_Store' || name === '.assetsignore' || rel === '.cloudflare') return false
    return !matchers.some((fn) => fn(rel))
  }
}

const mod = await import(pathToFileURL(resolve(rootDir, 'cloudflare.config.ts')).href)
const raw = mod.default
const config = typeof raw === 'function' ? await raw({ mode: undefined, isPreview: false }) : await raw
const assetsDir = resolve(rootDir, 'public')

const outputRoot = join(rootDir, '.cloudflare/output')
const v1Dir = join(outputRoot, 'v1')
const workerDir = join(v1Dir, 'workers/default')
const bundleDir = join(workerDir, 'bundle')
const targetAssetsDir = join(workerDir, 'assets')

rmSync(outputRoot, { recursive: true, force: true })
mkdirSync(bundleDir, { recursive: true })

const settings = {}
if (config.accountId) settings.accountId = config.accountId
if (config.complianceRegion) settings.complianceRegion = config.complianceRegion
writeFileSync(
  join(v1Dir, 'config.json'),
  JSON.stringify({
    producer: { name: 'cf', version: '1.3.0' },
    ...(Object.keys(settings).length ? { settings } : {}),
    buildContext: { isPreview: false },
  }),
)

const { entrypoint, ...workerConfig } = config.worker
cpSync(resolve(rootDir, entrypoint), join(bundleDir, 'worker.mjs'))
writeFileSync(
  join(workerDir, 'worker.config.json'),
  JSON.stringify({
    ...workerConfig,
    manifest: { type: 'partial', mainModule: 'worker.mjs', modules: {} },
  }),
)
cpSync(assetsDir, targetAssetsDir, {
  recursive: true,
  dereference: true,
  filter: createAssetsFilter(assetsDir),
})

const bin = process.env.CF_BIN || 'cf'
const args = ['deploy', '--prebuilt', ...(dryRun ? ['--dry-run'] : [])]
const r = spawnSync(bin, args, { cwd: rootDir, env: execEnv, stdio: 'inherit' })
if (r.error) throw r.error
process.exitCode = r.status ?? 1
