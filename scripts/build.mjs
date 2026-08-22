#!/usr/bin/env node
/**
 * gamedev-harness-dashboard build script.
 *
 * Strategy: no network installs. Type-check/compile against the RUNNING dsh
 * runtime's own package tree (junction links), and borrow `typescript` from a
 * local pnpm store if present. The browser half is plain JS with the
 * `__ModuleLoader__.load(...)` wrapper already inline, so it is copied to
 * lib/client.js verbatim — no bundler required.
 *
 * Overrides:
 *   DSH_RUNTIME_NM   — node_modules of the running dsh (default ~/.dsh/profiles/node_modules)
 *   TSC_DIR          — directory containing typescript/lib/tsc.js (default: autoprobe)
 *   SKIP_TSC=1       — only refresh lib/client.js
 */
import { spawnSync } from 'node:child_process'
import {
  copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync,
  rmSync, symlinkSync,
} from 'node:fs'
import { homedir, platform } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const CHECK = process.argv.includes('--check')
const LINK = platform() === 'win32' ? 'junction' : 'dir'

function fail(message) {
  console.error('[build] ' + message)
  process.exit(1)
}

// ---------------------------------------------------------------- locate deps

function findRuntimeNodeModules() {
  const candidates = [
    process.env.DSH_RUNTIME_NM,
    join(homedir(), '.dsh', 'profiles', 'node_modules'),
  ].filter(Boolean)
  for (const candidate of candidates) {
    if (existsSync(join(candidate, '@deepseek-ai', 'cordis'))) return candidate
  }
  return undefined
}

function findTypescript() {
  const candidates = [process.env.TSC_DIR].filter(Boolean)
  const probeStores = [
    join(homedir(), '.dsh', 'profiles', 'web', 'node_modules', '.pnpm'),
    join(homedir(), '.dsh', 'profiles', 'node_modules', '.pnpm'),
    'E:/deepseek-harness-learn/plugins/dsh-vibe-ops/node_modules/.pnpm',
  ]
  for (const store of probeStores) {
    if (!existsSync(store)) continue
    for (const entry of readdirSync(store)) {
      if (entry.startsWith('typescript@')) candidates.push(join(store, entry, 'node_modules', 'typescript'))
    }
  }
  for (const candidate of candidates) {
    if (candidate && existsSync(join(candidate, 'lib', 'tsc.js'))) return candidate
  }
  return undefined
}

const RUNTIME_NM = findRuntimeNodeModules()
if (RUNTIME_NM === undefined) {
  fail('找不到 dsh 运行时 node_modules（设置 DSH_RUNTIME_NM，或默认 ~/.dsh/profiles/node_modules）')
}
console.log('[build] runtime node_modules: ' + RUNTIME_NM)

const TSC_DIR = findTypescript()
if (TSC_DIR === undefined) {
  fail('找不到 typescript（设置 TSC_DIR，或提供含 typescript@*/node_modules/typescript 的 pnpm store）')
}
console.log('[build] typescript: ' + TSC_DIR)

// ---------------------------------------------------------------- link deps

const NEEDED = [
  '@deepseek-ai/cordis',
  '@deepseek-ai/cosmokit',
  '@deepseek-ai/schemastery',
  '@deepseek-ai/dsh-tools',
  '@deepseek-ai/dsh-host-webserver',
  '@deepseek-ai/dsh-workspace',
  '@deepseek-ai/dsh-llm',
  '@deepseek-ai/dsh-session',
  '@types/node',
  '@standard-schema/spec',
]

function link(targetPkg, linkPath) {
  const target = join(RUNTIME_NM, targetPkg)
  if (!existsSync(target)) fail('运行时缺少 ' + targetPkg + '（' + target + '）')
  rmSync(linkPath, { recursive: true, force: true })
  mkdirSync(dirname(linkPath), { recursive: true })
  symlinkSync(resolve(target), resolve(linkPath), LINK)
  console.log('[build] link ' + targetPkg + ' → ' + target)
}

if (!CHECK) {
  console.log('[build] === linking build dependencies ===')
  mkdirSync(join(ROOT, 'node_modules'), { recursive: true })
  for (const pkg of NEEDED) link(pkg, join(ROOT, 'node_modules', pkg))
}

// The typescript link points at TSC_DIR (possibly not under RUNTIME_NM).
{
  const linkPath = join(ROOT, 'node_modules', 'typescript')
  rmSync(linkPath, { recursive: true, force: true })
  mkdirSync(dirname(linkPath), { recursive: true })
  symlinkSync(resolve(TSC_DIR), resolve(linkPath), LINK)
}

// ---------------------------------------------------------------- compile

if (!CHECK && process.env.SKIP_TSC !== '1') {
  console.log('[build] === compiling src/host → lib ===')
  const tsc = join(ROOT, 'node_modules', 'typescript', 'lib', 'tsc.js')
  const result = spawnSync(process.execPath, [tsc, '-p', join(ROOT, 'tsconfig.json')], {
    cwd: ROOT,
    stdio: 'inherit',
  })
  if (result.status !== 0) fail('tsc 编译失败（exit ' + result.status + '）')
}

// ---------------------------------------------------------------- client

{
  const source = join(ROOT, 'src', 'client', 'index.js')
  if (!existsSync(source)) fail('缺少 src/client/index.js')
  mkdirSync(join(ROOT, 'lib'), { recursive: true })
  copyFileSync(source, join(ROOT, 'lib', 'client.js'))
  console.log('[build] client: src/client/index.js → lib/client.js')
}

// ---------------------------------------------------------------- verify

const libIndex = join(ROOT, 'lib', 'index.js')
const libClient = join(ROOT, 'lib', 'client.js')
if (!existsSync(libIndex)) fail('构建产物缺失 lib/index.js（tsc 未产出？）')
if (!existsSync(libClient)) fail('构建产物缺失 lib/client.js')
const clientText = readFileSync(libClient, 'utf8')
if (!clientText.includes('__ModuleLoader__')) fail('lib/client.js 缺少 __ModuleLoader__ 特征——注入器会拒绝')
console.log('[build] ✓ lib/index.js + lib/client.js 就绪')
