// Núcleo comum dos harnesses de captura (Electron e web). Recebe um "driver" com:
//   evaluate(expr) -> valor   mouse(type: 'move'|'down'|'up', xCss, yCss)   insertText(text)
//   press(key)                 screenshot({format, quality}) -> Buffer          reload() -> Promise
// e devolve os helpers que o arquivo de cenas usa (h.click, h.slide, h.shot, ...).
const { mkdirSync, readdirSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const J = JSON.stringify

function pngSize(buffer) {
  if (!buffer || buffer.length < 24 || buffer.toString('ascii', 1, 4) !== 'PNG') return null
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) }
}

const CURSOR_SVG = '<svg viewBox="0 0 25 29" xmlns="http://www.w3.org/2000/svg"><path d="M3 2v20l5.5-5 4 9 4-1.7-4-8.8 7.5-.7z" fill="#fff6f9" stroke="#3b2240" stroke-width="1.6" stroke-linejoin="round"/></svg>'

function createHelpers(driver, options) {
  const { out, width, height, log = console.log } = options
  let recording = false
  let recorder = null
  let cursor = { x: width * 0.5, y: height * 0.12 }
  const rest = options.rest || { x: width - 4, y: height - 4 }

  const h = {
    width, height, out,
    exportDir: options.exportDir,
    get recording() { return recording },
    pause,
    /** Pausa "de leitura": completa ao gravar vídeo, curta (máx. 450 ms) ao tirar prints. */
    wait: (ms) => pause(recording ? ms : Math.min(ms, 450)),
    js: (expr) => driver.evaluate(expr),
    log
  }

  h.waitFor = async (expr, { timeout = 15000, interval = 100 } = {}) => {
    const end = Date.now() + timeout
    while (Date.now() < end) {
      if (await driver.evaluate(`(() => { try { return Boolean(${expr}) } catch { return false } })()`)) return true
      await pause(interval)
    }
    throw new Error(`Tempo esgotado esperando: ${expr}`)
  }

  h.visibleButtons = () => driver.evaluate(`JSON.stringify([...document.querySelectorAll('button,[role=button],[role=tab],a')]
    .filter((el) => el.getClientRects().length)
    .map((el) => (el.textContent.trim() || el.title || el.getAttribute('aria-label') || '').replace(/\\s+/g, ' ').slice(0, 60))
    .filter(Boolean).slice(0, 80))`)

  /**
   * Acha um controle visível e não coberto. by: 'text' (exato), 'prefix', 'contains', 'title'
   * (title ou aria-label), 'alt' (img alt), 'selector'. scope: seletor CSS que limita a busca.
   */
  h.locate = (value, { by = 'text', scope = 'body', nth = 0 } = {}) => driver.evaluate(`(() => {
    const value = ${J(value)}, by = ${J(by)}
    const root = document.querySelector(${J(scope)}) || document.body
    const norm = (s) => (s || '').replace(/\\s+/g, ' ').trim()
    let list
    if (by === 'selector') list = [...root.querySelectorAll(value)]
    else if (by === 'alt') list = [...root.querySelectorAll('img')].filter((el) => el.alt === value)
    else {
      const pool = [...root.querySelectorAll('button,[role=button],[role=tab],[role=menuitem],[role=option],[role=radio],[role=checkbox],a,summary,label,[title],[aria-label]')]
      list = pool.filter((el) => {
        if (by === 'title') return el.title === value || el.getAttribute('aria-label') === value
        const text = norm(el.textContent)
        if (by === 'prefix') return text.startsWith(value)
        if (by === 'contains') return text.includes(value)
        return text === value
      })
      // prefere o elemento mais interno (ex.: o botão, não o card que o contém)
      list = list.filter((el) => !list.some((other) => other !== el && el.contains(other)))
    }
    const usable = list.filter((el) => el.getClientRects().length && !el.disabled && el.getAttribute('aria-disabled') !== 'true')
    const el = usable[${J(nth)}]
    if (!el) return null
    const hit = () => { const b = el.getBoundingClientRect(); const top = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return top && (el === top || el.contains(top)) }
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    if (!hit()) el.scrollIntoView({ block: 'center', inline: 'nearest' })
    if (!hit()) return { covered: true }
    const b = el.getBoundingClientRect()
    return { x: b.left + b.width / 2, y: b.top + b.height / 2 }
  })()`)

  async function cursorTo(point, animated) {
    const from = cursor
    const steps = animated ? 12 : 1
    for (let i = 1; i <= steps; i++) {
      const t = 1 - (1 - i / steps) ** 3
      cursor = { x: from.x + (point.x - from.x) * t, y: from.y + (point.y - from.y) * t }
      await driver.mouse('move', cursor.x, cursor.y)
      if (animated) {
        await drawCursor()
        await pause(16)
      }
    }
  }

  function drawCursor(extra = '') {
    return driver.evaluate(`(() => {
      let p = document.getElementById('store-pointer')
      if (!p) {
        const style = document.createElement('style')
        style.textContent = '#store-pointer{position:fixed;z-index:2147483647;top:0;left:0;pointer-events:none;width:25px;height:29px;filter:drop-shadow(0 1px 2px #21142790);transition:filter .1s}#store-pointer[data-down=true]{filter:drop-shadow(0 0 6px #c22573)}'
        document.head.appendChild(style)
        p = document.createElement('div'); p.id = 'store-pointer'; p.innerHTML = ${J(CURSOR_SVG)}
        document.body.appendChild(p)
      }
      p.style.visibility = 'visible'
      p.style.transform = 'translate(${cursor.x}px, ${cursor.y}px)'
      ${extra}
      return true
    })()`)
  }

  h.click = async (value, { by = 'text', scope, nth = 0, timeout = 4000 } = {}) => {
    const end = Date.now() + timeout
    let point = null
    while (Date.now() < end) {
      point = await h.locate(value, { by, scope, nth })
      if (point && !point.covered) break
      await pause(120)
    }
    if (!point || point.covered) {
      throw new Error(`Controle ${point?.covered ? 'coberto' : 'ausente'} (${by}): ${value}. Botões visíveis: ${await h.visibleButtons()}`)
    }
    await cursorTo(point, recording)
    if (recording) { await drawCursor("p.dataset.down = 'true'"); await pause(110) }
    await driver.mouse('down', point.x, point.y)
    await driver.mouse('up', point.x, point.y)
    if (recording) await drawCursor("p.dataset.down = 'false'")
    await pause(350)
  }

  /** Move o mouse até um ponto (CSS px), com animação ao gravar. */
  h.hover = (x, y) => cursorTo({ x, y }, recording)

  /**
   * Ajusta um <input type=range> identificado pelo rótulo visível mais próximo (ou {selector}).
   * Clica no ponto do valor; ao gravar, arrasta em etapas para o movimento aparecer no vídeo.
   * Confere o valor final (tolerância de 2% da faixa).
   */
  h.slide = async (label, target, { selector } = {}) => {
    const info = await driver.evaluate(`(() => {
      const label = ${J(label)}, selector = ${J(selector || null)}
      const norm = (s) => (s || '').replace(/\\s+/g, ' ').trim()
      const ranges = [...document.querySelectorAll(selector || 'input[type=range]')].filter((r) => r.getClientRects().length)
      let best = null, bestSize = Infinity
      for (const r of ranges) {
        if (selector) { best = r; break }
        if (r.getAttribute('aria-label') === label || r.title === label) { best = r; break }
        let el = r.parentElement
        for (let depth = 0; el && depth < 6; depth++, el = el.parentElement) {
          if (el.querySelectorAll('input[type=range]').length > 1) break
          const lines = (el.innerText || '').split('\\n').map(norm).filter(Boolean)
          if (lines.some((line) => line === label || line.startsWith(label + ' ') || line.startsWith(label + ':'))) {
            const size = (el.innerText || '').length
            if (size < bestSize) { best = r; bestSize = size }
            break
          }
        }
      }
      if (!best) return null
      document.querySelectorAll('[data-store-slider]').forEach((el) => el.removeAttribute('data-store-slider'))
      best.setAttribute('data-store-slider', '1')
      best.scrollIntoView({ block: 'center' })
      const b = best.getBoundingClientRect()
      return { left: b.left + 7, width: b.width - 14, y: b.top + b.height / 2, min: Number(best.min || 0), max: Number(best.max || 100), value: Number(best.value) }
    })()`)
    if (!info) throw new Error(`Slider não encontrado: ${label}`)
    const xFor = (v) => info.left + ((v - info.min) / (info.max - info.min)) * info.width
    const steps = recording ? [info.value + (target - info.value) / 2, target] : [target]
    for (const value of steps) {
      await cursorTo({ x: xFor(value), y: info.y }, recording)
      const hit = await driver.evaluate(`document.elementFromPoint(${cursor.x}, ${cursor.y})?.matches('[data-store-slider]')`)
      if (!hit) throw new Error(`Slider ${label} está coberto por outro elemento`)
      if (recording) await drawCursor("p.dataset.down = 'true'")
      await driver.mouse('down', cursor.x, cursor.y)
      await driver.mouse('up', cursor.x, cursor.y)
      if (recording) { await drawCursor("p.dataset.down = 'false'"); await pause(260) }
      await pause(220)
    }
    const result = await driver.evaluate(`Number(document.querySelector('[data-store-slider]').value)`)
    if (Math.abs(result - target) > Math.max(2, (info.max - info.min) * 0.02)) {
      throw new Error(`Slider ${label} ficou em ${result}, esperado ${target}`)
    }
  }

  /** Digita num campo (seletor CSS), substituindo o conteúdo. */
  h.type = async (selector, text) => {
    const ok = await driver.evaluate(`(() => {
      const el = document.querySelector(${J(selector)})
      if (!el) return false
      el.scrollIntoView({ block: 'center' }); el.focus()
      if (typeof el.select === 'function') el.select()
      else { const r = document.createRange(); r.selectNodeContents(el); const s = getSelection(); s.removeAllRanges(); s.addRange(r) }
      return true
    })()`)
    if (!ok) throw new Error(`Campo não encontrado: ${selector}`)
    await driver.insertText(text)
    await pause(150)
  }

  h.press = async (key) => { await driver.press(key); await pause(200) }

  h.reload = async () => { await driver.reload(); await pause(400) }

  /** Salva <out>/<nome>.png. Ao gravar vídeo, não faz nada (prints saem numa passada sem gravação). */
  h.shot = async (name, { settle = 450 } = {}) => {
    if (recording) return
    await driver.evaluate(`(() => { const p = document.getElementById('store-pointer'); if (p) p.style.visibility = 'hidden'; return true })()`)
    await cursorTo(rest, false)
    await driver.evaluate('Promise.all([document.fonts ? document.fonts.ready : null, ...[...document.images].map((i) => i.decode().catch(() => null))]).then(() => true)')
    await pause(settle)
    const png = await driver.screenshot({ format: 'png' })
    const size = pngSize(png)
    if (!size || size.width !== width || size.height !== height) {
      throw new Error(`Print ${name} saiu com ${JSON.stringify(size)}; esperado ${width}x${height}. Confira escala de dispositivo e zoom.`)
    }
    mkdirSync(out, { recursive: true })
    writeFileSync(join(out, `${name}.png`), png)
    log(`print ${name}.png ${width}x${height}`)
  }

  /** Espera arquivos aparecerem numa pasta (ex.: exportação real do app). */
  h.waitForFiles = async (dir, pattern, count = 1, timeout = 20000) => {
    const end = Date.now() + timeout
    while (Date.now() < end) {
      const files = readdirSync(dir).filter((name) => pattern.test(name))
      if (files.length >= count) return files
      await pause(150)
    }
    throw new Error(`Esperava ${count} arquivo(s) ${pattern} em ${dir}`)
  }

  h.startRecording = async (dir, { fps = 26, quality = 90 } = {}) => {
    mkdirSync(dir, { recursive: true })
    recording = true
    await drawCursor()
    const frames = []
    const begin = Date.now()
    recorder = (async () => {
      while (recording) {
        const started = Date.now()
        const jpeg = await driver.screenshot({ format: 'jpeg', quality })
        const file = `${String(frames.length).padStart(5, '0')}.jpg`
        writeFileSync(join(dir, file), jpeg)
        frames.push({ file, t: (started - begin) / 1000 })
        await pause(Math.max(0, 1000 / fps - (Date.now() - started)))
      }
      const duration = (Date.now() - begin) / 1000
      const lines = ['ffconcat version 1.0']
      frames.forEach((frame, i) => lines.push(`file ${frame.file}`, `duration ${((frames[i + 1]?.t ?? duration) - frame.t).toFixed(6)}`))
      if (frames.length) lines.push(`file ${frames.at(-1).file}`)
      writeFileSync(join(dir, 'frames.ffconcat'), lines.join('\n') + '\n')
      writeFileSync(join(dir, 'frames.json'), JSON.stringify({ duration, fps: frames.length / duration, frames }, null, 1))
      log(`gravados ${frames.length} quadros em ${duration.toFixed(1)} s (${(frames.length / duration).toFixed(1)} fps reais) em ${dir}`)
    })()
  }

  h.stopRecording = async () => {
    if (!recorder) return
    await pause(600) // segura o último estado por um instante
    recording = false
    await recorder
    recorder = null
    await driver.evaluate(`(() => { const p = document.getElementById('store-pointer'); if (p) p.remove(); return true })()`)
  }

  return h
}

/** Executa o arquivo de cenas: seed (opcional) → recarrega → prepare → cenas (gravadas se recordDir). */
async function runScenes(h, scenes, { recordDir, readyExpr }) {
  const ready = readyExpr || scenes.ready || 'document.readyState === "complete"'
  await h.waitFor(ready, { timeout: 60000 })
  if (scenes.seed) {
    h.log('seed: criando dados de exemplo')
    await scenes.seed(h)
    await h.reload()
    await h.waitFor(ready, { timeout: 60000 })
  }
  await h.pause(scenes.settleAfterLoad ?? 1200)
  if (scenes.prepare) await scenes.prepare(h)
  if (recordDir) await h.startRecording(recordDir, scenes.record || {})
  try {
    await scenes.scenes(h)
  } finally {
    if (recordDir) await h.stopRecording()
  }
}

module.exports = { createHelpers, runScenes, pause, pngSize }
