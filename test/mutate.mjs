// breaks the source one small way at a time and checks that a test notices
// node test/mutate.mjs unit|ui count seed
import { parse } from 'acorn'
import { readFileSync, writeFileSync, mkdirSync, cpSync, symlinkSync, rmSync } from 'fs'
import { spawn } from 'child_process'
import { tmpdir } from 'os'

const [mode = 'unit', count = '200', seed = '1'] = process.argv.slice(2), here = new URL('..', import.meta.url).pathname
const only = { quick: /^fuzzy$/, find: /^(buildRe|putIn)$/, store: /^(decode|readZip|makeZip)$/, preview: /^(resolve|moduleText|cssText|build)$/, app: /^(newPath|clash|clean)$/, cm: /^(isGiant|guessIndent)$/ }
const list = mode === 'unit' ? ['lint', 'lua', 'quick', 'find', 'store', 'preview', 'app', 'cm'] : (process.env.FILES || 'keys,sticks,app,tabs,find,drawer,quick,main').split(',')
const swap = { '===': '!==', '!==': '===', '<': '<=', '<=': '<', '>': '>=', '>=': '>', '+': '-', '-': '+', '*': '/', '/': '*', '&&': '||', '||': '&&' }
const all = []
for (const f of list) {
  const src = readFileSync(here + 'src/' + f + '.js', 'utf8'), add = (a, b, to, what) => all.push({ f, a, b, to, what, line: src.slice(0, a).split('\n').length })
  const walk = (n, inside) => {
    if (!n || typeof n.type !== 'string') return
    const name = n.id?.name
    const on = inside || mode === 'ui' || !only[f] || (name && only[f].test(name))
    if (on && inside | mode === 'ui' | !only[f]) {
      if ((n.type === 'BinaryExpression' || n.type === 'LogicalExpression') && swap[n.operator]) { const i = src.indexOf(n.operator, n.left.end); if (!(n.operator === '+' && /['"`]/.test(src.slice(n.start, n.end)))) add(i, i + n.operator.length, swap[n.operator], n.operator + ' to ' + swap[n.operator]) }
      if (n.type === 'IfStatement' || n.type === 'ConditionalExpression') add(n.test.start, n.test.end, `!(${src.slice(n.test.start, n.test.end)})`, 'flip test')
      if (n.type === 'UnaryExpression' && n.operator === '!') add(n.start, n.start + 1, '', 'drop !')
      if (n.type === 'Literal' && typeof n.value === 'number') add(n.start, n.end, String(n.value + 1), n.raw + ' to ' + (n.value + 1))
      if (n.type === 'Literal' && typeof n.value === 'boolean') add(n.start, n.end, String(!n.value), 'flip bool')
      if (n.type === 'ExpressionStatement') add(n.start, n.end, ';', 'drop ' + src.slice(n.start, n.end).split('\n')[0].slice(0, 50))
    }
    for (const k in n) { const v = n[k]; if (Array.isArray(v)) v.forEach(x => walk(x, on && (inside || !!(name && only[f])))); else if (v && typeof v === 'object' && k !== 'loc') walk(v, on && (inside || !!(name && only[f]))) }
  }
  walk(parse(src, { ecmaVersion: 'latest', sourceType: 'module' }), false)
}
let s = +seed; const r = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff
const picked = all.map(x => [r(), x]).sort((a, b) => a[0] - b[0]).slice(0, +count).map(x => x[1])
const run = (cmd, env, ms) => new Promise(res => { const c = spawn(cmd[0], cmd.slice(1), { env: { ...process.env, ...env }, stdio: 'ignore', detached: true, cwd: env.CWD }); const t = setTimeout(() => { try { process.kill(-c.pid, 'SIGKILL') } catch (e) {} }, ms); c.on('exit', code => { clearTimeout(t); res(code) }) })
let i = 0, caught = 0; const lived = [], lanes = mode === 'unit' ? 3 : 2
await Promise.all(Array.from({ length: lanes }, async (_, w) => {
  const d = `${tmpdir()}/mut-${process.pid}-${w}/`
  mkdirSync(d); for (const x of ['src', 'static', 'test', 'build.mjs', 'inline.mjs', 'package.json']) cpSync(here + x, d + x, { recursive: true }); symlinkSync(here + 'node_modules', d + 'node_modules')
  while (i < picked.length) {
    const x = picked[i++], file = d + 'src/' + x.f + '.js', src = readFileSync(here + 'src/' + x.f + '.js', 'utf8')
    writeFileSync(file, src.slice(0, x.a) + x.to + src.slice(x.b))
    const code = mode === 'unit' ? await run(['node', here + 'test/unit.mjs'], { ROOT: d, FAST: '1' }, 8000)
      : await run(['node', 'build.mjs', '--test'], { CWD: d }, 20000) || await run(['node', 'test/ui.cjs'], { CWD: d, FAST: '1', LANES: '2' }, 100000)
    writeFileSync(file, src)
    if (code === 0) { lived.push(x); if (mode === 'ui') console.log(`lived ${x.f}.js:${x.line} ${x.what}`) } else caught++
  }
  rmSync(d, { recursive: true })
}))
console.log(`${caught} of ${picked.length} caught (${all.length} possible)`)
if (mode === 'unit') for (const x of lived.sort((a, b) => a.f < b.f ? -1 : a.f > b.f ? 1 : a.line - b.line)) console.log(`  lived ${x.f}.js:${x.line} ${x.what}`)
