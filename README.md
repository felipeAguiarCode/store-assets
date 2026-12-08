# store-assets

Skill do [Claude Code](https://claude.com/claude-code) que gera, refaz ou audita a pasta `.store` de um projeto: os materiais de loja e de divulgação, **todos sem texto**.

```
.store/
  icons/        icon-16.png ... icon-1024.png (PNG transparente)
  squares/      <slug>-square.png   1080x1080
  banners/      <slug>-banner.png   1920x640
  screenshots/  01-<cena>.png ...   1920x1080, capturas reais do app
  videos/       <slug>-demo-<idioma>.mp4   H.264, 1080p30, sem áudio
```

A skill traz as próprias ferramentas e não depende de scripts, pacotes ou configurações do projeto-alvo.

| Script | O que faz |
|---|---|
| `scripts/make_icons.mjs` | Gera todos os tamanhos de ícone, com fundo transparente, e o `.ico` |
| `scripts/compose_cover.py` | Monta a capa quadrada e o banner com o ícone e as fotos, usando as cores do ícone |
| `scripts/render_html.mjs` | Renderiza uma peça em HTML ou SVG para PNG e recusa a peça se encontrar texto visível |
| `scripts/capture_electron.mjs` | Tira prints e grava o vídeo de um app Electron, com perfil de dados temporário e isolado |
| `scripts/capture_web.mjs` | Tira prints e grava o vídeo de um app web ou site, no Edge ou no Chrome em modo headless |
| `scripts/video_tools.py` | Codifica, corta, detecta trocas de cena e gera a prévia do vídeo |
| `scripts/validate_store.py` | Confere a estrutura, os tamanhos, os formatos e os vídeos da `.store` |
| `scripts/contact_sheet.py` | Monta uma folha de miniaturas para revisar tudo de uma vez |
| `scripts/doctor.mjs` | Verifica os pré-requisitos e mostra como instalar o que faltar |

## Instalação

Clone dentro da pasta de skills do Claude Code:

```bash
git clone https://github.com/felipeAguiarCode/store-assets.git ~/.claude/skills/store-assets
```

No Windows, a pasta é `%USERPROFILE%\.claude\skills\store-assets`.

## Pré-requisitos

Programas do sistema, que a skill não tem como embutir:

- Node.js 22 ou mais novo
- Microsoft Edge ou Google Chrome
- Python 3 com Pillow
- ffmpeg e ffprobe, com libx264 e libwebp_anim

Para conferir tudo de uma vez:

```bash
node ~/.claude/skills/store-assets/scripts/doctor.mjs
```

## Uso

Dentro de um projeto, peça ao Claude Code algo como "prepare os assets de loja", "gere a .store", "refaça o banner" ou "grave um vídeo demo do app". O fluxo completo está em [`SKILL.md`](SKILL.md), e os detalhes de cada etapa estão em [`references/`](references).

O arquivo [`references/my-dump-studio.md`](references/my-dump-studio.md) documenta o caso real que deu origem à skill: a `.store` do [My Dump Studio](https://github.com/felipeAguiarCode/dump-studio).
