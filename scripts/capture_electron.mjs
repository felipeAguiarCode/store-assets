#!/usr/bin/env node
// Captura prints reais (e grava quadros para o vídeo) de um app Electron já compilado, num perfil
// temporário e isolado. O roteiro de cada projeto fica num arquivo de cenas (veja assets/scenes-example.cjs).
//
// Uso (na raiz do projeto, depois do build):
//   node <skill>/scripts/capture_electron.mjs --scenes cenas.cjs --out .store/screenshots
//        [--main out/main/index.js] [--size 1920x1080] [--zoom 1.2] [--record pasta-de-quadros]
//        [--match "index\.html"] [--unset VAR1,VAR2] [--electron caminho/electron] [--timeout 300] [--keep-profile]
//
// - --record grava quadros JPEG (+ frames.json/frames.ffconcat) e NÃO tira prints; rode duas vezes:
//   uma sem --record para os prints, outra com --record para o vídeo.
// - O harness aborta se o app não estiver usando o perfil temporário (protege os dados reais).
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const argv = process.argv.slice(2)
const get = (name, fallback) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : fallback }
const root = resolve(get('--root', process.cwd()))
const scenesPath = get('--scenes') && resolve(get('--scenes'))
if (!scenesPath || !existsSync(scenesPath)) {
  console.error('Uso: node capture_electron.mjs --scenes cenas.cjs --out pasta [--main out/main/index.js] [--size 1920x1080] [--zoom 1.2] [--record quadros]')
  process.exit(2)
}
const main = resolve(root, get('--main', 'out/main/index.js'))
if (!existsSync(main)) { console.error(`Main compilado não encontrado: ${main}. Rode o build do projeto antes.`); process.exit(2) }
const [width, height] = get('--size', '1920x1080').split('x').map(Number)
let electron = get('--electron')
if (!electron) {
  try { electron = createRequire(join(root, 'package.json'))('electron') } catch {}
}
if (!electron || !existsSync(electron)) { console.error('Electron não encontrado no projeto. Passe --electron <binário>.'); process.exit(2) }

const here = dirname(fileURLToPath(import.meta.url))
const profile = mkdtempSync(join(tmpdir(), 'store-electron-'))
const config = {
  root, main, scenesPath, width, height,
  out: resolve(get('--out', '.store/screenshots')),
  recordDir: get('--record') ? resolve(get('--record')) : null,
  zoom: Number(get('--zoom', '1')),
  match: get('--match', 'index\\.html'),
  profile,
  exportDir: join(profile, 'exports'),
  timeoutMs: Number(get('--timeout', '300')) * 1000
}
const env = { ...process.env, STORE_CAPTURE_CONFIG: JSON.stringify(config) }
for (const name of ['ELECTRON_RUN_AS_NODE', 'ELECTRON_RENDERER_URL', 'ELECTRON_ENABLE_LOGGING', ...(get('--unset', '').split(',').filter(Boolean))]) delete env[name]

console.log(`perfil temporário: ${profile}`)
const child = spawn(electron, [join(here, 'lib', 'electron_harness.cjs'), `--user-data-dir=${profile}`, '--force-device-scale-factor=1'], { env, stdio: 'inherit', cwd: root })
const killer = setTimeout(() => { console.error('Tempo esgotado; encerrando o Electron.'); child.kill() }, config.timeoutMs + 15000)
child.on('exit', (code) => {
  clearTimeout(killer)
  if (!argv.includes('--keep-profile')) {
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }) } catch (error) { console.error(`perfil não removido: ${error.message}`) }
  }
  process.exit(code ?? 1)
})
