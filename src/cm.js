import { EditorState, EditorSelection, Compartment, StateEffect, StateField, countColumn } from '@codemirror/state'
import { EditorView, keymap, lineNumbers, highlightActiveLineGutter, layer, RectangleMarker, Decoration, ViewPlugin, WidgetType, showTooltip } from '@codemirror/view'
import { history, historyKeymap, defaultKeymap, indentWithTab } from '@codemirror/commands'
import { bracketMatching, indentOnInput, syntaxHighlighting, HighlightStyle, indentUnit, getIndentUnit, syntaxTree } from '@codemirror/language'
import { closeBrackets, closeBracketsKeymap, autocompletion, completionKeymap, acceptCompletion } from '@codemirror/autocomplete'
import { tags as t } from '@lezer/highlight'
import { javascript, jsxLanguage, tsxLanguage, typescriptLanguage, javascriptLanguage } from '@codemirror/lang-javascript'
import { html } from '@codemirror/lang-html'
import { css, cssLanguage } from '@codemirror/lang-css'
import { json } from '@codemirror/lang-json'
import { python } from '@codemirror/lang-python'
import { cpp } from '@codemirror/lang-cpp'
import { markdown } from '@codemirror/lang-markdown'
import { rust } from '@codemirror/lang-rust'
import { xml } from '@codemirror/lang-xml'
import { StreamLanguage } from '@codemirror/language'
import { shell } from '@codemirror/legacy-modes/mode/shell'
import { lua } from './lua.js'
import { ext } from './ui.js'
import { free, ends, setFree, fillGap, freeKeys } from './free.js'
export { free, ends, setFree }

export const LANGS = {
  js: ['javascript', () => javascript({ jsx: true })], ts: ['typescript', () => javascript({ typescript: true })], tsx: ['tsx', () => javascript({ jsx: true, typescript: true })],
  html: ['html', () => html()], css: ['css', () => css()], json: ['json', () => json()], python: ['python', () => python()], lua: ['lua / luau', () => lua],
  c: ['c / c++', () => cpp()], rust: ['rust', () => rust()], markdown: ['markdown', () => markdown()], xml: ['xml / svg', () => xml()],
  shell: ['shell', () => StreamLanguage.define(shell)], text: ['plain text', () => []]
}
const byExt = {
  js: 'js', mjs: 'js', cjs: 'js', jsx: 'js', ts: 'ts', tsx: 'tsx', html: 'html', htm: 'html', css: 'css', json: 'json', py: 'python', lua: 'lua', luau: 'lua',
  c: 'c', h: 'c', cpp: 'c', hpp: 'c', cc: 'c', ino: 'c', rs: 'rust', md: 'markdown', xml: 'xml', svg: 'xml', sh: 'shell'
}
export const langOf = path => byExt[ext(path)] || 'text'

export const GIANT = 5000
export function isGiant(text) {
  for (let i = 0; i < text.length;) {
    let n = text.indexOf('\n', i)
    if (n < 0) n = text.length
    if (n - i > GIANT) return true
    i = n + 1
  }
  return false
}

const hl = HighlightStyle.define([
  { tag: [t.keyword, t.modifier, t.controlKeyword, t.operatorKeyword, t.definitionKeyword, t.moduleKeyword], color: 'var(--kw)' },
  { tag: [t.string, t.special(t.string), t.character, t.attributeValue], color: 'var(--str)' },
  { tag: [t.regexp, t.escape], color: 'var(--esc)' },
  { tag: [t.number, t.bool, t.null, t.atom, t.unit, t.color], color: 'var(--num)' },
  { tag: [t.comment, t.meta, t.processingInstruction], color: 'var(--com)' },
  { tag: [t.function(t.variableName), t.function(t.propertyName), t.function(t.definition(t.variableName)), t.attributeName, t.labelName], color: 'var(--fn)' },
  { tag: [t.typeName, t.className, t.namespace, t.self, t.standard(t.variableName), t.standard(t.typeName)], color: 'var(--type)' },
  { tag: [t.tagName, t.angleBracket], color: 'var(--tag)' },
  { tag: [t.operator, t.arithmeticOperator, t.logicOperator, t.compareOperator, t.definitionOperator, t.updateOperator], color: 'var(--op)' },
  { tag: t.propertyName, color: 'var(--prop)' },
  { tag: t.definition(t.propertyName), color: 'var(--prop)' },
  { tag: t.heading, color: 'var(--kw)', fontWeight: '700' },
  { tag: t.link, color: 'var(--type)' },
  { tag: t.strong, fontWeight: '700' }, { tag: t.emphasis, fontStyle: 'italic' },
  { tag: t.invalid, color: 'var(--red)' }
])

// ---- cursors and selection, drawn here instead of by android

export const look = { glide: 0, l: 0, r: 0 }
export const redraw = StateEffect.define()

class Cur {
  constructor(cls, x, y, h, ms) { Object.assign(this, { cls, x, y, h, ms }) }
  eq(o) { return o.cls === this.cls && o.x === this.x && o.y === this.y && o.h === this.h }
  draw() {
    const e = document.createElement('div')
    this.set(e, 0)
    return e
  }
  set(e, ms) {
    e.className = this.cls
    e.style.transitionDuration = ms + 'ms'
    e.style.transform = `translate(${this.x}px,${this.y}px)`
    e.style.height = this.h + 'px'
  }
  update(e, old) {
    const dx = Math.abs(this.x - old.x), dy = Math.abs(this.y - old.y)
    const jump = dy > this.h * 2.5 || dx > 160 || (dy > 2 && dx > 60)
    this.set(e, jump ? 0 : this.ms)
    return true
  }
}
const glow = v => 'cur' + (v === 2 ? ' g2' : v === 1 ? ' g1' : '')
const spotAt = (view, pos, assoc) => RectangleMarker.forRange(view, 'x', EditorSelection.cursor(pos, assoc)).slice(0, 1)
function cursorAt(view, c, assoc, cls, ms) {
  const w = c.over * view.defaultCharacterWidth, start = c.down ? spotAt(view, view.state.doc.lineAt(c.pos).from, 1)[0] : null
  return spotAt(view, c.pos, assoc).map(m => new Cur(cls, (start || m).left + w, m.top + c.down * view.defaultLineHeight, m.height, ms))
}
const moved = u => u.docChanged || u.selectionSet || u.viewportChanged || u.geometryChanged || u.transactions.some(tr => tr.effects.some(e => e.is(redraw)))
const cursors = layer({
  above: true, class: 'cm-curs',
  update: u => { if (u.docChanged && !u.transactions.some(tr => tr.annotation(gliding))) look.glide = 0; return moved(u) },
  markers(view) {
    const { from, to, one } = ends(view.state)
    if (one) return cursorAt(view, to, view.state.selection.main.assoc, glow(Math.max(look.l, look.r)), look.glide)
    return [...cursorAt(view, from, 1, glow(look.l), look.glide), ...cursorAt(view, to, -1, glow(look.r), look.glide)]
  }
})
import { Annotation } from '@codemirror/state'
const gliding = Annotation.define()
const selection = layer({
  above: false, class: 'cm-sels', update: moved,
  markers: view => view.state.selection.main.empty ? [] : RectangleMarker.forRange(view, 'sel', view.state.selection.main)
})

// ---- spaces, line ends and indent lines, drawn as plain backgrounds so scrolling stays native

const HANG = 2
// how deep a line is in columns. an empty one goes by the code around it
export function depthOf(state, line) {
  const own = l => l.length ? countColumn(/^[ \t]*/.exec(l.text)[0], state.tabSize) : -1, w = own(line)
  if (w >= 0) return w
  const look = d => {
    for (let i = line.number + d, k = 0; i > 0 && i <= state.doc.lines && k < 50; i += d, k++) { const n = own(state.doc.line(i)); if (n >= 0) return n }
    return 0
  }
  const up = look(-1), down = look(1)
  return down > up ? Math.min(down, up + getIndentUnit(state)) : down
}
const kinds = new Map()
function lineLook(state, line, wide) {
  const w = depthOf(state, line), n = Math.max(0, Math.ceil(w / getIndentUnit(state)) - 1), end = cfg.marks && line.number < state.doc.lines
  // only lines that can wrap hang. tabs need it to be whole tabs or they'd move
  const size = state.tabSize, tabs = line.length < GIANT && line.text.includes('\t')
  let hang = cfg.wrap && line.length > 15 ? w + HANG : 0
  if (hang && tabs) hang = Math.ceil(hang / size) * size
  // too deep to line up on a narrow screen, so it stops halfway and the lines stay off the wrapped rows
  const max = Math.floor(wide * 0.6), deep = hang > max
  if (deep) hang = tabs ? Math.floor(max / size) * size : max
  const key = [w, n, end, hang, deep, !line.length, tabs].join()
  let d = kinds.get(key)
  if (!d) kinds.set(key, d = !n && !end && !hang ? null : Decoration.line({
    class: [n && 'ig', end && (line.length ? 'nl' : 'nl nl0'), hang && 'hang', hang && w && !deep && 'in', deep && 'deep'].filter(Boolean).join(' '), attributes: { style: `--n:${n};--w:${w};--h:${hang}` }
  }))
  return d
}
const space = Decoration.mark({ class: 'ws' }), tabMark = Decoration.mark({ class: 'wt' }), tabLead = Decoration.mark({ class: 'wt lead' })
const indents = ViewPlugin.fromClass(class {
  constructor(v) { this.decorations = this.build(v) }
  update(u) { if (u.docChanged || u.viewportChanged || this.wide !== this.cols(u.view) || u.transactions.some(tr => tr.reconfigured)) this.decorations = this.build(u.view) }
  cols(view) { return Math.floor((innerWidth - 40) / view.defaultCharacterWidth) }
  build(view) {
    const { state } = view, out = [], wide = this.wide = this.cols(view)
    let last = -1
    for (const { from, to } of view.visibleRanges) for (let p = from; p <= to;) {
      const line = state.doc.lineAt(p), d = line.from !== last && lineLook(state, line, wide)
      last = line.from
      if (d) out.push(d.range(line.from))
      const a = Math.max(line.from, from), text = line.text.slice(a - line.from, Math.min(line.to, to) - line.from), lead = a === line.from ? /^[ \t]*/.exec(text)[0].length : 0
      if (cfg.marks || lead) for (const m of text.matchAll(/ +|\t/g)) {
        const tab = m[0] === '\t', first = m.index < lead
        if (cfg.marks || (tab && first)) out.push((tab ? first ? tabLead : tabMark : space).range(a + m.index, a + m.index + m[0].length))
      }
      p = line.to + 1
    }
    return Decoration.set(out)
  }
}, { decorations: v => v.decorations })

// ---- search matches in view

export const setQuery = StateEffect.define()
const query = StateField.define({
  create: () => null,
  update(v, tr) { for (const e of tr.effects) if (e.is(setQuery)) v = e.value; return v }
})
const hit = Decoration.mark({ class: 'hit' })
const matches = ViewPlugin.fromClass(class {
  constructor(v) { this.decorations = this.build(v) }
  update(u) { if (u.docChanged || u.viewportChanged || u.startState.field(query) !== u.state.field(query)) this.decorations = this.build(u.view) }
  build(view) {
    const re = view.state.field(query), out = []
    if (re) for (const { from, to } of view.visibleRanges) {
      const a = Math.max(0, from - 200), s = view.state.sliceDoc(a, Math.min(view.state.doc.length, to + 200))
      re.lastIndex = 0
      let m, n = 0
      while ((m = re.exec(s)) && n++ < 2000) {
        if (!m[0]) { re.lastIndex++; continue }
        const f = a + m.index
        if (f + m[0].length > from && f < to && (!out.length || out[out.length - 1].to <= f)) out.push(hit.range(f, f + m[0].length))
      }
    }
    return Decoration.set(out)
  }
}, { decorations: v => v.decorations })

// ---- problems: {from, to, msg, kind: 'error' | 'warn', add?}

export const setProblems = StateEffect.define()
class Ghost extends WidgetType {
  constructor(s) { super(); this.s = s }
  eq(o) { return o.s === this.s }
  toDOM() { const e = document.createElement('span'); e.className = 'ghost'; e.textContent = this.s; return e }
}
export const problems = StateField.define({
  create: () => ({ list: [], deco: Decoration.none }),
  update(v, tr) {
    if (tr.docChanged) v = {
      list: v.list.map(p => ({ ...p, from: tr.changes.mapPos(p.from, 1), to: tr.changes.mapPos(p.to, -1) })).filter(p => p.to >= p.from),
      deco: v.deco.map(tr.changes)
    }
    for (const e of tr.effects) if (e.is(setProblems)) {
      const len = tr.newDoc.length, d = []
      for (const p of e.value) {
        let from = Math.min(p.from, len), to = Math.min(Math.max(p.to, from), len)
        if (from === to && from > 0) from--
        if (to > from) d.push(Decoration.mark({ class: p.kind === 'warn' ? 'bad warn' : 'bad' }).range(from, to))
        if (p.add) d.push(Decoration.widget({ widget: new Ghost(p.add), side: 1 }).range(to))
      }
      v = { list: e.value, deco: Decoration.set(d, true) }
    }
    return v
  },
  provide: f => [
    EditorView.decorations.from(f, v => v.deco),
    showTooltip.compute([f, 'selection'], s => {
      const { head, empty } = s.selection.main
      const p = empty && s.field(f).list.find(p => head >= p.from && head <= Math.max(p.to, p.from + 1))
      return p ? { pos: p.from, above: true, create: () => { const dom = document.createElement('div'); dom.className = 'tip ' + p.kind; dom.textContent = p.msg; return { dom } } } : null
    })
  ]
})

// ---- suggestions come from the project's own words

let projectTexts = () => []
export const setWordSource = f => { projectTexts = f }
const wordCache = new Map()
function wordsIn(path, text) {
  const c = wordCache.get(path)
  if (c && c.text === text) return c.words
  const words = new Set()
  if (text.length < 1e6 && !isGiant(text)) for (const m of text.matchAll(/[A-Za-z_$][\w$]{2,40}/g)) words.add(m[0])
  wordCache.set(path, { text, words })
  return words
}
let docWords = { at: 0, doc: null, words: new Set() }
function wordSource(cx) {
  const w = cx.matchBefore(/[A-Za-z_$][\w$]*/)
  if (!w || (w.to - w.from < 2 && !cx.explicit)) return null
  if (docWords.doc !== cx.state.doc && Date.now() - docWords.at > 800 && cx.state.doc.length < 1e6)
    docWords = { at: Date.now(), doc: cx.state.doc, words: new Set([...cx.state.doc.toString().matchAll(/[A-Za-z_$][\w$]{2,40}/g)].filter(m => m.index !== w.from).map(m => m[0])) }
  const all = new Set(docWords.words)
  for (const [p, text] of projectTexts(cx.state.facet(fileName))) for (const x of wordsIn(p, text)) all.add(x)
  const c = w.text[0].toLowerCase(), options = []
  for (const x of all) if (x[0].toLowerCase() === c && x !== w.text) options.push({ label: x })
  return options.length ? { from: w.from, options, validFor: /^[\w$]*$/ } : null
}
import { Facet } from '@codemirror/state'
export const fileName = Facet.define({ combine: v => v[0] || '' })

const C = { wrap: new Compartment, edit: new Compartment, lang: new Compartment, tab: new Compartment }
let cfg = { wrap: true, marks: true, tab: 2, system: false, onUpdate() {}, onLine() {} }
export const configure = o => Object.assign(cfg, o)

const parts = {
  wrap: () => cfg.wrap ? EditorView.lineWrapping : [],
  // not editable means android never offers its own keyboard or handles
  edit: () => EditorView.editable.of(cfg.system)
}
const indent = i => [indentUnit.of(i.unit), EditorState.tabSize.of(i.size), EditorView.contentAttributes.of({ style: `--in:${i.size}` })]
export const reconf = () => Object.keys(parts).map(k => C[k].reconfigure(parts[k]()))
export const setLang = (view, id) => view.dispatch({ effects: C.lang.reconfigure(LANGS[id][1]()) })
export const setIndent = (view, i) => view.dispatch({ effects: C.tab.reconfigure(indent(i)) })

export function guessIndent(text) {
  const n = { '\t': 0, 2: 0, 4: 0 }
  let last = 0, seen = 0
  for (const m of text.slice(0, 40000).matchAll(/^([ \t]*)\S/gm)) {
    if (m[1][0] === '\t') n['\t']++
    else {
      const d = m[1].length - last
      if (d === 2) n[2]++; else if (d === 4) n[4]++
      last = m[1].length
    }
    if (++seen > 800) break
  }
  if (n['\t'] > n[2] + n[4]) return { unit: '\t', size: cfg.tab === 2 ? 4 : cfg.tab }
  const s = n[2] || n[4] ? (n[4] > n[2] ? 4 : 2) : cfg.tab
  return { unit: ' '.repeat(s), size: s }
}

const attrs = EditorView.contentAttributes.of({ inputmode: 'text', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', 'aria-label': 'code' })

export function makeState(path, text, lang, sel) {
  const giant = isGiant(text)
  return EditorState.create({
    doc: text,
    selection: sel ? { anchor: Math.min(sel[0], text.length), head: Math.min(sel[1], text.length) } : undefined,
    extensions: [
      fileName.of(path),
      lineNumbers({ domEventHandlers: { click: (v, line) => { cfg.onLine(v.state.doc.lineAt(line.from).number); return true } } }),
      highlightActiveLineGutter(),
      history(), indentOnInput(), bracketMatching(), closeBrackets(),
      autocompletion({ closeOnBlur: false, icons: false, maxRenderedOptions: 40, aboveCursor: false }),
      EditorState.languageData.of(() => [{ autocomplete: wordSource }]),
      syntaxHighlighting(hl), free, fillGap, selection, cursors, indents, query, matches, problems, attrs,
      C.lang.of(giant ? [] : LANGS[lang || langOf(path)][1]()),
      C.wrap.of(parts.wrap()), C.edit.of(parts.edit()), C.tab.of(indent(guessIndent(text))),
      keymap.of([{ key: 'Tab', run: acceptCompletion }, ...freeKeys, ...closeBracketsKeymap, ...cfg.keys || [], ...defaultKeymap, ...historyKeymap, ...completionKeymap.filter(k => k.key !== 'Enter'), indentWithTab]),
      EditorView.updateListener.of(u => cfg.onUpdate(u))
    ]
  })
}

// which symbol row fits where the cursor is, so <script> in html gets js keys
export function langAt(state, path, forced) {
  const id = forced || langOf(path)
  const pos = state.selection.main.head
  if (id === 'html' && syntaxTree(state).length >= pos) {
    if ([javascriptLanguage, jsxLanguage, typescriptLanguage, tsxLanguage].some(l => l.isActiveAt(state, pos, -1))) return 'js'
    if (cssLanguage.isActiveAt(state, pos, -1)) return 'css'
  }
  return id
}
export { gliding, syntaxTree, indentUnit }
import { isolateHistory } from '@codemirror/commands'
import { ensureSyntaxTree } from '@codemirror/language'
export const oneStep = isolateHistory.of('full')
export const toCenter = pos => EditorView.scrollIntoView(pos, { y: 'center' })
export const parseAll = state => ensureSyntaxTree(state, state.doc.length, 1500)
