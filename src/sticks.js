// two sticks, one per end of the selection. with nothing selected either one moves the cursor
import { EditorView } from '@codemirror/view'
import { EditorSelection } from '@codemirror/state'
import { syntaxTree } from '@codemirror/language'
import { toggleComment, copyLineDown, deleteLine } from '@codemirror/commands'
import { $, h, iconPath, toast } from './ui.js'
import { app } from './app.js'
import { gliding, look, redraw } from './cm.js'
import { inField, step, type } from './keys.js'

const R = 30, DEAD = 0.14, WHEEL_IN = 46, WHEEL_OUT = 128
const usable = () => app.view && !$('#code').hidden
const st = { l: null, r: null }
let order = [], raf = 0, last = 0, tag

export function makeSticks() {
  tag = $('#spot')
  return { l: make('l'), r: make('r'), letGo: () => { st.l.cancel(); st.r.cancel() } }
}

function make(side) {
  const knob = h('div', { cls: 'knob' }), el = h('div', { cls: 'stick ' + side, role: 'slider', 'aria-label': (side === 'l' ? 'left' : 'right') + ' stick' }, h('div', { cls: 'ring' }), knob)
  const s = st[side] = { side, el, knob, id: null, x: 0, y: 0, ax: 0, ay: 0, pushing: false, end: null, tapAt: 0, wheel: null }
  const drop = (e, cancelled) => {
    if (e.pointerId !== s.id) return
    s.id = null
    clearTimeout(s.timer)
    if (s.wheel) { closeWheel(s, !cancelled); s.tapAt = 0 }
    else if (!s.moved && !cancelled) {
      if (s.second) { selectWord(); s.tapAt = 0 } else s.tapAt = Date.now()
    }
    s.x = s.y = 0
    s.knob.style.transform = ''
    s.el.classList.remove('live')
    if (s.pushing) release(s)
  }
  s.cancel = () => { if (s.id !== null) drop({ pointerId: s.id }, true) }
  el.addEventListener('pointerdown', e => {
    e.preventDefault()
    e.stopPropagation()
    if (s.id !== null) return
    s.id = e.pointerId
    try { el.setPointerCapture(s.id) } catch (x) {}
    s.sx = e.clientX; s.sy = e.clientY; s.moved = false
    s.second = Date.now() - s.tapAt < 320
    el.classList.add('live')
    if (s.second && usable() && !inField()) s.timer = setTimeout(() => { if (!s.moved && s.id !== null) openWheel(s) }, 190)
  })
  el.addEventListener('pointermove', e => {
    if (e.pointerId !== s.id) return
    const dx = e.clientX - s.sx, dy = e.clientY - s.sy
    if (s.wheel) return aim(s, dx, dy)
    const d = Math.hypot(dx, dy), k = Math.min(1, d / R) / (d || 1)
    if (d > 6) { s.moved = true; clearTimeout(s.timer) }
    s.x = dx * k; s.y = dy * k
    s.knob.style.transform = `translate(${s.x * 15}px,${s.y * 15}px)`
    if (!s.pushing && s.moved && Math.hypot(s.x, s.y) > DEAD) push(s)
  })
  el.addEventListener('pointerup', e => drop(e))
  el.addEventListener('pointercancel', e => drop(e, true))
  el.addEventListener('lostpointercapture', e => drop(e, true))
  return el
}
const other = s => st[s.side === 'l' ? 'r' : 'l']

function push(s) {
  s.pushing = true
  s.ax = s.ay = 0
  order.push(s.side)
  if (usable() && !inField()) {
    const v = app.view, sel = v.state.selection.main, o = other(s)
    if (o.pushing && o.end === 'both') {
      // second stick joins in, so the one cursor becomes two ends
      if (sel.empty) { o.end = o.side === 'l' ? 'a' : 'b'; s.end = o.end === 'a' ? 'b' : 'a' } else s.end = 'both'
    } else if (o.pushing) s.end = o.end === 'a' ? 'b' : 'a'
    else if (sel.empty) s.end = 'both'
    else {
      // anchor is always the left end when a push starts
      if (sel.anchor > sel.head) v.dispatch({ selection: EditorSelection.range(sel.from, sel.to) })
      s.end = s.side === 'l' ? 'a' : 'b'
    }
  }
  lights()
  if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick) }
}
function release(s) {
  s.pushing = false
  s.end = null
  order = order.filter(x => x !== s.side)
  const o = other(s)
  if (o.pushing && usable() && app.view.state.selection.main.empty) o.end = 'both'
  lights()
  if (!order.length) hideSpot()
}
function lights() {
  for (const k of ['l', 'r']) {
    const v = order[0] === k ? 2 : order[1] === k ? 1 : 0
    st[k].el.classList.toggle('g2', v === 2)
    st[k].el.classList.toggle('g1', v === 1)
  }
  let l = 0, r = 0
  const sel = app.view?.state.selection.main
  order.forEach((k, i) => {
    const v = i ? 1 : 2, e = st[k].end
    if (e === 'both') { l = Math.max(l, v); r = Math.max(r, v) } else if (sel) {
      const pos = e === 'a' ? sel.anchor : sel.head
      if (pos === sel.from && (pos !== sel.to || e === 'a')) l = v; else r = v
    }
  })
  if (look.l !== l || look.r !== r) {
    look.l = l; look.r = r
    app.view?.dispatch({ effects: redraw.of(null) })
  }
}

function tick(now) {
  const dt = Math.min(0.05, (now - last) / 1000)
  last = now
  raf = 0
  for (const k of order.slice()) drive(st[k], dt)
  if (order.length) raf = requestAnimationFrame(tick)
}
function drive(s, dt) {
  let { x, y } = s
  // a mostly sideways push shouldn't slip a line, and the other way round
  if (Math.abs(y) < Math.abs(x) * 0.45) y = 0
  else if (Math.abs(x) < Math.abs(y) * 0.45) x = 0
  const m = Math.hypot(x, y)
  if (m < DEAD) { s.ax = s.ay = 0; return }
  const p = Math.min(1, (m - DEAD) / (1 - DEAD)), sens = app.settings.stick / 100
  s.ax += x / m * (3 + 47 * p * p) * sens * dt
  s.ay += y / m * (2 + 30 * p * p) * sens * dt
  const nx = Math.trunc(s.ax), ny = Math.trunc(s.ay)
  if (!nx && !ny) return
  s.ax -= nx; s.ay -= ny
  if (inField()) { for (let i = 0; i < Math.abs(nx); i++) step(nx > 0 ? 'right' : 'left', false); return }
  if (!usable() || !s.end) return
  const v = app.view, sel = v.state.selection.main
  const from = s.end === 'a' ? sel.anchor : sel.head
  // the column to come back to after a short or empty row, kept until something else moves the cursor
  if (s.at !== from || s.doc !== v.state.doc) s.goal = s.assoc = undefined
  let c = EditorSelection.cursor(from, s.assoc || 0, undefined, s.goal)
  if (y) {
    if (x) s.goal ??= column(v, c)
    for (let i = 0; i < Math.abs(ny); i++) {
      const n = v.moveVertically(EditorSelection.cursor(c.head, c.assoc, undefined, s.goal), ny > 0)
      // no goal means it ran out of rows, a slanted push slides along the edge then
      if (n.goalColumn === undefined) { if (!x) c = n; break }
      c = n
      s.goal = n.goalColumn
    }
    if (nx) c = slide(s, v, c, nx)
  } else {
    for (let i = 0; i < Math.abs(nx); i++) c = v.moveByChar(c, nx > 0)
    s.goal = undefined
  }
  s.assoc = c.assoc
  s.at = c.head
  s.doc = v.state.doc
  look.glide = Math.round(130 - 115 * p)
  const next = s.end === 'both' ? c : s.end === 'a' ? EditorSelection.range(c.head, sel.head) : EditorSelection.range(sel.anchor, c.head)
  if (s.end === 'both' || c.head !== (s.end === 'a' ? sel.anchor : sel.head))
    v.dispatch({ selection: next, userEvent: 'select', annotations: gliding.of(true), effects: EditorView.scrollIntoView(c.head, { y: 'nearest', yMargin: 36, xMargin: 30 }) })
  lights()
  showSpot(s, c.head)
}

const column = (v, c) => {
  const r = v.coordsAtPos(c.head, c.assoc || 1)
  return r ? r.left - v.contentDOM.getBoundingClientRect().left : undefined
}
// sideways while also going up or down: moves the column, the cursor goes as near to it as the row allows
function slide(s, v, c, n) {
  const r = v.coordsAtPos(c.head, c.assoc || 1)
  if (!r || s.goal === undefined) return c
  const box = v.contentDOM.getBoundingClientRect(), w = v.defaultCharacterWidth
  const goal = Math.max(0, Math.min(box.width, s.goal + n * w))
  const p = v.posAndSideAtCoords({ x: box.left + goal, y: (r.top + r.bottom) / 2 }, false)
  const to = EditorSelection.cursor(p.pos, p.assoc)
  // past the end of the row it only keeps the column it had, so turning back is never a wait
  s.goal = n > 0 ? Math.max(s.goal, Math.min(goal, column(v, to) ?? goal)) : goal
  return to
}

let spotTimer
function showSpot(s, pos) {
  const line = app.view.state.doc.lineAt(pos)
  tag.textContent = `${line.number}:${pos - line.from + 1}`
  const r = s.el.getBoundingClientRect()
  tag.style.top = r.top - 26 + 'px'
  tag.style.left = s.side === 'l' ? r.left + 'px' : ''
  tag.style.right = s.side === 'r' ? innerWidth - r.right + 'px' : ''
  tag.classList.add('on')
  clearTimeout(spotTimer)
}
function hideSpot() { clearTimeout(spotTimer); spotTimer = setTimeout(() => tag.classList.remove('on'), 500) }

export function selectWord(pos) {
  if (!usable() || inField()) return
  const v = app.view, at = pos ?? v.state.selection.main.head
  const w = v.state.wordAt(at) || (at > 0 && v.state.wordAt(at - 1))
  if (w) v.dispatch({ selection: EditorSelection.range(w.from, w.to), userEvent: 'select' })
}

// ---- action wheel

let clip = ''
const grab = () => {
  const v = app.view, s = v.state.selection.main
  if (!s.empty) return { text: v.state.sliceDoc(s.from, s.to), from: s.from, to: s.to }
  const l = v.state.doc.lineAt(s.head)
  return { text: l.text + '\n', from: l.from, to: Math.min(l.to + 1, v.state.doc.length), line: true }
}
export function copy(cut) {
  if (!usable()) return
  const g = grab()
  clip = g.text
  navigator.clipboard?.writeText(g.text).catch(() => {})
  if (cut) g.line ? deleteLine(app.view) : app.view.dispatch({ changes: { from: g.from, to: g.to }, userEvent: 'delete.cut', scrollIntoView: true })
  else toast(g.line ? 'copied the line' : 'copied', { ms: 900 })
}
export async function paste() {
  let text = clip
  try { text = await navigator.clipboard.readText() || clip } catch (e) {}
  if (!text) return toast('nothing to paste')
  text = text.replace(/\r\n?/g, '\n')
  if (inField()) return type(text.replace(/\n/g, ' '))
  if (!usable()) return
  const v = app.view
  v.dispatch(v.state.replaceSelection(text), { userEvent: 'input.paste', scrollIntoView: true })
}
export function selectLine() {
  if (!usable()) return
  const v = app.view, s = v.state.selection.main, d = v.state.doc
  v.dispatch({ selection: EditorSelection.range(d.lineAt(s.from).from, Math.min(d.lineAt(s.to).to + 1, d.length)), userEvent: 'select' })
}
const open = '([{', close = ')]}'
export function selectBlock() {
  if (!usable()) return
  const v = app.view, s = v.state.selection.main, first = v.state.doc.lineAt(s.from)
  let hit = null
  for (let n = syntaxTree(v.state).resolveInner(s.from, 1); n; n = n.parent) {
    if (n.from > s.from || n.to < s.to || (n.from === s.from && n.to === s.to) || !n.parent) continue
    if (v.state.doc.lineAt(n.from).number !== v.state.doc.lineAt(n.to).number) { hit = n; break }
  }
  if (!hit) {
    // no tree for this language: walk out to the nearest open bracket
    const t = v.state.doc.toString()
    let d = 0, a = -1
    for (let i = s.from - 1; i >= 0; i--) { if (close.includes(t[i])) d++; else if (open.includes(t[i]) && d-- === 0) { a = i; break } }
    if (a >= 0) {
      d = 0
      for (let i = a; i < t.length; i++) { if (open.includes(t[i])) d++; else if (close.includes(t[i]) && --d === 0) { hit = { from: a, to: i + 1 }; break } }
    }
  }
  if (!hit) return toast('no block here')
  v.dispatch({ selection: EditorSelection.range(hit.from, hit.to), userEvent: 'select' })
}
export function duplicate() {
  if (!usable()) return
  const v = app.view, s = v.state.selection.main
  if (s.empty) return copyLineDown(v)
  const t = v.state.sliceDoc(s.from, s.to)
  v.dispatch({ changes: { from: s.to, insert: t }, selection: EditorSelection.range(s.to, s.to + t.length), userEvent: 'input.copyline', scrollIntoView: true })
}
let find = () => {}
export const setFind = f => { find = f }
const ACTIONS = [
  ['copy', 'copy', () => copy()], ['cut', 'cut', () => copy(true)], ['paste', 'paste', paste], ['line', 'select line', selectLine],
  ['block', 'select block', selectBlock], ['dup', 'duplicate', duplicate], ['comment', 'comment out', () => toggleComment(app.view)], ['search', 'find', () => find()]
]
const NS = 'http://www.w3.org/2000/svg'
const sv = (t, a) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); return e }
const at = (r, deg) => [Math.cos(deg * Math.PI / 180) * r, -Math.sin(deg * Math.PI / 180) * r]
function openWheel(s) {
  const W = WHEEL_OUT + 6, r = s.el.getBoundingClientRect()
  // the circle slides in from the edge so the whole half fits, the thumb's direction still picks
  const cx = Math.max(W, Math.min(innerWidth - W, r.left + r.width / 2)), cy = r.top + r.height / 2
  const svg = sv('svg', { class: 'wheel', viewBox: `${-W} ${-W} ${W * 2} ${W + 40}`, width: W * 2, height: W + 40 })
  const name = sv('text', { x: 0, y: -8, 'text-anchor': 'middle' })
  s.slices = ACTIONS.map(([ic, label], i) => {
    const a = 180 - i * 22.5, b = a - 22.5, g = sv('g', { class: 'slice' })
    const [x1, y1] = at(WHEEL_OUT, a), [x2, y2] = at(WHEEL_OUT, b), [x3, y3] = at(WHEEL_IN, b), [x4, y4] = at(WHEEL_IN, a), [ix, iy] = at(92, (a + b) / 2)
    g.append(sv('path', { class: 'sl', d: `M${x1} ${y1}A${WHEEL_OUT} ${WHEEL_OUT} 0 0 1 ${x2} ${y2}L${x3} ${y3}A${WHEEL_IN} ${WHEEL_IN} 0 0 0 ${x4} ${y4}Z` }),
      sv('path', { class: 'si', d: iconPath(ic), transform: `translate(${ix - 9} ${iy - 9}) scale(1.125)` }))
    svg.append(g)
    return g
  })
  svg.append(name)
  svg.style.left = cx - W + 'px'
  svg.style.top = cy - W + 'px'
  document.body.append(svg)
  s.wheel = { svg, name, pick: -1 }
}
function aim(s, dx, dy) {
  const d = Math.hypot(dx, dy)
  let deg = Math.atan2(-dy, dx) * 180 / Math.PI
  // a little below flat still counts as the end slices
  if (deg < 0) deg = deg > -25 ? 0 : deg < -155 ? 180 : -1
  const i = d < 20 || deg < 0 ? -1 : Math.min(7, Math.floor((180 - deg) / 22.5))
  if (i === s.wheel.pick) return
  s.slices[s.wheel.pick]?.classList.remove('on')
  s.slices[i]?.classList.add('on')
  s.wheel.pick = i
  s.wheel.name.textContent = i < 0 ? '' : ACTIONS[i][1]
}
function closeWheel(s, go) {
  const i = s.wheel.pick
  s.wheel.svg.remove()
  s.wheel = null
  if (go && i >= 0 && usable()) ACTIONS[i][2]()
}
