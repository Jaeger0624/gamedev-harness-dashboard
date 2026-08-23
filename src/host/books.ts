/**
 * gamedev-harness-dashboard — bookshelf reader（reading task 可视化）.
 *
 * books/ 是**工作目录级**簿记（ADAPTER.md 簿记边界节）：书文本/状态/日志
 * 一体放在框架核心项目目录的 books/<slug>/ 下，骨架 sources/ 只登记元数据。
 * 本模块跨 DSH 工作区自动发现书架：任何含 books/<slug>/book.json 的
 * 工作区都贡献藏书——零配置，未来多工作区各有藏书时天然聚合。
 *
 * book.json 状态机 schema 见仓库 FRAMEWORK-PROGRESS.md §5.4。
 */

import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

export interface WorkspaceLike {
  id: string
  path: string
  title: string
}

export interface SectionYield {
  atoms?: string[]
  verdicts?: string[]
  skeleton?: string[]
  insights?: string[]
  rejects?: string[]
}

export interface BookSection {
  id: string
  title: string
  status: string
  readAt?: string | null
  yield?: SectionYield
}

export interface BookJson {
  slug?: string
  title?: string
  author?: string
  source?: string
  addedAt?: string
  status?: string
  sections?: BookSection[]
  cursor?: string[]
  summary?: { rounds?: number; accepted?: number; rejected?: number; deferred?: number }
}

export interface BookSectionBrief {
  id: string
  title: string
  status: string
  /** 该节产出总数（atoms+verdicts+skeleton+insights+rejects）。 */
  yieldTotal: number
}

export interface BookEntry {
  slug: string
  title: string
  author: string
  status: string
  addedAt: string
  /** 所在 DSH 工作区（书架聚合来源）。 */
  workspace: string
  counts: { total: number; done: number; reading: number; unread: number; skipped: number; revisit: number }
  /** 游标（当前读到的节 id 列表）。 */
  cursor: string[]
  /** 游标指向的节标题（便于直接展示「读到哪」）。 */
  cursorTitles: string[]
  summary: { rounds: number; accepted: number; rejected: number; deferred: number }
  /** 全书产出合计（跨节聚合 yield）。 */
  yields: { atoms: number; verdicts: number; skeleton: number; insights: number; rejects: number }
  lastReadAt: string | null
  sections: BookSectionBrief[]
  /** 读书日志最近 N 轮标题（## 日期 · 轮标题）。 */
  logRounds: string[]
}

export interface BooksResult {
  ok: true
  books: BookEntry[]
  /** 扫描过的工作区数与命中书架的工作区数（诊断用）。 */
  scanned: number
}

const SECTION_STATUSES = ['done', 'reading', 'unread', 'skipped', 'revisit'] as const

function yieldTotal(y: SectionYield | undefined): number {
  if (y === undefined) return 0
  return (y.atoms?.length ?? 0) + (y.verdicts?.length ?? 0) + (y.skeleton?.length ?? 0)
    + (y.insights?.length ?? 0) + (y.rejects?.length ?? 0)
}

/** 读书日志最近 n 轮标题（## 日期 · 轮标题）。 */
function parseLogRounds(text: string, n: number): string[] {
  const headings = text.split(/\r?\n/).filter(line => line.startsWith('## ')).map(line => line.slice(3).trim())
  return headings.slice(-n).reverse()
}

/** 扫描一个工作区的 books/ 目录。 */
async function scanWorkspaceBooks(workspace: WorkspaceLike): Promise<BookEntry[]> {
  const booksDir = join(workspace.path, 'books')
  let slugs: string[]
  try {
    slugs = (await readdir(booksDir, { withFileTypes: true }))
      .filter(entry => entry.isDirectory() && !entry.name.startsWith('.'))
      .map(entry => entry.name)
  } catch {
    return []
  }
  const books: BookEntry[] = []
  for (const slug of slugs) {
    let raw: string
    try {
      raw = await readFile(join(booksDir, slug, 'book.json'), 'utf8')
    } catch {
      continue // 无 book.json 的目录不是书（如原始资料目录）
    }
    let data: BookJson
    try {
      data = JSON.parse(raw) as BookJson
    } catch {
      continue // 损坏的状态机不入架（不谎报）
    }
    const sections = Array.isArray(data.sections) ? data.sections : []
    const counts = { total: sections.length, done: 0, reading: 0, unread: 0, skipped: 0, revisit: 0 }
    const yields = { atoms: 0, verdicts: 0, skeleton: 0, insights: 0, rejects: 0 }
    let lastReadAt: string | null = null
    const briefs: BookSectionBrief[] = []
    const titleById = new Map<string, string>()
    for (const section of sections) {
      const status = section.status ?? 'unread'
      if ((SECTION_STATUSES as readonly string[]).includes(status)) {
        counts[status as keyof typeof counts] += 1
      }
      if (typeof section.readAt === 'string' && (lastReadAt === null || section.readAt > lastReadAt)) {
        lastReadAt = section.readAt
      }
      yields.atoms += section.yield?.atoms?.length ?? 0
      yields.verdicts += section.yield?.verdicts?.length ?? 0
      yields.skeleton += section.yield?.skeleton?.length ?? 0
      yields.insights += section.yield?.insights?.length ?? 0
      yields.rejects += section.yield?.rejects?.length ?? 0
      titleById.set(section.id, section.title ?? section.id)
      briefs.push({ id: section.id, title: section.title ?? section.id, status, yieldTotal: yieldTotal(section.yield) })
    }
    const cursor = Array.isArray(data.cursor) ? data.cursor.filter((c): c is string => typeof c === 'string') : []

    let logRounds: string[] = []
    try {
      logRounds = parseLogRounds(await readFile(join(booksDir, slug, '读书日志.md'), 'utf8'), 5)
    } catch { /* 无日志不阻塞 */ }

    books.push({
      slug,
      title: data.title ?? slug,
      author: data.author ?? '',
      status: data.status ?? 'discovered',
      addedAt: data.addedAt ?? '',
      workspace: workspace.title,
      counts,
      cursor,
      cursorTitles: cursor.map(id => id + ' ' + (titleById.get(id) ?? '')),
      summary: {
        rounds: data.summary?.rounds ?? 0,
        accepted: data.summary?.accepted ?? 0,
        rejected: data.summary?.rejected ?? 0,
        deferred: data.summary?.deferred ?? 0,
      },
      yields,
      lastReadAt,
      sections: briefs,
      logRounds,
    })
  }
  return books
}

/** 跨工作区聚合书架：任何含 books/<slug>/book.json 的 DSH 工作区都贡献藏书。 */
export async function readBooks(workspaces: WorkspaceLike[]): Promise<BooksResult> {
  const books: BookEntry[] = []
  for (const workspace of workspaces) {
    books.push(...await scanWorkspaceBooks(workspace))
  }
  // 在读优先，其次按最近阅读时间倒序。
  const statusRank = (s: string) => (s === 'reading' ? 0 : s === 'paused' ? 1 : s === 'discovered' ? 2 : 3)
  books.sort((a, b) => statusRank(a.status) - statusRank(b.status) || (b.lastReadAt ?? '').localeCompare(a.lastReadAt ?? ''))
  return { ok: true, books, scanned: workspaces.length }
}
