# gamedev-harness-dashboard

> **DSH 适配产品**：gamedev-harness（框架，`~/.gamedev-harness` 的方法体系）与本插件是**两个独立产品**——各自仓库/迭代/发布，唯一耦合面是文件格式契约（见 [ADAPTER.md](./ADAPTER.md)）。框架长内容，插件长适配；改一方不需要另一方配合。

gamedev-harness 的 **选择性接入 + 持续关注** 可视化总控台（DSH 插件，Host + Client 双面）。

它不是静态知识库阅读器，而是 harness 的「注入器 + 关注者」：

- **选择性接入（opt-in）**：每个游戏项目工作目录独立决定是否接入 harness——注入时生成 `AGENTS.md` 运行协议、`runs/` 检查点目录、`.gamedev-harness.json` 接入元数据，并在全局骨架注册 `projects/<name>/project-profile.json`。**未注入的项目、其他工作目录、其他对话完全不受影响。**
- **持续关注（动态维护）**：已接入项目的健康度实时可见——runs 检查点完整性（`00-fact-sheet`…`05-review`）、叙事链回写警示（最新 run 未回写标红）、骨架生长状态（`skeleton/` 三块待生长清单）。

## 面板（侧边栏「Harness 总控台」→ 主内容区页面）

| Tab | 内容 |
|---|---|
| 概览 | 骨架统计卡片（原语/技能原子/判据/品类包/流水线/项目…）、最近更新文件、已接入项目健康度速览、叙事链最近 3 条 |
| 项目 | **注入向导**（目录 → 品类 → 原子覆盖配置 → 生成协议文件 + runs/ + 全局注册）+ 项目健康度卡片（runs 数、检查点缺失、回写警示、画像覆盖、移除关注）|
| 原子 | 品类亲和度矩阵（核心/发散/休眠）+ 技能原子**按原语分组**陈列（原语卡点击筛选、挂载计数、未开垦原语提示；原子卡含方向信号 direction/constraints/last_pivot 与候选转正进度「已验 X/3」，点击展开完整操作指引）|
| 判据 | 判据列表（内容/适用场景/反面/有效性记录表，点击展开）|
| 生长 | **骨架生长待办看板**：聚合缺口——skeleton 三块待填充、缺失流水线（packs 引用但文件不存在）、未开垦原语、候选原子（转正验证进度）、休眠原子 |

> 与任务看板 / SSH 面板互斥（同一主内容区，`html[data-dsh-harness-active]` 独占显示）。

## Agent 工具（注册给模型，供设计 run 使用）

| 工具 | 说明 |
|---|---|
| `harness_status` | 骨架统计 + 已接入项目健康度速览 + 叙事链最近 3 条 |
| `harness_atoms_list` | 技能原子（含操作指引原文）+ 认知原语 + 品类亲和度矩阵 |
| `harness_verdicts_list` | 判据库（内容/适用/反面/有效性记录） |
| `harness_projects_list` | 已接入项目 + 动态健康度 + 品类包 + 骨架生长状态 |
| `harness_narrative_latest` | 叙事链最近 n 条 |
| `harness_init_project` | **注入/初始化**：目录 → 品类 → 原子覆盖 → 生成 AGENTS.md + runs/ + 全局注册 |
| `harness_project_status` | 单个项目健康度（run 前后查询） |
| `harness_forget_project` | 移除关注（删全局注册，不删项目文件） |

**L2.1 run 流转（半自动白盒状态机）**：

| 工具 | 说明 |
|---|---|
| `harness_run_start` | 开始设计 run：建 runs/ 目录 + 写 run-state，返回**上下文注入包**（task 检测结果 + 流水线阶段/原子清单 + 判据清单 + 叙事链最近 3 条 + 品类包 + 项目画像）。同名 run 断点续跑 |
| `harness_run_checkpoint` | 阶段检查点：验证产出文件存在 → 推进状态 → 返回下一阶段提示。阶段可跳步/改序 |
| `harness_run_review` | 阶段 5 回顾：三块评分/原子使用/判据审查/新原子四维审计 → 组装 05-review.md |
| `harness_run_writeback` | **回写义务宿主化**：叙事链追加（做了什么/决策/搁置/长出/原子明细）+ 判据有效性表追加。只追加不覆盖 |
| `harness_run_status` | 查询单个 run 状态（断点续跑/审计） |
| `harness_runs_list` | 列出项目全部 run 摘要（阶段进度/完成态/产出文件） |

> 半自动：宿主管状态；agent 始终可跳步、可自定义 stage/原子顺序（视频"原子自由排列"不受限）。

**记忆河检索（双轨检索 · 字面轨）**：

| 工具 | 说明 |
|---|---|
| `harness_recall` | BM25 检索记忆河：中文自然语言查询叙事链/判据/原子/决策/reviews/项目画像/run 检查点，返回相关段落（来源路径 + 标题 + 摘要 + 评分）。设计 run 前查"以前怎么想的、踩过什么坑" |

> 零依赖：CJK 字符 bigram 分词 + ASCII 整词 + BM25(k1=1.2, b=0.75) 段落评分；语料 = 全局骨架 + 已接入项目 runs/。
> 「双轨检索」的向量轨（语义模糊召回）仍未建——AGENTS.md 缺口记录保留。

**L2.2 骨架生长（反馈闭环的工程化）**：

| 工具 | 说明 |
|---|---|
| `harness_atom_propose` | 新原子提议（阶段 5 固定提问的落地）：四维审计（铁律/最小性/可观测/正交）→ 创建 atoms/skills/<slug>.md（[候选]）+ 初始化 metrics 方向信号。审计不完整会拒绝 |
| `harness_verdict_propose` | 判据升格：创建 verdicts/<slug>.md（内容/依据/适用/反面/有效性记录）+ 更新 _FORMAT.md 判据索引（[候选]） |
| `harness_scores` | 评分趋势：解析全部 run 的 05-review.md（三块 + 总分），按日期倒序——「能比能累积的标尺」 |

## 安装

```bash
# 官方通道（需 dsh CLI 可写 profile 配置）
dsh plugin --profile web add <path>/gamedev-harness-dashboard

# 本机（dsh-super-injector 注入器，持久装配，重启后仍生效）
# 会话内调用 dev_install_package { "dir": "<path>/gamedev-harness-dashboard" }
```

依赖：`@deepseek-ai/cordis`、`@deepseek-ai/dsh-host-webserver`、`@deepseek-ai/dsh-tools`（DSH 运行时自带，peer 声明）。

## 配置

- **骨架路径**：默认 `~/.gamedev-harness`（Windows：`C:/Users/<username>/.gamedev-harness`）。可用环境变量覆盖：

  ```bash
  GAMEDEV_HARNESS_DIR=C:/path/to/harness dsh web
  ```

- 注入生成的文件（都在用户指定的项目目录 + 全局骨架内）：

  ```
  <项目目录>/
    ├── AGENTS.md              # 运行协议（task 检测/上下文注入/义务条款，指向全局骨架）
    ├── .gamedev-harness.json  # 接入元数据（项目名/品类/激活时间/覆盖配置）
    └── runs/                  # 检查点存档目录（YYYY-MM-DD-任务名/）
  ~/.gamedev-harness/projects/<name>/project-profile.json   # 全局注册（品类 + 原子覆盖）
  ```

## 构建（离线，无网络依赖）

本机构建不需要 `pnpm install`：`scripts/build.mjs` 从运行中的 DSH 包树（`~/.dsh/profiles/node_modules`）junction 链接编译依赖，并从本地 pnpm store 借用 typescript。

```bash
cd gamedev-harness-dashboard
node scripts/build.mjs          # 产物：lib/index.js（宿主）+ lib/client.js（浏览器）
# 覆盖项：DSH_RUNTIME_NM / TSC_DIR / SKIP_TSC=1
```

浏览器半面是**纯 DOM 手写 bundle**（含 `window.__ModuleLoader__.load` 包装，与 tsdown 产物同构），因此不需要 tsdown/打包器；宿主半面用 tsc（`src/host` → `lib`）。

## API（同源，loopback 守卫）

| 端点 | 方法 | 说明 |
|---|---|---|
| `/api/gamedev-harness/status` | GET | 骨架统计 + 项目健康度速览 |
| `/api/gamedev-harness/atoms` | GET | 原子 + 亲和度矩阵 |
| `/api/gamedev-harness/verdicts` | GET | 判据库 |
| `/api/gamedev-harness/projects` | GET | 项目 + 健康度 + 品类包 + 骨架生长 |
| `/api/gamedev-harness/narrative?n=3` | GET | 叙事链最近 n 条 |
| `/api/gamedev-harness/recall?q=&limit=&scope=` | GET | BM25 检索记忆河（面板检索框） |
| `/api/gamedev-harness/scores` | GET | 评分趋势（面板概览区块） |
| `/api/gamedev-harness/growth` | GET | 骨架生长待办聚合（skeleton 缺口/缺失流水线/未开垦原语/候选原子/休眠原子） |
| `/api/gamedev-harness/runs?project=` | GET | 项目全部 run 摘要（run 生命周期视图） |
| `/api/gamedev-harness/projects/action` | POST | `{action:'init'|'forget', …}` |
| `/api/gamedev-harness/runs/action` | POST | `{action:'start'|'checkpoint'|'review'|'writeback'|'status', …}` |

## L2.1 run 流转状态机（半自动）

`run_start → checkpoint* → review → writeback`：把 AGENTS.md 白盒流水线的「阶段 → 检查点 → 回顾 → 回写」变成**宿主可执行的状态**。

- **run-state.json** 放 runs/<日期>-<任务名>/ 内——白盒可见、可回退、可审计
- **run-context.md** 记录注入包快照——注入什么可审计（AGENTS.md §2 规则落地）
- **半自动**：宿主管进度/检查点/回写；agent 永远可跳步、自定义 stage 与原子顺序（原子自由排列不受限）
- **回写只追加不覆盖**：叙事链条目、判据有效性表（记忆河，不重排历史）

> AGENTS.md 的「检查点义务/回写义务/判据挂载义务」从文档约定变成宿主工具——框架流转不再依赖执行者自觉。

## 边界与安全

- 读取无副作用；**写入仅限**：用户主动注入的项目目录（AGENTS.md / 元数据 / runs/）与全局骨架（projects/ 注册表、memory/narrative-chain.md、verdicts 有效性表）。
- 所有 API 走 loopback 信任篱笆（socket + Host + Origin 校验），LAN 暴露的部署不会服务这些端点。
- `harness_forget_project` 只删全局注册、标记 `active:false`，**不删除任何设计文件**。
- 协议文件生成后，harness 的评分/演化仍在全局骨架发生（`$HARNESS` 唯一），面板只读展示。

## 目录结构

```
gamedev-harness-dashboard/
├── package.json              # dsh.bundle.patch + dsh.client 声明
├── tsconfig.json             # 宿主 tsc 配置（NodeNext）
├── cordis.patch.yml          # profile bundles 装配行
├── scripts/build.mjs         # 离线构建脚本（junction + tsc + client 复制）
├── scripts/assemble-profile.mjs  # 独立令牌持久装配（绕过宿主受限令牌）
├── scripts/grant-tree.ps1    # S-1-4 写 SID 授权到骨架目录（独立令牌）
├── src/
│   ├── host/
│   │   ├── index.ts          # 插件入口：14 工具 + 路由挂载（inject: tools, webServer）
│   │   ├── reader.ts         # 骨架读取：统计/原子/判据/项目健康度/叙事链
│   │   ├── writer.ts         # 项目注入/移除关注（AGENTS.md 模板 + 注册）
│   │   ├── pipeline.ts       # L2.1 run 流转状态机（流水线解析/run-state/注入包/回写）
│   │   ├── routes.ts         # /api/gamedev-harness 路由族
│   │   └── loopback.ts       # loopback 信任篱笆
│   └── client/index.js       # 浏览器半面：主区页面 4 tab + 注入向导 + run 生命周期（纯 DOM）
└── README.md
```

## 参考

- 骨架协议与结构：[GameDev-Skeleton/AGENTS.md](https://github.com/)（本仓库）
- DSH 插件模式：`dsh-task-board` / `dsh-ssh`（主内容区页面）、`dsh-vibe-ops`（宿主 API 路由）
- 官方 DSH：[deepseek-harness](https://github.com/deepseek-ai/deepseek-harness)
