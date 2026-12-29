// one search for this file and the whole project
import { $, h, icon, btn, field, pushLayer, base, dir, fileIcon, toast } from './ui.js'
import { app, on, openFile, textOf, replaceIn, undoReplace } from './app.js'
import * as cm from './cm.js'

const o = { all: false, case: false, word: false, re: false, rep: false }
let drop = null, box, q, r, list, info, results = [], skipped = 0, preview = false, shown = 0, run = 0, current = -1

export function buildRe(text, { re, word, case: cs }) {
  let s = re ? text : text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  if (word) s = `(?<![\\w$])(?:${s})(?![\\w$])`
  return new RegExp(s, 'gm' + (cs ? '' : 'i') + (re ? 'u' : ''))
}
// regex replacements understand $1 and \n, plain ones are taken as typed
export const putIn = (m, rep, re) => !re ? rep : rep.replace(/\\n|\\t|\$(\$|&|\d{1,2}|<[^>]*>)/g, (x, g) =>
  x === '\\n' ? '\n' : x === '\\t' ? '\t' : g === '$' ? '$' : g === '&' ? m[0] : g[0] === '<' ? m.groups?.[g.slice(1, -1)] ?? '' : +g in m ? m[+g] ?? '' : x)

export function openFind({ all, text } = {}) {
  const v = app.view, sel = v && !$('#code').hidden ? v.state.selection.main : null
  const picked = sel && !sel.empty ? v.state.sliceDoc(sel.from, sel.to) : ''
  if (!drop) { drop = pushLayer(closeFind, 5); $('#find').hidden = false }
  if (all !== undefined) o.all = all
  if (text !== undefined) q.value = text
  else if (picked && !picked.includes('\n') && picked.length < 200) q.value = picked
  document.body.classList.add('finding')
  flags(); go()
  q.focus(); q.select()
}
export function closeFind() {
  if (!drop) return
  drop(); drop = null; run++
  $('#find').hidden = true
  document.body.classList.remove('finding')
  app.view?.dispatch({ effects: cm.setQuery.of(null) })
  document.activeElement?.blur?.()
}
export function initFind() {
  box = $('#find')
  q = field({ placeholder: 'search', 'aria-label': 'search', oninput: () => soon() })
  r = field({ placeholder: 'replace with', 'aria-label': 'replace with', oninput: () => { preview = false; draw() } })
  q.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); jump(e.shiftKey ? -1 : 1) } })
  list = h('div', { cls: 'flist' })
  info = h('span', { cls: 'finfo' })
  const flag = (k, label, title) => h('button', { cls: 'fl', 'data-f': k, title, 'aria-label': title, onmousedown: e => e.preventDefault(), onclick: () => { o[k] = !o[k]; flags(); k === 'rep' ? (preview = false, draw()) : go() } }, label)
  box.append(
    h('div', { cls: 'fr' }, q, flag('case', 'Aa', 'match case'), flag('word', 'ab', 'whole word'), flag('re', '.*', 'regex'), flag('rep', icon('swap'), 'replace'), btn('x', 'close search', closeFind)),
    h('div', { cls: 'fr rep' }, r, h('button', { cls: 'tb', id: 'rone', onmousedown: e => e.preventDefault(), onclick: one }, 'one'), h('button', { cls: 'tb', id: 'rall', onmousedown: e => e.preventDefault(), onclick: () => { preview = true; draw() } }, 'all')),
    h('div', { cls: 'fr sc' }, h('button', { cls: 'seg', 'data-a': '0', onmousedown: e => e.preventDefault(), onclick: () => { o.all = false; flags(); go() } }, 'this file'), h('button', { cls: 'seg', 'data-a': '1', onmousedown: e => e.preventDefault(), onclick: () => { o.all = true; flags(); go() } }, 'all files'), h('span', { cls: 'gap' }), info,
      btn('left', 'previous', () => jump(-1), 'mini'), btn('right', 'next', () => jump(1), 'mini')),
    list)
  on('active', () => { if (drop) { app.view?.dispatch({ effects: cm.setQuery.of(regex()) }); if (!o.all) soon() } })
  on('edit', () => { if (drop) soon(300) })
}
function flags() {
  for (const b of box.querySelectorAll('[data-f]')) b.classList.toggle('on', o[b.dataset.f])
  for (const b of box.querySelectorAll('[data-a]')) b.classList.toggle('on', (b.dataset.a === '1') === o.all)
  box.classList.toggle('norep', !o.rep)
}
let timer, bad = ''
const soon = (ms = 90) => { clearTimeout(timer); timer = setTimeout(go, ms) }
function regex() {
  bad = ''
  if (!q.value) return null
  try { return buildRe(q.value, o) } catch (e) { bad = 'not a valid regex'; return null }
}
async function go() {
  clearTimeout(timer)
  if (!drop) return
  const id = ++run, re = regex(), out = []
  let skip = 0
  preview = false
  app.view?.dispatch({ effects: cm.setQuery.of(re && !$('#code').hidden ? buildRe(q.value, o) : null) })
  const paths = !re ? [] : o.all ? [app.active, ...[...app.files.keys()].filter(p => p !== app.active).sort()] : [app.active]
  let t = performance.now(), total = 0
  for (const p of paths) {
    const text = p && textOf(p)
    if (text === undefined || text === null) continue
    if (o.all && cm.isGiant(text)) { skip++; continue }
    re.lastIndex = 0
    let m, line = 1, at = 0
    while (total < 20000 && (m = re.exec(text))) {
      if (!m[0]) { re.lastIndex += text.codePointAt(re.lastIndex) > 0xffff ? 2 : 1; if (re.lastIndex > text.length) break; continue }
      for (let n; (n = text.indexOf('\n', at)) >= 0 && n < m.index; at = n + 1) line++
      const e = text.indexOf('\n', m.index)
      out.push({ path: p, from: m.index, to: m.index + m[0].length, line, start: at, m, src: text.slice(Math.max(at, m.index - 30), Math.min(e < 0 ? text.length : e, m.index + 160)), lead: Math.max(at, m.index - 30) })
      total++
      if (performance.now() - t > 12) { await new Promise(r => setTimeout(r)); if (id !== run) return; t = performance.now() }
    }
  }
  if (id !== run) return
  results = out; skipped = skip; shown = 0; current = -1
  draw()
}
const short = s => s.replace(/\n/g, '⏎')
function draw() {
  const files = new Set(results.map(x => x.path)).size
  info.textContent = bad || (!q.value ? '' : !results.length ? 'nothing found' + (skipped ? `, skipped ${skipped} giant` : '') : (results.length >= 20000 ? '20000+' : results.length) + (o.all ? ` in ${files}` : '') + (skipped ? `, skipped ${skipped} giant` : ''))
  info.classList.toggle('badtx', !!bad)
  list.replaceChildren()
  list.scrollTop = 0
  shown = 0
  if (preview && o.rep && results.length) list.append(h('div', { cls: 'apply' }, h('span', null, `${results.length} change${results.length > 1 ? 's' : ''} in ${files} file${files > 1 ? 's' : ''}`), h('button', { cls: 'tb main', id: 'apply', onclick: applyAll }, 'replace all')))
  more()
}
function more() {
  list.querySelector('.fmore')?.remove()
  const bit = document.createDocumentFragment(), end = Math.min(results.length, shown + 200)
  for (; shown < end; shown++) {
    const x = results[shown], i = shown
    if (o.all && x.path !== results[i - 1]?.path) bit.append(h('div', { cls: 'fh' }, fileIcon(x.path), h('span', null, base(x.path)), h('span', { cls: 'fo' }, dir(x.path).slice(0, -1))))
    const a = x.from - x.lead, b = x.to - x.lead, pre = x.src.slice(0, a).trimStart(), hitText = short(x.m[0].slice(0, 160)), post = x.src.slice(b)
    bit.append(h('div', { cls: 'fi-r' + (i === current ? ' on' : ''), role: 'button', 'data-i': i, onclick: () => pick(i) }, h('b', null, x.line),
      h('span', null, pre, h(o.rep ? 'del' : 'mark', null, hitText), o.rep ? h('ins', null, short(putIn(x.m, r.value, o.re))) : null, post)))
  }
  if (shown < results.length) bit.append(h('button', { cls: 'tb wide fmore', onclick: more }, `${results.length - shown} more`))
  list.append(bit)
}
function pick(i) {
  const x = results[i]
  if (!x) return
  current = i
  list.querySelector('.fi-r.on')?.classList.remove('on')
  const el = list.querySelector(`[data-i="${i}"]`)
  if (el) { el.classList.add('on'); el.scrollIntoView({ block: 'nearest' }) }
  openFile(x.path, { sel: [x.from, x.to] })
}
function jump(d) {
  if (!results.length) return
  if (current < 0 && app.view && !$('#code').hidden) {
    const at = app.view.state.selection.main.from
    let i = results.findIndex(x => x.path === app.active && x.from >= at)
    if (i < 0) i = 0
    else if (results[i].from === at && app.view.state.selection.main.to === results[i].to) i = (i + d + results.length) % results.length
    return pick(i)
  }
  pick((current + d + results.length) % results.length)
}
function one() {
  const x = results[current]
  if (!x) return jump(1)
  const text = textOf(x.path)
  if (text?.slice(x.from, x.to) !== x.m[0]) return go()
  replaceIn([{ path: x.path, edits: [{ from: x.from, to: x.to, insert: putIn(x.m, r.value, o.re) }] }])
  const at = current
  go().then(() => { if (results.length) pick(Math.min(at, results.length - 1)) })
}
function applyAll() {
  const by = new Map()
  for (const x of results) {
    if (textOf(x.path)?.slice(x.from, x.to) !== x.m[0]) { toast('the files changed, searching again'); return go() }
    if (!by.has(x.path)) by.set(x.path, [])
    by.get(x.path).push({ from: x.from, to: x.to, insert: putIn(x.m, r.value, o.re) })
  }
  const n = results.length, files = replaceIn([...by].map(([path, edits]) => ({ path, edits })))
  toast(`replaced ${n} in ${files} file${files === 1 ? '' : 's'}`, { action: 'undo', run: () => { undoReplace(); soon() }, ms: 6000 })
  go()
}
