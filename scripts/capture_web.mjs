#!/usr/bin/env node
// Captura prints reais (e grava quadros para o vídeo) de um app web ou site, via Edge/Chrome headless.
// Usa o mesmo arquivo de cenas e os mesmos helpers do capture_electron.mjs.
//
// Uso:
//   node <skill>/scripts/capture_web.mjs --url http://localhost:5173 --scenes cenas.mjs --out .store/screenshots
//        [--size 1920x1080] [--zoom 1] [--record pasta-de-quadros] [--headed] [--timeout 300]
//
// - --url aceita endereço http(s) ou caminho de arquivo HTML.
// - --zoom 1.25 deixa a interface maior no print (viewport CSS = tamanho/zoom), como um zoom de navegador.
// - Suba o servidor de dev do projeto antes (em segundo plano) e derrube ao final.
import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { launchBrowser } from './lib/cdp.mjs'

const require = createRequire(import.meta.url)
const { createHelpers, runScenes } = require('./lib/helpers.cjs')

const argv = process.argv.slice(2)
const get = (name, fallback) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : fallback }
const url = get('--url')
const scenesPath = get('--scenes') && resolve(get('--scenes'))
if (!url || !scenesPath || !existsSync(scenesPath)) {
  console.error('Uso: node capture_web.mjs --url <url|arquivo> --scenes cenas.mjs --out pasta [--size 1920x1080] [--zoom 1] [--record quadros] [--headed]')
  process.exit(2)
}
const [width, height] = get('--size', '1920x1080').split('x').map(Number)
const zoom = Number(get('--zoom', '1'))
const out = resolve(get('--out', '.store/screenshots'))
const recordDir = get('--record') ? resolve(get('--record')) : null
const target = /^[a-z]+:\/\//i.test(url) ? url : pathToFileURL(resolve(url)).href
const mod = await import(pathToFileURL(scenesPath).href)
const scenes = mod.default ?? mod

const timer = setTimeout(() => { console.error('Tempo esgotado'); process.exit(2) }, Number(get('--timeout', '300')) * 1000)
const browser = await launchBrowser({ headless: !argv.includes('--headed') })
let code = 0
try {
  const page = await browser.newPage({ width: Math.round(width / zoom), height: Math.round(height / zoom), scale: zoom })
  await page.navigate(target)
  // Captura e entrada nunca podem se sobrepor: com zoom (deviceScaleFactor != 1), um
  // Page.captureScreenshot em andamento faz o Chrome mapear o mouse sem o zoom e o clique erra o alvo.
  let queue = Promise.resolve()
  const exclusive = (task) => {
    const run = queue.then(task, task)
    queue = run.catch(() => {})
    return run
  }
  const driver = {
    evaluate: (expr) => page.evaluate(expr),
    mouse: (type, x, y) => exclusive(() => page.mouse(type, x, y)),
    insertText: (text) => exclusive(() => page.insertText(text)),
    press: (key) => exclusive(() => page.press(key)),
    reload: () => page.reload(),
    screenshot: (options) => exclusive(() => page.screenshot(options))
  }
  const h = createHelpers(driver, { out, width, height, rest: scenes.rest })
  h.page = page
  await runScenes(h, scenes, { recordDir })
} catch (error) {
  console.error(error.stack || error)
  code = 1
} finally {
  clearTimeout(timer)
  await browser.close()
}
process.exit(code)
