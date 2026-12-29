import { zipSync, unzipSync } from 'fflate'
import { base, ext } from './ui.js'

let db, mem = null
const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error) })

export async function openDB() {
  try {
    const r = indexedDB.open('solace', 1)
    r.onupgradeneeded = () => {
      r.result.createObjectStore('kv')
      r.result.createObjectStore('projects', { keyPath: 'id' })
      r.result.createObjectStore('files', { keyPath: ['pid', 'path'] })
    }
    db = await req(r)
  } catch (e) {
    mem = { kv: new Map(), projects: new Map(), files: new Map() }
  }
  return !mem
}
const key = (s, v) => s === 'files' ? v.pid + '\0' + v.path : v.id
export async function put(s, v, k) {
  if (mem) return void mem[s].set(k ?? key(s, v), v)
  const t = db.transaction(s, 'readwrite')
  k === undefined ? t.objectStore(s).put(v) : t.objectStore(s).put(v, k)
  return done(t)
}
// committing by hand lets the write finish even if the page is on its way out
const done = t => new Promise((ok, no) => { t.commit?.(); t.oncomplete = () => ok(); t.onabort = t.onerror = () => no(t.error) })
export const get = async (s, k) => mem ? mem[s].get(k) : req(db.transaction(s).objectStore(s).get(k))
export const all = async s => mem ? [...mem[s].values()] : req(db.transaction(s).objectStore(s).getAll())

const range = pid => IDBKeyRange.bound([pid], [pid, []])
export async function filesOf(pid) {
  if (mem) return [...mem.files.values()].filter(f => f.pid === pid)
  return req(db.transaction('files').objectStore('files').getAll(range(pid)))
}
// puts and deletes in one transaction, so a rename can't half happen
export async function writeFiles(puts, dels = []) {
  if (mem) {
    for (const f of dels) mem.files.delete(key('files', f))
    for (const f of puts) mem.files.set(key('files', f), f)
    return
  }
  const t = db.transaction('files', 'readwrite'), s = t.objectStore('files')
  for (const f of dels) s.delete([f.pid, f.path])
  for (const f of puts) s.put(f)
  return done(t)
}
export async function dropProject(pid) {
  if (mem) {
    mem.projects.delete(pid)
    for (const [k, f] of mem.files) if (f.pid === pid) mem.files.delete(k)
    return
  }
  const t = db.transaction(['projects', 'files'], 'readwrite')
  t.objectStore('projects').delete(pid)
  t.objectStore('files').delete(range(pid))
  return done(t)
}

const textExt = new Set('js mjs cjs jsx ts tsx html htm css json md txt py lua luau c h cpp hpp rs sh xml svg csv toml yml yaml ini glsl java kt'.split(' '))
export function decode(path, bytes) {
  let text
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes) } catch (e) {
    if (!textExt.has(ext(path))) return { path, bin: bytes }
    text = new TextDecoder('windows-1252').decode(bytes)
  }
  if (!textExt.has(ext(path)) && text.includes('\0')) return { path, bin: bytes }
  return { path, text: text.replace(/\r\n?/g, '\n') }
}

export function readZip(bytes) {
  const raw = unzipSync(bytes, { filter: f => !/(^|\/)(__MACOSX|\.git)\//.test(f.name) && !/(^|\/)\.DS_Store$/.test(f.name) })
  let names = Object.keys(raw).map(n => [n, n.replace(/\\/g, '/').split('/').filter(p => p && p !== '.' && p !== '..').join('/') + (/[\\/]$/.test(n) ? '/' : '')])
  const files = names.filter(n => !n[1].endsWith('/'))
  const top = files.length ? files[0][1].split('/')[0] : ''
  let root = ''
  if (files.length && files.every(n => n[1].startsWith(top + '/'))) root = top + '/'
  const out = []
  for (const [n, clean] of names) {
    const path = clean.slice(root.length)
    if (!path || path === '/') continue
    out.push(path.endsWith('/') ? { path } : decode(path, raw[n]))
  }
  return { root: root.slice(0, -1), files: out }
}
export function makeZip(files, name) {
  const o = {}, enc = new TextEncoder()
  for (const f of files) {
    if (f.path.endsWith('/')) o[name + '/' + f.path] = new Uint8Array()
    else o[name + '/' + f.path] = f.text !== undefined ? enc.encode(f.text) : [f.bin, { level: 0 }]
  }
  return zipSync(o)
}
export const mime = p => ({
  html: 'text/html', htm: 'text/html', css: 'text/css', js: 'text/javascript', mjs: 'text/javascript', json: 'application/json', svg: 'image/svg+xml',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', ico: 'image/x-icon', bmp: 'image/bmp',
  mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4', mp4: 'video/mp4', webm: 'video/webm',
  woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf', wasm: 'application/wasm', txt: 'text/plain', md: 'text/plain', csv: 'text/csv', xml: 'text/xml'
})[ext(base(p))] || 'application/octet-stream'
