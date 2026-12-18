import { readFile, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
const read = (name) => readFile(name, 'utf8')
// Vite can leave a doubled CR where it moves the entry script on Windows.
let html = (await read('dist/index.html')).replace(/\r+\n/g, '\n')
const bundle = html.match(/<script [^>]*src="\.\/(assets\/[^"]+\.js)"[^>]*><\/script>/)
const sheet = html.match(/<link rel="stylesheet" [^>]*href="\.\/(assets\/[^"]+\.css)"[^>]*>/)
assert(
  bundle && sheet && !html.includes('modulepreload'),
  'Offline export expects a single Vite entry',
)
const js = await read('dist/' + bundle[1])
const css = await read('dist/' + sheet[1])
const icon = await readFile('dist/rack.svg', 'base64')
const notices = []
for (const pkg of ['three', 'vue', 'pinia', 'lucide-vue-next', '@vue/devtools-api']) {
  notices.push(pkg + '\n' + (await read('node_modules/' + pkg + '/LICENSE')))
}
const escaped = js.replace(/<\/script/gi, '<\\/script')
html = html
  .replace(bundle[0], () => '<script type="module">' + escaped + '</script>')
  .replace(sheet[0], () => '<style>' + css + '</style>')
  .replace('./rack.svg', 'data:image/svg+xml;base64,' + icon)
  .replace(
    '</body>',
    () =>
      '<script type="text/plain" id="third-party-licenses">' +
      notices.join('\n') +
      '</script></body>',
  )
await writeFile('菜鸟桌球.html', html)
console.log('Offline game saved to 菜鸟桌球.html')
