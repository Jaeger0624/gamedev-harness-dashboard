/**
 * gamedev-harness-dashboard — harness project writer.
 *
 * Opt-in project bootstrap: 把选定的游戏项目工作目录「注入」harness——
 * 生成 AGENTS.md 运行协议（指向全局骨架）、.gamedev-harness.json 接入元数据、
 * runs/ 检查点目录，并在全局骨架 projects/<name>/ 注册 project-profile.json。
 * 未注入的项目完全不受影响。写入范围：用户指定的项目目录 + $HARNESS/projects。
 */

import { access, mkdir, readFile, rm, rmdir, writeFile } from 'node:fs/promises'
import { basename, join, resolve } from 'node:path'
import { harnessRoot } from './reader.ts'

export interface InitOptions {
  /** 项目工作目录（绝对路径，必须存在）。 */
  dir: string
  /** 项目名（默认取目录名）。 */
  name?: string
  /** 品类（packs/ 下的品类 id，如 puzzle / strategy-roguelike）。 */
  genre?: string
  /** 项目角色：game=游戏设计项目（设计流水线/判据/原子）；toolkit=工具/框架开发项目（版本纪律/ADR/契约维护，不背设计义务）。 */
  role?: 'game' | 'toolkit'
  coreAdd?: string[]
  coreRemove?: string[]
  divergentAdd?: string[]
  divergentRemove?: string[]
  notes?: string
  /** 只注册不生成协议文件（项目已有自己的 AGENTS.md 时）。 */
  registerOnly?: boolean
}

export interface InitResult {
  ok: true
  project: string
  dir: string
  genre: string
  role: 'game' | 'toolkit'
  generated: string[]
  skipped: string[]
}

export interface WriterFail {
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

/** Toolkit 角色（工具/框架开发项目）的 AGENTS.md 开发协议变体。 */
function toolkitTemplate(opts: { project: string; root: string }): string {
  return `# AGENTS.md — ${opts.project} 运行协议（toolkit：工具/框架开发项目）

> 本文件由 gamedev-harness-dashboard 生成（接入 harness 的运行时入口）。任何 agent 进入本项目，必须先读本文件。
> 全局骨架挂载点：\`${opts.root}\`（记作 \`$HARNESS\`）。骨架本体跨项目唯一。
> **项目角色 = toolkit**：本仓库服务于 harness 自身（框架/插件/契约/开发）——**不适用**游戏设计流水线、判据挂载、检查点与减法义务（那些属于 game 角色项目）。

## 0.0 启动铁律（2026-08-24 定案）

任何会话启动**按序执行**：①读本文件（运行时协议，toolkit 角色）②**读 \`$HARNESS/FRAMEWORK-MIND.md\` 完整段**（架构精神/三实体矩阵/红线——不得跳）③按任务数据入口恢复（开发→git status/ADR 索引；读书→book.json+日志）④本轨规范（harness-dev→§2 注入；涉及原子判定→GOVERNANCE 四维+边界四问）。
**启动自检**：①三实体（骨架/判据/原子）区别一句话？②本次判定依据是执行文本还是名字？

## 0. 最高原则

harness 不替你思考。它只改变出发时的起点与方向。本协议让"按流程走"不依赖执行者自觉。
框架的记忆流同样服务开发类仓库：关键决策照常进 ADR、日常迭代照常回写叙事链。

## 1. Task 检测（每次接到任务时）

| 触发信号（用户意图） | Task 类型 | 处置 |
|---|---|---|
| 涉及框架/插件/契约/骨架结构/协议文件的改动 | \`harness-dev\` | 走本协议 §2–§4（开发义务） |
| 偶发的游戏设计内容（卡牌/关卡/机制） | \`unit-design\` | 可选：走 \`$HARNESS/pipelines/\`（需显式声明，默认不适用） |
| 以上皆非（问答/资料/杂项） | \`free\` | 不挂义务 |

若无法判断：**问用户，不要猜**。

## 2. 上下文注入（harness-dev 必读，按序）

1. 本文件（运行协议，toolkit 角色）
2. 本仓库的适配契约（插件的 \`ADAPTER.md\` 或等价契约文档——唯一耦合面）
3. \`$HARNESS/decisions/_INDEX.md\` + 相关 ADR（架构决策记录：先看以前怎么决策的）
4. \`$HARNESS/memory/narrative-chain/_MAIN.md\` 最近 3 条（记忆流：上次从哪出发）
5. 代码库状态（git status / 最近提交 / 未提交变更）

**明确不读**：设计流水线、品类包、原子编排（除非任务显式涉及它们）。

## 3. 开发义务（harness-dev 适用）

1. **版本纪律**：每次变更提交（conventional commits）；全局骨架每次回写后提交
2. **ADR 记录**：关键决策/翻案/架构取舍 → \`$HARNESS/decisions/<日期>-<主题>.md\`（格式见 _INDEX.md 头部）
3. **契约维护**：任何骨架格式/流程文件的变化 → 同步更新对应适配契约（如 ADAPTER.md 的版本联动节）
4. **叙事链回写**：决策摘要/长出的东西 → \`$HARNESS/memory/narrative-chain/_MAIN.md\`（append-only；toolkit/框架/读书=全局链）
5. **明确不适用**：设计判据挂载、检查点义务、减法义务（与 game 角色分界）

## 4. 骨架缺口登记

- 执行中发现的骨架缺口（流水线缺失/判据缺失/原子缺失）→ 记录到 \`$HARNESS/reviews/\` 或提出新判据候选，禁止静默绕过。

## 5. 版本纪律

- 本仓库每次变更提交（conventional commits）；全局骨架每次回写后提交。
`
}

/** 生成项目根目录的 AGENTS.md 运行协议（指向全局骨架）。 */
function agentsTemplate(opts: { project: string; root: string; dir: string; genre: string; core: string[]; divergent: string[] }): string {
  const coreLine = opts.core.length > 0 ? opts.core.join('、') : '（按品类包默认）'
  const divergentLine = opts.divergent.length > 0 ? opts.divergent.join('、') : '（按品类包默认）'
  return `# AGENTS.md — ${opts.project} 运行协议

> 本文件由 gamedev-harness-dashboard 生成（接入 harness 的运行时入口）。任何 agent（WorkBuddy / Codex / Claude Code / DSH 等）进入本项目，必须先读本文件，并按本文件定义的协议行动。
> 全局骨架挂载点：\`${opts.root}\`（以下记作 \`$HARNESS\`）。骨架本体跨项目唯一，判据/原子的评分与演化只发生在全局层。

## 0.0 启动铁律（2026-08-24 定案：防"新会话忘记架构精神"）

任何会话启动**按序执行**，顺序不得颠倒：
1. 读本文件（运行时协议）
2. **读 \`$HARNESS/FRAMEWORK-MIND.md\` 完整段**（架构精神/三实体矩阵/红线——不得跳、不得只读指针）
3. 按任务数据入口恢复（设计→run 检查点+叙事链；读书→book.json+读书日志+书地图）
4. 本轨规范（unit-design/design-review→流水线+管道当前阶段指定原子/判据；reading→READING-PROTOCOL §1+§3.3；涉及原子判定→GOVERNANCE 四维+边界四问）

**启动自检**（说不出口=未完成启动）：①三实体（骨架/判据/原子）区别一句话？②本次判定依据是执行文本还是名字？

## 0. 最高原则（不可妥协）

harness 不替你思考。它只改变你出发时的**起点**（记忆/上下文）与**方向**（判据/方法/原子编排）。
本协议存在的唯一理由：让"按流程走"不依赖执行者的自觉。以下每一步都是义务，不是建议。

## 1. Task 检测（每次接到任务时执行）

| 触发信号（用户意图） | Task 类型 | 进入流水线 |
|---|---|---|
| 设计卡牌/单位/遗物/事件等**具体设计单元** | \`unit-design\` | \`$HARNESS/pipelines/card-batch-design.md\` |
| 探讨玩法/立项/概念孵化/未定方向的发散 | \`incubation\` | \`$HARNESS/pipelines/incubation.md\` |
| 审查/修改/迭代已有设计产出 | \`design-review\` | 定位原 run 的检查点，从对应阶段续走 |
| 以上皆非（闲聊/问答/资料查询） | \`free\` | 不走流水线，但仍适用 §3 义务 |

若无法判断：**问用户，不要猜**。Task 判定错误会污染整条流水线的上下文。

## 2. 上下文注入规则（按 task）

**\`unit-design\` / \`design-review\` 必读**（按序）：
1. 本文件（运行协议）
2. \`$HARNESS/HARNESS.md\`（总纲与白盒五原理）
3. 叙事链最近 3 条（按当前作用域：项目链 \`${opts.dir}/narrative-chain.md\` + 全局链 \`$HARNESS/memory/narrative-chain/_MAIN.md\`；框架/读书 = 全局链；归档区默认不注入）
4. \`$HARNESS/packs/${opts.genre}/PACK.md\`（原子编排与品类判据）
5. 流水线文件（阶段与原子清单）
6. 流水线当前阶段指定的原子文件 \`$HARNESS/atoms/*.md\`、判据文件 \`$HARNESS/verdicts/*.md\`
7. 三实体使用时刻表 \`$HARNESS/atoms/GOVERNANCE.md\`（理解=骨架/判断=判据/动作=原子——注入包裁剪后的骨架仅作理解层）

**明确不读**（上下文腐烂治理）：
- \`runs/\` 下其他任务的存档（除非当前 task 明确引用）
- 与当前设计对象无关的品类包
- 环境原况、磁盘状态等与"当下设计判断"无关的噪音

**\`incubation\` 必读**：本文件、HARNESS.md、当前作用域叙事链最近 3 条。原子池按需发散，不定清单。

## 交流规范（默认条款，项目可覆盖；2026-08-24 用户定稿）

- **说人话优先**：给用户的一切先用自然语言讲明白；术语首次出现用一句话解释（例："控制光谱"＝作者写死 vs 玩家自由的连续轴）；黑话裸用＝不合格。
- **先结论后依据**：回答先给结论/你的判断，再补推理；**表格/术语堆砌是产出物，不是对话**——对话不用规程文体。
- **像同事聊天**：专业、直白、不绕弯；文档语言（协议/产出）与对话语言分离。
- 每轮结论落盘后确认可见性（"已记录"）。

## 3. 义务条款（所有非 free task 适用）

1. **检查点义务**：流水线每完成一个阶段，产出文件写入 \`runs/<YYYY-MM-DD>-<任务名>/\`，文件名对齐阶段编号（\`00-fact-sheet\` … \`05-review\`）。禁止跳阶段、禁止合并产出。
2. **判据挂载义务**：设计初稿中每个关键决策必须挂至少一条 \`$HARNESS/verdicts/\` 判据作为依据；无判据可挂时，在回顾阶段提出新判据候选。
3. **回写义务**（阶段 5 回顾自检时执行）：
   - 原子使用记录追加到当前作用域叙事链（项目 run：项目链 \`${opts.dir}/narrative-chain.md\`；框架/读书：\`$HARNESS/memory/narrative-chain/_MAIN.md\`）对应条目的"原子使用明细"段
   - 判据有效性记录追加到 \`$HARNESS/verdicts/<对应判据>.md\`
   - 叙事摘要追加到当前作用域叙事链（格式见 \`$HARNESS/memory/narrative-chain/_MAIN.md\` 头部；项目 run 同时写项目链）
4. **事实义务**：设计对象的事实信息（现有机制/卡池/社区共识）必须先检索核实，禁止臆测。检索结论入 \`00-fact-sheet.md\` 并注明来源。
5. **减法义务**：终稿前必须逐效果自问"删掉它快乐会不会塌"，减法记录入终稿。
6. **harness-dev 义务**（本文件/协议改动适用）：conventional commits + ADR（\`$HARNESS/decisions/\`）+ 契约维护（ADAPTER.md 版本联动）+ 叙事链回写。
7. **挂载前验真**（2026-08-24 立规）：任何判据/骨架引用先验证 slug 存在且内容匹配执行文本——判据对 \`$HARNESS/verdicts/\`，骨架对注入清单正式条目名；**禁止按名字挂载**（红线 2）。
8. **骨架留痕**（2026-08-24）：run 产出文档涉及骨架概念处写正式条目名（挂载表「挂载」列区分 判据/骨架）——消除「骨架暗用」。
9. **决策时挂载**（2026-08-24）：关键决策点**当场**内联挂载（如「（挂：\`mechanic-serves-experience\`——理由）」），替代事后回填——白盒「每个决策可追溯」。
10. **原子执行记录**（2026-08-24）：流水线执行中**实际用到**哪个原子，随阶段产出记一行：\`步骤：<动作>｜原子：<slug>｜产出：<影响/观测>\`——与 PACK 编排（计划）严格区分；05-review 原子使用表从执行记录聚合，禁止纯回忆回填。
11. **写作纪律**（2026-08-24）：因果自洽先于结构——禁止为满足总结出的结构硬编情节；切片/叙事产出先过两问：事件间因果对得上吗？抽掉结构故事还成立吗？
12. **流程观察与圈选**（2026-08-24 框架升级阶段 3：制度壳——流程在 run 中诞生→圈选→模板化）：run 执行中遇到**摩擦/失败/被纠正/有效模式**，当场记一行到当前阶段产出末尾的「流程观察」小节（格式：\`流程观察：<现象>｜<类型：摩擦/失败/被纠正/有效模式>\`——只记事实不加工、不普适化、不判责）；run 结束随 05-review 做**圈选**：观察清单化 → 用户逐条裁决 **沉淀/弃/改** → 沉淀项过「沉淀验收三问」（①落哪条模板动作链？②新项目继承链哪一环？③答不出=沉淀未完成）；圈选结果回写叙事链（红线 7：未经用户确认不得普适化）。

## 内容生命周期落位（2026-08-24 用户裁决，全生命周期适用)

| 内容态 | 归属 | 说明 |
|---|---|---|
| run 过程细节 | \`runs/<日期>-<任务>/\` | 簿记（问卷/切片/打分/复盘素材）——框架层 |
| 脑暴方案（未定稿候选） | \`docs/脑暴方案/\`（项目层） | 候选态，不作事实源；转正前不提升 |
| 设计文档 / 定稿 | 对应专项域（如 \`docs/玩法设计/设计/\`） | 转正后才提升 |
| 决策纪录片 | 项目 \`narrative-chain.md\` | run 完成后写入 |
| 跨 run 规范与教训 | 全局记忆 / \`$HARNESS\` 模式层 | 观察出的规范先经用户确认才能固化（红线 7） |

> 落盘前先查项目 \`docs/README.md\` 职责矩阵——禁止凭直觉放位置。

## 4. 品类与原子覆盖（本项目画像）

- 品类：\`${opts.genre}\`（包：\`$HARNESS/packs/${opts.genre}/PACK.md\`）
- 核心原子：${coreLine}
- 发散原子：${divergentLine}
- 以全局画像 \`$HARNESS/projects/${opts.project}/project-profile.json\` 为权威；如需调整覆盖，改全局画像并在本段同步。

## 5. 接入与适配层产物（由 DSH 适配器写入）

- \`.gamedev-harness.json\`：本项目的 harness 接入连接件（项目名/品类/工作目录/激活状态）——由 gamedev-harness-dashboard 维护；改画像请到全局 \`$HARNESS/projects/\` 下。
- \`runs/<日期>-<任务>/run-state.json\` 与 \`run-context.md\`：run 状态机簿记与注入快照（DSH 适配层产物，非骨架语义；其他宿主环境可不使用）。

## 6. 骨架缺口登记（执行中遇到即记录）

- 执行中遇到的骨架缺口（流水线缺失/原子缺失/判据缺失）记录到 \`$HARNESS/reviews/\` 或提出新判据候选，禁止静默绕过。

## 7. 版本纪律

- 本仓库（项目仓）：框架文档 + runs/ 存档，每次 run 完成后提交
- 全局骨架（\`$HARNESS\`）：每次回写后提交
- Commit message 遵循 conventional commits（feat/fix/docs/refactor/chore）
`
}

/** 项目叙事链骨架（分层记忆：项目私有决策史；全局链只记框架/读书/跨项目）。 */
function chainTemplate(opts: { project: string }): string {
  return `# 叙事链（narrative-chain）· ${opts.project}

> Append-only。每条记录 = 一次设计 run 的"纪录片"：做了什么决策、为什么、搁置了什么。
> **本文件 = 项目链**（该项目私有决策史；框架/读书/跨项目 → 全局链 \`$HARNESS/memory/narrative-chain/_MAIN.md\`）。
> **读取规则**：进入设计 task 时读**当前作用域**最近 3 条（项目 run = 本链 + 全局链）+ 按主题检索。
> **出发自**：每条可带 \`出发自：<日期+标题>\`；推翻旧决策时指向被推翻条目（对方标注 ⏳已取代）；归档判定 = 是否仍被活跃条目出发引用。
> **归档**：主题终了 + 无活跃引用 → 回写时提议「归档候选」→ 用户确认 → 移全局 \`archive/\`（可溯源不占来路）。
> 原始证据在对应 run 的检查点存档里，此处只存"来路"。
> 格式：

\`\`\`
## [日期] 任务名（域标签 / 品类 / 流水线）
- 出发自：<日期+标题，可空 = 全新主题起点>
- 做了什么：一句话
- 关键决策与理由：2-4 条
- 搁置/遗留：当时没做、为什么
- 长出的东西：新判据/新原子/骨架修改（附路径）
\`\`\`

域标签：\`[project:<slug>]\` 本项目 run。

---

（首条记录 = 首次设计 run 开始时写入。）
`
}

/** 把项目目录注入 harness：生成协议文件 + 接入元数据 + runs/ + 全局注册。 */
export async function initProject(options: InitOptions): Promise<InitResult | WriterFail> {
  const root = harnessRoot()
  const dir = resolve(options.dir)
  const project = (options.name ?? basename(dir)).trim()
  const genre = (options.genre ?? '').trim() || 'custom'

  if (!await exists(dir)) return { ok: false, error: '目录不存在: ' + dir }
  if (!/^[A-Za-z0-9_-]+$/.test(project)) return { ok: false, error: '项目名只能包含字母/数字/下划线/连字符: ' + project }

  const profilePath = join(root, 'projects', project, 'project-profile.json')
  if (await exists(profilePath)) {
    return { ok: false, error: '全局骨架已注册同名项目（projects/' + project + '）。如需重新接入，先移除关注（harness_forget_project）' }
  }

  const markerPath = join(dir, '.gamedev-harness.json')
  if (await exists(markerPath)) {
    let active = true
    try {
      const marker = JSON.parse(await readFile(markerPath, 'utf8')) as { active?: boolean }
      active = marker.active !== false
    } catch { /* 损坏的标记按 active 处理 */ }
    if (active) return { ok: false, error: '该目录已接入 harness（.gamedev-harness.json active）。如需重新接入，先移除关注' }
  }

  const generated: string[] = []
  const skipped: string[] = []
  const overrides = {
    core_atoms_add: options.coreAdd ?? [],
    core_atoms_remove: options.coreRemove ?? [],
    divergent_atoms_add: options.divergentAdd ?? [],
    divergent_atoms_remove: options.divergentRemove ?? [],
    notes: options.notes ?? '',
  }

  const role = options.role === 'toolkit' ? 'toolkit' : 'game'

  if (options.registerOnly !== true) {
    const agentsPath = join(dir, 'AGENTS.md')
    if (await exists(agentsPath)) {
      skipped.push(agentsPath)
    } else {
      const template = role === 'toolkit'
        ? toolkitTemplate({ project, root: root.replaceAll('\\', '/') })
        : agentsTemplate({
          project,
          root: root.replaceAll('\\', '/'),
          dir: dir.replaceAll('\\', '/'),
          genre,
          core: overrides.core_atoms_add,
          divergent: overrides.divergent_atoms_add,
        })
      await writeFile(agentsPath, template, 'utf8')
      generated.push(agentsPath)
    }
  }

  const runsDir = join(dir, 'runs')
  await mkdir(runsDir, { recursive: true })
  generated.push(runsDir)

  // Project narrative chain (layered memory: project = own chain; global chain
  // only for framework/reading/cross-project). Created once at bootstrap.
  const chainPath = join(dir, 'narrative-chain.md')
  if (!await exists(chainPath)) {
    await writeFile(chainPath, chainTemplate({ project }), 'utf8')
    generated.push(chainPath)
  }

  const marker = {
    project,
    dir,
    genre,
    role: role,
    harnessRoot: root,
    active: true,
    activatedAt: new Date().toISOString(),
    overrides,
  }
  await writeFile(markerPath, JSON.stringify(marker, null, 2) + '\n', 'utf8')
  generated.push(markerPath)

  const profile = {
    project,
    genre,
    role,
    dir,
    activatedAt: marker.activatedAt,
    overrides,
  }
  await mkdir(join(root, 'projects', project), { recursive: true })
  await writeFile(profilePath, JSON.stringify(profile, null, 2) + '\n', 'utf8')
  generated.push(profilePath)

  return { ok: true, project, dir, genre, role, generated, skipped }
}

/** 移除对某项目的关注：删全局注册，项目内标记置 active:false（不删项目文件）。 */
export async function forgetProject(project: string): Promise<{ ok: true; project: string; removed: string[] } | WriterFail> {
  const root = harnessRoot()
  const cleaned = project.trim()
  if (!/^[A-Za-z0-9_-]+$/.test(cleaned)) return { ok: false, error: '项目名不合法: ' + project }

  const profilePath = join(root, 'projects', cleaned, 'project-profile.json')
  const removed: string[] = []

  let dir: string | undefined
  try {
    const profile = JSON.parse(await readFile(profilePath, 'utf8')) as { dir?: string }
    dir = typeof profile.dir === 'string' ? profile.dir : undefined
  } catch { /* 无画像也继续 */ }

  await rm(profilePath, { force: true })
  removed.push(profilePath)

  // 卸载即净：profile 删除后 projects/<name>/ 若已空则一并移除，
  // 否则目录扫描（readProjects）会残留一条「缺少 project-profile.json」的幽灵条目。
  const projectDir = join(root, 'projects', cleaned)
  try {
    await rmdir(projectDir)
    removed.push(projectDir)
  } catch { /* 非空（用户放了其他文件）则保留 */ }

  if (dir !== undefined) {
    const markerPath = join(dir, '.gamedev-harness.json')
    try {
      const marker = JSON.parse(await readFile(markerPath, 'utf8')) as Record<string, unknown>
      marker.active = false
      await writeFile(markerPath, JSON.stringify(marker, null, 2) + '\n', 'utf8')
      removed.push(markerPath)
    } catch { /* 标记缺失/损坏则跳过 */ }
  }

  return { ok: true, project: cleaned, removed }
}
