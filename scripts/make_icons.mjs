#!/usr/bin/env node
// Gera todos os tamanhos de ícone a partir de UMA fonte (SVG de preferência; PNG/JPG/WebP também),
// renderizando cada tamanho no Edge/Chrome headless com fundo transparente. Sem dependências.
//
// Uso:
//   node make_icons.mjs <fonte.svg|png> <pasta-saida> [--sizes 16,32,48,64,96,128,180,192,256,512,1024]
//        [--prefix icon-] [--ico caminho/app.ico] [--allow-text]
//
// - Saída: <pasta>/<prefix><tamanho>.png (padrão da .store: icon-512.png).
// - SVG é rasterizado direto em cada tamanho (nítido até em 16 px).
// - --ico grava um .ico com entradas PNG (16..256), que mantém alpha em qualquer escala do Windows.
// - REGRA DA SKILL: ícone sem texto, letras ou monogramas. SVG com <text> é recusado
//   (a não ser com --allow-text, só se o usuário pedir).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, extname, join, resolve } from 'node:path'
import { launchBrowser, pngSize } from './lib/cdp.mjs'

const raw = process.argv.slice(2)
const option = (name, fallback) => {
  const index = raw.indexOf(name)
  return index >= 0 ? raw[index + 1] : fallback
}
const positional = raw.filter((arg, i) => !arg.startsWith('--') && !['--sizes', '--prefix', '--ico'].includes(raw[i - 1]))
if (positional.length !== 2) {
  console.error('Uso: node make_icons.mjs <fonte.svg|png> <pasta-saida> [--sizes ...] [--prefix icon-] [--ico app.ico] [--allow-text]')
  process.exit(2)
}
const [sourcePath, outDir] = positional.map((p) => resolve(p))
const sizes = option('--sizes', '16,32,48,64,96,128,180,192,256,512,1024').split(',').map(Number)
const prefix = option('--prefix', 'icon-')
const icoPath = option('--ico', null)
const icoSizes = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256]

const mime = { '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' }[extname(sourcePath).toLowerCase()]
if (!mime) { console.error(`Formato não suportado: ${sourcePath}`); process.exit(2) }
const source = readFileSync(sourcePath)
if (mime === 'image/svg+xml' && !raw.includes('--allow-text')) {
  const text = [...source.toString('utf8').replace(/<!--[\s\S]*?-->/g, '').matchAll(/<(text|textPath)\b[^>]*>([^<]*)/g)].map((m) => m[2].trim())
  if (text.length) {
    console.error(`RECUSADO: o ícone não pode ter texto. <text> encontrado: ${JSON.stringify(text)}`)
    process.exit(1)
  }
}
if (mime !== 'image/svg+xml') console.warn('Aviso: fonte raster. Prefira SVG; confira à mão que não há letras no ícone.')

const html = `<!doctype html><html><body style="margin:0;background:transparent">` +
  `<img id="icon" src="data:${mime};base64,${source.toString('base64')}" style="display:block;object-fit:contain"></body></html>`
const browser = await launchBrowser()
const rendered = new Map()
try {
  const page = await browser.newPage({ width: 64, height: 64, transparent: true })
  await page.navigate(`data:text/html;base64,${Buffer.from(html).toString('base64')}`)
  for (const size of [...new Set([...sizes, ...(icoPath ? icoSizes : [])])].sort((a, b) => a - b)) {
    await page.send('Emulation.setDeviceMetricsOverride', { width: size, height: size, deviceScaleFactor: 1, mobile: false })
    await page.evaluate(`(() => { const i = document.getElementById('icon'); i.style.width = i.style.height = '${size}px'; return true })()`)
    await page.settle()
    const png = await page.screenshot()
    const actual = pngSize(png)
    if (actual?.width !== size || actual?.height !== size) throw new Error(`Tamanho inesperado para ${size}: ${JSON.stringify(actual)}`)
    rendered.set(size, png)
  }
} finally {
  await browser.close()
}

mkdirSync(outDir, { recursive: true })
for (const size of sizes) {
  const file = join(outDir, `${prefix}${size}.png`)
  writeFileSync(file, rendered.get(size))
}
console.log(`${sizes.length} ícones em ${outDir}: ${sizes.join(', ')}`)

if (icoPath) {
  const images = icoSizes.map((size) => rendered.get(size))
  const header = Buffer.alloc(6 + images.length * 16)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(images.length, 4)
  let offset = header.length
  images.forEach((image, index) => {
    const entry = 6 + index * 16
    const size = icoSizes[index]
    header.writeUInt8(size === 256 ? 0 : size, entry)
    header.writeUInt8(size === 256 ? 0 : size, entry + 1)
    header.writeUInt16LE(1, entry + 4)
    header.writeUInt16LE(32, entry + 6)
    header.writeUInt32LE(image.length, entry + 8)
    header.writeUInt32LE(offset, entry + 12)
    offset += image.length
  })
  mkdirSync(dirname(resolve(icoPath)), { recursive: true })
  writeFileSync(resolve(icoPath), Buffer.concat([header, ...images]))
  console.log(`ICO: ${resolve(icoPath)} (${icoSizes.join(', ')})`)
}
