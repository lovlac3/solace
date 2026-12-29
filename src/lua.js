import { StreamLanguage } from '@codemirror/language'

const words = s => new Set(s.split(' '))
const kw = words('and break do else elseif end for function if in local not or repeat return then until while continue goto export type')
const atoms = words('true false nil')
const builtin = words('self game workspace script math string table coroutine task os debug utf8 bit32 buffer Enum Instance Vector3 Vector2 CFrame Color3 UDim2 UDim print warn error assert pcall xpcall require pairs ipairs next select type typeof tostring tonumber setmetatable getmetatable rawget rawset rawequal unpack wait spawn delay')
const opens = words('do function repeat then { ('), closes = words('end until } )')

const long = (eq, style) => (s, st) => {
  const close = ']' + '='.repeat(eq) + ']'
  if (s.skipTo(close)) { s.match(close); st.fn = null } else s.skipToEnd()
  return style
}
function quoted(q) {
  return (s, st) => {
    let c
    while ((c = s.next()) != null) {
      if (c === '\\') { s.next(); continue }
      if (c === '{' && q === '`') { st.interp.push(1); st.fn = null; return 'string' }
      if (c === q) { st.fn = null; return 'string' }
    }
    if (q !== '`') st.fn = null
    return 'string'
  }
}
export const lua = StreamLanguage.define({
  name: 'lua',
  startState: () => ({ fn: null, depth: 0, interp: [], prev: '' }),
  copyState: s => ({ ...s, interp: s.interp.slice() }),
  token(s, st) {
    if (st.fn) return st.fn(s, st)
    if (s.eatSpace()) return null
    const c = s.next()
    if (c === '-' && s.eat('-')) {
      const m = s.match(/^\[(=*)\[/)
      if (m) return (st.fn = long(m[1].length, 'comment'))(s, st)
      s.skipToEnd()
      return 'comment'
    }
    if (c === '[') {
      const m = s.match(/^(=*)\[/)
      if (m) return (st.fn = long(m[1].length, 'string'))(s, st)
    }
    if (c === '"' || c === "'" || c === '`') return (st.fn = quoted(c))(s, st)
    if (/\d/.test(c) || (c === '.' && /\d/.test(s.peek() || ''))) { s.match(/^(x[\da-f_]+|b[01_]+|[\d_]*\.?[\d_]*(e[+-]?\d+)?)/i); return 'number' }
    if (/[A-Za-z_]/.test(c)) {
      s.eatWhile(/\w/)
      const w = s.current(), p = st.prev
      st.prev = w
      if (p === '.' || p === ':') return s.match(/^\s*[({"']/, false) ? 'propertyName.function' : 'propertyName'
      if (atoms.has(w)) return 'atom'
      if (kw.has(w) && !((w === 'type' || w === 'export' || w === 'continue') && s.match(/^\s*[(=.,:)]/, false))) {
        if (opens.has(w)) st.depth++
        else if (closes.has(w) || w === 'elseif') st.depth--
        return 'keyword'
      }
      if (p === 'function') return 'variableName.function'
      if (builtin.has(w)) return 'variableName.standard'
      return s.match(/^\s*[({"']/, false) && !s.match(/^\s*\{\s*$/, false) ? 'variableName.function' : 'variableName'
    }
    st.prev = c
    if (c === '}' && st.interp.length && --st.interp[st.interp.length - 1] === 0) { st.interp.pop(); return (st.fn = quoted('`'), 'string') }
    if (c === '{' && st.interp.length) st.interp[st.interp.length - 1]++
    if (opens.has(c)) st.depth++
    if (closes.has(c)) st.depth--
    if (/[(){}[\],;]/.test(c)) return 'punctuation'
    if (/[-+*/%^#=<>~.:&|?]/.test(c)) return 'operator'
    return null
  },
  // inside a long string or comment the spaces belong to it
  indent: (st, after, cx) => st.fn ? null : Math.max(0, st.depth - (/^\s*(end|until|else|elseif|\}|\))/.test(after) ? 1 : 0)) * cx.unit,
  languageData: { commentTokens: { line: '--', block: { open: '--[[', close: ']]' } }, indentOnInput: /^\s*(end|until|else|elseif|\}|\))$/, closeBrackets: { brackets: ['(', '[', '{', '"', "'", '`'] } }
})
