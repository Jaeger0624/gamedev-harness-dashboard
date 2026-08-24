/**
 * gamedev-harness-dashboard — pipeline engine (L2.1 流转执行器).
 *
 * 半自动 run 状态机：把 AGENTS.md 白盒流水线的「阶段 → 检查点 → 回顾 → 回写」
 * 变成宿主可执行的状态，但 agent 永远可以跳步、改序（原子自由排列不受限）。
 *
 * - run_start      : task 检测 → 建 runs/<日期>-<任务>/ → 组装上下文注入包
 *                    （流水线阶段/原子清单/判据清单/叙事链最近 3 条/品类包）→
 *                    写 run-state.json + run-context.md（白盒：注入可审计）
 * - run_checkpoint : 验证阶段产出文件存在 → 推进状态 → 提示下一阶段
 * - run_review     : 阶段 5 回顾——把 agent 填写的结构化回顾组装为 05-review.md
 * - run_writeback  : 回写义务宿主化——叙事链摘要 / 判据有效性 / 原子使用明细
 *
 * 状态文件（run-state.json）放在 run 目录内：白盒可见、可回退、可审计。
 * 所有写入都走骨架既有文件格式（narrative-chain.md 条目 / verdicts 有效性表）。
 */

import { access, appendFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { harnessRoot, readNarrative, readProjectNarrative } from './reader.ts'

// ------------------------------------------------------------------ shapes

export interface PipelineStage {
  /** 检查点/产出文件前缀，如 00-fact-sheet。 */
  id: string
  /** 阶段名，如 事实档案建立。 */
  name: string
  /** 产出文件名（相对 run 目录），如 00-fact-sheet.md。 */
  output: string
  /** 该阶段注入的原子清单（流水线文件声明）。 */
  atoms: string[]
  /** 检查点要求原文。 */
  checkpoint: string
}

export interface Pipeline {
  id: string
  title: string
  stages: PipelineStage[]
}

export interface RunState {
  schema: 1
  project: string
  task: string
  pipeline: string
  title: string
  dir: string
  startedAt: string
  updatedAt: string
  stage: string | null
  stages: PipelineStage[]
  verdicts: string[]
  narrative: Array<{ date: string; title: string }>
  history: Array<{ at: string; stage: string; event: string; note?: string }>
  completed: boolean
}

export interface RunStartOptions {
  project: string
  task?: string
  title: string
  pipeline?: string
  genre?: string
}

export interface RunLocator {
  project: string
  /** run 目录名，如 2026-08-22-喂牛顿花生第4章设计。 */
  run: string
}

export interface ReviewInput {
  /** 骨架三块评分：{ mechanics, player, philosophy, total, notes } */
  scores?: { mechanics?: number; player?: number; philosophy?: number; total?: number; notes?: string }
  /** 原子使用记录：{ id, stage, effect, note }[] */
  atoms?: Array<{ id: string; stage: string; effect: string; note?: string }>
  /** 判据审查：{ id, result, note }[] */
  verdicts?: Array<{ id: string; result: string; note?: string }>
  /** 新原子提议：{ name, slug, primitive, rationale, audit } */
  newAtom?: { name: string; slug: string; primitive: string; rationale: string; audit: string }
  /** 判据修正建议 / 骨架修改建议 */
  suggestions?: string[]
  /** 叙事摘要（writeback 用）：做了什么/关键决策/搁置/长出的东西 */
  narrative?: { summary: string; decisions?: string[]; deferred?: string[]; grown?: string[] }
}

export interface FailResult {
  ok: false
  error: string
}

// ------------------------------------------------------------------ helpers

async function exists(file: string): Promise<boolean> {
  try {
    await access(file)
    return true
  } catch {
    return false
  }
}

async function readText(file: string): Promise<string | null> {
  try {
    return await readFile(file, 'utf8')
  } catch {
    return null
  }
}

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

function nowIso(): string {
  return new Date().toISOString()
}

function today(): string {
  const d = new Date()
  const pad = (v: number) => String(v).padStart(2, '0')
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
}

function runSlug(title: string): string {
  return title.replace(/[\\/:*?"<>|]/g, '-').replace(/\s+/g, '-').trim()
}

/** 从项目工作目录读全局画像（拿 dir + genre）。 */
async function projectDir(root: string, project: string): Promise<{ dir: string; genre: string } | null> {
  const text = await readText(join(root, 'projects', project, 'project-profile.json'))
  if (text === null) return null
  try {
    const profile = JSON.parse(text) as { dir?: string; genre?: string }
    if (typeof profile.dir !== 'string' || profile.dir === '') return null
    return { dir: profile.dir, genre: profile.genre ?? '' }
  } catch {
    return null
  }
}

// ------------------------------------------------------------------ pipeline parsing

/**
 * 解析流水线文件：`### 阶段 N：名字` 段 + `- 原子：` / `- 产出：\`xx.md\`` / `- 检查点：` 行。
 * 阶段 id 优先取产出文件名前缀（如 00-fact-sheet），缺省回退为 `NN-` 编号。
 */
export async function loadPipeline(root: string, id: string): Promise<Pipeline | null> {
  const text = await readText(join(root, 'pipelines', id + '.md'))
  if (text === null) return null
  const title = text.split(/\r?\n/).find(line => line.startsWith('# '))?.replace(/^#\s*/, '').trim() ?? id

  const stages: PipelineStage[] = []
  let current: { number: number; name: string; output: string; atoms: string[]; checkpoint: string } | null = null

  const commit = () => {
    if (current === null) return
    const outputStem = current.output.replace(/\.md$/, '')
    const id2 = /^\d\d-/.test(outputStem) ? outputStem : (pad2(current.number) + '-' + outputStem)
    stages.push({
      id: id2,
      name: current.name,
      output: current.output === '' ? id2 + '.md' : current.output,
      atoms: current.atoms,
      checkpoint: current.checkpoint,
    })
  }

  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    const stageMatch = line.match(/^###\s*阶段\s*(\d+)\s*[：:]\s*(.+)/)
    if (stageMatch !== null) {
      commit()
      current = { number: Number(stageMatch[1]), name: stageMatch[2].trim(), output: '', atoms: [], checkpoint: '' }
      continue
    }
    if (current === null) continue
    const atomsMatch = line.match(/^[-*]\s*原子[：:]\s*(.+)/)
    if (atomsMatch !== null) {
      // 原子行形如：pattern-recognition（描述）+ skills/xxx（描述）+ yyy。
      // 先剥掉括号描述，再按逗号/顿号/+ 拆分；skills/ 前缀取 slug。
      const cleaned = atomsMatch[1].replace(/[（(][^）)]*[）)]/g, '')
      const names = cleaned.split(/[,，、+]/).map(s => s.trim()).filter(Boolean)
      for (const name of names) {
        const slug = name.match(/skills\/([a-z0-9-]+)/)?.[1] ?? name.replace(/\s*$/, '')
        if (slug !== '') current.atoms.push(slug)
      }
      continue
    }
    const outputMatch = line.match(/^[-*]\s*产出[：:]\s*`([^`]+)`/)
    if (outputMatch !== null) {
      current.output = outputMatch[1].trim()
      continue
    }
    const checkpointMatch = line.match(/^[-*]\s*检查点[：:]\s*(.+)/)
    if (checkpointMatch !== null) {
      current.checkpoint = checkpointMatch[1].trim()
      continue
    }
  }
  commit()

  return { id, title, stages }
}

// ------------------------------------------------------------------ run state

async function readRunState(statePath: string): Promise<RunState | null> {
  const text = await readText(statePath)
  if (text === null) return null
  try {
    return JSON.parse(text) as RunState
  } catch {
    return null
  }
}

async function writeRunState(state: RunState): Promise<void> {
  state.updatedAt = nowIso()
  await writeFile(join(state.dir, 'run-state.json'), JSON.stringify(state, null, 2) + '\n', 'utf8')
}

/** 定位 run 目录：runs/ 下匹配目录名或前缀。 */
async function locateRun(root: string, project: string, runName: string): Promise<{ dir: string; name: string } | null> {
  const projectInfo = await projectDir(root, project)
  if (projectInfo === null) return null
  const runsDir = join(projectInfo.dir, 'runs')
  let names: string[]
  try {
    names = (await readdir(runsDir)).filter(n => n.startsWith(runName))
  } catch {
    return null
  }
  if (names.length === 0) return null
  return { dir: join(runsDir, names[0]), name: names[0] }
}

// ------------------------------------------------------------------ run_start

/**
 * 开始一个设计 run：建目录、写状态、组装上下文注入包。
 * 若同名 run 已存在 → 返回断点续跑状态（读回 run-state）。
 */
export async function runStart(options: RunStartOptions): Promise<Record<string, unknown> | FailResult> {
  const root = harnessRoot()
  const project = options.project.trim()
  const title = options.title.trim()
  if (project === '') return { ok: false, error: '缺少 project' }
  if (title === '') return { ok: false, error: '缺少 title（任务名）' }

  const projectInfo = await projectDir(root, project)
  if (projectInfo === null) return { ok: false, error: '项目未接入或缺少工作目录（先 harness_init_project）：' + project }

  const task = options.task?.trim() ?? 'unit-design'
  const pipelineId = options.pipeline?.trim()
    ?? (task === 'unit-design' ? 'card-batch-design' : task === 'design-review' ? '' : '')
  if (pipelineId === '') {
    return { ok: false, error: '该 task（' + task + '）没有默认流水线，请显式传 pipeline（如 card-batch-design）或自定义 stages' }
  }

  const pipeline = await loadPipeline(root, pipelineId)
  if (pipeline === null) return { ok: false, error: '流水线不存在：pipelines/' + pipelineId + '.md' }

  const slug = today() + '-' + runSlug(title)
  const runsDir = join(projectInfo.dir, 'runs')
  await mkdir(runsDir, { recursive: true })

  // 同名 run 已存在 → 断点续跑。
  let dir = join(runsDir, slug)
  let suffix = 2
  while (await exists(dir)) {
    const state = await readRunState(join(dir, 'run-state.json'))
    if (state !== null && state.project === project) {
      return { ok: true, resumed: true, project, run: slug, dir, state, message: '同名 run 已存在，续跑（当前阶段：' + (state.stage ?? '未开始') + '）' }
    }
    dir = join(runsDir, slug + '-' + suffix)
    suffix += 1
  }
  await mkdir(dir, { recursive: true })

  // 注入包：叙事链（项目链 + 全局链各最近 3 条，分层记忆）+ 品类包 + 亲和度矩阵 + 判据/骨架（按需裁剪）。
  const projectChain = await readProjectNarrative(projectInfo.dir, 3)
  const globalChain = await readNarrative(3)
  const narrativeBrief: Array<{ date: string; title: string; source: string }> = [
    ...(projectChain.ok ? projectChain.entries.map(e => ({ date: e.date, title: e.title, source: '项目链' })) : []),
    ...(globalChain.ok ? globalChain.entries.map(e => ({ date: e.date, title: e.title, source: '全局链' })) : []),
  ]

  const packText = await readText(join(root, 'packs', projectInfo.genre, 'PACK.md'))
  const affinityText = await readText(join(root, 'atoms', 'metrics', '_genre-affinity.json'))

  // 骨架注入按需裁剪（2026-08-24：全量 63 条=上下文过载+术语榜样，违背"起点干净"）：
  // 优先 = PACK 引用的骨架条目（品类相关），其余按块补足，总量上限。
  const skeletonAll = await readSkeletonBrief(root)
  const packRefs = new Set<string>()
  if (packText !== null) {
    for (const m of packText.matchAll(/`([a-z0-9-]+)`/g)) packRefs.add(m[1])
  }
  const skeletonFiles = new Set(skeletonAll.map(s => s.file.split('/').pop()!.replace(/\.md$/, '')))
  const prefer = [...packRefs].filter(slug => skeletonFiles.has(slug))
  const skeletonBrief = pickSkeleton(skeletonAll, prefer, { maxPerBlock: 4, maxTotal: 14 })

  const verdicts: string[] = []
  if (packText !== null) {
    for (const line of packText.split(/\r?\n/)) {
      const ref = line.match(/`([a-z0-9-]+)`/)
      if (ref !== null && /^-/.test(line.trim())) verdicts.push(ref[1])
    }
  }

  const state: RunState = {
    schema: 1,
    project,
    task,
    pipeline: pipelineId,
    title,
    dir,
    startedAt: nowIso(),
    updatedAt: nowIso(),
    stage: null,
    stages: pipeline.stages,
    verdicts: [...new Set(verdicts)],
    narrative: narrativeBrief,
    history: [{ at: nowIso(), stage: '', event: 'start', note: 'pipeline=' + pipelineId + ' task=' + task }],
    completed: false,
  }
  await writeRunState(state)

  // 注入包（返回给 agent 的上下文清单——对应 AGENTS.md §2 必读规则）。
  const firstStage = pipeline.stages[0]
  const injection = {
    project,
    genre: projectInfo.genre,
    task,
    pipeline: { id: pipelineId, title: pipeline.title, stageCount: pipeline.stages.length },
    mustRead: [
      'AGENTS.md（运行协议）',
      root + '/HARNESS.md（总纲与白盒五原理）',
      root + '/memory/narrative-chain/_MAIN.md 最近 3 条（全局链）',
      '项目链 <项目目录>/narrative-chain.md 最近 3 条（项目私有决策史）',
      root + '/packs/' + projectInfo.genre + '/PACK.md（品类编排）',
      root + '/pipelines/' + pipelineId + '.md（阶段与原子清单）',
      root + '/projects/' + project + '/project-profile.json（项目画像）',
      root + '/skeleton/' + '（相关块骨架条目——按需裁剪，见注入包 skeleton 字段；理解层，不参与判断）',
    ],
    narrative: narrativeBrief,
    pack: packText ?? null,
    affinity: affinityText ?? null,
    verdicts,
    skeleton: skeletonBrief,
    firstStage: firstStage ?? null,
    allStages: pipeline.stages,
  }

  // 白盒快照：注入的内容可审计。
  await writeFile(join(dir, 'run-context.md'),
    '# Run 注入上下文快照\n\n- 项目：' + project + '（' + projectInfo.genre + '）\n'
    + '- 任务：' + task + ' ｜ 流水线：' + pipelineId + '\n'
    + '- 叙事链最近 3 条：\n' + (narrativeBrief.length > 0
      ? narrativeBrief.map(e => '  - [' + e.source + '] ' + e.date + ' ' + e.title).join('\n')
      : '  - （无历史——首 run 或链为空）') + '\n'
    + '- 注入判据：' + (verdicts.join('、') || '（无）') + '\n'
    + '- 注入骨架条目（按需裁剪 ' + skeletonBrief.length + ' 条；PACK 引用优先）：\n'
    + (skeletonBrief.length > 0 ? skeletonBrief.map(s => '  - [' + s.source + '] ' + s.block + '/' + s.title).join('\n') : '  - （骨架暂无条目）') + '\n'
    + '- 阶段清单：\n' + pipeline.stages.map(s => '  - ' + s.id + ' ' + s.name).join('\n') + '\n',
    'utf8')

  return { ok: true, resumed: false, project, run: slug, dir, state, injection }
}

// ------------------------------------------------------------------ run_checkpoint

export async function runCheckpoint(locator: RunLocator, stage: string, note?: string): Promise<Record<string, unknown> | FailResult> {
  const root = harnessRoot()
  const found = await locateRun(root, locator.project, locator.run)
  if (found === null) return { ok: false, error: '未找到 run：' + locator.project + ' / ' + locator.run }

  const state = await readRunState(join(found.dir, 'run-state.json'))
  if (state === null) return { ok: false, error: 'run 状态缺失（run-state.json 不存在或损坏）' }

  const stageDef = state.stages.find(s => s.id === stage || s.id.startsWith(stage))
  if (stageDef === undefined) return { ok: false, error: '未知阶段：' + stage + '（可用：' + state.stages.map(s => s.id).join(', ') + '）' }

  // 检查点：产出文件存在性（支持前缀匹配）。
  const runsDir = found.dir
  let outputFiles: string[]
  try {
    outputFiles = (await readdir(runsDir)).filter(n => n.endsWith('.md') || n.endsWith('.json'))
  } catch {
    outputFiles = []
  }
  const expectedPrefix = stageDef.id.split('-')[0] // 00
  const matched = outputFiles.filter(n => n.startsWith(expectedPrefix + '-') || n === stageDef.output)
  const missing = matched.length === 0
    ? ['未找到本阶段产出文件（期望 ' + expectedPrefix + '-*.md 或 ' + stageDef.output + '）']
    : []

  state.stage = stageDef.id
  state.history.push({ at: nowIso(), stage: stageDef.id, event: 'checkpoint', note: note ?? (missing.length === 0 ? '产出齐全' : '产出缺失但已推进') })
  await writeRunState(state)

  // 下一阶段提示。
  const stageIndex = state.stages.findIndex(s => s.id === stageDef.id)
  const next = stageIndex >= 0 ? state.stages[stageIndex + 1] ?? null : null

  return {
    ok: true,
    project: locator.project,
    run: found.name,
    stage: stageDef.id,
    checkpoint: stageDef.checkpoint,
    missing,
    nextStage: next ?? null,
    state,
  }
}

// ------------------------------------------------------------------ run_review

/** 阶段 5 回顾：把 agent 填写的结构化回顾组装为 05-review.md（不写全局）。 */
export async function runReview(locator: RunLocator, input: ReviewInput): Promise<Record<string, unknown> | FailResult> {
  const root = harnessRoot()
  const found = await locateRun(root, locator.project, locator.run)
  if (found === null) return { ok: false, error: '未找到 run：' + locator.project + ' / ' + locator.run }
  const state = await readRunState(join(found.dir, 'run-state.json'))
  if (state === null) return { ok: false, error: 'run 状态缺失' }

  const lines: string[] = ['# 阶段 5：回顾自检', '']
  const s = input.scores
  if (s !== undefined) {
    lines.push('## 按知识骨架三块评分', '')
    const rows: Array<[string, number | undefined]> = [
      ['游戏骨架（机制→效果）', s.mechanics],
      ['虚构的人（玩家体验）', s.player],
      ['设计哲学（信念底线）', s.philosophy],
    ]
    for (const [label, value] of rows) {
      if (value !== undefined) lines.push('- ' + label + ' —— ' + value + '/10')
    }
    if (s.total !== undefined) lines.push('', '**总分：' + s.total + '/10**')
    if (s.notes !== undefined) lines.push('', s.notes)
    lines.push('')
  }
  if (input.atoms !== undefined && input.atoms.length > 0) {
    lines.push('## 原子使用记录', '', '| 原子 | 使用环节 | 效果 | 备注 |', '|---|---|---|---|')
    for (const a of input.atoms) lines.push('| ' + a.id + ' | ' + a.stage + ' | ' + a.effect + ' | ' + (a.note ?? '') + ' |')
    lines.push('')
  }
  if (input.verdicts !== undefined && input.verdicts.length > 0) {
    lines.push('## 判据审查', '', '| 判据 | 本次表现 | 备注 |', '|---|---|---|')
    for (const v of input.verdicts) lines.push('| ' + v.id + ' | ' + v.result + ' | ' + (v.note ?? '') + ' |')
    lines.push('')
  }
  if (input.newAtom !== undefined) {
    lines.push('## 新原子提议检查', '')
    lines.push('**本次设计中，是否有哪个操作反复出现、值得固化为新原子？**', '')
    lines.push('候选：**"' + input.newAtom.name + '"**（' + input.newAtom.slug + '）')
    lines.push('')
    lines.push('**四维审计**：')
    lines.push('1. 铁律：挂哪个原语？——' + input.newAtom.primitive)
    lines.push('2. 最小性：' + (input.newAtom.audit.includes('最小') ? input.newAtom.audit : '（待评估）'))
    lines.push('3. 可观测：' + (input.newAtom.audit.includes('观测') ? input.newAtom.audit : '（待评估）'))
    lines.push('4. 正交：' + (input.newAtom.audit.includes('正交') ? input.newAtom.audit : '（待评估）'))
    lines.push('')
    lines.push('**理由**：' + input.newAtom.rationale)
    lines.push('')
  }
  if (input.suggestions !== undefined && input.suggestions.length > 0) {
    lines.push('## 判据修正与骨架修改建议', '')
    for (const s2 of input.suggestions) lines.push('- ' + s2)
    lines.push('')
  }

  const reviewPath = join(found.dir, '05-review.md')
  await writeFile(reviewPath, lines.join('\n'), 'utf8')

  return { ok: true, project: locator.project, run: found.name, wrote: reviewPath, review: lines.join('\n') }
}

// ------------------------------------------------------------------ run_writeback

/**
 * 回写义务宿主化：叙事链摘要（+原子使用明细）、判据有效性记录。
 * 只追加、不覆盖；写入全局骨架。
 */
export async function runWriteback(locator: RunLocator, input: ReviewInput): Promise<Record<string, unknown> | FailResult> {
  const root = harnessRoot()
  const found = await locateRun(root, locator.project, locator.run)
  if (found === null) return { ok: false, error: '未找到 run：' + locator.project + ' / ' + locator.run }
  const state = await readRunState(join(found.dir, 'run-state.json'))
  if (state === null) return { ok: false, error: 'run 状态缺失' }

  const done: string[] = []
  const skipped: string[] = []

  // 1) 叙事链追加（分层：项目 run = 项目链 <项目根>/narrative-chain.md；
  //    全局链只记框架/读书/跨项目——2026-08-23 分层后，run 决策史不再写全局链）。
  const pInfo = await projectDir(root, locator.project)
  const projectRoot = pInfo !== null ? pInfo.dir : found.dir
  const narrativePath = join(projectRoot, 'narrative-chain.md')
  const narrativeText = (await readText(narrativePath))
    ?? '# 叙事链（narrative-chain）· ' + state.project + '\n\n> Append-only 项目链（项目私有决策史；框架/读书/跨项目 → $HARNESS/memory/narrative-chain/_MAIN.md）。\n'
  const date = found.name.match(/^(\d{4}-\d{2}-\d{2})/)?.[1] ?? today()
  const n = input.narrative
  const entry: string[] = []
  entry.push('', '## ' + date + ' ' + state.title + '（' + state.project + ' / ' + state.pipeline + '）')
  if (n?.summary !== undefined && n.summary !== '') entry.push('- 做了什么：' + n.summary)
  if (n?.decisions !== undefined && n.decisions.length > 0) {
    entry.push('- 关键决策与理由：')
    n.decisions.forEach((d, i) => entry.push('  ' + (i + 1) + '. ' + d))
  }
  if (n?.deferred !== undefined && n.deferred.length > 0) {
    entry.push('- 搁置/遗留：' + n.deferred.join('；'))
  }
  if (n?.grown !== undefined && n.grown.length > 0) {
    entry.push('- 长出的东西：' + n.grown.join('、'))
  }
  if (input.atoms !== undefined && input.atoms.length > 0) {
    entry.push('- 原子使用明细：' + input.atoms.map(a => a.id + '(' + a.effect + ')').join('、'))
  }
  await appendFile(narrativePath, entry.join('\n') + '\n', 'utf8')
  done.push('narrative-chain.md（追加条目：' + state.title + '）')

  // 2) 判据有效性记录追加（verdicts/<id>.md 有效性记录表）。
  if (input.verdicts !== undefined) {
    for (const v of input.verdicts) {
      const verdictPath = join(root, 'verdicts', v.id + '.md')
      const verdictText = await readText(verdictPath)
      if (verdictText === null) {
        skipped.push('verdicts/' + v.id + '.md 不存在，跳过')
        continue
      }
      const marker = '**有效性记录**'
      const row = '| ' + date + ' | ' + state.project + ' | ' + v.result + ' | ' + (v.note ?? '') + ' |'
      if (verdictText.includes(marker)) {
        // 追加到表尾：marker 之后的最后一个非空行后。
        const index = verdictText.indexOf(marker)
        const head = verdictText.slice(0, index + marker.length)
        const tail = verdictText.slice(index + marker.length).replace(/\s*$/, '')
        await writeFile(verdictPath, head + tail + '\n' + row + '\n', 'utf8')
      } else {
        await appendFile(verdictPath, '\n**有效性记录**：\n| 日期 | 项目 | 结果 | 备注 |\n|---|---|---|---|\n' + row + '\n', 'utf8')
      }
      done.push('verdicts/' + v.id + '.md（有效性 +1）')
    }
  }

  state.completed = true
  state.stage = '05-review'
  state.history.push({ at: nowIso(), stage: '05-review', event: 'writeback', note: done.length + ' 项回写' })
  await writeRunState(state)

  return { ok: true, project: locator.project, run: found.name, done, skipped, state }
}

// ------------------------------------------------------------------ run_status

export async function runStatus(locator: RunLocator): Promise<Record<string, unknown> | FailResult> {
  const root = harnessRoot()
  const found = await locateRun(root, locator.project, locator.run)
  if (found === null) return { ok: false, error: '未找到 run：' + locator.project + ' / ' + locator.run }
  const state = await readRunState(join(found.dir, 'run-state.json'))
  if (state === null) return { ok: false, error: 'run 状态缺失' }
  let files: string[] = []
  try {
    files = (await readdir(found.dir)).sort()
  } catch { /* 忽略 */ }
  return { ok: true, project: locator.project, run: found.name, dir: found.dir, state, files }
}

// ------------------------------------------------------------------ run list

/** 项目下全部 run 的摘要（面板 run 生命周期视图用）。 */
export async function listRuns(project: string): Promise<Record<string, unknown> | FailResult> {
  const root = harnessRoot()
  const projectInfo = await projectDir(root, project)
  if (projectInfo === null) return { ok: false, error: '项目未接入或缺少工作目录：' + project }
  const runsDir = join(projectInfo.dir, 'runs')
  let names: string[]
  try {
    names = (await readdir(runsDir)).filter(n => !n.startsWith('.')).sort()
  } catch {
    return { ok: true, project, runs: [] }
  }
  const runs: Array<{ name: string; state: RunState | null; files: string[] }> = []
  for (const name of names) {
    const dir = join(runsDir, name)
    const state = await readRunState(join(dir, 'run-state.json'))
    let files: string[] = []
    try {
      files = (await readdir(dir)).sort()
    } catch { /* 忽略 */ }
    runs.push({ name, state, files })
  }
  return { ok: true, project, runs }
}

// ------------------------------------------------------------------ 骨架摘要（知识层挂载）

/** 骨架条目清单：skeleton/<块>/<条目>.md（跳过 _ 开头），含块名与首行标题。 */
async function readSkeletonBrief(root: string): Promise<Array<{ block: string; title: string; file: string }>> {
  const out: Array<{ block: string; title: string; file: string }> = []
  const blocks = await readdir(join(root, 'skeleton'), { withFileTypes: true }).catch(() => [])
  for (const b of blocks) {
    if (!b.isDirectory() || b.name.startsWith('_')) continue
    const files = await readdir(join(root, 'skeleton', b.name)).catch(() => [])
    for (const f of files) {
      if (!f.endsWith('.md') || f.startsWith('_')) continue
      const text = await readText(join(root, 'skeleton', b.name, f))
      const title = text?.split(/\r?\n/).find(l => l.startsWith('# '))?.replace(/^#\s+/, '') ?? f
      out.push({ block: b.name, title, file: b.name + '/' + f })
    }
  }
  return out.sort((a, b) => a.block.localeCompare(b.block) || a.file.localeCompare(b.file))
}

/**
 * 骨架注入裁剪（2026-08-24 起点治理）：
 * - prefer（品类包引用的骨架 slug）优先全保留（来源=pack）；
 * - 其余按块补足到 maxPerBlock，总量封顶 maxTotal（来源=block）。
 * 裁剪后注入的骨架仅作理解层（解释设计对象），不参与判断——与判据（判断）/原子（动作）分离。
 */
function pickSkeleton(
  all: Array<{ block: string; title: string; file: string }>,
  prefer: string[],
  opts: { maxPerBlock: number; maxTotal: number },
): Array<{ block: string; title: string; file: string; source: string }> {
  const preferSet = new Set(prefer)
  const picked: Array<{ block: string; title: string; file: string; source: string }> = []
  const pickedPerBlock = new Map<string, number>()
  // 'ok' | 'per-full'（该块已满，换下一块）| 'total-full'（全局已满，停止）
  const add = (item: { block: string; title: string; file: string }, source: string): 'ok' | 'per-full' | 'total-full' => {
    const per = pickedPerBlock.get(item.block) ?? 0
    if (picked.length >= opts.maxTotal) return 'total-full'
    if (per >= opts.maxPerBlock) return 'per-full'
    picked.push({ block: item.block, title: item.title, file: item.file, source })
    pickedPerBlock.set(item.block, per + 1)
    return 'ok'
  }
  for (const item of all) {
    if (!preferSet.has(item.file.split('/').pop()!.replace(/\.md$/, ''))) continue
    const r = add(item, 'pack')
    if (r === 'total-full') break
  }
  for (const item of all) {
    if (preferSet.has(item.file.split('/').pop()!.replace(/\.md$/, ''))) continue
    const r = add(item, 'block')
    if (r === 'total-full') break
  }
  return picked
}
