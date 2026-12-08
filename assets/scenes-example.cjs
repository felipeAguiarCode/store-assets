// Exemplo real de arquivo de cenas: My Dump Studio (Electron, IPC em window.noir.invoke, UI em pt-BR).
// Copie para o scratchpad do projeto, adapte e rode com:
//   node <skill>/scripts/capture_electron.mjs --scenes cenas.cjs --out .store/screenshots --zoom 1.2
//   node <skill>/scripts/capture_electron.mjs --scenes cenas.cjs --out <tmp> --zoom 1.2 --record <tmp>/frames
//
// Contrato do arquivo (todos opcionais, menos scenes):
//   ready            expressão JS que fica verdadeira quando a UI carregou
//   settleAfterLoad  ms de espera depois de carregar (texturas WebGL, fontes)
//   seed(h)          cria dados de exemplo PELA API DO APP; depois o harness recarrega a página
//   prepare(h)       navegação antes da parte gravada (abrir o projeto, fechar onboarding)
//   scenes(h)        roteiro: h.click / h.slide / h.type / h.press / h.wait / h.shot('01-nome')
//   rest             {x, y} onde o mouse descansa durante os prints (CSS px)
//   record           { fps, quality } da gravação de quadros
//   openFiles        arquivos que o diálogo "abrir arquivo" deve devolver
// Rótulos: copie do arquivo de i18n do projeto (aqui src/renderer/i18n/pt.ts), nunca de memória.
const { resolve } = require('node:path')

const root = process.cwd()
const photos = ['city-muse', 'golden-street', 'cafe-moment', 'lisbon-sunset']
  .map((name) => resolve(root, '.site/assets/photos', `${name}.jpg`))
const PROJECT = 'Ruas de fim de tarde'

module.exports = {
  ready: 'window.noir && document.querySelector("#root")?.children.length > 0',
  settleAfterLoad: 1500,

  async seed(h) {
    // Uma função serializada roda no renderer e usa a ponte do preload, como o app faz.
    const seed = async ({ photos, name }) => {
      const invoke = (...args) => window.noir.invoke(...args)
      const prefs = await invoke('preferences:get')
      // O código de idioma é o do tipo AppLanguage ('pt'), não 'pt-BR'. Tooltips sujam os prints.
      await invoke('preferences:set', { appearance: { ...prefs.appearance, language: 'pt', showTooltips: false } })
      const created = await invoke('projects:create', { name, format: 'feed_4_5' })
      const { assets } = await invoke('assets:importToPool', { projectId: created.id, paths: photos })
      // projects:create não devolve as páginas: reabra para ter a árvore completa.
      const project = await invoke('projects:open', { id: created.id })
      const page = project.dumpItems[0] ?? await invoke('dumpItems:add', { projectId: project.id })
      const asset = assets.find((a) => a.fileName === 'city-muse.jpg')
      const layer = await invoke('layers:add', { dumpItemId: page.id, type: 'image', assetId: asset.id, name: 'Moda na cidade' })
      layer.transform = { ...layer.transform, x: 0, y: 0, width: 1080, height: 1350 }
      const ratio = (1080 / 1350) / (asset.width / asset.height)
      const w = Math.min(1, ratio), hgt = Math.min(1, 1 / ratio)
      // CropRect usa width/height (não w/h); y a 44% favorece rostos.
      layer.crop = { ...layer.crop, rect: { x: (1 - w) / 2, y: (1 - hgt) * 0.44, width: w, height: hgt } }
      page.layers.push(layer)
      await invoke('projects:replaceTree', { project: { ...project, dumpItems: [page] } })
      const ui = await invoke('uiState:get', { projectId: project.id })
      await invoke('uiState:save', { ...ui, activeDumpItemId: page.id, selectedLayerId: layer.id, selectedLayerIds: [layer.id], activeRightTab: 'filters' })
      return project.id
    }
    await h.js(`(${seed})(${JSON.stringify({ photos, name: PROJECT })})`)
  },

  async prepare(h) {
    await h.click(`Continuar ${PROJECT}`, { by: 'prefix', timeout: 15000 })
    await h.waitFor('document.querySelector(".konvajs-content canvas")')
    await h.pause(1600) // a textura em resolução cheia carrega de forma assíncrona; sem isso o canvas sai preto
  },

  async scenes(h) {
    await h.click('Cinematográfico')
    await h.wait(900)
    await h.click('Teal & Orange', { by: 'prefix' })
    await h.wait(1100)
    await h.shot('01-filtros')

    await h.click('Ajustes', { by: 'title', scope: 'aside nav' })
    await h.click('Luz')
    await h.slide('Contraste', 28)
    await h.slide('Sombras', 21)
    await h.wait(1200)
    await h.shot('02-ajustes-de-imagem')
  }
}
