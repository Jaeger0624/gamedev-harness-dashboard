/**
 * gamedev-harness-dashboard — host half.
 *
 * 选择性接入 + 持续关注：八个只读/写工具（harness_status / harness_atoms_list /
 * harness_verdicts_list / harness_projects_list / harness_narrative_latest /
 * harness_init_project / harness_project_status / harness_forget_project），
 * 以及 /api/gamedev-harness 路由族（浏览器端同源拉取 + 项目注入写操作）。
 * 数据源是全局骨架 ~/.gamedev-harness（GAMEDEV_HARNESS_DIR 可覆盖）；
 * 写入仅发生在「用户主动注入」的项目目录与全局 projects/ 注册表。
 */

import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-host-webserver'
import type {} from '@deepseek-ai/dsh-workspace'
import type { ContentBlock } from '@deepseek-ai/dsh-llm'
import type { JsonValue } from '@deepseek-ai/dsh-session'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { makeRoutes } from './routes.ts'
import { readAtoms, readNarrative, readProjects, readStatus, readVerdicts } from './reader.ts'
import { forgetProject, initProject } from './writer.ts'
import {
  listRuns, runCheckpoint, runReview, runStart, runStatus, runWriteback,
  type ReviewInput, type RunLocator,
} from './pipeline.ts'
import { recall } from './recall.ts'
import { atomPropose, readScores, verdictPropose, type AtomProposeInput, type VerdictProposeInput } from './grow.ts'
import { readSources } from './sources.ts'
import { readBooks } from './books.ts'
import { setupSessionBootstrap } from './session-bootstrap.ts'

/** Stable cordis plugin name. */
export const name = 'gamedev-harness-dashboard'

/** Services required before tools/routes can mount. */
export const inject = ['tools', 'webServer', 'workspaceRegistry']

/** Reader/writer results are plain data; narrow them to the canonical JsonValue. */
function toJson(promise: Promise<unknown>): Promise<JsonValue> {
  return promise as unknown as Promise<JsonValue>
}

/** Render one canonical JSON value as a text block (pure, replayable). */
function jsonRender(_args: unknown, value: unknown): ContentBlock[] {
  return [{ type: 'text', text: JSON.stringify(value, null, 2) }]
}

const statusTool = defineTool({
  name: 'harness_status',
  description: 'gamedev-harness 骨架统计：atoms（认知原语/技能原子）/verdicts/packs/pipelines/projects/decisions 数量、最近更新的文件、已接入项目健康度速览（含回写警示）、叙事链最近 3 条。只读。',
  parameters: {},
  output: { schema: { type: 'json' }, render: jsonRender },
  isConcurrencySafe: () => true,
  execute: () => toJson(readStatus()),
})

const atomsTool = defineTool({
  name: 'harness_atoms_list',
  description: '列出 gamedev-harness 全部技能原子（名称/挂原语/候选或正式状态/演化决策史/完整操作指引原文）、10 个认知原语清单、品类亲和度矩阵（atoms/metrics/_genre-affinity.json）。只读。',
  parameters: {},
  output: { schema: { type: 'json' }, render: jsonRender },
  isConcurrencySafe: () => true,
  execute: () => toJson(readAtoms()),
})

const verdictsTool = defineTool({
  name: 'harness_verdicts_list',
  description: '列出 gamedev-harness 判据库全部判据（内容/适用场景/反面/有效性记录表）。只读。',
  parameters: {},
  output: { schema: { type: 'json' }, render: jsonRender },
  isConcurrencySafe: () => true,
  execute: () => toJson(readVerdicts()),
})

const projectsTool = defineTool({
  name: 'harness_projects_list',
  description: '列出已接入 harness 的项目（project-profile.json 画像：品类/工作目录/原子覆盖配置）＋ 动态健康度（runs 检查点完整性、叙事链回写警示）＋ 可用品类包（packs/）＋ 骨架生长状态（skeleton/）。只读。',
  parameters: {},
  output: { schema: { type: 'json' }, render: jsonRender },
  isConcurrencySafe: () => true,
  execute: () => toJson(readProjects()),
})

const narrativeTool = defineTool({
  name: 'harness_narrative_latest',
  description: '返回 gamedev-harness 叙事链（全局链 memory/narrative-chain/_MAIN.md）最近 n 条记录（每条含日期/标题/全文行）。只读。',
  parameters: {
    n: { type: 'integer', description: '返回最近 n 条（默认 3，上限 50）' },
  },
  output: { schema: { type: 'json' }, render: jsonRender },
  isConcurrencySafe: () => true,
  execute: (args: { n?: number }) => toJson(readNarrative(args.n ?? 3)),
})

const initTool = defineTool({
  name: 'harness_init_project',
  description: '把选定的项目工作目录「注入」harness（opt-in）：生成 AGENTS.md 运行协议 + .gamedev-harness.json 接入元数据 + runs/ 目录，并在全局骨架 projects/<name>/ 注册 project-profile.json（品类 + 角色 + 原子覆盖配置）。role=toolkit 生成开发协议变体（harness-dev 任务/ADR/契约维护，不背设计义务）；role=game（默认）生成游戏设计协议。registerOnly=true 时只注册不生成协议文件。已接入的目录/同名项目会被拒绝（先 harness_forget_project）。',
  parameters: {
    dir: { type: 'string', required: true, description: '项目工作目录绝对路径（必须已存在）' },
    name: { type: 'string', description: '项目名（默认取目录名，只能含字母/数字/下划线/连字符）' },
    genre: { type: 'string', description: '品类 id（packs/ 下，如 puzzle / strategy-roguelike；缺省 custom）' },
    role: { type: 'string', enum: ['game', 'toolkit'], description: '项目角色：game=游戏设计项目（默认）/ toolkit=工具·框架开发项目' },
    coreAdd: { type: 'array', items: { type: 'string' }, description: '核心池新增原子 id 列表' },
    coreRemove: { type: 'array', items: { type: 'string' }, description: '核心池移除原子 id 列表' },
    divergentAdd: { type: 'array', items: { type: 'string' }, description: '发散池新增原子 id 列表' },
    divergentRemove: { type: 'array', items: { type: 'string' }, description: '发散池移除原子 id 列表' },
    notes: { type: 'string', description: '画像备注（覆盖原因）' },
    registerOnly: { type: 'boolean', description: '只注册不生成协议文件（项目已有自己的 AGENTS.md）' },
  },
  output: { schema: { type: 'json' }, render: jsonRender },
  execute: (args: { dir: string; name?: string; genre?: string; role?: 'game' | 'toolkit'; coreAdd?: string[]; coreRemove?: string[]; divergentAdd?: string[]; divergentRemove?: string[]; notes?: string; registerOnly?: boolean }) =>
    toJson(initProject(args)),
})

/** 单个已接入项目的健康度详情（画像 + runs 检查点 + 回写警示）。 */
async function projectStatus(project: string): Promise<unknown> {
  const result = await readProjects()
  if (!result.ok) return result
  const entry = result.projects.find(item => item.project === project)
  if (entry === undefined) return { ok: false, error: '未找到已接入项目: ' + project, root: result.root }
  const payload: Record<string, unknown> = {
    ok: true,
    root: result.root,
    project: entry.project,
    profile: entry.profile,
    health: entry.health,
  }
  if (entry.error !== undefined) payload.error = entry.error
  return payload
}

const projectStatusTool = defineTool({
  name: 'harness_project_status',
  description: '返回单个已接入项目的动态健康度：画像（品类/覆盖配置）、runs/ 检查点完整性（00-fact-sheet…05-review）、最近 run、叙事链回写警示。设计 run 前后查询它来确认项目当前状态。只读。',
  parameters: {
    project: { type: 'string', required: true, description: '项目名（projects/ 下注册名）' },
  },
  output: { schema: { type: 'json' }, render: jsonRender },
  isConcurrencySafe: () => true,
  execute: (args: { project: string }) => toJson(projectStatus(args.project)),
})

const forgetTool = defineTool({
  name: 'harness_forget_project',
  description: '移除对某项目的关注：删除全局骨架 projects/<name>/project-profile.json 注册，并把项目内 .gamedev-harness.json 标记为 active:false。不删除项目内任何设计文件。',
  parameters: {
    project: { type: 'string', required: true, description: '项目名' },
  },
  output: { schema: { type: 'json' }, render: jsonRender },
  execute: (args: { project: string }) => toJson(forgetProject(args.project)),
})

// ---------------------------------------------------------------- run 流转（L2.1）

const runStartTool = defineTool({
  name: 'harness_run_start',
  description: '开始一个设计 run（半自动白盒状态机）：建 runs/<日期>-<任务名>/ 目录、写 run-state.json，并返回上下文注入包（task 检测结果 + 流水线阶段/原子清单 + 判据清单 + 叙事链最近 3 条 + 品类包 + 项目画像）。同名 run 已存在时返回断点续跑状态。agent 可自由跳步改序（原子自由排列不受限）。',
  parameters: {
    project: { type: 'string', required: true, description: '已接入的项目名' },
    title: { type: 'string', required: true, description: '任务名（run 目录名的一部分，如 储君系列补强）' },
    task: { type: 'string', description: 'task 类型：unit-design（默认）/ incubation / design-review / 自定义' },
    pipeline: { type: 'string', description: '流水线 id（pipelines/ 下，如 card-batch-design）；缺省按 task 映射' },
  },
  output: { schema: { type: 'json' }, render: jsonRender },
  execute: (args: { project: string; title: string; task?: string; pipeline?: string }) =>
    toJson(runStart({ project: args.project, title: args.title, task: args.task, pipeline: args.pipeline })),
})

const runCheckpointTool = defineTool({
  name: 'harness_run_checkpoint',
  description: '阶段检查点：验证当前阶段产出文件存在（前缀匹配），推进 run 状态，返回下一阶段提示（原子清单 + 产出格式）。阶段可任意推进/跳步。',
  parameters: {
    project: { type: 'string', required: true, description: '项目名' },
    run: { type: 'string', required: true, description: 'run 目录名（如 2026-08-22-储君系列补强，可传前缀）' },
    stage: { type: 'string', required: true, description: '阶段 id（如 01-concept）' },
    note: { type: 'string', description: '检查点备注' },
  },
  output: { schema: { type: 'json' }, render: jsonRender },
  execute: (args: { project: string; run: string; stage: string; note?: string }) =>
    toJson(runCheckpoint({ project: args.project, run: args.run }, args.stage, args.note)),
})

const reviewInputSchema = {
  scores: {
    type: 'object', additionalProperties: true, description: '骨架三块评分 { mechanics, player, philosophy, total, notes }',
  },
  atoms: {
    type: 'array', items: { type: 'object', additionalProperties: true }, description: '原子使用记录 [{ id, stage, effect, note }]',
  },
  verdicts: {
    type: 'array', items: { type: 'object', additionalProperties: true }, description: '判据审查 [{ id, result, note }]',
  },
  newAtom: {
    type: 'object', additionalProperties: true, description: '新原子提议 { name, slug, primitive, rationale, audit }',
  },
  suggestions: {
    type: 'array', items: { type: 'string' }, description: '判据修正/骨架修改建议',
  },
} as const

const runReviewTool = defineTool({
  name: 'harness_run_review',
  description: '阶段 5 回顾：把填写的结构化回顾（三块评分/原子使用记录/判据审查/新原子提议四维审计/修正建议）组装为 05-review.md 写入 run 目录。只写本 run，不动全局。',
  parameters: {
    project: { type: 'string', required: true, description: '项目名' },
    run: { type: 'string', required: true, description: 'run 目录名' },
    ...reviewInputSchema,
  },
  output: { schema: { type: 'json' }, render: jsonRender },
  execute: (args: { project: string; run: string } & ReviewInput) =>
    toJson(runReview({ project: args.project, run: args.run }, args)),
})

const runWritebackTool = defineTool({
  name: 'harness_run_writeback',
  description: '回写义务宿主化：把回顾结果回写到全局骨架——叙事链追加条目（做了什么/关键决策/搁置/长出的东西/原子使用明细）、判据有效性记录追加到 verdicts/<判据>.md 表。只追加不覆盖。',
  parameters: {
    project: { type: 'string', required: true, description: '项目名' },
    run: { type: 'string', required: true, description: 'run 目录名' },
    narrative: {
      type: 'object', additionalProperties: true,
      description: '叙事摘要 { summary, decisions[], deferred[], grown[] }',
    },
    atoms: {
      type: 'array', items: { type: 'object', additionalProperties: true }, description: '原子使用明细 [{ id, stage, effect }]',
    },
    verdicts: {
      type: 'array', items: { type: 'object', additionalProperties: true }, description: '判据有效性 [{ id, result, note }]',
    },
  },
  output: { schema: { type: 'json' }, render: jsonRender },
  execute: (args: { project: string; run: string } & ReviewInput) =>
    toJson(runWriteback({ project: args.project, run: args.run }, args)),
})

const runStatusTool = defineTool({
  name: 'harness_run_status',
  description: '查询一个 run 的当前状态：阶段进度、历史事件、产出文件清单。断点续跑/审计用。',
  parameters: {
    project: { type: 'string', required: true, description: '项目名' },
    run: { type: 'string', required: true, description: 'run 目录名（可传前缀）' },
  },
  output: { schema: { type: 'json' }, render: jsonRender },
  isConcurrencySafe: () => true,
  execute: (args: { project: string; run: string }) => toJson(runStatus({ project: args.project, run: args.run })),
})

const runsListTool = defineTool({
  name: 'harness_runs_list',
  description: '列出项目下全部设计 run 的摘要（目录名、阶段进度、完成态、产出文件清单）。' + runStatusTool.description,
  parameters: {
    project: { type: 'string', required: true, description: '项目名' },
  },
  output: { schema: { type: 'json' }, render: jsonRender },
  isConcurrencySafe: () => true,
  execute: (args: { project: string }) => toJson(listRuns(args.project)),
})

const recallTool = defineTool({
  name: 'harness_recall',
  description: 'BM25 检索记忆河（双轨检索字面轨）：中文自然语言查询叙事链/判据/原子/决策/reviews/项目画像/run 检查点，返回相关段落（来源路径 + 标题 + 摘要 + 评分）。设计 run 开始前查询"以前怎么想的、踩过什么坑"——记忆流改变起点。',
  parameters: {
    query: { type: 'string', required: true, description: '中文自然语言查询（如 失败惩罚 / 卡牌碾压 / 心理模拟）' },
    limit: { type: 'integer', description: '返回条数（默认 5，上限 30）' },
    scope: { type: 'string', description: '限定范围：atoms/verdicts/pipelines/packs/memory/decisions/projects/reviews/skeleton/runs（缺省全部）' },
  },
  output: { schema: { type: 'json' }, render: jsonRender },
  isConcurrencySafe: () => true,
  execute: (args: { query: string; limit?: number; scope?: string }) => toJson(recall(args.query, args.limit ?? 5, args.scope)),
})

const atomProposeTool = defineTool({
  name: 'harness_atom_propose',
  description: '新原子提议（GOVERNANCE 阶段5固定提问的落地）：四维审计（铁律/最小性/可观测/正交）→ 创建 atoms/skills/<slug>.md（[候选]）+ 初始化 metrics/_INDEX.json 方向信号。审计不完整会拒绝。',
  parameters: {
    name: { type: 'string', required: true, description: '原子名称（中文，如 起承转合编排）' },
    slug: { type: 'string', required: true, description: '英文 slug（小写字母/数字/连字符，如 kishotenketsu）' },
    primitive: { type: 'string', required: true, description: '唯一挂原语（atoms/ 下原语文件名，如 sequencing）' },
    oneLiner: { type: 'string', required: true, description: '一句话：这个原子干什么' },
    instructions: { type: 'string', required: true, description: '操作指引（怎么执行，面向生成而非验证）' },
    rationale: { type: 'string', required: true, description: '创建理由（为什么值得固化为新原子）' },
    audits: { type: 'object', additionalProperties: true, description: '四维审计 { ironRule, minimality, observable, orthogonality }' },
  },
  output: { schema: { type: 'json' }, render: jsonRender },
  execute: (args: AtomProposeInput) => toJson(atomPropose(args)),
})

const verdictProposeTool = defineTool({
  name: 'harness_verdict_propose',
  description: '判据升格：把 run review 里"应升格为全局判据"的建议落地——创建 verdicts/<slug>.md（内容/依据/适用/反面/有效性记录）并更新 verdicts/_FORMAT.md 判据索引表（[候选]）。',
  parameters: {
    name: { type: 'string', required: true, description: '判据名称（中文）' },
    slug: { type: 'string', required: true, description: '英文 slug（小写字母/数字/连字符）' },
    content: { type: 'string', required: true, description: '一句话可执行的判断标准' },
    basis: { type: 'string', description: '推导依据（理论/案例/复盘）' },
    applies: { type: 'string', description: '品类 tag + 场景（如 puzzle / strategy-roguelike）' },
    counter: { type: 'string', description: '什么情况下该判据会带偏' },
    evidence: { type: 'string', description: '升格证据（哪个 run/项目验证过）' },
  },
  output: { schema: { type: 'json' }, render: jsonRender },
  execute: (args: VerdictProposeInput) => toJson(verdictPropose(args)),
})

const scoresTool = defineTool({
  name: 'harness_scores',
  description: '评分趋势：解析全部已接入项目 run 的 05-review.md 评分（机制效果/玩家体验/设计哲学/总分），按日期倒序。设计复盘、度量累积（"能比能累积的标尺"）用。只读。',
  parameters: {},
  output: { schema: { type: 'json' }, render: jsonRender },
  isConcurrencySafe: () => true,
  execute: () => toJson(readScores()),
})

const sourcesTool = defineTool({
  name: 'harness_sources_list',
  description: '来源注册表（sources/_INDEX.md）：外部输入沉淀的溯源清单——每条来源的类型/标题/链接/提取日期/沉淀产物（原子/判据/骨架条目）。knowledge-sinking 查重与「来路」追溯用。只读。',
  parameters: {},
  output: { schema: { type: 'json' }, render: jsonRender },
  isConcurrencySafe: () => true,
  execute: () => toJson(readSources()),
})

export function apply(ctx: Context): void {
  // books 读取依赖工作区注册表（books/ 是工作目录级簿记，跨工作区聚合书架）。
  const booksTool = defineTool({
    name: 'harness_books_list',
    description: '书架：跨工作区聚合全部 books/<slug>/book.json 书级状态机——每本书的进度（已读/总节）、状态、游标（读到哪）、产出合计（判据/骨架/原子/经验/弃）、最近阅读时间与读书日志最近轮次。reading task 选书/续读前查询。只读。',
    parameters: {},
    output: { schema: { type: 'json' }, render: jsonRender },
    isConcurrencySafe: () => true,
    execute: () => toJson(readBooks(ctx.workspaceRegistry?.list() ?? [])),
  })

  // --- tools（可逆：ctx.effect 卸载时注销全部工具）---
  ctx.effect(() => {
    const disposers = [
      ctx.tools.register(statusTool),
      ctx.tools.register(atomsTool),
      ctx.tools.register(verdictsTool),
      ctx.tools.register(projectsTool),
      ctx.tools.register(narrativeTool),
      ctx.tools.register(initTool),
      ctx.tools.register(projectStatusTool),
      ctx.tools.register(forgetTool),
      ctx.tools.register(runStartTool),
      ctx.tools.register(runCheckpointTool),
      ctx.tools.register(runReviewTool),
      ctx.tools.register(runWritebackTool),
      ctx.tools.register(runStatusTool),
      ctx.tools.register(runsListTool),
      ctx.tools.register(recallTool),
      ctx.tools.register(atomProposeTool),
      ctx.tools.register(verdictProposeTool),
      ctx.tools.register(scoresTool),
      ctx.tools.register(sourcesTool),
      ctx.tools.register(booksTool),
    ]
    return () => {
      for (const dispose of disposers) dispose()
    }
  }, 'gamedev-harness-dashboard: tools')

  // --- routes（可逆：ctx.effect 卸载时注销全部路由）---
  ctx.effect(() => {
    const disposers = makeRoutes(ctx.workspaceRegistry).map(route => ctx.webServer.register(route))
    return () => {
      for (const dispose of disposers) dispose()
    }
  }, 'gamedev-harness-dashboard: routes')

  // --- 会话启动链（可逆：热重载安全）---
  ctx.effect(() => {
    const dispose = setupSessionBootstrap(ctx)
    return () => dispose()
  }, 'gamedev-harness-dashboard: session-bootstrap')

  ctx.logger?.info?.('[gamedev-harness-dashboard] 已挂载：20 个 harness_* 工具 + /api/gamedev-harness（run 流转 + BM25 检索 + 骨架生长 + 来源/书架）+ 工作区感知预设绑定')
}
