#!/usr/bin/env node
// Renderiza HTML ou SVG em PNG com tamanho exato, via Edge/Chrome headless (sem dependências).
//
// Uso:
//   node render_html.mjs <entrada.html|svg> <LxA> <saida.png> [<entrada2> <LxA> <saida2.png> ...]
//        [--transparent] [--allow-text]
//
// - Espera fontes e o decode() de todas as imagens antes de capturar.
// - Embuta fontes e imagens como data-URI (ou caminhos locais relativos ao HTML).
// - REGRA DA SKILL: material de loja não leva texto. Se o documento tiver qualquer texto visível
//   (HTML, <text> de SVG, conteúdo de ::before/::after), a renderização falha. --allow-text só
//   se o usuário pedir texto explicitamente.
// - --transparent mantém o fundo transparente (ícones, recortes).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { launchBrowser, pngSize, VISIBLE_TEXT_PROBE } from './lib/cdp.mjs'

const raw = process.argv.slice(2)
const flags = new Set(raw.filter((a) => a.startsWith('--')))
const args = raw.filter((a) => !a.startsWith('--'))
if (args.length === 0 || args.length % 3 !== 0) {
  console.error('Uso: node render_html.mjs <entrada.html|svg> <LxA> <saida.png> [...] [--transparent] [--allow-text]')
  process.exit(2)
}
const jobs = []
for (let i = 0; i < args.length; i += 3) {
  const [width, height] = args[i + 1].toLowerCase().split('x').map(Number)
  if (!width || !height) { console.error(`Tamanho inválido: ${args[i + 1]}`); process.exit(2) }
  jobs.push({ input: resolve(args[i]), width, height, output: resolve(args[i + 2]) })
}

const browser = await launchBrowser()
let failed = false
try {
  for (const job of jobs) {
    const page = await browser.newPage({ width: job.width, height: job.height, transparent: flags.has('--transparent') })
    let text
    if (/\.svg$/i.test(job.input)) {
      // SVG com width/height fixos sairia cortado: encaixa num <img> do tamanho pedido.
      const source = readFileSync(job.input, 'utf8')
      text = [...source.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<(text|textPath)\b[^>]*>([^<]*)/g)].map((m) => `<svg ${m[1]}> ${m[2].trim()}`)
      const html = `<!doctype html><html><body style="margin:0;background:transparent">` +
        `<img src="data:image/svg+xml;base64,${Buffer.from(source).toString('base64')}" ` +
        `style="display:block;width:${job.width}px;height:${job.height}px;object-fit:contain"></body></html>`
      await page.navigate(`data:text/html;base64,${Buffer.from(html).toString('base64')}`)
      await page.settle()
    } else {
      await page.navigate(pathToFileURL(job.input).href)
      await page.settle()
      text = await page.evaluate(VISIBLE_TEXT_PROBE)
    }
    if (text.length && !flags.has('--allow-text')) {
      console.error(`RECUSADO ${job.input}: o material de loja não pode ter texto. Encontrado: ${JSON.stringify(text.slice(0, 5))}`)
      failed = true
      await page.close()
      continue
    }
    const png = await page.screenshot()
    const size = pngSize(png)
    if (!size || size.width !== job.width || size.height !== job.height) {
      throw new Error(`Captura com tamanho inesperado: ${JSON.stringify(size)}; esperado ${job.width}x${job.height}`)
    }
    mkdirSync(dirname(job.output), { recursive: true })
    writeFileSync(job.output, png)
    console.log(`${job.output} ${job.width}x${job.height}`)
    await page.close()
  }
} catch (error) {
  console.error(error.message || error)
  failed = true
} finally {
  await browser.close()
}
process.exit(failed ? 1 : 0)
