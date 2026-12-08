---
name: store-assets
description: Gera, refaz ou audita a pasta `.store` de qualquer projeto, com os materiais de loja e divulgação. São cinco subpastas, icons/, squares/, banners/, screenshots/ e videos/, com ícones em todos os tamanhos, capa quadrada, banner, capturas reais do app e vídeo demo em MP4 H.264, tudo sem texto. Traz as próprias ferramentas para gerar ícones, compor capas, capturar prints de apps Electron e web, gravar e editar vídeo e validar o resultado. Use sempre que o usuário pedir para "preparar os assets de loja", "gerar a .store", "refazer os ícones/capa/banner", "tirar mais prints do app", "gravar um vídeo demo", "deixar o projeto pronto para o portfólio ou para a loja", ou colar o prompt "Preparar os assets de loja de um projeto". Também vale para um único item, como "refaça o banner" ou "o vídeo sem a intro".
---

# Assets de loja (`.store`)

A `.store` é a **única fonte de mídia** que o portfólio e as páginas de loja leem de cada repositório. Por isso a estrutura, os nomes e o estilo precisam ser previsíveis em qualquer projeto. Esta skill nasceu da `.store` do My Dump Studio, de 23/11/2026, e traz **todas as ferramentas de apoio dentro dela**. Não dependa de scripts, pacotes ou configurações do projeto-alvo.

`<skill>` é a pasta deste SKILL.md. O caminho aparece como "Base directory" quando a skill carrega.

## Regra nº 1: nenhum texto nos materiais

O usuário não quer texto em nada do que a skill produz. Isso vale para tudo:

- **Ícones:** sem letras, siglas ou monogramas. Use só um símbolo.
- **Squares e banners:** sem nome do app, slogan, título, selo ou legenda. Use o ícone mais fotos ou cenas do app.
- **Vídeo:** sem cartela de abertura ou encerramento, legenda, título, marca d'água ou texto sobreposto. Ele começa e termina no app em uso.
- **Screenshots:** a captura crua da interface real. Não adicione setas, balões, molduras com frase nem anotações.

Isto **não** conta como texto adicionado: os rótulos da própria interface nos prints e no vídeo, e o conteúdo de exemplo dentro do app quando ele é o próprio recurso mostrado, como uma camada de texto num editor que tem ferramenta de tipografia. Mesmo assim, evite placeholders como "Lorem ipsum" e nomes de teste.

Nas capas, prefira imagens sem letras legíveis, como fotos e o conteúdo do canvas. Use prints da interface (`--frame window`) só quando o projeto não tiver outra imagem.

Se o prompt do usuário ou o modelo original pedirem "capa com o nome do app", esta regra prevalece. Ela veio de correções posteriores do próprio usuário. `render_html.mjs` e `make_icons.mjs` **recusam** documentos com texto (`--allow-text` só se o usuário pedir texto explicitamente, naquele pedido).

## O contrato da pasta

```
.store/
  icons/        icon-16.png … icon-1024.png   (16 32 48 64 96 128 180 192 256 512 1024; PNG, fundo transparente)
  squares/      <slug>-square.png             (1080 × 1080, capa de catálogo)
  banners/      <slug>-banner.png             (1920 × 640, destaque horizontal)
  screenshots/  NN-<cena>.png                 (capturas reais, todas do mesmo tamanho, ex. 1920 × 1080)
  videos/       <slug>-demo-<idioma>.mp4      (H.264 High, yuv420p, 1080p30, +faststart, sem áudio)
```

- Use exatamente estas cinco subpastas diretas, sem nada a mais na raiz da `.store`. O `<slug>` é o nome do app em kebab-case.
- Escreva os nomes das cenas no idioma do projeto, numerados com dois dígitos (`01-filtros.png`). A numeração define a ordem da galeria.
- Mantenha a identidade visual e o idioma da interface do projeto. O My Dump Studio foi capturado em pt-BR.
- Quem consome cada pasta: `icons/` vira a miniatura da lista mobile do portfólio, `squares/` a capa do catálogo desktop, `banners/` os destaques, `screenshots/` as galerias e `videos/` as demos.

## Outras preferências do usuário

- **Ícone com cara de app do macOS:** squircle com gradiente, espessura e luz, e um símbolo minimalista em "cerâmica". O modelo aprovado está em `<skill>/assets/icon-squircle.svg`.
- **Mais exemplos de uso:** seis prints foram pouco. Faça uma cena distinta por recurso principal. O My Dump Studio terminou com 11.
- **Nada de travessão (—)** em textos visíveis do projeto, como títulos de página, alt text e README. Use `|`, vírgula ou ponto.
- **Não reaproveite material legado** (`.demo/`, prévias antigas) quando o usuário pedir tudo novo. Ao final, apague a pasta legada e corrija todos os links.

## Ferramentas (todas em `<skill>/scripts`)

Comece rodando `node <skill>/scripts/doctor.mjs`. Ele confere os pré-requisitos da máquina (Node 22+, Edge/Chrome, Python 3 + Pillow, ffmpeg) e diz como instalar o que faltar. As ferramentas não usam `node_modules` do projeto. A única exceção é o Electron do próprio app, que o `capture_electron.mjs` usa para rodar o app de verdade.

| Ferramenta | Para quê |
|---|---|
| `make_icons.mjs <fonte.svg> .store/icons [--ico app.ico]` | Todos os tamanhos a partir de um SVG, vetorial e nítido até 16 px, com fundo transparente. Recusa `<text>`. |
| `compose_cover.py square\|banner --icon … --images … --out …` | Capas sem texto: fundo com a paleta extraída do ícone, polaroids ou janelas com sombra e o ícone em destaque. A 1ª imagem é o destaque. |
| `render_html.mjs <html\|svg> <LxA> <saida.png> [--transparent]` | HTML/CSS ou SVG em PNG de tamanho exato, para capas com layout próprio. Recusa texto visível. |
| `capture_electron.mjs --scenes cenas.cjs --out .store/screenshots [--record quadros]` | Roda o app Electron compilado num perfil temporário. Popula dados pela API do app, clica como um usuário e tira prints ou grava quadros. |
| `capture_web.mjs --url … --scenes cenas.mjs --out … [--record quadros]` | O mesmo para app web ou site, via Edge/Chrome headless. |
| `video_tools.py encode\|trim\|cuts\|preview\|check` | Quadros em MP4 H.264, cortes, pontos de cena, prévia WebP animada e verificação completa. |
| `validate_store.py <raiz>` | Confere estrutura, dimensões, ícones transparentes, prints homogêneos e codec e decodificação do vídeo. |
| `contact_sheet.py <saida.jpg> <pastas…> \| --video <mp4>` | Grade de miniaturas para revisão visual. |

Modelos em `<skill>/assets`: `icon-squircle.svg` (ícone) e `scenes-example.cjs`, um arquivo de cenas real do My Dump Studio que serve de ponto de partida.

## Fluxo

Arquivos de trabalho, como o arquivo de cenas, os quadros, as folhas de contato e os rascunhos de capa, ficam **fora do repositório**: no scratchpad, em `%TEMP%` ou em `build/` se estiver no `.gitignore`. Só os arquivos finais vão para a `.store`.

1. **Inventário.** Liste mídias e marcas do projeto (SVGs, ícones, fotos de exemplo licenciadas com créditos, prints, vídeos). Procure referências a caminhos de mídia com `git grep -n -e '\.demo' -e '\.store' -e 'demo-preview'`. Descubra como o app roda: o build, onde fica o main compilado, como é a API de dados (IPC ou HTTP) e onde estão os textos de i18n. Ao mover um arquivo usado pelo app ou pelo site, **copie** em vez de mover e corrija os links.
2. **Ícones.** Se não houver um SVG da marca bom, crie um a partir de `assets/icon-squircle.svg`, trocando a paleta e o símbolo. Gere com `make_icons.mjs`. Se o projeto também usa `.ico` ou ícones internos, gere da mesma fonte para nada divergir.
3. **Capas.** Monte uma folha de contato das imagens candidatas e escolha olhando. Rode `compose_cover.py square` e `compose_cover.py banner`. Para um layout sob medida, escreva um HTML sem texto e use `render_html.mjs`. Detalhes em `references/covers.md`.
4. **Screenshots.** Escreva o arquivo de cenas do projeto a partir de `assets/scenes-example.cjs`: seed pela API do app, um `prepare` que abre o projeto e uma cena por recurso. Copie os rótulos do arquivo de i18n. Rode sem `--record`. Detalhes e armadilhas em `references/capture.md`.
5. **Vídeo.** Rode o mesmo arquivo de cenas com `--record`. Revise os quadros, monte a sequência com `video_tools.py encode --select`, que corta trechos mortos e segura os momentos-chave, e gere a prévia com `preview` se o README usar uma. O alvo é de 20 a 30 s, sem cartelas. Detalhes em `references/video.md`.
6. **Verificação.** Rode `validate_store.py` e as folhas de contato dos prints, das capas e de `--video`. **Abra as imagens e olhe**: canvas preto, tooltip aberto, texto cortado, tela de carregamento e qualquer texto adicionado passam em validação automática. Confira se cada link de README e site aponta para um arquivo que existe.
7. **Entrega.** Apague perfis e pastas temporárias, depois de conferir o caminho resolvido. Pergunte se o usuário quer guardar o arquivo de cenas no repositório, por exemplo em `scripts/store/`, para regenerar depois. Faça o relatório com três listas: a **estrutura criada**, os **arquivos reaproveitados** com a origem e os **arquivos gerados** com dimensões e duração. Inclua também os links atualizados e o que foi removido. Faça commit só se o usuário pedir.

## Referências

| Arquivo | Quando ler |
|---|---|
| `references/capture.md` | Ao escrever o arquivo de cenas e capturar ou gravar (Electron e web) |
| `references/covers.md` | Ao criar ícone, square ou banner |
| `references/video.md` | Ao editar, codificar e verificar o vídeo e a prévia |
| `references/my-dump-studio.md` | Estudo de caso completo: cenas, dados, decisões e o que deu errado |
| `references/prompt-original.md` | Texto exato do pedido original e histórico de correções do usuário |
