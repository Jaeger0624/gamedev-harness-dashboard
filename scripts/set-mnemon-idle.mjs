#!/usr/bin/env node
/**
 * set-mnemon-idle.mjs — 把 settings.yaml 的 mnemon.idleReviewMs 调到 600000（10 分钟）。
 * 独立令牌执行（宿主受限令牌写不了 ~/.dsh 既有文件）。纯文本插入，不动其他配置。
 * 用法：node set-mnemon-idle.mjs <settings.yaml>
 */
import { readFileSync, writeFileSync } from 'node:fs'

const file = process.argv[2]
if (!file) { console.error('usage: node set-mnemon-idle.mjs <settings.yaml>'); process.exit(1) }

const lines = readFileSync(file, 'utf8').split(/\r?\n/)
const out = []
let inMnemon = false
let inserted = false

for (const line of lines) {
  if (/^mnemon:\s*$/.test(line)) {
    inMnemon = true
    out.push(line)
    continue
  }
  if (/^[a-z-]+:/.test(line) || /^[A-Z]/.test(line)) inMnemon = false // 顶层键退出
  if (inMnemon && /^  idleReviewMs:/.test(line)) {
    // 已存在：替换值
    out.push('  idleReviewMs: 600000')
    inserted = true
    continue
  }
  out.push(line)
  if (inMnemon && !inserted && /^  \S/.test(line) && !/^  (idleReviewMs|cliPath):/.test(line)) {
    // 在 mnemon 段第一个非目标子键前插入（保守：放在段内任意子键之后也行——直接放段尾更简单）
  }
}

// 若未找到 idleReviewMs：在 mnemon 段内 cliPath 行之后插入。
if (!inserted) {
  const target = '  cliPath:'
  const idx = out.findIndex(l => l.startsWith(target))
  if (idx >= 0) {
    out.splice(idx + 1, 0, '  idleReviewMs: 600000')
    inserted = true
  }
}

if (!inserted) { console.error('FAIL: could not locate mnemon section'); process.exit(2) }

writeFileSync(file, out.join('\n'), 'utf8')
console.log('OK idleReviewMs=600000 written to ' + file)
