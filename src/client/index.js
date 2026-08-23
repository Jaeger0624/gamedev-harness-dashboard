/**
 * gamedev-harness-dashboard — browser half.
 *
 * Main-area dashboard (task-board / dsh-ssh precedent): a sidebar entry row
 * ("Harness 总控台") toggles a full-page view mounted as a direct child of the
 * conversation column ([data-pane=conversation] / [class*=centerCol]),
 * mutually exclusive with the task-board and ssh views. Six tabs:
 *   概览 —— 骨架统计卡片、生长趋势、最近更新、活跃项目、叙事链最近 3 条
 *   原子 —— 品类亲和度矩阵 + 技能原子列表（可展开完整操作指引）
 *   判据 —— 判据列表（内容/适用/有效性记录，可展开）
 *   读书 —— 书架视图（书级状态机：进度/游标/产出合计/章节热力）
 *   项目 —— 项目画像（品类 + 原子覆盖配置）
 *   生长 —— 来路（sources 血缘 + 叙事链时间线）+ 去路（缺口看板·轨道标注）
 * All data flows through the same-origin /api/gamedev-harness route family.
 *
 * Plain JS on purpose: the client bundle contract (window.__ModuleLoader__
 * wrapper) is matched verbatim, and the DOM-only code needs no transpilation.
 */

window.__ModuleLoader__.load({ id: 'gamedev-harness-dashboard', factory: (require) => {
'use strict'
var module = { exports: {} }; var exports = module.exports;

const API = '/api/gamedev-harness'
const ENTRY_ATTR = 'data-dsh-harness-entry'
const VIEW_ATTR = 'data-dsh-harness-view'
const ACTIVE_ATTR = 'data-dsh-harness-active'
const COLUMN_SELECTOR = '[data-pane="conversation"], [class*="centerCol"]'
// Sibling plugins' entries (family order decides the row's insertion anchor).
const FAMILY = '[data-dsh-taskboard-entry], [data-dsh-ssh-entry], [data-dsh-vibe-ops-entry], [data-dsh-harness-entry]'

// ---------------------------------------------------------------- http

async function call(path, body) {
  const response = await fetch(API + path, body === undefined
    ? { headers: { accept: 'application/json' } }
    : { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(body) })
  const parsed = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(parsed.error ?? ('HTTP ' + response.status))
  return parsed
}

// ---------------------------------------------------------------- styles

// Colors follow the dsh design tokens (--dsw-*, auto light/dark); the
// fallbacks after each comma only apply if a token is ever renamed.
const CSS = `
[data-pane=conversation],[class*=centerCol]{position:relative}
[${VIEW_ATTR}]{z-index:60;background:var(--dsw-alias-bg-base,#fff);display:none;position:absolute;inset:0;
  color:var(--dsw-alias-label-primary,#1f2329);
  font:13px/1.5 var(--dsw-font-family,-apple-system,"Segoe UI","Microsoft YaHei",sans-serif);
  flex-direction:column;min-width:0;min-height:0}
html[${ACTIVE_ATTR}]:not([data-dsh-taskboard-active]):not([data-dsh-ssh-active]) [${VIEW_ATTR}]{display:flex}
html[${ACTIVE_ATTR}]:not([data-dsh-taskboard-active]):not([data-dsh-ssh-active]) [data-pane=conversation]>:not([${VIEW_ATTR}]),
html[${ACTIVE_ATTR}]:not([data-dsh-taskboard-active]):not([data-dsh-ssh-active]) [class*=centerCol]>:not([${VIEW_ATTR}]){display:none!important}

[${ENTRY_ATTR}]{width:100%;height:32px;color:var(--dsw-alias-label-secondary,#646a73);cursor:pointer;
  white-space:nowrap;background:none;border:none;border-radius:8px;align-items:center;gap:8px;padding:0 12px;
  font-size:13px;display:flex}
[${ENTRY_ATTR}]:hover{background:var(--dsw-specific-sidebar-nav-item-hover,rgba(128,128,128,.14));color:var(--dsw-alias-label-primary,#1f2329)}
[${ENTRY_ATTR}][data-active]{background:var(--dsw-specific-sidebar-nav-item-active,rgba(43,108,176,.25));color:var(--dsw-alias-label-primary,#1f2329);font-weight:600}
[${ENTRY_ATTR}] .gdhd-entry-icon{flex:none;justify-content:center;align-items:center;display:inline-flex}
[${ENTRY_ATTR}] .gdhd-entry-label{text-overflow:ellipsis;overflow:hidden}
[data-dsh-frame][data-sidebar-collapsed] [${ENTRY_ATTR}]{justify-content:center;width:100%;padding:0}
[data-dsh-frame][data-sidebar-collapsed] [${ENTRY_ATTR}] .gdhd-entry-label{display:none}

.gdhd-head{flex:none;display:flex;align-items:center;gap:10px;padding:14px 16px 10px}
.gdhd-title{font-size:16px;font-weight:700;white-space:nowrap;margin:0;flex:1}
.gdhd-root{color:var(--dsw-alias-label-tertiary,#9aa0ae);font-size:11px;flex:none;max-width:240px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.gdhd-back{background:none;border:none;color:var(--dsw-alias-label-secondary,#646a73);cursor:pointer;font:inherit;
  font-size:12px;padding:4px 10px;border-radius:7px;display:inline-flex;align-items:center;gap:4px;flex:none}
.gdhd-back:hover{background:var(--dsw-alias-interactive-bg-hover,#f2f3f5);color:var(--dsw-alias-label-primary,#1f2329)}
.gdhd-iconbtn{background:none;border:none;color:var(--dsw-alias-label-tertiary,#9aa0ae);cursor:pointer;font-size:14px;padding:2px 6px;border-radius:6px;flex:none}
.gdhd-iconbtn:hover{background:var(--dsw-alias-interactive-bg-hover,#f2f3f5);color:var(--dsw-alias-label-primary,#1f2329)}
.gdhd-tabs{flex:none;display:flex;gap:4px;padding:0 14px;border-bottom:1px solid var(--dsw-alias-separator-primary,#e2e4e9)}
.gdhd-tab{background:none;border:none;border-bottom:2px solid transparent;color:var(--dsw-alias-label-secondary,#646a73);
  cursor:pointer;font:inherit;font-size:12px;padding:7px 12px;border-radius:6px 6px 0 0}
.gdhd-tab:hover{background:var(--dsw-alias-interactive-bg-hover,#f2f3f5)}
.gdhd-tab[data-active]{color:var(--dsw-alias-state-business-primary,#2b6cb0);border-bottom-color:var(--dsw-alias-state-business-primary,#2b6cb0);font-weight:600}
.gdhd-body{flex:1;min-height:0;overflow-y:auto;padding:12px 16px 24px;display:flex;flex-direction:column;gap:10px}
.gdhd-empty{color:var(--dsw-alias-label-tertiary,#9aa0ae);text-align:center;padding:20px 0;font-size:12px}
.gdhd-error{background:var(--dsw-alias-state-error-bg,rgba(229,62,62,.08));color:var(--dsw-alias-state-error-primary,#e53e3e);
  border:1px solid var(--dsw-alias-state-error-primary,#e53e3e);border-radius:8px;padding:8px 12px;font-size:12px}
.gdhd-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(110px,1fr));gap:8px}
.gdhd-stat{background:var(--dsw-alias-bg-layer-2,#f7f8fa);border:1px solid var(--dsw-alias-border-l2,#e2e4e9);border-radius:10px;padding:8px 10px}
.gdhd-stat b{display:block;font-size:18px;line-height:1.2}
.gdhd-stat span{color:var(--dsw-alias-label-secondary,#646a73);font-size:11px}
.gdhd-card{background:var(--dsw-alias-bg-layer-2,#f7f8fa);border:1px solid var(--dsw-alias-border-l2,#e2e4e9);border-radius:10px;padding:10px 12px}
.gdhd-section{color:var(--dsw-alias-label-tertiary,#9aa0ae);font-size:11px;text-transform:uppercase;letter-spacing:.06em;margin:10px 2px 0}
.gdhd-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.gdhd-name{font-weight:600;flex:1;min-width:120px}
.gdhd-meta{color:var(--dsw-alias-label-secondary,#646a73);font-size:11px}
.gdhd-badge{display:inline-block;border-radius:10px;padding:0 8px;font-size:11px;line-height:18px;flex:none;white-space:nowrap}
.gdhd-badge-ok{background:var(--dsw-alias-state-success-primary,#48bb78);color:var(--dsw-alias-label-primary-foreground,#fff)}
.gdhd-badge-warn{background:var(--dsw-alias-state-warn-primary,#ed8936);color:var(--dsw-alias-label-primary-foreground,#fff)}
.gdhd-badge-info{background:var(--dsw-alias-state-business-primary,#2b6cb0);color:var(--dsw-alias-label-primary-foreground,#fff)}
.gdhd-badge-dim{background:var(--dsw-alias-label-tertiary,#9aa0ae);color:var(--dsw-alias-label-primary-foreground,#fff)}
.gdhd-chip{display:inline-block;border-radius:7px;border:1px solid var(--dsw-alias-border-l1,#d0d3d9);padding:1px 8px;font-size:11px;margin:2px 2px 0 0}
.gdhd-chip-core{background:var(--dsw-alias-state-success-bg,rgba(72,187,120,.12));border-color:var(--dsw-alias-state-success-primary,#48bb78);color:var(--dsw-alias-state-success-primary,#48bb78)}
.gdhd-chip-div{background:var(--dsw-alias-state-business-bg,rgba(43,108,176,.12));border-color:var(--dsw-alias-state-business-primary,#2b6cb0);color:var(--dsw-alias-state-business-primary,#2b6cb0)}
.gdhd-chip-dim{color:var(--dsw-alias-label-tertiary,#9aa0ae)}
.gdhd-item{border:1px solid var(--dsw-alias-border-l2,#e2e4e9);border-radius:10px;padding:9px 12px;cursor:pointer;background:var(--dsw-alias-bg-base,#fff)}
.gdhd-item:hover{border-color:var(--dsw-alias-state-business-primary,#2b6cb0)}
.gdhd-item[data-open]{border-color:var(--dsw-alias-state-business-primary,#2b6cb0)}
.gdhd-itemline{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.gdhd-clamp{color:var(--dsw-alias-label-secondary,#646a73);font-size:12px;margin-top:4px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.gdhd-detail{display:none;margin-top:8px;padding-top:8px;border-top:1px dashed var(--dsw-alias-border-l1,#d0d3d9)}
.gdhd-item[data-open] .gdhd-detail{display:block}
.gdhd-pre{white-space:pre-wrap;word-break:break-word;font:12px/1.6 var(--dsw-font-mono,ui-monospace,Consolas,monospace);
  color:var(--dsw-alias-label-secondary,#646a73);margin:6px 0 0;max-height:320px;overflow-y:auto}
.gdhd-table{width:100%;border-collapse:collapse;font-size:11px;margin-top:6px}
.gdhd-table th,.gdhd-table td{border:1px solid var(--dsw-alias-border-l2,#e2e4e9);padding:3px 6px;text-align:left;color:var(--dsw-alias-label-secondary,#646a73)}
.gdhd-table th{color:var(--dsw-alias-label-tertiary,#9aa0ae);font-weight:500}
.gdhd-note{color:var(--dsw-alias-label-tertiary,#9aa0ae);font-size:11px;margin-top:4px}
.gdhd-overrides{margin-top:6px;display:flex;flex-direction:column;gap:4px;font-size:12px}
.gdhd-ovline{color:var(--dsw-alias-label-secondary,#646a73)}
.gdhd-input{background:var(--dsw-alias-bg-base,#fff);border:1px solid var(--dsw-alias-border-l1,#d0d3d9);
  border-radius:7px;color:var(--dsw-alias-label-primary,#1f2329);padding:5px 8px;font-size:12px;flex:1;min-width:120px;box-sizing:border-box}
.gdhd-input:focus{outline:none;border-color:var(--dsw-alias-state-business-primary,#2b6cb0)}
.gdhd-btn{background:var(--dsw-alias-bg-base,#fff);border:1px solid var(--dsw-alias-border-l1,#d0d3d9);
  color:var(--dsw-alias-label-primary,#1f2329);border-radius:7px;padding:4px 10px;font-size:12px;cursor:pointer;flex:none}
.gdhd-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,#f2f3f5)}
.gdhd-primary{background:var(--dsw-alias-button-info-fill,#2b6cb0);border-color:transparent;
  color:var(--dsw-alias-label-primary-foreground,#fff)}
.gdhd-primary:hover:not(:disabled){background:var(--dsw-alias-button-info-hover,#3182ce)}
.gdhd-danger{color:var(--dsw-alias-state-error-primary,#e53e3e)}
.gdhd-toast{position:absolute;left:16px;right:16px;bottom:16px;background:var(--dsw-alias-state-business-primary,#2b6cb0);
  color:var(--dsw-alias-label-primary-foreground,#fff);border-radius:8px;padding:8px 12px;font-size:12px;
  box-shadow:var(--dsw-shadow-lv3,0 4px 16px rgba(0,0,0,.2))}

.gdhd-gridcards{display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:10px}
.gdhd-col-card{background:var(--dsw-alias-bg-layer-2,#f7f8fa);border:1px solid var(--dsw-alias-border-l2,#e2e4e9);
  border-radius:10px;padding:8px 10px;display:flex;flex-direction:column;gap:2px;min-width:0}
.gdhd-col-zh{font-size:13px;font-weight:600;color:var(--dsw-alias-label-primary,#1f2329)}
.gdhd-col-en{font-size:11px;color:var(--dsw-alias-label-tertiary,#9aa0ae);
  font-family:var(--dsw-font-mono,ui-monospace,Consolas,monospace)}
.gdhd-atom-card{border:1px solid var(--dsw-alias-border-l2,#e2e4e9);border-radius:12px;padding:12px 14px;
  background:var(--dsw-alias-bg-base,#fff);cursor:pointer;display:flex;flex-direction:column;gap:6px;min-width:0;
  transition:box-shadow .12s,transform .12s,border-color .12s}
.gdhd-atom-card:hover{border-color:var(--dsw-alias-state-business-primary,#2b6cb0);
  box-shadow:var(--dsw-shadow-lv2,0 4px 14px rgba(0,0,0,.08));transform:translateY(-1px)}
.gdhd-atom-card[data-open]{border-color:var(--dsw-alias-state-business-primary,#2b6cb0)}
.gdhd-atom-card[data-open] .gdhd-detail{display:block}
.gdhd-atom-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.gdhd-atom-name{font-size:14px;font-weight:600;flex:1;min-width:0;
  overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gdhd-atom-slug{font-size:10px;color:var(--dsw-alias-label-tertiary,#9aa0ae);
  font-family:var(--dsw-font-mono,ui-monospace,Consolas,monospace)}
.gdhd-prim{border-radius:7px;padding:1px 8px;font-size:11px;
  background:var(--dsw-alias-state-business-bg,rgba(43,108,176,.12));
  color:var(--dsw-alias-state-business-primary,#2b6cb0);
  display:inline-flex;align-items:center;gap:4px;flex:none}
.gdhd-prim-en{font-size:10px;opacity:.65;font-family:var(--dsw-font-mono,ui-monospace,Consolas,monospace)}
.gdhd-col-card{cursor:pointer}
.gdhd-col-card[data-active]{border-color:var(--dsw-alias-state-business-primary,#2b6cb0);box-shadow:0 0 0 1px var(--dsw-alias-state-business-primary,#2b6cb0)}
.gdhd-col-count{color:var(--dsw-alias-label-tertiary,#9aa0ae);font-size:11px;margin-left:auto;flex:none}
.gdhd-progress{height:4px;border-radius:2px;background:var(--dsw-alias-border-l2,#e2e4e9);overflow:hidden;flex:1;min-width:60px}
.gdhd-progress>i{display:block;height:100%;background:var(--dsw-alias-state-warn-primary,#ed8936);border-radius:2px}

/* 读书 tab：章节热力条 + 生长趋势图 */
.gdhd-heat{display:flex;flex-wrap:wrap;gap:2px;margin-top:6px}
.gdhd-heat i{width:9px;height:9px;border-radius:2px;background:var(--dsw-alias-border-l2,#e2e4e9);flex:none}
.gdhd-heat i[data-s=done]{background:var(--dsw-alias-state-success-primary,#48bb78)}
.gdhd-heat i[data-s=reading]{background:var(--dsw-alias-state-business-primary,#2b6cb0)}
.gdhd-heat i[data-s=skipped]{background:var(--dsw-alias-label-tertiary,#9aa0ae);opacity:.45}
.gdhd-heat i[data-s=revisit]{background:var(--dsw-alias-state-warn-primary,#ed8936)}
.gdhd-heat i[data-cursor]{outline:2px solid var(--dsw-alias-state-business-primary,#2b6cb0);outline-offset:1px}
.gdhd-trend{width:100%;height:auto;display:block;margin-top:4px}
.gdhd-src-products{font-size:12px;color:var(--dsw-alias-label-secondary,#646a73);margin-top:4px;white-space:pre-wrap;word-break:break-word}
`

// ---------------------------------------------------------------- helpers

function el(tag, className, text) {
  const node = document.createElement(tag)
  if (className !== undefined) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

function fmtTime(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const pad = (v) => String(v).padStart(2, '0')
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes())
}

function badge(text, tone) {
  return el('span', 'gdhd-badge gdhd-badge-' + tone, text)
}

function chip(text, tone) {
  return el('span', 'gdhd-chip gdhd-chip-' + (tone ?? 'dim'), text)
}

function statusTone(status) {
  if (status === '正式') return 'ok'
  if (status === '候选') return 'warn'
  return 'dim'
}

/** 展开/收起切换（data-open 属性）：必须删除属性而非赋值 undefined——
 *  dataset 会把 undefined 转成字符串 "undefined"（truthy），CSS [data-open] 仍匹配，导致无法收起。 */
function toggleOpen(node) {
  if (node.hasAttribute('data-open')) node.removeAttribute('data-open')
  else node.setAttribute('data-open', '')
}

// ---------------------------------------------------------------- view

class HarnessView {
  constructor(onBack) {
    const style = document.createElement('style')
    style.textContent = CSS
    document.head.appendChild(style)

    this.view = el('div')
    this.view.setAttribute(VIEW_ATTR, '')

    const head = el('div', 'gdhd-head')
    this.back = el('button', 'gdhd-back', '← 返回会话')
    this.back.type = 'button'
    this.back.addEventListener('click', () => onBack())
    head.appendChild(this.back)
    head.appendChild(el('span', 'gdhd-title', '🛠 Harness 总控台'))
    this.rootLabel = el('span', 'gdhd-root', '')
    head.appendChild(this.rootLabel)
    const refresh = el('button', 'gdhd-iconbtn', '⟳')
    refresh.title = '刷新'
    refresh.addEventListener('click', () => void this.refresh())
    head.appendChild(refresh)

    this.tabs = el('div', 'gdhd-tabs')
    this.tabDefs = [
      { id: 'overview', label: '概览' },
      { id: 'atoms', label: '原子' },
      { id: 'verdicts', label: '判据' },
      { id: 'books', label: '读书' },
      { id: 'projects', label: '项目' },
      { id: 'growth', label: '生长' },
    ]
    for (const def of this.tabDefs) {
      const tab = el('button', 'gdhd-tab', def.label)
      tab.dataset.tab = def.id
      tab.addEventListener('click', () => this.switchTo(def.id))
      this.tabs.appendChild(tab)
    }

    this.body = el('div', 'gdhd-body')
    this.view.append(head, this.tabs, this.body)

    this.active = 'overview'
    this.cache = {}
    this.loading = new Set()
    // 注入向导草稿
    this.showInitForm = false
    this.draft = { dir: '', name: '', genre: '', role: 'game', coreAdd: [], coreRemove: [], divergentAdd: [], divergentRemove: [], notes: '' }
    this.showRunForm = null
    this.runDraft = { title: '', task: 'unit-design', pipeline: '' }
    this.recallQuery = ''
    this.recallState = null
    // 原子 tab：原语筛选（ROADMAP ①）
    this.primFilter = null
  }

  /** Keep the view mounted as a direct child of the conversation column. */
  ensureMounted() {
    const column = document.querySelector(COLUMN_SELECTOR)
    if (column === null) return
    if (this.view.parentElement !== column) column.appendChild(this.view)
  }

  isOpen() {
    return document.documentElement.hasAttribute(ACTIVE_ATTR)
  }

  setOpen(open) {
    const html = document.documentElement
    if (open) html.setAttribute(ACTIVE_ATTR, '')
    else html.removeAttribute(ACTIVE_ATTR)
    if (open) void this.render()
  }

  switchTo(id) {
    this.active = id
    for (const tab of this.tabs.children) {
      if (tab.dataset.tab === id) tab.setAttribute('data-active', '')
      else tab.removeAttribute('data-active')
    }
    void this.render()
  }

  toast(message, ms = 2600) {
    const note = el('div', 'gdhd-toast', message)
    this.view.appendChild(note)
    window.setTimeout(() => note.remove(), ms)
  }

  async load(key) {
    if (this.cache[key] !== undefined || this.loading.has(key)) return this.cache[key]
    this.loading.add(key)
    this.body.textContent = ''
    this.body.appendChild(el('div', 'gdhd-empty', '加载中…'))
    try {
      const data = await call('/' + key)
      if (!data.ok) throw new Error(data.error ?? 'harness 读取失败')
      if (key === 'status') this.rootLabel.textContent = data.root
      this.cache[key] = data
      return data
    } catch (error) {
      this.cache[key] = { __error: error.message }
      return this.cache[key]
    } finally {
      this.loading.delete(key)
    }
  }

  async refresh() {
    this.cache = {}
    this.rootLabel.textContent = ''
    await this.render()
  }

  async render() {
    const key = this.active === 'overview' ? 'status' : this.active
    const data = await this.load(key)
    this.body.textContent = ''
    if (data.__error !== undefined) {
      this.body.appendChild(el('div', 'gdhd-error', '加载失败：' + data.__error))
      return
    }
    if (this.active === 'overview') this.renderOverview(data)
    else if (this.active === 'atoms') this.renderAtoms(data)
    else if (this.active === 'verdicts') this.renderVerdicts(data)
    else if (this.active === 'books') this.renderBooks(data)
    else if (this.active === 'projects') this.renderProjects(data)
    else if (this.active === 'growth') this.renderGrowth(data)
  }

  // ---- 概览 ----

  async searchRecall(query) {
    if (query.trim() === '') { this.recallState = null; return }
    try {
      const data = await call('/recall?q=' + encodeURIComponent(query.trim()) + '&limit=6')
      this.recallState = data
    } catch (error) {
      this.recallState = { ok: false, error: error.message, hits: [] }
    }
    void this.render()
  }

  renderRecallResults() {
    const state = this.recallState
    if (state === null || state === undefined) return
    this.body.appendChild(el('div', 'gdhd-section', '记忆河检索：' + (state.query ?? '') + '（' + state.totalIndexed + ' 段已索引）'))
    if (state.ok === false || state.hits === undefined) {
      this.body.appendChild(el('div', 'gdhd-error', '检索失败：' + (state.error ?? '未知错误')))
      return
    }
    if (state.hits.length === 0) {
      this.body.appendChild(el('div', 'gdhd-empty', '无命中'))
      return
    }
    for (const hit of state.hits) {
      const card = el('div', 'gdhd-card')
      const row = el('div', 'gdhd-itemline')
      row.appendChild(badge(hit.scope, 'info'))
      row.appendChild(el('span', 'gdhd-meta', hit.path + ' · ' + hit.section + ' · ' + hit.score))
      card.appendChild(row)
      card.appendChild(el('div', 'gdhd-meta', hit.excerpt))
      this.body.appendChild(card)
    }
  }

  async loadScoresInto(container) {
    container.textContent = ''
    try {
      const data = await call('/scores')
      if (!data.ok) { container.appendChild(el('div', 'gdhd-meta', '读取失败：' + data.error)); return }
      if (data.scores.length === 0) { container.appendChild(el('div', 'gdhd-meta', '尚无评分——完成一次 run 的阶段 5 回顾后出现')); return }
      for (const s of data.scores.slice(0, 8)) {
        const card = el('div', 'gdhd-card')
        const row = el('div', 'gdhd-row')
        row.appendChild(el('span', 'gdhd-name', s.run))
        row.appendChild(badge(s.project, 'info'))
        if (s.total !== null) row.appendChild(badge(s.total + '/10', 'ok'))
        card.appendChild(row)
        const parts = []
        if (s.mechanics !== null) parts.push('机制 ' + s.mechanics)
        if (s.player !== null) parts.push('体验 ' + s.player)
        if (s.philosophy !== null) parts.push('哲学 ' + s.philosophy)
        card.appendChild(el('div', 'gdhd-meta', parts.join(' · ')))
        container.appendChild(card)
      }
    } catch (error) {
      container.appendChild(el('div', 'gdhd-meta', '读取失败：' + error.message))
    }
  }

  /** 生长趋势（ROADMAP ⑬）：按日期的累计计数折线（技能原子/判据/骨架条目/叙事链）。 */
  async loadTrendInto(container) {
    container.textContent = ''
    try {
      const data = await call('/growth-trend')
      if (!data.ok) { container.appendChild(el('div', 'gdhd-meta', '读取失败：' + data.error)); return }
      if (data.points.length === 0) { container.appendChild(el('div', 'gdhd-meta', '尚无生长记录')); return }
      container.appendChild(this.renderTrendChart(data.points))
      const totals = data.totals
      const legend = el('div', 'gdhd-row')
      const defs = [
        ['技能原子', totals.skills, 'var(--dsw-alias-state-business-primary,#2b6cb0)'],
        ['判据', totals.verdicts, 'var(--dsw-alias-state-success-primary,#48bb78)'],
        ['骨架条目', totals.skeleton, 'var(--dsw-alias-state-warn-primary,#ed8936)'],
        ['叙事链', totals.narrative, 'var(--dsw-alias-label-tertiary,#9aa0ae)'],
      ]
      for (const [label, n, color] of defs) {
        const item = el('span', 'gdhd-meta', '■ ' + label + ' ' + n)
        item.style.color = color
        legend.appendChild(item)
      }
      container.appendChild(legend)
    } catch (error) {
      container.appendChild(el('div', 'gdhd-meta', '读取失败：' + error.message))
    }
  }

  /** 纯 SVG 折线图（无依赖）：x = 日期（按点序号），y = 累计计数。 */
  renderTrendChart(points) {
    const W = 640, H = 150, PAD_L = 28, PAD_R = 10, PAD_T = 8, PAD_B = 20
    const ns = 'http://www.w3.org/2000/svg'
    const svg = document.createElementNS(ns, 'svg')
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H)
    svg.setAttribute('class', 'gdhd-trend')
    const maxY = Math.max(1, ...points.map(p => Math.max(p.skills, p.verdicts, p.skeleton, p.narrative)))
    const x = (i) => PAD_L + (points.length === 1 ? (W - PAD_L - PAD_R) / 2 : i * (W - PAD_L - PAD_R) / (points.length - 1))
    const y = (v) => PAD_T + (H - PAD_T - PAD_B) * (1 - v / maxY)

    // y 轴参考线（最大值/一半）。
    const axisColor = 'var(--dsw-alias-border-l2,#e2e4e9)'
    for (const v of [0, Math.round(maxY / 2), maxY]) {
      const line = document.createElementNS(ns, 'line')
      line.setAttribute('x1', PAD_L); line.setAttribute('x2', W - PAD_R)
      line.setAttribute('y1', y(v)); line.setAttribute('y2', y(v))
      line.setAttribute('stroke', axisColor); line.setAttribute('stroke-dasharray', '3 3')
      svg.appendChild(line)
      const label = document.createElementNS(ns, 'text')
      label.setAttribute('x', 2); label.setAttribute('y', y(v) + 3)
      label.setAttribute('font-size', '9'); label.setAttribute('fill', 'var(--dsw-alias-label-tertiary,#9aa0ae)')
      label.textContent = String(v)
      svg.appendChild(label)
    }

    const series = [
      ['skills', 'var(--dsw-alias-state-business-primary,#2b6cb0)'],
      ['verdicts', 'var(--dsw-alias-state-success-primary,#48bb78)'],
      ['skeleton', 'var(--dsw-alias-state-warn-primary,#ed8936)'],
      ['narrative', 'var(--dsw-alias-label-tertiary,#9aa0ae)'],
    ]
    for (const [key, color] of series) {
      const poly = document.createElementNS(ns, 'polyline')
      poly.setAttribute('points', points.map((p, i) => x(i) + ',' + y(p[key])).join(' '))
      poly.setAttribute('fill', 'none')
      poly.setAttribute('stroke', color)
      poly.setAttribute('stroke-width', '1.6')
      svg.appendChild(poly)
    }

    // x 轴首尾日期。
    for (const [i, anchor] of [[0, 'start'], [points.length - 1, 'end']]) {
      const label = document.createElementNS(ns, 'text')
      label.setAttribute('x', x(i)); label.setAttribute('y', H - 6)
      label.setAttribute('font-size', '9'); label.setAttribute('text-anchor', anchor)
      label.setAttribute('fill', 'var(--dsw-alias-label-tertiary,#9aa0ae)')
      label.textContent = points[i].date
      svg.appendChild(label)
    }
    return svg
  }

  renderOverview(status) {
    // 记忆河检索框 + 结果区。
    const searchRow = el('div', 'gdhd-row')
    const searchInput = el('input', 'gdhd-input')
    searchInput.placeholder = '检索记忆河（如 失败惩罚 / 卡牌碾压 / 心理模拟）'
    searchInput.value = this.recallQuery ?? ''
    const searchBtn = el('button', 'gdhd-btn gdhd-primary', '检索')
    searchBtn.type = 'button'
    const doSearch = () => {
      this.recallQuery = searchInput.value
      void this.searchRecall(searchInput.value)
    }
    searchBtn.addEventListener('click', doSearch)
    searchInput.addEventListener('keydown', (event) => { if (event.key === 'Enter') doSearch() })
    searchRow.appendChild(searchInput)
    searchRow.appendChild(searchBtn)
    this.body.appendChild(searchRow)

    const counts = status.counts
    const statDefs = [
      ['认知原语', counts.primitives],
      ['技能原子', counts.skills],
      ['判据', counts.verdicts],
      ['品类包', counts.packs],
      ['流水线', counts.pipelines],
      ['项目', counts.projects],
      ['决策', counts.decisions],
      ['骨架块', counts.skeletonBlocks],
    ]
    const grid = el('div', 'gdhd-grid')
    for (const [label, value] of statDefs) {
      const stat = el('div', 'gdhd-stat')
      stat.appendChild(el('b', undefined, String(value)))
      stat.appendChild(el('span', undefined, label))
      grid.appendChild(stat)
    }
    this.body.appendChild(grid)

    // 生长趋势（ROADMAP ⑬）：框架什么时候、从哪里长出来的。
    this.body.appendChild(el('div', 'gdhd-section', '生长趋势（累计）'))
    const trendCard = el('div', 'gdhd-card')
    trendCard.appendChild(el('div', 'gdhd-empty', '加载中…'))
    this.body.appendChild(trendCard)
    void this.loadTrendInto(trendCard)

    this.body.appendChild(el('div', 'gdhd-section', '最近更新'))
    if (status.recentUpdates.length === 0) this.body.appendChild(el('div', 'gdhd-empty', '暂无更新'))
    for (const item of status.recentUpdates) {
      const card = el('div', 'gdhd-card')
      const row = el('div', 'gdhd-row')
      row.appendChild(el('span', 'gdhd-name', item.path))
      card.appendChild(row)
      card.appendChild(el('div', 'gdhd-meta', fmtTime(item.updatedAt)))
      this.body.appendChild(card)
    }

    this.body.appendChild(el('div', 'gdhd-section', '已接入项目（' + status.projects.length + '）'))
    if (status.projects.length === 0) {
      const empty = el('div', 'gdhd-card')
      empty.appendChild(el('div', 'gdhd-meta', '尚无已接入项目——到「项目」tab 选择游戏项目工作目录注入 harness（opt-in，其他项目不受影响）'))
      this.body.appendChild(empty)
    }
    for (const project of status.projects) {
      const card = el('div', 'gdhd-card')
      const row = el('div', 'gdhd-row')
      row.appendChild(el('span', 'gdhd-name', project.name))
      if (project.genre !== '') row.appendChild(chip(project.genre, 'info'))
      card.appendChild(row)
      if (project.warn !== null) {
        card.appendChild(el('div', 'gdhd-error', '⚠ ' + project.warn))
      } else if (project.latestRun !== null) {
        card.appendChild(el('div', 'gdhd-meta', '最近 run：' + project.latestRun))
      } else {
        card.appendChild(el('div', 'gdhd-meta', '已接入，尚无 run'))
      }
      this.body.appendChild(card)
    }

    const narrativeHead = el('div', 'gdhd-row')
    narrativeHead.appendChild(el('span', 'gdhd-section', '叙事链最近 ' + status.narrative.length + ' 条'))
    const allTimeline = el('button', 'gdhd-btn', '全部时间线 →')
    allTimeline.type = 'button'
    allTimeline.title = '完整叙事链时间线在「生长」tab 的来路区'
    allTimeline.addEventListener('click', () => this.switchTo('growth'))
    narrativeHead.appendChild(allTimeline)
    this.body.appendChild(narrativeHead)
    for (const entry of status.narrative) {
      const card = el('div', 'gdhd-card')
      const row = el('div', 'gdhd-row')
      row.appendChild(el('span', 'gdhd-name', entry.title))
      row.appendChild(badge(entry.date, 'info'))
      card.appendChild(row)
      if (entry.summary !== '') card.appendChild(el('div', 'gdhd-meta', entry.summary))
      this.body.appendChild(card)
    }

    this.renderRecallResults()

    this.body.appendChild(el('div', 'gdhd-section', '评分趋势（最近 run）'))
    const scoresWrap = el('div')
    this.body.appendChild(scoresWrap)
    void this.loadScoresInto(scoresWrap)
  }

  // ---- 原子 ----

  renderAtoms(data) {
    const primById = new Map(data.primitives.map(p => [p.id, p.title]))
    const metrics = data.metrics ?? {}
    const usage = data.usage ?? {}

    // 原语 → 原子数 / 分组（① 分组视图 · ② 计数与未开垦）。
    const countByPrim = new Map()
    const skillsByPrim = new Map()
    const unassigned = []
    for (const skill of data.skills) {
      const primId = skill.primitive.replace(/\.md$/, '')
      if (primId !== '' && primById.has(primId)) {
        countByPrim.set(primId, (countByPrim.get(primId) ?? 0) + 1)
        const list = skillsByPrim.get(primId) ?? []
        list.push(skill)
        skillsByPrim.set(primId, list)
      } else {
        unassigned.push(skill)
      }
    }

    // 认知原语：中英对照 + 挂载计数，点击筛出该原语名下的原子（①②）。
    this.body.appendChild(el('div', 'gdhd-section', '认知原语（' + data.primitives.length + '）· 点击筛出该原语的原子'))
    const primGrid = el('div', 'gdhd-gridcards')
    for (const p of data.primitives) {
      const count = countByPrim.get(p.id) ?? 0
      const card = el('div', 'gdhd-col-card')
      if (this.primFilter === p.id) card.setAttribute('data-active', '')
      card.title = count > 0 ? '点击只显示该原语的原子（再点一次取消）' : '未开垦：该认知原语领域还没长出技能原子'
      const head = el('div', 'gdhd-row')
      head.appendChild(el('span', 'gdhd-col-zh', p.title.replace(/[（(].*$/, '').trim()))
      head.appendChild(el('span', 'gdhd-col-count', '×' + count))
      card.appendChild(head)
      card.appendChild(el('span', 'gdhd-col-en', p.id))
      card.addEventListener('click', () => {
        this.primFilter = this.primFilter === p.id ? null : p.id
        void this.render()
      })
      primGrid.appendChild(card)
    }
    this.body.appendChild(primGrid)
    this.body.appendChild(el('div', 'gdhd-note', '技能原子各挂一个认知原语（GOVERNANCE 铁律：一个原子只能挂一个原语）。'))

    // ② 未开垦原语提示：无原子的原语单独成组——框架生长信号。
    const uncultivated = data.primitives.filter(p => (countByPrim.get(p.id) ?? 0) === 0)
    if (uncultivated.length > 0) {
      const hint = el('div', 'gdhd-card')
      const headRow = el('div', 'gdhd-row')
      headRow.appendChild(badge('未开垦 ×' + uncultivated.length, 'warn'))
      headRow.appendChild(el('span', 'gdhd-name', '这些认知原语领域还没长出技能原子'))
      hint.appendChild(headRow)
      const line = el('div', 'gdhd-row')
      for (const p of uncultivated) line.appendChild(chip(this.primZhOf(primById, p.id) + ' (' + p.id + ')', 'dim'))
      hint.appendChild(line)
      hint.appendChild(el('div', 'gdhd-note', '框架生长信号：run 阶段 5 回顾若在这些领域反复出现同一操作，可用 harness_atom_propose 提议新原子（详见「生长」tab）。'))
      this.body.appendChild(hint)
    }

    // 品类亲和度矩阵。
    const genres = Object.keys(data.affinity)
    if (genres.length > 0) {
      this.body.appendChild(el('div', 'gdhd-section', '品类亲和度矩阵'))
      for (const genre of genres) {
        const m = data.affinity[genre]
        const card = el('div', 'gdhd-card')
        const row = el('div', 'gdhd-row')
        row.appendChild(el('span', 'gdhd-name', genre))
        card.appendChild(row)
        if (m.core_atoms.length > 0) {
          const line = el('div', 'gdhd-row')
          line.appendChild(el('span', 'gdhd-meta', '核心'))
          for (const a of m.core_atoms) line.appendChild(this.atomChip(a, primById, 'core'))
          card.appendChild(line)
        }
        if (m.divergent_atoms.length > 0) {
          const line = el('div', 'gdhd-row')
          line.appendChild(el('span', 'gdhd-meta', '发散'))
          for (const a of m.divergent_atoms) line.appendChild(this.atomChip(a, primById, 'div'))
          card.appendChild(line)
        }
        if (m.dormant_atoms.length > 0) {
          const line = el('div', 'gdhd-row')
          line.appendChild(el('span', 'gdhd-meta', '休眠'))
          for (const a of m.dormant_atoms) line.appendChild(this.atomChip(a, primById, 'dim'))
          card.appendChild(line)
        }
        for (const c of m.constraints ?? []) card.appendChild(el('div', 'gdhd-note', '⚠ ' + c))
        if (m.notes !== undefined) card.appendChild(el('div', 'gdhd-note', m.notes))
        this.body.appendChild(card)
      }
    }

    // 技能原子：默认按原语分组陈列（①）；有筛选时只显示该原语一组。
    if (data.skills.length === 0) {
      this.body.appendChild(el('div', 'gdhd-section', '技能原子（0）'))
      this.body.appendChild(el('div', 'gdhd-empty', 'atoms/skills/ 下暂无技能原子'))
      return
    }
    if (this.primFilter !== null) {
      const p = data.primitives.find(x => x.id === this.primFilter)
      const headRow = el('div', 'gdhd-row')
      headRow.appendChild(el('span', 'gdhd-section', '已筛选：' + (p !== undefined ? this.primZhOf(primById, p.id) + '（' + p.id + '）' : this.primFilter)))
      const clear = el('button', 'gdhd-btn', '× 清除筛选')
      clear.type = 'button'
      clear.addEventListener('click', () => { this.primFilter = null; void this.render() })
      headRow.appendChild(clear)
      this.body.appendChild(headRow)
      const filtered = skillsByPrim.get(this.primFilter) ?? []
      if (filtered.length === 0) this.body.appendChild(el('div', 'gdhd-empty', '该原语名下暂无技能原子'))
      const grid = el('div', 'gdhd-gridcards')
      for (const skill of filtered) grid.appendChild(this.renderAtomCard(skill, primById, metrics, usage))
      this.body.appendChild(grid)
      return
    }
    this.body.appendChild(el('div', 'gdhd-section', '技能原子（' + data.skills.length + '）· 按原语分组'))
    for (const p of data.primitives) {
      const skills = skillsByPrim.get(p.id)
      if (skills === undefined || skills.length === 0) continue
      this.body.appendChild(el('div', 'gdhd-meta', this.primZhOf(primById, p.id) + '（' + p.id + '）×' + skills.length))
      const grid = el('div', 'gdhd-gridcards')
      for (const skill of skills) grid.appendChild(this.renderAtomCard(skill, primById, metrics, usage))
      this.body.appendChild(grid)
    }
    if (unassigned.length > 0) {
      this.body.appendChild(el('div', 'gdhd-meta', '未挂原语 ×' + unassigned.length))
      const grid = el('div', 'gdhd-gridcards')
      for (const skill of unassigned) grid.appendChild(this.renderAtomCard(skill, primById, metrics, usage))
      this.body.appendChild(grid)
    }
  }

  /** 原语中文名（剥离括号标注，主显示用）。 */
  primZhOf(primById, id) {
    const zh = primById.get(id) ?? id
    return zh.replace(/[（(].*$/, '').trim()
  }

  /** 原子 chip：优先显示中文名（从认知原语表查），未知回退 slug。 */
  atomChip(id, primById, tone) {
    return chip(this.primZhOf(primById, id), tone)
  }

  renderAtomCard(skill, primById, metrics, usage) {
    const card = el('div', 'gdhd-atom-card')
    const head = el('div', 'gdhd-atom-head')
    // 中文名：剥离「（slug）」与「[状态]」标记。
    const nameMatch = skill.title.match(/^([^（(]+)/)
    const zhName = (nameMatch?.[1] ?? skill.title).trim()
    head.appendChild(el('span', 'gdhd-atom-name', zhName))
    if (skill.id !== zhName) head.appendChild(el('span', 'gdhd-atom-slug', skill.id))
    head.appendChild(badge(skill.status, statusTone(skill.status)))
    card.appendChild(head)

    if (skill.primitive !== '') {
      const primId = skill.primitive.replace(/\.md$/, '')
      const primZh = this.primZhOf(primById, primId)
      const primBadge = el('span', 'gdhd-prim')
      primBadge.appendChild(document.createTextNode(primZh))
      if (primZh !== primId) primBadge.appendChild(el('span', 'gdhd-prim-en', primId))
      const row = el('div', 'gdhd-row')
      row.appendChild(primBadge)
      row.appendChild(el('span', 'gdhd-meta', '认知原语'))
      card.appendChild(row)
    }

    if (skill.oneLiner !== '') card.appendChild(el('div', 'gdhd-clamp', skill.oneLiner))

    // ⑥ 方向信号（metrics/_INDEX.json）：下次从哪出发。
    const signal = metrics !== undefined ? metrics[skill.id] : undefined
    if (signal !== undefined && signal.direction !== '') {
      card.appendChild(el('div', 'gdhd-meta', '🧭 ' + signal.direction))
    }

    // ⑥ 候选 → 正式验证进度（3 次真实 run，从 review 回写聚合）。
    if (skill.status === '候选') {
      const used = usage !== undefined ? (usage[skill.id] ?? 0) : 0
      const verified = Math.min(used, 3)
      const row = el('div', 'gdhd-row')
      row.appendChild(el('span', 'gdhd-meta', '转正验证 已验 ' + verified + '/3'))
      const bar = el('div', 'gdhd-progress')
      const fill = el('i')
      fill.style.width = Math.round(verified / 3 * 100) + '%'
      bar.appendChild(fill)
      row.appendChild(bar)
      card.appendChild(row)
    }

    if (skill.history.length > 0) card.appendChild(el('div', 'gdhd-meta', '演化 ' + skill.history.length + ' 条 · 点击展开')).style.textAlign = 'right'

    const detail = el('div', 'gdhd-detail')
    if (signal !== undefined) {
      if (signal.last_pivot !== '') detail.appendChild(el('div', 'gdhd-meta', '最近转向：' + signal.last_pivot))
      for (const c of signal.constraints) detail.appendChild(el('div', 'gdhd-note', '⚠ 不要再走：' + c))
    }
    if (skill.history.length > 0) {
      detail.appendChild(el('div', 'gdhd-meta', '演化决策史'))
      for (const h of skill.history) detail.appendChild(el('div', 'gdhd-meta', '· ' + h))
    }
    detail.appendChild(el('pre', 'gdhd-pre', skill.content))
    card.appendChild(detail)
    card.addEventListener('click', () => toggleOpen(card))
    return card
  }

  // ---- 判据 ----

  renderVerdicts(data) {
    this.body.appendChild(el('div', 'gdhd-section', '判据库（' + data.verdicts.length + '）'))
    this.body.appendChild(el('div', 'gdhd-note', '点击卡片展开内容 / 反面 / 有效性记录。判据 = 判断标准，不是知识陈述。'))
    if (data.verdicts.length === 0) {
      this.body.appendChild(el('div', 'gdhd-empty', 'verdicts/ 下暂无判据'))
      return
    }
    const grid = el('div', 'gdhd-gridcards')
    for (const verdict of data.verdicts) {
      const item = el('div', 'gdhd-atom-card')
      const head = el('div', 'gdhd-atom-head')
      head.appendChild(el('span', 'gdhd-atom-name', verdict.title))
      if (verdict.applies !== '') head.appendChild(chip(verdict.applies, 'info'))
      head.appendChild(el('span', 'gdhd-meta', '有效性 ' + verdict.effectiveness.length + ' 条'))
      item.appendChild(head)
      if (verdict.content !== '') item.appendChild(el('div', 'gdhd-clamp', verdict.content))
      const detail = el('div', 'gdhd-detail')
      if (verdict.content !== '') {
        detail.appendChild(el('div', 'gdhd-meta', '内容'))
        detail.appendChild(el('pre', 'gdhd-pre', verdict.content))
      }
      if (verdict.counter !== '') {
        detail.appendChild(el('div', 'gdhd-meta', '反面'))
        detail.appendChild(el('pre', 'gdhd-pre', verdict.counter))
      }
      if (verdict.effectiveness.length > 0) {
        detail.appendChild(el('div', 'gdhd-meta', '有效性记录'))
        const table = el('table', 'gdhd-table')
        const head = el('tr')
        for (const h of ['日期', '项目', '结果', '备注']) head.appendChild(el('th', undefined, h))
        table.appendChild(head)
        for (const row of verdict.effectiveness) {
          const tr = el('tr')
          tr.appendChild(el('td', undefined, row.date))
          tr.appendChild(el('td', undefined, row.project))
          tr.appendChild(el('td', undefined, row.result))
          tr.appendChild(el('td', undefined, row.note))
          table.appendChild(tr)
        }
        detail.appendChild(table)
      }
      item.appendChild(detail)
      item.addEventListener('click', () => toggleOpen(item))
      grid.appendChild(item)
    }
    this.body.appendChild(grid)
  }

  // ---- 读书（G-05：书架视图——书级状态机的可视化）----

  bookStatusTone(status) {
    if (status === 'reading') return 'info'
    if (status === 'finished') return 'ok'
    if (status === 'paused') return 'warn'
    return 'dim'
  }

  renderBooks(data) {
    const headRow = el('div', 'gdhd-row')
    headRow.appendChild(el('span', 'gdhd-name', '书架（' + data.books.length + '）'))
    headRow.appendChild(el('span', 'gdhd-meta', '跨 ' + data.scanned + ' 个工作区聚合'))
    this.body.appendChild(headRow)
    this.body.appendChild(el('div', 'gdhd-note', '书 = 持久状态对象（books/<slug>/book.json）：一次会话 = 一节阅读轮，一轮一轮交流取舍。绿=已读 蓝=在读 橙=重读 灰=未读/跳过，蓝框=游标。'))

    if (data.books.length === 0) {
      this.body.appendChild(el('div', 'gdhd-empty', '书架空——在任意工作区按 books/<slug>/ 规范入库一本书后出现'))
      return
    }
    for (const book of data.books) {
      const card = el('div', 'gdhd-atom-card')
      const head = el('div', 'gdhd-atom-head')
      head.appendChild(el('span', 'gdhd-atom-name', book.title))
      head.appendChild(badge(book.status, this.bookStatusTone(book.status)))
      head.appendChild(chip(book.workspace, 'div'))
      card.appendChild(head)
      if (book.author !== '') card.appendChild(el('div', 'gdhd-meta', book.author))

      // 进度条：已读节 / 总节。
      const pct = book.counts.total > 0 ? Math.round(book.counts.done / book.counts.total * 100) : 0
      const progRow = el('div', 'gdhd-row')
      progRow.appendChild(el('span', 'gdhd-meta', '已读 ' + book.counts.done + '/' + book.counts.total + ' 节（' + pct + '%）'))
      const bar = el('div', 'gdhd-progress')
      const fill = el('i')
      fill.style.width = pct + '%'
      fill.style.background = 'var(--dsw-alias-state-success-primary,#48bb78)'
      bar.appendChild(fill)
      progRow.appendChild(bar)
      card.appendChild(progRow)

      // 游标与轮次。
      const meta = []
      if (book.cursorTitles.length > 0) meta.push('游标：' + book.cursorTitles.join('、'))
      meta.push('阅读轮 ×' + book.summary.rounds)
      meta.push('接受 ' + book.summary.accepted + ' / 拒 ' + book.summary.rejected + ' / 搁置 ' + book.summary.deferred)
      if (book.lastReadAt !== null) meta.push('最近阅读 ' + book.lastReadAt)
      card.appendChild(el('div', 'gdhd-meta', meta.join(' · ')))

      // 产出合计（沉淀统计）。
      const yRow = el('div', 'gdhd-row')
      yRow.appendChild(el('span', 'gdhd-meta', '产出'))
      const yields = [['判据', book.yields.verdicts], ['骨架', book.yields.skeleton], ['原子', book.yields.atoms], ['经验', book.yields.insights], ['弃', book.yields.rejects]]
      for (const [label, n] of yields) {
        if (n > 0) yRow.appendChild(chip(label + ' ×' + n, label === '弃' ? 'dim' : 'core'))
      }
      if (yRow.children.length === 1) yRow.appendChild(el('span', 'gdhd-meta', '尚无'))
      card.appendChild(yRow)

      // 展开详情：章节热力条 + 读书日志最近轮次 + 未读清单。
      const detail = el('div', 'gdhd-detail')
      detail.appendChild(el('div', 'gdhd-meta', '章节热力（' + book.counts.total + ' 节）'))
      const heat = el('div', 'gdhd-heat')
      for (const s of book.sections) {
        const sq = el('i')
        sq.dataset.s = s.status
        if (book.cursor.includes(s.id)) sq.dataset.cursor = '1'
        sq.title = s.id + ' ' + s.title + '（' + s.status + (s.yieldTotal > 0 ? '，产出 ' + s.yieldTotal : '') + '）'
        heat.appendChild(sq)
      }
      detail.appendChild(heat)
      if (book.logRounds.length > 0) {
        detail.appendChild(el('div', 'gdhd-meta', '读书日志最近 ' + book.logRounds.length + ' 轮'))
        for (const round of book.logRounds) detail.appendChild(el('div', 'gdhd-meta', '· ' + round))
      }
      const unread = book.sections.filter(s => s.status === 'unread' || s.status === 'revisit')
      if (unread.length > 0) {
        detail.appendChild(el('div', 'gdhd-meta', '未读清单（' + unread.length + '，前 8）'))
        for (const s of unread.slice(0, 8)) detail.appendChild(el('div', 'gdhd-note', '· ' + s.id + ' ' + s.title))
      }
      card.appendChild(detail)
      card.appendChild(el('div', 'gdhd-meta', '点击展开章节热力 / 日志').style.textAlign = 'right')
      card.addEventListener('click', () => toggleOpen(card))
      this.body.appendChild(card)
    }
  }

  // ---- 项目 ----

  /** 打开注入向导前确保原子列表已缓存（供覆盖配置 chips 使用）。 */
  async openInitForm() {
    this.showInitForm = true
    this.cache.atoms = await this.load('atoms')
    this.render()
  }

  toggleChip(setName, id) {
    const list = this.draft[setName]
    const index = list.indexOf(id)
    if (index >= 0) list.splice(index, 1)
    else list.push(id)
    this.render()
  }

  async submitInit() {
    const dir = this.draft.dir.trim()
    if (dir === '') { this.toast('请填写项目工作目录'); return }
    try {
      const result = await call('/projects/action', {
        action: 'init',
        dir,
        name: this.draft.name.trim() || undefined,
        genre: this.draft.genre || undefined,
        role: this.draft.role === 'toolkit' ? 'toolkit' : 'game',
        coreAdd: this.draft.coreAdd,
        coreRemove: this.draft.coreRemove,
        divergentAdd: this.draft.divergentAdd,
        divergentRemove: this.draft.divergentRemove,
        notes: this.draft.notes.trim() || undefined,
      })
      if (!result.ok) { this.toast('注入失败：' + result.error); return }
      this.toast('已注入「' + result.project + '」（' + (result.role === 'toolkit' ? '工具·框架开发项目' : '游戏设计项目') + '）：' + result.generated.length + ' 项已生成' + (result.skipped.length > 0 ? '，' + result.skipped.length + ' 项已存在跳过' : ''))
      this.showInitForm = false
      this.draft = { dir: '', name: '', genre: '', role: 'game', coreAdd: [], coreRemove: [], divergentAdd: [], divergentRemove: [], notes: '' }
      this.cache.projects = undefined
      this.cache.status = undefined
      this.render()
    } catch (error) {
      this.toast('注入失败：' + error.message)
    }
  }

  async forget(project) {
    if (!window.confirm('移除对「' + project + '」的关注？\n将删除全局骨架注册，项目内文件不受影响。')) return
    try {
      const result = await call('/projects/action', { action: 'forget', project })
      if (!result.ok) { this.toast('失败：' + result.error); return }
      this.toast('已移除关注：' + project)
      this.cache.projects = undefined
      this.cache.status = undefined
      this.render()
    } catch (error) {
      this.toast('失败：' + error.message)
    }
  }

  renderAtomChips(label, setName) {
    const wrap = el('div', 'gdhd-card')
    wrap.appendChild(el('div', 'gdhd-meta', label))
    const row = el('div', 'gdhd-row')
    const skills = this.cache.atoms?.skills ?? []
    if (skills.length === 0) {
      row.appendChild(el('span', 'gdhd-meta', '（原子列表未加载）'))
    } else {
      for (const skill of skills) {
        const c = chip(skill.id, 'div')
        if (this.draft[setName].includes(skill.id)) c.style.outline = '2px solid var(--dsw-alias-state-business-primary,#2b6cb0)'
        c.style.cursor = 'pointer'
        c.addEventListener('click', () => this.toggleChip(setName, skill.id))
        row.appendChild(c)
      }
    }
    wrap.appendChild(row)
    return wrap
  }

  renderInitForm(data) {
    const form = el('div', 'gdhd-card')
    const row1 = el('div', 'gdhd-row')
    const dirInput = el('input', 'gdhd-input'); dirInput.placeholder = '项目工作目录（绝对路径，如 E:\\my-game）'; dirInput.value = this.draft.dir
    row1.appendChild(dirInput)
    form.appendChild(row1)
    const row2 = el('div', 'gdhd-row')
    const nameInput = el('input', 'gdhd-input'); nameInput.placeholder = '项目名（默认取目录名）'; nameInput.value = this.draft.name
    nameInput.style.flex = '1'
    const genreSelect = el('select', 'gdhd-input')
    const genreOptions = [{ id: '', name: '品类（默认 custom）' }, ...(data.packs ?? [])]
    for (const pack of genreOptions) {
      const option = el('option', undefined, pack.name)
      option.value = pack.id
      if (pack.id === this.draft.genre) option.selected = true
      genreSelect.appendChild(option)
    }
    row2.appendChild(nameInput)
    row2.appendChild(genreSelect)
    form.appendChild(row2)

    // 项目角色：game（设计流水线/判据/原子）vs toolkit（开发协议：ADR/契约维护，不背设计义务）。
    const roleRow = el('div', 'gdhd-row')
    roleRow.appendChild(el('span', 'gdhd-meta', '角色'))
    for (const [value, label] of [['game', '游戏设计项目'], ['toolkit', '工具·框架开发项目']]) {
      const roleChip = chip(label, value === this.draft.role ? 'info' : 'dim')
      roleChip.style.cursor = 'pointer'
      if (this.draft.role === value) roleChip.style.outline = '2px solid var(--dsw-alias-state-business-primary,#2b6cb0)'
      roleChip.addEventListener('click', () => { this.draft.role = value; this.render() })
      roleRow.appendChild(roleChip)
    }
    form.appendChild(roleRow)
    form.appendChild(el('div', 'gdhd-note', '开发类型项目（框架/插件/工具仓库）选「工具·框架开发项目」——协议走版本纪律/ADR/契约维护，不适用设计流水线义务。'))

    form.appendChild(el('div', 'gdhd-note', '原子覆盖配置（可选，点选切换；不选则按品类包默认）'))
    form.appendChild(this.renderAtomChips('核心池 +原子', 'coreAdd'))
    form.appendChild(this.renderAtomChips('核心池 -原子', 'coreRemove'))
    form.appendChild(this.renderAtomChips('发散池 +原子', 'divergentAdd'))
    form.appendChild(this.renderAtomChips('发散池 -原子', 'divergentRemove'))
    const notesInput = el('input', 'gdhd-input'); notesInput.placeholder = '备注（覆盖原因，可选）'; notesInput.value = this.draft.notes
    form.appendChild(notesInput)
    const row3 = el('div', 'gdhd-row')
    const submit = el('button', 'gdhd-btn gdhd-primary', '注入并初始化')
    submit.type = 'button'
    submit.addEventListener('click', () => {
      this.draft.dir = dirInput.value
      this.draft.name = nameInput.value
      this.draft.genre = genreSelect.value
      this.draft.notes = notesInput.value
      void this.submitInit()
    })
    const cancel = el('button', 'gdhd-btn', '取消')
    cancel.type = 'button'
    cancel.addEventListener('click', () => { this.showInitForm = false; this.render() })
    row3.appendChild(submit)
    row3.appendChild(cancel)
    form.appendChild(row3)
    return form
  }

  async openRunForm(project) {
    this.showRunForm = project
    this.runDraft = { title: '', task: 'unit-design', pipeline: '' }
    await this.render()
  }

  async submitRunStart() {
    const draft = this.runDraft
    const project = this.showRunForm
    if (draft.title.trim() === '') { this.toast('请填任务名'); return }
    try {
      const result = await call('/runs/action', {
        action: 'start', project, title: draft.title.trim(),
        task: draft.task || undefined, pipeline: draft.pipeline.trim() || undefined,
      })
      if (!result.ok) { this.toast('启动失败：' + result.error); return }
      this.toast('已启动 run：' + result.run)
      this.showRunForm = null
      this.cache.status = undefined
      this.cache.projects = undefined
      await this.render()
    } catch (error) {
      this.toast('启动失败：' + error.message)
    }
  }

  renderRunForm(project, packs) {
    const form = el('div', 'gdhd-card')
    form.appendChild(el('div', 'gdhd-meta', '开始新 run：' + project))
    const title = el('input', 'gdhd-input'); title.placeholder = '任务名（如 储君系列补强）'; title.value = this.runDraft.title
    form.appendChild(title)
    const row = el('div', 'gdhd-row')
    const task = el('select', 'gdhd-input')
    for (const t of ['unit-design', 'incubation', 'design-review', 'meta']) {
      const option = el('option', undefined, t)
      option.value = t
      if (t === this.runDraft.task) option.selected = true
      task.appendChild(option)
    }
    task.style.flex = '1'
    const pipeline = el('input', 'gdhd-input'); pipeline.placeholder = '流水线 id（如 card-batch-design，可留空用默认）'; pipeline.value = this.runDraft.pipeline
    pipeline.style.flex = '1'
    row.appendChild(task)
    row.appendChild(pipeline)
    form.appendChild(row)
    const actions = el('div', 'gdhd-row')
    const submit = el('button', 'gdhd-btn gdhd-primary', '启动')
    submit.type = 'button'
    submit.addEventListener('click', () => {
      this.runDraft.title = title.value
      this.runDraft.task = task.value
      this.runDraft.pipeline = pipeline.value
      void this.submitRunStart()
    })
    const cancel = el('button', 'gdhd-btn', '取消')
    cancel.type = 'button'
    cancel.addEventListener('click', () => { this.showRunForm = null; void this.render() })
    actions.appendChild(submit)
    actions.appendChild(cancel)
    form.appendChild(actions)
    return form
  }

  renderRun(project, runData) {
    const card = el('div', 'gdhd-card')
    const row = el('div', 'gdhd-itemline')
    row.appendChild(el('span', 'gdhd-name', runData.name))
    const s = runData.state
    if (s === null) row.appendChild(badge('无状态', 'warn'))
    else if (s.completed) row.appendChild(badge('已完成', 'ok'))
    else if (s.stage !== null) row.appendChild(badge('阶段 ' + s.stage, 'info'))
    else row.appendChild(badge('未开始', 'warn'))
    card.appendChild(row)
    if (s !== null) {
      const total = s.stages.length
      const idx = s.stage ? s.stages.findIndex(x => x.id === s.stage) : 0
      card.appendChild(el('div', 'gdhd-meta', s.task + ' · ' + s.pipeline + ' · ' + (idx >= 0 ? (idx + 1) + '/' + total : total + ' 阶段')))
      const last = s.history.length > 0 ? s.history[s.history.length - 1] : null
      const files = runData.files.filter(f => /\.(md|json)$/.test(f)).length
      card.appendChild(el('div', 'gdhd-meta', '产出 ' + files + ' 个文件｜最近：' + (last ? last.stage + '（' + last.event + '）' : '—')))
    }
    return card
  }

  async loadRunsInto(project, container) {
    container.textContent = ''
    try {
      const data = await call('/runs?project=' + encodeURIComponent(project))
      if (!data.ok) { container.appendChild(el('div', 'gdhd-meta', '读取失败：' + data.error)); return }
      if (data.runs.length === 0) { container.appendChild(el('div', 'gdhd-meta', '尚无 run——点「+ 开始新 run」')) ; return }
      for (const run of data.runs) container.appendChild(this.renderRun(project, run))
    } catch (error) {
      container.appendChild(el('div', 'gdhd-meta', '读取失败：' + error.message))
    }
  }

  renderProjects(data) {
    const headRow = el('div', 'gdhd-row')
    headRow.appendChild(el('span', 'gdhd-name', '项目存档（' + data.projects.length + '）'))
    const addButton = el('button', 'gdhd-btn gdhd-primary', this.showInitForm ? '收起向导' : '+ 注入新项目')
    addButton.type = 'button'
    addButton.addEventListener('click', () => {
      if (this.showInitForm) this.showInitForm = false
      else void this.openInitForm()
    })
    headRow.appendChild(addButton)
    this.body.appendChild(headRow)
    this.body.appendChild(el('div', 'gdhd-note', '选择性地把游戏项目工作目录接入 harness：生成 AGENTS.md 运行协议 + runs/ + 全局注册。未注入的项目不受影响。'))

    if (this.showInitForm) this.body.appendChild(this.renderInitForm(data))

    if (data.projects.length === 0) {
      this.body.appendChild(el('div', 'gdhd-empty', '尚无已接入项目'))
      return
    }
    for (const entry of data.projects) {
      const card = el('div', 'gdhd-card')
      const line = el('div', 'gdhd-itemline')
      line.appendChild(el('span', 'gdhd-name', entry.project))
      if (entry.profile !== null && entry.profile.genre !== undefined) line.appendChild(chip(entry.profile.genre, 'info'))
      if (entry.profile !== null && (entry.profile.role === 'toolkit')) line.appendChild(badge('开发项目', 'warn'))
      else if (entry.profile !== null && entry.profile.role === 'game') line.appendChild(badge('游戏项目', 'info'))
      if (entry.error !== undefined) line.appendChild(badge(entry.error, 'warn'))
      const forgetButton = el('button', 'gdhd-btn gdhd-danger', '移除关注')
      forgetButton.type = 'button'
      forgetButton.addEventListener('click', () => void this.forget(entry.project))
      line.appendChild(forgetButton)
      const runButton = el('button', 'gdhd-btn', '+ 开始新 run')
      runButton.type = 'button'
      runButton.addEventListener('click', () => void this.openRunForm(entry.project))
      line.appendChild(runButton)
      card.appendChild(line)

      const health = entry.health
      if (health !== null) {
        const meta = []
        meta.push(health.runs + ' 个 run')
        if (health.latestRun !== null) meta.push('最近：' + health.latestRun)
        card.appendChild(el('div', 'gdhd-meta', meta.join(' · ')))
        if (health.writebackWarn !== null) card.appendChild(el('div', 'gdhd-error', '⚠ ' + health.writebackWarn))
        if (health.latestRun !== null) {
          if (health.missingStages.length === 0) {
            card.appendChild(el('div', 'gdhd-meta', '✓ 最新 run 检查点首尾阶段齐全'))
          } else {
            card.appendChild(el('div', 'gdhd-error', '⚠ 最新 run 缺检查点：' + health.missingStages.join('、')))
          }
        }
      } else if (entry.profile !== null) {
        card.appendChild(el('div', 'gdhd-meta', '未记录工作目录（dir 缺失），跳过健康度扫描'))
      }

      const profile = entry.profile
      if (profile !== null && profile.overrides !== undefined) {
        const overrides = profile.overrides
        const wrap = el('div', 'gdhd-overrides')
        const show = (label, list, tone) => {
          if (list === undefined || list.length === 0) return
          const row = el('div', 'gdhd-ovline')
          row.appendChild(el('span', undefined, label + '：'))
          for (const name of list) row.appendChild(chip(name, tone))
          wrap.appendChild(row)
        }
        show('核心 +原子', overrides.core_atoms_add, 'core')
        show('核心 -原子', overrides.core_atoms_remove, 'dim')
        show('发散 +原子', overrides.divergent_atoms_add, 'div')
        show('发散 -原子', overrides.divergent_atoms_remove, 'dim')
        if (overrides.notes !== undefined && overrides.notes !== '') wrap.appendChild(el('div', 'gdhd-note', overrides.notes))
        if (wrap.children.length > 0) card.appendChild(wrap)
      }
      this.body.appendChild(card)

      // run 生命周期视图（异步填充）。
      const runsWrap = el('div', 'gdhd-card')
      this.body.appendChild(runsWrap)
      void this.loadRunsInto(entry.project, runsWrap)
      if (this.showRunForm === entry.project) this.body.appendChild(this.renderRunForm(entry.project))
    }

    this.body.appendChild(el('div', 'gdhd-section', '骨架生长状态'))
    for (const block of data.skeleton) {
      const row = el('div', 'gdhd-row')
      row.appendChild(el('span', 'gdhd-name', block.id))
      if (block.growing) row.appendChild(badge(block.files + ' 篇', 'ok'))
      else row.appendChild(badge('待生长', 'warn'))
      this.body.appendChild(row)
    }
  }

  // ---- 生长（来路 + 去路：双轨生长全景）----

  /** 来路·来源血缘（sources/ 注册表）：每条外部输入长出了什么。 */
  async loadSourcesInto(container) {
    container.textContent = ''
    try {
      const data = await call('/sources')
      if (!data.ok) { container.appendChild(el('div', 'gdhd-meta', data.error)); return }
      for (const src of data.sources) {
        const card = el('div', 'gdhd-card')
        const row = el('div', 'gdhd-row')
        row.appendChild(el('span', 'gdhd-name', src.title !== '' ? src.title : src.slug))
        if (src.type !== '') row.appendChild(badge(src.type, 'info'))
        if (src.extractedAt !== '') row.appendChild(el('span', 'gdhd-meta', src.extractedAt))
        card.appendChild(row)
        if (src.products !== '') {
          card.appendChild(el('div', 'gdhd-meta', '沉淀产物'))
          card.appendChild(el('div', 'gdhd-src-products', src.products))
        }
        if (src.location !== '') card.appendChild(el('div', 'gdhd-note', '📍 ' + src.location))
        if (src.note !== '') card.appendChild(el('div', 'gdhd-note', src.note))
        container.appendChild(card)
      }
      if (data.sources.length === 0) container.appendChild(el('div', 'gdhd-meta', 'sources/_INDEX.md 尚无登记条目'))
    } catch (error) {
      container.appendChild(el('div', 'gdhd-meta', '读取失败：' + error.message))
    }
  }

  /** 来路·叙事链全量时间线（ROADMAP ⑩）：可展开全文。 */
  async loadTimelineInto(container) {
    container.textContent = ''
    try {
      const data = await call('/narrative?n=50')
      if (!data.ok) { container.appendChild(el('div', 'gdhd-meta', '读取失败：' + data.error)); return }
      const entries = data.entries.slice().reverse() // 最新在前
      for (const entry of entries) {
        const card = el('div', 'gdhd-item')
        const row = el('div', 'gdhd-itemline')
        row.appendChild(badge(entry.date, 'info'))
        row.appendChild(el('span', 'gdhd-name', entry.title.replace(/^\d{4}-\d{2}-\d{2}\s*/, '')))
        card.appendChild(row)
        const body = entry.lines.map(line => line.trimEnd()).join('\n').trim()
        if (body !== '') {
          const summary = entry.lines.find(line => line.includes('做了什么'))
          if (summary !== undefined) card.appendChild(el('div', 'gdhd-clamp', summary.replace(/^-\s*/, '').trim()))
          const detail = el('div', 'gdhd-detail')
          detail.appendChild(el('pre', 'gdhd-pre', body))
          card.appendChild(detail)
        }
        card.addEventListener('click', () => toggleOpen(card))
        container.appendChild(card)
      }
    } catch (error) {
      container.appendChild(el('div', 'gdhd-meta', '读取失败：' + error.message))
    }
  }

  renderGrowth(data) {
    const gaps = data.summary?.gaps ?? 0
    const headCard = el('div', 'gdhd-card')
    const headRow = el('div', 'gdhd-row')
    headRow.appendChild(el('span', 'gdhd-name', '生长全景'))
    headRow.appendChild(gaps > 0 ? badge(gaps + ' 项缺口', 'warn') : badge('暂无缺口', 'ok'))
    headCard.appendChild(headRow)
    headCard.appendChild(el('div', 'gdhd-note', '框架有两条生长轨：复盘轨（真实 run 阶段 5 回顾）与输入轨（读书/文章/讲座的圈选沉淀，knowledge-sinking）。来路 = 每条来源长出了什么；去路 = 下一步该长什么（缺口按生长轨标注）。'))
    this.body.appendChild(headCard)

    // ============================== 来路 ==============================
    this.body.appendChild(el('div', 'gdhd-section', '来路 · 生长血缘（sources/ 注册表）'))
    const sourcesWrap = el('div')
    sourcesWrap.appendChild(el('div', 'gdhd-empty', '加载中…'))
    this.body.appendChild(sourcesWrap)
    void this.loadSourcesInto(sourcesWrap)

    this.body.appendChild(el('div', 'gdhd-section', '来路 · 叙事链时间线（点击展开全文）'))
    const timelineWrap = el('div')
    timelineWrap.appendChild(el('div', 'gdhd-empty', '加载中…'))
    this.body.appendChild(timelineWrap)
    void this.loadTimelineInto(timelineWrap)

    // ============================== 去路 ==============================
    this.body.appendChild(el('div', 'gdhd-section', '去路 · 骨架生长待办（全部动态聚合，补齐后自动消失）'))

    // 知识骨架三块（空目录 = 待生长）。
    const skHead = el('div', 'gdhd-row')
    skHead.appendChild(el('span', 'gdhd-section', '知识骨架三块'))
    skHead.appendChild(chip('双轨：复盘 run 或外部输入圈选', 'core'))
    this.body.appendChild(skHead)
    for (const block of data.skeleton) {
      const card = el('div', 'gdhd-card')
      const line = el('div', 'gdhd-row')
      line.appendChild(el('span', 'gdhd-name', block.id))
      line.appendChild(block.growing ? badge(block.files + ' 篇', 'ok') : badge('待生长', 'warn'))
      card.appendChild(line)
      if (!block.growing) card.appendChild(el('div', 'gdhd-note', '生长来源 = 真实设计复盘 或 外部输入（书/文章/讲座）——皆须带来源 + 你的圈选确认（knowledge-sinking 规范，禁止编造）。'))
      this.body.appendChild(card)
    }

    // 流水线缺口：品类包引用但文件不存在。
    const plHead = el('div', 'gdhd-row')
    plHead.appendChild(el('span', 'gdhd-section', '流水线'))
    plHead.appendChild(chip('框架开发：harness-dev 任务', 'div'))
    this.body.appendChild(plHead)
    const pl = el('div', 'gdhd-card')
    const existRow = el('div', 'gdhd-row')
    existRow.appendChild(el('span', 'gdhd-meta', '已有'))
    for (const id of data.pipelines.existing) existRow.appendChild(chip(id, 'info'))
    pl.appendChild(existRow)
    if (data.pipelines.missing.length > 0) {
      const missRow = el('div', 'gdhd-row')
      missRow.appendChild(badge('缺失 ×' + data.pipelines.missing.length, 'warn'))
      for (const id of data.pipelines.missing) missRow.appendChild(chip('pipelines/' + id + '.md', 'dim'))
      pl.appendChild(missRow)
      pl.appendChild(el('div', 'gdhd-note', '品类包（packs/*/PACK.md）已引用但尚未建立的流水线——框架侧补齐后自动消失。'))
    } else {
      pl.appendChild(el('div', 'gdhd-note', '✓ 品类包引用的流水线全部存在'))
    }
    this.body.appendChild(pl)

    // 未开垦原语。
    const uncHead = el('div', 'gdhd-row')
    uncHead.appendChild(el('span', 'gdhd-section', '未开垦原语（' + data.primitives.uncultivated.length + '/' + data.primitives.total + '）'))
    uncHead.appendChild(chip('双轨提议 · 转正须 3 次 run', 'core'))
    this.body.appendChild(uncHead)
    const uncCard = el('div', 'gdhd-card')
    if (data.primitives.uncultivated.length === 0) {
      uncCard.appendChild(el('div', 'gdhd-note', '✓ 全部认知原语领域都已长出技能原子'))
    } else {
      const row = el('div', 'gdhd-row')
      for (const p of data.primitives.uncultivated) row.appendChild(chip(p.title.replace(/[（(].*$/, '').trim() + ' (' + p.id + ')', 'dim'))
      uncCard.appendChild(row)
      uncCard.appendChild(el('div', 'gdhd-note', 'run 回顾中反复出现的操作、或外部输入提取的动作，可用 harness_atom_propose 提议——[候选] 转正仍需 3 次真实 run 验证（慢通道铁律）。'))
    }
    this.body.appendChild(uncCard)

    // 候选原子（转正验证进度）。
    const candHead = el('div', 'gdhd-row')
    candHead.appendChild(el('span', 'gdhd-section', '候选原子（转正验证）'))
    candHead.appendChild(chip('慢通道：仅真实 run', 'dim'))
    this.body.appendChild(candHead)
    if (data.atoms.candidates.length === 0) {
      const none = el('div', 'gdhd-card')
      none.appendChild(el('div', 'gdhd-note', '✓ 没有待验证的候选原子'))
      this.body.appendChild(none)
    }
    for (const c of data.atoms.candidates) {
      const card = el('div', 'gdhd-card')
      const row = el('div', 'gdhd-row')
      row.appendChild(el('span', 'gdhd-name', c.title.replace(/（.*$/, '')))
      row.appendChild(badge('已验 ' + c.verified + '/3', c.verified >= 3 ? 'ok' : 'warn'))
      const bar = el('div', 'gdhd-progress')
      const fill = el('i')
      fill.style.width = Math.round(c.verified / 3 * 100) + '%'
      bar.appendChild(fill)
      row.appendChild(bar)
      card.appendChild(row)
      card.appendChild(el('div', 'gdhd-meta', c.id + ' · 转正条件：3 次真实 run 验证（使用记录从 run review / 叙事链回写聚合）'))
      this.body.appendChild(card)
    }

    // 休眠原子（亲和度矩阵 dormant 并集）。
    const dormHead = el('div', 'gdhd-row')
    dormHead.appendChild(el('span', 'gdhd-section', '休眠原子（' + data.atoms.dormant.length + '）'))
    dormHead.appendChild(chip('对应品类 run 激活', 'div'))
    this.body.appendChild(dormHead)
    if (data.atoms.dormant.length === 0) {
      const none = el('div', 'gdhd-card')
      none.appendChild(el('div', 'gdhd-note', '✓ 没有休眠原子'))
      this.body.appendChild(none)
    }
    for (const d of data.atoms.dormant) {
      const card = el('div', 'gdhd-card')
      const line = el('div', 'gdhd-row')
      line.appendChild(el('span', 'gdhd-name', d.id))
      for (const g of d.genres) line.appendChild(chip(g, 'dim'))
      card.appendChild(line)
      this.body.appendChild(card)
    }
  }
}

// ---------------------------------------------------------------- sidebar entry + mount

const ICON = '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="2.5" width="4.6" height="4.6" rx="1"/><rect x="8.9" y="2.5" width="4.6" height="4.6" rx="1"/><rect x="2.5" y="8.9" width="4.6" height="4.6" rx="1"/><rect x="8.9" y="8.9" width="4.6" height="4.6" rx="1"/></svg>'

function sidebarRoot() {
  const column = document.querySelector('[data-pane="sidebar"], [class*="sidebarCol"]')
  if (column === null) return undefined
  const logoOwner = column.querySelector('[class*="logoRow"]')?.parentElement ?? undefined
  return logoOwner ?? (column.firstElementChild ?? undefined)
}

function newSessionButton(root) {
  const nested = root.querySelector('button[class*="newSession"]')
  if (nested !== null) return nested
  for (const child of root.children) {
    if (child.tagName === 'BUTTON') return child
  }
  return undefined
}

function apply() {
  // Singleton guard: the host may serve this bundle twice (loader-created
  // fiber + profile bundle entry both advertise dsh.client), and each
  // execution would mount its own entry + view. Second run no-ops.
  const w = window
  if (w.__dshHarnessMounted === true) return
  w.__dshHarnessMounted = true
  for (const stale of document.querySelectorAll('[' + ENTRY_ATTR + '], [' + VIEW_ATTR + ']')) stale.remove()
  document.documentElement.removeAttribute(ACTIVE_ATTR)

  const view = new HarnessView(() => {
    entry.removeAttribute('data-active')
    view.setOpen(false)
  })

  const entry = document.createElement('button')
  entry.type = 'button'
  entry.setAttribute(ENTRY_ATTR, '')
  entry.setAttribute('data-dsh-plugin', 'gamedev-harness-dashboard')
  entry.setAttribute('data-dsh-part', 'sidebar-entry')
  entry.setAttribute('title', 'Harness 总控台：骨架概览 / 原子浏览器 / 判据浏览器 / 项目画像')
  entry.innerHTML = '<span class="gdhd-entry-icon">' + ICON + '</span><span class="gdhd-entry-label">Harness 总控台</span>'
  entry.addEventListener('click', () => {
    const open = !view.isOpen()
    if (open) entry.dataset.active = 'true'
    else delete entry.dataset.active
    view.setOpen(open)
  })

  let root
  let placed = false

  const placeEntry = () => {
    if (root === undefined) return false
    if (entry.parentElement === root) return true
    const button = newSessionButton(root)
    if (button === undefined) return false
    const row = button.closest('[class*="logoRow"]')
    const base = (row !== null && row.parentElement === root) ? row : button
    const family = Array.from(root.children).filter((node) => node instanceof HTMLElement && node.matches(FAMILY))
    const anchor = family.length > 0 ? family[family.length - 1].nextElementSibling : base.nextElementSibling
    root.insertBefore(entry, anchor)
    return true
  }

  const tryPlace = () => {
    if (root !== undefined && !root.isConnected) {
      rootObserver.disconnect()
      root = undefined
      placed = false
    }
    if (placed) {
      if (document.body.contains(entry)) return
      rootObserver.disconnect()
      root = undefined
      placed = false
    }
    root = root ?? sidebarRoot()
    if (root === undefined) return
    placed = placeEntry()
    if (placed) rootObserver.observe(root, { childList: true, subtree: true })
  }

  const waitObserver = new MutationObserver(tryPlace)
  waitObserver.observe(document.body, { childList: true, subtree: true })
  const rootObserver = new MutationObserver(() => {
    if (root === undefined || !root.isConnected) {
      placed = false
      tryPlace()
      return
    }
    if (!root.contains(entry)) placed = placeEntry()
  })
  tryPlace()

  // Keep the view inside the conversation column across React re-renders.
  const columnObserver = new MutationObserver(() => view.ensureMounted())
  columnObserver.observe(document.body, { childList: true, subtree: true })
  view.ensureMounted()

  mountTopbar(view)
}

// ---------------------------------------------------------------- topbar 接入按钮

const TOPBAR_ATTR = 'data-dsh-harness-topbar'

const TOPBAR_CSS = `
[${TOPBAR_ATTR}]{height:26px;border:1px solid var(--dsw-alias-border-l1,#d0d3d9);border-radius:7px;
  background:var(--dsw-alias-bg-base,#fff);color:var(--dsw-alias-label-secondary,#646a73);
  cursor:pointer;font:12px/1 var(--dsw-font-family,-apple-system,"Segoe UI","Microsoft YaHei",sans-serif);
  padding:0 10px;flex:none;white-space:nowrap;display:inline-flex;align-items:center;position:relative}
[${TOPBAR_ATTR}]:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,#f2f3f5);color:var(--dsw-alias-label-primary,#1f2329)}
[${TOPBAR_ATTR}]:disabled{opacity:.5;cursor:default}
[${TOPBAR_ATTR}][data-connected]{border-color:var(--dsw-alias-state-success-primary,#48bb78);color:var(--dsw-alias-state-success-primary,#48bb78)}
[${TOPBAR_ATTR}][data-connected]:hover{background:var(--dsw-alias-state-success-bg,rgba(72,187,120,.12))}
[data-dsh-harness-rolemenu]{position:absolute;top:calc(100% + 4px);right:0;z-index:9998;
  background:var(--dsw-alias-bg-base,#fff);border:1px solid var(--dsw-alias-border-l1,#d0d3d9);
  border-radius:8px;box-shadow:var(--dsw-shadow-lv2,0 8px 24px rgba(0,0,0,.12));
  display:none;flex-direction:column;min-width:210px;padding:4px}
[data-dsh-harness-rolemenu][data-open]{display:flex}
[data-dsh-harness-rolemenu] button{background:none;border:none;color:var(--dsw-alias-label-primary,#1f2329);
  cursor:pointer;font:12px/1.4 inherit;padding:7px 10px;border-radius:6px;text-align:left}
[data-dsh-harness-rolemenu] button:hover{background:var(--dsw-alias-interactive-bg-hover,#f2f3f5)}
[data-dsh-harness-rolemenu] .gdhd-role-desc{color:var(--dsw-alias-label-tertiary,#9aa0ae);font-size:11px;border-top:1px solid var(--dsw-alias-separator-primary,#e2e4e9);margin-top:4px;padding:6px 10px 2px}
`

/** 当前工作区标题：hero「选择工作区」按钮文本，或顶栏 header 面包屑首段。 */
function currentWorkspaceTitle() {
  const heroBtn = document.querySelector('button[aria-label="选择工作区"], button[aria-label="Choose workspace"]')
  if (heroBtn !== null) {
    const text = (heroBtn.textContent ?? '').trim()
    if (text !== '') return text
  }
  const tabs = document.querySelector(TOPBAR_TABS_SELECTOR)
  if (tabs === null) return ''
  const header = tabs.closest('[class*="Header"], [class*="header"]')
  if (header === null) return ''
  for (const btn of Array.from(header.querySelectorAll('button'))) {
    const label = btn.getAttribute('aria-label') ?? ''
    if (/访问模式|access mode|settings|设置|session log|会话日志|创建|mode|模式/i.test(label)) continue
    const text = (btn.textContent ?? '').trim()
    if (text !== '' && text.length <= 60 && !/对话|轨迹|聊天/i.test(text)) return text
  }
  return ''
}

/** 顶栏 tab 行（对话/轨迹）——按钮锚点：插入 tab 行右侧（红框期望位置）。 */
const TOPBAR_TABS_SELECTOR = '[class*="Header"] [class*="tabs"], [class*="header"] [class*="tabs"]'

/** 顶栏 tab 行右侧的工作区接入按钮（状态按工作区目录判定，跨对话一致）。 */
function mountTopbar(view) {
  const style = document.createElement('style')
  style.textContent = TOPBAR_CSS
  document.head.appendChild(style)

  const button = document.createElement('button')
  button.type = 'button'
  button.setAttribute(TOPBAR_ATTR, '')
  button.setAttribute('data-dsh-plugin', 'gamedev-harness-dashboard')
  button.textContent = '接入 gamedev-harness'
  button.title = '把当前工作区接入 gamedev-harness'

  let placed = false
  let timer = 0
  const refresh = async () => {
    try {
      const title = currentWorkspaceTitle()
      const data = await call('/workspace-context?title=' + encodeURIComponent(title))
      if (data.dir === null) {
        button.textContent = '接入 gamedev-harness'
        button.disabled = true
        button.title = '未检测到工作区'
        button.removeAttribute('data-connected')
        return
      }
      if (data.connected) {
        button.textContent = '✓ 已接入'
        button.disabled = false
        button.setAttribute('data-connected', '')
        button.title = (data.project ?? '') + ' 已接入（品类：' + (data.genre ?? 'custom') + '）· 点击打开总控台'
      } else {
        button.textContent = '接入 gamedev-harness'
        button.disabled = false
        button.removeAttribute('data-connected')
        button.title = '把 ' + data.dir + ' 接入 gamedev-harness（点击接入，需确认）'
      }
    } catch {
      button.textContent = '接入 gamedev-harness'
      button.disabled = true
      button.title = '状态查询失败'
      button.removeAttribute('data-connected')
    }
  }

  button.addEventListener('click', async (event) => {
    event.stopPropagation()
    const title = currentWorkspaceTitle()
    const data = await call('/workspace-context?title=' + encodeURIComponent(title)).catch(() => null)
    if (data === null || data.dir === null) return
    if (data.connected) {
      // 已接入：点击打开总控台（与侧边栏入口同路径）。
      menu.removeAttribute('data-open')
      if (!view.isOpen() && typeof view.setOpen === 'function') view.setOpen(true)
      return
    }
    // 未接入：展开角色选择（防误触：直接点击不执行接入）。
    toggleOpen(menu)
  })

  // 角色选择菜单（防误触：必须先明确角色再确认接入）。
  const menu = document.createElement('div')
  menu.setAttribute('data-dsh-harness-rolemenu', '')
  const menuItem = (label, desc, role) => {
    const item = el('button', undefined, label)
    item.type = 'button'
    item.title = desc
    item.addEventListener('click', async () => {
      menu.removeAttribute('data-open')
      const title = currentWorkspaceTitle()
      const data = await call('/workspace-context?title=' + encodeURIComponent(title)).catch(() => null)
      if (data === null || data.dir === null) return
      if (!window.confirm('把当前工作区接入为【' + label + '】？\n\n目录：' + data.dir + '\n\n' + desc + '\n其他项目/对话不受影响。')) return
      try {
        const result = await call('/projects/action', {
          action: 'init',
          dir: data.dir,
          name: data.dir.split(/[\\/]/).pop() ?? '',
          genre: 'custom',
          role,
        })
        if (!result.ok) {
          window.alert('接入失败：' + result.error)
          return
        }
        button.textContent = '✓ 已接入'
        button.setAttribute('data-connected', '')
        button.title = '已接入 · 点击打开总控台'
        view.setOpen(true)
      } catch (error) {
        window.alert('接入失败：' + error.message)
      }
    })
    return item
  }
  menu.appendChild(menuItem('游戏设计项目', '生成设计协议：设计流水线/判据/原子编排 + runs/检查点 + 回写', 'game'))
  menu.appendChild(menuItem('工具·框架开发项目', '生成开发协议：版本纪律/ADR/契约维护 + 叙事回写（不背设计义务）', 'toolkit'))
  const desc = el('div', 'gdhd-role-desc', '这是游戏项目，还是框架/插件/工具开发仓库？')
  menu.appendChild(desc)
  button.appendChild(menu)

  // 节流刷新：任意 DOM 变化（切会话/切工作区/tab 重渲染）后 350ms 内只刷一次。
  let refreshPending = 0
  const scheduleRefresh = () => {
    window.clearTimeout(refreshPending)
    refreshPending = window.setTimeout(() => void refresh(), 350)
  }

  const place = () => {
    const tabs = document.querySelector(TOPBAR_TABS_SELECTOR)
    if (tabs === null) return false
    if (button.parentElement === tabs) return true
    tabs.appendChild(button) // tab 行右侧（顶栏，红框位置）
    return true
  }

  const observer = new MutationObserver(() => {
    const placedNow = place()
    if (placedNow && !placed) {
      placed = true
      void refresh()
      if (timer === 0) timer = window.setInterval(() => void refresh(), 10000)
      return
    }
    if (placed) scheduleRefresh() // 已放置：工作区/会话切换时刷新状态
  })
  observer.observe(document.body, { childList: true, subtree: true })
  place()
  if (placed) {
    void refresh()
    if (timer === 0) timer = window.setInterval(() => void refresh(), 10000)
  }
}

// The browser runner requires the bundle and calls its `apply` export.
exports.apply = apply

return module.exports; } });
