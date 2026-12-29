import { EditorView, runScopeHandlers } from '@codemirror/view'
import { EditorSelection } from '@codemirror/state'
import { toggleComment } from '@codemirror/commands'
import { closeCompletion } from '@codemirror/autocomplete'
import { $, closeTop, toast, btn } from './ui.js'
import { app, on, flush, loadProjects, openProject, addProject, openFile, onUpdate, doUndo, doRedo, saveSettings, textOf, closeTabs, replaceIn } from './app.js'
import * as store from './store.js'
import * as cm from './cm.js'
import { initDrawer, openDrawer, newProject, importZip, exportZip } from './drawer.js'
import { initTabs, format, nextProblem } from './tabs.js'
import { initKeys, showKeys, hideKeys, inField, type, enter, erase, step, editSymbols } from './keys.js'
import { copy, paste, selectWord, selectLine, selectBlock, duplicate, setFind } from './sticks.js'
import { initFind, openFind } from './find.js'
import { initQuick, openQuick, setCommands } from './quick.js'
import { settings, applyLook } from './settings.js'
import { oldSizes } from './sizes.js'
import { initPreview, runProject } from './preview.js'

const HELLO = [
  { path: 'index.html', text: `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>hello</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <button id="b">tapped 0 times</button>
  <script src="main.js"></script>
</body>
</html>
` },
  { path: 'style.css', text: 'body {\n  margin: 0;\n  height: 100vh;\n  display: grid;\n  place-items: center;\n  background: #111;\n}\nbutton {\n  padding: 16px 24px;\n  font-size: 18px;\n}\n' },
  { path: 'main.js', text: "const b = document.getElementById('b')\nlet n = 0\n\nb.onclick = () => {\n  n++\n  b.textContent = `tapped ${n} times`\n  console.log('tap', n)\n}\n" }
]

// ---- back closes one thing at a time

const DEPTH = 6
let armed = 0
function arm() {
  if (armed >= DEPTH) return
  while (armed < DEPTH) history.pushState({ g: ++armed }, '')
}
function initBack() {
  // after a reload the old entries are still there
  armed = history.state?.g ?? 0
  try { if (!armed) history.replaceState({ g: 0 }, '') } catch (e) { return }
  // chrome ignores entries pushed without a touch, so they go in on touches
  addEventListener('pointerup', arm, true)
  addEventListener('popstate', e => {
    const to = e.state?.g ?? 0, was = armed
    armed = to
    if (to >= was || leaving) { leaving = false; return }
    if (closeTop()) { if (to === 0) setTimeout(arm, 0); return }
    toast('back again to exit', { ms: 1800 })
    if (to > 0) { leaving = true; history.go(-to) }
  })
}
let leaving = false

// ---- touch in the code area

function initTouch() {
  const code = $('#code'), float = $('#float')
  let lastTap = 0, lx = 0, ly = 0, touch = false
  code.addEventListener('pointerdown', e => { touch = e.pointerType !== 'mouse' }, true)
  code.addEventListener('click', e => {
    if (!touch || app.settings.system || !e.target.closest('.cm-content, .cm-scroller') || e.target.closest('.cm-gutters')) return
    const v = app.view, pos = v.posAtCoords({ x: e.clientX, y: e.clientY }, false)
    document.activeElement?.blur?.()
    const twice = Date.now() - lastTap < 320 && Math.hypot(e.clientX - lx, e.clientY - ly) < 24
    lastTap = twice ? 0 : Date.now(); lx = e.clientX; ly = e.clientY
    cm.look.glide = 0
    if (twice) selectWord(pos)
    else v.dispatch({ selection: EditorSelection.cursor(pos), userEvent: 'select.pointer' })
  })
  let t
  const seen = () => float.classList.remove('away')
  code.addEventListener('pointerup', () => { if (Date.now() - scrolled > 150) seen() })
  let scrolled = 0
  code.addEventListener('scroll', () => {
    if (!scrolled || Date.now() - scrolled > 100) float.classList.add('away')
    scrolled = Date.now()
    clearTimeout(t)
    t = setTimeout(flush, 800)
  }, { capture: true, passive: true })
}

// a real keyboard, plugged in or bluetooth
function initHardware() {
  addEventListener('keydown', e => {
    if (e.defaultPrevented) return
    if (e.key === 'Escape') { if (!(app.view && closeCompletion(app.view))) closeTop(2); return }
    const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase()
    const hot = mod && (e.shiftKey ? { f: () => openFind({ all: true }), p: () => openQuick('>') } : { p: () => openQuick(), f: () => openFind(), s: () => flush(), g: () => openQuick(':'), enter: runProject })[k]
    if (hot) { e.preventDefault(); return void hot() }
    if (inField() || app.settings.system || $('#code').hidden || !$('#preview').hidden || document.querySelector('.popback')) return
    const v = app.view
    if (mod && 'cxv'.includes(k) && !e.shiftKey && !e.altKey) { e.preventDefault(); k === 'v' ? paste() : copy(k === 'x'); return }
    if (runScopeHandlers(v, e, 'editor')) { e.preventDefault(); return }
    if (e.target.closest?.('button')) return
    if (!mod && !e.altKey && e.key.length === 1 || (e.key.length === 1 && e.getModifierState('AltGraph'))) { e.preventDefault(); type(e.key) }
  })
}

async function remind() {
  const p = app.project
  if (!p || !app.settings.remind || (p.edits || 0) < 150 || Date.now() - (p.exported || 0) < 3 * 864e5) return
  const day = new Date().toDateString()
  if (app.settings.reminded === day) return
  app.settings.reminded = day
  saveSettings()
  toast(`${p.name} has no recent backup`, { action: 'export zip', run: () => exportZip(p), ms: 8000 })
}

async function boot() {
  window.stage = 'opening storage'
  const real = await store.openDB()
  window.stage = 'reading projects'
  try {
    Object.assign(app.settings, await store.get('kv', 'settings'))
    oldSizes(app.settings)
    await loadProjects()
  } catch (e) { console.error(e) }
  window.stage = 'building the page'
  const s = app.settings
  cm.configure({
    system: s.system, wrap: s.wrap, spaces: s.spaces, tab: s.tab, onUpdate, onLine: () => openQuick(':'),
    keys: [{ key: 'Mod-z', run: doUndo }, { key: 'Mod-y', run: doRedo }, { key: 'Mod-Shift-z', run: doRedo }]
  })
  cm.setWordSource(function* (skip) { for (const [p, f] of app.files) if (p !== skip && f.text !== undefined && f.text.length < 400000) yield [p, f.text] })
  app.view = new EditorView({ parent: $('#code') })
  applyLook()
  initTabs(); initFind(); initQuick(); initPreview(); initDrawer(); initKeys(); initTouch(); initHardware(); initBack()
  setFind(() => openFind())
  const top = $('#top')
  top.prepend(btn('menu', 'menu', openDrawer))
  top.append(btn('plus', 'open a file', () => openQuick()), btn('search', 'search', () => openFind()), btn('run', 'run', runProject, 'go'))
  setCommands(() => [
    { label: 'run', icon: 'run', run: runProject }, { label: 'format', run: format }, { label: 'go to line', run: () => openQuick(':') },
    { label: 'search all files', icon: 'search', run: () => openFind({ all: true }) }, { label: 'go to the next error', run: nextProblem },
    { label: 'comment out', icon: 'comment', run: () => toggleComment(app.view) }, { label: 'duplicate', icon: 'dup', run: duplicate },
    { label: 'select line', icon: 'line', run: selectLine }, { label: 'select block', icon: 'block', run: selectBlock }, { label: 'copy', icon: 'copy', run: () => copy() }, { label: 'cut', icon: 'cut', run: () => copy(true) }, { label: 'paste', icon: 'paste', run: paste },
    { label: 'undo', icon: 'undo', run: () => doUndo(app.view) }, { label: 'redo', run: () => doRedo(app.view) },
    { label: 'close all tabs', icon: 'x', run: () => closeTabs(app.tabs.map(t => t.path)) }, { label: 'new project', icon: 'plus', run: newProject },
    { label: 'import zip', icon: 'import', run: importZip }, { label: 'export zip', icon: 'export', run: () => exportZip() },
    { label: 'edit symbols and snippets', icon: 'pencil', run: editSymbols }, { label: 'hide keyboard', icon: 'kb', run: hideKeys }, { label: 'settings', icon: 'gear', run: settings }
  ])
  let kbT
  on('kb', () => { clearTimeout(kbT); kbT = setTimeout(() => {
    if ($('#code').hidden) return
    const v = app.view, c = v.coordsAtPos(v.state.selection.main.head), b = v.scrollDOM.getBoundingClientRect()
    if (c && c.top < b.bottom + 300 && c.bottom > b.bottom - 4) v.dispatch({ effects: EditorView.scrollIntoView(v.state.selection.main.head, { y: 'nearest', yMargin: 24 }) })
  }, 40) })

  window.stage = 'opening the project'
  if (!app.projects.length) {
    const p = await addProject('hello', HELLO)
    await openProject(p.id)
    openFile('main.js')
  } else await openProject((app.projects.find(p => p.id === s.lastProject) || app.projects[0]).id)

  // buttons never take focus from the field being typed in
  addEventListener('mousedown', e => { if (e.target.closest('button, [role=button], .k')) e.preventDefault() })
  addEventListener('contextmenu', e => { if (!e.target.closest('input') || !s.system) e.preventDefault() })
  addEventListener('visibilitychange', () => { if (document.hidden) flush() })
  addEventListener('pagehide', () => { flush() })
  // dropping a zip works on a computer
  addEventListener('dragover', e => e.preventDefault())
  addEventListener('drop', async e => { e.preventDefault(); const f = e.dataTransfer?.files[0]; if (f && /\.zip$/i.test(f.name)) (await import('./drawer.js')).takeZip(f.name, new Uint8Array(await f.arrayBuffer())) })
  document.fonts?.ready.then(() => app.view.requestMeasure())
  document.body.classList.add('up')
  // two copies would save over each other
  navigator.locks?.request('solace', { ifAvailable: true }, lock => {
    if (lock) return new Promise(() => {})
    toast('already open in another tab, use only one or they save over each other', { ms: 8000 })
  }).catch(() => {})
  if (!real) toast("this browser won't store files here, export before you leave", { ms: 6000 })
  navigator.storage?.persist?.().catch(() => {})
  setTimeout(remind, 4000)
  if (!__ONEFILE__ && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(e => console.warn(e))
  if (__TEST__) window.__t = { app, cm, type, enter, erase, step, replaceIn, textOf, flush, openFile, openProject }
}
boot()
