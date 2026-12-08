# Vídeo demo: gravação, edição, codificação e verificação

O alvo é `.store/videos/<slug>-demo-<idioma>.mp4`: H.264 High, `yuv420p`, 1920 × 1080 a 30 fps, `+faststart`, **sem áudio e sem texto**. Não use cartela de abertura ou encerramento, legenda nem marca d'água. Ele começa e termina com o app em uso. A duração ideal fica entre 20 e 30 segundos.

## 1. Gravar

Rode o mesmo arquivo de cenas dos prints com `--record` (veja `capture.md`):

```bash
node <skill>/scripts/capture_electron.mjs --scenes <scratch>/cenas.cjs --out <scratch>/ignorar --zoom 1.2 --record <scratch>/frames
```

- O harness injeta um cursor falso (o mouse sintético não aparece na tela), anima os movimentos e arrasta os sliders em etapas.
- Os quadros saem em `frames/00000.jpg …` com `frames.json`, que guarda o tempo real de cada um. Neste PC a taxa ficou em cerca de 21 fps; a gravação original, mais pesada, ficava em cerca de 10.

## 2. Revisar e escolher quadros

```bash
python <skill>/scripts/contact_sheet.py <scratch>/rev.jpg <scratch>/frames --every 10 --cols 6 --cell 240x135
```

A legenda de cada miniatura mostra o nome do arquivo, ou seja, o índice. Anote os trechos mortos (esperas, cargas) e os momentos que merecem ficar mais tempo na tela (logo depois de uma mudança visual).

## 3. Codificar

```bash
python <skill>/scripts/video_tools.py encode <scratch>/frames .store/videos/<slug>-demo-pt-br.mp4 \
  --select "0-82,87-93,98-104,101*6,105-160,171-254"
```

- `--select` escolhe e ordena os quadros: `a-b` é um intervalo inclusivo, `n` é um quadro avulso e `n*k` segura o quadro `n` por `k` quadros extras. Sem `--select`, entram todos.
- O script usa a duração **real** de cada quadro, lida do `frames.json`, e segura o último quadro por mais 1 s (`--hold-end`). Para forçar uma taxa fixa, passe `--fps-in 10`.
- Por padrão a saída usa `fps=30`, scale Lanczos com `in_range=full:out_range=tv` (sem isso, os pretos do JPEG ficam lavados), CRF 18, H.264 High, `+faststart` e nenhum áudio.
- No fim, o script já roda o `check`.

Para cortar um vídeo pronto, por exemplo para tirar uma cartela antiga ou um trecho morto:

```bash
python <skill>/scripts/video_tools.py cuts .store/videos/x.mp4                      # tempos de mudança de cena
python <skill>/scripts/video_tools.py trim .store/videos/x.mp4 <scratch>/y.mp4 --start 1.6 --end 27.7
```

Confirme o corte olhando: `contact_sheet.py <saida.jpg> --video <scratch>/y.mp4 --fps 2`.

## 4. Verificar

```bash
python <skill>/scripts/video_tools.py check .store/videos/<slug>-demo-pt-br.mp4
python <skill>/scripts/contact_sheet.py <scratch>/video.jpg --video .store/videos/<slug>-demo-pt-br.mp4 --fps 1
```

Olhe a folha de contato. O primeiro e o último quadros já mostram o app em uso? Algum trecho ficou parado demais? Algum texto adicionado escapou? O `validate_store.py` repete o `check` em todos os MP4 da `.store`.

## 5. Prévia animada (README, páginas)

```bash
python <skill>/scripts/video_tools.py preview .store/videos/<slug>-demo-pt-br.mp4 assets/readme/demo-preview.webp
python <skill>/scripts/video_tools.py preview <mp4> <webp> --segments "1.6-6.3,15.3-17.8" --fps 8   # só os melhores trechos
```

O link no README fica assim: `[![Prévia animada …](assets/readme/demo-preview.webp)](.store/videos/<slug>-demo-pt-br.mp4)`. Regenere a prévia sempre que o vídeo mudar. O alt text segue a regra do usuário e não leva travessão.
