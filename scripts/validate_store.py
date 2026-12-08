#!/usr/bin/env python3
"""Valida a pasta .store de um projeto.

Uso:
    python validate_store.py [raiz-do-projeto] [--square 1080x1080] [--banner 1920x640]
                             [--min-shots 4] [--no-decode] [--strict]

Checa a estrutura (exatamente icons/ squares/ banners/ screenshots/ videos/), os ícones
(todos os tamanhos, quadrados, PNG RGBA, canto transparente), squares e banners
(dimensões de referência), screenshots (quantidade, tamanho homogêneo, nomes NN-cena)
e vídeos (H.264, yuv420p, 720p/1080p, decodificação completa via ffmpeg).

Imprime OK / WARN / FAIL por item. Sai com código 1 se houver FAIL
(ou WARN, com --strict).
"""
from __future__ import annotations

import argparse
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

try:
    from PIL import Image
except ImportError:  # pragma: no cover
    sys.exit('Pillow não está instalado: python -m pip install Pillow')

FOLDERS = ('icons', 'squares', 'banners', 'screenshots', 'videos')
ICON_SIZES = (16, 32, 48, 64, 96, 128, 180, 192, 256, 512, 1024)
IMAGE_EXT = {'.png', '.jpg', '.jpeg', '.webp'}
VIDEO_EXT = {'.mp4'}

results: list[tuple[str, str]] = []


def report(level: str, message: str) -> None:
    results.append((level, message))
    print(f'{level:<4} {message}')


def size(text: str) -> tuple[int, int]:
    w, h = text.lower().split('x')
    return int(w), int(h)


def images(folder: Path) -> list[Path]:
    return sorted(p for p in folder.iterdir() if p.is_file() and p.suffix.lower() in IMAGE_EXT)


def open_image(path: Path):
    try:
        with Image.open(path) as im:
            im.verify()
        im = Image.open(path)
        im.load()
        return im
    except Exception as error:  # noqa: BLE001
        report('FAIL', f'{path.as_posix()}: imagem ilegível ({error})')
        return None


def check_structure(store: Path) -> None:
    if not store.is_dir():
        report('FAIL', f'{store.as_posix()} não existe')
        return
    entries = {p.name for p in store.iterdir()}
    missing = [f for f in FOLDERS if not (store / f).is_dir()]
    extra = sorted(entries - set(FOLDERS))
    if missing:
        report('FAIL', f'subpastas ausentes: {", ".join(missing)}')
    if extra:
        report('FAIL', f'itens fora do contrato na raiz da .store: {", ".join(extra)}')
    if not missing and not extra:
        report('OK', 'estrutura: exatamente as cinco subpastas diretas')
    for folder in FOLDERS:
        sub = store / folder
        if sub.is_dir():
            nested = [p.name for p in sub.iterdir() if p.is_dir()]
            if nested:
                report('WARN', f'{folder}/ contém subpastas ({", ".join(nested)}); consumidores leem só o primeiro nível')


def check_icons(folder: Path) -> None:
    if not folder.is_dir():
        return
    found = {p.name for p in images(folder)}
    expected = {f'icon-{s}.png' for s in ICON_SIZES}
    missing = sorted(expected - found, key=lambda n: int(re.sub(r'\D', '', n)))
    if missing:
        report('FAIL', f'icons/: faltam {", ".join(missing)}')
    unexpected = sorted(found - expected)
    if unexpected:
        report('WARN', f'icons/: arquivos fora do padrão icon-<tamanho>.png: {", ".join(unexpected)}')
    bad = 0
    for s in ICON_SIZES:
        path = folder / f'icon-{s}.png'
        if not path.is_file():
            continue
        im = open_image(path)
        if im is None:
            bad += 1
            continue
        if im.format != 'PNG' or im.size != (s, s):
            report('FAIL', f'icons/{path.name}: esperado PNG {s}x{s}, veio {im.format} {im.size[0]}x{im.size[1]}')
            bad += 1
        elif im.mode != 'RGBA':
            report('WARN', f'icons/{path.name}: modo {im.mode} (sem alpha); ícones costumam ter fundo transparente')
        elif im.getpixel((0, 0))[3] != 0:
            report('WARN', f'icons/{path.name}: canto (0,0) opaco; confirme se o fundo deveria ser transparente')
    if not missing and not bad:
        report('OK', f'icons/: {len(ICON_SIZES)} tamanhos PNG corretos')


def check_covers(folder: Path, label: str, reference: tuple[int, int]) -> None:
    if not folder.is_dir():
        return
    files = images(folder)
    if not files:
        report('FAIL', f'{label}/ está vazia')
        return
    target_ratio = reference[0] / reference[1]
    for path in files:
        im = open_image(path)
        if im is None:
            continue
        w, h = im.size
        name = f'{label}/{path.name}'
        if (w, h) == reference:
            report('OK', f'{name}: {w}x{h}')
        elif abs(w / h - target_ratio) < 0.02:
            report('WARN', f'{name}: {w}x{h}, proporção certa mas fora da referência {reference[0]}x{reference[1]}')
        else:
            report('FAIL', f'{name}: {w}x{h}, proporção {w / h:.2f} (esperado ~{target_ratio:.2f})')


def check_screenshots(folder: Path, min_shots: int) -> None:
    if not folder.is_dir():
        return
    files = images(folder)
    if len(files) < min_shots:
        report('FAIL', f'screenshots/: {len(files)} arquivo(s), mínimo {min_shots}')
    sizes: dict[tuple[int, int], list[str]] = {}
    for path in files:
        if not re.fullmatch(r'\d{2}-[a-z0-9]+(?:-[a-z0-9]+)*\.(png|jpe?g|webp)', path.name):
            report('WARN', f'screenshots/{path.name}: nome fora do padrão NN-cena-em-kebab.png')
        im = open_image(path)
        if im is not None:
            sizes.setdefault(im.size, []).append(path.name)
    numbers = [int(p.name[:2]) for p in files if p.name[:2].isdigit()]
    if numbers and sorted(numbers) != list(range(1, len(numbers) + 1)):
        report('WARN', f'screenshots/: numeração com buracos ou repetida: {sorted(numbers)}')
    if len(sizes) > 1:
        detail = '; '.join(f'{w}x{h}: {len(n)}' for (w, h), n in sizes.items())
        report('WARN', f'screenshots/: tamanhos diferentes ({detail})')
    if files and len(sizes) == 1:
        (w, h), = sizes
        report('OK', f'screenshots/: {len(files)} capturas, todas {w}x{h}')


def check_videos(folder: Path, decode: bool) -> None:
    if not folder.is_dir():
        return
    files = sorted(p for p in folder.iterdir() if p.is_file())
    videos = [p for p in files if p.suffix.lower() in VIDEO_EXT]
    for other in sorted(set(files) - set(videos)):
        report('WARN', f'videos/{other.name}: não é MP4')
    if not videos:
        report('FAIL', 'videos/ não tem MP4')
        return
    if not shutil.which('ffprobe'):
        report('WARN', 'ffprobe não encontrado; vídeo não verificado')
        return
    for path in videos:
        name = f'videos/{path.name}'
        probe = subprocess.run(
            ['ffprobe', '-v', 'error', '-show_entries',
             'stream=codec_type,codec_name,profile,width,height,pix_fmt,avg_frame_rate:format=duration,size',
             '-of', 'json', str(path)], capture_output=True, text=True)
        if probe.returncode != 0:
            report('FAIL', f'{name}: ffprobe falhou: {probe.stderr.strip()[:200]}')
            continue
        info = json.loads(probe.stdout)
        streams = info.get('streams', [])
        video = next((s for s in streams if s.get('codec_type') == 'video'), None)
        if not video:
            report('FAIL', f'{name}: sem trilha de vídeo')
            continue
        duration = float(info.get('format', {}).get('duration', 0))
        w, h = video.get('width'), video.get('height')
        summary = (f'{video.get("codec_name")} {video.get("profile", "")} {w}x{h} '
                   f'{video.get("pix_fmt")} {video.get("avg_frame_rate")} fps {duration:.1f}s '
                   f'{int(info.get("format", {}).get("size", 0)) / 1e6:.1f} MB').replace('  ', ' ')
        problems = []
        if video.get('codec_name') != 'h264':
            problems.append('codec não é H.264')
        if video.get('pix_fmt') != 'yuv420p':
            problems.append('pix_fmt não é yuv420p (players web podem falhar)')
        level = 'FAIL' if problems else 'OK'
        report(level, f'{name}: {summary}' + (f' ({"; ".join(problems)})' if problems else ''))
        if h not in (720, 1080):
            report('WARN', f'{name}: altura {h}; o preferido é 720p ou 1080p')
        if any(s.get('codec_type') == 'audio' for s in streams):
            report('WARN', f'{name}: tem áudio; as demos até aqui foram sem áudio')
        if not 8 <= duration <= 60:
            report('WARN', f'{name}: duração {duration:.1f}s (alvo 20 a 30 s)')
        with path.open('rb') as handle:
            head = handle.read(1 << 16)
        moov, mdat = head.find(b'moov'), head.find(b'mdat')
        if moov == -1 or (mdat != -1 and moov > mdat):
            report('WARN', f'{name}: moov não está no início; codifique com -movflags +faststart')
        if decode and shutil.which('ffmpeg'):
            run = subprocess.run(['ffmpeg', '-hide_banner', '-v', 'error', '-xerror', '-i', str(path),
                                  '-map', '0:v:0', '-f', 'null', '-'], capture_output=True, text=True)
            if run.returncode != 0 or run.stderr.strip():
                report('FAIL', f'{name}: erro ao decodificar: {run.stderr.strip()[:300]}')
            else:
                report('OK', f'{name}: decodificado do início ao fim sem erros')


def main() -> int:
    if hasattr(sys.stdout, 'reconfigure'):
        sys.stdout.reconfigure(encoding='utf-8', errors='replace')
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('root', nargs='?', default='.', help='raiz do projeto (contém .store) ou a própria pasta .store')
    parser.add_argument('--square', default='1080x1080', type=size)
    parser.add_argument('--banner', default='1920x640', type=size)
    parser.add_argument('--min-shots', default=4, type=int)
    parser.add_argument('--no-decode', action='store_true', help='não decodificar os vídeos inteiros')
    parser.add_argument('--strict', action='store_true', help='WARN também falha')
    args = parser.parse_args()

    given = Path(args.root).resolve()
    store = given if given.name == '.store' or (given / 'icons').is_dir() else given / '.store'
    print(f'Validando {store.as_posix()}\n')
    check_structure(store)
    check_icons(store / 'icons')
    check_covers(store / 'squares', 'squares', args.square)
    check_covers(store / 'banners', 'banners', args.banner)
    check_screenshots(store / 'screenshots', args.min_shots)
    check_videos(store / 'videos', not args.no_decode)

    fails = sum(1 for level, _ in results if level == 'FAIL')
    warns = sum(1 for level, _ in results if level == 'WARN')
    print(f'\n{fails} falha(s), {warns} aviso(s).')
    print('Lembrete: validação automática não vê canvas preto, tooltip aberto ou texto cortado. '
          'Monte as folhas de contato e olhe as imagens.')
    return 1 if fails or (args.strict and warns) else 0


if __name__ == '__main__':
    sys.exit(main())
