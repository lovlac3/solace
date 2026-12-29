// the in-app keyboard: typing goes to whichever text field has focus, or straight into codemirror
import { EditorView } from '@codemirror/view'
import { EditorSelection } from '@codemirror/state'
import { insertNewlineAndIndent, deleteCharBackward, deleteGroupBackward, indentMore, indentLess } from '@codemirror/commands'
import { deleteBracketPair, acceptCompletion, snippet, hasNextSnippetField, nextSnippetField, completionStatus, closeCompletion } from '@codemirror/autocomplete'
import { $, h, icon, pushLayer, setFieldMode, popup, menu, ask, toast, field } from './ui.js'
import { app, on, emit, saveSettings, doUndo, doRedo, activeTab } from './app.js'
import * as cm from './cm.js'
import { makeSticks } from './sticks.js'
import { ends, setFree, freeEnter, freeBack, backToText } from './free.js'

export const inField = () => { const a = document.activeElement; return a && a.matches?.('input.fld') ? a : null }
const usable = () => app.view && !$('#code').hidden

export function type(text) {
  const f = inField()
  if (f) {
    f.setRangeText(text, f.selectionStart, f.selectionEnd, 'end')
    f.dispatchEvent(new Event('input', { bubbles: true }))
    f.scrollLeft = f.scrollWidth
    return
  }
  if (!usable()) return
  const view = app.view, { from, to } = view.state.selection.main
  const insert = () => view.state.update(view.state.replaceSelection(text), { userEvent: 'input.type', scrollIntoView: true })
  if (!view.state.facet(EditorView.inputHandler).some(f => f(view, from, to, text, insert))) view.dispatch(insert())
}
const symbol = s => { for (const c of s) type(c) }

export function erase(word) {
  const f = inField()
  if (f) {
    let { selectionStart: a, selectionEnd: b } = f
    if (a === b) a = word ? f.value.slice(0, a).replace(/\w+\s*$|.$/s, '').length : a - (/[\udc00-\udfff]/.test(f.value[a - 1] || '') ? 2 : 1)
    if (a < 0) return
    f.setRangeText('', a, b, 'end')
    f.dispatchEvent(new Event('input', { bubbles: true }))
    return
  }
  if (!usable()) return
  if (freeBack(app.view, word)) return
  word ? deleteGroupBackward(app.view) : deleteBracketPair(app.view) || deleteCharBackward(app.view)
}
export function enter() {
  const f = inField()
  if (f) return f.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
  if (usable()) { closeCompletion(app.view); freeEnter(app.view) || insertNewlineAndIndent(app.view) }
}
function tab(back) {
  if (inField()) return type(' ')
  if (!usable()) return
  const v = app.view
  if (back) return indentLess(v)
  if (completionStatus(v.state) === 'active' && acceptCompletion(v)) return
  if (hasNextSnippetField(v.state)) return nextSnippetField(v)
  if (!v.state.selection.main.empty) return indentMore(v)
  const { h: at } = ends(v.state), unit = v.state.facet(cm.indentUnit)
  const col = (at.down ? 0 : at.pos - v.state.doc.lineAt(at.pos).from) + at.over
  type(unit === '\t' ? '\t' : ' '.repeat(unit.length - col % unit.length))
}

// one step left, right, up or down
export function step(way, extend = shift > 0) {
  const f = inField()
  if (f) {
    const len = f.value.length
    let p = way === 'left' ? f.selectionStart - (f.selectionStart === f.selectionEnd) : way === 'right' ? f.selectionEnd + (f.selectionStart === f.selectionEnd) : way === 'up' ? 0 : len
    p = Math.max(0, Math.min(len, p))
    return f.setSelectionRange(p, p)
  }
  if (!usable()) return
  const v = app.view, s = v.state.selection.main, up = way === 'up' || way === 'down', fwd = way === 'right' || way === 'down'
  let r
  if (!extend && !s.empty && !up) r = EditorSelection.cursor(fwd ? s.to : s.from)
  else {
    r = backToText(v, way) || (up ? v.moveVertically(s, fwd) : v.moveByChar(s, fwd))
    if (extend) r = EditorSelection.range(s.anchor, r.head, r.goalColumn)
  }
  cm.look.glide = 40
  v.dispatch({ selection: r, scrollIntoView: true, userEvent: 'select', annotations: cm.gliding.of(true) })
}

// ---- symbols

const SYM = {
  js: '( ) { } = ; => [ ] \' : / _ + | & ! ? `',
  ts: ': ; | < > ( ) { } ? => [ ] = \'',
  html: '< > / = " </ - : # & !',
  css: ': ; - { } . # ( ) % ! > @ * var(',
  lua: '( ) = " : { } _ [ ] .. ~= -- # +',
  python: '_ ( ) = : \' " [ ] # % * { } +',
  c: '( ) _ ; * -> # { } & [ ] < > =',
  json: '" : , { } [ ] - .',
  rust: ': ; ( ) { } & _ < > = . , -> => ! # [ ] | \' " * ?',
  shell: '$ " - / \' ( ) { } [ ] | > < = & ; # ~ * `'
}
const REST = '( ) { } [ ] = ; : \' " ` < > / \\ + - * % & | ! ? # @ $ ^ ~ _ . ,'.split(' ')
export const symbolsFor = lang => {
  const id = lang === 'tsx' ? 'ts' : lang === 'xml' ? 'html' : lang, first = app.settings.symbols[id] || (SYM[id] || '( ) - _ : # * / " \' [ ] { }').split(' ')
  return [...first, ...REST.filter(s => !first.includes(s)), ...'0123456789']
}

// ---- layout

const ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm']
const ALT = { q: '1', w: '2', e: '3', r: '4', t: '5', y: '6', u: '7', i: '8', o: '9', p: '0', a: '@', s: '#', d: '$', f: '_', g: '&', h: '-', j: '+', k: '(', l: ')', z: '*', x: '"', c: "'", v: ':', b: ';', n: '!', m: '?', ',': '<', '.': '>' }
let shift = 0, lang = 'js', box, strip, sticks, letters = [], forced = false, dropLayer = null
export const kbd = { get open() { return app.settings.kbOpen }, get lang() { return lang } }

function setShift(v) {
  shift = v
  box.classList.toggle('up', v > 0)
  box.querySelector('.k-shift')?.classList.toggle('lock', v === 2)
  for (const [el, c] of letters) el.firstChild.firstChild.textContent = v ? c.toUpperCase() : c
}
const face = (c, alt) => h('span', { cls: 'kf' }, c, alt ? h('i', null, alt) : null)

// letters go in on release so holding and flicking can change them.
// a second finger landing sends the first one off early, so fast typing keeps its order
let pending = null
function commit(c) {
  type(c)
  if (shift === 1) setShift(0)
}
function flushPending() {
  if (!pending) return
  const p = pending
  pending = null
  clearTimeout(p.timer)
  p.el.classList.remove('dn')
  if (!p.done) commit(p.flick ? p.c.toUpperCase() : shift ? p.c.toUpperCase() : p.c)
}
function letterKey(c) {
  const el = h('div', { cls: 'k', role: 'button', 'data-k': c }, face(c, ALT[c]))
  if (/[a-z]/.test(c)) letters.push([el, c])
  el.addEventListener('pointerdown', e => {
    e.preventDefault()
    flushPending()
    const p = pending = { id: e.pointerId, c, el, y: e.clientY, done: false }
    el.classList.add('dn')
    p.timer = setTimeout(() => { if (!p.flick) { p.done = true; commit(ALT[c]) } }, 330)
  })
  el.addEventListener('pointermove', e => { if (pending?.id === e.pointerId) pending.flick = pending.y - e.clientY > 16 })
  el.addEventListener('pointerup', e => { if (pending?.id === e.pointerId) flushPending() })
  el.addEventListener('pointercancel', e => { if (pending?.id === e.pointerId) { clearTimeout(pending.timer); el.classList.remove('dn'); pending = null } })
  return el
}
function key(cls, content, down, { repeat, hold, label } = {}) {
  const el = h('div', { cls: 'k ' + cls, role: 'button', 'aria-label': label }, h('span', { cls: 'kf' }, content))
  let t, id = null, held = false
  const stop = () => { clearTimeout(t); el.classList.remove('dn'); id = null }
  el.addEventListener('pointerdown', e => {
    e.preventDefault()
    if (id !== null) return
    flushPending()
    id = e.pointerId; held = false
    el.classList.add('dn')
    if (!hold) down()
    if (repeat) { let n = 0; const go = () => { if (!el.isConnected || !el.offsetParent) return stop(); down(++n); t = setTimeout(go, 45) }; t = setTimeout(go, 380) }
    if (hold) t = setTimeout(() => { held = true; hold() }, 400)
  })
  el.addEventListener('pointerup', e => { if (e.pointerId !== id) return; stop(); if (hold && !held) down() })
  el.addEventListener('pointercancel', e => { if (e.pointerId === id) stop() })
  return el
}

// tap moves a letter, sliding up or down on it moves by lines.
// both held and dragged down together hides the sticks, up shows them
let held = {}
const mark = () => inField() || !usable() ? null : { selection: app.view.state.selection, effects: setFree.of(app.view.state.field(cm.free)) }
const putBack = m => { if (m && usable() && m.selection.main.to <= app.view.state.doc.length) app.view.dispatch(m) }
function arrowKey(way) {
  const el = h('div', { cls: 'k k-ar k-' + way, role: 'button', 'aria-label': way }, h('span', { cls: 'kf' }, icon('arrow', way)))
  const far = way === 'left' ? 'right' : 'left'
  let id = null, t, y, now, before, reps
  const turn = w => {
    now = w
    el.dataset.w = w
    clearTimeout(t)
    step(w)
    const go = () => { if (!el.isConnected || !el.offsetParent) return; reps++; step(now); t = setTimeout(go, now === 'up' || now === 'down' ? 60 : 42) }
    t = setTimeout(go, 330)
  }
  el.addEventListener('pointerdown', e => {
    e.preventDefault()
    if (id !== null) return
    flushPending()
    id = e.pointerId; y = e.clientY; reps = 0
    before = mark()
    el.classList.add('dn')
    const o = held[far], me = held[way] = { at: Date.now(), start: before, dy: 0, stop: () => { clearTimeout(t); delete el.dataset.w } }
    // the second one waits, it's either a quick tap or the start of a drag with both
    if (o) { o.stop(); o.two = me.two = me.late = true } else turn(way)
  })
  el.addEventListener('pointermove', e => {
    if (e.pointerId !== id) return
    const d = e.clientY - y, me = held[way], o = held[far]
    me.dy = d
    if (me.two) {
      if (!o || me.done || Math.min(Math.abs(d), Math.abs(o.dy)) < 16 || d > 0 !== o.dy > 0) return
      me.done = o.done = true
      const [one, two] = me.late ? [o, me] : [me, o]
      // the first letter it moved was only the start of the drag
      putBack(two.at - one.at < 600 ? one.start : two.start)
      return setSticks(d < 0)
    }
    const w = d < -13 ? 'up' : d > 13 ? 'down' : Math.abs(d) < 7 ? way : now
    if (w === now) return
    // the first letter it moved was only the start of the slide
    if (!reps) putBack(before)
    before = null
    turn(w)
  })
  const end = (e, gone) => {
    if (e.pointerId !== id) return
    const me = held[way]
    clearTimeout(t); id = null; el.classList.remove('dn'); delete el.dataset.w; delete held[way]
    if (me?.late && !me.done && !gone && Math.abs(me.dy) < 10) step(way)
    if (shift === 1) setShift(0)
  }
  el.addEventListener('pointerup', e => end(e))
  el.addEventListener('pointercancel', e => end(e, true))
  return el
}
export function setSticks(v) {
  if (app.settings.sticks === v) return
  app.settings.sticks = v
  saveSettings()
  sticks.letGo()
  document.body.classList.toggle('nost', !v)
  sizeKeys()
}

function fillStrip() {
  if (!strip) return
  strip.replaceChildren(...app.settings.snippets.map(s => symKey(s.label, () => {
    if (inField()) return type(s.text)
    if (!usable()) return
    const sel = app.view.state.selection.main
    const i = s.text.indexOf('|'), esc = s.text.replace(/[\\$#{}]/g, x => /[{}]/.test(x) ? '\\' + x : x)
    snippet(i < 0 ? esc : esc.replace('|', '${}'))(app.view, null, sel.from, sel.to)
  }, 'sn')), ...symbolsFor(lang).map(s => symKey(s, () => {
    const u = app.settings.uses[lang] ||= {}
    u[s] = (u[s] || 0) + 1
    saveSettings()
    symbol(s)
  })))
  strip.scrollLeft = 0
}
function symKey(label, run, cls = '') {
  const el = h('div', { cls: 'k sy ' + cls, role: 'button', 'data-s': label }, h('span', { cls: 'kf' }, label))
  let id = null, t, held
  el.addEventListener('pointerdown', e => { id = e.pointerId; held = false; el.classList.add('dn'); t = setTimeout(() => { held = true; el.classList.remove('dn'); editSymbols() }, 550) })
  const off = () => { clearTimeout(t); id = null; el.classList.remove('dn') }
  el.addEventListener('pointerup', e => { if (e.pointerId !== id) return; off(); if (!held) { flushPending(); run() } })
  el.addEventListener('pointercancel', off)
  // keeps focus in the text field
  el.addEventListener('mousedown', e => e.preventDefault())
  return el
}

export function buildKeys() {
  const s = app.settings
  box = $('#kb')
  letters = []; pending = null; shift = 0; held = {}
  const mini = s.system || s.kbMini
  box.className = (mini ? 'mini' : 'full') + (s.kbOpen || forced ? '' : ' shut') + (s.system ? ' sys' : '')
  strip = h('div', { cls: 'strip' })
  const undoKey = key('k-un', icon('undo'), () => { const v = app.view; if (usable()) doUndo(v) }, { hold: () => usable() && doRedo(app.view), label: 'undo, hold for redo' })
  const tabKey = key('k-tab', icon('tab'), () => shift ? tab(true) : tab(), { label: 'tab' })
  const pins = h('div', { cls: 'pins' }, s.system ? key('k-own', icon('kb'), () => setSystem(false), { label: 'back to the code keyboard' }) : tabKey, s.system ? tabKey : undoKey, s.system ? undoKey : null)
  const handle = h('div', { cls: 'handle', 'aria-label': 'drag to resize' }, h('i'))
  const kids = [handle, h('div', { cls: 'syms' }, pins, strip)]
  if (!mini) {
    const row = (...k) => h('div', { cls: 'kr' }, k)
    kids.push(
      row([...ROWS[0]].map(letterKey)),
      row([...ROWS[1]].map(letterKey), key('k-bs', icon('back'), n => erase(n > 25), { repeat: true, label: 'backspace' })),
      row(key('k-shift', icon('shift'), tapShift, { label: 'shift' }), [...ROWS[2]].map(letterKey), letterKey(','), letterKey('.'),
        key('k-en', icon('enter'), enter, { label: 'enter', repeat: true })),
      h('div', { cls: 'kr bot' }, h('div', { cls: 'dock l' }), arrowKey('left'), key('k-sp', '', () => type(' '), { label: 'space', repeat: true }),
        arrowKey('right'), h('div', { cls: 'dock r' })))
  }
  box.replaceChildren(...kids)
  sticks ||= makeSticks()
  place()
  fillStrip()
  sizeKeys()
}
let lastShift = 0
function tapShift() {
  const n = Date.now(), quick = n - lastShift < 300
  lastShift = n
  setShift(shift === 2 ? 0 : quick && shift === 1 ? 2 : shift ? 0 : 1)
}
export const heightMax = () => Math.min(430, Math.max(150, Math.round(innerHeight * (innerHeight < 480 ? 0.48 : 0.6))))
let saved = 0
function sizeKeys() {
  const s = app.settings, H = Math.min(heightMax(), Math.max(200, s.kbH))
  // a third goes to the sticks, the rest is 3 letter rows and 2 slightly shorter symbol rows
  const b = Math.min(84, (H - 8) * 0.33), u = (H - 8 - b) / (3 + 2 * 0.86), row = s.sticks ? b : 30
  // without the sticks the last row is only as tall as space
  saved = b - row
  box.style.setProperty('--u', (s.system || s.kbMini ? 44 : u) + 'px')
  box.style.setProperty('--b', row + 'px')
  emit('kb')
}
function place() {
  const full = box.classList.contains('full') && !box.classList.contains('shut')
  const f = $('#float')
  // moving a stick in the page drops the finger that's on it
  if (sticks.l.parentNode && (sticks.l.parentNode !== f) !== full || !sticks.l.isConnected) sticks.letGo()
  if (full) { box.querySelector('.dock.l').append(sticks.l); box.querySelector('.dock.r').append(sticks.r) } else { f.prepend(sticks.l); f.append(sticks.r) }
  f.hidden = full || $('#code').hidden
  $('#kbopen').hidden = !box.classList.contains('shut')
}

// watched from the whole keyboard, since chrome hands touches near the thin handle to the keys under it
function watchHandle() {
  let id = null, y0, h0, moved
  box.addEventListener('pointerdown', e => {
    if (app.settings.system || id !== null || e.clientY - box.getBoundingClientRect().top > 11) return
    e.preventDefault(); e.stopPropagation()
    id = e.pointerId; y0 = e.clientY; h0 = box.offsetHeight + (box.classList.contains('full') ? saved : 0); moved = false
    try { box.setPointerCapture(id) } catch (x) {}
  }, true)
  box.addEventListener('pointermove', e => {
    if (e.pointerId !== id) return
    e.stopPropagation()
    const s = app.settings, H = h0 + y0 - e.clientY
    if (Math.abs(y0 - e.clientY) > 4) moved = true
    if (!moved) return
    const mini = H < 150
    if (mini !== s.kbMini) { s.kbMini = mini; buildKeys() }
    if (!mini) { s.kbH = Math.max(200, Math.min(heightMax(), Math.round(H))); sizeKeys() }
  }, true)
  const end = e => { if (e.pointerId === id) { id = null; e.stopPropagation(); saveSettings() } }
  box.addEventListener('pointerup', end, true)
  box.addEventListener('pointercancel', end, true)
}

// ---- open, shut, switch

function shownChanged() {
  box.classList.toggle('shut', !(app.settings.kbOpen || forced))
  place()
  const open = !box.classList.contains('shut')
  if (open && !dropLayer) dropLayer = pushLayer(hideKeys, 1)
  if (!open && dropLayer) { dropLayer(); dropLayer = null }
  emit('kb')
}
export function hideKeys() {
  forced = false
  app.settings.kbOpen = false
  if (app.settings.system) document.activeElement?.blur?.()
  saveSettings()
  shownChanged()
}
export function showKeys() {
  if (app.settings.kbOpen) return
  app.settings.kbOpen = true
  saveSettings()
  shownChanged()
  if (app.settings.system && usable()) app.view.focus()
}
export function setSystem(v) {
  const s = app.settings, f = inField()
  s.system = v
  s.kbOpen = true
  saveSettings()
  cm.configure({ system: v })
  setFieldMode(v ? 'text' : 'none')
  document.body.classList.toggle('sys', v)
  if (app.view && activeTab()?.state) app.view.dispatch({ effects: cm.reconf() })
  buildKeys()
  shownChanged()
  if (f) { f.blur(); f.focus() } else if (v && usable()) app.view.focus()
  else if (!v) app.view?.contentDOM.blur()
}

export function initKeys() {
  const s = app.settings
  cm.configure({ system: s.system })
  setFieldMode(s.system ? 'text' : 'none')
  document.body.classList.toggle('sys', s.system)
  document.body.classList.toggle('nost', !s.sticks)
  buildKeys()
  watchHandle()
  shownChanged()
  $('#kbopen').addEventListener('click', showKeys)
  addEventListener('focusin', () => { if (inField() && !s.kbOpen && !forced) { forced = true; shownChanged() } })
  addEventListener('focusout', () => setTimeout(() => { if (forced && !inField()) { forced = false; shownChanged() } }, 60))
  let t
  const follow = () => { clearTimeout(t); t = setTimeout(() => {
    if (!usable()) return
    const l = cm.langAt(app.view.state, app.active, activeTab()?.lang)
    if (l !== lang) { lang = l; fillStrip() }
  }, 120) }
  on('cursor', follow)
  on('active', () => { place(); follow() })
  addEventListener('resize', sizeKeys)
}

// ---- moving symbols around

export function editSymbols() {
  const id = lang === 'tsx' ? 'ts' : lang === 'xml' ? 'html' : lang
  let list = symbolsFor(lang).filter(s => !/^\d$/.test(s)), sel = null
  const s = app.settings
  const body = h('div', { cls: 'symed' })
  const p = popup({ left: 8, right: 0, top: 36, bottom: 40 }, body, { width: Math.min(innerWidth - 16, 420), cls: 'dlg' })
  const save = () => { s.symbols[id] = list.slice(); saveSettings(); fillStrip(); draw() }
  const shiftBy = d => { const i = list.indexOf(sel), j = i + d; if (i < 0 || j < 0 || j >= list.length) return; list.splice(i, 1); list.splice(j, 0, sel); save() }
  const uses = s.uses[lang] || {}, used = Object.keys(uses).filter(k => list.includes(k)).sort((a, b) => uses[b] - uses[a]).slice(0, 8)
  const draw = () => body.replaceChildren(h('div', null,
    h('div', { cls: 'dt' }, `${cm.LANGS[lang]?.[0] || lang} symbols`), h('div', { cls: 'dx' }, 'tap one, then move it'),
    h('div', { cls: 'chips' }, list.map(x => h('button', { cls: 'chip' + (x === sel ? ' on' : ''), onclick: () => { sel = x === sel ? null : x; draw() } }, x))),
    h('div', { cls: 'db' }, h('button', { cls: 'tb', disabled: !sel, onclick: () => shiftBy(-1) }, icon('left')), h('button', { cls: 'tb', disabled: !sel, onclick: () => shiftBy(1) }, icon('right')),
      h('button', { cls: 'tb', disabled: !sel, onclick: () => { list = [sel, ...list.filter(x => x !== sel)]; save() } }, 'to front'), h('span', { cls: 'gap' }),
      s.symbols[id] ? h('button', { cls: 'tb', onclick: () => { delete s.symbols[id]; list = symbolsFor(lang).filter(x => !/^\d$/.test(x)); sel = null; saveSettings(); fillStrip(); draw() } }, 'reset') : null),
    used.length > 3 && used.some((x, i) => list[i] !== x) ? h('button', { cls: 'tb wide', onclick: () => { list = [...used, ...list.filter(x => !used.includes(x))]; save() } }, `move your most used first: ${used.join(' ')}`) : null,
    h('div', { cls: 'dt' }, 'snippets'),
    s.snippets.map((n, i) => h('div', { cls: 'snr' }, h('b', null, n.label), h('span', { cls: 'nm' }, n.text), h('button', { cls: 'ib mini', 'aria-label': 'remove', onclick: () => { s.snippets.splice(i, 1); saveSettings(); fillStrip(); draw() } }, icon('x')))),
    h('button', { cls: 'tb wide', onclick: addSnippet }, 'add a snippet')))
  const addSnippet = async () => {
    const label = await ask({ title: 'what the key says', hint: 'log', ok: 'next' })
    if (!label) return
    const text = await ask({ title: 'what it types, | is where the cursor goes', hint: 'console.log(|)', ok: 'add' })
    if (!text) return
    s.snippets.push({ label: label.slice(0, 12), text })
    saveSettings(); fillStrip()
    if (body.isConnected) draw()
  }
  draw()
}
