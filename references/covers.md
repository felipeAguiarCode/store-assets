# Ícone, square e banner (sem texto)

## Ícone

1. **Fonte única em SVG.** Se o projeto já tem um SVG de marca com símbolo e sem letras, use-o. Senão, copie `<skill>/assets/icon-squircle.svg`:
   - troque as cores de `#case` (gradiente diagonal da face), `#light` (luz no canto) e `#edge` (borda) pela paleta da marca;
   - substitua `<g id="symbol">` por **um** símbolo minimalista do app, em "cerâmica" (gradiente claro), com uma cópia escura deslocada cerca de 10 px para baixo como sombra, dentro da área de 110 a 400;
   - nada de `<text>`, letras ou monogramas. O monograma "MD." foi rejeitado e trocado pela câmera.
2. **Gere:** `node <skill>/scripts/make_icons.mjs icone.svg .store/icons`. Isso cria os 11 tamanhos, renderizados direto do vetor e com cantos transparentes. Com `--ico build/icon.ico` também sai o `.ico` do Windows, com entradas PNG de 16 a 256.
3. Se o app, o instalador ou o site usam outros arquivos de ícone, gere todos **do mesmo SVG** e na mesma rodada.
4. Revise numa folha de contato com 16, 32, 64 e 256 px. O símbolo precisa ser reconhecível em 16 px.

## Square e banner com `compose_cover.py`

```bash
python <skill>/scripts/compose_cover.py square --icon .store/icons/icon-1024.png \
  --images fotos/destaque.jpg@0.52,0.38 fotos/b.jpg fotos/c.jpg --out .store/squares/<slug>-square.png
python <skill>/scripts/compose_cover.py banner --icon .store/icons/icon-1024.png \
  --images fotos/destaque.jpg fotos/b.jpg fotos/c.jpg fotos/d.jpg fotos/e.jpg --out .store/banners/<slug>-banner.png
```

- **A 1ª imagem é o destaque**: fica no centro, maior e por cima. As demais se abrem para os lados. O square usa 3 imagens, e o banner usa de 3 a 5, com o ícone à esquerda.
- `foto.jpg@x,y` ajusta o foco do recorte (de 0 a 1). O padrão é `0.5,0.42`, que favorece rostos.
- `--frame polaroid` emoldura **fotos** como impressas, com papel `#faf1e8`, rotações leves e sombra. `--frame window` mostra **prints do app** com cantos arredondados. No modo `auto`, o script usa `window` quando as imagens são paisagem.
- A paleta sai do ícone automaticamente: uma base escura e três destaques em manchas gaussianas, com grão fino. Para forçar outra, use `--colors base,c1,c2,c3` em hex.
- O script não desenha texto de nenhum tipo.

Escolha das imagens:
- Monte antes uma folha de contato das candidatas (`contact_sheet.py`) e escolha olhando. Prefira fotos sem letreiros ou placas legíveis em destaque.
- Use fotos de exemplo **licenciadas que já estejam no projeto**, com créditos registrados. Num app sem fotos (jogo, CLI, ferramenta), use os prints reais com `--frame window` ou recortes do conteúdo do app.
- Varie: retrato, paisagem e um detalhe. Não repita a mesma pessoa duas vezes no banner.

Revise sempre em tamanho cheio e em miniatura (cerca de 300 px de largura). A capa precisa funcionar nas duas escalas.

## Layout sob medida com `render_html.mjs`

Para uma composição que o `compose_cover.py` não faz, escreva um HTML autocontido **sem texto**, com imagens e SVG embutidos como data-URI ou caminhos locais, e renderize:

```bash
node <skill>/scripts/render_html.mjs capa.html 1920x640 .store/banners/<slug>-banner.png
```

O script espera fontes e imagens, confere o tamanho e **recusa** o documento se houver texto visível, seja em HTML, em `<text>` de SVG ou em `::before`/`::after`. Peças úteis do banner original:

```css
body { margin:0; width:100vw; height:100vh; overflow:hidden; position:relative;
  background: radial-gradient(ellipse at 83% 35%, #772b5d 0%, transparent 42%),
              radial-gradient(ellipse at 59% 112%, #4d235f 1%, transparent 68%), #1e132e }
body::before { content:""; position:absolute; inset:0; opacity:.09; mix-blend-mode:screen;   /* grão */
  background-image:url("data:image/svg+xml,%3Csvg viewBox='0 0 180 180' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.88' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' opacity='.6' filter='url(%23n)'/%3E%3C/svg%3E") }
.print { position:absolute; padding:13px 13px 43px; background:#fff5ec; border-radius:4px;
  box-shadow: 1px 15px 31px #1a0b2497, inset 0 0 23px #d2a18a28 }
.print img { display:block; width:100%; height:100%; object-fit:cover }
.orbit { position:absolute; border:1px solid #ee90c669; border-radius:50%; transform:rotate(-14deg) }
```
