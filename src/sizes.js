import { app } from './app.js'

export const BASE = 13, LOW = 6, HIGH = 24
// name, normal size, how much it follows the global size going down and going up. 1 is fully, .5 is half as fast
// titles and tiny text shrink slower so they stay readable, keys grow slower so they fit
export const PARTS = {
  code: ['code', 13, 1, 1],
  nums: ['line numbers', 13, 1, 1],
  sugg: ['suggestions', 12, .8, 1],
  tip: ['error messages', 12, .8, 1],
  tabs: ['tabs', 13, .9, .8],
  files: ['files', 13, .9, 1],
  badge: ['file type badges', 10, .5, .5],
  title: ['titles', 13, .5, 1],
  menu: ['menus and popups', 13, .9, 1],
  ui: ['settings and buttons', 13, .8, .8],
  note: ['small notes', 11, .5, 1],
  field: ['text boxes', 14, .8, .8],
  quick: ['quick open', 13, .9, 1],
  found: ['search results', 12, .8, 1],
  log: ['console', 12, .8, 1],
  peek: ['file peek', 11, .6, 1],
  key: ['letter keys', 14, .8, .4],
  hint: ['key corners', 8, .5, .4],
  sym: ['symbol keys', 13, .8, .4],
  snip: ['snippet keys', 11, .8, .5],
  stick: ['joystick labels', 12, .6, .6]
}
export const least = k => k === 'hint' || k === 'badge' ? 4 : LOW
export const most = k => k === 'code' ? 40 : Math.round(PARTS[k][1] * 1.7)
const clamp = (k, v) => Math.max(least(k), Math.min(most(k), v))
export const auto = k => {
  const [, px, down, up] = PARTS[k], r = app.settings.text / BASE
  return clamp(k, Math.round(px * r ** (r < 1 ? down : up)))
}
// sizes holds how far each part was moved from its automatic size, so it still follows the global one
export const size = k => clamp(k, auto(k) + (app.settings.sizes[k] || 0))
export function nudge(k, d) {
  const by = clamp(k, size(k) + d) - auto(k), all = { ...app.settings.sizes }
  if (by) all[k] = by
  else delete all[k]
  app.settings.sizes = all
}
// settings saved before every part had its own size
export function oldSizes(s) {
  if (!s.uiSize && !s.font) return
  const sizes = {}, ui = (s.uiSize || BASE) - BASE, code = (s.font || BASE) - BASE
  if (ui) for (const k of ['tabs', 'files', 'title', 'menu', 'ui', 'note', 'quick']) sizes[k] = ui
  if (code) sizes.code = sizes.nums = code
  s.sizes = { ...sizes, ...s.sizes }
  delete s.uiSize
  delete s.font
}
