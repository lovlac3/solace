// random fingers and random junk, with checks after every burst. node test/monkey.cjs [seconds] [seed]
const { start, launch } = require('./lib.cjs'), fs = require('fs')
const SECS = +process.argv[2] || 50, SEED = +process.argv[3] || 1, SPUD = process.env.SPUD || '/tmp/spudkQDn/spud-src'
const rng = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
const JUNK = ['../../x', '/', '.', '..', 'a//b', '__proto__', 'constructor', 'toString/valueOf.js', '😀/🎉.js', 'x'.repeat(300), '<img src=x onerror=alert(1)>', '   ', 'a\u202eb.js', '%2e%2e', '%', 'main.js', 'main.js/x', 'style.css/', '>', '>delete', ':', ':0', ':-5', ':999999999', ':1:99999', '#', '#(', '$&', '$1', '\\', '(', '[a-', 'n', 'e', '.', '^', '\n', 'null', '" onclick="x', '#ff0000', 'żółć', 'a.json', 'b.html', 'z.lua']
const DOCS = { 'big.json': JSON.stringify(Array.from({ length: 800 }, (_, i) => ({ i, s: 'v' + i })), null, 1), 'bad.json': '{"a":[1 2 {"b" 3}],,}', 'uni.js': 'const é = "😀👩‍👩‍👧 ‮rtl עברית"\n\t\tx\u0000y\u2028z', 'one.txt': '', 'lots.txt': '\n'.repeat(5000), 'dir/a.lua': 'local t = {\n  a = function() return end\n}\n', 'dir/b.html': '<script>while(0){}</script><style>a{', 'long.min.js': 'a=1;'.repeat(9000) }
const lane = async (b, seed) => {
  const r = rng(seed), pick = a => a[Math.floor(r() * a.length)], t = await start({ b }), { p, T } = t, hist = [], end = Date.now() + SECS * 1000
  p.on('filechooser', c => c.setFiles({ name: pick(['a.zip', 'x.js', 'p.png', 'é.txt']), mimeType: '', buffer: Buffer.from(Array.from({ length: Math.floor(r() * 300) }, () => Math.floor(r() * 256))) }).catch(() => {}))
  p.on('dialog', d => { t.errs.push('NATIVE DIALOG ' + d.message()); d.dismiss() })
  await p.evaluate(async docs => { for (const k in docs) { __t.app.files.set(k, { path: k, text: docs[k] }); } for (const k in docs) { __t.openFile(k); __t.type(' ') } await __t.flush() }, { ...DOCS, 'engine.c': fs.readFileSync(SPUD + '/engine.c', 'utf8') })
  const down = new Set()
  const acts = {
    tap: [30, async () => { const x = r() * 360, y = r() * 740; hist.push(`tap ${x | 0},${y | 0}`); await p.touchscreen.tap(x, y) }],
    button: [30, async () => { const q = await p.evaluate(n => { const e = [...document.querySelectorAll('button,.k,.row,.tab,.mi,.qi,.fi-r,.cm-line,.stick')].filter(e => e.offsetParent && !e.disabled); const el = e[Math.floor(n * e.length)]; if (!el) return null; const b = el.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2, el.getAttribute('aria-label') || el.textContent.slice(0, 20)] }, r()); if (!q || q[0] < 0 || q[0] > 359 || q[1] < 0 || q[1] > 739) return; hist.push('press ' + q[2]); if (r() < .15) { await T.down(7, q[0], q[1]); await t.wait(450); await T.up(7) } else await p.touchscreen.tap(q[0], q[1]) }],
    fingers: [25, async () => { const n = 1 + Math.floor(r() * 3), g = []; for (let i = 0; i < n; i++) { const low = r() < .6, o = [r() * 360, low ? 460 + r() * 278 : r() * 740]; g.push(o); await T.down(i, ...o) } hist.push('fingers ' + g.map(o => o.map(Math.round)).join(' ')); for (let k = 0; k < 1 + r() * 7; k++) for (let i = 0; i < n; i++) { g[i][0] = Math.max(0, Math.min(359, g[i][0] + (r() - .5) * 70)); g[i][1] = Math.max(0, Math.min(739, g[i][1] + (r() - .5) * 70)); await T.move(i, ...g[i]) } if (r() < .3) await t.wait(r() * 400); for (const i of [...Array(n).keys()].sort(() => r() - .5)) await T.up(i) }],
    sticks: [15, async () => { for (const [i, s] of ['l', 'r'].entries()) { const q = await p.evaluate(s => { const e = document.querySelector('.stick.' + s); if (!e.offsetParent) return null; const b = e.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2] }, s); if (!q || r() < .3) continue; if (r() < .3) await p.touchscreen.tap(...q); await T.down(i, ...q); down.add(i); await T.move(i, Math.max(1, Math.min(358, q[0] + (r() - .5) * 90)), Math.max(1, Math.min(739, q[1] + (r() - .5) * 90))) } hist.push('sticks'); await t.wait(r() * 350); for (const i of down) await T.up(i); down.clear() }],
    field: [14, async () => { const n = await p.locator('input.fld:visible').count(); if (!n) return; const s = pick(JUNK); hist.push('field ' + s.slice(0, 20)); await p.locator('input.fld:visible').nth(Math.floor(r() * n)).fill(s).catch(() => {}); if (r() < .6) await p.keyboard.press('Enter') }],
    keys: [10, async () => { const k = pick(['Escape', 'Enter', 'Tab', 'Backspace', 'Control+z', 'Control+y', 'Control+a', 'Control+d', 'Control+/', 'Control+Enter', 'Control+p', 'Control+f', 'Control+g', 'Shift+ArrowDown', 'Home', 'PageDown', 'Alt+ArrowUp', 'Delete', '{', '"', '<', '/']); hist.push('key ' + k); await p.keyboard.press(k) }],
    back: [10, async () => { if (await p.evaluate(() => history.state?.g > 0)) { hist.push('back'); await p.goBack().catch(() => {}); await t.wait(60) } }],
    scroll: [6, async () => { await p.evaluate(n => { const e = [...document.querySelectorAll('.cm-scroller,.list,.flist,.sbody,.strip,#tabs,.log')].filter(e => e.offsetParent); const x = e[Math.floor(n * e.length)]; if (x) { x.scrollTop = n * 7919 % x.scrollHeight; x.scrollLeft = n * 104729 % x.scrollWidth } }, r()) }],
    size: [2, async () => { const s = pick([[360, 740], [740, 360], [320, 500], [360, 400], [360, 740], [360, 740]]); hist.push('size ' + s); await p.setViewportSize({ width: s[0], height: s[1] }) }],
    reload: [1, async () => { hist.push('reload'); await p.reload(); await p.waitForSelector('body.up'); await t.wait(100) }],
    save: [3, async () => {
      const bad = await p.evaluate(async () => { await __t.flush(); if (!__t.app.project) return null; const db = await new Promise(r => { const q = indexedDB.open('solace'); q.onsuccess = () => r(q.result) }); const id = __t.app.project.id, rows = await new Promise(r => { const q = db.transaction('files').objectStore('files').getAll(); q.onsuccess = () => r(q.result) }); db.close(); if (__t.app.project?.id !== id) return null; const m = new Map(rows.filter(f => f.pid === id).map(f => [f.path, f.text])), a = new Map([...__t.app.files.keys()].map(k => [k, __t.textOf(k)])); for (const [k, v] of a) if (m.get(k) !== v || !m.has(k)) return 'disk differs: ' + k + (m.has(k) ? ' text' : ' missing'); for (const k of m.keys()) if (!a.has(k)) return 'ghost on disk: ' + k; return null })
      if (bad) throw Error(bad)
    }]
  }
  const bag = Object.values(acts).flatMap(([w, f]) => Array(w).fill(f)); let n = 0
  try {
    while (Date.now() < end) {
      await pick(bag)(); n++
      if (n % 5) continue
      await t.wait(20)
      const bad = await p.evaluate(() => {
        const { app } = __t, v = app.view, q = s => document.querySelectorAll(s)
        if (q('.k.dn').length) return 'key stuck down'
        if (q('.stick.live').length || q('.stick.g1,.stick.g2').length) return 'stick stuck'
        if (q('.wheel').length) return 'wheel stuck'
        if (q('.peek').length) return 'peek stuck'
        if (app.active && !app.tabs.some(t => t.path === app.active)) return 'active has no tab: ' + app.active
        for (const t of app.tabs) if (!app.files.has(t.path)) return 'tab without a file: ' + t.path
        if (new Set(app.tabs.map(t => t.path)).size !== app.tabs.length) return 'tab twice'
        if (app.active && !q('#code')[0].hidden && v.state.doc.toString() !== __t.textOf(app.active)) return 'screen and file differ'
        if (q('.cm-editor').length !== 1 || q('.stick').length !== 2) return 'lost a part'
        if (scrollX || scrollY || document.body.scrollTop) return 'page scrolled'
        if (document.body.innerHTML.includes('onerror') && q('img[src=x]').length) return 'html injected'
        for (const f of app.files.keys()) if (/(^|\/)\.{1,2}(\/|$)|^\/|\/\//.test(f)) return 'bad path ' + f
        return null
      })
      if (bad) throw Error(bad)
      const own = t.errs.filter(e => /app\.js|NATIVE|console:/.test(e)); if (own.length) throw Error(own[0])
    }
    console.log(`ok   seed ${seed}: ${n} actions`); return true
  } catch (e) {
    if (process.env.SHOT) await t.p.screenshot({ path: `/tmp/t/mk${seed}.jpg`, type: 'jpeg' }).catch(() => {})
    console.log(`FAIL seed ${seed} after ${n}: ${String(e.stack || e).split('\n').slice(0, 7).join('\n     ')}\n     last: ${hist.slice(-14).join(' | ')}`); return false
  } finally { await t.stop() }
}
launch().then(async b => { const r = await Promise.all([0, 1, 2].map(i => lane(b, SEED * 10 + i))); await b.close(); process.exit(r.every(Boolean) ? 0 : 1) })
