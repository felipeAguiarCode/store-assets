#!/usr/bin/env python3
"""Ferramentas de vídeo da .store (ffmpeg/ffprobe). Nunca adiciona cartelas, legendas ou texto.

Subcomandos:
  encode QUADROS SAIDA.mp4 [--select SPEC] [--fps-in N] [--size 1920x1080] [--crf 18] [--hold-end 1.0]
      Junta os JPEGs gravados (capture_*.mjs --record) num MP4 H.264 High, yuv420p, 30 fps, +faststart,
      sem áudio. Usa o tempo REAL de cada quadro (frames.json) salvo com --fps-in.
      SPEC escolhe e ordena quadros: "0-82,87-93,101*6,104-160"  (a-b = intervalo inclusivo,
      n*k = segura o quadro n por k quadros). Corta trechos mortos e segura momentos-chave.
  trim ENTRADA SAIDA.mp4 --start S [--end E | --duration D]
      Corta um MP4 existente (reencoda com os mesmos parâmetros).
  cuts ENTRADA [--threshold 0.23]
      Lista os tempos de mudança de cena, para achar pontos de corte.
  preview ENTRADA SAIDA.webp [--fps 2] [--width 896] [--segments "1.6-6.3,15.3-17.8"] [--quality 77]
      Prévia animada (WebP em loop) para README e páginas, opcionalmente só com os melhores trechos.
  check ENTRADA
      Resumo do ffprobe + decodificação completa. Sai com 1 se houver erro.
"""
from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path


def need(tool: str) -> str:
    path = shutil.which(tool)
    if not path:
        sys.exit(f'{tool} não encontrado no PATH (instale o ffmpeg: winget install Gyan.FFmpeg | brew install ffmpeg | apt install ffmpeg)')
    return path


def run(cmd: list[str]) -> subprocess.CompletedProcess:
    result = subprocess.run(cmd, capture_output=True, text=True, encoding='utf-8', errors='replace')
    if result.returncode != 0:
        sys.exit(f'Falhou: {" ".join(cmd[:6])} ...\n{result.stderr[-1500:]}')
    return result


def parse_select(spec: str, total: int) -> list[int]:
    indices: list[int] = []
    for part in (p.strip() for p in spec.split(',') if p.strip()):
        if '*' in part:
            n, k = part.split('*')
            indices += [int(n)] * int(k)
        elif '-' in part:
            a, b = part.split('-')
            indices += list(range(int(a), int(b) + 1))
        else:
            indices.append(int(part))
    bad = [i for i in indices if not 0 <= i < total]
    if bad:
        sys.exit(f'Índices fora do intervalo 0..{total - 1}: {bad[:10]}')
    return indices


H264 = ['-c:v', 'libx264', '-preset', 'medium', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an']


def encode(args) -> None:
    ffmpeg = need('ffmpeg')
    folder = Path(args.frames)
    files = sorted(folder.glob('*.jpg')) or sorted(folder.glob('*.png'))
    if not files:
        sys.exit(f'Nenhum quadro em {folder}')
    timing = None
    meta = folder / 'frames.json'
    if meta.is_file() and not args.fps_in:
        data = json.loads(meta.read_text(encoding='utf-8'))
        stamps = [f['t'] for f in data['frames']]
        timing = [(stamps[i + 1] if i + 1 < len(stamps) else data['duration']) - stamps[i] for i in range(len(stamps))]
    fps_in = args.fps_in or (len(files) / sum(timing) if timing else 10)
    indices = parse_select(args.select, len(files)) if args.select else list(range(len(files)))
    if args.hold_end:
        indices += [indices[-1]] * max(1, round(args.hold_end * fps_in))
    lines = ['ffconcat version 1.0']
    previous = None
    total = 0.0
    for index in indices:
        held = index == previous
        duration = 1 / fps_in if held or timing is None else max(0.02, min(timing[index], 0.5))
        total += duration
        lines += [f"file '{files[index].resolve().as_posix()}'", f'duration {duration:.6f}']
        previous = index
    lines.append(f"file '{files[indices[-1]].resolve().as_posix()}'")
    w, h = args.size.lower().split('x')
    out = Path(args.output)
    out.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        listing = Path(tmp) / 'list.ffconcat'
        listing.write_text('\n'.join(lines) + '\n', encoding='utf-8')
        run([ffmpeg, '-hide_banner', '-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', str(listing),
             '-vf', f'fps=30,scale={w}:{h}:flags=lanczos:in_range=full:out_range=tv,format=yuv420p,setsar=1',
             '-crf', str(args.crf), *H264, str(out)])
    print(f'{out}: {len(indices)} quadros ({len(files)} gravados, ~{fps_in:.1f} fps reais), ~{total:.1f} s')
    check_file(out)


def trim(args) -> None:
    ffmpeg = need('ffmpeg')
    cmd = [ffmpeg, '-hide_banner', '-loglevel', 'error', '-y', '-ss', str(args.start), '-i', args.input]
    if args.end is not None:
        cmd += ['-t', str(args.end - args.start)]
    elif args.duration is not None:
        cmd += ['-t', str(args.duration)]
    run(cmd + ['-crf', str(args.crf), *H264, args.output])
    check_file(Path(args.output))


def cuts(args) -> None:
    ffmpeg = need('ffmpeg')
    result = subprocess.run([ffmpeg, '-hide_banner', '-i', args.input, '-vf', f"select='gt(scene,{args.threshold})',showinfo",
                             '-an', '-f', 'null', '-'], capture_output=True, text=True, encoding='utf-8', errors='replace')
    times = [line.split('pts_time:')[1].split()[0] for line in result.stderr.splitlines() if 'pts_time:' in line]
    print('Mudanças de cena (s):', ', '.join(f'{float(t):.2f}' for t in times) or 'nenhuma')


def preview(args) -> None:
    ffmpeg = need('ffmpeg')
    chain = f'fps={args.fps},scale={args.width}:-2:flags=lanczos'
    if args.segments:
        parts = [tuple(map(float, s.split('-'))) for s in args.segments.split(',')]
        trims = ''.join(f'[0:v]trim=start={a}:end={b},setpts=PTS-STARTPTS[s{i}];' for i, (a, b) in enumerate(parts))
        graph = trims + ''.join(f'[s{i}]' for i in range(len(parts))) + f'concat=n={len(parts)}:v=1:a=0,{chain}[v]'
        cmd = [ffmpeg, '-hide_banner', '-loglevel', 'error', '-y', '-i', args.input, '-filter_complex', graph, '-map', '[v]']
    else:
        cmd = [ffmpeg, '-hide_banner', '-loglevel', 'error', '-y', '-i', args.input, '-vf', chain]
    Path(args.output).parent.mkdir(parents=True, exist_ok=True)
    run(cmd + ['-c:v', 'libwebp_anim', '-quality', str(args.quality), '-compression_level', '5', '-loop', '0', '-an', args.output])
    try:
        from PIL import Image
        with Image.open(args.output) as im:
            frames = getattr(im, 'n_frames', 1)
            for i in range(frames):
                im.seek(i)
                im.load()
            print(f'{args.output}: {im.size[0]}x{im.size[1]}, {frames} quadros, animado={frames > 1}')
    except ImportError:
        print(f'{args.output} gerado (Pillow ausente; não verificado)')


def check_file(path: Path) -> bool:
    ffprobe, ffmpeg = need('ffprobe'), need('ffmpeg')
    probe = run([ffprobe, '-v', 'error', '-show_entries', 'stream=codec_type,codec_name,profile,width,height,pix_fmt,avg_frame_rate:format=duration,size',
                 '-of', 'json', str(path)])
    info = json.loads(probe.stdout)
    video = next((s for s in info['streams'] if s.get('codec_type') == 'video'), {})
    audio = any(s.get('codec_type') == 'audio' for s in info['streams'])
    decode = subprocess.run([ffmpeg, '-hide_banner', '-v', 'error', '-xerror', '-i', str(path), '-map', '0:v:0', '-f', 'null', '-'],
                            capture_output=True, text=True, encoding='utf-8', errors='replace')
    ok = decode.returncode == 0 and not decode.stderr.strip()
    print(f"{path}: {video.get('codec_name')} {video.get('profile')} {video.get('width')}x{video.get('height')} "
          f"{video.get('pix_fmt')} {video.get('avg_frame_rate')} fps, {float(info['format'].get('duration', 0)):.1f} s, "
          f"{int(info['format'].get('size', 0)) / 1e6:.1f} MB, áudio={'sim' if audio else 'não'}, decodificação={'OK' if ok else 'ERRO'}")
    if not ok:
        print(decode.stderr[-800:])
    return ok


def main() -> int:
    if hasattr(sys.stdout, 'reconfigure'):
        sys.stdout.reconfigure(encoding='utf-8', errors='replace')
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest='command', required=True)
    p = sub.add_parser('encode'); p.add_argument('frames'); p.add_argument('output')
    p.add_argument('--select'); p.add_argument('--fps-in', type=float); p.add_argument('--size', default='1920x1080')
    p.add_argument('--crf', type=int, default=18); p.add_argument('--hold-end', type=float, default=1.0)
    p.set_defaults(func=encode)
    p = sub.add_parser('trim'); p.add_argument('input'); p.add_argument('output')
    p.add_argument('--start', type=float, default=0.0); p.add_argument('--end', type=float); p.add_argument('--duration', type=float)
    p.add_argument('--crf', type=int, default=17); p.set_defaults(func=trim)
    p = sub.add_parser('cuts'); p.add_argument('input'); p.add_argument('--threshold', type=float, default=0.23); p.set_defaults(func=cuts)
    p = sub.add_parser('preview'); p.add_argument('input'); p.add_argument('output')
    p.add_argument('--fps', type=float, default=2); p.add_argument('--width', type=int, default=896)
    p.add_argument('--segments'); p.add_argument('--quality', type=int, default=77); p.set_defaults(func=preview)
    p = sub.add_parser('check'); p.add_argument('input')
    p.set_defaults(func=lambda a: sys.exit(0 if check_file(Path(a.input)) else 1))
    args = parser.parse_args()
    args.func(args)
    return 0


if __name__ == '__main__':
    sys.exit(main())
