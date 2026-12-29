import { build } from 'esbuild'
import { inline } from './inline.mjs'
import { cpSync, rmSync, readFileSync, writeFileSync, mkdirSync } from 'fs'
import { createHash } from 'crypto'

const test = process.argv.includes('--test'), out = test ? 'test-dist' : 'dist'
rmSync(out, { recursive: true, force: true })
mkdirSync(out)
const js = async one => (await build({
  entryPoints: ['src/main.js'], bundle: true, minify: !test, format: 'iife', target: 'chrome111', write: false, plugins: [inline],
  define: { __ONEFILE__: String(one), __TEST__: String(test) }
})).outputFiles[0].text
cpSync('static', out, { recursive: true })
cpSync('node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff2', out + '/jb.woff2')
const app = await js(false)
writeFileSync(out + '/app.js', app)
const hash = createHash('sha256').update(app + readFileSync('static/app.css') + readFileSync('static/index.html') + readFileSync('static/sw.js')).digest('hex').slice(0, 10)
writeFileSync(out + '/sw.js', readFileSync('static/sw.js', 'utf8').replace('__HASH__', hash))

// everything in one html, for trying it without hosting
const font = readFileSync(out + '/jb.woff2').toString('base64')
const css = readFileSync('static/app.css', 'utf8').replace('url(jb.woff2)', `url(data:font/woff2;base64,${font})`)
const ONE = await js(true)
const about = '<meta name="claude:search" content="A code editor made for phones, in the spirit of Spck and VS Code. Tabs, a file drawer, project search, a live preview with a console, and its own dark keyboard with two joysticks for moving the cursor and selecting text.">'
const one = readFileSync('static/index.html', 'utf8')
  .replace('</title>', () => '</title>\n' + about)
  .replace(/<link rel="manifest".*\n<link rel="icon".*\n/, '')
  .replace('<link rel="stylesheet" href="app.css">', () => `<style>${css}</style>`)
  .replace('<script src="app.js"></script>', () => '')
  .replace('</body>', () => '<script>' + ONE.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--') + '</script></body>')
mkdirSync('onefile', { recursive: true })
writeFileSync('onefile/solace.html', one)
console.log(out, hash, (app.length / 1024).toFixed(0) + ' KB')
