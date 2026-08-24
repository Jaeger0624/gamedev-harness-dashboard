/**
 * session-bootstrap.ts — M3′ 会话启动链的宿主钩子（工作区感知预设绑定）。
 *
 * 问题：harness 接入的项目（项目根有 `.gamedev-harness.json`）里开新会话，若保持
 * 部署默认预设（neutral），工作区指令只注入默认候选（AGENTS.md/CLAUDE.md），
 * HARNESS-PROTOCOL.md 不注入，启动链靠"自发现"；而把框架预设设为全局默认会污染
 * 非框架项目的默认语义。
 *
 * 解法：按工作区判定，而不是改全局默认——`agent/created` 时检查会话 cwd 所在项目
 * 根是否携带 `.gamedev-harness.json`（接入标记）：
 *   - 是 harness 项目 + 会话当前预设 = 部署默认（即用户未显式选择别的）→ blank 窗口内
 *     `recompose` 到 `harness-project`（persona 铁律 + 候选注入 + 工具面），并写入
 *     `agent-preset/selected` 会话事件（模型可见 ⟺ 日志诚实规则，同宿主 RPC 写法）；
 *   - 用户显式选择的其他预设（router-standard 等）→ 尊重，不改。
 *
 * 依据：`AgentPresets.recompose`（仅 blank 窗口合法，调用方自查）+ 宿主 RPC
 * `agentPreset.select` 的既有写法（api-proxy：recompose + session.append）。
 *
 * 纯逻辑（isHarnessProject）独立导出，供 smoke 直接验证。
 */
import type { Context } from '@deepseek-ai/cordis'
import { stat } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'

/** 接入标记：项目根存在该文件即视为 harness 项目（toolkit 仓库与真实项目一致）。 */
export const HARNESS_MARKER = '.gamedev-harness.json'

/** 向上走查：`cwd` 或其任一祖先目录是否携带接入标记（与 agent-instructions 的 findProjectRoot 同语义）。 */
export async function isHarnessProject(cwd: string): Promise<boolean> {
  let current = resolve(cwd)
  for (;;) {
    try {
      const info = await stat(join(current, HARNESS_MARKER))
      if (info.isFile()) return true
    } catch {
      // 该目录无标记，继续向上
    }
    const parent = dirname(current)
    if (parent === current) return false
    current = parent
  }
}

/** 会话是否尚未产生任何内容（blank 窗口——预设重选的合法时机；recompose 要求调用方自查）。 */
function isBlankSession(agent: BootstrapAgent): boolean {
  return agent.session.events.every((event) => event?.type !== 'user/message' && event?.type !== 'step/start')
}

/** 本钩子需要的最小 agent 面（避免与 dsh-agent 深度耦合）。 */
export interface BootstrapAgent {
  ctx: Context
  session: {
    header: { cwd?: string }
    events: ReadonlyArray<{ type?: string }>
    append(type: string, data: Record<string, unknown>): unknown
  }
}

/** AgentPresets 服务的最小面（宿主服务，动态获取）。 */
export interface PresetService {
  composedPreset(agentCtx: Context): string | undefined
  readonly defaultId: string
  recompose(agentCtx: Context, id: string): Promise<{ id: string }>
}

/**
 * 判定是否需要自动绑定：空白会话 + （当前为部署默认或未绑定）+ 项目为 harness 项目。
 * 纯逻辑，导出供测试。
 */
export function shouldBindPreset(current: string | undefined, defaultId: string | undefined, harness: boolean, blank: boolean): boolean {
  if (!harness || !blank) return false
  return current === undefined || current === defaultId
}

/** 注册 `agent/created` 钩子；返回卸除函数（热重载安全）。 */
export function setupSessionBootstrap(ctx: Context, presetId = 'harness-project'): () => void {
  const handler = ({ agent }: { agent: BootstrapAgent }) => {    void (async () => {
      try {
        const presets = ctx.get('agentPresets') as unknown as PresetService | undefined
        if (presets === undefined) return
        const current = presets.composedPreset(agent.ctx)
        if (current === presetId) return
        if (!isBlankSession(agent)) return
        const cwd = agent.session.header.cwd
        if (cwd === undefined) return
        if (!(await isHarnessProject(cwd))) return
        if (!shouldBindPreset(current, presets.defaultId, true, true)) return
        const preset = await presets.recompose(agent.ctx, presetId)
        agent.session.append('agent-preset/selected', { agentPreset: preset.id })
        ctx.logger?.info?.(`[gamedev-harness-dashboard] harness 项目会话自动绑定预设 ${preset.id}（工作区感知启动链）`)
      } catch (error) {
        ctx.logger?.warn?.('[gamedev-harness-dashboard] harness 会话预设绑定失败：%o', error)
      }
    })()
  }
  // 弱类型注册：事件负载只取本模块声明的结构面，避免与 dsh-agent 的 Agent 类型深度耦合。
  const onCreated = ctx.on as unknown as (event: string, listener: (payload: { agent: BootstrapAgent }) => void) => unknown
  const off = onCreated('agent/created', handler)
  return () => {
    if (typeof off === 'function') off()
    else (off as { dispose?: () => void } | undefined)?.dispose?.()
  }
}
