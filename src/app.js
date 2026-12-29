// project, files, tabs and saving. everything on screen reads from `app`
import { EditorView } from '@codemirror/view'
import { undo, redo, isolateHistory } from '@codemirror/commands'
import { Transaction } from '@codemirror/state'
import { $, h, toast, base, dir, ext } from './ui.js'
import * as store from './store.js'
import * as cm from './cm.js'
import { check } from './lint.js'

export const app = {
  projects: [], project: null, files: new Map(), tabs: [], active: null, recent: [], open: new Set(), view: null,
  settings: {
    theme: 'monokai', accent: '#7aa7d9', text: 13, sizes: {}, row: 24, wrap: true, spaces: false, tab: 2, autoclose: true,
    stick: 100, kbH: 222, kbMini: false, sticks: true, system: false, kbOpen: true, symbols: {}, snippets: [], uses: {}, lastProject: null, remind: true, loops: true
  }
}
const subs = {}
export const on = (ev, f) => (subs[ev] ||= []).push(f)
export const emit = (ev, x) => { for (const f of subs[ev] || []) f(x) }

let failed = false
const saveFail = e => {
  console.error(e)
  if (failed) return
  failed = true
  toast(e?.name === 'QuotaExceededError' ? "phone storage is full, changes aren't saving" : "couldn't save, export a zip to be safe", { ms: 6000 })
  setTimeout(() => { failed = false }, 20000)
}
const guard = p => p.catch(saveFail)

let setTimer
export function saveSettings() {
  clearTimeout(setTimer)
  setTimer = setTimeout(() => guard(store.put('kv', app.settings, 'settings')), 200)
}

const isDir = p => p.endsWith('/')
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8)

// ---- saving

const dirty = new Set()
let saveTimer
function touch(path) {
  dirty.add(path)
  app.project.updated = Date.now()
  app.project.edits = (app.project.edits || 0) + 1
  clearTimeout(saveTimer)
  saveTimer = setTimeout(flush, 400)
}
export function textOf(path) {
  const tab = app.tabs.find(t => t.path === path)
  if (tab?.state && dirty.has(path)) {
    const f = app.files.get(path)
    if (f) f.text = stateOf(tab).doc.toString()
  }
  return app.files.get(path)?.text
}
const stateOf = tab => tab.path === app.active && app.view ? app.view.state : tab.state

export function flush() {
  clearTimeout(saveTimer)
  if (!app.project) return Promise.resolve()
  const puts = []
  for (const p of dirty) {
    textOf(p)
    const f = app.files.get(p)
    if (f) puts.push({ pid: app.project.id, ...f })
  }
  dirty.clear()
  keepSpot()
  const s = app.project.session = {
    tabs: app.tabs.map(t => ({ path: t.path, temp: t.temp, lang: t.lang, indent: t.indent, spot: t.spot })),
    active: app.active, recent: app.recent, open: [...app.open]
  }
  const { ...copy } = app.project
  copy.session = s
  const project = app.project
  return guard(Promise.all([puts.length ? store.writeFiles(puts) : null, store.put('projects', copy)]).catch(e => {
    // still unsaved, so the next save tries again
    if (app.project === project) for (const f of puts) if (app.files.has(f.path)) dirty.add(f.path)
    throw e
  }))
}
function keepSpot() {
  const tab = activeTab()
  if (!tab?.state || !app.view) return
  const v = app.view, top = v.scrollDOM.scrollTop
  const s = v.state.selection.main
  const b = v.lineBlockAtHeight(top)
  tab.spot = { sel: [s.anchor, s.head], pos: b.from, off: top - b.top, left: v.scrollDOM.scrollLeft }
}
export const activeTab = () => app.tabs.find(t => t.path === app.active)

// ---- projects

export async function loadProjects() {
  app.projects = (await store.all('projects')).sort((a, b) => b.updated - a.updated)
}
export async function openProject(id) {
  await flush()
  const p = app.projects.find(p => p.id === id)
  if (!p) return
  const files = await store.filesOf(id)
  projectOps.length = 0
  app.project = p
  app.files = new Map(files.map(({ pid, ...f }) => [f.path, f]))
  const s = p.session || {}
  app.tabs = (s.tabs || []).filter(t => app.files.has(t.path)).map(t => ({ ...t }))
  app.recent = (s.recent || []).filter(p => app.files.has(p))
  app.open = new Set(s.open || [])
  app.active = null
  app.settings.lastProject = id
  saveSettings()
  const first = app.tabs.find(t => t.path === s.active) || app.tabs[0]
  if (first) show(first.path)
  else show(null)
  emit('files'); emit('projects')
}
export async function addProject(name, files) {
  const names = new Set(app.projects.map(p => p.name))
  let n = name, i = 2
  while (names.has(n)) n = `${name} ${i++}`
  const p = { id: uid(), name: n, updated: Date.now(), edits: 0, exported: 0, session: {} }
  await guard(store.writeFiles(files.map(f => ({ pid: p.id, ...f }))))
  await guard(store.put('projects', p))
  app.projects.unshift(p)
  return p
}
export async function renameProject(p, name) {
  p.name = name
  await guard(store.put('projects', p))
  emit('projects')
}
export async function deleteProject(p) {
  if (p === app.project) {
    dirty.clear()
    clearTimeout(saveTimer)
    app.project = null; app.files = new Map(); app.tabs = []; app.active = null
  }
  await guard(store.dropProject(p.id))
  app.projects = app.projects.filter(x => x !== p)
  if (!app.project) {
    if (app.projects.length) await openProject(app.projects[0].id)
    else { show(null); emit('files') }
  }
  emit('projects')
}

// ---- tabs and the editor

export function fresh(tab) {
  const f = app.files.get(tab.path)
  tab.state = cm.makeState(tab.path, f.text, tab.lang, tab.spot?.sel)
  if (tab.indent) tab.pendingIndent = tab.indent
}
export function openFile(path, { sel, quiet } = {}) {
  if (!app.files.has(path) || isDir(path)) return
  let tab = app.tabs.find(t => t.path === path)
  if (!tab) {
    tab = { path }
    if (ext(path) === 'json') {
      tab.temp = true
      const old = app.tabs.findIndex(t => t.temp)
      if (old >= 0) { const [o] = app.tabs.splice(old, 1); if (o.path === app.active) { keepSpot(); app.active = null } }
    }
    const at = app.tabs.findIndex(t => t.path === app.active)
    app.tabs.splice(at < 0 ? app.tabs.length : at + 1, 0, tab)
  }
  app.recent = [path, ...app.recent.filter(p => p !== path)].slice(0, 40)
  if (path !== app.active) show(path)
  if (sel && app.view && tab.state) {
    const len = app.view.state.doc.length
    app.view.dispatch({
      selection: { anchor: Math.min(sel[0], len), head: Math.min(sel[1], len) },
      effects: EditorView.scrollIntoView(Math.min(sel[0], len), { y: 'center' })
    })
  }
  if (!quiet) later()
}
let sessTimer
export const later = () => { clearTimeout(sessTimer); sessTimer = setTimeout(flush, 600) }

export function show(path) {
  const old = activeTab()
  if (old?.state && app.view) { keepSpot(); old.state = app.view.state; old.snap = app.view.scrollSnapshot() }
  app.active = path
  const tab = activeTab(), f = path && app.files.get(path), code = !!f && f.text !== undefined
  $('#code').hidden = !code
  const v = $('#viewer')
  v.hidden = code
  v.replaceChildren()
  if (code) {
    if (!tab.state) fresh(tab)
    app.view.setState(tab.state)
    const fx = cm.reconf()
    app.view.dispatch({ effects: fx })
    if (tab.pendingIndent) { cm.setIndent(app.view, tab.pendingIndent); tab.pendingIndent = null }
    if (tab.snap) app.view.dispatch({ effects: tab.snap })
    else if (tab.spot) {
      const { pos, off, left } = tab.spot
      app.view.dispatch({ effects: EditorView.scrollIntoView(Math.min(pos, app.view.state.doc.length), { y: 'start', yMargin: -off }) })
      if (left) app.view.requestMeasure({ read() {}, write: (_, v) => { v.scrollDOM.scrollLeft = left } })
    }
    lintSoon(0)
  } else if (f) {
    const m = store.mime(path)
    if (m.startsWith('image/')) {
      const url = URL.createObjectURL(new Blob([f.bin], { type: m }))
      v.append(h('img', { src: url, alt: base(path), onload: () => URL.revokeObjectURL(url) }))
    }
    v.append(h('div', { cls: 'dim' }, `${base(path)}, ${size(f.bin.length)}`))
  } else {
    v.append(h('div', { cls: 'dim' }, app.project ? 'no file open' : 'no project open'))
  }
  emit('tabs'); emit('active')
}
export const size = n => n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(1) + ' MB'

export function closeTabs(paths) {
  const set = new Set(paths)
  const i = app.tabs.findIndex(t => t.path === app.active)
  const next = !set.has(app.active) ? app.active : (app.tabs.slice(i + 1).find(t => !set.has(t.path)) || app.tabs.slice(0, Math.max(i, 0)).reverse().find(t => !set.has(t.path)))?.path ?? null
  for (const p of set) textOf(p)
  const had = app.active
  if (next !== had) show(next)
  for (const t of app.tabs) if (set.has(t.path) && dirty.has(t.path)) {
    const f = app.files.get(t.path)
    if (f && t.state) f.text = t.state.doc.toString()
  }
  app.tabs = app.tabs.filter(t => !set.has(t.path))
  emit('tabs')
  later()
}

export function onUpdate(u) {
  const tab = activeTab()
  if (!tab || u.view !== app.view) return
  if (u.docChanged) {
    if (u.transactions.some(tr => tr.annotation(Transaction.userEvent) || tr.docChanged)) {
      tab.temp = false
      touch(tab.path)
      lintSoon()
      emit('edit', u)
    }
  }
  if (u.selectionSet || u.docChanged) { emit('cursor'); later() }
}

let lintTimer
function lintSoon(ms = 350) {
  clearTimeout(lintTimer)
  lintTimer = setTimeout(lintNow, ms)
}
export function lintNow() {
  const tab = activeTab()
  if (!tab?.state) return
  const doc = app.view.state.doc
  let list = []
  if (doc.length < 600000) {
    const text = doc.toString()
    if (!cm.isGiant(text)) list = check(text, tab.lang || cm.langOf(tab.path), tab.path)
  }
  tab.errors = list.filter(p => p.kind === 'error').length
  if (list.length || app.view.state.field(cm.problems).list.length) app.view.dispatch({ effects: cm.setProblems.of(list) })
  emit('errors', tab)
}

// ---- file changes

const clean = p => p.replace(/\\/g, '/').split('/').map(s => s.trim()).filter(s => s && s !== '.' && s !== '..').join('/')
export function newPath(p, folder) {
  const c = clean(p)
  return c && (folder ? c + '/' : c)
}
// a file can't sit where a folder is, or inside another file
export function clash(path, ignore = () => false) {
  const plain = path.replace(/\/$/, '')
  for (const p of app.files.keys()) {
    if (ignore(p)) continue
    if (p.replace(/\/$/, '') === plain || (!isDir(path) && p.startsWith(plain + '/'))) return p
  }
  const parts = plain.split('/')
  for (let i = 1; i < parts.length; i++) {
    const up = parts.slice(0, i).join('/')
    if (app.files.has(up) && !ignore(up)) return up
  }
  return null
}
export async function createFile(path, text = '', bin) {
  const f = bin ? { path, bin } : isDir(path) ? { path } : { path, text }
  app.files.set(path, f)
  for (let d = dir(path.replace(/\/$/, '')); d; d = dir(d.slice(0, -1))) app.open.add(d)
  if (isDir(path)) app.open.add(path)
  app.project.updated = Date.now()
  app.project.edits = (app.project.edits || 0) + 1
  emit('files')
  await guard(store.writeFiles([{ pid: app.project.id, ...f }]))
}
const under = path => p => p === path || (isDir(path) && p.startsWith(path))

export async function movePath(from, to) {
  await flush()
  const pid = app.project.id, puts = [], dels = []
  const inside = under(from), map = p => to + p.slice(from.length)
  const next = new Map()
  for (const [p, f] of app.files) {
    if (!inside(p)) { next.set(p, f); continue }
    dels.push({ pid, path: p })
    const g = { ...f, path: map(p) }
    puts.push({ pid, ...g }); next.set(g.path, g)
  }
  app.files = next
  const keep = activeTab()
  if (keep?.state && inside(keep.path)) { keepSpot(); keep.state = app.view.state }
  for (const t of app.tabs) if (inside(t.path)) {
    t.path = map(t.path)
    // rebuilt so highlighting follows a changed ending
    if (t.state && ext(from) !== ext(to) && !isDir(from)) { t.state = null; t.lang = undefined }
  }
  const act = app.active
  app.recent = app.recent.map(p => inside(p) ? map(p) : p)
  app.open = new Set([...app.open].map(p => isDir(from) && p.startsWith(from) ? map(p) : p))
  if (act && inside(act)) { app.active = null; show(map(act)) }
  for (let d = dir(to.replace(/\/$/, '')); d; d = dir(d.slice(0, -1))) app.open.add(d)
  projectOps.length = 0
  emit('files'); emit('tabs')
  await guard(store.writeFiles(puts, dels))
  later()
}

export async function deletePath(path) {
  await flush()
  const project = app.project, pid = project.id, inside = under(path)
  const gone = [...app.files.values()].filter(f => inside(f.path))
  const tabs = app.tabs.map((t, i) => [i, t]).filter(([, t]) => inside(t.path)), was = app.active
  closeTabs(tabs.map(([, t]) => t.path))
  for (const f of gone) { app.files.delete(f.path); dirty.delete(f.path) }
  // an emptied folder stays
  const up = dir(path.replace(/\/$/, ''))
  const puts = []
  if (up && ![...app.files.keys()].some(p => p.startsWith(up))) { app.files.set(up, { path: up }); puts.push({ pid, path: up }) }
  app.recent = app.recent.filter(p => !inside(p))
  emit('files'); emit('tabs')
  const dels = gone.map(f => ({ pid, path: f.path }))
  await guard(store.writeFiles(puts, dels))
  toast(`deleted ${base(path.replace(/\/$/, ''))}`, {
    action: 'undo', ms: 6000, run: async () => {
      if (!app.projects.includes(project)) return
      await guard(store.writeFiles(gone.map(f => ({ pid, ...f }))))
      if (app.project !== project) return
      for (const f of gone) if (!app.files.has(f.path)) app.files.set(f.path, f)
      for (const [i, t] of tabs) if (!app.tabs.some(x => x.path === t.path)) app.tabs.splice(i, 0, { ...t, state: null, snap: null })
      emit('files')
      if (inside(was || '')) show(was)
      else emit('tabs')
      later()
    }
  })
}

// ---- replacing across files is one step for undo

const projectOps = [], undone = []
export function replaceIn(changes) {
  const op = { files: [] }
  for (const { path, edits } of changes) {
    const before = textOf(path)
    if (before === undefined) continue
    let after = '', at = 0
    for (const e of edits) { after += before.slice(at, e.from) + e.insert; at = e.to }
    after += before.slice(at)
    if (after === before) continue
    op.files.push({ path, before, after })
    const tab = app.tabs.find(t => t.path === path)
    const spec = { changes: edits, annotations: isolateHistory.of('full'), userEvent: 'input.replace.all' }
    if (path === app.active && tab?.state) app.view.dispatch(spec)
    else if (tab?.state) tab.state = tab.state.update(spec).state
    app.files.get(path).text = after
    touch(path)
  }
  if (op.files.length) { projectOps.push(op); undone.length = 0 }
  flush()
  return op.files.length
}
function swing(op, from, to, cmd) {
  let skipped = 0
  for (const f of op.files) {
    if (textOf(f.path) !== f[from]) { skipped++; continue }
    const tab = app.tabs.find(t => t.path === f.path)
    if (tab?.state) {
      const run = state => { let s = state; cmd({ state, dispatch: tr => { s = tr.state } }); return s }
      if (f.path === app.active) {
        cmd(app.view)
        if (app.view.state.doc.toString() !== f[to]) app.view.dispatch({ changes: { from: 0, to: app.view.state.doc.length, insert: f[to] } })
      } else {
        const s = run(tab.state)
        tab.state = s.doc.toString() === f[to] ? s : tab.state.update({ changes: { from: 0, to: tab.state.doc.length, insert: f[to] } }).state
      }
    }
    app.files.get(f.path).text = f[to]
    touch(f.path)
  }
  flush()
  toast(`${to === 'before' ? 'undid' : 'redid'} the replace in ${op.files.length - skipped} file${op.files.length - skipped === 1 ? '' : 's'}` + (skipped ? `, ${skipped} changed since and stayed as is` : ''))
}
const lands = (op, side) => op && op.files.some(f => f.path === app.active) ? textOf(app.active) === op.files.find(f => f.path === app.active)[side] : !!op && !activeTab()?.state
export function doUndo(view) {
  const op = projectOps[projectOps.length - 1]
  if (lands(op, 'after')) { projectOps.pop(); undone.push(op); swing(op, 'after', 'before', undo); return true }
  return view ? undo(view) : false
}
export function doRedo(view) {
  const op = undone[undone.length - 1]
  if (lands(op, 'before')) { undone.pop(); projectOps.push(op); swing(op, 'before', 'after', redo); return true }
  return view ? redo(view) : false
}
export const lastReplace = () => projectOps[projectOps.length - 1]
export function undoReplace() {
  const op = projectOps.pop()
  if (op) { undone.push(op); swing(op, 'after', 'before', undo) }
}
