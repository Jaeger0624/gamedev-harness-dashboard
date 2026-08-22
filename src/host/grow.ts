/**
 * gamedev-harness-dashboard — skeleton growth (L2.2 骨架生长自动化).
 *
 * 视频「反馈闭环」的工程化：设计完成 → 评分挂回记录 → 观测原子使用 →
 * 修正判据/原子/编排 → 下次更好。本模块把闭环的「生长」动作变成宿主工具：
 *
 * - atomPropose    : 阶段 5 新原子提议（GOVERNANCE 四维审计）→ 创建
 *                    atoms/skills/<slug>.md（[候选]）+ 初始化 metrics/_INDEX.json 方向信号
 * - verdictPropose : 判据升格 → 创建 verdicts/<slug>.md（_FORMAT 条目格式）
 *                    + 更新 verdicts/_FORMAT.md 判据索引表
 * - readScores     : 解析全部 run 的 05-review.md 评分（三块 + 总分）→ 趋势
 *
 * 全部写入走骨架既有格式：只新增文件 / 追加索引行，不重排历史。
 */

import { appendFile, mkdir, readFile, readdir, writeFile, access } from 'node:fs/promises'
import { join } from 'node:path'
import { harnessRoot } from './reader.ts'

// ------------------------------------------------------------------ shared

export interface FailResult {
  ok: false
  error: string
}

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

function today(): string {
  const d = new Date()
  const pad = (v: number) => String(v).padStart(2, '0')
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
}

// ------------------------------------------------------------------ atom propose

export interface AtomProposeInput {
  name: string
  slug: string
  /** 唯一挂原语（atoms/ 下原语文件名，如 mental-simulation）。 */
  primitive: string
  oneLiner: string
  instructions: string
  rationale: string
  /** 四维审计（GOVERNANCE.md）：铁律/最小性/可观测/正交。 */
  audits: { ironRule: string; minimality: string; observable: string; orthogonality: string }
}

/** GOVERNANCE.md 定义的四维审计通过标准（一票否决项在铁律）。 */
export function auditCheck(a: AtomProposeInput['audits']): string | null {
  if (a.ironRule === '') return '四维审计缺少「铁律」（一票否决项：只挂一个原语）'
  if (a.minimality === '') return '四维审计缺少「最小性」'
  if (a.observable === '') return '四维审计缺少「可观测」'
  if (a.orthogonality === '') return '四维审计缺少「正交」'
  return null
}

/** 提议新技能原子：四维审计 → 创建 atoms/skills/<slug>.md（[候选]）→ 初始化方向信号。 */
export async function atomPropose(input: AtomProposeInput): Promise<Record<string, unknown> | FailResult> {
  const root = harnessRoot()
  const name = input.name.trim()
  const slug = input.slug.trim()
  const primitive = input.primitive.trim()
  if (name === '') return { ok: false, error: '缺少原子名称' }
  if (!/^[a-z0-9-]+$/.test(slug)) return { ok: false, error: 'slug 只能含小写字母/数字/连字符' }
  if (primitive === '') return { ok: false, error: '缺少挂原语' }

  const auditError = auditCheck(input.audits)
  if (auditError !== null) return { ok: false, error: auditError }

  // 原语校验：atoms/ 下存在 <primitive>.md。
  if (!await exists(join(root, 'atoms', primitive + '.md'))) {
    return { ok: false, error: '原语不存在：atoms/' + primitive + '.md（10 个认知原语见 atoms/_INDEX.md）' }
  }

  const skillsDir = join(root, 'atoms', 'skills')
  const file = join(skillsDir, slug + '.md')
  if (await exists(file)) return { ok: false, error: '原子已存在：atoms/skills/' + slug + '.md' }

  const date = today()
  const body = [
    '# ' + name + '（' + slug + '）`[候选]`',
    '',
    '**挂原语**：' + primitive + '.md',
    '**一句话**：' + input.oneLiner,
    '**操作指引**：' + input.instructions,
    '**演化决策史**：',
    '- ' + date + ' 创建（' + input.rationale + '）',
    '',
    '**四维审计记录**：',
    '- 铁律：' + input.audits.ironRule,
    '- 最小性：' + input.audits.minimality,
    '- 可观测：' + input.audits.observable,
    '- 正交：' + input.audits.orthogonality,
    '',
  ].join('\n')
  await mkdir(skillsDir, { recursive: true })
  await writeFile(file, body, 'utf8')

  // 初始化 metrics/_INDEX.json 方向信号（新原子，direction 取一句话，last_pivot 记录创建）。
  const metricsPath = join(root, 'atoms', 'metrics', '_INDEX.json')
  const metricsText = await readText(metricsPath)
  let metrics: Record<string, { direction?: string; constraints?: string[]; last_pivot?: string }> = {}
  if (metricsText !== null) {
    try {
      metrics = JSON.parse(metricsText) as typeof metrics
    } catch { /* 损坏则重建 */ }
  }
  metrics[slug] = {
    direction: input.oneLiner || '待观察（新原子，首次使用后记录方向信号）',
    last_pivot: date + '：创建（[候选]，待 3 次真实 run 验证后转正）',
  }
  await writeFile(metricsPath, JSON.stringify(metrics, null, 2) + '\n', 'utf8')

  return {
    ok: true,
    created: file,
    metricsUpdated: metricsPath,
    next: '原子已入池（[候选]）。转正条件：经 3 次真实 run 验证有效——使用记录走 run review 回写。',
  }
}

// ------------------------------------------------------------------ verdict propose

export interface VerdictProposeInput {
  name: string
  slug: string
  content: string
  basis: string
  applies: string
  counter: string
  evidence: string
}

/** 判据升格：创建 verdicts/<slug>.md（_FORMAT 条目格式）→ 更新判据索引表。 */
export async function verdictPropose(input: VerdictProposeInput): Promise<Record<string, unknown> | FailResult> {
  const root = harnessRoot()
  const name = input.name.trim()
  const slug = input.slug.trim()
  if (name === '') return { ok: false, error: '缺少判据名称' }
  if (!/^[a-z0-9-]+$/.test(slug)) return { ok: false, error: 'slug 只能含小写字母/数字/连字符' }
  if (input.content.trim() === '') return { ok: false, error: '缺少「内容」：一句话可执行的判断标准' }

  const file = join(root, 'verdicts', slug + '.md')
  if (await exists(file)) return { ok: false, error: '判据已存在：verdicts/' + slug + '.md' }

  const date = today()
  const body = [
    '# ' + name,
    '',
    '**内容**：' + input.content.trim(),
    '**依据**：' + (input.basis.trim() || '（待补充）'),
    '**适用**：' + (input.applies.trim() || '全品类'),
    '**反面**：' + (input.counter.trim() || '（待补充）'),
    '**有效性记录**：',
    '| 日期 | 项目 | 结果 | 备注 |',
    '|---|---|---|---|',
    '',
    '> ' + date + ' 由 gamedev-harness-dashboard 判据升格创建。证据：' + (input.evidence.trim() || '（待补）') + '（[候选]，真实 run 验证后转正）',
    '',
  ].join('\n')
  await writeFile(file, body, 'utf8')

  // 更新 _FORMAT.md 判据索引表（追加行）。
  const formatPath = join(root, 'verdicts', '_FORMAT.md')
  const formatText = await readText(formatPath)
  if (formatText !== null && formatText.includes('| 判据 | 适用 | 文件 |')) {
    const row = '| ' + name + ' | ' + (input.applies.trim() || '全品类') + ' | `' + slug + '.md` |'
    await appendFile(formatPath, '\n' + row + '\n', 'utf8')
  }

  return {
    ok: true,
    created: file,
    next: '判据已入库（[候选]），索引已更新。使用时在 run review 挂载，回写时有效性记录自动追加。',
  }
}

// ------------------------------------------------------------------ scores

export interface ScoreEntry {
  project: string
  run: string
  date: string
  mechanics: number | null
  player: number | null
  philosophy: number | null
  total: number | null
}

/** 解析一份 05-review.md 的评分（三块 + 总分）。 */
function parseReview(project: string, runName: string, text: string): ScoreEntry {
  const mech = text.match(/游戏骨架（机制→效果）[^0-9.]*([0-9]+(?:\.[0-9]+)?)/)
  const player = text.match(/虚构的人（玩家体验）[^0-9.]*([0-9]+(?:\.[0-9]+)?)/)
  const phil = text.match(/设计哲学（信念底线）[^0-9.]*([0-9]+(?:\.[0-9]+)?)/)
  const total = text.match(/\*\*总分[:：]\s*([0-9]+(?:\.[0-9]+)?)/)
  return {
    project,
    run: runName,
    date: runName.match(/^(\d{4}-\d{2}-\d{2})/)?.[1] ?? '',
    mechanics: mech !== null ? Number(mech[1]) : null,
    player: player !== null ? Number(player[1]) : null,
    philosophy: phil !== null ? Number(phil[1]) : null,
    total: total !== null ? Number(total[1]) : null,
  }
}

/** 扫描全部已接入项目的 run 评分（05-review.md），按日期倒序。 */
export async function readScores(): Promise<Record<string, unknown> | FailResult> {
  const root = harnessRoot()
  const scores: ScoreEntry[] = []
  let projectNames: string[] = []
  try {
    projectNames = (await readdir(join(root, 'projects'), { withFileTypes: true }))
      .filter(e => e.isDirectory()).map(e => e.name)
  } catch {
    return { ok: false, error: 'projects/ 不可读' }
  }
  for (const project of projectNames) {
    const profileText = await readText(join(root, 'projects', project, 'project-profile.json'))
    if (profileText === null) continue
    try {
      const profile = JSON.parse(profileText) as { dir?: string }
      if (typeof profile.dir !== 'string') continue
      let runs: string[] = []
      try {
        runs = (await readdir(join(profile.dir, 'runs'), { withFileTypes: true }))
          .filter(e => e.isDirectory()).map(e => e.name).sort((a, b) => b.localeCompare(a))
      } catch {
        continue
      }
      for (const run of runs) {
        const reviewText = await readText(join(profile.dir, 'runs', run, '05-review.md'))
        if (reviewText === null) continue
        scores.push(parseReview(project, run, reviewText))
      }
    } catch {
      continue
    }
  }
  scores.sort((a, b) => b.date.localeCompare(a.date) || b.run.localeCompare(a.run))
  return { ok: true, root, count: scores.length, scores }
}
