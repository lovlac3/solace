// the + bar: files, > commands, :line, #search
import { EditorView } from '@codemirror/view'
import { $, h, field, pushLayer, base, dir, fileIcon, icon, toast } from './ui.js'
import { app, openFile, createFile, newPath, clash, closeTabs, activeTab } from './app.js'
import { openFind } from './find.js'

let drop = null, box, f, list, items = [], at = 0, commands = () => []
export const setCommands = c => { commands = c }

// letters in order, better when they sit together or start a word
export function fuzzy(q, s) {
  const a = q.toLowerCase().replace(/\s+/g, ''), b = s.toLowerCase(), cut = b.lastIndexOf('/') + 1
  if (!a) return { score: 0, hits: [] }
  const walk = start => {
    let i = start, score = 0, prev = -2
    const hits = []
    for (const c of a) {
      const j = b.indexOf(c, i)
      if (j < 0) return null
      score += j === prev + 1 ? 6 : 0
      if (j === 0 || /[\/._\- ]/.test(b[j - 1]) || (s[j] !== b[j] && s[j - 1] === b[j - 1])) score += 5
      score -= Math.min(4, j - i) * 0.4
      hits.push(j); prev = j; i = j + 1
    }
    return { score: score - s.length * 0.05, hits }
  }
  const inName = walk(cut)
  if (inName) { inName.score += 12; if (b.slice(cut).startsWith(a)) inName.score += 8; return inName }
  return walk(0)
}
const marked = (s, hits, from = 0) => {
  const set = new Set(hits), out = []
  for (let i = from; i < s.length; i++) out.push(set.has(i) ? h('b', null, s[i]) : s[i])
  return out
}

export function initQuick() {
  box = $('#quick')
  f = field({ placeholder: 'open a file, or > : #', 'aria-label': 'quick open', oninput: () => { at = 0; fill() } })
  f.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); items[at]?.run() }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); at = Math.max(0, Math.min(items.length - 1, at + (e.key === 'ArrowDown' ? 1 : -1))); mark() }
  })
  list = h('div', { cls: 'qlist' })
  box.append(h('div', { cls: 'qbox pop' }, f, list))
  box.addEventListener('pointerdown', e => { if (e.target === box) { e.preventDefault(); closeQuick() } })
}
export function openQuick(text = '') {
  if (!drop) drop = pushLayer(closeQuick, 7)
  box.hidden = false
  f.value = text; at = 0
  fill()
  f.focus()
  f.setSelectionRange(text.length, text.length)
}
export function closeQuick() {
  if (!drop) return
  drop(); drop = null
  box.hidden = true
  f.blur()
}
const mark = () => [...list.children].forEach((e, i) => { e.classList.toggle('on', i === at); if (i === at) e.scrollIntoView({ block: 'nearest' }) })
const go = run => () => { closeQuick(); run() }

function fill() {
  const q = f.value
  items = q[0] === '>' ? cmds(q.slice(1).trim()) : q[0] === ':' ? line(q.slice(1)) : q[0] === '#' ? [{ label: q.slice(1) ? `search all files for "${q.slice(1)}"` : 'type a word to search for', icon: 'search', run: go(() => openFind({ all: true, text: q.slice(1) })) }] : files(q.trim())
  list.replaceChildren(...items.map((it, i) => h('div', { cls: 'qi' + (i === at ? ' on' : ''), role: 'button', onclick: it.run }, it.path ? fileIcon(it.path) : icon(it.icon || 'right'), h('span', { cls: 'nm' }, it.label), it.sub ? h('span', { cls: 'fo' }, it.sub) : null)))
}
function files(q) {
  const all = [...app.files.keys()].filter(p => !p.endsWith('/'))
  const row = (p, hits = []) => ({ path: p, label: marked(p, hits, dir(p).length), sub: dir(p).slice(0, -1), run: go(() => openFile(p)) })
  if (!q) {
    const rec = app.recent.filter(p => app.files.has(p) && p !== app.active)
    return [...rec, ...all.filter(p => !rec.includes(p) && p !== app.active).sort()].slice(0, 60).map(p => row(p))
  }
  const out = all.map(p => [p, fuzzy(q, p)]).filter(x => x[1]).sort((a, b) => b[1].score - a[1].score || a[0].length - b[0].length).slice(0, 60).map(([p, m]) => row(p, m.hits))
  const path = newPath(q, q.endsWith('/'))
  if (path && app.project && !clash(path)) out.push({ icon: path.endsWith('/') ? 'newfolder' : 'newfile', label: `make ${path}`, run: go(async () => { await createFile(path); openFile(path) }) })
  return out
}
function line(q) {
  if (!activeTab()?.state) return [{ label: 'open a file first', run: closeQuick }]
  const max = app.view.state.doc.lines, m = /^\s*(\d+)(?:[:,](\d+))?/.exec(q)
  if (!m) return [{ label: `line 1 to ${max}`, run() {} }]
  const n = Math.max(1, Math.min(max, +m[1]))
  return [{ label: `go to line ${n}`, run: go(() => {
    const l = app.view.state.doc.line(n), pos = Math.min(l.to, l.from + Math.max(0, (+m[2] || 1) - 1))
    app.view.dispatch({ selection: { anchor: pos }, effects: EditorView.scrollIntoView(pos, { y: 'center' }) })
  }) }]
}
function cmds(q) {
  return commands().map(c => [c, fuzzy(q, c.label)]).filter(x => x[1]).sort((a, b) => q ? b[1].score - a[1].score : 0).map(([c, m]) => ({ ...c, label: marked(c.label, m.hits), run: go(c.run) }))
}
