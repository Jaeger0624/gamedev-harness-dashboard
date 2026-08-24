/**
 * gamedev-harness-dashboard — harness reader.
 *
 * Read-only accessors over the global gamedev-harness skeleton
 * (default ~/.gamedev-harness, override with the GAMEDEV_HARNESS_DIR env var).
 * Every function returns plain JSON-safe data; nothing in this module writes.
 *
 * Layout contract (see $HARNESS/HARNESS.md and the repo AGENTS.md):
 *   atoms/skills/*.md           技能原子（候选/正式、挂原语、演化决策史）
 *   atoms/metrics/_genre-affinity.json  品类亲和度矩阵
 *   verdicts/*.md               设计判据（内容/适用/反面/有效性记录）
 *   packs/<genre>/PACK.md       品类技能包
 *   pipelines/*.md              白盒流水线
 *   projects/<name>/project-profile.json  项目画像（原子覆盖配置）
 *   memory/narrative-chain/_MAIN.md   全局叙事链（框架/读书/跨项目；分层 2026-08-23）
 *   <项目目录>/narrative-chain.md    项目叙事链（项目私有决策史）
 */

import { existsSync } from 'node:fs'
import { readdir, readFile, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

export const HARNESS_ENV = 'GAMEDEV_HARNESS_DIR'

/** Resolve the global harness root (env override → ~/.gamedev-harness). */
export function harnessRoot(): string {
  return process.env[HARNESS_ENV] ?? join(homedir(), '.gamedev-harness')
}

// ------------------------------------------------------------------ shapes

export interface SkillAtom {
  id: string
  title: string
  primitive: string
  status: string
  oneLiner: string
  history: string[]
  content: string
}

export interface GenreAffinity {
  core_atoms: string[]
  divergent_atoms: string[]
  dormant_atoms: string[]
  constraints: string[]
  notes?: string
}

export interface EffectivenessRow {
  date: string
  project: string
  result: string
  note: string
}

export interface Verdict {
  id: string
  title: string
  content: string
  applies: string
  counter: string
  effectiveness: EffectivenessRow[]
}

export interface ProjectProfile {
  project: string
  genre?: string
  /** 项目角色：game=游戏设计项目 / toolkit=工具·框架开发项目。 */
  role?: 'game' | 'toolkit'
  /** 项目工作目录（接入时记录，用于健康度扫描）。 */
  dir?: string
  activatedAt?: string
  overrides?: {
    core_atoms_add?: string[]
    core_atoms_remove?: string[]
    divergent_atoms_add?: string[]
    divergent_atoms_remove?: string[]
    notes?: string
  }
}

/** 一个已接入项目的动态健康度（持续关注视图）。 */
export interface ProjectHealth {
  runs: number
  latestRun: string | null
  latestRunDate: string | null
  stages: string[]
  missingStages: string[]
  writebackWarn: string | null
}

export interface ProjectEntry {
  project: string
  profile: ProjectProfile | null
  error?: string
  health: ProjectHealth | null
}

export interface PackEntry {
  id: string
  name: string
}

export interface SkeletonBlock {
  id: string
  files: number
  growing: boolean
}

export interface NarrativeEntry {
  date: string
  title: string
  lines: string[]
}

export interface FailResult {
  ok: false
  root: string
  error: string
}

export interface StatusResult {
  ok: true
  root: string
  counts: {
    primitives: number
    skills: number
    verdicts: number
    packs: number
    pipelines: number
    projects: number
    decisions: number
    skeletonBlocks: number
    narrativeEntries: number
  }
  recentUpdates: Array<{ path: string; name: string; updatedAt: string }>
  projects: Array<{ name: string; genre: string; latestRun: string | null; warn: string | null }>
  skeletonBlocks: string[]
  narrative: Array<{ date: string; title: string; summary: string }>
}

export interface ProjectsResult {
  ok: true
  root: string
  projects: ProjectEntry[]
  packs: PackEntry[]
  skeleton: SkeletonBlock[]
  narrativeLastDate: string | null
}

/** 原子方向信号（atoms/metrics/_INDEX.json）：下次从哪出发 / 哪条路不要再走。 */
export interface DirectionSignal {
  direction: string
  constraints: string[]
  last_pivot: string
}

export interface AtomsResult {
  ok: true
  root: string
  primitives: Array<{ id: string; title: string }>
  skills: SkillAtom[]
  affinity: Record<string, GenreAffinity>
  /** 方向信号：metrics/_INDEX.json，按原子 slug 索引（缺省字段为空串/空数组，保持无损 JSON）。 */
  metrics: Record<string, DirectionSignal>
  /** 原子使用计数：该原子在多少个 run 中被记录使用（05-review 表 + 叙事链明细），按 slug 索引。 */
  usage: Record<string, number>
}

export interface VerdictsResult {
  ok: true
  root: string
  verdicts: Verdict[]
}

export interface ProjectsResult {
  ok: true
  root: string
  projects: ProjectEntry[]
}

export interface NarrativeResult {
  ok: true
  root: string
  count: number
  entries: NarrativeEntry[]
}

// ------------------------------------------------------------------ helpers

const SKIP = new Set(['_INDEX.md', '_FORMAT.md', 'GOVERNANCE.md', '_TEMPLATE.md'])

function guardRoot(root: string): FailResult | null {
  if (!existsSync(root)) return { ok: false, root, error: 'harness 根目录不存在: ' + root }
  return null
}

async function listDir(dir: string): Promise<string[]> {
  try {
    return (await readdir(dir, { withFileTypes: true })).map(d => d.name).sort()
  } catch {
    return []
  }
}

/** Markdown file names in a directory, skipping index/format/governance files. */
async function listMdFiles(dir: string): Promise<string[]> {
  const names = await listDir(dir)
  return names.filter(name => name.endsWith('.md') && !SKIP.has(name))
}

async function readText(file: string): Promise<string | null> {
  try {
    return await readFile(file, 'utf8')
  } catch {
    return null
  }
}

async function readJson<T>(file: string): Promise<T | null> {
  const text = await readText(file)
  if (text === null) return null
  try {
    return JSON.parse(text) as T
  } catch {
    return null
  }
}

async function mtimeMs(file: string): Promise<number> {
  try {
    return (await stat(file)).mtimeMs
  } catch {
    return 0
  }
}

// ------------------------------------------------------------------ parsing

function parseSkill(name: string, content: string): SkillAtom {
  const id = name.replace(/\.md$/, '')
  const titleLine = content.split(/\r?\n/).find(line => line.startsWith('# ')) ?? ('# ' + id)
  const title = titleLine.replace(/^#\s*/, '').trim()
  const statusMatch = title.match(/\[(候选|正式)\]/)
  const primitiveMatch = content.match(/\*\*挂原语\*\*[：:]\s*(.+)/)
  const oneLinerMatch = content.match(/\*\*一句话\*\*[：:]\s*(.+)/)
  const history: string[] = []
  const marker = '**演化决策史**'
  const markerIndex = content.indexOf(marker)
  if (markerIndex >= 0) {
    for (const line of content.slice(markerIndex + marker.length).split(/\r?\n/).slice(1)) {
      const trimmed = line.trim()
      if (trimmed === '') continue
      if (trimmed.startsWith('**') || trimmed.startsWith('#')) break
      history.push(trimmed.replace(/^[-*]\s*/, ''))
    }
  }
  return {
    id,
    title,
    primitive: primitiveMatch?.[1]?.trim() ?? '',
    status: statusMatch?.[1] ?? '未知',
    oneLiner: oneLinerMatch?.[1]?.trim() ?? '',
    history,
    content,
  }
}

function parseVerdict(name: string, content: string): Verdict {
  const id = name.replace(/\.md$/, '')
  const title = content.split(/\r?\n/).find(line => line.startsWith('# '))?.replace(/^#\s*/, '').trim() ?? id

  /** Grab a `**字段**：` block up to the next bold field or the end. */
  const grab = (marker: string): string => {
    const index = content.indexOf(marker)
    if (index < 0) return ''
    const rest = content.slice(index + marker.length)
    const end = rest.search(/\*\*[^：:]*[：:]/)
    const block = end < 0 ? rest : rest.slice(0, end)
    return block.split(/\r?\n/).map(line => line.trim()).filter(Boolean).join(' ')
  }

  const effectiveness: EffectivenessRow[] = []
  const marker = '**有效性记录**'
  const markerIndex = content.indexOf(marker)
  if (markerIndex >= 0) {
    for (const line of content.slice(markerIndex + marker.length).split(/\r?\n/)) {
      const trimmed = line.trim()
      if (!trimmed.startsWith('|')) continue
      const cells = trimmed.split('|').map(cell => cell.trim())
      cells.shift()
      cells.pop()
      if (cells.length < 4) continue
      if (cells.some(cell => /^-+$/.test(cell))) continue
      if (cells[0] === '日期') continue
      effectiveness.push({
        date: cells[0],
        project: cells[1],
        result: cells[2],
        note: cells.slice(3).join(' '),
      })
    }
  }

  return {
    id,
    title,
    content: grab('**内容**'),
    applies: grab('**适用**'),
    counter: grab('**反面**'),
    effectiveness,
  }
}

function parseNarrative(text: string): NarrativeEntry[] {
  const entries: NarrativeEntry[] = []
  let current: NarrativeEntry | null = null
  let inFence = false
  for (const raw of text.split(/\r?\n/)) {
    if (raw.trimStart().startsWith('```')) {
      inFence = !inFence
      continue
    }
    if (!inFence && raw.startsWith('## ')) {
      if (current !== null) entries.push(current)
      const header = raw.slice(3).trim()
      const date = header.split(/\s+/)[0] ?? ''
      current = { date, title: header, lines: [] }
      continue
    }
    if (current !== null) current.lines.push(raw)
  }
  if (current !== null) entries.push(current)
  return entries
}

// ------------------------------------------------------------------ readers

/** 骨架统计：各目录数量、最近更新、活跃项目、叙事链最近 3 条。 */
export async function readStatus(): Promise<StatusResult | FailResult> {
  const root = harnessRoot()
  const guard = guardRoot(root)
  if (guard !== null) return guard

  const atomsDir = join(root, 'atoms')
  const skillsDir = join(atomsDir, 'skills')
  const packsDir = join(root, 'packs')
  const projectsDir = join(root, 'projects')
  const skeletonDir = join(root, 'skeleton')

  const [primitives, skills, verdicts, pipelines, packNames, projectNames, decisionFiles, skeletonBlocks] = await Promise.all([
    listMdFiles(atomsDir),
    listMdFiles(skillsDir),
    listMdFiles(join(root, 'verdicts')),
    listMdFiles(join(root, 'pipelines')),
    listDir(packsDir).then(names => names.filter(name => !name.startsWith('_'))),
    listDir(projectsDir).then(names => names.filter(name => !name.startsWith('_'))),
    listMdFiles(join(root, 'decisions')),
    listDir(skeletonDir).then(names => names.filter(name => !name.startsWith('_'))),
  ])

  // 最近更新：统计范围内的全部 md/json 文件按 mtime 取前 8。
  const watched: string[] = []
  for (const name of primitives) watched.push(join(atomsDir, name))
  for (const name of skills) watched.push(join(skillsDir, name))
  for (const name of verdicts) watched.push(join(root, 'verdicts', name))
  for (const name of pipelines) watched.push(join(root, 'pipelines', name))
  for (const name of decisionFiles) watched.push(join(root, 'decisions', name))
  for (const name of packNames) watched.push(join(packsDir, name, 'PACK.md'))
  for (const name of projectNames) watched.push(join(projectsDir, name, 'project-profile.json'))
  watched.push(narrativeMainFile(root))
  const recent = (await Promise.all(watched.map(async file => ({
    path: file.slice(root.length + 1).replaceAll('\\', '/'),
    name: file.split(/[\\/]/).pop() ?? file,
    mtimeMs: await mtimeMs(file),
  })))).filter(item => item.mtimeMs > 0).sort((a, b) => b.mtimeMs - a.mtimeMs).slice(0, 8)

  const narrative = await readNarrative(3)
  const projectsResult = await readProjects()
  const projectsBrief = projectsResult.ok
    ? projectsResult.projects.map(entry => ({
      name: entry.project,
      genre: entry.profile?.genre ?? '',
      latestRun: entry.health?.latestRun ?? null,
      warn: entry.health?.writebackWarn ?? null,
    }))
    : []

  return {
    ok: true,
    root,
    counts: {
      primitives: primitives.length,
      skills: skills.length,
      verdicts: verdicts.length,
      packs: packNames.length,
      pipelines: pipelines.length,
      projects: projectNames.length,
      decisions: decisionFiles.length,
      skeletonBlocks: skeletonBlocks.length,
      narrativeEntries: narrative.ok ? narrative.count : 0,
    },
    recentUpdates: recent.map(item => ({ path: item.path, name: item.name, updatedAt: new Date(item.mtimeMs).toISOString() })),
    projects: projectsBrief,
    skeletonBlocks,
    narrative: narrative.ok
      ? narrative.entries.map(entry => ({
        date: entry.date,
        title: entry.title,
        summary: entry.lines.find(line => line.includes('做了什么'))?.replace(/^-\s*/, '').trim() ?? '',
      }))
      : [],
  }
}

/** 技能原子列表（含完整操作指引原文）＋ 10 认知原语清单 ＋ 品类亲和度矩阵。 */
export async function readAtoms(): Promise<AtomsResult | FailResult> {
  const root = harnessRoot()
  const guard = guardRoot(root)
  if (guard !== null) return guard

  const atomsDir = join(root, 'atoms')
  const skillsDir = join(atomsDir, 'skills')
  const [primitiveNames, skillNames] = await Promise.all([
    listMdFiles(atomsDir),
    listMdFiles(skillsDir),
  ])

  const primitives = await Promise.all(primitiveNames.map(async name => {
    const content = (await readText(join(atomsDir, name))) ?? ''
    const title = content.split(/\r?\n/).find(line => line.startsWith('# '))?.replace(/^#\s*/, '').trim() ?? name
    return { id: name.replace(/\.md$/, ''), title }
  }))

  const skills: SkillAtom[] = []
  for (const name of skillNames) {
    const content = (await readText(join(skillsDir, name))) ?? ''
    skills.push(parseSkill(name, content))
  }

  const affinityRaw = (await readJson<Record<string, GenreAffinity>>(
    join(atomsDir, 'metrics', '_genre-affinity.json'),
  )) ?? {}
  // 过滤 _ 前缀的元数据键（如 _meta），只暴露品类。
  const affinity: Record<string, GenreAffinity> = {}
  for (const [key, value] of Object.entries(affinityRaw)) {
    if (!key.startsWith('_')) affinity[key] = value
  }

  // 方向信号：metrics/_INDEX.json（ROADMAP ⑥），_ 前缀为文件元数据。
  const metricsRaw = (await readJson<Record<string, unknown>>(join(atomsDir, 'metrics', '_INDEX.json'))) ?? {}
  const metrics: Record<string, DirectionSignal> = {}
  for (const [key, value] of Object.entries(metricsRaw)) {
    if (key.startsWith('_') || typeof value !== 'object' || value === null) continue
    const v = value as { direction?: unknown; constraints?: unknown; last_pivot?: unknown }
    metrics[key] = {
      direction: typeof v.direction === 'string' ? v.direction : '',
      constraints: Array.isArray(v.constraints) ? v.constraints.filter((c): c is string => typeof c === 'string') : [],
      last_pivot: typeof v.last_pivot === 'string' ? v.last_pivot : '',
    }
  }

  const usage = await readAtomUsage()

  return { ok: true, root, primitives, skills, affinity, metrics, usage }
}

/**
 * 原子使用计数（候选 → 正式「3 次真实 run 验证」的进度数据源，ROADMAP ⑥）：
 * 该原子在多少个 run 中被记录使用。两个来源按 run/条目去重后并集：
 * - 各项目 runs/<run>/05-review.md「原子使用记录」表的首列 slug
 * - memory/narrative-chain.md 各条目「原子使用明细：slug(effect)、…」行
 */
export async function readAtomUsage(): Promise<Record<string, number>> {
  const root = harnessRoot()
  const runsUsed = new Map<string, Set<string>>()
  const mark = (slug: string, runKey: string): void => {
    let set = runsUsed.get(slug)
    if (set === undefined) {
      set = new Set()
      runsUsed.set(slug, set)
    }
    set.add(runKey)
  }
  // slug 必须含字母（排除 markdown 表分隔行 `---`）。
  const slugRe = /^(?=.*[a-z])[a-z0-9-]+$/

  // 1) run 的 05-review.md 原子使用记录表（首列 slug）。
  const projects = await readProjects()
  if (projects.ok) {
    for (const entry of projects.projects) {
      const dir = entry.profile?.dir
      if (dir === undefined || dir === '') continue
      let runNames: string[] = []
      try {
        runNames = (await readdir(join(dir, 'runs'))).filter(n => !n.startsWith('.'))
      } catch {
        continue
      }
      for (const run of runNames) {
        const text = await readText(join(dir, 'runs', run, '05-review.md'))
        if (text === null) continue
        const markerIndex = text.indexOf('原子使用记录')
        if (markerIndex < 0) continue
        for (const line of text.slice(markerIndex).split(/\r?\n/)) {
          const m = line.trim().match(/^\|\s*([a-z0-9-]+)\s*\|/)
          if (m !== null && slugRe.test(m[1])) mark(m[1], entry.project + '/' + run)
        }
      }
    }
  }

  // 2) 叙事链条目「原子使用明细：slug(+1)、…」（全局链 + 各项目链；按条目标题去重）。
  const narrativeText = await readText(narrativeMainFile(root))
  if (narrativeText !== null) {
    for (const entry of parseNarrative(narrativeText)) {
      for (const line of entry.lines) {
        const markerIndex = line.indexOf('原子使用明细')
        if (markerIndex < 0) continue
        for (const m of line.slice(markerIndex).matchAll(/([a-z0-9-]+)\s*[（(]/g)) {
          if (slugRe.test(m[1])) mark(m[1], 'narrative:' + entry.title)
        }
      }
    }
  }

  const usage: Record<string, number> = {}
  for (const [slug, set] of runsUsed) usage[slug] = set.size
  return usage
}

/** 判据列表：内容/适用/反面摘要 ＋ 有效性记录表。 */
export async function readVerdicts(): Promise<VerdictsResult | FailResult> {
  const root = harnessRoot()
  const guard = guardRoot(root)
  if (guard !== null) return guard

  const names = await listMdFiles(join(root, 'verdicts'))
  const verdicts: Verdict[] = []
  for (const name of names) {
    const content = (await readText(join(root, 'verdicts', name))) ?? ''
    verdicts.push(parseVerdict(name, content))
  }
  return { ok: true, root, verdicts }
}

/** 项目列表：projects/<name>/project-profile.json 画像 ＋ 动态健康度（runs 检查点、回写警示）＋ 品类包与骨架生长状态。 */
export async function readProjects(): Promise<ProjectsResult | FailResult> {
  const root = harnessRoot()
  const guard = guardRoot(root)
  if (guard !== null) return guard

  const projectsDir = join(root, 'projects')
  const packsDir = join(root, 'packs')
  const skeletonDir = join(root, 'skeleton')

  const [rawNames, narrativeLastDate, packNames, skeletonBlocks] = await Promise.all([
    listDir(projectsDir).then(names => names.filter(name => !name.startsWith('_'))),
    readNarrativeLastDate(),
    listDir(packsDir).then(names => names.filter(name => !name.startsWith('_'))),
    listDir(skeletonDir).then(names => names.filter(name => !name.startsWith('_'))),
  ])

  // 空目录（如 forget 后的残留）不视为注册：无文件即无损坏可报。
  // 有文件但缺 project-profile.json 才作为损坏条目暴露。
  const names: string[] = []
  for (const name of rawNames) {
    if ((await listDir(join(projectsDir, name))).length > 0) names.push(name)
  }

  const projects: ProjectEntry[] = []
  for (const name of names) {
    const profile = await readJson<ProjectProfile>(join(projectsDir, name, 'project-profile.json'))
    let health: ProjectHealth | null = null
    if (profile !== null && typeof profile.dir === 'string' && profile.dir !== '') {
      health = await scanProjectHealth(profile.dir, narrativeLastDate)
    }
    // 注意：不能放值为 undefined 的属性（工具管道要求 lossless JSON）。
    projects.push(profile === null
      ? { project: name, profile: null, error: '缺少 project-profile.json', health }
      : { project: name, profile, health })
  }

  const packs: PackEntry[] = []
  for (const id of packNames) {
    const packContent = (await readText(join(packsDir, id, 'PACK.md'))) ?? ''
    const name = packContent.split(/\r?\n/).find(line => line.startsWith('# '))?.replace(/^#\s*/, '').trim() ?? id
    packs.push({ id, name })
  }

  const skeleton: SkeletonBlock[] = []
  for (const id of skeletonBlocks) {
    const files = (await listDir(join(skeletonDir, id))).filter(n => n.endsWith('.md')).length
    skeleton.push({ id, files, growing: files > 0 })
  }

  return { ok: true, root, projects, packs, skeleton, narrativeLastDate }
}

/** 扫描一个已接入项目的 runs/：最新 run、检查点阶段完整性、叙事链回写警示。 */
async function scanProjectHealth(dir: string, narrativeLastDate: string | null): Promise<ProjectHealth> {
  const runsDir = join(dir, 'runs')
  const runNames = (await listDir(runsDir)).filter(name => !name.startsWith('.'))
  // run 目录名以 YYYY-MM-DD- 开头，字典序即可按日期排序。
  runNames.sort()
  const latestRun = runNames.length > 0 ? runNames[runNames.length - 1] : null

  let stages: string[] = []
  if (latestRun !== null) {
    stages = (await listDir(join(runsDir, latestRun))).filter(name => /\.(md|json)$/.test(name)).sort()
  }
  const latestRunDate = latestRun?.match(/^(\d{4}-\d{2}-\d{2})/)?.[1] ?? null

  // 检查点基线：首尾阶段（不同流水线中间阶段命名各异，只查首尾）。
  const baseline = ['00-fact-sheet', '05-review']
  const missingStages = latestRun !== null
    ? baseline.filter(prefix => !stages.some(stage => stage.startsWith(prefix)))
    : []

  let writebackWarn: string | null = null
  if (latestRunDate !== null) {
    if (narrativeLastDate === null) {
      writebackWarn = '叙事链未回写（最近 run ' + latestRunDate + ' 之后链上无记录）'
    } else if (latestRunDate > narrativeLastDate) {
      writebackWarn = '叙事链未回写（最近 run ' + latestRunDate + ' > 链上 ' + narrativeLastDate + '）'
    }
  }

  return { runs: runNames.length, latestRun, latestRunDate, stages, missingStages, writebackWarn }
}

/** 全局叙事链文件（分层后：memory/narrative-chain/_MAIN.md；archive/ 不参与默认检索）。 */
export function narrativeMainFile(root: string): string {
  return join(root, 'memory', 'narrative-chain', '_MAIN.md')
}

/** 项目叙事链文件（项目私有决策史；由 writer 在接入时创建）。 */
export function narrativeProjectFile(projectDir: string): string {
  return join(projectDir, 'narrative-chain.md')
}

/** 叙事链最后一条记录的日期（YYYY-MM-DD），链为空时为 null。 */
async function readNarrativeLastDate(): Promise<string | null> {
  const root = harnessRoot()
  const text = await readText(narrativeMainFile(root))
  if (text === null) return null
  const entries = parseNarrative(text)
  const last = entries[entries.length - 1]
  return last?.date ?? null
}

/** 全局叙事链最近 n 条（解析 memory/narrative-chain/_MAIN.md 的 `## 日期 标题` 块）。 */
export async function readNarrative(n: number): Promise<NarrativeResult | FailResult> {
  const root = harnessRoot()
  const guard = guardRoot(root)
  if (guard !== null) return guard

  const text = await readText(narrativeMainFile(root))
  if (text === null) return { ok: false, root, error: 'memory/narrative-chain/_MAIN.md 不存在' }
  const entries = parseNarrative(text)
  const count = Math.max(0, Math.min(Math.floor(n), entries.length))
  return { ok: true, root, count, entries: entries.slice(-count) }
}

/** 项目叙事链最近 n 条（<项目目录>/narrative-chain.md；首 run 前文件已由 writer 创建）。 */
export async function readProjectNarrative(projectDir: string, n: number): Promise<NarrativeResult | FailResult> {
  const root = harnessRoot()
  if (projectDir === '') return { ok: false, root, error: '缺少项目目录' }
  const text = await readText(narrativeProjectFile(projectDir))
  if (text === null) return { ok: false, root, error: '项目叙事链不存在: ' + narrativeProjectFile(projectDir) }
  const entries = parseNarrative(text)
  const count = Math.max(0, Math.min(Math.floor(n), entries.length))
  return { ok: true, root, count, entries: entries.slice(-count) }
}
