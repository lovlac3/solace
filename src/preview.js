import { parser } from '@lezer/javascript'
import { parse } from 'acorn'
import { $, h, btn, icon, pushLayer, toast, base, dir, ext, fileIcon } from './ui.js'
import { app, flush, openFile, textOf, later } from './app.js'
import { mime } from './store.js'
import inject from './inject.js?text'

let drop = null, frame, log, bar, page, runId = 0, errors = 0, stick = true

const b64 = bytes => {
  let s = ''
  for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768))
  return btoa(s)
}
const enc = new TextEncoder()
const data = (type, x) => `data:${type}${type.startsWith('text') || type.includes('javascript') ? ';charset=utf-8' : ''};base64,` + b64(typeof x === 'string' ? enc.encode(x) : x)

export function resolve(from, u) {
  if (/^([a-z][a-z\d+.-]*:|\/\/|#)/i.test(u) || !u.trim()) return null
  u = u.trim().split(/[?#]/)[0]
  const out = u[0] === '/' ? [] : from.split('/').filter(Boolean)
  for (const p of u.split('/')) { if (p === '..') out.pop(); else if (p && p !== '.') out.push(p) }
  const path = out.join('/')
  if (app.files.has(path)) return path
  try { const d = decodeURIComponent(path); return app.files.has(d) ? d : null } catch (e) { return null }
}

// relative imports become proj:/ names that the import map knows
export function moduleText(src, from, used) {
  const out = []
  parser.parse(src).iterate({
    enter(n) {
      if (n.name !== 'String') return
      const p = n.node.parent
      if (p.name !== 'ImportDeclaration' && p.name !== 'ExportDeclaration' && p.name !== 'DynamicImport') return
      const spec = src.slice(n.from + 1, n.to - 1)
      if (!/^\.{0,2}\//.test(spec)) return
      const path = resolve(from, spec)
      if (path) { used.add(path); out.push([n.from + 1, n.to - 1, 'proj:/' + encodeURI(path)]) }
    }
  })
  let s = '', at = 0
  for (const [a, b, t] of out) { s += src.slice(at, a) + t; at = b }
  return s + src.slice(at)
}
// an endless loop would freeze the editor along with the page, so each round checks the clock
export function guardLoops(src, module) {
  if (!app.settings.loops || !/\b(for|while|do)\b/.test(src) || src.length > 2e6) return src
  let ast
  try { ast = parse(src, { ecmaVersion: 'latest', sourceType: module ? 'module' : 'script', allowHashBang: true, allowReturnOutsideFunction: true }) } catch (e) { return src }
  const put = [], todo = [ast]
  while (todo.length) {
    const n = todo.pop()
    if (/^(For|While|DoWhile)/.test(n.type)) {
      const b = n.body
      if (b.type === 'BlockStatement') put.push([b.start + 1, '__tick();'])
      else put.push([b.start, '{__tick();'], [b.end, '}'])
    }
    for (const k in n) {
      const v = n[k]
      if (Array.isArray(v)) { for (const x of v) if (x?.type) todo.push(x) } else if (v?.type) todo.push(v)
    }
  }
  // inner loops can end where outer ones do, order there doesn't matter since both are }
  put.sort((a, b) => a[0] - b[0] || (a[1] === '}' ? -1 : 1))
  let s = '', at = 0
  for (const [i, t] of put) { s += src.slice(at, i) + t; at = i }
  return s + src.slice(at)
}
const named = (src, path, module) => /\.m?js$/.test(path) ? `${guardLoops(src, module)}\n//# sourceURL=${encodeURI(path)}` : `${src}\n//# sourceURL=${encodeURI(path)}`

function cssText(src, from, seen = []) {
  return src.replace(/(\/\*[\s\S]*?\*\/)|@import\s+(?:url\(\s*)?(["']?)([^"')\s;]+)\2\s*\)?|url\(\s*(["']?)(.*?)\4\s*\)/g, (m, com, q, imp, q2, u) => {
    if (com) return m
    const path = resolve(from, imp ?? u)
    if (!path || seen.includes(path)) return m
    const f = app.files.get(path)
    if (imp !== undefined) return `@import url("${data('text/css', cssText(textOf(path) ?? '', dir(path), [...seen, path]))}")`
    return `url("${data(mime(path), f.text !== undefined ? textOf(path) : f.bin)}")`
  })
}

// only swaps attribute values in place, so line numbers in errors match the file
export function build(path, run) {
  const from = dir(path), src = textOf(path), mods = new Set()
  const attr = (tag, name) => { const m = new RegExp(`(\\s${name}\\s*=\\s*)("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag); return m && { m, v: m[3] ?? m[4] ?? m[5] } }
  const swap = (tag, name, val) => { const a = attr(tag, name); return tag.slice(0, a.m.index) + a.m[1] + '"' + val.replace(/"/g, '&quot;') + '"' + ` data-was="${a.v.replace(/"/g, '&quot;')}"` + tag.slice(a.m.index + a.m[0].length) }
  const plainAsset = (tag, name) => {
    const a = attr(tag, name), p = a && resolve(from, a.v)
    if (!p) return tag
    const f = app.files.get(p)
    return swap(tag, name, data(mime(p), f.text !== undefined ? textOf(p) : f.bin))
  }
  let ownMap = null, late = ''
  let out = src.replace(/<!--[\s\S]*?-->|(<script\b(?:[^>"']|"[^"]*"|'[^']*')*>)([\s\S]*?)(<\/script\s*>)|(<style\b[^>]*>)([\s\S]*?)(<\/style\s*>)|<(link|img|audio|video|source|input|iframe|embed)\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi, (m, so, sb, sc, co, cb, cc, tag) => {
    if (so) {
      const type = attr(so, 'type')?.v.toLowerCase()
      if (type === 'importmap') { try { ownMap = JSON.parse(sb) } catch (e) {} return '' + '\n'.repeat(m.split('\n').length - 1) }
      const s = attr(so, 'src'), p = s && resolve(from, s.v)
      if (p) {
        const t = textOf(p) ?? ''
        // the one file version runs where only inline scripts are allowed
        if (__ONEFILE__ && type !== 'module') {
          const s = `<script>${named(t, p).replace(/<\/script/gi, '<\\/script')}\n</script>`
          if (!/\sdefer\b/i.test(so)) return s
          late += s
          return ''
        }
        return swap(so, 'src', data('text/javascript', named(type === 'module' || /\bimport\s*\(/.test(t) ? moduleText(t, dir(p), mods) : t, p, type === 'module'))) + sb + sc
      }
      if (!s && (type === 'module' || /\bimport\s*\(/.test(sb))) return so + guardLoops(moduleText(sb, from, mods), type === 'module') + sc
      return !s && (!type || /javascript/.test(type)) ? so + guardLoops(sb) + sc : m
    }
    if (co) return co + cssText(cb, from) + cc
    if (!tag) return m
    tag = tag.toLowerCase()
    if (tag === 'link') {
      const a = attr(m, 'href'), p = a && resolve(from, a.v)
      if (!p) return m
      const css = /stylesheet/i.test(attr(m, 'rel')?.v || '')
      if (css && __ONEFILE__) return `<style>${cssText(textOf(p) ?? '', dir(p), [p]).replace(/<\/style/gi, '<\\/style')}</style>`
      return css ? swap(m, 'href', data('text/css', cssText(textOf(p) ?? '', dir(p), [p]))) : plainAsset(m, 'href')
    }
    if (tag === 'video' && attr(m, 'poster')) m = plainAsset(m, 'poster')
    return plainAsset(m, 'src')
  })

  if (late) out = /<\/body\s*>/i.test(out) ? out.replace(/<\/body\s*>/i, m => late + m) : out + late
  const imports = {}
  const done = new Set()
  while (mods.size) {
    const p = mods.values().next().value
    mods.delete(p)
    if (done.has(p)) continue
    done.add(p)
    const more = new Set(), t = textOf(p)
    imports['proj:/' + encodeURI(p)] = t === undefined ? data(mime(p), app.files.get(p).bin) : ext(p) === 'json' || ext(p) === 'css' ? data(mime(p), t) : data('text/javascript', named(moduleText(t, dir(p), more), p, true))
    for (const x of more) mods.add(x)
  }
  const files = {}
  for (const [p, f] of app.files) if (!p.endsWith('/')) files[p] = f.text !== undefined ? { t: textOf(p), m: mime(p) } : { b: b64(f.bin), m: mime(p) }
  const boot = JSON.stringify({ files, dir: from, page: path, run, store: app.project.storage || {} }).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')
  const map = { ...ownMap, imports: { ...ownMap?.imports, ...imports } }
  for (const [k, v] of Object.entries(map.imports)) { const p = resolve(from, v); if (p) { map.imports[k] = imports['proj:/' + encodeURI(p)] || data('text/javascript', named(moduleText(textOf(p) ?? '', dir(p), new Set()), p, true)) } }
  const head = `<script>(${inject})(${boot});document.currentScript.remove()</script>` +
    (Object.keys(map.imports).length || map.scopes ? `<script type="importmap">${JSON.stringify(map).replace(/</g, '\\u003c')}</script>` : '')
  const spot = /<head\b[^>]*>/i.exec(out) || /<html\b[^>]*>/i.exec(out) || /^\s*<!doctype[^>]*>/i.exec(out)
  const i = spot ? spot.index + spot[0].length : 0
  return out.slice(0, i) + head + out.slice(i)
}

function pickPage() {
  const all = [...app.files.keys()].filter(p => /\.html?$/i.test(p)), a = app.active || ''
  if (all.includes(a)) return a
  for (let d = dir(a); ; d = dir(d.slice(0, -1))) {
    if (all.includes(d + 'index.html')) return d + 'index.html'
    if (!d) break
  }
  return all.sort((x, y) => x.split('/').length - y.split('/').length || (x < y ? -1 : 1))[0]
}

export function initPreview() {
  const el = $('#preview')
  bar = h('span', { cls: 'nm' })
  log = h('div', { cls: 'log', hidden: true })
  log.addEventListener('scroll', () => { stick = log.scrollTop + log.clientHeight > log.scrollHeight - 20 })
  const count = btn('console', 'console', () => showLog(log.hidden), 'con')
  count.append(h('b', { hidden: true }))
  el.append(h('div', { cls: 'pbar' }, btn('x', 'close preview', closePreview), bar, btn('reload', 'run again', () => start(page)), count), h('div', { cls: 'pf' }), log)
  addEventListener('message', e => {
    const m = e.data
    if (!frame || e.source !== frame.contentWindow || m?.from !== 'preview' || m.run !== runId) return
    if (m.kind === 'log' && Array.isArray(m.items)) m.items.forEach(line)
    else if (m.kind === 'clear') { log.replaceChildren(); errors = 0; badge() } else if (m.kind === 'store' && m.data && typeof m.data === 'object') { app.project.storage = m.data; later() } else if (m.kind === 'go' && app.files.has(m.page)) start(m.page)
  })
}
const badge = () => { const b = $('#preview .con b'); b.hidden = !errors; b.textContent = errors > 99 ? '99+' : errors }
const showLog = on => { log.hidden = !on; if (on && stick) log.scrollTop = log.scrollHeight }
function line(x) {
  const last = log.lastElementChild
  const text = String(x.text)
  if (x.level === 'error') { errors++; badge() }
  if (last && last.sig === x.level + text + x.src + x.line) {
    const n = last.querySelector('.rep')
    n.textContent = (+n.textContent || 1) + 1
    return
  }
  const known = x.src && app.files.has(safe(x.src)) ? safe(x.src) : null
  const el = h('div', { cls: 'ln ' + (['log', 'info', 'warn', 'error'].includes(x.level) ? x.level : 'log') }, h('span', { cls: 'rep' }), h('span', { cls: 'tx' }, text),
    x.line && known ? h('button', { cls: 'src', onclick: () => {
      closePreview()
      openFile(known)
      const v = app.view, l = v.state.doc.line(Math.max(1, Math.min(v.state.doc.lines, x.line)))
      openFile(known, { sel: [l.from, l.from] })
    } }, `${base(known)}:${x.line}`) : null)
  el.sig = x.level + text + x.src + x.line
  log.append(el)
  while (log.childElementCount > 1000) log.firstElementChild.remove()
  if (stick && !log.hidden) log.scrollTop = log.scrollHeight
}
const safe = s => { try { return decodeURI(s) } catch (e) { return s } }

export async function runProject() {
  if (!app.project) return toast('no project open')
  await flush()
  const p = pickPage()
  if (p) return start(p)
  if (/\.m?js$/.test(app.active || '')) return start(app.active)
  toast('nothing to run, there is no html file here')
}
function start(p) {
  page = p
  runId++
  errors = 0
  log.replaceChildren(); badge()
  stick = true
  frame?.remove()
  frame = h('iframe', { sandbox: 'allow-scripts allow-forms allow-modals allow-pointer-lock allow-popups allow-popups-to-escape-sandbox', allow: 'autoplay; fullscreen; gamepad', title: 'preview' })
  let html
  if (/\.m?js$/.test(p)) {
    // a lone script gets an empty page
    const t = textOf(p), mod = /^\s*(import|export)\b/m.test(t) || p.endsWith('.mjs'), name = dir(p) + ' run.html'
    app.files.set(name, { path: name, text: `<!DOCTYPE html><body><script${mod ? ' type="module"' : ''} src="${encodeURI(base(p))}"></script>` })
    try { html = build(name, runId) } finally { app.files.delete(name) }
  } else html = build(p, runId)
  frame.srcdoc = html
  bar.replaceChildren(fileIcon(p), ' ' + p)
  $('#preview .pf').append(frame)
  $('#preview').hidden = false
  document.activeElement?.blur?.()
  if (!drop) drop = pushLayer(closePreview, 8)
  showLog(/\.m?js$/.test(p) || !log.hidden)
}
export function closePreview() {
  if (!drop) return
  drop(); drop = null
  frame?.remove(); frame = null
  $('#preview').hidden = true
}
