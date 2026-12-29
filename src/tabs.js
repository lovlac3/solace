import { $, h, btn, icon, press, menu, base, dir, fileIcon, popup } from './ui.js'
import { app, on, show, closeTabs, activeTab, later, lintNow } from './app.js'
import * as cm from './cm.js'
import { formatJSON } from './lint.js'
import { indentRange } from '@codemirror/language'
import { toast } from './ui.js'

export function initTabs() {
  on('tabs', render)
  on('edit', () => { if (bar().querySelector('.tab.on.temp')) render() })
  on('errors', tab => {
    const el = [...bar().children].find(e => e.dataset.path === tab.path)
    const n = el?.querySelector('.err')
    if (n) { n.textContent = tab.errors || ''; n.hidden = !tab.errors; keepOnInView() }
  })
}
const bar = () => $('#tabs')

function render() {
  const names = {}
  for (const t of app.tabs) names[base(t.path)] = (names[base(t.path)] || 0) + 1
  const left = bar().scrollLeft
  bar().replaceChildren(...app.tabs.map(t => {
    const cur = t.path === app.active, n = base(t.path), d = dir(t.path).slice(0, -1)
    const el = h('div', { cls: 'tab' + (cur ? ' on' : '') + (t.temp ? ' temp' : ''), role: 'button', 'data-path': t.path },
      fileIcon(t.path), h('span', { cls: 'nm' }, n), names[n] > 1 ? h('span', { cls: 'fo' }, d ? base(d) : '/') : null,
      h('span', { cls: 'err', hidden: !t.errors, onclick: e => { if (cur) { e.stopPropagation(); nextProblem() } } }, t.errors || ''),
      cur ? btn('dots', 'file options', e => { e.stopPropagation(); tabMenu(el, t) }, 'mini') : null,
      cur ? btn('x', 'close', e => { e.stopPropagation(); closeTabs([t.path]) }, 'mini') : null)
    press(el, { tap: () => { if (!cur) show(t.path), later() }, hold: () => tabMenu(el, t) })
    el.addEventListener('contextmenu', e => { e.preventDefault(); if (e.pointerType === 'mouse') tabMenu(el, t) })
    return el
  }))
  bar().scrollLeft = left
  keepOnInView()
}
function keepOnInView() {
  const on = bar().querySelector('.on')
  if (on) {
    const a = on.offsetLeft - bar().offsetLeft, b = a + on.offsetWidth
    if (a < bar().scrollLeft) bar().scrollLeft = a
    else if (b > bar().scrollLeft + bar().clientWidth) bar().scrollLeft = b - bar().clientWidth
  }
}

function tabMenu(el, t) {
  const cur = t.path === app.active, code = cur && t.state, others = app.tabs.filter(x => x !== t).map(x => x.path)
  const lang = t.lang || cm.langOf(t.path)
  const size = code && app.view.state.facet(cm.indentUnit)
  menu(el, [
    { icon: 'x', label: 'close', run: () => closeTabs([t.path]) },
    others.length && { label: 'close others', run: () => closeTabs(others) },
    { label: 'close all', run: () => closeTabs(app.tabs.map(x => x.path)) },
    code && '-',
    code && t.errors && { label: 'go to the error', right: String(t.errors), run: nextProblem },
    code && { label: 'format', run: format },
    code && { label: 'language', right: cm.LANGS[lang][0], run: () => menu(el, Object.entries(cm.LANGS).map(([id, [name]]) => ({ label: name, on: id === lang, run: () => {
      t.lang = id; cm.setLang(app.view, id); lintNow(); later()
    } }))) },
    code && { label: 'indent', right: size === '\t' ? 'tab' : size.length + ' spaces', run: () => menu(el, [['2 spaces', '  ', 2], ['4 spaces', '    ', 4], ['tab', '\t', 4]].map(([label, unit, n]) => ({ label, on: unit === size, run: () => {
      t.indent = { unit, size: n }; cm.setIndent(app.view, t.indent); later()
    } }))) },
    code && h && { label: 'saved as', right: 'UTF-8, LF', stay: true }
  ])
}

export function nextProblem() {
  const v = app.view, list = v.state.field(cm.problems).list
  if (!list.length) return
  const at = v.state.selection.main.head
  const p = list.find(p => p.from > at) || list[0]
  v.dispatch({ selection: { anchor: p.from }, effects: cm.toCenter(p.from) })
}

export function format() {
  const t = activeTab(), v = app.view
  if (!t?.state) return
  const doc = v.state.doc.toString(), lang = t.lang || cm.langOf(t.path)
  if (cm.isGiant(doc) && lang !== 'json') return toast('this file has giant lines, leaving it alone')
  if (lang === 'json') {
    const unit = v.state.facet(cm.indentUnit), out = formatJSON(doc, unit)
    if (out === null) { nextProblem(); return toast(doc.trim() ? 'fix the marked error first' : 'nothing to format') }
    if (out !== doc) v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: out }, selection: { anchor: Math.min(v.state.selection.main.head, out.length) }, userEvent: 'format', annotations: cm.oneStep })
    return
  }
  // python's indentation is the code, so guessing it could change what runs
  if (['text', 'python', 'markdown', 'shell'].includes(lang)) return toast(`no formatting for ${cm.LANGS[lang][0]}`)
  cm.parseAll(v.state)
  let changes = indentRange(v.state, 0, v.state.doc.length)
  if (lang === 'html') {
    // spaces show up on the page in these two
    const keep = [...doc.matchAll(/<(pre|textarea)\b[\s\S]*?<\/\1/gi)].map(m => [m.index, m.index + m[0].length]), list = []
    changes.iterChanges((from, to, a, b, insert) => { if (!keep.some(k => from > k[0] && from <= k[1])) list.push({ from, to, insert }) })
    changes = v.state.changes(list)
  }
  if (!changes.empty) v.dispatch({ changes, userEvent: 'format', annotations: cm.oneStep })
}
