/**
 * gamedev-harness-dashboard — recall engine (BM25 检索记忆河).
 *
 * 补 AGENTS.md 登记的骨架缺口「双轨检索」的第一轨：BM25 字面精确检索。
 * 「记忆流改变起点」的落地——agent 在下一次任务前，用中文自然语言查询
 * 叙事链/判据/原子/决策/reviews/项目画像/run 检查点，命中「记清楚的那个」。
 *
 * 实现：零依赖。CJK 用字符 bigram 分词（中文无空格，bigram 是无依赖方案里
 * 精度/成本的最佳平衡），ASCII 词按 [a-z0-9_-]+ 切分；BM25(k1=1.2, b=0.75)
 * 按段落评分；语料 = 全局骨架全部 md/json + 已接入项目的 runs/ 检查点。
 * 向量轨（语义模糊检索）留待后续（README 缺口记录）。
 */

import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { harnessRoot } from './reader.ts'

// ------------------------------------------------------------------ tokenize

/** CJK 字符走 bigram，ASCII 字符序列 [a-z0-9_-]+ 走整词，全部 lowercase。 */
export function tokenize(text: string): string[] {
  const tokens: string[] = []
  let cjkRun: string[] = []
  let asciiRun = ''
  const flushCjk = () => {
    if (cjkRun.length === 0) return
    if (cjkRun.length === 1) {
      tokens.push(cjkRun[0])
    } else {
      for (let i = 0; i < cjkRun.length - 1; i++) tokens.push(cjkRun[i] + cjkRun[i + 1])
    }
    cjkRun = []
  }
  const flushAscii = () => {
    if (asciiRun !== '') {
      tokens.push(asciiRun)
      asciiRun = ''
    }
  }
  for (const ch of text.toLowerCase()) {
    const code = ch.codePointAt(0) ?? 0
    if (code >= 0x2e80 && code <= 0x9fff) {
      // CJK 统一表意文字 + 扩展 + 中日韩符号区；0x3000-0x303f 是标点，不参与 bigram。
      flushAscii()
      if (code >= 0x3000 && code <= 0x303f) continue
      cjkRun.push(ch)
    } else if (/[a-z0-9_-]/.test(ch)) {
      flushCjk()
      asciiRun += ch
    } else {
      flushCjk()
      flushAscii()
    }
  }
  flushCjk()
  flushAscii()
  return tokens
}

// ------------------------------------------------------------------ corpus

interface Segment {
  scope: string
  path: string
  section: string
  text: string
  tokens: string[]
}

interface Corpus {
  segments: Segment[]
  docCount: number
  avgLen: number
}

async function listMdFiles(root: string, dir: string): Promise<string[]> {
  try {
    return (await readdir(join(root, dir), { withFileTypes: true }))
      .filter(d => d.isFile() && (d.name.endsWith('.md') || d.name.endsWith('.json')))
      .map(d => d.name)
      .sort()
  } catch {
    return []
  }
}

/** 把一份文件文档切分为段落（空行分段，记录最近标题行作为 section）。 */
function splitSegments(scope: string, path: string, text: string): Segment[] {
  const segments: Segment[] = []
  let current: string[] = []
  let section = ''
  const flush = () => {
    if (current.length === 0) return
    const body = current.join(' ').replace(/^#+\s*/, '').trim()
    if (body !== '') segments.push({ scope, path, section, text: body, tokens: tokenize(body) })
    current = []
  }
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (/^#{1,3}\s/.test(trimmed)) {
      flush()
      section = trimmed.replace(/^#+\s*/, '')
      current.push(trimmed.replace(/^#+\s*/, ''))
      continue
    }
    if (trimmed === '') {
      flush()
      continue
    }
    current.push(trimmed.replace(/```/g, ''))
  }
  flush()
  return segments
}

/** 发现记忆河语料：全局骨架 + 已接入项目 runs/。 */
export async function buildCorpus(): Promise<Corpus> {
  const root = harnessRoot()
  const segments: Segment[] = []

  const walk = async (scope: string, dir: string, depth = 0, rel = ''): Promise<void> => {
    let entries
    try {
      entries = await readdir(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue
      const file = join(dir, entry.name)
      const relPath = rel === '' ? entry.name : rel + '/' + entry.name
      if (entry.isDirectory()) {
        if (depth < 3) await walk(scope, file, depth + 1, relPath)
        continue
      }
      if (!entry.name.endsWith('.md')) continue
      const text = await readFile(file, 'utf8').catch(() => null)
      if (text === null) continue
      segments.push(...splitSegments(scope, relPath, text))
    }
  }

  await walk('atoms', join(root, 'atoms'), 0, 'atoms')
  await walk('verdicts', join(root, 'verdicts'), 0, 'verdicts')
  await walk('pipelines', join(root, 'pipelines'), 0, 'pipelines')
  await walk('packs', join(root, 'packs'), 0, 'packs')
  await walk('memory', join(root, 'memory'), 0, 'memory')
  await walk('decisions', join(root, 'decisions'), 0, 'decisions')
  await walk('projects', join(root, 'projects'), 0, 'projects')
  await walk('reviews', join(root, 'reviews'), 0, 'reviews')
  await walk('skeleton', join(root, 'skeleton'), 0, 'skeleton')

  // 已接入项目的 runs/（从 project-profile.json 的 dir 字段定位）。
  try {
    const projectNames = (await readdir(join(root, 'projects'), { withFileTypes: true }))
      .filter(e => e.isDirectory()).map(e => e.name)
    for (const project of projectNames) {
      const profileText = await readFile(join(root, 'projects', project, 'project-profile.json'), 'utf8').catch(() => '')
      if (profileText === '') continue
      try {
        const profile = JSON.parse(profileText) as { dir?: string }
        if (typeof profile.dir !== 'string') continue
        await walk('runs', join(profile.dir, 'runs'), 0, 'runs')
      } catch {
        continue
      }
    }
  } catch {
    /* 项目目录缺失则跳过 */
  }

  const docCount = segments.length
  const avgLen = docCount > 0 ? segments.reduce((sum, s) => sum + s.tokens.length, 0) / docCount : 1
  return { segments, docCount, avgLen }
}

// ------------------------------------------------------------------ BM25

export interface RecallHit {
  scope: string
  path: string
  section: string
  excerpt: string
  score: number
}

export interface RecallResult {
  ok: true
  query: string
  limit: number
  totalIndexed: number
  hits: RecallHit[]
}

export interface RecallFail {
  ok: false
  error: string
}

function excerptAround(text: string, queryTokens: string[], width = 90): string {
  // 找第一个命中词的位置，截取附近窗口。
  let index = -1
  const lower = text.toLowerCase()
  for (const token of queryTokens) {
    const at = token.length >= 2 ? lower.indexOf(token) : -1
    if (at >= 0 && (index < 0 || at < index)) index = at
  }
  if (index < 0) return text.slice(0, width * 2)
  const start = Math.max(0, index - width / 2)
  const end = Math.min(text.length, index + width * 1.5)
  return (start > 0 ? '…' : '') + text.slice(start, end) + (end < text.length ? '…' : '')
}

/** BM25 检索（k1=1.2, b=0.75），按段落评分取 top N。 */
export function search(corpus: Corpus, query: string, limit: number, scope?: string): RecallResult {
  const queryTokens = tokenize(query)
  if (queryTokens.length === 0) return { ok: true, query, limit, totalIndexed: corpus.docCount, hits: [] }

  const k1 = 1.2
  const b = 0.75
  const docFreq = new Map<string, number>()
  for (const seg of corpus.segments) {
    for (const token of new Set(seg.tokens)) docFreq.set(token, (docFreq.get(token) ?? 0) + 1)
  }
  const n = corpus.docCount
  const avgLen = corpus.avgLen

  const scored: Array<{ seg: Segment; score: number }> = []
  for (const seg of corpus.segments) {
    if (scope !== undefined && seg.scope !== scope) continue
    const tf = new Map<string, number>()
    for (const token of seg.tokens) tf.set(token, (tf.get(token) ?? 0) + 1)
    let score = 0
    for (const token of queryTokens) {
      const freq = tf.get(token)
      if (freq === undefined) continue
      const df = docFreq.get(token) ?? 0
      const idf = Math.log(1 + (n - df + 0.5) / (df + 0.5))
      const norm = 1 - b + b * (seg.tokens.length / avgLen)
      score += idf * (freq * (k1 + 1)) / (freq + k1 * norm)
    }
    if (score > 0) scored.push({ seg, score })
  }
  scored.sort((a, b) => b.score - a.score)

  return {
    ok: true,
    query,
    limit,
    totalIndexed: corpus.docCount,
    hits: scored.slice(0, limit).map(({ seg, score }) => ({
      scope: seg.scope,
      path: seg.path,
      section: seg.section,
      excerpt: excerptAround(seg.text, queryTokens),
      score: Math.round(score * 100) / 100,
    })),
  }
}

/** 便捷入口：构建语料 + 检索（读多写少，直接每次构建，文件量小）。 */
export async function recall(query: string, limit = 5, scope?: string): Promise<RecallResult | RecallFail> {
  if (query.trim() === '') return { ok: false, error: 'query 必填（中文自然语言，如 失败惩罚 或 卡牌 碾压）' }
  try {
    const corpus = await buildCorpus()
    return search(corpus, query, Math.max(1, Math.min(Math.floor(limit) || 5, 30)), scope)
  } catch (error) {
    return { ok: false, error: String(error) }
  }
}
