#!/usr/bin/env node
// Verifica os pré-requisitos das ferramentas da skill. Rode antes de começar, em qualquer projeto:
//   node <skill>/scripts/doctor.mjs [raiz-do-projeto]
// As ferramentas da skill não usam dependências do projeto; só precisam destes programas na máquina.
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { findBrowser } from './lib/cdp.mjs'

const root = resolve(process.argv[2] || process.cwd())
const win = process.platform === 'win32'
let missing = 0
const line = (ok, label, detail, fix) => {
  if (!ok) missing++
  console.log(`${ok ? 'OK  ' : 'FALTA'} ${label}${detail ? `: ${detail}` : ''}${!ok && fix ? `\n      instale: ${fix}` : ''}`)
}
const run = (cmd, args) => {
  const result = spawnSync(cmd, args, { encoding: 'utf8', shell: false })
  return result.status === 0 ? (result.stdout || result.stderr).trim() : null
}

const major = Number(process.versions.node.split('.')[0])
line(major >= 22 && typeof WebSocket === 'function', 'Node >= 22 (WebSocket nativo)', process.version, win ? 'winget install OpenJS.NodeJS.LTS' : 'https://nodejs.org')

const browser = findBrowser()
line(Boolean(browser), 'Edge/Chrome/Chromium (render, ícones, captura web)', browser || 'não encontrado',
  win ? 'Edge já vem no Windows; ou defina STORE_BROWSER=<caminho do executável>' : 'instale o Google Chrome ou defina STORE_BROWSER')

const python = ['python', 'python3', 'py'].map((cmd) => ({ cmd, version: run(cmd, ['--version']) })).find((p) => p.version)
line(Boolean(python), 'Python 3 (capas, validação, folhas de contato, vídeo)', python ? `${python.cmd} → ${python.version}` : 'não encontrado',
  win ? 'winget install Python.Python.3.12' : 'brew install python | apt install python3')
if (python) {
  const pillow = run(python.cmd, ['-c', 'import PIL; print(PIL.__version__)'])
  line(Boolean(pillow), 'Pillow', pillow, `${python.cmd} -m pip install --user Pillow`)
}

const ffmpeg = run('ffmpeg', ['-hide_banner', '-encoders'])
line(Boolean(ffmpeg), 'ffmpeg', ffmpeg ? 'encontrado' : 'não encontrado', win ? 'winget install Gyan.FFmpeg' : 'brew install ffmpeg | apt install ffmpeg')
if (ffmpeg) {
  line(/libx264/.test(ffmpeg), 'ffmpeg com libx264 (MP4 H.264)', null, 'use um build completo do ffmpeg (ex.: Gyan.FFmpeg)')
  line(/libwebp_anim/.test(ffmpeg), 'ffmpeg com libwebp_anim (prévia animada)', null, 'use um build completo do ffmpeg')
}
line(Boolean(run('ffprobe', ['-version'])), 'ffprobe', null, 'vem junto com o ffmpeg')

// Opcional: Electron do projeto, só para capture_electron.mjs
let electron = null
try { electron = createRequire(join(root, 'package.json'))('electron') } catch {}
if (electron && existsSync(electron)) {
  console.log(`OK   Electron do projeto (capture_electron.mjs): ${electron}`)
  const main = ['out/main/index.js', 'dist-electron/main.js', 'dist/main/index.js', 'build/main.js'].find((p) => existsSync(join(root, p)))
  console.log(main ? `OK   main compilado: ${main}` : 'INFO main compilado não encontrado; rode o build do projeto antes de capturar')
} else {
  console.log('INFO projeto sem Electron: para prints use capture_web.mjs (app web/site) ou a ferramenta visual do próprio projeto')
}

console.log(missing ? `\n${missing} pré-requisito(s) faltando.` : '\nTudo pronto.')
process.exit(missing ? 1 : 0)
