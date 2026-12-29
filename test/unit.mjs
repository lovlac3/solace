// the parts that are only logic. node test/unit.mjs
import { build } from 'esbuild'
import { inline } from '../inline.mjs'
import assert from 'assert'
import { zipSync } from 'fflate'
import { fileURLToPath } from 'url'

const root = process.env.ROOT || fileURLToPath(new URL('..', import.meta.url))
const src = `export * from './src/lint.js'; export { fuzzy } from './src/quick.js'; export { buildRe, putIn } from './src/find.js'; export { readZip, makeZip, decode, mime } from './src/store.js'
export { app, newPath, clash } from './src/app.js'; export { resolve, moduleText, build, guardLoops } from './src/preview.js'; export { isGiant, guessIndent, langOf, GIANT } from './src/cm.js'; export { lua } from './src/lua.js'
export { ago, base, dir, ext } from './src/ui.js'; export * from './src/sizes.js'; export { symbolsFor } from './src/keys.js'; export * from './src/free.js'; export { guideCount } from './src/cm.js'; export { EditorState } from '@codemirror/state'; export { history, undo } from '@codemirror/commands'; export { getIndentation, ensureSyntaxTree, indentUnit } from '@codemirror/language'`
const out = await build({ stdin: { contents: src, resolveDir: root }, bundle: true, format: 'esm', write: false, plugins: [inline], define: { __TEST__: 'false', __ONEFILE__: 'false' }, logLevel: 'silent' })
globalThis.location = { pathname: '/' }
const m = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'))
const eq = (a, b, n) => assert.deepStrictEqual(a, b, n), ok = assert.ok
const at = (s, l, p) => m.check(s, l, p).map(e => [s.slice(e.from, e.to), e.from, e.kind, e.msg])
const msgs = (s, l, p) => m.check(s, l, p).map(e => e.msg)
let n = 0
const t = (name, f) => { try { f(); n++ } catch (e) { console.log('FAIL ' + name + '\n' + (e.stack || e).toString().split('\n').slice(0, 12).join('\n')); process.exitCode = 1; if (process.env.FAST) process.exit(1) } }

t('one global size, titles never the small ones, separate sizes ride along', () => {
  const s = m.app.settings, was = { text: s.text, sizes: s.sizes }
  s.sizes = {}; s.text = 13; for (const k in m.PARTS) eq(m.size(k), m.PARTS[k][1], k)
  let last = {}
  for (s.text = m.LOW; s.text <= m.HIGH; s.text++) for (const k in m.PARTS) {
    ok(m.size('title') >= m.size('ui') && m.size('title') >= m.size('files') && m.size('title') >= m.size('menu'), s.text + ' title'); ok(m.size('hint') < m.size('key')); ok(m.size(k) >= (last[k] || 0), k); last[k] = m.size(k)
  }
  s.text = 8; eq([m.size('code'), m.size('title')], [8, 10])
  m.nudge('title', -1); eq(m.size('title'), 9); s.text = 13; eq(m.size('title'), 12); m.nudge('title', 1); eq(s.sizes, {})
  for (const k in m.PARTS) { for (let i = 0; i < 50; i++) m.nudge(k, -1); eq(m.size(k), m.least(k)); m.nudge(k, 1); eq(m.size(k), m.least(k) + 1); for (let i = 0; i < 50; i++) m.nudge(k, 1); eq(m.size(k), m.most(k)) }
  Object.assign(s, was)
  const old = { uiSize: 15, font: 10 }; m.oldSizes(old); eq([old.sizes.tabs, old.sizes.title, old.sizes.code, old.sizes.key, old.uiSize, old.font], [2, 2, -3, undefined, undefined, undefined])
  const now = { text: 9, sizes: { ui: 1 } }; m.oldSizes(now); eq(now, { text: 9, sizes: { ui: 1 } })
})

const freeState = (doc, c, unit = '  ') => {
  const s = m.EditorState.create({ doc, extensions: [m.free, m.fillGap, m.history(), m.indentUnit.of(unit), m.EditorState.tabSize.of(unit === '\t' ? 4 : unit.length)] })
  return s.update(m.spread(c, c)).state
}
const put = (s, text, userEvent = 'input.type') => s.update(s.replaceSelection(text), { userEvent }).state
t('typing out in the open fills up to the cursor, as one undo', () => {
  const run = (doc, c, unit, text = 'x') => { const s = put(freeState(doc, c, unit), text); return [s.doc.toString(), s.selection.main.head, s.field(m.free)] }
  eq(run('ab\ncd', { pos: 2, over: 3, down: 0 }), ['ab   x\ncd', 6, null]); eq(run('', { pos: 0, over: 2, down: 0 }), ['  x', 3, null])
  eq(run('ab', { pos: 2, over: 2, down: 2 }), ['ab\n\n  x', 7, null]); eq(run('ab', { pos: 2, over: 0, down: 1 }, '  ', 'q\nr'), ['ab\nq\nr', 6, null]); eq(run('ab', { pos: 2, over: 0, down: 0 }), ['abx', 3, null])
  eq(run('\ta\n\t\n', { pos: 4, over: 6, down: 0 }, '\t')[0], '\ta\n\t\t  x\n'); eq(run('\ta', { pos: 2, over: 5, down: 0 }, '\t')[0], '\ta     x'); eq(run('a', { pos: 1, over: 9, down: 1 }, '\t')[0], 'a\n\t\t x')
  let s = put(put(freeState('ab', { pos: 2, over: 4, down: 1 }), 'h'), 'i'); eq(s.doc.toString(), 'ab\n    hi'); m.undo({ state: s, dispatch: tr => { s = tr.state } }); eq(s.doc.toString(), 'ab')
  s = freeState('ab', { pos: 2, over: 4, down: 0 }); eq(s.update({ changes: { from: 0, insert: 'z' } }).state.doc.toString(), 'zab'); eq(s.update({ changes: { from: 0, insert: 'z' }, userEvent: 'input.type' }).state.doc.toString(), 'zab'); eq(s.update({ changes: { from: 1, to: 2 }, userEvent: 'delete.backward' }).state.doc.toString(), 'a')
})
t('two ends out in the open stay in order, moving anywhere real drops it', () => {
  let s = m.EditorState.create({ doc: 'ab\ncd', extensions: [m.free, m.fillGap] }); const a = { pos: 2, over: 5, down: 0 }, b = { pos: 2, over: 1, down: 0 }
  s = s.update(m.spread(a, b)).state; let e = m.ends(s); eq([e.one, e.from.over, e.to.over, e.from === e.h], [false, 1, 5, true]); eq(put(s, 'x').doc.toString(), 'ab x\ncd')
  s = s.update(m.spread(a, { pos: 5, over: 0, down: 0 })).state; eq(put(s, 'x').doc.toString(), 'ab     x'); eq(s.sliceDoc(s.selection.main.from, s.selection.main.to), '\ncd')
  s = s.update({ selection: { anchor: 2 } }).state; e = m.ends(s); eq([e.one, e.h.over, s.field(m.free)], [true, 0, null])
})
t('indent guides follow the code, empty lines too', () => {
  const g = (doc, unit = '  ') => { const s = m.EditorState.create({ doc, extensions: [m.indentUnit.of(unit), m.EditorState.tabSize.of(4)] }); return Array.from({ length: s.doc.lines }, (_, i) => m.guideCount(s, s.doc.line(i + 1))) }
  eq(g('a {\n  b {\n    c\n  }\n}'), [0, 1, 2, 1, 0]); eq(g('a {\n\n  b\n\n  c\n   \n}\n\nd'), [0, 1, 1, 1, 1, 0, 0, 0, 0]); eq(g('\ta\n\t\tb\n    c\n\t  d', '\t'), [1, 2, 1, 2]); eq(g('   a'), [2]); eq(g('\n\n'), [0, 0, 0])
})

t('json agrees with JSON.parse on thousands of random broken files', () => {
  let s = 7; const r = k => (s = (s * 1103515245 + 12345) & 0x7fffffff) % k
  const val = d => [() => r(99), () => 'true', () => 'null', () => '"s' + r(9) + '"', () => '-1.5e3', () => '[' + Array.from({ length: r(4) }, () => val(d + 1)).join(',') + ']', () => '{' + Array.from({ length: r(4) }, (_, i) => `"k${i}":` + val(d + 1)).join(' , ') + '}'][d > 3 ? r(5) : r(7)]()
  const bits = ['{', '}', '[', ']', ',', ':', '"', ' ', '\n', '1', 'x', '//', "'", '\\', '.', '-']
  for (let i = 0; i < 6000; i++) {
    let j = String(val(0))
    for (let k = r(3); k > 0; k--) { const p = r(j.length + 1); j = r(2) ? j.slice(0, p) + bits[r(bits.length)] + j.slice(p) : j.slice(0, p) + j.slice(p + 1) }
    let good = true; try { JSON.parse(j) } catch (e) { good = false }
    if (!j.trim()) continue
    const errs = m.check(j, 'json'); eq(errs.length === 0, good, j)
    for (const e of errs) ok(e.from >= 0 && e.to >= e.from && e.to <= j.length)
    const f = m.formatJSON(j)
    if (good) eq(JSON.parse(f), JSON.parse(j), j)
    else if (f !== null) JSON.parse(f)
    if (f !== null) eq(m.formatJSON(f), f, 'format twice: ' + j)
  }
})
t('json messages', () => {
  eq(at('{\n "a": 1\n "b": 2}', 'json'), [['1', 8, 'error', 'missing comma after this']])
  eq(m.check('{"a":1 "b":2}', 'json')[0].add, ',')
  eq(at('{"a":[1,2, "b":3}', 'json'), [['[', 5, 'error', 'this [ never closes']])
  eq(at('{"a":{"b":1}', 'json'), [['{', 0, 'error', 'this { never closes']])
  eq(at('[1,]', 'json'), [[',', 2, 'error', 'extra comma, nothing comes after it']])
  eq(msgs('{"a" 1}', 'json'), ['a : is missing after this name']); eq(msgs('{1:2}', 'json'), ['names need "quotes"']); eq(msgs("['a']", 'json'), ['json strings use "double quotes"'])
  eq(msgs('["a]', 'json'), ['this string never closes']); eq(msgs('1 2', 'json'), ['extra stuff after the end']); eq(msgs('// x\n1', 'json'), ["json can't have comments"]); eq(msgs('[,1]', 'json'), ['a value is missing before this']); eq(msgs('{,}', 'json'), ['expected a name here']); eq(msgs('[1:2]', 'json'), ['this [ never closes'])
})
t('json format', () => {
  eq(m.formatJSON('{"a":1 "b":[1 2],\n"c":{},"d":[],"e":{"x":1.0}}'), '{\n  "a": 1,\n  "b": [1, 2],\n  "c": {},\n  "d": [],\n  "e": { "x": 1.0 }\n}\n'); eq(m.formatJSON('{"a":12345678901234567890}', '\t'), '{ "a": 12345678901234567890 }\n'); eq(m.formatJSON('[\n1]', '\t'), '[\n\t1\n]\n')
  for (const b of ['{"a":1', '[1,]', '// c\n1', '', '{a:1}']) eq(m.formatJSON(b), null, b)
  const long = '[' + Array(40).fill('123').join(',') + ']'; ok(m.formatJSON(long).split('\n').length > 40)
})
t('return on its own line', () => {
  const bad = ['function f(){\n return\n  a + 1\n}', 'function f(){\n return\n {a:1}\n}', 'function f(){\n return // x\n  [1]\n}', 'function f(){\n return\n (1)}', 'function f(){\n return\n letters\n}', 'function f(){\n return\n async(1)}']
  for (const s of bad) eq(at(s, 'js').filter(e => e[2] === 'warn'), [['return', s.indexOf('return'), 'warn', 'returns nothing: the value has to start on this line']], s)
  for (const s of ['function f(){\n return\n}', 'function f(){ if(x) return\n const y=1 }', 'function f(){ return;\n a }', 'function f(){ return a\n b }', 'switch(x){case 1:\n}', 'function f(){switch(x){case 1: return\n case 2: return\n default: return}}', 'function f(){ if(a) return\n else b() }', 'function f(){return\n function g(){}}', 'function f(){return\n class A{}}', 'x.return\ny', 'function f(){ if(x) return\n a() }', 'function f(){ if(x) b()\n else return\n a() }', 'x={return:1}', 'function f(){ if(x) return\n let y }', 'function f(){ if(x) return\n async function g(){} }']) eq(at(s, 'js'), [], s)
})
t('js errors land in the right place', () => {
  eq(at('let a = = 3', 'js'), [['=', 8, 'error', 'unexpected token']]); eq(at('function f(){ if(a){ g(`${x}`)\n', 'js')[0].slice(0, 2), ['{', 19]); eq(at('a(1, [2', 'js')[0].slice(0, 2), ['[', 5]); eq(at('let foo; let foo', 'js')[0].slice(0, 2), ['foo', 13]); eq(at('f(`${a`)', 'js').length, 1)
  for (const s of ['import a from "b"\nawait 1', '#!/usr/bin/env node\n1', 'a = /[{(]/.test(b)', 'with(a){}', 'export default 1', 'return 1', '`${`${1}`}`', '']) eq(at(s, 'js'), [], s)
  eq(at('let = ', 'js', 'a.jsx'), []); eq(at('<div/>', 'js', 'a.jsx'), []); eq(m.check('with(a){}', 'js', 'a.mjs').length, 1)
})
t('html checks only its scripts and styles', () => {
  const s = '<!-- <script>let = </script> -->\n<style>a{b:c</style>\n<script>\nlet a = = 1\n</script><script type="text/x-glsl">void {</script><script type="application/json">[1 2]</script><script src="x"></script>'
  eq(at(s, 'html').map(e => [e[0], e[1]]), [['{', s.indexOf('{b')], ['=', s.indexOf('= 1')], ['1', s.indexOf('1 2')]]); eq(at('<script type=module>import "x"</script>', 'html'), []); eq(at('<script type=module>with(a){}</script>', 'html').length, 1)
})
t('bracket checks skip strings and comments', () => {
  eq(at('a{b:"}"}/*{*/', 'css'), []); eq(at('a{}}', 'css'), [['}', 3, 'error', 'this } was never opened']]); eq(at('f(a]', 'c'), [['(', 1, 'error', 'this ( never closes']]); eq(at("char c='{'; // {\n/*(*/ \"\\\"[\"", 'c'), []); eq(at('#if A\nf(){\n#else\ng(){\n#endif\n}', 'c'), []); eq(at('-- {\n--[[ ( ]] x = [==[ { ]==] "(" \'[\' `{`', 'lua'), []); eq(at('x = """{""" # (\n\'(\'', 'python'), []); eq(at('f(', 'python').length, 1); eq(at('a{x:url(a(b.png)}', 'css'), []); eq(at('{{{', 'markdown'), [])
})
t('fuzzy', () => {
  const best = (q, l) => l.map(p => [p, m.fuzzy(q, p)]).filter(x => x[1]).sort((a, b) => b[1].score - a[1].score).map(x => x[0])
  eq(best('main', ['src/domain/x.js', 'domain.js', 'src/main.js'])[0], 'src/main.js'); eq(best('gc', ['magic.js', 'gameCore.js'])[0], 'gameCore.js'); eq(m.fuzzy('zz', 'a'), null); eq(m.fuzzy('pj', 'src/pl.js').hits, [4, 7]); eq(m.fuzzy('SRCP', 'src/pl.js').hits, [0, 1, 2, 4]); eq(m.fuzzy('', 'a').hits, []); eq(best('ab', ['a_b.js', 'aXXXXb.js'])[0], 'a_b.js'); eq(best('m', ['m.js', 'mmmmmmmmmmmmmmmm.js'])[0], 'm.js')
})
t('search options', () => {
  const all = (q, o, s) => [...s.matchAll(m.buildRe(q, o))].map(x => x.index)
  eq(all('a.b', {}, 'a.b axb A.B'), [0, 8]); eq(all('a.b', { case: true }, 'a.b A.B'), [0]); eq(all('a.b', { re: true, case: true }, 'a.b axb'), [0, 4]); eq(all('foo', { word: true }, 'foo food $foo foo_ (foo)'), [0, 20]); eq(all('$x', { word: true }, 'a $x'), [2]); eq(all('^b$', { re: true }, 'a\nb\nc'), [2]); eq(all('a|b', { re: true, word: true }, 'ab a b'), [3, 5]); assert.throws(() => m.buildRe('(', { re: true }))
  const x = /(a)(?<n>b)?/.exec('ab'), y = /(a)(b)?/.exec('a'); eq(m.putIn(x, '$1$2$$$&\\n\\t$<n>$9', true), 'ab$ab\n\tb$9'); eq(m.putIn(y, '[$2]', true), '[]'); eq(m.putIn(x, '$1\\n', false), '$1\\n')
})
t('zip', () => {
  const e = s => new TextEncoder().encode(s), z = m.readZip(zipSync({ 'top/a.js': e('1\r\n2\r3'), 'top/d/': new Uint8Array(), 'top/../../evil.js': e('x'), '__MACOSX/top/x': e('x'), 'top/.git/config': e('x'), 'top/.DS_Store': e('x'), 'top/b.bin': new Uint8Array([0, 255, 254]) }))
  eq(z.root, 'top'); eq(z.files.map(f => f.path).sort(), ['a.js', 'b.bin', 'd/', 'evil.js']); eq(z.files.find(f => f.path === 'a.js').text, '1\n2\n3'); ok(z.files.find(f => f.path === 'b.bin').bin); eq(m.readZip(zipSync({ 'a/x': e(''), 'b/y': e('') })).root, ''); eq(m.readZip(zipSync({ 'x.js': e('') })).files[0].path, 'x.js')
  const back = m.readZip(m.makeZip([{ path: 'a', text: 'é' }, { path: 'e/' }, { path: 'b.bin', bin: new Uint8Array([9, 0]) }], 'n')); eq([back.root, back.files.map(f => f.path).sort(), back.files[0].text], ['n', ['a', 'b.bin', 'e/'], 'é'])
  eq(m.decode('a.js', new Uint8Array([0xe9])).text, 'é'); ok(m.decode('a.dat', new Uint8Array([0xe9])).bin); ok(m.decode('a.dat', new Uint8Array([65, 0])).bin); eq(m.decode('Makefile', e('a')).text, 'a'); eq(m.decode('a.txt', new Uint8Array([0xef, 0xbb, 0xbf, 65])).text, 'A')
})
const files = o => { m.app.files = new Map(Object.entries(o).map(([k, v]) => [k, { path: k, text: v }])); m.app.project = {} }
t('paths', () => {
  eq(m.newPath('../a//b/./c '), 'a/b/c'); eq(m.newPath('x', true), 'x/'); eq(m.newPath('..'), ''); eq(m.newPath('a\\b'), 'a/b'); files({ 'a.js': '', 'd/': '', 'e/f.js': '' })
  for (const [p, r] of [['a.js', 'a.js'], ['a.js/', 'a.js'], ['a.js/b', 'a.js'], ['d', 'd/'], ['e', 'e/f.js'], ['e/', null], ['d/x', null], ['a.j', null], ['e/f', null]]) eq(m.clash(p), r, p); eq(m.clash('a.js', x => x === 'a.js'), null)
  eq(m.resolve('e/', '../a.js'), 'a.js'); eq(m.resolve('e/', '/a.js?v=1#x'), 'a.js'); eq(m.resolve('', 'https://x/a.js'), null); eq(m.resolve('', '//x/a.js'), null); eq(m.resolve('', '#a'), null); eq(m.resolve('', ''), null); eq(m.resolve('', 'nope'), null); eq(m.resolve('', '%61.js'), 'a.js'); eq(m.resolve('', '%'), null)
  eq([m.base('a/b.c'), m.dir('a/b.c'), m.dir('b'), m.ext('a.b/c'), m.ext('x.TAR.Gz')], ['b.c', 'a/', '', '', 'gz'])
})
t('module rewriting', () => {
  files({ 'a.js': '', 'l/b.js': '' }); const u = new Set(); eq(m.moduleText('import x from "./b.js"; export * from \'../a.js\'; import("./b.js"); "./b.js"; import "three"; import "./no.js"', 'l/', u), 'import x from "proj:/l/b.js"; export * from \'proj:/a.js\'; import("proj:/l/b.js"); "./b.js"; import "three"; import "./no.js"'); eq([...u].sort(), ['a.js', 'l/b.js'])
})
t('building the page keeps its line count', () => {
  files({ 'i.html': '<!doctype html>\n<html>\n<head>\n<link rel="stylesheet" href="s.css">\n<!-- <script src="m.js"></script> -->\n<script type="importmap">\n{"imports":{"m":"./m.js"}}\n</script></head>\n<body><img src="p.svg" alt="a>b">\n<script src="m.js" defer></script>\n<script>boom()</script>', 's.css': 'a{b:url(p.svg)}', 'm.js': '</script>', 'p.svg': '<svg/>' })
  const h = m.build('i.html', 1); eq(h.split('\n').length, 11); eq(h.split('\n')[10], '<script>boom()</script>'); eq((h.match(/data:text\/javascript/g) || []).length, 2); ok(h.includes('<!-- <script src="m.js"></script> -->')); ok(h.includes('data-was="m.js" defer>')); ok(!h.split('\n')[2].includes('<svg')); ok(h.startsWith('<!doctype html>')); files({ 'x.html': 'hi' }); ok(m.build('x.html', 1).endsWith('hi'))
})
t('giant lines, indents, languages', () => {
  ok(m.isGiant('a\n' + 'x'.repeat(5001))); ok(!m.isGiant('a\n' + 'x'.repeat(5000) + '\nb')); ok(m.isGiant('x'.repeat(5001) + '\n')); ok(!m.isGiant('')); eq(m.guessIndent('a\n    b\n        c').unit, '    '); eq(m.guessIndent('a\n  b\n    c').unit, '  '); eq(m.guessIndent('a\n\tb').unit, '\t'); eq(m.guessIndent('a').size, 2); eq(['a.JS', 'a.luau', 'a', 'x.h', 'b.htm'].map(m.langOf), ['js', 'lua', 'text', 'c', 'html'])
})
t('lua indents', () => {
  const s = 'local function f()\n  if a then\n    for i = 1, 2 do\n      x = { 1,\n        2 }\n    end\n  elseif b then\n    y()\n  else\n    z("end")\n  end -- do\n  repeat\n    q()\n  until w\nend\nlocal t = [[\n do if\n]]\nlocal s = `a {b} do`\nnext()'
  const st = m.EditorState.create({ doc: s, extensions: m.lua }); m.ensureSyntaxTree(st, s.length, 1e3); const lines = s.split('\n'); lines.forEach((l, i) => { if (i !== 16 && i !== 17) eq(m.getIndentation(st, st.doc.line(i + 1).from), l.match(/^ */)[0].length, `line ${i + 1}: ${l}`) })
})
t('lua colors', () => {
  const kinds = s => { const st = m.EditorState.create({ doc: s, extensions: m.lua }), out = []; m.ensureSyntaxTree(st, s.length, 1e3).iterate({ enter: x => { if (x.name !== 'Document') out.push(s.slice(x.from, x.to) + ' ' + x.name) } }); return out }
  eq(kinds('local x = 0xFF + 1e-3 .. 1_000.5'), ['local keyword', 'x variableName', '= operator', '0xFF number', '+ operator', '1e-3 number', '.. operator', '1_000.5 number'])
  eq(kinds('"a\\"b" \'c\' x'), ['"a\\"b" string', "'c' string", 'x variableName']); eq(kinds('`a{b}c` d'), ['`a{ string', 'b variableName', '}c` string', 'd variableName']); eq(kinds('--[==[ a\n]] b ]==] c').pop(), 'c variableName'); eq(kinds('"open\nx').pop(), 'x variableName')
  eq(kinds('type T = 1\ntype(x)').filter(x => x.startsWith('type')).map(x => x.split(' ')[1]), ['keyword', 'variableName.standard']); ok(kinds('a:end_()').includes('end_ propertyName.function')); ok(kinds('a.end').includes('end propertyName')); ok(kinds('function foo() end').includes('foo variableName.function')); ok(kinds('foo(1)').includes('foo variableName.function')); ok(kinds('nil').includes('nil atom'))
})
t('fuzzy rewards letters that sit together', () => { const s = (q, p) => m.fuzzy(q, p).score; ok(s('map', 'xmapx') > s('map', 'xmxaxp')); ok(s('ab', 'x/zab') > s('ab', 'x/zaqqb')); eq(m.fuzzy('aa', 'a'), null); eq(m.fuzzy('aa', 'aba').hits, [0, 2]) })
t('css and assets inline, own import maps survive', () => {
  files({ 'p/i.html': '<link rel=stylesheet href=c/a.css><link rel=icon href=../x.svg><video poster="../x.svg" src=no.mp4></video><style>b{background:url("../x.svg")}</style><script type=importmap>{"imports":{"three":"https://t/x.js","m":"./m.js"}}</script><script type=module>import "m"; import "./m.js"</script><script>import("./m.js")</script>', 'p/c/a.css': '/* url(../../x.svg) */@import url("b.css");a{b:url(\'../../x.svg\')}', 'p/c/b.css': '@import "a.css";i{}', 'x.svg': '<svg/>', 'p/m.js': 'import d from "./d.json"', 'p/d.json': '1' })
  const h = m.build('p/i.html', 3), un = s => Buffer.from(s, 'base64').toString(), css = un(/data:text\/css[^,]*,([^"]+)/.exec(h)[1]); ok(css.startsWith('/* url(../../x.svg) */@import url("data:text/css')); ok(css.includes('a{b:url("data:image/svg+xml')); ok(un(/data:text\/css[^,]*,([^"]+)/.exec(css)[1]).startsWith('@import "a.css"'))
  eq((h.match(/data:image\/svg/g) || []).length, 3); ok(h.includes('src=no.mp4')); const map = JSON.parse(/<script type="importmap">(.*?)<\/script>/.exec(h)[1]).imports; eq(Object.keys(map).sort(), ['m', 'proj:/p/d.json', 'proj:/p/m.js', 'three']); eq(map.m, map['proj:/p/m.js']); eq(map.three, 'https://t/x.js'); ok(map['proj:/p/d.json'].startsWith('data:application/json')); ok(un(map.m.split(',')[1]).startsWith('import d from "proj:/p/d.json"\n//# sourceURL=p/m.js')); eq((h.match(/import\("proj:\/p\/m.js"\)/g) || []).length, 1); eq((h.match(/<script[^>]*importmap/g) || []).length, 1)
  files({ 'i.html': '<script>1</script>' }); ok(!/<script[^>]*importmap/.test(m.build('i.html', 1)))
})
t('loop guard keeps the code working', () => {
  const run = s => { let k = 0; const g = m.guardLoops(s); eq(g.split('\n').length, s.split('\n').length); eq(new Function('__tick', g)(() => { if (++k > 500) throw Error('endless') }), new Function(s)(), s); ok(k > 0, 'not guarded: ' + s) }
  for (const s of ['let n=0;for(let i=0;i<3;i++)for(const j of [1,2])n+=j;return n', 'let n=0;while(n<5)n++\nreturn n', 'let n=0;do n++;while(n<5);return n', 'let n=0;do{n++}while(n<5)return n', 'let i=0;for(;i<4;i++);return i', 'let r=[];a:for(const x in {p:1,q:2}){for(;;){r.push(x);continue a}}return r', 'let n=0;for(let i=0;i<2;i++)if(i)n++\nelse n+=5\nreturn n', 'const f=()=>{for(const x of [1])return x};return f()', 'let n=0;for(let i=0;i<3;i++)while(n<i)n++;return n']) run(s)
  for (const s of ['while(true){}', 'for(;;);', 'while(1);', 'for(;;)try{x()}catch(e){}']) assert.throws(() => run(s), /endless/)
  eq(m.guardLoops('for(;;) ='), 'for(;;) ='); m.app.settings.loops = false; eq(m.guardLoops('for(;;);'), 'for(;;);'); m.app.settings.loops = true
})
t('small things', () => {
  const N = Date.now(), M = 6e4; eq([0, 3 * M, 180 * M, 5 * 1440 * M, 130 * 1440 * M, 800 * 1440 * M].map(x => m.ago(N - x)), ['now', '3m', '3h', '5d', '4mo', '2y']); for (const l of ['js', 'ts', 'html', 'css', 'lua', 'python', 'c', 'json', 'text', 'tsx']) { const k = m.symbolsFor(l); eq(new Set(k).size, k.length, l); for (const c of '(){}[]=;:\'"`<>/\\+-*%&|!?#@$^~_.,0123456789') ok(k.includes(c), l + ' ' + c) } eq(m.symbolsFor('js').slice(0, 7), ['(', ')', '{', '}', '=', ';', '=>'])
})
console.log(process.exitCode ? '' : `all ${n} unit tests passed`)
