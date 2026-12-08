# Estudo de caso: a `.store` do My Dump Studio

**Repositório:** [github.com/felipeAguiarCode/dump-studio](https://github.com/felipeAguiarCode/dump-studio), com o clone local em `C:\www\side-projects\noir_dump_studio`. É um app Electron com React, regl/WebGL e SQLite; a ponte de dados é `window.noir.invoke(canal, ...)`, e a interface está em pt-BR (`src/renderer/i18n/pt.ts`).
**Quando:** 23/11/2026, em duas sessões do Codex. A primeira fez a criação e entrou no commit `9168b8e`. A segunda fez o refinamento e entrou no `f8c4ed0`. Os logs brutos estão em `~/.codex/sessions/2026/11/23/rollout-2026-11-23T10-08-02-*.jsonl` e `…T12-16-58-*.jsonl`.
Os scripts originais foram apagados depois do uso. As ferramentas desta skill são a versão reutilizável deles, e `assets/scenes-example.cjs` é o roteiro de captura deste app, já testado com o harness.

## Estado atual da `.store`

| Pasta | Arquivo(s) | Origem | De acordo com a regra "sem texto"? |
|---|---|---|---|
| `icons/` | `icon-{16…1024}.png`, RGBA | `scripts/build-branding.mjs` do projeto (sharp) a partir de `.site/assets/mark.svg`, a câmera em squircle | Sim |
| `squares/` | `my-dump-studio-square.png`, 1080² | Pillow: 3 polaroids (`lisbon-sunset`, `sunlit-portrait` como destaque, `cafe-moment`) e o ícone | Sim |
| `banners/` | `my-dump-studio-banner.png`, 1920 × 640 | HTML renderizado com o título "My Dump Studio" e o slogan | **Não: tem texto.** Refaça (veja abaixo). |
| `screenshots/` | `01`…`11`, 1920 × 1080 | App real em perfil temporário, com zoom de 1.2 | Sim. Só há UI real; a cena 10 mostra uma camada de texto porque ela é o recurso de tipografia. |
| `videos/` | `my-dump-studio-demo-pt-br.mp4`, 26,1 s, 1080p30 | Roteiro das cenas 01 a 06 gravado, com as cartelas cortadas depois | Sim |

Dependências que precisam acompanhar a `.store`:

- `README.md` e `README.pt-BR.md` levam ao vídeo pela prévia `assets/readme/demo-preview.webp`.
- `.site/assets/screenshots/editor-cameras.webp` e `editor-typography.webp` são as cenas 07 e 10 convertidas (`quality=87, method=6`).
- `docs/DEVELOPMENT.md` diz que o build gera `.store/icons/`.

## Regenerar com as ferramentas da skill

```bash
cd C:/www/side-projects/noir_dump_studio
node <skill>/scripts/doctor.mjs
npm run build                                   # gera out/main/index.js (e os ícones do app via build-branding)
node <skill>/scripts/make_icons.mjs .site/assets/mark.svg .store/icons      # mesmo resultado do build-branding
P=.site/assets/photos
python <skill>/scripts/compose_cover.py banner --icon .store/icons/icon-1024.png \
  --images $P/amalfi-film.jpg $P/sunlit-portrait.jpg $P/golden-street.jpg $P/lisbon-sunset.jpg $P/cafe-moment.jpg \
  --out .store/banners/my-dump-studio-banner.png
python <skill>/scripts/compose_cover.py square --icon .store/icons/icon-1024.png \
  --images $P/sunlit-portrait.jpg@0.52,0.38 $P/lisbon-sunset.jpg $P/cafe-moment.jpg --out .store/squares/my-dump-studio-square.png
cp <skill>/assets/scenes-example.cjs <scratch>/cenas.cjs                       # e acrescente as cenas abaixo
node <skill>/scripts/capture_electron.mjs --scenes <scratch>/cenas.cjs --out .store/screenshots --zoom 1.2
node <skill>/scripts/capture_electron.mjs --scenes <scratch>/cenas.cjs --out <scratch>/x --zoom 1.2 --record <scratch>/frames
python <skill>/scripts/video_tools.py encode <scratch>/frames .store/videos/my-dump-studio-demo-pt-br.mp4 --select "…"
python <skill>/scripts/video_tools.py preview .store/videos/my-dump-studio-demo-pt-br.mp4 assets/readme/demo-preview.webp
python <skill>/scripts/validate_store.py .
```

Os comandos de banner e square acima foram testados e geram capas sem texto equivalentes às aprovadas.

## Dados de exemplo usados

- As fotos vêm de `.site/assets/photos/*.jpg` (Pexels, com créditos em `.site/assets/photo-credits.json`). São elas: `city-muse`, `golden-street`, `cafe-moment`, `paris-cafe`, `lisbon-sunset`, `amalfi-film`, `sunlit-portrait` e `beach-romance`, entre outras.
- O projeto principal se chama "Ruas de fim de tarde" e usa o formato `feed_4_5`:
  1. "Moda na cidade": `city-muse` em tela cheia.
  2. "Colagem de rua": layout `big-left` com gutter de 20, com `golden-street` (filtro `vint_seventies`) e `cafe-moment` + `paris-cafe` (filtro `edit_champagne`, intensidade 72).
  3. "Caderno de viagem": `lisbon-sunset` com uma camada de título em Playfair Display.
- Presets: a pasta "Fim de tarde" tem "Filme de rua", "Café dourado" e "Luz de Lisboa".
- IPC usado no seed: `preferences:get/set` (`language: 'pt'`, `showTooltips: false`), `projects:create` seguido de `projects:open`, `assets:importToPool`, `dumpItems:add`, `layers:add`, `projects:replaceTree`, `uiState:get/save` (`activeRightTab`), `presets:saveFolder` e `presets:save`.

## Cenas

| Arquivo | Roteiro |
|---|---|
| `01-filtros` | Filtros → "Cinematográfico" → "Teal & Orange" |
| `02-ajustes-de-imagem` | Ajustes → Luz → Contraste 28 e Sombras 21 → Curvas → Realces 32 e Escuros −28 |
| `03-previa-de-preset` | Presets → pasta "Fim de tarde" → "Prévia de Café dourado" → Antes/Depois |
| `04-layout-de-colagem` | "Aplicar preset" → "Ir para página 2" → Layouts → Tiras → "3 verticais" |
| `05-previa-do-carrossel` | "Prévia" → "Próxima página" |
| `06-exportacao` | Fecha (Esc) → Exportar → PNG → nome `ruas-fim-de-tarde-{index}` → "Escolher pasta…" → Exportar, e espera os PNGs (`h.waitForFiles(h.exportDir, …)`) |
| `07-simulacoes-de-camera` | Projeto "Retrato ao sol" (`sunlit-portrait`), aba `cameras` → "Half Frame" |
| `08-texturas-de-filme` | "Manhã em Amalfi" (`amalfi-film`), `shaders` com `filmGrain: 46, halation: 24` → "Filme & Grão" |
| `09-recorte-e-proporcao` | "Fim de tarde na praia" (`beach-romance`), `crop` → "1:1" |
| `10-tipografia-em-camadas` | "Luz de Lisboa" (`lisbon-sunset`), aba `text`, com a camada de título selecionada |
| `11-efeitos-de-sobreposicao` | "Ruas de Paris" (`paris-cafe`), `fx` com overlay `vignette-55` → "Overlays" |

O vídeo grava as cenas 01 a 06 e termina com a exportação concluída.

## O que deu errado (para não repetir)

- O primeiro seed usou `language: 'pt-BR'` e foi ignorado, porque o tipo aceita `'pt'`.
- O crop foi escrito com `w/h` e o app ignorou, porque o campo certo é `width/height`.
- `projects:create` não devolve as páginas. Foi preciso reabrir com `projects:open`. O seed falhou com "reading 'id'" até essa correção.
- O card da home se chama "Continuar Ruas de fim de tarde", não só o nome. Use `by: 'prefix'`.
- "Próximo" virou "Próxima página" e "Kodak Portra" deixou de existir. Os rótulos mudam, então copie do `pt.ts`.
- Alguns sliders ficavam cobertos; hoje o `h.slide` detecta isso e rola até o slider.
- `capturePage()` travou numa janela offscreen; hoje o harness passa a usar o CDP sozinho.
- O app procura o banco real se não receber `--user-data-dir` na linha de comando (`src/main/userData.ts`). O harness passa o switch e aborta se o isolamento falhar.
- Sem `app.setVersion`, a splash mostrava a versão do Electron (33.4.11) no lugar de 1.0.0.
- Correções do usuário: o monograma "MD." virou uma câmera em squircle, o square e o banner perderam o texto, o vídeo perdeu as cartelas e os prints passaram de 6 para 11.
