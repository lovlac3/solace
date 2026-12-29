// real taps on a phone sized page. node test/ui.cjs [filter]
const { start, launch } = require('./lib.cjs'), fs = require('fs'), assert = require('assert')
const T = [], test = (n, f, o) => T.push([n, f, o])
const eq = assert.deepStrictEqual, ok = assert.ok
const SPUD = process.env.SPUD || '/tmp/spudkQDn/spud-src'

// ---- casual: pokes at it, types a bit, leaves
test('typing lands in order and saves across reload', async t => {
  await t.setDoc('')
  for (const k of 'let') await t.key(k)
  await t.tap('.k-sp'); await t.key('x'); await t.sym('='); await t.key('q')
  eq(await t.text(), 'let x=q')
  await t.wait(700); await t.p.reload(); await t.ready()
  eq(await t.text(), 'let x=q')
  eq(await t.sel(), [7, 7])
})
test('leaving right after a keystroke still saves', async t => {
  await t.setDoc('zz', 2); await t.key('a')
  await t.p.evaluate(() => { window.dispatchEvent(new Event('pagehide')) }); await t.wait(60)
  await t.p.reload(); await t.ready(); eq(await t.text(), 'zza')
})
test('no native ui: no select, not editable, no focus on code', async t => {
  await t.tap('.cm-content')
  eq(await t.p.evaluate(() => [document.querySelectorAll('select').length, document.querySelector('.cm-content').contentEditable, document.activeElement.tagName, getComputedStyle(document.querySelector('.cm-line')).userSelect]), [0, 'false', 'BODY', 'none'])
})
test('back closes one thing at a time then warns', async t => {
  await t.tap('[aria-label=menu]'); await t.wait(200)
  await t.hold('.row[data-path="main.js"] .mini', 10).catch(() => {}); await t.wait(100)
  const pops = () => t.p.evaluate(() => [document.querySelectorAll('.popback').length, document.querySelector('#drawer').classList.contains('on'), document.querySelector('#kb').classList.contains('shut'), !!document.querySelector('.toast')])
  eq(await pops(), [1, true, false, false])
  await t.p.goBack(); await t.wait(80); eq(await pops(), [0, true, false, false])
  await t.p.goBack(); await t.wait(80); eq(await pops(), [0, false, false, false])
  await t.p.goBack(); await t.wait(80); eq(await pops(), [0, false, true, false])
  await t.p.goBack(); await t.wait(150); eq(await pops(), [0, false, true, true])
  eq(await t.p.evaluate(() => history.state.g), 0)
})
test('back still works after a reload', async t => {
  await t.tap('.cm-line'); await t.wait(700); await t.p.reload(); await t.ready(); await t.tap('[aria-label=menu]'); await t.wait(200); await t.p.goBack(); await t.wait(100); eq(await t.p.evaluate(() => document.querySelector('#drawer').classList.contains('on')), false); await t.p.goBack(); await t.wait(100); eq(await t.p.locator('#kb').isVisible(), false); await t.p.goBack(); await t.wait(150); eq(await t.p.evaluate(() => [history.state.g, !!document.querySelector('.toast')]), [0, true])
})
test('after the exit warning, tapping keeps back working', async t => {
  await t.p.evaluate(() => {}); await t.tap('.cm-content'); await t.p.goBack(); await t.wait(80); await t.p.goBack(); await t.wait(150)
  await t.tap('[aria-label=menu]'); await t.wait(200); await t.p.goBack(); await t.wait(100)
  eq(await t.p.evaluate(() => document.querySelector('#drawer').classList.contains('on')), false)
  ok(await t.p.evaluate(() => !!window.__t))
})

// ---- average: files, tabs, search, run
test('json opens as a temp tab and turns real when edited', async t => {
  await t.open('a.json', '{}'); await t.open('b.json', '{}')
  const tabs = () => t.p.evaluate(() => __t.app.tabs.map(x => x.path + (x.temp ? '*' : '')))
  eq(await tabs(), ['main.js', 'b.json*']); await t.sym(','); eq(await tabs(), ['main.js', 'b.json'])
  await t.open('a.json'); eq(await tabs(), ['main.js', 'b.json', 'a.json*'])
})
test('opening an open file jumps to it, no duplicate', async t => {
  await t.open('x.js', 'a'); await t.open('main.js')
  await t.tap('[aria-label=menu]'); await t.wait(200); await t.tap('[data-path="x.js"].row'); await t.wait(200)
  eq(await t.p.evaluate(() => [__t.app.tabs.map(x => x.path), __t.app.active]), [['main.js', 'x.js'], 'x.js'])
})
test('same names show their folder', async t => {
  await t.open('a/i.js', '1'); await t.open('b/i.js', '2')
  eq(await t.p.locator('#tabs .fo').allTextContents(), ['a', 'b'])
})
test('new file through the drawer, then delete and undo', async t => {
  await t.tap('[aria-label=menu]'); await t.wait(200); await t.tap('[aria-label="new file"]')
  await t.p.locator('.dlg input').fill('src/deep/new.js'); await t.tap('.dlg .main'); await t.wait(100)
  eq(await t.p.evaluate(() => __t.app.active), 'src/deep/new.js')
  await t.key('k'); await t.wait(600)
  await t.tap('[aria-label=menu]'); await t.wait(200); await t.tap('.row.sel .mini'); await t.tap('.mi.danger'); await t.wait(100)
  eq(await t.p.evaluate(() => __t.app.files.has('src/deep/new.js')), false)
  await t.tap('.toast button'); await t.wait(200)
  eq(await t.p.evaluate(() => [__t.app.active, __t.textOf('src/deep/new.js')]), ['src/deep/new.js', 'k'])
  await t.p.reload(); await t.ready(); eq(await t.text(), 'k')
})
test('rename keeps text, tab and undo, and changes the language', async t => {
  await t.setDoc('ab', 2); await t.key('c')
  await t.tap('[aria-label=menu]'); await t.wait(200); await t.tap('.row.sel .mini'); await t.tap('.mi:has-text("rename")')
  await t.p.locator('.dlg input').fill('other.js'); await t.tap('.dlg .main'); await t.wait(200)
  eq(await t.p.evaluate(() => [__t.app.active, __t.textOf('other.js'), __t.app.files.has('main.js')]), ['other.js', 'abc', false])
  await t.p.mouse.click(350, 300); await t.wait(200); await t.tap('.k-un'); eq(await t.text(), 'ab')
  await t.p.waitForTimeout(500); await t.p.reload(); await t.ready(); eq(await t.text(), 'ab')
})
test('folders nest, open, close, and hold for their menu', async t => {
  await t.open('a/b/c.js', '1'); await t.open('a/d.js', '2'); await t.p.evaluate(() => { __t.app.open.clear() }); const rows = () => t.p.locator('.row').evaluateAll(e => e.map(x => x.dataset.path)); await t.tap('[aria-label=menu]'); await t.wait(200)
  eq(await rows(), ['a/', 'index.html', 'main.js', 'style.css']); await t.tap('[data-path="a/"]'); eq(await rows(), ['a/', 'a/b/', 'a/d.js', 'index.html', 'main.js', 'style.css']); await t.tap('[data-path="a/b/"]'); eq((await rows())[2], 'a/b/c.js'); await t.tap('[data-path="a/"]'); eq((await rows()).length, 4)
  await t.hold('[data-path="a/"]', 500); await t.tap('.mi:has-text("rename")'); await t.p.locator('.dlg input').fill('z'); await t.tap('.dlg .main'); await t.wait(200); eq(await t.p.evaluate(() => [...__t.app.files.keys()].filter(p => p.includes('/')).sort().concat(__t.app.tabs.map(x => x.path))), ['z/b/c.js', 'z/d.js', 'main.js', 'z/b/c.js', 'z/d.js'])
})
test('rename onto an existing file is refused', async t => {
  await t.tap('[aria-label=menu]'); await t.wait(200); await t.tap('.row.sel .mini'); await t.tap('.mi:has-text("rename")')
  await t.p.locator('.dlg input').fill('style.css'); await t.tap('.dlg .main'); await t.wait(100)
  eq(await t.p.evaluate(() => [...__t.app.files.keys()].sort()), ['index.html', 'main.js', 'style.css'])
  ok((await t.p.locator('.toast').textContent()).includes('already'))
})
test('hold peeks, release closes, slide to dots opens the menu', async t => {
  await t.tap('[aria-label=menu]'); await t.wait(200)
  const [x, y] = await t.mid('.row[data-path="style.css"]')
  await t.T.down(1, x, y); await t.wait(500); eq(await t.p.locator('.peek').count(), 1); await t.T.up(1); await t.wait(80)
  eq(await t.p.evaluate(() => [document.querySelectorAll('.peek').length, __t.app.active, document.querySelector('#drawer').classList.contains('on')]), [0, 'main.js', true])
  await t.T.down(1, x, y); await t.wait(500); const [a, b] = await t.mid('.pkm'); await t.T.move(1, a, b); await t.wait(50); await t.T.up(1); await t.wait(120)
  ok(await t.p.locator('.mi:has-text("duplicate")').count())
})
test('search all files, replace all, one undo brings all back', async t => {
  await t.open('a.js', 'foo foo\nbar'); await t.open('b.js', 'xfoo'); await t.p.evaluate(() => __t.app.files.set('c.js', { path: 'c.js', text: 'foo' }))
  await t.tap('[aria-label=search]'); await t.p.locator('#find input').first().fill('foo'); await t.tap('[data-a="1"]'); await t.wait(200)
  ok((await t.p.locator('.finfo').textContent()).startsWith('4 in 3'))
  await t.tap('[data-f=rep]'); await t.p.locator('#find input').nth(1).fill('zz'); await t.tap('#rall'); await t.wait(50)
  eq(await t.p.locator('.fi-r ins').count(), 4); await t.tap('#apply'); await t.wait(200)
  const all = () => t.p.evaluate(() => ['a.js', 'b.js', 'c.js'].map(__t.textOf))
  eq(await all(), ['zz zz\nbar', 'xzz', 'zz'])
  await t.tap('.k-un'); await t.wait(100); eq(await all(), ['foo foo\nbar', 'xfoo', 'foo'])
  await t.hold('.k-un', 600); await t.wait(100); eq(await all(), ['zz zz\nbar', 'xzz', 'zz'])
})
test('search result tap jumps and the panel stays', async t => {
  await t.open('a.js', 'q\n'.repeat(200) + 'needle'); await t.tap('[aria-label=search]'); await t.p.locator('#find input').first().fill('needle'); await t.wait(200)
  await t.tap('.fi-r'); eq(await t.sel(), [400, 406]); eq(await t.p.locator('#find').isVisible(), true)
  ok(await t.p.evaluate(() => { const v = __t.app.view, c = v.coordsAtPos(400), b = v.scrollDOM.getBoundingClientRect(); return c && c.top > b.top && c.bottom < b.bottom }))
})
test('selected text fills the search box', async t => {
  await t.setDoc('hello world'); await t.dbl('.cm-line'); const [a, b] = await t.sel(); ok(b > a)
  await t.tap('[aria-label=search]'); ok(['hello', 'world'].includes(await t.p.locator('#find input').first().inputValue()))
})
test('bad regex says so and does not throw', async t => {
  await t.tap('[aria-label=search]'); await t.tap('[data-f=re]'); for (const r of ['(', '[', '*', '\\', '(?<', 'a{2,1}']) { await t.p.locator('#find input').first().fill(r); await t.wait(120); eq(await t.p.locator('.finfo').textContent(), 'not a valid regex') }
  for (const r of ['^', '$', 'x*', '(?=a)', '']) { await t.p.locator('#find input').first().fill(r); await t.wait(120) }
})
test('run shows the page, logs and error lines that jump', async t => {
  await t.setDoc('console.log({a:[1,"x"]}, new Map([[1,2]]))\n\nnope()\n'); await t.tap('[aria-label=run]'); await t.wait(400); await t.tap('[aria-label=console]')
  const l = await t.p.locator('.ln').allTextContents(); eq(l[0], '{a: [1, "x"]} Map(1) {1 => 2}'); ok(/ReferenceError: nope is not defined.*main\.js:3/.test(l[1]), l[1])
  await t.tap('.src'); await t.wait(100); eq(await t.sel(), [44, 44]); eq(await t.p.locator('#preview').isVisible(), false)
}, { quiet: true })
test('error line in index.html is right too', async t => {
  await t.open('index.html', '<!DOCTYPE html>\n<html>\n<body>\n<script>\nlet a = 1\nboom()\n</script>\n</body></html>'); await t.setDoc('<!DOCTYPE html>\n<html>\n<body>\n<script>\nlet a = 1\nboom()\n</script>\n</body></html>')
  await t.tap('[aria-label=run]'); await t.wait(400); await t.tap('[aria-label=console]'); ok(/index\.html:6/.test(await t.p.locator('.ln').first().textContent()))
}, { quiet: true })
test('modules, css import, json fetch, images, storage and links work', async t => {
  await t.p.evaluate(() => {
    const f = o => { for (const p in o) __t.app.files.set(p, typeof o[p] === 'string' ? { path: p, text: o[p] } : { path: p, bin: o[p] }) }
    f({ 'index.html': '<!doctype html><head><link rel=stylesheet href="css/a.css"></head><body><img id=i src="px.gif"><a href="two.html">go</a><script type="module" src="js/m.js"></script>',
      'css/a.css': '@import "b.css";\nbody{background:url(../px.gif)}', 'css/b.css': 'body{color:rgb(1,2,3)}', 'd.json': '{"k":7}',
      'js/m.js': 'import {x} from "./n.js"\nimport "../o.js"\nconst d=await (await fetch("d.json")).json()\nconst l=await import("./lazy.js")\nlocalStorage.n=(+localStorage.n||0)+1\nconsole.log(x,d.k,l.z,localStorage.getItem("n"),getComputedStyle(document.body).color,getComputedStyle(document.body).backgroundImage.slice(0,14),document.getElementById("i").naturalWidth)',
      'js/n.js': 'export {y as x} from "./p.js"', 'js/p.js': 'import * as n from "./n.js"\nexport const y=5', 'o.js': 'console.log("o")', 'js/lazy.js': 'export const z=9', 'two.html': '<script>console.log("two",localStorage.n)</script>',
      'px.gif': Uint8Array.from(atob('R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=='), c => c.charCodeAt(0)) })
    __t.openFile('index.html')
  })
  await t.tap('[aria-label=run]'); await t.wait(600); await t.tap('[aria-label=console]')
  eq(await t.p.locator('.ln').allTextContents(), ['o', '5 7 9 1 rgb(1, 2, 3) url("data:imag 1'])
  await t.tap('[aria-label="run again"]'); await t.wait(500); ok((await t.p.locator('.ln').nth(1).textContent()).includes('5 7 9 2'))
  await t.p.frameLocator('iframe').locator('a').tap(); await t.wait(400); eq(await t.p.locator('.ln').allTextContents(), ['two 2'])
})
test('preview cannot reach the editor', async t => {
  await t.setDoc('try{console.log(parent.document.title)}catch(e){console.log("blocked")}\ntry{indexedDB.open("solace").onerror=()=>{}}catch(e){console.log("blocked")}'); await t.tap('[aria-label=run]'); await t.wait(300); await t.tap('[aria-label=console]'); eq((await t.p.locator('.ln').allTextContents()).join().replace(/^2/, ''), 'blocked')
}, { quiet: true })
test('an endless loop gets stopped and the editor survives', async t => {
  await t.setDoc('let n = 0\nwhile (true) {\n  n++\n}'); await t.tap('[aria-label=run]'); t.p.setDefaultTimeout(15000); await t.p.locator('#preview').waitFor(); await t.wait(200); await t.tap('[aria-label=console]'); await t.p.waitForSelector('.ln'); ok(/stopped a loop.*main\.js:2/.test(await t.p.locator('.ln').textContent())); await t.tap('[aria-label="close preview"]'); await t.key('a')
}, { quiet: true })
test('log spam does not kill it', async t => {
  await t.setDoc('for(let i=0;i<50000;i++)console.log(i)\nsetInterval(()=>{for(let i=0;i<900;i++)console.log("s"+i)},16)'); await t.tap('[aria-label=run]'); await t.wait(900); await t.tap('[aria-label=console]'); await t.wait(200); ok(await t.p.locator('.ln').count() <= 1000); await t.tap('[aria-label="close preview"]'); eq(await t.p.locator('#preview').isVisible(), false)
})
test('project delete asks, others stay', async t => {
  await t.p.evaluate(async () => { }); await t.tap('[aria-label=menu]'); await t.wait(200); await t.tap('[aria-label="new project"]'); await t.p.locator('.dlg input').fill('two'); await t.tap('.dlg .main'); await t.wait(400)
  eq(await t.p.evaluate(() => __t.app.project.name), 'two'); await t.tap('[aria-label=menu]'); await t.wait(200)
  await t.tap('.seg:has-text("projects")'); await t.tap('.pr.sel .mini'); await t.tap('.mi.danger'); await t.tap('.dlg .tb:not(.danger)'); eq(await t.p.evaluate(() => __t.app.projects.length), 2)
  await t.tap('.pr.sel .mini'); await t.tap('.mi.danger'); await t.tap('.dlg .danger'); await t.wait(200); eq(await t.p.evaluate(() => [__t.app.projects.length, __t.app.project.name]), [1, 'hello'])
})
test('delete every project, app still works', async t => {
  await t.tap('[aria-label=menu]'); await t.wait(200); await t.tap('.seg:has-text("projects")'); await t.tap('.pr.sel .mini'); await t.tap('.mi.danger'); await t.tap('.dlg .danger'); await t.wait(200)
  await t.p.mouse.click(350, 300); await t.wait(200); for (const s of ['[aria-label=run]', '[aria-label="open a file"]']) await t.tap(s); await t.p.locator('#quick input').fill('zz'); await t.p.keyboard.press('Enter'); await t.p.keyboard.press('Escape')
  await t.key('a'); await t.tap('.k-un'); await t.tap('.k-left'); await t.dbl('.stick.l'); await t.tap('[aria-label=search]'); await t.key('a'); await t.wait(150); await t.p.keyboard.press('Escape')
  await t.p.reload(); await t.p.waitForSelector('body.up'); await t.wait(200); ok(await t.p.evaluate(() => __t.app.projects.length >= 1))
})
test('zip out and back in is identical', async t => {
  await t.p.evaluate(() => { __t.app.files.set('ü/ø 1.txt', { path: 'ü/ø 1.txt', text: 'héllo\n' }); __t.app.files.set('b.bin', { path: 'b.bin', bin: new Uint8Array([0, 255, 1, 0]) }); __t.app.files.set('empty/', { path: 'empty/' }) })
  await t.p.evaluate(() => Promise.all([...__t.app.files.values()].map(f => new Promise(r => { const q = indexedDB.open('solace'); q.onsuccess = () => { const x = q.result.transaction('files', 'readwrite'); x.objectStore('files').put({ pid: __t.app.project.id, ...f }); x.oncomplete = r } }))))
  await t.tap('[aria-label=menu]'); await t.wait(200); await t.tap('[aria-label="project menu"]'); const [d] = await Promise.all([t.p.waitForEvent('download'), t.tap('.mi:has-text("export")')]); const f = '/tmp/t-' + process.pid + '.zip'; await d.saveAs(f)
  eq(d.suggestedFilename(), 'hello.zip')
  const before = await t.p.evaluate(() => [...__t.app.files.values()].map(f => [f.path, f.text ?? [...(f.bin || [])]]).sort())
  const [ch] = await Promise.all([t.p.waitForEvent('filechooser'), t.tap('[aria-label="import a zip"]')]); await ch.setFiles(f); await t.wait(500)
  eq(await t.p.evaluate(() => __t.app.project.name), 'hello 2'); eq(await t.p.evaluate(() => [...__t.app.files.values()].map(f => [f.path, f.text ?? [...(f.bin || [])]]).sort()), before); fs.unlinkSync(f)
})
test('junk zip is refused quietly', async t => {
  await t.tap('[aria-label=menu]'); await t.wait(200)
  for (const b of [Buffer.from('not a zip'), Buffer.alloc(0), Buffer.from('PK\x05\x06' + '\0'.repeat(18))]) { const [ch] = await Promise.all([t.p.waitForEvent('filechooser'), t.tap('[aria-label="import a zip"]')]); await ch.setFiles({ name: 'x.zip', mimeType: 'application/zip', buffer: b }); await t.wait(150); ok(await t.p.locator('.toast').count()) }
  eq(await t.p.evaluate(() => __t.app.projects.length), 1)
})
test('settings apply live, search filters, survive reload', async t => {
  await t.tap('[aria-label=menu]'); await t.wait(200); await t.tap('[aria-label=settings]'); await t.wait(100); await t.tap('.dd'); await t.tap('.mi:has-text("Dracula")')
  eq(await t.p.locator('.menu').count(), 1); eq(await t.p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--kw')), '#ff79c6'); await t.p.goBack()
  await t.p.locator('#settings input').fill('wrap'); eq(await t.p.locator('.sr:visible').count(), 1); await t.tap('.sr:visible .sw'); ok(!(await t.p.locator('.cm-lineWrapping').count())); await t.wait(400); await t.p.reload(); await t.ready(); eq(await t.p.evaluate(() => [__t.app.settings.theme, __t.app.settings.wrap]), ['dracula', false]); ok(!(await t.p.locator('.cm-lineWrapping').count()))
})
test('every text has its own size and one size moves them all', async t => {
  const row = n => t.p.locator('#settings .sr').filter({ has: t.p.locator('.sl', { hasText: new RegExp('^' + n) }) }), hit = async (n, b, times) => { for (let i = 0; i < times; i++) await row(n).locator(`[aria-label=${b}]`).click() }, px = q => t.p.evaluate(q => parseFloat(getComputedStyle(document.querySelector(q)).fontSize), q)
  await t.cmd('settings'); eq(await Promise.all(['.cm-editor', 'legend', '.sl', '.sl small', '.tab', '.cm-gutters'].map(px)), [13, 13, 13, 11, 13, 13])
  await hit('everything', 'less', 5); eq(await Promise.all(['.cm-editor', 'legend', '.cm-gutters'].map(px)), [8, 10, 8]); eq(await row('titles').locator('.nv').textContent(), '10')
  await hit('tabs', 'less', 2); eq(await px('.tab'), 6); eq(await px('legend'), 10); await t.wait(400); await t.p.reload(); await t.ready(); eq(await Promise.all(['.cm-editor', '.tab'].map(px)), [8, 6])
  await t.cmd('settings'); await row('undo the').locator('button').click(); eq(await row('tabs').locator('.nv').textContent(), '8'); eq(await px('.tab'), 8)
  await t.p.evaluate(() => { const s = __t.app.settings; s.sizes = {}; s.text = 13; s.uiSize = 11; s.font = 16 }); await hit('row height', 'less', 1); await t.wait(400); await t.p.reload(); await t.ready(); eq(await Promise.all(['.cm-editor', '.tab'].map(px)), [16, 11])
})
test('settings tabs follow the scroll and jump', async t => {
  await t.tap('[aria-label=menu]'); await t.wait(200); await t.tap('[aria-label=settings]'); await t.wait(100); await t.tap('.stabs .seg:has-text("files")'); await t.wait(700); eq(await t.p.locator('.stabs .on').textContent(), 'files'); await t.p.evaluate(() => { document.querySelector('.sbody').scrollTop = 0 }); await t.wait(100); eq(await t.p.locator('.stabs .on').textContent(), 'look')
})

// ---- tryhard: keyboard, sticks, speed
test('hold for symbol, flick for capital, shift and caps', async t => {
  await t.setDoc(''); await t.hold('[data-k=q]', 420); await t.flick('[data-k=q]', 0, -30); await t.tap('.k-shift'); await t.key('w'); await t.key('w'); await t.tap('.k-shift'); await t.tap('.k-shift'); await t.key('e'); await t.key('e'); await t.wait(400); await t.tap('.k-shift'); await t.key('e'); eq(await t.text(), '1QWwEEe')
})
test('fast two thumb typing keeps its order', async t => {
  await t.setDoc(''); const s = 'thequickbrownfox'; let prev = null
  for (let i = 0; i < s.length; i++) { const [x, y] = await t.mid(`[data-k=${s[i]}]`); await t.T.down(i % 2, x, y); if (prev !== null) await t.T.up(prev); prev = i % 2 }
  await t.T.up(prev); eq(await t.text(), s)
})
test('backspace repeats while held', async t => { await t.setDoc('a'.repeat(300), 300); await t.hold('.k-bs', 800); const n = (await t.text()).length; ok(n < 296 && n > 100, n) })
test('brackets close, wrap a selection, and delete together', async t => {
  await t.setDoc(''); await t.sym('('); eq(await t.text(), '()'); await t.tap('.k-bs'); eq(await t.text(), ''); await t.setDoc('abc'); await t.p.evaluate(() => __t.app.view.dispatch({ selection: { anchor: 0, head: 3 } })); await t.sym('('); eq(await t.text(), '(abc)'); eq(await t.sel(), [1, 4])
})
test('enter indents inside braces', async t => { await t.setDoc('if(a){}', 6); await t.tap('.k-en'); eq(await t.text(), 'if(a){\n  \n}') })
test('arrow taps, holds, slides up and down, icon turns back', async t => {
  await t.setDoc('abcd\nabcd\nabcd', 7); await t.tap('.k-left'); eq(await t.sel(), [6, 6]); await t.tap('.k-right'); eq(await t.sel(), [7, 7])
  const [x, y] = await t.mid('.k-left'); await t.T.down(1, x, y); await t.T.move(1, x, y - 22); eq(await t.p.evaluate(() => document.querySelector('.k-left').dataset.w), 'up'); await t.T.up(1); eq(await t.sel(), [2, 2]); eq(await t.p.evaluate(() => document.querySelector('.k-left').dataset.w), undefined)
  await t.T.down(1, x, y); await t.T.move(1, x, y + 22); await t.T.up(1); eq(await t.sel(), [7, 7])
  await t.setDoc('a'.repeat(100), 100); await t.hold('.k-left', 700); const [p] = await t.sel(); ok(p < 97 && p > 60, p)
})
test('html symbols switch inside script and style', async t => {
  await t.open('p.html', '<p></p><style>a{}</style><script>let a</script>'); await t.wait(250); const first = () => t.p.evaluate(() => document.querySelector('.strip .sy').dataset.s)
  eq(await first(), '<'); await t.at(37); eq(await first(), '('); await t.at(16); eq(await first(), ':'); await t.at(2); eq(await first(), '<')
})
test('one stick moves the cursor, both split it, sticks keep to their ends', async t => {
  await t.setDoc(('x'.repeat(37) + '\n').repeat(20), 420); const [lx, ly] = await t.mid('.stick.l'), [rx, ry] = await t.mid('.stick.r')
  await t.T.down(1, lx, ly); await t.T.move(1, lx + 28, ly); await t.wait(300); eq(await t.p.evaluate(() => document.querySelector('.stick.l').className), 'stick l live g2'); let [a, b] = await t.sel(); ok(a === b && a > 422, a)
  await t.T.down(2, rx, ry); await t.T.move(2, rx, ry + 28); await t.T.move(1, lx, ly - 28); await t.wait(300)
  eq(await t.p.evaluate(() => [document.querySelector('.stick.l').className, document.querySelector('.stick.r').className]), ['stick l live g2', 'stick r live g1']); eq(await t.p.locator('.cur').count(), 2)
  await t.T.up(1); await t.wait(30); ok((await t.p.evaluate(() => document.querySelector('.stick.r').className)).includes('g2')); await t.T.up(2); await t.wait(30);[a, b] = await t.sel(); ok(b - a > 80, [a, b])
  await t.T.down(1, lx, ly); await t.T.move(1, lx + 20, ly); await t.wait(200); await t.T.up(1); const [c, d] = await t.sel(); ok(c > a && d === b, 'left stick moved the wrong end')
  await t.T.down(2, rx, ry); await t.T.move(2, rx - 20, ry); await t.wait(200); await t.T.up(2); const [e, f] = await t.sel(); ok(e === c && f < d, 'right stick moved the wrong end')
})
test('stick crossing ends then lets left be left again', async t => {
  await t.setDoc('x'.repeat(200)); await t.p.evaluate(() => __t.app.view.dispatch({ selection: { anchor: 20, head: 24 } })); const [lx, ly] = await t.mid('.stick.l')
  await t.T.down(1, lx, ly); await t.T.move(1, lx + 29, ly); await t.wait(500); await t.T.up(1); const [a, b] = await t.sel(); eq(a, 24); ok(b > 26)
  await t.T.down(1, lx, ly); await t.T.move(1, lx - 24, ly); await t.wait(200); await t.T.up(1); const [c, d] = await t.sel(); ok(c < 24 && d === b, [c, d])
})
test('back while a finger is on a stick or key leaves nothing stuck', async t => {
  await t.setDoc('x'.repeat(3000), 1500); await t.tap('.cm-line'); const [x, y] = await t.mid('.stick.l'); await t.T.down(1, x, y); await t.T.move(1, x + 25, y); await t.wait(100); await t.p.goBack(); await t.wait(80); const a = await t.sel(); await t.wait(200); eq(await t.sel(), a); eq(await t.p.locator('.stick.live').count(), 0); await t.T.up(1)
  await t.p.evaluate(() => {}); const [u, v] = await t.mid('.stick.l'); await t.T.down(1, u, v); await t.T.move(1, u + 25, v); await t.wait(150); await t.T.up(1); ok((await t.sel())[0] !== a[0], 'stick is dead'); await t.tap('#kbopen')
  const [bx, by] = await t.mid('.k-bs'); await t.T.down(1, bx, by); await t.wait(500); await t.p.goBack(); await t.wait(80); const n = (await t.text()).length; await t.wait(250); eq((await t.text()).length, n); await t.T.up(1)
})
test('a small push is slow, a full push is fast, a slanted one stays on its line', async t => {
  const go = async (dx, dy) => { await t.setDoc(('x'.repeat(400) + '\n').repeat(9), 100); const [x, y] = await t.mid('.stick.r'); await t.T.down(1, x, y); await t.T.move(1, x + dx, y + dy); await t.wait(600); await t.T.up(1); return (await t.sel())[0] - 100 }
  const slow = await go(10, 0), fast = await go(29, 0), edge = await go(27, 9); ok(slow >= 1 && slow < 8, slow); ok(fast > 18 && fast < 45, fast); ok(edge > 12 && edge < 45, edge)
})
test('the stick keeps its column through empty and blank rows', async t => {
  const l = 'x'.repeat(32), doc = [l, l, '', '    ', '', l, l, l].join('\n'), [x, y] = await t.mid('.stick.r')
  const at = () => t.p.evaluate(() => { const s = __t.app.view.state, p = s.selection.main.head, l = s.doc.lineAt(p); return [l.number, p - l.from] })
  const push = async (dx, dy, done) => { await t.T.down(1, x, y); await t.T.move(1, x + dx, y + dy); await t.p.waitForFunction(done); await t.T.up(1); return at() }
  const line = n => `(() => { const s = __t.app.view.state; return s.doc.lineAt(s.selection.main.head).number ${n} })()`
  await t.setDoc(doc, 10); let [, c] = await push(14, 20, line('>= 6')); ok(c > 10, c)
  await t.setDoc(doc, 25);[, c] = await push(-14, 20, line('>= 6')); ok(c > 10 && c < 25, c)
  await t.setDoc(doc, doc.length - 22);[, c] = await push(14, -20, line('<= 2')); ok(c > 10, c)
  await t.setDoc(doc, doc.length - 7);[, c] = await push(-14, -20, line('<= 2')); ok(c > 10 && c < 25, c)
  await t.setDoc(doc, 20); let n; [n, c] = await push(0, 18, line('>= 3')); eq([n, c], [3, 0]);[n, c] = await push(0, 18, line('>= 6')); eq(c, 20)
})
test('a slanted push slides along the first row', async t => {
  const l = 'x'.repeat(32), [x, y] = await t.mid('.stick.r')
  for (const [from, dy] of [[5, -20]]) { await t.setDoc(l + '\n' + l, from); await t.T.down(1, x, y); await t.T.move(1, x + 14, y + dy); await t.wait(700); await t.T.up(1); const [a] = await t.sel(), c = a % 33; ok((a < 33) === (dy < 0) && c > 7 && c < 30, a) }
})
// where the drawn cursor is, in columns and rows from the first letter, and the real one
const spot = t => t.p.evaluate(() => {
  const v = __t.app.view, e = __t.cm.ends(v.state), c = document.querySelector('.cur').getBoundingClientRect(), z = v.coordsAtPos(0, 1), w = v.defaultCharacterWidth
  return { col: +((c.left + 1 - z.left) / w).toFixed(2), row: +((c.top - z.top) / v.defaultLineHeight).toFixed(1), over: e.h.over, down: e.h.down, pos: e.h.pos }
})
const drag = async (t, side, dx, dy, ms) => { const [x, y] = await t.mid('.stick.' + side); await t.T.down(1, x, y); await t.T.move(1, x + dx, y + dy); await t.wait(ms); await t.T.up(1); await t.wait(180) }
test('stick goes past the end of a line and types there, one undo', async t => {
  await t.setDoc('ab\ncd', 2); await drag(t, 'r', 24, 0, 350); const s = await spot(t); ok(s.over > 3 && s.down === 0 && s.pos === 2, JSON.stringify(s)); eq([s.col, s.row], [2 + s.over, 0]); eq(await t.text(), 'ab\ncd')
  await t.key('x'); await t.key('y'); eq(await t.text(), 'ab' + ' '.repeat(s.over) + 'xy\ncd'); await t.wait(50); eq((await spot(t)).col, 4 + s.over); await t.tap('.k-un'); eq(await t.text(), 'ab\ncd')
})
test('stick goes left and right only on its own line', async t => {
  await t.setDoc('abc\nabc\nabc', 5); await drag(t, 'l', -29, 0, 500); eq((await spot(t)).pos, 4); await drag(t, 'l', 29, 0, 2200); const s = await spot(t); eq([s.pos, s.row], [7, 1]); ok(s.over > 25, s.over)
  ok(await t.p.evaluate(() => document.querySelector('.cur').getBoundingClientRect().right <= innerWidth)); await t.key('z'); eq((await t.text()).split('\n').map(l => l.length), [3, 4 + s.over, 3]); eq(await t.p.evaluate(() => __t.app.view.contentHeight < 200 && __t.app.view.lineBlockAt(4).height < 25), true, 'a letter at the edge wrapped')
})
test('stick goes below the last line, letters land on that row', async t => {
  await t.setDoc('abcdef\nabcdef', 11); await drag(t, 'r', 0, 26, 400); const s = await spot(t); ok(s.down > 1, JSON.stringify(s)); eq([s.col, s.row, s.over], [4, 1 + s.down, 4]); eq(await t.text(), 'abcdef\nabcdef')
  await t.key('q'); eq(await t.text(), 'abcdef\nabcdef' + '\n'.repeat(s.down) + '    q'); await t.tap('.k-un'); eq(await t.text(), 'abcdef\nabcdef')
  await t.setDoc('abcdef\nabcdef', 11); await drag(t, 'r', 0, 26, 400); await drag(t, 'r', 0, -26, 900); const u = await spot(t); eq([u.col, u.row, u.pos], [4, 0, 4])
  await t.setDoc('ab', 1); await drag(t, 'r', 0, 26, 300); const d = (await spot(t)).down; await t.tap('.k-en'); eq(await t.text(), 'ab' + '\n'.repeat(d + 1)); eq(await t.sel(), [3 + d, 3 + d])
})
test('stick never lands between two letters', async t => {
  await t.setDoc('abcdefghij\n\twide\n漢字漢字 x\n🙂🙂 y\n\nabcdefghijkl', 7); const [x, y] = await t.mid('.stick.r'), seen = []
  await t.T.down(1, x, y); for (let i = 0; i < 24; i++) { await t.T.move(1, x + [9, -7, 4][i % 3], y + (i < 12 ? 16 : -16)); await t.wait(90); seen.push(await t.p.evaluate(() => { const v = __t.app.view, c = __t.cm.ends(v.state).h, l = v.state.doc.lineAt(c.pos), code = l.text.charCodeAt(c.pos - l.from); return [(c.over || c.down) && c.pos !== l.to, code >= 0xdc00 && code < 0xe000, Number.isInteger(c.over)] })) }
  await t.T.up(1); for (const s of seen) eq([!!s[0], s[1], s[2]], [false, false, true])
})
test('a long wrapped line: the stick runs through its rows, then out past the end', async t => {
  await t.setDoc('x'.repeat(60) + '\nq', 36); await drag(t, 'r', 24, 0, 700); const a = await spot(t); ok(a.pos > 42 && a.row === 1 && !a.over, JSON.stringify(a)); await t.at(58); await drag(t, 'r', 24, 0, 500); const b = await spot(t); ok(b.pos === 60 && b.over > 2 && b.row === 1, JSON.stringify(b))
})
test('without wrap the page follows the cursor out', async t => {
  await t.p.evaluate(() => { __t.app.settings.wrap = false; __t.cm.configure({ wrap: false }); __t.app.view.dispatch({ effects: __t.cm.reconf() }) }); await t.setDoc('x'.repeat(120) + '\nab', 123); await t.wait(100); await drag(t, 'r', 29, 0, 1800); const s = await spot(t); ok(s.over > 45, s.over)
  const [l, r, w] = await t.p.evaluate(() => { const c = document.querySelector('.cur').getBoundingClientRect(); return [c.left, c.right, __t.app.view.scrollDOM.scrollLeft] }); ok(l > 30 && r < 360 && w > 50, [l, r, w]); await drag(t, 'r', -29, 0, 3000); eq((await spot(t)).pos, 121); eq(await t.p.evaluate(() => __t.app.view.scrollDOM.scrollLeft), 0)
})
test('arrows and backspace come back to the text from out there', async t => {
  const out = async (doc, at, dx, dy) => { await t.setDoc(doc, at); await drag(t, 'r', dx, dy, 350); return spot(t) }
  let s = await out('ab\ncdefghijklmnop', 2, 22, 0); ok(s.over > 1); await t.tap('.k-left'); eq([await t.sel(), (await spot(t)).over], [[2, 2], 0]); await t.tap('.k-left'); eq(await t.sel(), [1, 1])
  await out('ab\ncd', 2, 22, 0); await t.tap('.k-right'); eq(await t.sel(), [3, 3])
  s = await out('ab\n' + 'c'.repeat(38), 2, 22, 0); await t.p.evaluate(() => __t.step('down')); eq(await t.sel(), [5 + s.over, 5 + s.over]); await t.p.evaluate(() => __t.step('up')); eq(await t.sel(), [2, 2])
  await out('abcd\nabcd', 7, 0, 26); await t.p.evaluate(() => __t.step('up')); eq(await t.sel(), [7, 7]); s = await out('ab', 2, 0, 26); await t.tap('.k-left'); eq([await t.sel(), (await spot(t)).down], [[2, 2], 0])
  s = await out('ab\ncd', 2, 22, 0); await t.tap('.k-bs'); eq([await t.text(), (await spot(t)).over], ['ab\ncd', s.over - 1]); for (let i = 0; i < s.over; i++) await t.tap('.k-bs'); eq(await t.text(), 'a\ncd')
  await out('ab\ncd', 2, 22, 0); const e = (await spot(t)).over; await t.sym('('); eq(await t.text(), 'ab' + ' '.repeat(e) + '()\ncd'); await out('ab\ncd', 2, 22, 0); await t.tap('.k-tab'); eq((await t.text()).split('\n')[0].length % 2, 0)
})
test('selecting from out there takes only real text', async t => {
  await t.setDoc('ab\ncdef\ngh', 2); await drag(t, 'l', 22, 0, 350); const [lx, ly] = await t.mid('.stick.l'), [rx, ry] = await t.mid('.stick.r'); await t.T.down(1, lx, ly); await t.T.move(1, lx + 6.5, ly); await t.T.down(2, rx, ry); await t.T.move(2, rx, ry + 20); await t.wait(400); await t.T.up(2); await t.T.up(1); await t.wait(150)
  eq(await t.p.locator('.cur').count(), 2); const [a, b] = await t.sel(); ok(a === 2 && b >= 7, [a, b]); await t.cmd('copy'); eq(await t.p.evaluate(() => navigator.clipboard.readText()), 'ab\ncdef\ngh'.slice(a, b))
})
test('both arrows dragged down hide the sticks, up brings them back, cursor stays', async t => {
  await t.setDoc('abcd\nabcd\nabcd', 7); const both = async (d, first = 0) => { const [ax, ay] = await t.mid('.k-left'), [bx, by] = await t.mid('.k-right'); await t.T.down(1, ax, ay); if (first) await t.wait(first); await t.T.down(2, bx, by); for (let i = 1; i <= 4; i++) { await t.T.move(1, ax, ay + d * i / 4); await t.T.move(2, bx, by + d * i / 4) } await t.wait(450); await t.T.up(1); await t.T.up(2); await t.wait(60) }
  const box = q => t.p.locator(q).first().boundingBox(), look = async () => [await t.p.locator('.stick:visible').count(), Math.round((await box('#kb')).height), await t.sel()], q0 = await box('[data-k=q]'), [, h0] = await look()
  await both(26, 60); const [n, h1, sel] = await look(); eq([n, sel], [0, [7, 7]]); ok(h0 - h1 >= 38, [h0, h1]); eq((await box('[data-k=q]')).height, q0.height); const sp = await box('.k-sp'), kb = await box('#kb'); ok(kb.y + kb.height - sp.y - sp.height <= 2 && sp.width > 200, 'still wasted'); eq(await t.p.evaluate(() => Object.keys(document.querySelector('.k-left').dataset)), [])
  await t.wait(300); await t.p.reload(); await t.ready(); eq((await look()).slice(0, 2), [0, h1]); await t.at(7); await both(26); eq((await look())[0], 0); await both(-26); eq(await look(), [2, h0, [7, 7]])
  await t.key('x'); await t.tap('.k-left'); eq(await t.sel(), [7, 7])
})
test('two arrows without a drag together are still just arrows', async t => {
  await t.setDoc('x'.repeat(30), 10); const [ax, ay] = await t.mid('.k-left'), [bx, by] = await t.mid('.k-right'); await t.T.down(1, ax, ay); await t.T.down(2, bx, by); await t.T.up(1); await t.T.up(2); eq(await t.sel(), [10, 10]); await t.T.down(1, ax, ay); await t.T.down(2, bx, by); await t.T.move(1, ax, ay + 26); await t.T.move(2, bx, by - 26); await t.wait(400); await t.T.up(1); await t.T.up(2); eq(await t.p.locator('.stick:visible').count(), 2); eq(await t.sel(), [9, 9])
})
test('sticks can be switched back on in settings, and resizing without them does not jump', async t => {
  await t.p.evaluate(() => { __t.app.settings.sticks = false }); await t.cmd('settings'); const sw = t.p.locator('#settings .sr', { hasText: 'joysticks' }).locator('button').first(); eq(await sw.getAttribute('aria-checked'), 'false'); await sw.click(); await t.p.goBack(); await t.wait(80); eq(await t.p.locator('.stick:visible').count(), 2)
  await t.cmd('settings'); await sw.click(); await t.p.goBack(); await t.wait(80); const h = () => t.p.evaluate(() => document.querySelector('#kb').offsetHeight), a = await h(), [x, y] = await t.mid('.handle'); await t.T.down(1, x, y); await t.T.move(1, x, y - 10); await t.T.up(1); ok(Math.abs(await h() - a - 10) < 5, [a, await h()])
})
test('android keyboard types out there too', async t => {
  await t.setDoc('ab\ncd', 2); await android(t); await t.at(2); await drag(t, 'r', 22, 0, 350); const s = await spot(t); ok(s.over > 1); await t.p.keyboard.type('hey'); eq(await t.text(), 'ab' + ' '.repeat(s.over) + 'hey\ncd')
  await t.setDoc('ab\ncd', 2); await drag(t, 'r', 22, 0, 350); const o = (await spot(t)).over; for (const x of ['h', 'he', 'hey']) await t.cdp.send('Input.imeSetComposition', { text: x, selectionStart: x.length, selectionEnd: x.length }); await t.cdp.send('Input.insertText', { text: 'hey' }); await t.wait(80); eq(await t.text(), 'ab' + ' '.repeat(o) + 'hey\ncd')
})
// rows of each line, the text's left edge on each and the marks
const lines = t => t.p.evaluate(() => [...document.querySelectorAll('.cm-line')].map(e => { const w = __t.app.view.defaultCharacterWidth, L = e.getBoundingClientRect().left + 4, r = document.createRange(); r.selectNodeContents(e); const rows = new Map(); for (const q of r.getClientRects()) if (q.width > 1) { const k = Math.round(q.top); rows.set(k, Math.min(rows.get(k) ?? 1e9, q.left)) } return { rows: [...rows.values()].map(x => +((x - L) / w).toFixed(1)), n: +e.style.getPropertyValue('--n'), end: getComputedStyle(e, e.matches('.nl0') ? '::before' : '::after').content, h: Math.round(e.offsetHeight / __t.app.view.defaultLineHeight), dots: [...e.querySelectorAll('.ws')].map(x => x.textContent.length) } }))
test('spaces, line ends, indent lines and hanging rows like spck', async t => {
  await t.setDoc('a {\n    b c {\n        ' + 'word '.repeat(12) + 'x\n        \n\n    }\n}'); await t.wait(100); const l = await lines(t)
  eq(l.map(x => x.n), [0, 0, 1, 1, 0, 0, 0]); eq(l.map(x => x.end !== 'none'), [true, true, true, true, true, true, false]); eq(l.map(x => x.h), [1, 1, l[2].h, 1, 1, 1, 1]); ok(l[2].h > 1); eq(l[2].rows[0], 0); for (const x of l[2].rows.slice(1)) eq(x, 10); eq(l[1].dots, [4, 1, 1])
  await t.cmd('settings'); await t.p.locator('#settings .sr', { hasText: 'show spaces' }).locator('button').click(); await t.p.goBack(); await t.wait(80); const o = await lines(t); eq(o.map(x => x.dots.length + (x.end !== 'none')), [0, 0, 0, 0, 0, 0, 0]); eq(o[2].n, 1)
})
test('tabs stay as wide as they were, hanging or not', async t => {
  await t.open('t.lua', '\t\tlocal function abc(aaaaaaaa, bbbbbbbb, cccccccc, dddddddd)\tx\n\t\ty\n\tz\tq'); await t.wait(150); const at = await t.p.evaluate(() => { const v = __t.app.view, z = v.coordsAtPos(v.state.doc.line(3).from, 1).left, x = p => +((v.coordsAtPos(p, 1).left - z) / v.defaultCharacterWidth).toFixed(1), d = v.state.doc; return [x(1), x(2), x(d.line(2).from + 2), x(d.line(3).from + 1), x(d.line(3).from + 3)] }); eq(at, [4, 8, 8, 4, 8])
})
test('stick columns stay right on a hanging line', async t => {
  await t.setDoc('  ' + 'x'.repeat(50) + '\n\n' + 'y'.repeat(36), 45); await t.wait(100); const [x, y] = await t.mid('.stick.r'); const col = () => t.p.evaluate(() => { const v = __t.app.view, c = document.querySelector('.cur').getBoundingClientRect(); return +((c.left + 1 - v.coordsAtPos(0, 1).left) / v.defaultCharacterWidth).toFixed(1) })
  const a = await col(); await t.T.down(1, x, y); await t.T.move(1, x, y + 14); await t.p.waitForFunction(() => { const v = __t.app.view; return v.state.doc.lineAt(v.state.selection.main.head).number === 3 }); await t.T.up(1); await t.wait(180); eq(await col(), a)
})
test('position tag shows while moving then goes', async t => { await t.setDoc('x'.repeat(50)); const [x, y] = await t.mid('.stick.r'); await t.T.down(1, x, y); await t.T.move(1, x + 25, y); await t.wait(250); ok(/^1:\d+$/.test(await t.p.locator('#spot').textContent())); ok(await t.p.evaluate(() => document.querySelector('#spot').className === 'on')); await t.T.up(1); await t.wait(700); ok(await t.p.evaluate(() => document.querySelector('#spot').className === '')) })
test('double tap selects a word, hold opens the wheel, middle cancels', async t => {
  await t.setDoc('one two three', 5); await t.dbl('.stick.l'); eq(await t.sel(), [4, 7])
  const [x, y] = await t.mid('.stick.l'), wheel = async (dx, dy) => { await t.p.touchscreen.tap(x, y); await t.T.down(1, x, y); await t.wait(260); eq(await t.p.locator('.wheel').count(), 1); const r = await t.p.locator('.wheel').boundingBox(); ok(r.x >= 0 && r.x + r.width <= 360); if (dx || dy) { await t.T.move(1, x + dx / 2, y + dy / 2); await t.T.move(1, x + dx, y + dy) } await t.wait(30); const n = await t.p.locator('.wheel text').textContent(); await t.T.up(1); await t.wait(60); eq(await t.p.locator('.wheel').count(), 0); return n }
  const a = d => [Math.cos(d * Math.PI / 180) * 50, -Math.sin(d * Math.PI / 180) * 50]
  eq(await wheel(0, 0), ''); eq(await t.text(), 'one two three')
  eq(await wheel(...a(169)), 'copy'); eq(await wheel(...a(56)), 'duplicate'); eq(await t.text(), 'one twotwo three'); eq(await wheel(...a(146)), 'cut'); eq(await t.text(), 'one two three'); eq(await wheel(...a(124)), 'paste'); await t.wait(100); eq(await t.text(), 'one twotwo three')
  eq(await wheel(...a(34)), 'comment out'); eq(await t.text(), '// one twotwo three'); eq(await wheel(...a(101)), 'select line'); eq(await t.sel(), [0, 19]); eq(await wheel(...a(11)), 'find'); eq(await t.p.locator('#find').isVisible(), true)
})
test('select block grows', async t => { await t.setDoc('function a() {\n  if (x) {\n    y()\n  }\n}', 32); await t.cmd('select block'); const [a, b] = await t.sel(); await t.cmd('select block'); const [c, d] = await t.sel(); ok(a > c && b <= d) })
test('enter sits under backspace, space is short, sticks keep clear of the keys', async t => {
  for (const width of [320, 360, 412]) {
    await t.p.setViewportSize({ width, height: 740 }); await t.wait(80)
    const box = q => t.p.locator(q).first().boundingBox(), [en, bs, l, r, sw, ar, sh] = await Promise.all(['.k-en', '.k-bs', '.stick.l', '.stick.r', '.k-left', '.k-right', '.k-shift'].map(box)), sp = await box('.k-sp')
    ok(en.y >= bs.y + bs.height - 1); ok(sp.width > 30 && await t.p.locator('.k-sp .kf').evaluate(e => e.offsetHeight) < 27, sp.width); eq(await t.p.locator('.kr.bot .k').count(), 3); ok(l.width > 58 && Math.abs(l.width - l.height) < 1, l.width)
    ok(sw.x - l.x - l.width >= 7 && r.x - ar.x - ar.width >= 7 && l.x >= 7 && l.y - sh.y - sh.height >= 6, width)
  }
})
test('keyboard drags taller, shorter, to one row, and back', async t => {
  const hgt = () => t.p.evaluate(() => document.querySelector('#kb').offsetHeight); const h0 = await hgt(); ok(Math.abs(h0 - 223) < 3, h0)
  const drag = async d => { const [x, y] = await t.mid('.handle'); await t.T.down(1, x, y); for (let i = 1; i <= 8; i++) await t.T.move(1, x, y - d * i / 8); await t.T.up(1); await t.wait(50) }
  await drag(60); const h1 = await hgt(); ok(h1 > h0 + 50); await drag(-300); const m = await hgt(); ok(m < 60, m); await t.wait(300); await t.p.reload(); await t.ready(); eq(await hgt(), m); await drag(200); ok(await hgt() > 200)
})
test('hide and show the keyboard, sticks float', async t => {
  await t.cmd('hide keyboard'); eq(await t.p.locator('#kb').isVisible(), false); eq(await t.p.locator('#float .stick').count(), 2); await t.setDoc('x'.repeat(30)); const [x, y] = await t.mid('.stick.r'); await t.T.down(1, x, y); await t.T.move(1, x + 28, y); await t.wait(200); await t.T.up(1); ok((await t.sel())[0] > 1)
  await t.tap('#kbopen'); eq(await t.p.locator('#kb').isVisible(), true)
})
const android = async t => { await t.cmd('settings'); await t.p.locator('#settings .sr', { hasText: 'android keyboard' }).locator('button').click(); await t.p.goBack(); await t.wait(80); await t.tap('.cm-content') }
test('android keyboard mode and back', async t => {
  await t.setDoc('ab', 2); await android(t); await t.wait(100); eq(await t.p.evaluate(() => [document.activeElement.className.includes('cm-content'), document.activeElement.contentEditable]), [true, 'true']); await t.p.keyboard.type('c'); eq(await t.text(), 'abc'); await t.sym('('); eq(await t.text(), 'abc()'); await t.tap('.k-own'); await t.wait(80); eq(await t.p.evaluate(() => [document.activeElement.tagName, document.querySelector('.cm-content').contentEditable]), ['BODY', 'false']); await t.key('d'); eq(await t.text(), 'abc(d)')
})
test('suggestions come from other files and tab takes them', async t => {
  await t.open('w.js', 'let wonderfulThing = 1'); await t.open('main.js'); await t.setDoc(''); for (const k of 'wond') await t.key(k); await t.p.waitForSelector('.cm-tooltip-autocomplete'); await t.tap('.k-tab'); eq(await t.text(), 'wonderfulThing')
  await t.setDoc(''); for (const k of 'wond') await t.key(k); await t.p.waitForSelector('.cm-tooltip-autocomplete'); await t.wait(100); await t.tap('.cm-tooltip-autocomplete li'); await t.wait(50); eq(await t.text(), 'wonderfulThing')
  await t.setDoc(''); for (const k of 'wond') await t.key(k); await t.p.waitForSelector('.cm-tooltip-autocomplete'); await t.tap('.k-en'); eq(await t.text(), 'wond\n')
})
test('snippets put the cursor at the bar', async t => { await t.setDoc(''); await t.p.evaluate(() => { __t.app.settings.snippets.push({ label: 'log', text: 'console.log({$x}|)' }) }); await t.hold('.sy', 650); await t.p.goBack(); await android(t); await t.tap('.k-own'); await t.tap('.sn'); eq(await t.text(), 'console.log({$x})'); eq(await t.sel(), [16, 16]) })
test('symbols move, and most used is only offered', async t => {
  const order = () => t.p.evaluate(() => [...document.querySelectorAll('.strip .sy')].slice(0, 5).map(e => e.dataset.s)); await t.setDoc(''); for (const s of ['?', '?', '?', '!', '!', '&', '|']) await t.sym(s); eq(await order(), ['(', ')', '{', '}', '=']); await t.p.evaluate(() => { document.querySelector('.strip').scrollLeft = 0 }); await t.hold('.sy', 650); await t.tap('.chip:has-text("}")'); await t.tap('.symed .tb'); eq(await order(), ['(', ')', '}', '{', '=']); await t.tap('.symed .tb.wide'); eq((await order()).slice(0, 2), ['?', '!'])
})
test('no suggestion twice, no stray null in the symbol editor', async t => {
  await t.setDoc('const wonder = 1\n', 17); for (const k of 'wond') await t.key(k); await t.p.waitForSelector('.cm-tooltip-autocomplete'); await t.wait(150); eq(await t.p.locator('.cm-tooltip-autocomplete li').count(), 1); await t.p.evaluate(() => __t.app.settings.snippets.push({ label: 'a', text: 'b' }, { label: 'c', text: 'd' })); await t.p.keyboard.press('Escape'); await t.hold('.sy', 650); const s = await t.p.locator('.symed').textContent(); ok(!/null|undefined|object/.test(s), s); eq(await t.p.locator('.snr').count(), 2)
})
test('quick open: fuzzy, commands, line, search, make', async t => {
  await t.open('src/player.js', 'p\n'.repeat(50)); await t.open('src/map.js', 'm'); const q = async s => { await t.tap('[aria-label="open a file"]'); await t.p.locator('#quick input').fill(s); await t.wait(30) }
  await q('plyr'); await t.p.keyboard.press('Enter'); eq(await t.p.evaluate(() => __t.app.active), 'src/player.js'); await q(':30'); await t.tap('.qi'); eq(await t.sel(), [58, 58]); await q('#p'); await t.tap('.qi'); await t.wait(200); ok(await t.p.locator('.fi-r').count() > 10); await t.p.keyboard.press('Escape'); await q('lib/zed.js'); await t.tap('.qi'); await t.wait(100); eq(await t.p.evaluate(() => __t.app.active), 'lib/zed.js'); await q(''); eq(await t.p.locator('.qi .nm').first().textContent(), 'player.js')
})
test('tap a line number asks for a line', async t => { await t.tap('.cm-lineNumbers .cm-gutterElement:nth-child(3)'); eq(await t.p.locator('#quick input').inputValue(), ':'); await t.key('e'); await t.p.locator('#quick input').fill(':2'); await t.tap('.k-en'); eq(await t.p.evaluate(() => { const s = __t.app.view.state; return s.doc.lineAt(s.selection.main.head).number }), 2) })
test('missing comma is marked at its line, format adds it, one undo', async t => {
  const src = '{\n  "a": 1\n  "b": 2\n}'; await t.open('x.json', src); await t.wait(500); eq(await t.p.evaluate(() => { const e = document.querySelector('.ghost'); return [e.textContent, e.closest('.cm-line').textContent, document.querySelector('.tab.on .err').textContent] }), [',', '  "a": 1,', '1']); await t.cmd('format'); eq(await t.text(), '{\n  "a": 1,\n  "b": 2\n}\n'); await t.tap('.k-un'); eq(await t.text(), src)
})
test('format leaves pre, template strings and lua long strings alone', async t => {
  await t.open('f.html', '<div>\n<p>x</p>\n<pre>\n   a\n b\n</pre>\n</div>'); await t.cmd('format'); eq(await t.text(), '<div>\n  <p>x</p>\n  <pre>\n   a\n b\n</pre>\n</div>'); await t.open('f.js', 'function a() {\nlet s = `\n q\n`\n}'); await t.cmd('format'); eq(await t.text(), 'function a() {\n  let s = `\n q\n`\n}'); await t.open('f.lua', 'do\nx = [[\n q\n]]\nend'); await t.cmd('format'); eq(await t.text(), 'do\n  x = [[\n q\n]]\nend')
})
test('a failed save is tried again', async t => {
  await t.setDoc('a', 1); await t.wait(600); await t.p.evaluate(() => { const o = IDBObjectStore.prototype.put; let n = 0; IDBObjectStore.prototype.put = function (...a) { if (a[0]?.path && n++ < 1) throw new DOMException('full', 'QuotaExceededError'); return o.apply(this, a) } }); await t.key('b'); await t.wait(700); ok((await t.p.locator('.toast').textContent()).includes('full')); await t.tap('.k-left'); await t.wait(900); t.errs.length = 0; await t.p.reload(); await t.ready(); eq(await t.text(), 'ab')
})
test('a second tab gets a warning', async t => { const p = await t.c.newPage(); await p.goto(t.s.url); await p.waitForSelector('.toast'); ok((await p.locator('.toast').textContent()).includes('another tab')) })
test('close tabs, close others, reopen', async t => { await t.open('a.js', 'a'); await t.open('b.js', 'b'); await t.tap('.tab.on [aria-label=close]'); eq(await t.p.evaluate(() => __t.app.active), 'a.js'); await t.open('b.js'); await t.hold('.tab.on', 500); await t.tap('.mi:has-text("close others")'); eq(await t.p.evaluate(() => __t.app.tabs.map(x => x.path)), ['b.js']); await t.tap('.tab.on [aria-label=close]'); eq(await t.p.locator('#code').isVisible(), false); await t.key('z'); await t.tap('[aria-label="open a file"]'); await t.tap('.qi'); eq(await t.p.evaluate(() => __t.app.active), 'b.js'); eq(await t.text(), 'b') })
test('unsaved edits survive closing the tab at once', async t => { await t.setDoc('q', 1); await t.key('w'); await t.tap('.tab.on [aria-label=close]'); eq(await t.p.evaluate(() => __t.textOf('main.js')), 'qw'); await t.wait(700); await t.p.reload(); await t.p.waitForSelector('body.up'); await t.wait(200); eq(await t.p.evaluate(() => __t.textOf('main.js')), 'qw') })
test('undo stays with its own file across tab switches', async t => { await t.setDoc('', 0); await t.wait(600); await t.key('a'); await t.open('o.js', 'oo'); await t.key('b'); await t.tap('.tab:not(.on)'); await t.tap('.k-un'); eq(await t.text(), ''); eq(await t.p.evaluate(() => __t.textOf('o.js')), 'boo') })

// ---- power: the real files from spud, and big ones
for (const wrap of [true, false]) test(`engine.c and 10k lines, wrap ${wrap}: line numbers sit on their lines`, async t => {
  await t.p.evaluate(w => { __t.app.settings.wrap = w; __t.cm.configure({ wrap: w }) }, wrap); await t.cmd('hide keyboard')
  const big = Array.from({ length: 10000 }, (_, i) => `const row${i + 1} = make(${i}, "${'word '.repeat(i * 7 % 23)}")`).join('\n')
  for (const [n, s, c] of [['engine.c', fs.readFileSync(SPUD + '/engine.c', 'utf8'), 312], ['big.js', big, 10000]]) {
    await t.open(n, s); await t.wait(200)
    const bad = await t.p.evaluate(async count => {
      const v = __t.app.view, sc = v.scrollDOM, out = [], frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r)))
      for (let i = 0; i <= 40; i++) {
        sc.scrollTop = (sc.scrollHeight - sc.clientHeight) * i / 40; await frame(); await frame()
        const nums = [...v.dom.querySelectorAll('.cm-lineNumbers .cm-gutterElement')].filter(e => e.style.visibility !== 'hidden' && e.offsetHeight)
        for (const e of nums) { const l = v.state.doc.line(+e.textContent), at = v.domAtPos(l.from).node, el = (at.nodeType === 1 ? at : at.parentElement).closest('.cm-line'); if (!el) continue; const d = Math.abs(el.getBoundingClientRect().top - e.getBoundingClientRect().top); if (d > 1.5) out.push([i, +e.textContent, d]) }
        if (i === 40 && !nums.some(e => +e.textContent === count)) out.push(['last line missing'])
      }
      return out.slice(0, 5)
    }, c)
    eq(bad, [], n)
  }
})
test('fling through engine.c with wrap does not drop frames badly', async t => {
  await t.cmd('hide keyboard'); await t.open('engine.c', fs.readFileSync(SPUD + '/engine.c', 'utf8')); await t.wait(500)
  const r = await t.p.evaluate(async () => { const sc = __t.app.view.scrollDOM, long = []; new PerformanceObserver(l => l.getEntries().forEach(e => long.push(Math.round(e.duration)))).observe({ entryTypes: ['longtask'] }); const times = []; let last = performance.now(); for (let i = 0; i < 90; i++) { sc.scrollTop += 220; await new Promise(r => requestAnimationFrame(r)); const n = performance.now(); times.push(n - last); last = n } times.sort((a, b) => a - b); return { p50: times[45] | 0, p95: times[85] | 0, max: times[89] | 0, long } })
  console.log('      fling', JSON.stringify(r)); ok(r.p95 < 50, JSON.stringify(r))
})
test('index.html with the 57k line opens plain, scrolls, edits', async t => {
  await t.open('index.html'); await t.open('spud.html', fs.readFileSync(SPUD + '/index.html', 'utf8')); await t.wait(200); eq(await t.p.evaluate(() => document.querySelectorAll('.cm-line span[class^="ͼ"]').length), 0)
  const ms = await t.p.evaluate(async () => { const sc = __t.app.view.scrollDOM; const a = performance.now(); for (let i = 0; i < 60; i++) { sc.scrollTop += 400; await new Promise(r => requestAnimationFrame(r)) } return (performance.now() - a) / 60 }); console.log('      57k line avg frame', ms.toFixed(1)); ok(ms < 45, ms)
  const at = await t.p.evaluate(() => { const v = __t.app.view, d = v.state.doc; let n = 1; while (d.line(n).length < 50000) n++; const p = d.line(n).from + 30000; v.dispatch({ selection: { anchor: p }, scrollIntoView: true }); return p }); const t0 = Date.now(); await t.key('z'); await t.key('z'); ok(Date.now() - t0 < 1500); eq(await t.sel(), [at + 2, at + 2])
  await t.tap('[aria-label=search]'); await t.p.locator('#find input').first().fill('function'); await t.tap('[data-a="1"]'); await t.wait(200); ok((await t.p.locator('.finfo').textContent()).includes('skipped 1'))
})
test('scroll place comes back after switching and reloading', async t => {
  await t.open('engine.c', fs.readFileSync(SPUD + '/engine.c', 'utf8')); await t.p.evaluate(async () => { await new Promise(r => setTimeout(r, 200)); __t.app.view.scrollDOM.scrollTop = 4000 }); await t.wait(200); const top = () => t.p.evaluate(() => { const v = __t.app.view; return v.state.doc.lineAt(v.lineBlockAtHeight(v.scrollDOM.scrollTop).from).number }); const a = await top(); ok(a > 30)
  await t.open('main.js'); await t.wait(100); await t.open('engine.c'); await t.wait(200); eq(await top(), a)
  await t.p.evaluate(() => { const r = indexedDB.open('solace'); return new Promise(k => r.onsuccess = () => { const x = r.result.transaction('files', 'readwrite'); x.objectStore('files').put({ pid: __t.app.project.id, ...__t.app.files.get('engine.c') }); x.oncomplete = k }) }); await t.wait(1000); await t.p.reload(); await t.ready(); await t.wait(400); ok(Math.abs(await top() - a) <= 1, await top() + ' vs ' + a)
})
test('typing in a 10k line file stays quick', async t => {
  await t.open('big.js', Array.from({ length: 10000 }, (_, i) => `const row${i} = make(${i})`).join('\n')); await t.wait(500); const ms = await t.p.evaluate(async () => { const out = []; for (const c of 'helloworldhelloworld') { const a = performance.now(); __t.type(c); await new Promise(r => requestAnimationFrame(r)); out.push(performance.now() - a) } return out.sort((a, b) => a - b)[17] }); console.log('      key p90', ms.toFixed(1)); ok(ms < 50, ms)
})
// ---- plugged in keyboard
test('bluetooth keyboard: typing, shortcuts, escape', async t => {
  await t.setDoc(''); await t.p.keyboard.type('let a = (1'); eq(await t.text(), 'let a = (1)'); await t.p.keyboard.press('Control+z'); ok((await t.text()).length < 11); await t.setDoc('ab\ncd'); await t.p.keyboard.press('Shift+ArrowRight'); eq(await t.sel(), [0, 1]); await t.p.keyboard.press('Control+c'); await t.p.keyboard.press('End'); await t.p.keyboard.press('Control+v'); await t.wait(80); eq(await t.text(), 'aba\ncd'); await t.p.keyboard.press('Control+p'); await t.p.keyboard.type('sty'); await t.p.keyboard.press('Enter'); eq(await t.p.evaluate(() => __t.app.active), 'style.css'); await t.p.keyboard.press('Control+f'); ok(await t.p.locator('#find').isVisible()); await t.p.keyboard.press('Escape'); eq(await t.p.locator('#find').isVisible(), false)
})
test('rotate the phone with everything open', async t => { await t.tap('[aria-label=search]'); await t.p.setViewportSize({ width: 740, height: 360 }); await t.wait(150); ok((await t.p.locator('.cm-scroller').boundingBox()).height > 20, 'code squashed'); await t.p.keyboard.press('Escape'); await t.key('a'); await t.p.setViewportSize({ width: 320, height: 560 }); await t.wait(150); ok((await t.p.locator('.cm-scroller').boundingBox()).height > 100); await t.key('p') })
test('works offline once loaded', async t => { await t.p.evaluate(() => navigator.serviceWorker.ready); await t.wait(500); await t.c.setOffline(true); t.s.close(); await t.p.reload(); await t.ready(); await t.key('a') }, { sw: true })
test('a start that fails or hangs says why', async t => {
  const p = await t.c.newPage(), said = () => p.locator('#stuck').textContent({ timeout: 8000 })
  await p.addInitScript(() => { if (location.hash === '#hang') IDBFactory.prototype.open = () => ({}) })
  await p.goto(t.s.url + '?1#hang'); ok((await said()).includes('stuck at: opening storage'))
  await p.route('**/app.js', r => r.abort()); await p.goto(t.s.url + '?2'); ok((await said()).includes("couldn't load"))
  await p.unroute('**/app.js'); await p.route('**/app.js', r => r.fulfill({ contentType: 'text/javascript', body: 'let a = ;' })); await p.goto(t.s.url + '?3'); ok((await said()).includes('SyntaxError'))
  await p.unroute('**/app.js'); await p.goto(t.s.url + '?4'); await p.waitForSelector('body.up'); await t.wait(400); eq(await p.locator('#stuck').count(), 0); await p.close()
})

module.exports = T
if (require.main === module) (async () => {
  const pick = T.filter(([n]) => !process.argv[2] || new RegExp(process.argv[2]).test(n)), b = await launch(); let bad = 0, i = 0
  const lane = async () => { while (i < pick.length) { const [n, f, o] = pick[i++]; let t; try { t = await start({ ...o, b }); await f(t); if (o?.quiet) t.errs.length = 0; if (t.errs.length) throw Error('page errors: ' + t.errs.slice(0, 2).join('\n')); console.log('ok   ' + n) } catch (e) { bad++; if (process.env.FAST) process.exit(1); console.log('FAIL ' + n + '\n     ' + String(e.stack || e).split('\n').slice(0, 14).join('\n     ')) } await t?.stop() } }
  await Promise.all(Array.from({ length: +process.env.LANES || 3 }, lane)); await b.close(); console.log(bad ? bad + ' failed of ' + pick.length : 'all ' + pick.length + ' passed'); process.exit(bad ? 1 : 0)
})()
