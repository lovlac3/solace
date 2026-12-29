// the sticks can leave the text: past the end of a line and below the last one.
// the real cursor waits at the nearest text, this holds how far out each end is. nothing goes in the file until something is typed there
import { EditorState, EditorSelection, StateEffect, StateField, countColumn } from '@codemirror/state'
import { indentUnit } from '@codemirror/language'

const FLAT = { over: 0, down: 0 }
const flat = c => !c.over && !c.down
export const setFree = StateEffect.define()
export const free = StateField.define({
  create: () => null,
  update(v, tr) {
    for (const e of tr.effects) if (e.is(setFree)) return e.value
    return tr.docChanged || tr.selection ? null : v
  }
})
const pack = (a, h) => flat(a) && flat(h) ? null : { a: { over: a.over, down: a.down }, h: { over: h.over, down: h.down } }
const diff = (a, b) => a.pos - b.pos || a.down - b.down || a.over - b.over

// both ends of the selection with how far out they are. one means it's a single cursor
export function ends(state) {
  const s = state.selection.main, f = state.field(free, false)
  const a = { pos: s.anchor, ...f ? f.a : FLAT }, h = { pos: s.head, ...f ? f.h : FLAT }, d = diff(a, h)
  return { a, h, from: d > 0 ? h : a, to: d > 0 ? a : h, one: !d }
}
export const same = (a, b) => !!a && !!b && !diff(a, b)
export const spread = (a, h) => ({
  selection: same(a, h) ? EditorSelection.cursor(h.pos, h.assoc || 0) : EditorSelection.range(a.pos, h.pos),
  effects: setFree.of(pack(a, h))
})

// ---- typing out there fills the gap, in the same step for undo

export function gap(state, c) {
  const text = c.down ? '' : state.doc.lineAt(c.pos).text, size = state.tabSize
  let out = '\n'.repeat(c.down), col = countColumn(text, size)
  const to = col + c.over
  // a file indented with tabs gets tabs, but only in front of the text
  if (state.facet(indentUnit)[0] === '\t' && !/\S/.test(text)) for (let n; (n = col + size - col % size) <= to; col = n) out += '\t'
  return out + ' '.repeat(to - col)
}
export const fillGap = EditorState.transactionFilter.of(tr => {
  if (!tr.docChanged || !tr.startState.field(free, false) || !['input.type', 'input.paste', 'input.complete'].some(e => tr.isUserEvent(e))) return tr
  const { from } = ends(tr.startState), insert = gap(tr.startState, from)
  let here = false
  tr.changes.iterChanges((a, b, c, d, text) => { if (a === from.pos && text.length) here = true })
  return insert && here ? [{ changes: { from: from.pos, insert } }, tr] : tr
})
export function freeEnter(v) {
  const { one, h } = ends(v.state), end = v.state.doc.length
  if (!one || !h.down) return false
  v.dispatch({ changes: { from: end, insert: '\n'.repeat(h.down + 1) }, selection: { anchor: end + h.down + 1 }, userEvent: 'input', scrollIntoView: true })
  return true
}
// nothing to delete out there, so it steps back until it's at the text
export function freeBack(v, all) {
  const { one, h } = ends(v.state)
  if (!one || flat(h)) return false
  const c = { ...h, ...all ? FLAT : h.over ? { over: h.over - 1 } : { down: h.down - 1 } }
  v.dispatch({ ...spread(c, c), userEvent: 'select' })
  reveal(v, c)
  return true
}

// ---- where things are. x counts from the left of the content, like codemirror's goalColumn

const rect = (v, c) => v.coordsAtPos(c.pos, c.assoc || 1)
const boxOf = v => v.contentDOM.getBoundingClientRect()
const clamp = (n, a, b) => Math.max(a, Math.min(b, n))
const zero = v => {
  const r = v.coordsAtPos(v.state.doc.lineAt(v.state.doc.length).from, 1)
  return r ? r.left - boxOf(v).left : 4
}
export const maxX = v => boxOf(v).width - 6 - v.defaultCharacterWidth
export function xOf(v, c) {
  const w = c.over * v.defaultCharacterWidth
  if (c.down) return zero(v) + w
  const r = rect(v, c)
  return r ? r.left - boxOf(v).left + w : undefined
}
const colsFrom = (v, x, to) => clamp(Math.round((to - x) / v.defaultCharacterWidth), 0, Math.max(0, Math.floor((maxX(v) - x) / v.defaultCharacterWidth + 0.01)))
function deepest(v) {
  const r = v.coordsAtPos(v.state.doc.length, 1)
  return r ? Math.max(0, Math.floor((boxOf(v).bottom - r.bottom) / v.defaultLineHeight)) : 0
}

// the spot on c's row that's closest to x, always on a letter edge
export function settle(v, c, x) {
  if (c.down) return { ...c, over: colsFrom(v, zero(v), x) }
  const r = rect(v, c)
  if (!r) return c
  const p = v.posAndSideAtCoords({ x: boxOf(v).left + x, y: (r.top + r.bottom) / 2 }, false), out = { pos: p.pos, assoc: p.assoc, ...FLAT }
  if (p.pos === v.state.doc.lineAt(p.pos).to) out.over = colsFrom(v, xOf(v, out), x)
  return out
}
export function byRow(v, c, n, x) {
  const fwd = n > 0
  for (let i = Math.abs(n); i--;) {
    if (c.down) {
      const down = Math.min(deepest(v), c.down + (fwd ? 1 : -1))
      c = down > 0 ? { ...c, down } : { pos: v.state.doc.length, assoc: -1, ...FLAT }
      continue
    }
    const m = v.moveVertically(EditorSelection.cursor(c.pos, c.assoc, undefined, x), fwd), to = { pos: m.head, assoc: m.assoc, ...FLAT }
    const a = rect(v, c), b = rect(v, to)
    if (!a || !b) { c = to; break }
    if (fwd ? b.top > a.top + 2 : b.top < a.top - 2) c = to
    else if (fwd && deepest(v)) c = { pos: v.state.doc.length, assoc: -1, over: 0, down: 1 }
    else break
  }
  return settle(v, c, x)
}
// sideways it stays on its line. a wrapped line is still one line, so it goes on through those rows
export function byCol(v, c, n) {
  const fwd = n > 0
  for (let i = Math.abs(n); i--;) {
    const line = v.state.doc.lineAt(c.pos)
    if (c.down || c.over || (fwd && c.pos === line.to)) {
      const start = c.down ? zero(v) : xOf(v, { ...c, over: 0 })
      if (start === undefined) break
      c = { ...c, over: clamp(c.over + (fwd ? 1 : -1), 0, colsFrom(v, start, Infinity)) }
    } else if (fwd || c.pos > line.from) {
      const m = v.moveByChar(EditorSelection.cursor(c.pos, c.assoc), fwd)
      c = { pos: m.head, assoc: m.assoc, ...FLAT }
    }
  }
  return c
}

// codemirror only scrolls to text
export function reveal(v, c, yMargin = 36, xMargin = 30) {
  const r = rect(v, c), x = xOf(v, c)
  if (!r || x === undefined) return
  const sc = v.scrollDOM, b = sc.getBoundingClientRect(), dy = c.down * v.defaultLineHeight, cx = boxOf(v).left + x
  const left = b.left + (v.dom.querySelector('.cm-gutters')?.offsetWidth || 0) + xMargin
  if (r.top + dy < b.top + yMargin) sc.scrollTop += r.top + dy - b.top - yMargin
  else if (r.bottom + dy > b.bottom - yMargin) sc.scrollTop += r.bottom + dy - b.bottom + yMargin
  if (cx < left) sc.scrollLeft += cx - left
  else if (cx > b.right - xMargin) sc.scrollLeft += cx - b.right + xMargin
}

// ---- arrows only follow the text, so from out there they go back to it

export function backToText(v, way) {
  const { one, h } = ends(v.state)
  if (!one || flat(h)) return null
  if (way === 'left' || (h.down && way !== 'up')) return EditorSelection.cursor(h.pos, -1)
  if (way === 'right') return v.moveByChar(EditorSelection.cursor(h.pos), true)
  const x = xOf(v, h)
  if (!h.down) return v.moveVertically(EditorSelection.cursor(h.pos, -1, undefined, x), way === 'down')
  const c = settle(v, { pos: h.pos, assoc: -1, ...FLAT }, x)
  return EditorSelection.cursor(c.pos, c.assoc, undefined, x)
}
const arrow = way => v => {
  const r = backToText(v, way)
  if (r) v.dispatch({ selection: r, scrollIntoView: true, userEvent: 'select' })
  return !!r
}
export const freeKeys = [
  { key: 'Enter', run: freeEnter }, { key: 'Backspace', run: v => freeBack(v) },
  ...['Left', 'Right', 'Up', 'Down'].map(k => ({ key: 'Arrow' + k, run: arrow(k.toLowerCase()) }))
]
