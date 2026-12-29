import { parse, tokTypes as T } from 'acorn'

// ---- json

function scanJSON(s) {
  const out = []
  const re = /\s+|\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|"(?:[^"\\\n]|\\.)*"|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?(?![\w.])|(?:true|false|null)(?!\w)|[{}[\],:]|"[^\n]*|[^\s{}[\],:"]+/g
  for (const m of s.matchAll(re)) {
    const v = m[0], c = v[0]
    if (/\s/.test(c)) continue
    let k
    if (v.length === 1 && '{}[],:'.includes(c)) k = v
    else if (c === '/' && (v[1] === '/' || v[1] === '*')) k = 'comment'
    else if (c === '"') k = /^"(?:[^"\\]|\\.)*"$/.test(v) ? 'str' : 'open'
    else if (/^-?\d/.test(v) && /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(v) || /^(true|false|null)$/.test(v)) k = 'val'
    else k = 'bad'
    out.push({ k, v, from: m.index, to: m.index + v.length })
  }
  return out
}
export function jsonProblems(s) {
  const all = scanJSON(s), errs = []
  const toks = all.filter(t => t.k !== 'comment')
  const err = (t, msg, more) => errs.push({ from: t.from, to: t.to, msg, kind: 'error', ...more })
  for (const t of all) if (t.k === 'comment') err(t, "json can't have comments")
  const starts = t => t && (t.k === '{' || t.k === '[' || t.k === 'str' || t.k === 'val')
  const stack = []
  let i = 0, bad = false
  const stop = (t, msg) => { err(t, msg); bad = true }
  // state: what the innermost container wants next
  if (!toks.length) return { errs, toks: all }
  let want = 'value'
  while (i < toks.length && !bad) {
    const t = toks[i], prev = toks[i - 1], top = stack[stack.length - 1]
    if (t.k === 'open') { stop(t, 'this string never closes'); break }
    if (t.k === 'bad') { stop(t, /^'/.test(t.v) ? 'json strings use "double quotes"' : 'not valid json'); break }
    if (want === 'value') {
      if (t.k === '{' || t.k === '[') { stack.push(t); want = t.k === '{' ? 'key}' : 'value]'; i++; continue }
      if (t.k === 'str' || t.k === 'val') { i++; want = 'next'; continue }
      stop(t, 'a value is missing before this')
    } else if (want === 'value]') {
      if (t.k === ']') { stack.pop(); i++; want = 'next' } else want = 'value'
    } else if (want === 'key}' || want === 'key') {
      if (t.k === '}' && want === 'key}') { stack.pop(); i++; want = 'next' }
      else if (t.k === 'str') {
        if (toks[i + 1]?.k !== ':') { stop(t, 'a : is missing after this name'); break }
        i += 2; want = 'value'
      } else stop(t, t.k === 'val' ? 'names need "quotes"' : 'expected a name here')
    } else {
      if (!top) { stop(t, 'extra stuff after the end'); break }
      const close = top.k === '{' ? '}' : ']'
      if (t.k === ',') {
        const n = toks[i + 1]
        if (n && n.k === close) { err(t, 'extra comma, nothing comes after it'); i++; continue }
        i++; want = top.k === '{' ? 'key' : 'value'
      } else if (t.k === close) { stack.pop(); i++ }
      else if (starts(t) && (top.k === '{' ? t.k === 'str' && toks[i + 1]?.k === ':' : toks[i + 1]?.k !== ':')) {
        err(prev, 'missing comma after this', { add: ',', fix: true })
        want = top.k === '{' ? 'key' : 'value'
      } else if (t.k === '}' || t.k === ']' || t.k === 'str' || (t.k === ':' && top.k === '[')) { stop(top, `this ${top.k} never closes`) }
      else stop(t, 'unexpected ' + t.v)
    }
  }
  if (!bad && i >= toks.length && (stack.length || want !== 'next')) {
    if (stack.length) err(stack[stack.length - 1], `this ${stack[stack.length - 1].k} never closes`)
    else err(toks[toks.length - 1], 'a value is missing')
  }
  return { errs, toks: all }
}

// returns null when something other than a missing comma is wrong
export function formatJSON(s, unit = '  ') {
  const { errs, toks } = jsonProblems(s)
  if (!toks.length || errs.some(e => !e.fix)) return null
  let i = 0
  const inline = open => {
    let d = 0, j = i, len = 0
    for (; j < toks.length; j++) {
      len += toks[j].v.length + 1
      if ('{['.includes(toks[j].k)) d++
      if ('}]'.includes(toks[j].k) && --d === 0) break
    }
    return len < 80 && !s.slice(open.from, toks[j].to).includes('\n')
  }
  const val = (pad, flat) => {
    const t = toks[i]
    if (t.k !== '{' && t.k !== '[') { i++; return t.v }
    const close = t.k === '{' ? '}' : ']'
    flat = flat || inline(t)
    i++
    const items = []
    while (toks[i].k !== close) {
      if (toks[i].k === ',') { i++; continue }
      if (close === '}') { const name = toks[i].v; i += 2; items.push(name + ': ' + val(pad + unit, flat)) }
      else items.push(val(pad + unit, flat))
    }
    i++
    if (!items.length) return t.k + close
    if (flat) return close === '}' ? '{ ' + items.join(', ') + ' }' : '[' + items.join(', ') + ']'
    return t.k + '\n' + items.map(x => pad + unit + x).join(',\n') + '\n' + pad + close
  }
  return val('', false) + '\n'
}

// ---- js

const pairs = { '}': '{', ')': '(', ']': '[' }
function unclosed(toks) {
  const st = []
  for (const t of toks) {
    const l = t.type.label
    if (l === '{' || l === '${' || l === '(' || l === '[') st.push(t)
    else if (pairs[l]) st.pop()
  }
  return st.pop()
}
const starters = new Set(['case', 'default', 'break', 'continue', 'const', 'var', 'if', 'for', 'while', 'do', 'switch', 'try', 'throw', 'return', 'import', 'export', 'else', '}', ';', 'eof'])
export function jsProblems(src, off = 0, module) {
  const run = sourceType => {
    const toks = []
    try {
      parse(src, { ecmaVersion: 'latest', sourceType, allowHashBang: true, allowReturnOutsideFunction: true, allowAwaitOutsideFunction: sourceType === 'module', onToken: toks })
      return { toks }
    } catch (e) { return { toks, e } }
  }
  let r = run(module ? 'module' : 'script')
  if (r.e && !module) { const m = run('module'); if (!m.e || /import|export|await/.test(r.e.message)) r = m }
  const out = []
  if (r.e) {
    const eof = !src.slice(r.e.pos).trim() || r.toks[r.toks.length - 1]?.type.label === 'eof'
    const o = eof && unclosed(r.toks)
    if (o) out.push({ from: o.start, to: o.end, msg: `this ${o.type.label === '${' ? '${' : o.type.label} never closes`, kind: 'error' })
    else {
      let p = Math.min(r.e.pos, src.length), q = p
      while (q < src.length && /[\w$]/.test(src[q])) q++
      if (q === p) q++
      out.push({ from: p, to: Math.min(q, src.length), msg: r.e.message.replace(/ \(\d+:\d+\)$/, '').toLowerCase(), kind: 'error' })
    }
  }
  for (let i = 0; i < r.toks.length - 1; i++) {
    const a = r.toks[i], b = r.toks[i + 1]
    if (a.type !== T._return || r.toks[i - 1]?.type === T.dot || b.type === T.colon) continue
    // `if (x) return` on its own is a guard, what's on the next line still runs
    if (r.toks[i - 1]?.type === T.parenR || r.toks[i - 1]?.type === T._else) continue
    if (starters.has(b.type.label) || b.type === T.eof || (b.type === T.name && /^(let|async)$/.test(b.value) && r.toks[i + 2]?.type !== T.parenL)) continue
    if (b.type.label === 'function' || b.type.label === 'class') continue
    if (src.slice(a.end, b.start).includes('\n'))
      out.push({ from: a.start, to: a.end, msg: 'returns nothing: the value has to start on this line', kind: 'warn' })
  }
  return out.map(p => ({ ...p, from: p.from + off, to: p.to + off })).sort((a, b) => a.from - b.from)
}

// ---- everything else only gets bracket checks

const skip = {
  css: /\/\*[\s\S]*?(?:\*\/|$)|"(?:[^"\\\n]|\\[\s\S])*"?|'(?:[^'\\\n]|\\[\s\S])*'?|url\([^)"']*\)/g,
  c: /\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|"(?:[^"\\\n]|\\[\s\S])*"?|'(?:[^'\\\n]|\\[\s\S])*'?/g,
  lua: /--\[(=*)\[[\s\S]*?(?:\]\1\]|$)|--[^\n]*|\[(=*)\[[\s\S]*?(?:\]\2\]|$)|"(?:[^"\\\n]|\\[\s\S])*"?|'(?:[^'\\\n]|\\[\s\S])*'?|`(?:[^`\\]|\\[\s\S])*`?/g,
  python: /#[^\n]*|"""[\s\S]*?(?:"""|$)|'''[\s\S]*?(?:'''|$)|"(?:[^"\\\n]|\\[\s\S])*"?|'(?:[^'\\\n]|\\[\s\S])*'?/g
}
export function bracketProblems(src, lang, off = 0) {
  if (!skip[lang]) return []
  // both sides of an #else are in the text, so counting braces would lie
  if (lang === 'c' && /^\s*#\s*(else|elif)/m.test(src)) return []
  const s = src.replace(skip[lang], m => ' '.repeat(m.length)), st = []
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (c === '{' || c === '(' || c === '[') st.push([c, i])
    else if (pairs[c]) {
      const top = st.pop()
      if (!top) return [{ from: off + i, to: off + i + 1, msg: `this ${c} was never opened`, kind: 'error' }]
      if (top[0] !== pairs[c]) return [{ from: off + top[1], to: off + top[1] + 1, msg: `this ${top[0]} never closes`, kind: 'error' }]
    }
  }
  const top = st.pop()
  return top ? [{ from: off + top[1], to: off + top[1] + 1, msg: `this ${top[0]} never closes`, kind: 'error' }] : []
}

export function check(src, lang, path = '') {
  if (!src.trim()) return []
  if (lang === 'json') return jsonProblems(src).errs
  if (lang === 'js') return /\.jsx$/.test(path) || /^import .*react/im.test(src) ? [] : jsProblems(src, 0, /\.mjs$/.test(path))
  if (lang === 'html') {
    const out = []
    for (const m of src.matchAll(/<!--[\s\S]*?-->|<(script|style)\b([^>]*)>([\s\S]*?)<\/\1\s*>/gi)) {
      if (!m[1] || !m[3].trim()) continue
      const off = m.index + m[0].indexOf('>', m[1].length + m[2].length) + 1
      if (m[1].toLowerCase() === 'style') out.push(...bracketProblems(m[3], 'css', off))
      else {
        const type = (/\btype\s*=\s*["']?([^"'\s>]+)/i.exec(m[2]) || [])[1] || ''
        if (type === 'importmap' || type === 'application/json') out.push(...jsonProblems(m[3]).errs.map(e => ({ ...e, from: e.from + off, to: e.to + off })))
        else if (!type || type === 'module' || /javascript/.test(type)) out.push(...jsProblems(m[3], off, type === 'module'))
      }
    }
    return out
  }
  return bracketProblems(src, lang)
}
