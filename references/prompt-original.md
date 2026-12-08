# Prompt original: "Preparar os assets de loja de um projeto"

O usuário mantém este texto como modelo e cola em cada repositório. Ele é a especificação de base. As correções feitas depois da primeira entrega, listadas no fim, **têm prioridade** quando conflitam com ele.

O conflito principal é este: o prompt pede para o square ter "o nome do app e sua arte". Pela regra atual, **nenhum material leva texto**, seja ícone, square, banner ou vídeo. Faça o square só com a arte e o ícone. A regra foi definida pelo usuário em 08/12/2026: "os banners e qualquer outra coisa não tenha texto".

```text
Organize os materiais de divulgação deste projeto em uma pasta chamada .store na raiz. Crie exatamente estas cinco subpastas diretas.

.store/
  icons/
  squares/
  banners/
  screenshots/
  videos/

Inventarie os materiais que já existem no projeto e aproveite os que servem para divulgação. Copie arquivos usados pelo app ou por outros consumidores que precisem do caminho atual. Ao mover um arquivo, atualize os links e referências correspondentes. Mantenha o nome, a identidade visual e o idioma do projeto nos materiais novos.

Preencha cada categoria. Se faltar um material, crie-o a partir do próprio projeto.

- icons/ recebe os ícones oficiais do app. Se o projeto não tiver um ícone, desenhe um com a identidade visual dele. Gere as versões exigidas pelo destino. Como padrão, exporte PNGs quadrados de 16, 32, 48, 64, 96, 128, 180, 192, 256, 512 e 1024 px, com nomes como icon-512.png.
- squares/ recebe as capas quadradas de loja. Se não houver capa, crie uma com o nome do app e sua arte, usando 1080 × 1080 px como referência.
- banners/ recebe as capas retangulares de divulgação. Se não houver banner, crie um que funcione em proporção horizontal, usando 1920 × 640 px como referência.
- screenshots/ recebe as capturas de tela para divulgação. Se não houver capturas adequadas, rode o app e capture telas reais que mostrem suas principais funcionalidades. Use de quatro a seis cenas distintas como ponto de partida.
- videos/ recebe os vídeos de demonstração. Se não houver vídeo, grave o app funcionando e monte uma prévia curta com as principais interações. Exporte em MP4 com vídeo H.264, de preferência em 720p ou 1080p.

Use nomes de arquivo claros e consistentes. Confira as dimensões das imagens, a reprodução do vídeo e os links atualizados. Ao final, informe a estrutura criada, os arquivos reaproveitados e os arquivos gerados.
```

No My Dump Studio, o usuário acrescentou: *"não reaproveite nenhum do .demo, crie novos, delete a .demo ao final"*.

## Correções feitas depois da primeira entrega

| Pedido do usuário | Projeto | O que mudou |
|---|---|---|
| "quero que o logo seja uma camera minimalista e uma cara de icone ao estilo mac, refaça todos os icones" | My Dump Studio | O `mark.svg` virou um squircle com câmera. Ícones do app, do instalador, do site e da `.store` foram regenerados. |
| "deixar mais prints de uso de exemplo" | My Dump Studio | Passou de 6 para 11 screenshots, com câmeras, texturas, recorte, tipografia e overlays. |
| "no video remova a imagem de intro, deixe apenas o uso direto" | My Dump Studio | As cartelas de abertura (1,5 s) e de encerramento (1,3 s) foram cortadas. O vídeo ficou com 26,1 s. |
| "refaça a imagem do square sem textos" | My Dump Studio | Nova composição em Pillow, com fotos e o ícone. |
| "refaça a imagem do banner mas sem textos" | psEmuShell | Banner sem título. |
| "remova a travessão padrão de ia" | My Dump Studio (site) | O travessão foi trocado por `\|` nos títulos. |
| "trabalhe a skill para que os banners e qualquer outra coisa não tenha texto" | Todos (08/12/2026) | Virou a regra nº 1 da skill. `render_html.mjs` e `make_icons.mjs` recusam texto, e `compose_cover.py` não desenha texto. |
| "qualquer ferramenta de apoio deve estar dentro dela" | Todos (08/12/2026) | Todas as ferramentas ficam em `scripts/` e os modelos em `assets/`. Nada depende do projeto-alvo, exceto o Electron do próprio app para a captura. |
