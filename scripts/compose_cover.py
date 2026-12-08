#!/usr/bin/env python3
"""Compõe capas de loja SEM TEXTO (square e banner) com Pillow.

Uso:
    python compose_cover.py square --icon .store/icons/icon-1024.png --images a.jpg b.jpg c.jpg \
        --out .store/squares/<slug>-square.png
    python compose_cover.py banner --icon .store/icons/icon-1024.png --images a.jpg b.jpg c.jpg d.jpg e.jpg \
        --out .store/banners/<slug>-banner.png

Opções:
    --size LxA            padrão: square 1080x1080, banner 1920x640
    --frame auto|polaroid|window
                          polaroid = foto impressa com borda (bom para fotos);
                          window = print do app com cantos arredondados (bom para screenshots);
                          auto escolhe window quando as imagens são paisagem (> 1.3).
    --colors base,c1,c2,c3   paleta em hex; padrão: extraída do próprio ícone.
    --no-icon             não coloca o ícone.
    --seed N              varia levemente rotações (padrão 7, determinístico).
    A PRIMEIRA imagem é o destaque (centro, por cima); as seguintes vão para os lados.
    Cada imagem aceita foco de recorte: foto.jpg@0.5,0.35 (x,y de 0 a 1; padrão 0.5,0.42).

Não desenha nenhum texto: a regra da skill é capa sem título, slogan ou legenda.
O resultado depende das imagens: monte uma folha de contato das candidatas e escolha com os olhos.
"""
from __future__ import annotations

import argparse
import colorsys
import random
import sys
from math import exp, hypot
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageOps

Image.MAX_IMAGE_PIXELS = None


def hex_rgb(value: str) -> tuple[int, int, int]:
    value = value.strip().lstrip('#')
    return tuple(int(value[i:i + 2], 16) for i in (0, 2, 4))


def luminance(c) -> float:
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]


def mix(a, b, t):
    return tuple(round(x + (y - x) * t) for x, y in zip(a, b))


def auto_palette(icon: Image.Image):
    """Base escura + três cores de destaque, tiradas dos pixels opacos do ícone."""
    small = icon.convert('RGBA').resize((96, 96), Image.Resampling.LANCZOS)
    raw = small.tobytes()
    opaque = bytes(b for i in range(0, len(raw), 4) if raw[i + 3] > 200 for b in raw[i:i + 3])
    if len(opaque) < 30:
        return (30, 20, 40), [(80, 40, 110), (170, 60, 100), (245, 160, 120)]
    strip = Image.frombytes('RGB', (len(opaque) // 3, 1), opaque)
    quant = strip.quantize(colors=10, method=Image.Quantize.MEDIANCUT)
    palette = quant.getpalette()
    colors = [(count, tuple(palette[i * 3:i * 3 + 3])) for count, i in sorted(quant.getcolors(), reverse=True)]
    darkest = min((c for _, c in colors), key=luminance)
    base = mix(darkest, (0, 0, 0), 0.45)

    def score(item):
        count, c = item
        h, l, s = colorsys.rgb_to_hls(*(v / 255 for v in c))
        return s * (0.25 + min(l, 1 - l)) * count ** 0.5

    accents = [c for _, c in sorted(colors, key=score, reverse=True)
               if 40 < luminance(c) < 235 and c != darkest][:3]
    while len(accents) < 3:
        accents.append(mix(accents[-1] if accents else darkest, (255, 190, 160), 0.45))
    accents.sort(key=luminance)  # mais escura no canto oposto, mais clara num canto de luz
    return base, accents


def background(w: int, h: int, base, accents, kind: str) -> Image.Image:
    if kind == 'square':
        blobs = [((.11, .08), (.70, .67), accents[0]), ((.82, .78), (.47, .56), accents[1]), ((1.04, 1.03), (.52, .40), accents[2])]
    else:
        blobs = [((.06, .10), (.40, .95), accents[0]), ((.70, .45), (.38, 1.05), accents[1]), ((1.03, 1.08), (.26, .80), accents[2])]
    gw, gh = max(64, w // 4), max(64, h // 4)
    grid = Image.new('RGB', (gw, gh))
    px = grid.load()
    for y in range(gh):
        for x in range(gw):
            value = list(map(float, base))
            for (cx, cy), (rx, ry), color in blobs:
                amount = exp(-2.2 * hypot((x / (gw - 1) - cx) / rx, (y / (gh - 1) - cy) / ry) ** 2) * .92
                value = [a + amount * (b - a) for a, b in zip(value, color)]
            px[x, y] = tuple(round(v) for v in value)
    cover = grid.resize((w, h), Image.Resampling.BICUBIC)
    noise = Image.effect_noise((w, h), 3.5).convert('RGB')  # grão fino evita faixas no gradiente
    return ImageChops.add(cover, noise, scale=1.0, offset=-128).convert('RGBA')


def ornaments(cover: Image.Image, kind: str, tint, k: float) -> None:
    w, h = cover.size
    layer = Image.new('RGBA', cover.size)
    d = ImageDraw.Draw(layer)
    light = mix(tint, (255, 255, 255), 0.75)
    if kind == 'square':
        d.rounded_rectangle((29 * k, 29 * k, w - 30 * k, h - 30 * k), radius=58 * k, outline=light + (40,), width=max(1, round(2 * k)))
        d.ellipse((87 * k, 265 * k, w - 85 * k, h - 128 * k), outline=light + (32,), width=max(1, round(2 * k)))
        d.ellipse((108 * k, 295 * k, w - 107 * k, h - 158 * k), outline=light + (20,), width=1)
    else:
        d.ellipse((w * .36, h * .14, w * .97, h * .90), outline=light + (34,), width=max(1, round(2 * k)))
        r = 7 * k
        d.ellipse((w * .90 - r, h * .16 - r, w * .90 + r, h * .16 + r), fill=light + (200,))
    cover.alpha_composite(layer)


def parse_image(spec: str):
    path, _, focus = spec.partition('@')
    centering = (0.5, 0.42)
    if focus:
        x, y = focus.split(',')
        centering = (float(x), float(y))
    return Path(path), centering


def framed(path: Path, centering, w: int, h: int, frame: str, k: float) -> Image.Image:
    with Image.open(path) as src:
        src = ImageOps.exif_transpose(src).convert('RGB')
        if frame == 'polaroid':
            border, footer = round(13 * k * w / 320), round(42 * k * w / 320)
            paper = Image.new('RGBA', (w, h), '#faf1e8')
            photo = ImageOps.fit(src, (w - 2 * border, h - border - footer), Image.Resampling.LANCZOS, centering=centering)
            paper.paste(photo, (border, border))
            ImageDraw.Draw(paper).rectangle((0, 0, w - 1, h - 1), outline='#fef9f4')
            return paper
        radius = max(8, round(w * 0.025))
        shot = ImageOps.fit(src, (w, h), Image.Resampling.LANCZOS, centering=centering).convert('RGBA')
        mask = Image.new('L', (w, h), 0)
        ImageDraw.Draw(mask).rounded_rectangle((0, 0, w - 1, h - 1), radius=radius, fill=255)
        shot.putalpha(mask)
        edge = Image.new('RGBA', (w, h))
        ImageDraw.Draw(edge).rounded_rectangle((0, 0, w - 1, h - 1), radius=radius, outline=(255, 255, 255, 70), width=max(1, round(2 * k)))
        shot.alpha_composite(edge)
        return shot


def place(cover: Image.Image, item: Image.Image, center, angle: float, k: float, shadow_color) -> None:
    rotated = item.rotate(angle, resample=Image.Resampling.BICUBIC, expand=True)
    x, y = (round(c - s / 2) for c, s in zip(center, rotated.size))
    shadow = Image.new('L', cover.size)
    shadow.paste(rotated.getchannel('A'), (x + round(4 * k), y + round(20 * k)))
    shadow = shadow.filter(ImageFilter.GaussianBlur(23 * k)).point(lambda a: round(.58 * a))
    tint = Image.new('RGBA', cover.size, shadow_color + (255,))
    tint.putalpha(shadow)
    cover.alpha_composite(tint)
    cover.alpha_composite(rotated, (x, y))


def layout(kind: str, count: int, frame: str, w: int, h: int, rng: random.Random):
    """Lista de (centro, (largura, altura), ângulo, rank) na ordem de desenho (o último fica por cima).
    rank 0 é o destaque (centro, por cima) e recebe a primeira imagem passada."""
    jitter = lambda: rng.uniform(-1.5, 1.5)
    if kind == 'square':
        k = w / 1080
        if frame == 'polaroid':
            slots = [((262, 631), (313, 385), 15, 1), ((814, 638), (315, 386), -13, 2), ((540, 606), (393, 495), 3, 0)]
        else:
            slots = [((335, 625), (530, 331), 7, 1), ((745, 625), (530, 331), -7, 2), ((540, 705), (760, 475), -1, 0)]
        slots = [s for s in slots if s[3] < count]
        return [((cx * k, cy * k), (round(sw * k), round(sh * k)), a + jitter(), r) for (cx, cy), (sw, sh), a, r in slots]
    # banner: até 5 itens à direita do ícone, o do meio maior e por cima, sempre dentro da área útil
    k = h / 640
    count = max(1, min(count, 5))
    middle = count // 2
    base_size = (318 * k, 443 * k) if frame == 'polaroid' else (560 * k, 350 * k)
    overlap = 0.80 if frame == 'polaroid' else 0.66
    scales = [1.0 - 0.13 * abs(i - middle) for i in range(count)]
    area_left, area_right = w * 0.31, w - 40 * k
    fit = 1.0
    for _ in range(20):  # encolhe até o conjunto (com folga para a rotação) caber na área
        widths = [base_size[0] * s * fit for s in scales]
        span = sum(widths) * overlap + widths[0] * (1 - overlap) / 2 + widths[-1] * (1 - overlap) / 2 + 60 * k
        if span <= area_right - area_left and base_size[1] * fit <= h * 0.82:
            break
        fit *= 0.94
    widths = [base_size[0] * s * fit for s in scales]
    centers, x = [], 0.0
    for i, width in enumerate(widths):
        if i:
            x += (widths[i - 1] + width) / 2 * overlap
        centers.append(x)
    offset = (area_left + area_right) / 2 - (centers[0] + centers[-1]) / 2
    order = sorted(range(count), key=lambda i: -abs(i - middle))  # extremos primeiro, meio por último
    slots = []
    for i in order:
        near = abs(i - middle)
        size = (round(base_size[0] * scales[i] * fit), round(base_size[1] * scales[i] * fit))
        spin = (4 + 5 * near) if frame == 'polaroid' else (2 + 3 * near)
        angle = (-1) ** i * spin + jitter()
        slots.append(((centers[i] + offset, h * (0.50 + 0.03 * near)), size, angle, None))
    # rank pela proximidade do centro: meio = 0, depois os vizinhos (esquerda antes da direita)
    ranking = sorted(range(count), key=lambda i: (abs(i - middle), i))
    return [(c, s, a, ranking.index(i)) for (c, s, a, _), i in zip(slots, order)]


def main() -> int:
    if hasattr(sys.stdout, 'reconfigure'):
        sys.stdout.reconfigure(encoding='utf-8', errors='replace')
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('kind', choices=['square', 'banner'])
    parser.add_argument('--icon')
    parser.add_argument('--images', nargs='+', required=True)
    parser.add_argument('--out', required=True)
    parser.add_argument('--size')
    parser.add_argument('--frame', default='auto', choices=['auto', 'polaroid', 'window'])
    parser.add_argument('--colors')
    parser.add_argument('--no-icon', action='store_true')
    parser.add_argument('--seed', type=int, default=7)
    args = parser.parse_args()

    w, h = (int(v) for v in (args.size or ('1080x1080' if args.kind == 'square' else '1920x640')).lower().split('x'))
    images = [parse_image(s) for s in args.images]
    for path, _ in images:
        if not path.is_file():
            sys.exit(f'Imagem não encontrada: {path}')
    icon = Image.open(args.icon).convert('RGBA') if args.icon and not args.no_icon else None
    if args.colors:
        base, *accents = [hex_rgb(c) for c in args.colors.split(',')]
        if len(accents) < 3:
            sys.exit('--colors precisa de 4 cores: base,c1,c2,c3')
        accents = accents[:3]
    elif icon is not None:
        base, accents = auto_palette(icon)
    else:
        base, accents = (30, 20, 40), [(80, 40, 110), (170, 60, 100), (245, 160, 120)]

    frame = args.frame
    if frame == 'auto':
        ratios = []
        for path, _ in images:
            with Image.open(path) as im:
                ratios.append(im.width / im.height)
        frame = 'window' if sum(ratios) / len(ratios) > 1.3 else 'polaroid'

    k = (w / 1080) if args.kind == 'square' else (h / 640)
    cover = background(w, h, base, accents, args.kind)
    ornaments(cover, args.kind, accents[1], k)
    rng = random.Random(args.seed)
    count = 3 if args.kind == 'square' else min(5, max(3, len(images)))
    slots = layout(args.kind, min(count, max(1, len(images))) if len(images) < 3 else count, frame, w, h, rng)
    shadow = mix(base, (0, 0, 0), 0.4)
    for center, (sw, sh), angle, rank in slots:
        path, centering = images[rank % len(images)]
        place(cover, framed(path, centering, sw, sh, frame, k), center, angle, k, shadow)

    if icon is not None:
        size = round(214 * k) if args.kind == 'square' else round(h * 0.36)
        pos = (round(w / 2 - size / 2), round(98 * k)) if args.kind == 'square' else (round(w * 0.17 - size / 2), round(h / 2 - size / 2))
        glyph = icon.resize((size, size), Image.Resampling.LANCZOS)
        halo = Image.new('L', cover.size)
        halo.paste(glyph.getchannel('A'), (pos[0], pos[1] + round(10 * k)))
        halo = halo.filter(ImageFilter.GaussianBlur(18 * k)).point(lambda a: round(.45 * a))
        tint = Image.new('RGBA', cover.size, shadow + (255,))
        tint.putalpha(halo)
        cover.alpha_composite(tint)
        cover.alpha_composite(glyph, pos)

    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    cover.convert('RGB').save(out, optimize=True)
    print(f'{out}: {w}x{h}, frame={frame}, {len(slots)} imagem(ns), paleta base={base} destaques={accents}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
