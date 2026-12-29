export const $ = s => document.querySelector(s)

export function h(tag, props, ...kids) {
  const el = document.createElement(tag)
  for (const k in props || {}) {
    const v = props[k]
    if (v == null || v === false) continue
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v)
    else if (k === 'style') el.style.cssText = v
    else if (k === 'value') el.value = v
    else el.setAttribute(k === 'cls' ? 'class' : k, v === true ? '' : v)
  }
  el.append(...kids.flat(9).filter(k => k != null && k !== false))
  return el
}

const paths = {
  menu: 'M2 4h12M2 8h12M2 12h12',
  plus: 'M8 3v10M3 8h10',
  x: 'M4 4l8 8M12 4l-8 8',
  search: 'M11.5 7a4.5 4.5 0 1 1-9 0a4.5 4.5 0 0 1 9 0zM10.3 10.3L14 14',
  run: 'M4.5 2.8v10.4L13 8z',
  dots: 'M3 8h.01M8 8h.01M13 8h.01',
  gear: 'M6.4 3.6L6.5 1.6L9.5 1.6L9.6 3.6L11 4.4L12.8 3.5L14.3 6.1L12.6 7.2L12.6 8.8L14.3 9.9L12.8 12.5L11 11.6L9.6 12.4L9.5 14.4L6.5 14.4L6.4 12.4L5 11.6L3.2 12.5L1.7 9.9L3.4 8.8L3.4 7.2L1.7 6.1L3.2 3.5L5 4.4zM9.9 8a1.9 1.9 0 1 1-3.8 0a1.9 1.9 0 0 1 3.8 0z',
  import: 'M8 2v8M4.8 7L8 10.2L11.2 7M2.5 11v2.5h11V11',
  export: 'M8 10.2V2.2M4.8 5.2L8 2l3.2 3.2M2.5 11v2.5h11V11',
  newfile: 'M8.5 2H3.5v12h5M8.5 2L12 5.5V8M12 10v5M9.5 12.5h5',
  newfolder: 'M8 13H2V3.5h4L7.5 5.5H14V8M12 10v5M9.5 12.5h5',
  folder: 'M2 13V3.5h4.2L7.7 5.5H14V13z',
  right: 'M6 3.5L10.5 8L6 12.5',
  down: 'M3.5 6L8 10.5L12.5 6',
  undo: 'M5.5 3L2.5 6l3 3M3 6h6.5a3.8 3.8 0 0 1 0 7.5H6',
  tab: 'M2 8h9M7.8 4.5L11.3 8l-3.5 3.5M14 3.5v9',
  shift: 'M8 2.5L2.8 8H5.5v5h5V8h2.7z',
  back: 'M5.5 3.5H14v9H5.5L1.8 8zM8 6l3.5 4M11.5 6L8 10',
  enter: 'M13.5 3.5v5h-10M6.5 5.2L3.2 8.5l3.3 3.3',
  kb: 'M1.8 4h12.4v8.5H1.8zM4.3 6.6h.01M6.8 6.6h.01M9.3 6.6h.01M11.7 6.6h.01M5 9.8h6',
  arrow: 'M13 8H3.2M7 4L3 8l4 4',
  copy: 'M6 5.5h7.5V14H6zM3.8 10.5H2.5V2H10v1.3',
  cut: 'M5.8 11.8a1.9 1.9 0 1 1-3.8 0a1.9 1.9 0 0 1 3.8 0zM14 11.8a1.9 1.9 0 1 1-3.8 0a1.9 1.9 0 0 1 3.8 0zM5 10.3L11 2M11 10.3L5 2',
  paste: 'M5.5 3H3v11h10V3h-2.5M5.8 1.8h4.4v2.7H5.8z',
  line: 'M2 4h12M2 12h7M2 8h12',
  block: 'M6 2.5H4.5v4L3 8l1.5 1.5v4H6M10 2.5h1.5v4L13 8l-1.5 1.5v4H10',
  dup: 'M2.5 2.5h8v8h-8zM13.5 6v7.5H6',
  comment: 'M9.5 2.5l-3 11M4 5L1.5 8L4 11M12 5l2.5 3L12 11',
  trash: 'M2.5 4.5h11M6 4.5V2.5h4v2M4 4.5l.7 9h6.6l.7-9',
  pencil: 'M10.5 2.8l2.7 2.7L5.7 13H3v-2.7z',
  check: 'M3 8.5L6.5 12L13 4.5',
  console: 'M3 4l4 4l-4 4M8.5 12.5H13',
  reload: 'M13 8a5 5 0 1 1-1.6-3.7M13.2 1.8v3h-3',
  swap: 'M2.5 5.5h10M9.8 2.8l2.7 2.7l-2.7 2.7M13.5 10.5h-10',
  left: 'M10 3.5L5.5 8L10 12.5'
}
export function icon(name, cls = '') {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  s.setAttribute('viewBox', '0 0 16 16')
  s.setAttribute('class', 'ic ' + cls)
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  p.setAttribute('d', paths[name])
  if (name === 'dots') p.setAttribute('stroke-width', '2.4')
  s.append(p)
  return s
}
export const iconPath = name => paths[name]

export const btn = (name, label, run, cls = '') =>
  h('button', { cls: 'ib ' + cls, 'aria-label': label, title: label, onclick: run }, icon(name))

// things the back button closes, last one first
const layers = []
export function pushLayer(close, rank = 5) {
  const l = { close, rank }
  layers.push(l)
  return () => { const i = layers.indexOf(l); if (i >= 0) layers.splice(i, 1) }
}
export function closeTop(least = 0) {
  const top = Math.max(...layers.map(l => l.rank))
  if (!layers.length || top < least) return false
  layers.filter(l => l.rank === top).pop().close()
  return true
}

// text fields share one place so the keyboard mode can be switched for all of them
let fieldMode = 'none'
export function setFieldMode(m) {
  fieldMode = m
  for (const f of document.querySelectorAll('input.fld')) f.setAttribute('inputmode', m)
}
export const field = props => h('input', {
  autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', type: 'text',
  inputmode: fieldMode, ...props, cls: 'fld ' + (props.cls || '')
})

// tap and hold on one element, scrolling cancels both
export function press(el, { tap, hold, move, up, ms = 380 }) {
  let id = null, timer, sx, sy, held = false
  const stop = () => { clearTimeout(timer); id = null }
  el.addEventListener('pointerdown', e => {
    if (id !== null || e.button > 0) return
    id = e.pointerId; sx = e.clientX; sy = e.clientY; held = false
    if (hold) timer = setTimeout(() => { held = true; hold(e) }, ms)
  })
  el.addEventListener('pointermove', e => {
    if (e.pointerId !== id) return
    if (held) return move && move(e)
    if (Math.hypot(e.clientX - sx, e.clientY - sy) > 9) stop()
  })
  el.addEventListener('pointerup', e => {
    if (e.pointerId !== id) return
    stop()
    if (held) { el.dataset.held = 1; setTimeout(() => delete el.dataset.held, 60); up && up(e) }
  })
  el.addEventListener('pointercancel', e => { if (e.pointerId === id) { stop(); if (held) up && up(null) } })
  // a held row must not scroll under the finger
  el.addEventListener('touchmove', e => { if (held && id !== null) e.preventDefault() }, { passive: false })
  el.addEventListener('click', e => { if (!el.dataset.held && tap) tap(e) })
}

export function popup(anchor, content, { cls = '', width, onclose, align } = {}) {
  const r = anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : anchor
  const box = h('div', { cls: 'pop ' + cls }, content)
  const back = h('div', { cls: 'popback' }, box)
  if (width) box.style.width = width + 'px'
  document.body.append(back)
  const W = innerWidth, H = innerHeight - ($('#kb')?.offsetHeight || 0), bw = box.offsetWidth
  let x = align === 'right' ? r.right - bw : r.left
  box.style.left = Math.max(4, Math.min(x, W - bw - 4)) + 'px'
  const below = H - r.bottom - 8, above = r.top - 8, bh = box.offsetHeight
  if (bh <= below || below >= above) {
    box.style.top = r.bottom + 2 + 'px'
    box.style.maxHeight = below + 'px'
  } else {
    box.style.bottom = innerHeight - r.top + 2 + 'px'
    box.style.maxHeight = above + 'px'
  }
  let open = true
  const close = () => {
    if (!open) return
    open = false
    drop(); back.remove(); onclose && onclose()
  }
  const drop = pushLayer(close, 9)
  back.addEventListener('pointerdown', e => {
    if (e.target !== back) return
    e.preventDefault()
    // eat the click that follows so it doesn't land on what's under
    const eat = ev => { ev.stopPropagation(); ev.preventDefault() }
    addEventListener('click', eat, { capture: true, once: true })
    setTimeout(() => removeEventListener('click', eat, true), 400)
    close()
  })
  return { box, close }
}

export function menu(anchor, items, opts = {}) {
  let p
  const rows = items.filter(Boolean).map(it => it === '-' ? h('div', { cls: 'mline' }) : h('button', {
    cls: 'mi' + (it.danger ? ' danger' : '') + (it.on ? ' on' : ''),
    onclick: () => { if (!it.stay) p.close(); it.run && it.run(p) }
  }, it.icon ? icon(it.icon) : it.swatch ? it.swatch : null, h('span', { cls: 'ml' }, it.label), it.right ? h('span', { cls: 'mr' }, it.right) : null))
  p = popup(anchor, rows, { cls: 'menu', ...opts })
  return p
}

export function ask({ title, value = '', ok = 'ok', select, hint }) {
  return new Promise(res => {
    const f = field({ value, placeholder: hint || '' })
    let result = null
    const done = () => { result = f.value.trim() || null; p.close() }
    f.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); done() } })
    const p = popup({ left: innerWidth / 2 - 140, right: 0, top: 40, bottom: 52 }, [
      h('div', { cls: 'dt' }, title), f,
      h('div', { cls: 'db' }, h('button', { cls: 'tb', onclick: () => p.close() }, 'cancel'), h('button', { cls: 'tb main', onclick: done }, ok))
    ], { cls: 'dlg', width: 280, onclose: () => res(result) })
    f.focus()
    f.setSelectionRange(0, select ?? value.length)
  })
}

export function sure({ title, text, ok }) {
  return new Promise(res => {
    let yes = false
    const p = popup({ left: innerWidth / 2 - 140, right: 0, top: 40, bottom: 90 }, [
      h('div', { cls: 'dt' }, title), text ? h('div', { cls: 'dx' }, text) : null,
      h('div', { cls: 'db' }, h('button', { cls: 'tb', onclick: () => p.close() }, 'cancel'), h('button', { cls: 'tb danger', onclick: () => { yes = true; p.close() } }, ok))
    ], { cls: 'dlg', width: 280, onclose: () => res(yes) })
  })
}

let toastEl, toastTimer
export function toast(text, { action, run, ms = 2200 } = {}) {
  toastEl?.remove()
  clearTimeout(toastTimer)
  toastEl = h('div', { cls: 'toast', role: 'status' }, h('span', null, text), action ? h('button', { onclick: () => { toastEl.remove(); run() } }, action) : null)
  const kb = $('#kb')
  toastEl.style.bottom = (kb ? kb.offsetHeight : 0) + 12 + 'px'
  document.body.append(toastEl)
  const el = toastEl
  toastTimer = setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 250) }, ms)
}

export const ago = t => {
  const m = (Date.now() - t) / 60000
  return m < 1 ? 'now' : m < 60 ? Math.floor(m) + 'm' : m < 1440 ? Math.floor(m / 60) + 'h' : m < 43200 ? Math.floor(m / 1440) + 'd' : m < 525600 ? Math.floor(m / 43200) + 'mo' : Math.floor(m / 525600) + 'y'
}
export const base = p => p.slice(p.lastIndexOf('/') + 1)
export const dir = p => p.slice(0, p.lastIndexOf('/') + 1)
export const ext = p => { const b = base(p), i = b.lastIndexOf('.'); return i < 0 ? '' : b.slice(i + 1).toLowerCase() }

const badges = {
  js: ['js', '#e8d44d'], mjs: ['js', '#e8d44d'], cjs: ['js', '#e8d44d'], jsx: ['jsx', '#61c9ea'], ts: ['ts', '#4f9be0'], tsx: ['tsx', '#4f9be0'],
  html: ['<>', '#e8764a'], htm: ['<>', '#e8764a'], css: ['#', '#5fa8e8'], json: ['{}', '#d8b04a'], md: ['md', '#8fa6b8'], py: ['py', '#6fa3cf'],
  lua: ['lua', '#7a8cf0'], luau: ['lu', '#7a8cf0'], c: ['c', '#7ba7d9'], h: ['h', '#b08be0'], cpp: ['c+', '#7ba7d9'], rs: ['rs', '#d89a78'],
  png: ['▣', '#7fc08a'], jpg: ['▣', '#7fc08a'], jpeg: ['▣', '#7fc08a'], gif: ['▣', '#7fc08a'], webp: ['▣', '#7fc08a'], svg: ['▣', '#e0a24a'],
  mp3: ['♪', '#c98be0'], wav: ['♪', '#c98be0'], ogg: ['♪', '#c98be0'], wasm: ['wa', '#8a7bf0'], sh: ['$', '#89c37a'], xml: ['<>', '#89b37a']
}
export function fileIcon(path) {
  const [t, c] = badges[ext(path)] || ['≡', '#8a8a8a']
  return h('span', { cls: 'fi l' + t.length, style: 'color:' + c, 'aria-hidden': 'true' }, t)
}
