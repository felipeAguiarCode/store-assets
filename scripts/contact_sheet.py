#!/usr/bin/env python3
"""Monta uma folha de contato (grade de miniaturas com legenda) para revisão visual.

Uso:
    python contact_sheet.py SAIDA.jpg ENTRADA [ENTRADA ...] [--cols 3] [--cell 480x270] [--every N]
    python contact_sheet.py SAIDA.jpg --video demo.mp4 [--fps 1] [--cols 6] [--cell 320x180]

ENTRADA pode ser arquivo, pasta (pega imagens do primeiro nível, em ordem) ou glob.
--every N pega uma imagem a cada N (útil para pastas de frames).
--video extrai quadros com ffmpeg na taxa --fps e legenda com o tempo em segundos.
A legenda mostra o nome do arquivo e as dimensões originais.
Abra a imagem gerada (Read/view) e confira de fato: canvas preto, tooltip aberto,
texto cortado e tela de carregamento passam em qualquer validação automática.
"""
from __future__ import annotations

import argparse
import glob
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageOps

IMAGE_EXT = {'.png', '.jpg', '.jpeg', '.webp', '.bmp', '.gif'}
LABEL_H = 18


def collect(inputs: list[str]) -> list[Path]:
    files: list[Path] = []
    for item in inputs:
        path = Path(item)
        if path.is_dir():
            files += sorted(p for p in path.iterdir() if p.suffix.lower() in IMAGE_EXT)
        elif path.is_file():
            files.append(path)
        else:
            files += sorted(Path(p) for p in glob.glob(item) if Path(p).suffix.lower() in IMAGE_EXT)
    return files


def video_frames(video: str, fps: float, folder: Path) -> list[tuple[Path, str]]:
    if not shutil.which('ffmpeg'):
        sys.exit('ffmpeg não encontrado no PATH')
    run = subprocess.run(['ffmpeg', '-hide_banner', '-v', 'error', '-y', '-i', video,
                          '-vf', f'fps={fps}', str(folder / '%05d.jpg')], capture_output=True, text=True)
    if run.returncode != 0:
        sys.exit(run.stderr)
    frames = sorted(folder.glob('*.jpg'))
    return [(f, f'{(i + 0.5) / fps:.1f}s') for i, f in enumerate(frames)]


def main() -> int:
    if hasattr(sys.stdout, 'reconfigure'):
        sys.stdout.reconfigure(encoding='utf-8', errors='replace')
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('output')
    parser.add_argument('inputs', nargs='*')
    parser.add_argument('--video')
    parser.add_argument('--fps', type=float, default=1.0)
    parser.add_argument('--cols', type=int)
    parser.add_argument('--cell', default=None, help='LxA de cada miniatura, ex. 480x270')
    parser.add_argument('--every', type=int, default=1)
    parser.add_argument('--background', default='#231b2a')
    args = parser.parse_args()

    temp = None
    if args.video:
        temp = tempfile.TemporaryDirectory()
        items = video_frames(args.video, args.fps, Path(temp.name))
        cols, cell = args.cols or 6, args.cell or '320x180'
    else:
        files = collect(args.inputs)[::max(1, args.every)]
        items = [(f, None) for f in files]
        cols, cell = args.cols or 3, args.cell or '480x270'
    if not items:
        sys.exit('Nenhuma imagem encontrada.')

    cw, ch = (int(v) for v in cell.lower().split('x'))
    rows = (len(items) + cols - 1) // cols
    sheet = Image.new('RGB', (cols * (cw + 6) + 6, rows * (ch + LABEL_H + 6) + 6), args.background)
    draw = ImageDraw.Draw(sheet)
    for i, (path, label) in enumerate(items):
        x = 6 + (i % cols) * (cw + 6)
        y = 6 + (i // cols) * (ch + LABEL_H + 6)
        with Image.open(path) as src:
            original = src.size
            thumb = ImageOps.contain(src.convert('RGBA'), (cw, ch), Image.Resampling.LANCZOS)
        # xadrez sob imagens com alpha, para enxergar transparência
        tile = Image.new('RGB', (cw, ch), '#3a3340')
        checker = ImageDraw.Draw(tile)
        for cy in range(0, ch, 12):
            for cx in range((cy // 12) % 2 * 12, cw, 24):
                checker.rectangle((cx, cy, cx + 11, cy + 11), fill='#4a4350')
        tile.paste(thumb, ((cw - thumb.width) // 2, (ch - thumb.height) // 2), thumb)
        sheet.paste(tile, (x, y))
        text = label or f'{path.name}  {original[0]}x{original[1]}'
        draw.text((x + 3, y + ch + 3), text[:80], fill='#f4e9f0')

    Path(args.output).parent.mkdir(parents=True, exist_ok=True)
    sheet.save(args.output, quality=92)
    print(f'{args.output}: {len(items)} miniatura(s), {sheet.width}x{sheet.height}')
    if temp:
        temp.cleanup()
    return 0


if __name__ == '__main__':
    sys.exit(main())
