# ADAPTER.md — DSH 适配契约

> **两个产品、契约协同**：gamedev-harness（框架，方法体系产品）与 gamedev-harness-dashboard（插件，DSH 适配产品）独立仓库、独立迭代、独立发布节拍——改一方不需要另一方配合。
> 唯一耦合面是**文件格式契约**（本文档）：框架保证格式稳定（内容随便长），插件保证按格式读写（实现随便改）。契约变更走「版本联动」节，是有意的协商变更，不是日常耦合。

## 定位：三方模型（为什么插件存在）

视频观点：从零自定义 harness 最好——但真正该**个人化的是方法内容**（判断标准、技能原子、编排），不是工程实现。
DSH 本身就是通用 harness 工程平台，插件是**接驳层**：让框架的方法内容在 DSH 的工程能力上流转。

```
DSH（工程平台）                框架 gamedev-harness（方法体系）        插件（接驳层）
记忆/会话持久化/子agent/     判据/原子/品类包/流水线/叙事链        把框架流转映射为 DSH 工具/API/面板
技能/任务/通知/权限          （~/.gamedev-harness，Mardown 唯一来源）  不定义框架语义，只执行语义
```

**视频五大支柱 × DSH 原生能力的映射**（接驳哲学的论证）：

| 视频支柱 | 框架侧（方法内容） | DSH 侧（工程能力） | 插件接驳 |
|---|---|---|---|
| 记忆流 | narrative-chain.md（权威）| 会话持久化 / mnemon 记忆空间 | 检索（BM25 已做；向量轨接 mnemon，不自建）|
| 方法体系 | verdicts/ + skeleton/ | — | 判据挂载检查 / 生长工具 |
| 技能原子 | atoms/（10 原语 + 技能原子）| dsh skill 机制（注入载体）| 原子清单注入（run_start）· 四维审计生长 |
| 白盒化 | pipelines/（阶段/检查点/格式约定）| 工具/状态机/API | run 状态机（半自动，簿记隔离）|
| Task 机制 | AGENTS.md 检测/注入规则 | agent preset / 上下文装配 | task 检测 + 注入包 + 分工预设 |

接驳而非自建：DSH 已有工程件（mnemon 向量记忆 / agent preset / 子 agent / 通知）直接用；
插件只在两者格式交界处做转换，不复制任何一侧的内部实现。

## 一句话定位

插件封装 `~/.gamedev-harness`（L0 唯一来源）+ 项目 AGENTS.md（L1）之上，把框架的白盒流转
（task 检测 → 上下文注入 → 流水线阶段 → 检查点 → 回顾 → 回写 → 骨架生长）变成 DSH 的
工具 + API + 面板。**它不定义框架语义，只执行框架语义；框架不关心 DSH 怎么实现。**

## 读取面（格式契约：只读骨架既有格式）

| 骨架路径 | 插件消费 | 格式来源 |
|---|---|---|
| `atoms/*.md`（认知原语）| 原语清单/标题 | 原语文件自身 |
| `atoms/skills/*.md` | 技能原子（挂原语/状态/演化史/全文）| GOVERNANCE.md 格式 |
| `atoms/metrics/_genre-affinity.json` | 品类亲和度矩阵 | GOVERNANCE.md 度量格式 |
| `atoms/metrics/_INDEX.json` | 方向信号（下次从哪出发）| GOVERNANCE.md 度量格式 |
| `verdicts/*.md` + `_FORMAT.md` | 判据（内容/依据/适用/反面/有效性记录）| _FORMAT.md 条目格式 |
| `pipelines/*.md` | 阶段/原子/检查点清单（harness_run_start 解析）| 流水线文件格式 |
| `packs/<genre>/PACK.md` | 品类编排/判据引用 | PACK.md 格式 |
| `memory/narrative-chain/_MAIN.md` | 全局叙事链（框架/读书/跨项目；最近 N 条/回写追加——项目 run 决策史不写此处） | 该文件头部声明的格式 |
| 项目根 `narrative-chain.md` | 项目叙事链（项目私有决策史；项目 run 回写目标，writer 接入时创建） | 该文件头部声明的格式 |
| `projects/<name>/project-profile.json` | 项目画像（品类/**角色**/覆盖/工作目录）| 项目画像格式 |
| 项目根 `.gamedev-harness.json` | 接入连接件（项目/目录/角色/active）| 连接件格式 |
| `skeleton/*/` | 骨架生长状态（三块待生长清单）| 目录内容 |
| `sources/`（`_INDEX.md` + `<slug>.md`）| 来源注册表：外部输入沉淀（knowledge-sinking）溯源（类型/标题/链接/提取日期/沉淀产物）| sources 条目格式 |

> **角色模型**：`role` 字段 `game`（默认：设计协议，走设计流水线/判据/原子）| `toolkit`（开发协议：harness-dev 任务/ADR/契约维护，不适用设计义务）。框架 task 类型体系与插件角色字段一一对应。

## 写入面（只追加/创建，不重排）

| 目标 | 动作 | 契约 |
|---|---|---|
| 叙事链（按归属） | 追加条目（做了什么/决策/搁置/长出/原子明细）| append-only；项目 run → 项目根 `narrative-chain.md`；框架/读书/跨项目 → `memory/narrative-chain/_MAIN.md`；格式遵守头部声明 |
| `verdicts/<id>.md` | 有效性记录表追加行 | append-only |
| `verdicts/_FORMAT.md` | 判据索引表追加行（harness_verdict_propose）| append-only |
| `atoms/skills/<slug>.md` | 创建新原子（[候选]）| GOVERNANCE.md 格式 |
| `atoms/metrics/_INDEX.json` | 新原子方向信号初始化 | GOVERNANCE.md 度量格式 |
| 项目目录 `AGENTS.md` / `runs/` | 注入时生成协议/目录 | AGENTS.md 模板（引用全局骨架）|
| `sources/<slug>.md` | 外部输入来源登记（knowledge-sinking 沉淀的溯源）| sources 条目格式 |

## 簿记边界（DSH 适配层产物 ≠ 骨架语义）

- `runs/<日期>-<任务>/run-state.json`：run 状态机簿记（阶段/历史/产出）——仅 DSH 适配层使用；其他宿主实现可不写。
- `runs/<日期>-<任务>/run-context.md`：注入快照（白盒可审计）——同样为适配层簿记。
- `books/<slug>/book.json` + `读书日志.md`：读书状态机簿记（元信息/游标/节状态/轮摘要）+ 阅读日志——工作目录级（框架核心项目目录），非骨架语义；骨架侧 `sources/` 仅登记元数据（类型/位置/用途/沉淀产物清单）。**插件书架视图（读书 tab）经 DSH 工作区注册表自动发现**：任何含 books/<slug>/book.json 的工作区都贡献藏书，跨工作区聚合，零配置（ADR 2026-08-23-dashboard-growth-dual-track）。
- 项目根 `.gamedev-harness.json`：L1↔L2 连接件（项目名/品类/工作目录/active）。AGENTS.md 协议会提及它。

## 独立开发的边界保证（互不影响机制）

| 场景 | 保证 |
|---|---|
| 框架**内容**演化（新增原子/判据/流水线/品类包/review） | 插件零改动自动适配——全部是目录扫描 + 格式解析，无白名单硬编码 |
| 框架**格式**变化（大版本，改叙事链/原子/判据/流水线格式） | 走「版本联动」节：契约更新 + 插件小版本跟随（有意的协商变更） |
| 插件实现演变（改 UI/加工具/换 API） | 框架侧零改动——插件从不反向定义或重排骨架格式 |
| 插件内部簿记（run-state.json 等） | 与骨架语义完全隔离：放项目 run 目录、标注适配层产物，框架永不读取 |
| 双仓提交/回滚 | 各自 git 仓库独立演进；插件测试失败不回滚框架，反之亦然 |

## 版本联动

- 插件适配的骨架格式基线：**2026-08-22 起**（叙事链条目格式 / 原子 GOVERNANCE / 度量方向信号 / 品类包 / 流水线阶段格式）。
- 骨架格式变更 → 本契约更新 + 插件小版本跟随；插件不反向定义任何骨架格式。
- 插件与骨架的演化节拍：框架长什么（方法/流程/判据），插件下一版本适配什么。
- **2026-08-24 叙事链分层适配（C-06 落地，非破坏）**：叙事链唯一路径变为 `memory/narrative-chain/_MAIN.md`（全局链）+ 项目根 `narrative-chain.md`（项目链，分层 2026-08-23 起）——旧单文件路径废弃；运行期：run_start 叙事链=项目链+全局链各最近 3 条（标来源）；run_writeback 项目 run 写项目链；run_start 骨架注入改为**按需裁剪**（PACK 引用优先 + 每块上限 + 总量上限，2026-08-24 起点治理）并标注 [pack]/[block] 来源；协议模板 v2（§3.7-3.11 挂载纪律/原子执行记录/写作纪律 + 交流规范默认条款 + 内容生命周期落位 + 使用时刻表指引）。
- **2026-08-23 附加（向后兼容，非破坏）**：原子/判据文件新增可选 `来源` 字段（外部输入沉淀必填）；骨架新增 `sources/` 来源注册表；`atoms/GOVERNANCE.md` 原子新增触发路径扩展（阶段5 或 knowledge-sinking 流水线）。旧条目无来源字段视为 `未标注`，随待办 E-04 回填。插件读面继续按"缺字段容忍"处理此附加。
- **2026-08-23 面板双轨化（纯读取面落地，无格式变更）**：「生长」tab 重构为来路（sources/ 血缘 + 叙事链时间线）+ 去路（缺口看板按生长轨标注）；新增「读书」tab（书架 = 工作区自动发现 books/<slug>/book.json，簿记边界节）；概览加生长趋势（原子/判据/骨架按文件创建时间 + 叙事链按条目日期，累计折线）。新工具：`harness_sources_list` / `harness_books_list`。

## 依赖与装配（DSH 侧）

- peer：`@deepseek-ai/cordis`、`@deepseek-ai/dsh-host-webserver`、`@deepseek-ai/dsh-tools`
- 装配：`dsh plugin --profile web add <path>`（或注入器 dev_install_package）
- 构建：`scripts/build.mjs`（离线，junction 运行时包树 + tsc；client 为手写纯 DOM bundle）
