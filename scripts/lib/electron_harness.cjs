// Roda DENTRO do Electron, como ponto de entrada, carregando o main já compilado do app.
// Não chame direto: use capture_electron.mjs, que monta o ambiente e o perfil temporário.
const { app, dialog } = require('electron')
const { existsSync, mkdirSync, readFileSync, realpathSync } = require('node:fs')
const { join, resolve } = require('node:path')
const { createHelpers, runScenes, pause } = require('./helpers.cjs')

const config = JSON.parse(process.env.STORE_CAPTURE_CONFIG || '{}')
delete process.env.STORE_CAPTURE_CONFIG
const { root, main, scenesPath, out, recordDir, width, height, zoom, match, profile, exportDir } = config
const scenes = require(scenesPath)

try {
  // Como o default_app do Electron: nome e versão do app vêm do package.json do projeto,
  // senão a UI mostraria a versão do Electron (ex.: tela "Sobre", splash).
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  if (pkg.version && typeof app.setVersion === 'function') app.setVersion(pkg.version)
  if (pkg.productName || pkg.name) app.setName(pkg.productName || pkg.name)
} catch {}
if (typeof app.setAppPath === 'function') app.setAppPath(root)
app.setPath('userData', profile)
app.commandLine.appendSwitch('user-data-dir', profile)
app.commandLine.appendSwitch('force-device-scale-factor', '1')
app.commandLine.appendSwitch('disable-renderer-backgrounding')
app.commandLine.appendSwitch('disable-background-timer-throttling')
app.commandLine.appendSwitch('enable-unsafe-swiftshader')
mkdirSync(exportDir, { recursive: true })

// Diálogos nativos travam a automação: responde por eles, sempre dentro da pasta de exportação temporária.
dialog.showOpenDialog = async (...args) => {
  const options = args.at(-1) || {}
  if (options.properties?.includes('openDirectory')) return { canceled: false, filePaths: [exportDir] }
  const files = (scenes.openFiles || []).map((file) => resolve(root, file))
  return { canceled: files.length === 0, filePaths: files }
}
dialog.showSaveDialog = async (...args) => {
  const options = args.at(-1) || {}
  return { canceled: false, filePath: join(exportDir, options.defaultPath ? require('node:path').basename(options.defaultPath) : 'export') }
}
dialog.showMessageBox = async () => ({ response: 0, checkboxChecked: false })

function isolated() {
  try {
    const real = (p) => realpathSync.native(p).toLowerCase()
    return existsSync(app.getPath('userData')) && real(app.getPath('userData')).startsWith(real(profile))
  } catch { return false }
}

let started = false
app.on('browser-window-created', (_event, win) => {
  // Trava de segurança: se o app trocou o userData para o perfil real, aborta antes de qualquer seed.
  if (!isolated()) {
    console.error(`ABORTADO: o app está usando userData fora do perfil temporário: ${app.getPath('userData')}`)
    app.exit(3)
    return
  }
  win.webContents.on('did-finish-load', () => {
    if (started) return
    const url = win.webContents.getURL()
    if (!new RegExp(match).test(url)) { console.log(`ignorando janela ${url}`); return }
    started = true
    run(win).then(() => app.quit()).catch((error) => { console.error(error.stack || error); app.exit(1) })
  })
})

async function run(win) {
  const wc = win.webContents
  win.setResizable(true)
  win.setContentSize(width, height)
  win.setPosition(0, 0)
  wc.setZoomFactor(zoom)
  wc.on('console-message', (_event, level, message) => {
    if (level >= 2 && !/Security Warning/.test(message)) console.log('renderer:', message)
  })
  await pause(300)
  const [cw, ch] = win.getContentSize()
  console.log(`janela ${cw}x${ch}, zoom ${zoom}, userData ${app.getPath('userData')}`)

  let cdp = false
  const driver = {
    evaluate: (expr) => wc.executeJavaScript(expr, true),
    // sendInputEvent usa pixels do zoom aplicado; os helpers trabalham em CSS px.
    mouse: async (type, x, y) => {
      const kind = { move: 'mouseMove', down: 'mouseDown', up: 'mouseUp' }[type]
      const event = { type: kind, x: Math.round(x * zoom), y: Math.round(y * zoom) }
      if (type !== 'move') Object.assign(event, { button: 'left', clickCount: 1 })
      wc.sendInputEvent(event)
    },
    insertText: (text) => wc.insertText(text),
    press: async (key) => {
      wc.sendInputEvent({ type: 'keyDown', keyCode: key })
      wc.sendInputEvent({ type: 'keyUp', keyCode: key })
    },
    reload: () => new Promise((done) => { wc.once('did-finish-load', done); wc.reload() }),
    screenshot: async ({ format = 'png', quality = 90 } = {}) => {
      if (!cdp) {
        try {
          const image = await Promise.race([wc.capturePage(), pause(8000).then(() => { throw new Error('capturePage travou') })])
          if (image.isEmpty()) throw new Error('captura vazia')
          return format === 'jpeg' ? image.toJPEG(quality) : image.toPNG()
        } catch (error) {
          console.log(`capturePage falhou (${error.message}); usando CDP daqui em diante`)
          cdp = true
          if (!wc.debugger.isAttached()) wc.debugger.attach('1.3')
        }
      }
      const params = { format, fromSurface: true }
      if (format === 'jpeg') params.quality = quality
      const result = await Promise.race([wc.debugger.sendCommand('Page.captureScreenshot', params), pause(22000).then(() => { throw new Error('CDP travou') })])
      return Buffer.from(result.data, 'base64')
    }
  }
  const h = createHelpers(driver, { out, width, height, exportDir, rest: scenes.rest })
  h.win = win
  await runScenes(h, scenes, { recordDir })
}

const timer = setTimeout(() => { console.error('Tempo esgotado no harness'); app.exit(2) }, config.timeoutMs || 300000)
timer.unref()
require(main)
