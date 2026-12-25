import { build } from 'esbuild'
import { compile } from 'svelte/compiler'
import { readFileSync, writeFileSync } from 'node:fs'
const read = (path) => readFileSync(path, 'utf8')
const svelte = {
  name: 'svelte',
  setup(b) {
    b.onLoad({ filter: /\.svelte$/ }, ({ path }) => {
      const { js, warnings } = compile(read(path), {
        generate: 'client',
        filename: path,
        css: 'injected',
      })
      for (const w of warnings) console.warn(w.message)
      return { contents: js.code, loader: 'js' }
    })
  },
}
const result = await build({
  entryPoints: ['src/main.js'],
  bundle: true,
  loader: { '.txt': 'text' },
  minify: true,
  write: false,
  platform: 'browser',
  format: 'iife',
  target: 'es2022',
  plugins: [svelte],
  conditions: ['svelte', 'browser'],
  legalComments: 'none',
})
const js = result.outputFiles[0].text.replaceAll(/<\/script/gi, '<\\/script')
const font = readFileSync(
  'node_modules/@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2',
).toString('base64')
const css = read('src/style.css').replace('FONTDATA', font)
const licenses = [
  'svelte/LICENSE.md',
  '@lucide/svelte/LICENSE',
  '@fontsource-variable/jetbrains-mono/LICENSE',
  'fflate/LICENSE',
]
  .map((file) => file + '\n' + read('node_modules/' + file))
  .join('\n\n')
writeFileSync(
  'docs/index.html',
  `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="description" content="Read your script in short parts. Record as many takes as you like and export your voiceover. Works locally in your browser.">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; media-src blob: data:; img-src data:; font-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 36 36'%3E%3Crect width='36' height='36' rx='8' fill='%23141a27'/%3E%3Cpath d='M24 13C24 5 11 5 11 14V22C11 31 24 31 24 23' fill='none' stroke='white' stroke-width='4'/%3E%3C/svg%3E">
<title>Cuefold · Voiceover studio</title><style>${css}</style></head>
<body><div id="app"></div><noscript>Enable JavaScript to record audio.</noscript><script>${js}</script>
<!-- ${licenses.replaceAll('-->', '-- >')} --></body></html>\n`,
)
