/**
 * The /api/gamedev-harness route family: same-origin JSON endpoints the
 * browser half uses to render the dashboard. Reads are loopback-guarded;
 * writes (project bootstrap / forget) are loopback-guarded POSTs.
 */

import type { IncomingMessage, ServerResponse } from 'node:http'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { WebRoute } from '@deepseek-ai/dsh-host-webserver'
import { isLoopbackRequest } from './loopback.ts'
import * as harness from './reader.ts'
import { recall } from './recall.ts'
import { readScores, readGrowth, readGrowthTrend } from './grow.ts'
import { readSources } from './sources.ts'
import { readBooks } from './books.ts'
import { forgetProject, initProject, type InitOptions } from './writer.ts'
import {
  listRuns, runCheckpoint, runReview, runStart, runStatus, runWriteback,
  type ReviewInput, type RunLocator, type RunStartOptions,
} from './pipeline.ts'

export const API_BASE = '/api/gamedev-harness'

const MAX_JSON_BODY_BYTES = 64 * 1024

function writeJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'referrer-policy': 'no-referrer',
    'cache-control': 'no-store',
  })
  res.end(JSON.stringify(body))
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown> | undefined> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    const buffer = chunk as Buffer
    size += buffer.length
    if (size > MAX_JSON_BODY_BYTES) return undefined
    chunks.push(buffer)
  }
  try {
    const parsed: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    return typeof parsed === 'object' && parsed !== null ? parsed as Record<string, unknown> : undefined
  } catch {
    return undefined
  }
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' ? value.trim() : undefined
}

function asStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

function guard(req: IncomingMessage, res: ServerResponse, method: string): boolean {
  if (!isLoopbackRequest(req)) {
    writeJson(res, 403, { error: 'forbidden: loopback-only' })
    return false
  }
  if (req.method !== method) {
    writeJson(res, 405, { error: 'method not allowed: ' + req.method })
    return false
  }
  return true
}

async function readTextSafe(file: string): Promise<string | null> {
  try {
    return await readFile(file, 'utf8')
  } catch {
    return null
  }
}

/** Build every /api/gamedev-harness route (GET reads + POST project actions). */
export function makeRoutes(workspaceRegistry?: { list(): Array<{ id: string; path: string; title: string }> }): WebRoute[] {
  const json = (fn: () => Promise<unknown>) => async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    if (!guard(req, res, 'GET')) return
    try {
      writeJson(res, 200, await fn())
    } catch (error) {
      writeJson(res, 500, { error: String(error) })
    }
  }

  return [
    { kind: 'exact', path: API_BASE + '/status', handler: json(() => harness.readStatus()) },
    { kind: 'exact', path: API_BASE + '/scores', handler: json(() => readScores()) },
    { kind: 'exact', path: API_BASE + '/growth', handler: json(() => readGrowth()) },
    { kind: 'exact', path: API_BASE + '/growth-trend', handler: json(() => readGrowthTrend()) },
    { kind: 'exact', path: API_BASE + '/sources', handler: json(() => readSources()) },
    { kind: 'exact', path: API_BASE + '/books', handler: json(() => readBooks(workspaceRegistry?.list() ?? [])) },
    { kind: 'exact', path: API_BASE + '/atoms', handler: json(() => harness.readAtoms()) },
    { kind: 'exact', path: API_BASE + '/verdicts', handler: json(() => harness.readVerdicts()) },
    {
      kind: 'exact',
      path: API_BASE + '/workspace-context',
      handler: async (req, res) => {
        if (!guard(req, res, 'GET')) return
        const title = typeof req.url === 'string' ? new URL(req.url, 'http://localhost').searchParams.get('title') ?? '' : ''
        try {
          const workspaces = workspaceRegistry?.list() ?? []
          // 按标题精确匹配，其次 path 尾缀；匹配不到返回 dir:null（不 fallback——
          // 切到未接入工作区时必须显示该工作区的状态，而不是第一个工作区）。
          const workspace = title !== ''
            ? workspaces.find(w => w.title === title)
              ?? workspaces.find(w => w.path.replaceAll('\\', '/').toLowerCase().endsWith('/' + title.toLowerCase()))
            : undefined
          if (workspace === undefined) return writeJson(res, 200, { ok: true, dir: null, connected: false, project: null })
          const dir = workspace.path
          const markerText = await readTextSafe(join(dir, '.gamedev-harness.json'))
          let connected = false
          let project: string | null = null
          let genre: string | null = null
          let role: string | null = null
          if (markerText !== null) {
            try {
              const marker = JSON.parse(markerText) as { active?: boolean; project?: string; genre?: string; role?: string }
              if (marker.active !== false) {
                connected = true
                project = marker.project ?? null
                genre = marker.genre ?? null
                role = marker.role ?? null
              }
            } catch { /* 损坏标记视为未接入 */ }
          }
          writeJson(res, 200, { ok: true, dir, title: workspace.title, connected, project, genre, role })
        } catch (error) {
          writeJson(res, 500, { error: String(error) })
        }
      },
    },
    { kind: 'exact', path: API_BASE + '/projects', handler: json(() => harness.readProjects()) },
    {
      kind: 'exact',
      path: API_BASE + '/recall',
      handler: async (req, res) => {
        if (!guard(req, res, 'GET')) return
        const params = typeof req.url === 'string' ? new URL(req.url, 'http://localhost').searchParams : null
        const query = params?.get('q') ?? ''
        const limit = Number(params?.get('limit')) || 5
        const scope = params?.get('scope') ?? undefined
        try {
          writeJson(res, 200, await recall(query, limit, scope))
        } catch (error) {
          writeJson(res, 500, { error: String(error) })
        }
      },
    },
    {
      kind: 'exact',
      path: API_BASE + '/narrative',
      handler: async (req, res) => {
        if (!guard(req, res, 'GET')) return
        const raw = typeof req.url === 'string' ? new URL(req.url, 'http://localhost').searchParams.get('n') : null
        const n = raw === null ? 3 : Math.max(1, Math.min(Math.floor(Number(raw)) || 3, 50))
        try {
          writeJson(res, 200, await harness.readNarrative(n))
        } catch (error) {
          writeJson(res, 500, { error: String(error) })
        }
      },
    },
    {
      kind: 'exact',
      path: API_BASE + '/projects/action',
      handler: async (req, res) => {
        if (!guard(req, res, 'POST')) return
        const body = await readJsonBody(req)
        if (body === undefined) return writeJson(res, 400, { error: '请求体必须是无损 JSON 对象' })
        const action = asString(body.action)
        try {
          if (action === 'init') {
            const dir = asString(body.dir)
            if (dir === undefined || dir === '') return writeJson(res, 400, { error: '缺少 dir（项目工作目录）' })
            const options: InitOptions = {
              dir,
              name: asString(body.name),
              genre: asString(body.genre),
              role: asString(body.role) === 'toolkit' ? 'toolkit' : 'game',
              coreAdd: asStringArray(body.coreAdd),
              coreRemove: asStringArray(body.coreRemove),
              divergentAdd: asStringArray(body.divergentAdd),
              divergentRemove: asStringArray(body.divergentRemove),
              notes: asString(body.notes),
              registerOnly: body.registerOnly === true,
            }
            const result = await initProject(options)
            writeJson(res, result.ok ? 200 : 400, result)
            return
          }
          if (action === 'forget') {
            const project = asString(body.project)
            if (project === undefined || project === '') return writeJson(res, 400, { error: '缺少 project' })
            const result = await forgetProject(project)
            writeJson(res, result.ok ? 200 : 400, result)
            return
          }
          writeJson(res, 400, { error: '未知 action: ' + String(action) })
        } catch (error) {
          writeJson(res, 500, { error: String(error) })
        }
      },
    },
    {
      kind: 'exact',
      path: API_BASE + '/runs',
      handler: async (req, res) => {
        if (!guard(req, res, 'GET')) return
        const project = typeof req.url === 'string' ? new URL(req.url, 'http://localhost').searchParams.get('project') : null
        if (project === null || project === '') return writeJson(res, 400, { error: '缺少 project' })
        try {
          writeJson(res, 200, await listRuns(project))
        } catch (error) {
          writeJson(res, 500, { error: String(error) })
        }
      },
    },
    {
      kind: 'exact',
      path: API_BASE + '/runs/action',
      handler: async (req, res) => {
        if (!guard(req, res, 'POST')) return
        const body = await readJsonBody(req)
        if (body === undefined) return writeJson(res, 400, { error: '请求体必须是无损 JSON 对象' })
        const action = asString(body.action)
        try {
          if (action === 'start') {
            const options: RunStartOptions = {
              project: asString(body.project) ?? '',
              task: asString(body.task),
              title: asString(body.title) ?? '',
              pipeline: asString(body.pipeline),
            }
            const result = await runStart(options)
            writeJson(res, result.ok ? 200 : 400, result)
            return
          }
          const locator: RunLocator = {
            project: asString(body.project) ?? '',
            run: asString(body.run) ?? '',
          }
          if (action === 'checkpoint') {
            const result = await runCheckpoint(locator, asString(body.stage) ?? '', asString(body.note))
            writeJson(res, result.ok ? 200 : 400, result)
            return
          }
          if (action === 'review' || action === 'writeback') {
            const input: ReviewInput = {
              scores: typeof body.scores === 'object' && body.scores !== null ? body.scores as ReviewInput['scores'] : undefined,
              atoms: Array.isArray(body.atoms) ? body.atoms as ReviewInput['atoms'] : undefined,
              verdicts: Array.isArray(body.verdicts) ? body.verdicts as ReviewInput['verdicts'] : undefined,
              newAtom: typeof body.newAtom === 'object' && body.newAtom !== null ? body.newAtom as ReviewInput['newAtom'] : undefined,
              suggestions: Array.isArray(body.suggestions) ? body.suggestions.map(String) : undefined,
              narrative: typeof body.narrative === 'object' && body.narrative !== null ? body.narrative as ReviewInput['narrative'] : undefined,
            }
            const result = action === 'review' ? await runReview(locator, input) : await runWriteback(locator, input)
            writeJson(res, result.ok ? 200 : 400, result)
            return
          }
          if (action === 'status') {
            const result = await runStatus(locator)
            writeJson(res, result.ok ? 200 : 400, result)
            return
          }
          writeJson(res, 400, { error: '未知 action: ' + String(action) })
        } catch (error) {
          writeJson(res, 500, { error: String(error) })
        }
      },
    },
  ]
}
