/**
 * smoke-phase1.mjs — 阶段 1 冒烟验证（临时目录，不触碰真实 $HARNESS）。
 * 验证点：
 *  1. reader 分层路径：readNarrative 读 _MAIN.md（旧 bug=空）+ readProjectNarrative
 *  2. runStart：骨架按需裁剪（PACK 引用优先/每块上限/总量上限）+ 叙事链双源 + run-context 落盘
 *  3. initProject：协议模板含交流规范/§3.7-3.11/内容生命周期落位/时刻表指引
 *  4. runWriteback：项目 run 写项目链（不污染全局链）
 * 用法：在插件仓根目录执行 `node scripts/smoke-phase1.mjs`
 */
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const root = mkdtempSync(join(tmpdir(), 'harness-smoke-'))
const projDir = mkdtempSync(join(tmpdir(), 'harness-smoke-proj-'))
process.env.GAMEDEV_HARNESS_DIR = root
const lib = (name) => import(pathToFileURL(join(process.cwd(), 'lib', name + '.js')).href)

const expect = (label, cond) => {
  console.log((cond ? 'PASS' : 'FAIL') + '  ' + label)
  if (!cond) process.exitCode = 1
}

const w = (rel, text) => {
  const p = join(root, rel)
  mkdirSync(join(p, '..'), { recursive: true })
  writeFileSync(p, text, 'utf8')
}
mkdirSync(join(projDir, 'runs'), { recursive: true })

w('pipelines/card-batch-design.md', `# 流水线：系列卡牌批量设计
### 阶段 0：事实档案建立
- 原子：pattern-recognition
- 产出：\`00-fact-sheet.md\`
- 检查点：可溯源
### 阶段 1：概念定位
- 原子：perspective-shift（视角置换）
- 产出：\`01-concept.md\`
- 检查点：概念齐全
`)
w('packs/story/PACK.md', `# 叙事品类包（story）
- 引用：\`skill-space\` \`control-spectrum\`
`)
const blocks = ['game-mechanics', 'fictional-player', 'design-philosophy', 'reviews-extra']
for (const b of blocks) {
  for (let i = 1; i <= 3; i++) w(`skeleton/${b}/entry-${i}.md`, `# 条目${i}（第${i}条说明）\n`)
}
w('skeleton/game-mechanics/skill-space.md', '# 技巧空间（上限=深度/下限=无障碍/跨度=范围）\n')
w('skeleton/game-mechanics/control-spectrum.md', '# 控制权光谱（设计师控制 → 玩家自由）\n')
w('verdicts/fiction-mechanics-synthesis.md', `# 机制-虚构融合\n\n**内容**：机制与虚构是否合成一个情感系统。\n\n**依据**：…\n\n**适用**：全品类。\n\n**反面**：…\n`)
w('memory/narrative-chain/_MAIN.md', `# 叙事链（narrative-chain）

## 2026-08-22 全局条目A（[framework]）
- 做了什么：测试

## 2026-08-23 全局条目B（[framework]）
- 做了什么：测试

## 2026-08-24 全局条目C（[framework]）
- 做了什么：测试

## 2026-08-24 全局条目D（[framework]）
- 做了什么：测试
`)
writeFileSync(join(projDir, 'narrative-chain.md'), `# 叙事链 · smoke

## 2026-08-24 项目条目X（[project:smoke]）
- 做了什么：测试

## 2026-08-24 项目条目Y（[project:smoke]）
- 做了什么：测试
`, 'utf8')
w('projects/smoke/project-profile.json', JSON.stringify({ project: 'smoke', genre: 'story', role: 'game', dir: projDir.replaceAll('\\', '/'), overrides: {} }, null, 2))
writeFileSync(join(projDir, '.gamedev-harness.json'), JSON.stringify({ project: 'smoke', dir: projDir.replaceAll('\\', '/'), genre: 'story' }, null, 2), 'utf8')

// ---- 1. reader 分层路径 ----
const reader = await lib('reader')
const mainN = await reader.readNarrative(3)
expect('readNarrative(3) 读全局链 _MAIN.md 返回 3 条（旧 bug=空）', mainN.ok && mainN.count === 3)
const projN = await reader.readProjectNarrative(projDir, 3)
expect('readProjectNarrative(3) 读项目链返回 2 条', projN.ok && projN.count === 2)

// ---- 2. runStart 注入裁剪 ----
const pipeline = await lib('pipeline')
const started = await pipeline.runStart({ project: 'smoke', task: 'unit-design', title: 'smoke-run', pipeline: 'card-batch-design' })
expect('runStart ok', started.ok === true)
const inj = started.injection
expect('骨架注入总量 ≤14', inj.skeleton.length <= 14)
expect('骨架注入含 PACK 引用（skill-space/control-spectrum）', inj.skeleton.filter(s => s.source === 'pack').length >= 2)
expect('骨架每块上限（≤4）', [...new Set(inj.skeleton.map(s => s.block))].every(b => inj.skeleton.filter(s => s.block === b).length <= 4))
expect('叙事链双源（项目链 2 + 全局 3）', inj.narrative.length === 5 && inj.narrative.some(e => e.source === '项目链') && inj.narrative.some(e => e.source === '全局链'))
const ctx = join(started.dir, 'run-context.md')
expect('run-context 落盘且含 [项目链] 标注', existsSync(ctx) && readFileSync(ctx, 'utf8').includes('[项目链]'))

// ---- 3. writer 协议模板 ----
const writer = await lib('writer')
const initProjDir = mkdtempSync(join(tmpdir(), 'harness-smoke-init-'))
const inited = await writer.initProject({ dir: initProjDir, name: 'smoke2', genre: 'story', role: 'game', coreAdd: ['perspective-shift'] })
expect('initProject ok', inited.ok === true)
const protocol = readFileSync(join(initProjDir, 'AGENTS.md'), 'utf8')
expect('协议含交流规范（说人话优先）', protocol.includes('交流规范') && protocol.includes('说人话优先'))
expect('协议含挂载纪律 §3.7-3.9', protocol.includes('挂载前验真') && protocol.includes('骨架留痕') && protocol.includes('决策时挂载'))
expect('协议含原子执行记录 §3.10', protocol.includes('原子执行记录'))
expect('协议含写作纪律 §3.11', protocol.includes('写作纪律') && protocol.includes('因果自洽先于结构'))
expect('协议含内容生命周期落位', protocol.includes('内容生命周期落位') && protocol.includes('docs/脑暴方案'))
expect('协议含使用时刻表指引', protocol.includes('使用时刻表'))
expect('协议含项目链双源注入', protocol.includes('项目链') && protocol.includes('_MAIN.md'))
expect('协议含流程观察与圈选 §3.12', protocol.includes('流程观察与圈选') && protocol.includes('沉淀验收三问'))
expect('协议含流程观察类型枚举与格式', protocol.includes('摩擦/失败/被纠正/有效模式') && protocol.includes('流程观察：'))

// ---- 4. runWriteback 写项目链（不写全局链） ----
const before = readFileSync(join(projDir, 'narrative-chain.md'), 'utf8')
const wb = await pipeline.runWriteback({ project: 'smoke', run: started.run }, { narrative: { summary: '冒烟回写' } })
expect('runWriteback ok', wb.ok === true)
const after = readFileSync(join(projDir, 'narrative-chain.md'), 'utf8')
expect('回写落在项目链（条目追加）', after.length > before.length && after.includes('冒烟回写'))
const mainAfter = readFileSync(join(root, 'memory/narrative-chain/_MAIN.md'), 'utf8')
expect('全局链未被项目 run 污染', !mainAfter.includes('smoke-run'))

console.log('smoke root: ' + root)
