/**
 * gamedev-harness-dashboard — sources registry reader（外部输入沉淀溯源）.
 *
 * 读取面契约（ADAPTER.md）：`sources/_INDEX.md` 一源一条，格式为该文件头部
 * 声明的 `- **字段**：值` 列表。本模块只做格式解析，不定义语义。
 * 「来路」视图的数据源：每个外部来源（视频/书籍/文章…）沉淀出了哪些
 * 原子/判据/骨架条目——生长血缘可追溯。
 */

import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { harnessRoot, type FailResult } from './reader.ts'

export interface SourceEntry {
  slug: string
  /** 类型：视频 | 书籍 | 文章 | 讲座 | 论文 | 项目复盘 | 理论推导（原文照录）。 */
  type: string
  /** 标题/作者。 */
  title: string
  /** 链接/位置。 */
  location: string
  /** 提取日期。 */
  extractedAt: string
  /** 沉淀产物（原子/判据/骨架条目/经验清单，原文照录）。 */
  products: string
  /** 备注。 */
  note: string
}

export interface SourcesResult {
  ok: true
  root: string
  sources: SourceEntry[]
}

/** 解析 sources/_INDEX.md：`## <slug>` 分节，节内 `- **字段**：值`。 */
export function parseSourcesIndex(text: string): SourceEntry[] {
  const sources: SourceEntry[] = []
  let current: SourceEntry | null = null
  const fieldMap: Record<string, keyof SourceEntry> = {
    '类型': 'type',
    '标题/作者': 'title',
    '链接/位置': 'location',
    '提取日期': 'extractedAt',
    '沉淀产物': 'products',
    '备注': 'note',
  }
  for (const raw of text.split(/\r?\n/)) {
    const heading = raw.match(/^##\s+(.+)$/)
    if (heading !== null) {
      if (current !== null) sources.push(current)
      const slug = heading[1].trim()
      // 跳过文件头部的格式声明模板节（## [slug]），只收真实登记条目。
      current = slug.startsWith('[')
        ? null
        : { slug, type: '', title: '', location: '', extractedAt: '', products: '', note: '' }
      continue
    }
    if (current === null) continue
    const field = raw.match(/^-\s+\*\*(.+?)\*\*[：:]\s*(.*)$/)
    if (field === null) continue
    const key = fieldMap[field[1].trim()]
    if (key !== undefined) current[key] = field[2].trim()
  }
  if (current !== null) sources.push(current)
  return sources
}

/** 来源注册表：sources/_INDEX.md（一源一条，一源多次沉淀可追溯）。 */
export async function readSources(): Promise<SourcesResult | FailResult> {
  const root = harnessRoot()
  let text: string
  try {
    text = await readFile(join(root, 'sources', '_INDEX.md'), 'utf8')
  } catch {
    return { ok: false, root, error: 'sources/_INDEX.md 不存在（尚无外部输入来源登记）' }
  }
  return { ok: true, root, sources: parseSourcesIndex(text) }
}
