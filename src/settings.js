import { $, h, field, icon, btn, pushLayer, popup, menu, toast } from './ui.js'
import { app, saveSettings } from './app.js'
import * as cm from './cm.js'
import { buildKeys, setSystem, setSticks, editSymbols } from './keys.js'
import { exportZip } from './drawer.js'
import { PARTS, LOW, HIGH, size, nudge } from './sizes.js'

export const THEMES = {
  monokai: ['Monokai', { fg: '#f8f8f2', kw: '#f92672', str: '#e6db74', num: '#ae81ff', com: '#88846f', fn: '#a6e22e', type: '#66d9ef', tag: '#f92672', op: '#f92672', prop: '#f8f8f2', esc: '#ae81ff' }],
  dracula: ['Dracula', { fg: '#f8f8f2', kw: '#ff79c6', str: '#f1fa8c', num: '#bd93f9', com: '#6272a4', fn: '#50fa7b', type: '#8be9fd', tag: '#ff79c6', op: '#ff79c6', prop: '#f8f8f2', esc: '#ffb86c' }],
  onedark: ['One Dark', { fg: '#abb2bf', kw: '#c678dd', str: '#98c379', num: '#d19a66', com: '#6b7384', fn: '#61afef', type: '#e5c07b', tag: '#e06c75', op: '#56b6c2', prop: '#e06c75', esc: '#56b6c2' }],
  github: ['GitHub Dark', { fg: '#e6edf3', kw: '#ff7b72', str: '#a5d6ff', num: '#79c0ff', com: '#8b949e', fn: '#d2a8ff', type: '#ffa657', tag: '#7ee787', op: '#ff7b72', prop: '#79c0ff', esc: '#79c0ff' }],
  onelight: ['One Light', { bg: '#fafafa', fg: '#383a42', kw: '#a626a4', str: '#50a14f', num: '#986801', com: '#8f9096', fn: '#4078f2', type: '#b07600', tag: '#e45649', op: '#0184bc', prop: '#e45649', esc: '#0184bc' }]
}
const ACCENTS = ['#7aa7d9', '#7fc4c0', '#8fbf7f', '#d9b36c', '#d98a7a', '#c98bc4', '#9d92de', '#b8b8b8']

export function applyLook() {
  const s = app.settings, r = document.documentElement.style, t = (THEMES[s.theme] || THEMES.monokai)[1]
  for (const k of ['fg', 'kw', 'str', 'num', 'com', 'fn', 'type', 'tag', 'op', 'prop', 'esc']) r.setProperty('--' + k, t[k])
  r.setProperty('--code', t.bg || '#000')
  document.body.classList.toggle('light', !!t.bg)
  r.setProperty('--accent', /^#[\da-f]{6}$/i.test(s.accent) ? s.accent : ACCENTS[0])
  for (const k in PARTS) r.setProperty('--f-' + k, size(k) + 'px')
  r.setProperty('--row', s.row + 'px')
  cm.configure({ wrap: s.wrap, marks: s.marks, tab: s.tab })
  app.view?.requestMeasure()
}
const set = (k, v) => {
  app.settings[k] = v
  saveSettings()
  applyLook()
  if ((k === 'wrap' || k === 'marks') && app.view && !$('#code').hidden) app.view.dispatch({ effects: cm.reconf() })
}

const num = (k, min, max, step = 1, unit = '') => {
  const out = h('span', { cls: 'nv' }), show = () => { out.textContent = app.settings[k] + unit }
  const go = d => () => { set(k, Math.max(min, Math.min(max, app.settings[k] + d))); show() }
  show()
  return h('div', { cls: 'num' }, h('button', { 'aria-label': 'less', onclick: go(-step) }, '−'), out, h('button', { 'aria-label': 'more', onclick: go(step) }, '+'))
}
// every number here can move when the global size does
const shown = () => document.querySelectorAll('#settings [data-f]').forEach(e => { e.textContent = size(e.dataset.f) })
const globalSize = () => { const n = num('text', LOW, HIGH); n.addEventListener('click', shown); return n }
const part = k => {
  const go = d => () => { nudge(k, d); saveSettings(); applyLook(); shown() }
  return h('div', { cls: 'num' }, h('button', { 'aria-label': 'less', onclick: go(-1) }, '−'), h('span', { cls: 'nv', 'data-f': k }, String(size(k))), h('button', { 'aria-label': 'more', onclick: go(1) }, '+'))
}
const flip = (k, f) => {
  const b = h('button', { cls: 'sw' + (app.settings[k] ? ' on' : ''), role: 'switch', 'aria-checked': String(!!app.settings[k]), onclick: () => {
    const v = !app.settings[k]
    f ? f(v) : set(k, v)
    b.classList.toggle('on', v); b.setAttribute('aria-checked', String(v))
  } }, h('i'))
  return b
}
const drop = (label, open) => { const b = h('button', { cls: 'dd', onclick: () => open(b) }, label(), icon('down')); b.redo = () => b.firstChild.replaceWith(label()); return b }
const swatch = t => h('span', { cls: 'sws', style: `background:${t.bg || '#000'}` }, ['kw', 'str', 'fn', 'num', 'type'].map(k => h('i', { style: 'background:' + t[k] })))

function themePick() {
  return drop(() => THEMES[app.settings.theme]?.[0] || 'Monokai', b => {
    const p = menu(b, Object.entries(THEMES).map(([id, [name, t]]) => ({ label: name, swatch: swatch(t), stay: true, on: id === app.settings.theme, run: () => {
      set('theme', id); b.redo()
      ;[...p.box.children].forEach((e, i) => e.classList.toggle('on', Object.keys(THEMES)[i] === id))
    } })), { align: 'right' })
  })
}
function accentPick() {
  const dot = () => h('span', { cls: 'dot', style: 'background:var(--accent)' })
  return drop(dot, b => {
    const hex = field({ value: app.settings.accent, 'aria-label': 'hex color', maxlength: '7' })
    const dots = h('div', { cls: 'dots' }, ACCENTS.map(c => h('button', { 'aria-label': c, style: 'background:' + c, onclick: () => { set('accent', c); hex.value = c } })))
    hex.addEventListener('input', () => { const v = hex.value.trim().replace(/^#?/, '#'); if (/^#[\da-f]{6}$/i.test(v)) set('accent', v) })
    popup(b, [dots, hex], { align: 'right', cls: 'acc', width: 190 })
  })
}

const sections = () => [
  ['look', [
    ['theme', themePick()], ['accent', accentPick()], ['row height', num('row', 14, 44, 2)]
  ]],
  ['font size', [
    ['everything', globalSize(), 'titles and tiny text shrink slower, so they stay readable'],
    ...Object.keys(PARTS).map(k => [PARTS[k][0], part(k)]),
    ['undo the separate sizes', h('button', { cls: 'dd', onclick: () => { set('sizes', {}); shown() } }, 'reset'), 'all of them go back to following everything']
  ]],
  ['editor', [
    ['word wrap', flip('wrap')], ['show spaces and line ends', flip('marks')],
    ['stop endless loops', flip('loops'), 'in the preview, after 8 seconds'],
    ['indent for new files', num('tab', 2, 8, 2), 'files that already have code keep their own']
  ]],
  ['keyboard', [
    ['joysticks', flip('sticks', setSticks), 'or drag both arrow keys down to hide them, up to show them'],
    ['stick sensitivity', num('stick', 30, 250, 10, '%')],
    ['android keyboard', flip('system', setSystem), 'for swipe typing, emoji and voice'],
    ['symbols and snippets', h('button', { cls: 'dd', onclick: editSymbols }, 'edit')],
    ['keyboard height', h('button', { cls: 'dd', onclick: () => { app.settings.kbH = 222; app.settings.kbMini = false; saveSettings(); buildKeys() } }, 'reset')]
  ]],
  ['files', [
    ['export this project', h('button', { cls: 'dd', onclick: () => exportZip() }, 'zip')],
    ['remind me to export', flip('remind'), 'android can wipe browser storage, a zip is the only backup'],
    ['storage used', used()]
  ]]
]
function used() {
  const e = h('span', { cls: 'nv' }, '?')
  navigator.storage?.estimate?.().then(s => { e.textContent = (s.usage / 1048576).toFixed(1) + ' MB' }).catch(() => {})
  return e
}

let close = null
export function settings() {
  if (close) return
  const el = $('#settings'), body = h('div', { cls: 'sbody' }), tabs = h('div', { cls: 'stabs' })
  const q = field({ placeholder: 'find a setting', 'aria-label': 'find a setting' })
  const secs = sections().map(([name, rows]) => {
    const box = h('fieldset', null, h('legend', null, name), rows.map(([label, ctl, note]) => {
      const r = h('div', { cls: 'sr' }, h('div', { cls: 'sl' }, label, note ? h('small', null, note) : null), ctl)
      r.words = (name + ' ' + label + ' ' + (note || '')).toLowerCase()
      return r
    }))
    const tab = h('button', { cls: 'seg', onclick: () => { lock = Date.now() + 500; pick(tab); body.scrollTo({ top: box.offsetTop - body.offsetTop - 6, behavior: 'smooth' }) } }, name)
    return { box, tab }
  })
  let lock = 0
  const pick = t => secs.forEach(s => s.tab.classList.toggle('on', s.tab === t))
  body.append(...secs.map(s => s.box), h('div', { cls: 'none', hidden: true }, 'nothing matches'))
  body.addEventListener('scroll', () => {
    if (Date.now() < lock) return
    const end = body.scrollTop + body.clientHeight >= body.scrollHeight - 2
    let cur = secs[0]
    for (const s of secs) if (!s.box.hidden && (end || s.box.offsetTop - body.offsetTop <= body.scrollTop + 40)) cur = s
    pick(cur.tab)
  })
  q.addEventListener('input', () => {
    const w = q.value.toLowerCase().trim()
    let any = false
    for (const s of secs) {
      let n = 0
      for (const r of s.box.querySelectorAll('.sr')) { r.hidden = !r.words.includes(w); if (!r.hidden) n++ }
      s.box.hidden = !n; any ||= !!n
    }
    body.lastChild.hidden = any
  })
  tabs.append(...secs.map(s => s.tab))
  el.replaceChildren(h('div', { cls: 'fr' }, q, btn('x', 'close settings', () => close())), tabs, body)
  pick(secs[0].tab)
  el.hidden = false
  document.body.classList.add('setting')
  const dropL = pushLayer(() => close(), 6)
  close = () => { dropL(); close = null; el.hidden = true; document.body.classList.remove('setting'); document.activeElement?.blur?.() }
}
