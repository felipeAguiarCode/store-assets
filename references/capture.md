# Capturar screenshots e gravar quadros (Electron e web)

As duas ferramentas usam o mesmo **arquivo de cenas** e os mesmos helpers (`scripts/lib/helpers.cjs`). Por projeto, escreva só o roteiro. O ponto de partida é `assets/scenes-example.cjs`, um roteiro real do My Dump Studio.

## Sumário
1. Como rodar
2. O arquivo de cenas
3. Helpers disponíveis
4. Boas cenas (sem texto adicionado)
5. Segurança: perfil isolado
6. Armadilhas conhecidas

## 1. Como rodar

```bash
# App Electron (rode o build do projeto antes; o main compilado costuma ficar em out/main/index.js)
node <skill>/scripts/capture_electron.mjs --scenes <scratch>/cenas.cjs --out .store/screenshots --zoom 1.2
node <skill>/scripts/capture_electron.mjs --scenes <scratch>/cenas.cjs --out <scratch>/x --zoom 1.2 --record <scratch>/frames

# App web ou site (suba o servidor de dev antes, em segundo plano)
node <skill>/scripts/capture_web.mjs --url http://localhost:5173 --scenes <scratch>/cenas.mjs --out .store/screenshots --zoom 1.25
```

| Opção | Padrão | Observação |
|---|---|---|
| `--size` | `1920x1080` | Tamanho final do PNG. O harness falha se o print sair diferente. |
| `--zoom` | `1` | Aumenta a interface no print. 1.2 a 1.25 deixa os controles legíveis em miniatura. |
| `--record <pasta>` | | Grava quadros JPEG com `frames.json` e `frames.ffconcat`, e **não** tira prints. Rode duas vezes: uma sem e outra com gravação. |
| `--main` | `out/main/index.js` | Só no Electron. É o main compilado do app. |
| `--match` | `index\.html` | Só no Electron. Regex da URL da janela principal, para ignorar a splash. |
| `--unset A,B` | | Só no Electron. Variáveis do projeto que desviam o fluxo (seeds e hooks de debug). `ELECTRON_RUN_AS_NODE` e `ELECTRON_RENDERER_URL` já são removidas. |
| `--headed` | | Só na web. Mostra o navegador, útil para depurar. |
| `--timeout` | `300` | Em segundos. O processo nunca fica pendurado. |

Antes de roteirizar tudo, faça uma primeira passada só com `prepare` e um `h.shot('00-inspecao')` para conferir o layout. Depois apague o print.

## 2. O arquivo de cenas

```js
module.exports = {                       // ou export default { ... } num .mjs
  ready: 'window.api && document.querySelector("#root")?.children.length > 0',   // UI pronta
  settleAfterLoad: 1500,                 // ms depois de carregar (fontes, texturas WebGL)
  async seed(h) { await h.js(`(${criar})(${JSON.stringify(dados)})`) },          // dados PELA API DO APP
  async prepare(h) { await h.click('Continuar Meu projeto', { by: 'prefix' }) }, // antes da parte gravada
  async scenes(h) {                      // roteiro: uma cena por recurso
    await h.click('Filtros', { by: 'title', scope: 'aside nav' })
    await h.wait(900)
    await h.shot('01-filtros')
  },
  rest: { x: 1900, y: 1060 },            // onde o mouse descansa nos prints (CSS px); padrão: canto inferior direito
  record: { fps: 26, quality: 90 },      // alvo da gravação
  openFiles: ['fixtures/foto.jpg']       // Electron: o que o diálogo "abrir arquivo" devolve
}
```

A ordem de execução é: espera `ready` → `seed` → recarrega → `ready` → `settleAfterLoad` → `prepare` → (início da gravação) → `scenes` → (fim da gravação).

- **Seed pela API do próprio app** (IPC do preload, endpoints HTTP, IndexedDB/localStorage da própria app). Assim o banco, os arquivos e as miniaturas ficam como no uso real. Passe uma função serializada: `` h.js(`(${fn})(${JSON.stringify(args)})`) ``. Leia o contrato de IPC ou API e os tipos antes de montar os payloads, porque um campo com nome errado é ignorado em silêncio.
- **Use dados de exemplo que já existam no projeto**, como fotos licenciadas com créditos ou fixtures. Não invente pessoas nem marcas.
- Desligue tooltips, onboarding e avisos nas preferências durante o seed.

## 3. Helpers disponíveis (`h`)

| Helper | Uso |
|---|---|
| `h.click(valor, { by, scope, nth, timeout })` | `by`: `text` (exato, o padrão), `prefix`, `contains`, `title` (title/aria-label), `alt` (img), `selector`. Rola até o elemento e confirma que ele não está coberto. Se falhar, lista os botões visíveis. |
| `h.slide(rótulo, valor, { selector })` | Acha o `input[type=range]` pelo rótulo mais próximo, clica no ponto do valor (arrasta ao gravar) e **confere** o resultado. |
| `h.type(seletor, texto)` | Substitui o conteúdo de um campo. |
| `h.press('Escape' \| 'Enter' \| 'Tab' \| 'ArrowRight' …)` | Tecla. |
| `h.hover(x, y)` | Move o mouse (animado ao gravar). |
| `h.wait(ms)` | Pausa "de leitura": completa ao gravar, no máximo 450 ms nos prints. |
| `h.pause(ms)` | Pausa fixa (cargas assíncronas). |
| `h.waitFor(exprJS, { timeout })` | Espera uma condição no renderer. |
| `h.shot('NN-nome')` | Esconde o cursor, espera fontes e imagens, salva o PNG e confere o tamanho. Durante a gravação não faz nada. |
| `h.waitForFiles(pasta, /regex/, n)` | Espera arquivos de uma exportação real. No Electron, a pasta de exportação temporária é `h.exportDir`, e os diálogos de pasta e arquivo já respondem com ela. |
| `h.js(expr)` / `h.reload()` / `h.recording` | Avaliar JS, recarregar, saber se está gravando. |
| `h.win` (Electron) / `h.page` (web) | Acesso direto, se precisar. |

## 4. Boas cenas (sem texto adicionado)

- Cada cena mostra **um recurso com resultado visível**: um filtro aplicado, um slider movido, um diálogo aberto ou uma exportação concluída. Não capture telas vazias nem carregando.
- Cubra todos os recursos principais. O usuário prefere mais prints a menos (o My Dump Studio terminou com 11).
- Não injete anotações, setas, balões ou faixas no DOM para "explicar" a cena. Mostre só a interface real. O único elemento injetado é o cursor falso da gravação.
- Termine o roteiro gravado com uma ação concluída de verdade, como uma exportação gravando arquivos.
- Ao gravar, use `h.wait(750..1200)` depois de cada mudança visual, para o espectador acompanhar.

## 5. Segurança: perfil isolado

- O `capture_electron.mjs` cria um perfil temporário e o passa como `--user-data-dir`, na linha de comando **e** via `app.setPath`. Alguns apps, como o My Dump Studio, só respeitam o switch da linha de comando e procuram o banco real nos outros casos.
- O harness **aborta antes de qualquer seed** se `app.getPath('userData')` não estiver dentro do perfil temporário. Se isso acontecer, descubra como o app escolhe a pasta de dados (procure por `setPath('userData'`) e ajuste, por exemplo com `--unset` ou uma variável de ambiente do próprio app.
- O nome e a versão do app são lidos do `package.json` do projeto, como faz o `default_app` do Electron. Sem isso, a interface mostraria a versão do Electron.
- Os diálogos nativos (abrir, salvar, mensagem) são respondidos automaticamente com caminhos dentro do perfil temporário.
- O perfil é apagado no fim, salvo com `--keep-profile`. Não mate processos Electron que você não iniciou, porque o usuário pode ter o `npm run dev` aberto.

## 6. Armadilhas conhecidas

| Sintoma | Causa e solução |
|---|---|
| O idioma não mudou | O código de idioma é o do tipo do app (`'pt'`), não `'pt-BR'`. Leia o tipo. |
| Um campo foi ignorado | Nome errado, por exemplo `w/h` no lugar de `width/height` no crop. Siga os tipos do domínio. |
| `Cannot read properties of undefined (reading 'id')` no seed | O "create" não devolve a árvore completa. Reabra a entidade, por exemplo com `projects:open`, antes de usar as páginas. |
| "Controle ausente" | O rótulo mudou ou está em outro idioma. Copie do arquivo de i18n e veja a lista de botões visíveis no erro. |
| "Controle coberto" ou slider coberto | Há um elemento por cima, como um popover ou tooltip. Feche-o (`h.press('Escape')`) ou role a área. |
| O print saiu com o canvas preto | A textura ainda não carregou. Use `h.waitFor` com o canvas e dê mais `h.pause(1200..1600)`. |
| O print saiu do tamanho errado | Use escala 1 (o harness já força isso). Em monitor pequeno, reduza `--size` ou `--zoom`. |
| `capturePage` travou | O harness passa a usar o CDP sozinho, com timeout. |
| Na gravação web com `--zoom`, o clique ou o slider erra o alvo | Um `Page.captureScreenshot` em andamento faz o Chrome ignorar o zoom ao mapear o mouse. O `capture_web.mjs` já põe entrada e captura numa fila única; se escrever outro driver, faça o mesmo. |
| Recarregar entre cenas duplicou eventos | Navegue pela própria interface (botão Home do header) em vez de recarregar. |
| App web com login | Faça o login no `seed` pela API, ou com `h.type` e `h.click`, usando uma conta de teste que o projeto já tenha. Nunca use credenciais reais do usuário. |
