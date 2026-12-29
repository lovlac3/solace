import { $, h, icon, btn, press, popup, menu, ask, sure, toast, pushLayer, ago, base, dir, fileIcon } from './ui.js'
import { app, on, openFile, openProject, addProject, renameProject, deleteProject, createFile, movePath, deletePath, newPath, clash, textOf, size, flush } from './app.js'
import * as store from './store.js'
import { settings } from './settings.js'

let drop = null, sect = 'files', picked = null
const el = () => $('#drawer')

export function openDrawer() {
  if (drop) return
  sect = app.project ? 'files' : 'projects'
  picked = app.active
  render()
  $('#shade').hidden = false
  el().classList.add('on')
  document.activeElement?.blur?.()
  drop = pushLayer(closeDrawer, 4)
  el().querySelector('.row.sel')?.scrollIntoView({ block: 'nearest' })
}
export function closeDrawer() {
  if (!drop) return
  drop(); drop = null
  $('#shade').hidden = true
  el().classList.remove('on')
}
export function initDrawer() {
  $('#shade').addEventListener('click', closeDrawer)
  on('files', () => drop && render())
  on('projects', () => drop && render())
  on('active', () => { if (drop && app.active) { picked = app.active; render() } })
}

function render() {
  const d = el(), top = d.querySelector('.list')?.scrollTop || 0, same = d.dataset.sect === sect
  const seg = (id, label) => h('button', { cls: 'seg' + (sect === id ? ' on' : ''), onclick: () => { sect = id; render() } }, label)
  d.dataset.sect = sect
  d.replaceChildren(
    h('div', { cls: 'dtop' }, seg('files', 'files'), seg('projects', 'projects'), h('span', { cls: 'gap' }),
      btn('gear', 'settings', () => { closeDrawer(); settings() }),
      btn('plus', 'new project', newProject), btn('import', 'import a zip', importZip)),
    ...(sect === 'files' ? files() : projects()))
  if (same) d.querySelector('.list').scrollTop = top
}

// ---- projects

const projects = () => [h('div', { cls: 'list' }, app.projects.map(p => {
  const cur = p === app.project
  const more = btn('dots', 'more', e => { e.stopPropagation(); projectMenu(row, p) }, 'mini')
  const row = h('div', { cls: 'row pr' + (cur ? ' sel' : ''), role: 'button' }, h('span', { cls: 'nm' }, p.name), h('span', { cls: 'when' }, ago(p.updated)), cur ? more : null)
  press(row, { tap: async () => { if (!cur) await openProject(p.id); sect = 'files'; picked = app.active; render() }, hold: () => projectMenu(row, p) })
  row.addEventListener('contextmenu', e => { e.preventDefault(); if (e.pointerType === 'mouse') projectMenu(row, p) })
  return row
}), app.projects.length ? null : h('div', { cls: 'none' }, 'no projects yet, + makes one'))]

const projectMenu = (row, p) => menu(row, [
  { icon: 'export', label: 'export zip', run: () => exportZip(p) },
  { icon: 'pencil', label: 'rename', run: async () => { const n = await ask({ title: 'rename project', value: p.name, ok: 'rename' }); if (n) renameProject(p, n) } },
  { icon: 'trash', label: 'delete', danger: true, run: async () => { if (await sure({ title: `delete ${p.name}?`, text: "every file in it goes, and this can't be undone.", ok: 'delete' })) deleteProject(p) } }
])

const starter = name => [{ path: 'index.html', text: `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${name.replace(/[<>&]/g, '')}</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <script src="main.js"></script>
</body>
</html>
` }, { path: 'style.css', text: 'body {\n  margin: 0;\n  font-family: sans-serif;\n}\n' }, { path: 'main.js', text: "console.log('hi')\n" }]

export async function newProject() {
  const name = await ask({ title: 'new project', hint: 'name', ok: 'make' })
  if (!name) return
  const p = await addProject(name, starter(name))
  await openProject(p.id)
  openFile('main.js')
  closeDrawer()
}

const pickFiles = (accept, multiple) => new Promise(res => {
  const f = h('input', { type: 'file', accept, multiple, style: 'display:none' })
  f.addEventListener('change', () => { res([...f.files]); f.remove() })
  f.addEventListener('cancel', () => { res([]); f.remove() })
  document.body.append(f)
  f.click()
})
export async function importZip() {
  const [f] = await pickFiles('.zip,application/zip,application/x-zip-compressed')
  if (f) await takeZip(f.name, new Uint8Array(await f.arrayBuffer()))
}
export async function takeZip(name, bytes) {
  let z
  try { z = store.readZip(bytes) } catch (e) { return toast(`couldn't read ${name}, is it really a zip?`, { ms: 4000 }) }
  if (!z.files.length) return toast('that zip is empty')
  const p = await addProject(z.root || name.replace(/\.zip$/i, '') || 'imported', z.files)
  p.exported = Date.now()
  await openProject(p.id)
  const first = ['index.html', 'main.js', 'README.md'].find(x => app.files.has(x)) || z.files.map(f => f.path).filter(p => !p.endsWith('/')).sort((a, b) => a.split('/').length - b.split('/').length)[0]
  if (first) openFile(first)
  sect = 'files'
  if (drop) render()
  toast(`imported ${z.files.filter(f => !f.path.endsWith('/')).length} files`)
}
export async function exportZip(p = app.project) {
  if (!p) return
  if (p === app.project) await flush()
  const files = (await store.filesOf(p.id)).sort((a, b) => a.path < b.path ? -1 : 1)
  const name = p.name.replace(/[\\/:*?"<>|]/g, '_'), blob = new Blob([store.makeZip(files, name)], { type: 'application/zip' })
  if (__ONEFILE__ && window.claude) {
    try { await (await window.claude.use('downloads')).save({ filename: name + '.zip', data: blob }) } catch (e) { return toast("the zip wasn't saved") }
  } else {
    const url = URL.createObjectURL(blob), a = h('a', { href: url, download: name + '.zip' })
    document.body.append(a); a.click(); a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 60000)
  }
  p.exported = Date.now(); p.edits = 0
  await store.put('projects', p)
}

// ---- files

function tree() {
  const root = { dirs: new Map(), files: [] }
  for (const p of app.files.keys()) {
    const parts = p.split('/')
    let n = root
    for (let i = 0; i < parts.length - 1; i++) {
      if (!n.dirs.has(parts[i])) n.dirs.set(parts[i], { dirs: new Map(), files: [] })
      n = n.dirs.get(parts[i])
    }
    if (parts[parts.length - 1]) n.files.push(p)
  }
  return root
}
const byName = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })

function files() {
  if (!app.project) return [h('div', { cls: 'list' }, h('div', { cls: 'none' }, 'no project open'))]
  const rows = []
  const walk = (n, at, depth) => {
    for (const d of [...n.dirs.keys()].sort(byName)) {
      const p = at + d + '/', open = app.open.has(p)
      rows.push(fileRow(p, d, depth, open))
      if (open) walk(n.dirs.get(d), p, depth + 1)
    }
    for (const f of n.files.sort((a, b) => byName(base(a), base(b)))) rows.push(fileRow(f, base(f), depth))
  }
  walk(tree(), '', 0)
  return [
    h('div', { cls: 'fhead' }, h('span', { cls: 'nm' }, app.project.name),
      btn('newfile', 'new file', () => addPath(false), 'mini'), btn('newfolder', 'new folder', () => addPath(true), 'mini'), btn('dots', 'project menu', e => menu(e.currentTarget, [
        { icon: 'import', label: 'add files here', run: addFromPhone },
        { icon: 'export', label: 'export zip', run: () => exportZip() },
        { icon: 'folder', label: 'close all folders', run: () => { app.open.clear(); render() } }
      ], { align: 'right' }), 'mini')),
    h('div', { cls: 'list' }, rows, rows.length ? null : h('div', { cls: 'none' }, 'empty'))
  ]
}
function fileRow(path, name, depth, open) {
  const folder = path.endsWith('/'), sel = path === picked
  const row = h('div', { cls: 'row' + (sel ? ' sel' : ''), role: 'button', 'data-path': path, style: `padding-left:${8 + depth * 10}px` },
    folder ? icon(open ? 'down' : 'right', 'tw') : fileIcon(path), h('span', { cls: 'nm' }, name),
    sel ? btn('dots', 'more', e => { e.stopPropagation(); fileMenu(row, path) }, 'mini') : null)
  press(row, {
    tap: () => {
      picked = path
      if (folder) { open ? app.open.delete(path) : app.open.add(path); render() } else { openFile(path); closeDrawer() }
    },
    hold: e => folder ? fileMenu(row, path) : startPeek(row, path),
    move: folder ? null : movePeek, up: folder ? null : endPeek
  })
  row.addEventListener('contextmenu', e => { e.preventDefault(); if (e.pointerType === 'mouse' && e.button === 2) fileMenu(row, path) })
  return row
}

// hold to look, slide onto the dots for the menu
let peek = null
function startPeek(row, path) {
  const f = app.files.get(path), text = textOf(path)
  const more = h('span', { cls: 'pkm' }, icon('dots'))
  const body = text !== undefined ? h('pre', null, text.slice(0, 6000).split('\n').slice(0, 40).map(l => l.slice(0, 200)).join('\n') || 'empty file')
    : store.mime(path).startsWith('image/') ? h('img', { src: URL.createObjectURL(new Blob([f.bin], { type: store.mime(path) })) }) : h('pre', null, size(f.bin.length))
  const box = h('div', { cls: 'pop peek' }, h('div', { cls: 'pkh' }, fileIcon(path), h('span', { cls: 'nm' }, base(path)), more), body)
  document.body.append(box)
  const r = row.getBoundingClientRect(), low = r.top > innerHeight / 2
  box.style[low ? 'bottom' : 'top'] = (low ? innerHeight - r.top + 6 : r.bottom + 6) + 'px'
  if (low) box.classList.add('low')
  peek = { box, more, row, path, over: false }
}
function movePeek(e) {
  if (!peek) return
  const r = peek.more.getBoundingClientRect()
  peek.over = e.clientX > r.left - 14 && e.clientX < r.right + 14 && e.clientY > r.top - 14 && e.clientY < r.bottom + 14
  peek.more.classList.toggle('on', peek.over)
}
function endPeek() {
  if (!peek) return
  const { box, over, row, path } = peek
  peek = null
  box.querySelector('img') && URL.revokeObjectURL(box.querySelector('img').src)
  box.remove()
  if (over) setTimeout(() => fileMenu(row, path), 0)
}

const here = () => !picked ? '' : picked.endsWith('/') ? picked : dir(picked)

async function addPath(folder, at = here()) {
  const name = await ask({ title: folder ? 'new folder' : 'new file', value: at, select: at.length, hint: folder ? 'folder' : 'file.js', ok: 'make' })
  const path = name && newPath(name, folder)
  if (!path || path === at) return
  const c = clash(path)
  if (c) return toast(`${c.replace(/\/$/, '')} is already there`)
  await createFile(path)
  picked = path
  if (!folder) { openFile(path); closeDrawer() }
}
async function addFromPhone() {
  const list = await pickFiles('', true), at = here()
  let n = 0
  for (const f of list) {
    let path = at + f.name, i = 2
    while (clash(path)) path = at + f.name.replace(/(\.[^.]*)?$/, x => ` ${i}${x}`), i++
    const d = store.decode(path, new Uint8Array(await f.arrayBuffer()))
    await createFile(path, d.text, d.bin)
    n++
  }
  if (n) toast(`added ${n} file${n > 1 ? 's' : ''}`)
}

export const fileMenu = (anchor, path) => {
  const folder = path.endsWith('/'), plain = path.replace(/\/$/, '')
  menu(anchor, [
    folder && { icon: 'newfile', label: 'new file', run: () => addPath(false, path) },
    folder && { icon: 'newfolder', label: 'new folder', run: () => addPath(true, path) },
    { icon: 'pencil', label: 'rename / move', run: () => rename(path) },
    !folder && { icon: 'dup', label: 'duplicate', run: async () => {
      let to, i = 2
      do to = plain.replace(/(\.[^./]*)?$/, x => ` ${i}${x}`), i++; while (clash(to))
      const f = app.files.get(path)
      await createFile(to, textOf(path), f.bin)
    } },
    { icon: 'copy', label: 'copy path', run: () => navigator.clipboard?.writeText(plain).catch(() => toast("couldn't copy")) },
    { icon: 'trash', label: 'delete', danger: true, run: () => { if (picked === path) picked = null; deletePath(path) } }
  ])
}
async function rename(path) {
  const folder = path.endsWith('/'), plain = path.replace(/\/$/, '')
  const dot = plain.lastIndexOf('.')
  const name = await ask({ title: 'rename / move', value: plain, ok: 'rename', select: dot > plain.lastIndexOf('/') + 1 ? dot : plain.length })
  const to = name && newPath(name, folder)
  if (!to || to === path || !app.files.size) return
  if (folder && to.startsWith(path)) return toast("can't put a folder inside itself")
  const c = clash(to, p => p === path || (folder && p.startsWith(path)))
  if (c) return toast(`${c.replace(/\/$/, '')} is already there`)
  if (picked === path) picked = to
  await movePath(path, to)
}
