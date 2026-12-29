import { transform } from 'esbuild'
import { readFileSync } from 'fs'

// the preview's setup script goes inside the page as one line, so error lines still match
export const inline = { name: 'inline', setup(b) {
  b.onResolve({ filter: /\?text$/ }, a => ({ path: new URL('./src/' + a.path.slice(2, -5), import.meta.url).pathname, namespace: 'inline' }))
  b.onLoad({ filter: /./, namespace: 'inline' }, async a => {
    const { code } = await transform('var F = ' + readFileSync(a.path, 'utf8'), { minify: true, target: 'chrome111', supported: { 'template-literal': false } })
    const text = code.trim().replace(/^var F=/, '').replace(/;$/, '').replace(/<\/script/gi, '<\\/script')
    if (text.includes('\n')) throw Error('setup script has to stay on one line')
    return { contents: text, loader: 'text' }
  })
} }
