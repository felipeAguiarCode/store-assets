// Cliente mínimo do Chrome DevTools Protocol, sem dependências: abre Edge/Chrome headless
// com perfil temporário e expõe páginas com tamanho exato. Requer Node >= 22 (WebSocket global).
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

export function findBrowser() {
  const fromEnv = process.env.STORE_BROWSER
  if (fromEnv && existsSync(fromEnv)) return fromEnv
  const local = process.env.LOCALAPPDATA || ''
  const candidates = {
    win32: [
      'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
      'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
      'C:/Program Files/Google/Chrome/Application/chrome.exe',
      'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
      join(local, 'Google/Chrome/Application/chrome.exe'),
      join(local, 'Chromium/Application/chrome.exe')
    ],
    darwin: [
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      '/Applications/Chromium.app/Contents/MacOS/Chromium'
    ]
  }[process.platform] || []
  for (const path of candidates) if (existsSync(path)) return path
  for (const name of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge']) {
    const found = spawnSync(process.platform === 'win32' ? 'where' : 'which', [name], { encoding: 'utf8' })
    if (found.status === 0 && found.stdout.trim()) return found.stdout.trim().split(/\r?\n/)[0]
  }
  return null
}

class Connection {
  constructor(socket) {
    this.socket = socket
    this.id = 0
    this.pending = new Map()
    this.listeners = new Set()
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(typeof event.data === 'string' ? event.data : event.data.toString())
      if (message.id && this.pending.has(message.id)) {
        const { resolve, reject, method } = this.pending.get(message.id)
        this.pending.delete(message.id)
        if (message.error) reject(new Error(`${method}: ${message.error.message}`))
        else resolve(message.result)
      } else if (message.method) {
        for (const listener of this.listeners) listener(message)
      }
    })
  }

  send(method, params = {}, sessionId) {
    const id = ++this.id
    const payload = { id, method, params }
    if (sessionId) payload.sessionId = sessionId
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, method })
      this.socket.send(JSON.stringify(payload))
    })
  }

  waitFor(method, sessionId, timeout = 30000) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.listeners.delete(listener); reject(new Error(`timeout esperando ${method}`)) }, timeout)
      const listener = (message) => {
        if (message.method === method && (!sessionId || message.sessionId === sessionId)) {
          clearTimeout(timer)
          this.listeners.delete(listener)
          resolve(message.params)
        }
      }
      this.listeners.add(listener)
    })
  }
}

export class Page {
  constructor(connection, sessionId, targetId, metrics) {
    this.connection = connection
    this.sessionId = sessionId
    this.targetId = targetId
    this.metrics = metrics
  }

  send(method, params) { return this.connection.send(method, params, this.sessionId) }

  async evaluate(expression) {
    const result = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true })
    if (result.exceptionDetails) {
      const detail = result.exceptionDetails.exception?.description || result.exceptionDetails.text
      throw new Error(`Erro no navegador: ${detail}`)
    }
    return result.result?.value
  }

  async navigate(url, timeout = 60000) {
    const loaded = this.connection.waitFor('Page.loadEventFired', this.sessionId, timeout)
    const { errorText } = await this.send('Page.navigate', { url })
    if (errorText) throw new Error(`Falha ao abrir ${url}: ${errorText}`)
    await loaded
  }

  async reload(timeout = 60000) {
    const loaded = this.connection.waitFor('Page.loadEventFired', this.sessionId, timeout)
    await this.send('Page.reload', {})
    await loaded
  }

  async settle() {
    await this.evaluate(`Promise.all([document.fonts ? document.fonts.ready : null,
      ...[...document.images].map((image) => image.decode().catch(() => null))]).then(() => true)`)
    await this.evaluate('new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))')
  }

  /** Captura a viewport em pixels de dispositivo: (largura CSS × escala) × (altura CSS × escala). */
  async screenshot({ format = 'png', quality } = {}) {
    const params = { format, captureBeyondViewport: false, fromSurface: true }
    if (format === 'jpeg') params.quality = quality ?? 90
    const { data } = await this.send('Page.captureScreenshot', params)
    return Buffer.from(data, 'base64')
  }

  async mouse(type, x, y, { button = 'left', clickCount = 1, buttons } = {}) {
    const map = { move: 'mouseMoved', down: 'mousePressed', up: 'mouseReleased' }
    const params = { type: map[type], x, y }
    if (type !== 'move') Object.assign(params, { button, clickCount })
    if (buttons !== undefined) params.buttons = buttons
    await this.send('Input.dispatchMouseEvent', params)
  }

  async insertText(text) { await this.send('Input.insertText', { text }) }

  async press(key) {
    const codes = { Escape: 27, Enter: 13, Tab: 9, Backspace: 8, Delete: 46, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Space: 32 }
    const windowsVirtualKeyCode = codes[key] ?? key.toUpperCase().charCodeAt(0)
    const base = { key: key === 'Space' ? ' ' : key, code: key, windowsVirtualKeyCode }
    await this.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base })
    await this.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base })
  }

  async close() { await this.connection.send('Target.closeTarget', { targetId: this.targetId }).catch(() => {}) }
}

export async function launchBrowser({ headless = true, executable = findBrowser(), args = [] } = {}) {
  if (typeof WebSocket !== 'function') throw new Error('Node sem WebSocket global. Use Node 22 ou mais novo.')
  if (!executable) throw new Error('Nenhum Edge/Chrome/Chromium encontrado. Defina STORE_BROWSER com o caminho do executável.')
  const profile = mkdtempSync(join(tmpdir(), 'store-browser-'))
  const flags = [
    headless ? '--headless=new' : null, '--remote-debugging-port=0', `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync',
    '--hide-scrollbars', '--mute-audio', '--force-device-scale-factor=1', '--force-color-profile=srgb',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
    ...args, 'about:blank'
  ].filter(Boolean)
  const child = spawn(executable, flags, { stdio: ['ignore', 'ignore', 'pipe'] })
  let stderr = ''
  child.stderr.on('data', (chunk) => { stderr += chunk })
  let endpoint = null
  for (let i = 0; i < 150 && !endpoint; i++) {
    endpoint = stderr.match(/DevTools listening on (ws:\/\/\S+)/)?.[1] ?? null
    const portFile = join(profile, 'DevToolsActivePort')
    if (!endpoint && existsSync(portFile)) {
      const [port, path] = readFileSync(portFile, 'utf8').trim().split(/\r?\n/)
      if (port && path) endpoint = `ws://127.0.0.1:${port}${path}`
    }
    if (!endpoint) {
      if (child.exitCode !== null) throw new Error(`O navegador fechou ao iniciar: ${stderr.slice(-500)}`)
      await pause(100)
    }
  }
  if (!endpoint) { child.kill(); throw new Error(`O navegador não abriu a porta de depuração: ${stderr.slice(-500)}`) }
  const socket = new WebSocket(endpoint)
  await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }) })
  const connection = new Connection(socket)

  return {
    executable,
    connection,
    /** Página com viewport CSS width×height e escala `scale` (a captura sai em width·scale × height·scale). */
    async newPage({ width, height, scale = 1, transparent = false } = {}) {
      const { targetId } = await connection.send('Target.createTarget', { url: 'about:blank' })
      const { sessionId } = await connection.send('Target.attachToTarget', { targetId, flatten: true })
      const page = new Page(connection, sessionId, targetId, { width, height, scale })
      await page.send('Page.enable')
      await page.send('Runtime.enable')
      await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false })
      if (transparent) await page.send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } })
      connection.listeners.add((message) => {
        if (message.method === 'Page.javascriptDialogOpening' && message.sessionId === sessionId) {
          page.send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {})
        }
      })
      return page
    },
    async close() {
      await connection.send('Browser.close').catch(() => {})
      socket.close()
      for (let i = 0; i < 30 && child.exitCode === null; i++) await pause(100)
      if (child.exitCode === null) child.kill()
      try { rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }) } catch {}
    }
  }
}

/** Texto visível de um documento carregado (HTML, SVG, pseudo-elementos). Retorna lista de trechos. */
export const VISIBLE_TEXT_PROBE = `(() => {
  const found = []
  const body = document.body
  if (body) { const text = body.innerText.trim(); if (text) found.push(...text.split(/\\n+/).slice(0, 8)) }
  for (const node of document.querySelectorAll('text, textPath')) {
    const text = node.textContent.trim(); if (text) found.push('<svg text> ' + text)
  }
  for (const element of document.querySelectorAll('*')) {
    for (const pseudo of ['::before', '::after']) {
      const content = getComputedStyle(element, pseudo).content
      if (content && content !== 'none' && content !== 'normal') {
        const literal = content.replace(/url\\([^)]*\\)/g, '').replace(/^["']|["']$/g, '')
        if (/[\\p{L}\\p{N}]/u.test(literal)) found.push(pseudo + ' ' + literal)
      }
    }
  }
  return found
})()`

export function pngSize(buffer) {
  if (buffer.length < 24 || buffer.toString('ascii', 1, 4) !== 'PNG') return null
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) }
}
