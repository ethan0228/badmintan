"""Local RALLY LAB evidence collection, validation and video rendering."""
import argparse
import json
from pathlib import Path
import subprocess as sp
import tempfile
from measure import EVENTS, frame, analyze, write_csv
from publication import prepare, record_render

NODE = ['node', str(Path(__file__).with_name('overlay.cjs'))]
FF = ['ffmpeg', '-nostdin', '-v', 'error', '-n']


def probe(path):
    raw = sp.check_output(['ffprobe', '-v', 'error', '-show_streams', '-show_format',
                           '-of', 'json', str(path)])
    info = json.loads(raw)
    video = next(s for s in info['streams'] if s['codec_type'] == 'video')
    w, h = video['width'], video['height']
    if any(s.get('rotation', 0) % 180 for s in video.get('side_data_list', [])):
        w, h = h, w
    return dict(duration=float(video.get('duration', info['format']['duration'])),
                height=round(960*h/w), rate=video['avg_frame_rate'],
                created=info['format'].get('tags', {}).get('creation_time'),
                frames=int(video.get('nb_frames', 0)),
                audio=any(s['codec_type'] == 'audio' for s in info['streams']))


def render(src, info, data, out, count):
    height = info['height']
    size = f'1280:{2*round(height*2/3)}'
    ranges = [(frame(r['start']), frame(r['end'])) for r in data['rows']]
    select = '+'.join(f'between(n,{a},{b-1})' for a,b in ranges)
    vf = f"fps=30:start_time=0,select='{select}',setpts=N/(30*TB),scale={size},setsar=1"
    with tempfile.TemporaryDirectory(dir=out) as tmp:
        base = str(Path(tmp)/'base.mp4')
        # Use the same half-open frame ranges for both streams, 1600 samples per frame.
        inputs = FF + ['-t', str(ranges[-1][1]/30 + .2), '-i', str(src)]
        sp.run(inputs + ['-an','-vf',vf,'-c:v','libx264','-preset','ultrafast',
                         '-crf','12','-pix_fmt','yuv420p',base], check=True)
        if probe(base)['frames'] != count:
            raise ValueError('原片可用影格與回合邊界不符')
        audio = []
        if info['audio']:
            pcm = Path(tmp)/'cut.raw'
            raw = Path(tmp)/'source.raw'
            sp.run(inputs + ['-vn','-af','aresample=48000:async=1:first_pts=0',
                             '-ac','2','-f','s16le',str(raw)], check=True)
            with raw.open('rb') as source, pcm.open('wb') as cut:
                for a,b in ranges:
                    source.seek(a*6400)
                    length = (b-a)*6400
                    cut.write(source.read(length).ljust(length, b'\0'))
            audio = ['-f','s16le','-ar','48000','-ac','2','-i',str(pcm),'-map','2:a',
                     '-c:a','aac','-b:a','160k']
        for mode in ('LIVE', 'LAB'):
            dest = out / (mode + '.mp4')
            cmd = NODE + [mode, str(out/'RallyLab.json'), str(info['duration']), str(height)]
            with sp.Popen(cmd, stdout=sp.PIPE) as pipe:
                try:
                    sp.run(FF + ['-i',base,'-f','rawvideo','-pixel_format','rgba','-s',f'960x{height}',
                                '-r','30','-i','pipe:0', *audio, '-filter_complex',
                                f'[1:v]scale={size}[fg];[0:v][fg]overlay=shortest=1[out]',
                                '-map','[out]','-map_metadata','-1','-map_chapters','-1','-c:v','libx264','-crf','19','-preset','veryfast',
                                '-pix_fmt','yuv420p','-movflags','+faststart',str(dest)],
                           stdin=pipe.stdout, check=True)
                finally:
                    pipe.stdout.close()
                if pipe.wait():
                    raise ValueError(f'{mode} 特效產生失敗')
            meta = probe(dest)
            if (meta['frames'] != count or meta['audio'] != info['audio'] or
                    abs(meta['duration'] - count/30) > .034):
                raise ValueError(f'{mode} 成片驗證失敗')


def finish(src, info, draft, out, no_video):
    data = json.loads(draft.read_text(encoding='utf-8-sig'))
    total = analyze(data, info['height'])
    with tempfile.TemporaryDirectory(dir=out.parent) as tmp:
        stage = Path(tmp) / 'output'
        stage.mkdir()
        path = stage / 'RallyLab.json'
        path.write_text(json.dumps(data, ensure_ascii=False, indent=1, allow_nan=False), encoding='utf8')
        sp.run(NODE + ['check', str(path), str(info['duration'])], check=True)
        write_csv(data, stage/'Shots.csv')
        if not no_video:
            render(src, info, data, stage, total)
            record_render(stage)
        stage.rename(out)
    hits = [h for r in data['rows'] for h in r['shots']]
    rows = data['rows']
    calls = sum(r.get('scoreCall') is not None for r in rows)
    shift = sum(r.get('scoreCorrection', 0) for r in rows)
    a = sum(r.get('winner') == 'A' for r in rows) + shift
    b = sum(r.get('winner') == 'B' for r in rows) - shift
    print(f'現場報分核對 {calls} 處，比分 {a}–{b}，得分待確認 {len(rows)-a-b} 球。')
    if not calls:
        print('未提供可核對的現場報分。請在 review 記錄原因與其他比分依據。')
    print('，'.join(f"{kind} {sum(r['kind']==kind for r in data['rows'])}" for kind in EVENTS)
          + f"（其中 {sum(r['check'] for r in data['rows'])} 回合待複核）")
    print(f"{len(data['rows'])} 回合，{len(hits)} 拍，{sum('speed' in h for h in hits)} 拍有估速，"
          f"{sum(h['type']=='殺球' for h in hits)} 殺球，{sum('ms' in h for h in hits)} 接殺，"
          f"{sum(bool(h.get('review')) for h in hits)} 拍待複核，{total} 格。輸出至 {out}")


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    commands = cli.add_subparsers(dest='action', required=True)
    commands.add_parser('test')
    publish = commands.add_parser('prepare-publication', help='整理已驗收的公開檔案，不會連線或推送')
    publish.add_argument('folder', type=Path)
    for name in ('survey', 'evidence', 'finish'):
        sub = commands.add_parser(name)
        sub.add_argument('video', type=Path)
        if name != 'survey':
            sub.add_argument('draft', type=Path)
        sub.add_argument('out', type=Path)
        if name == 'finish':
            sub.add_argument('--no-video', action='store_true', help='僅供驗證資料時使用')
    args = cli.parse_args()
    if args.action == 'prepare-publication':
        key = prepare(args.folder)
        print(f'已準備 {key} 和 public-matches.json，尚未推送。')
        return
    if args.action == 'test':
        import unittest
        unittest.main(module='test_workflow', argv=['rallylab test'], verbosity=2)
        return
    if args.out.exists():
        cli.error('輸出目錄已存在，請改用新場名或版本，避免覆蓋舊場次')
    info = probe(args.video)
    args.out.parent.mkdir(exist_ok=True, parents=True)
    if args.action == 'finish':
        finish(args.video, info, args.draft, args.out, args.no_video)
    else:
        from evidence import survey, extract
        args.out.mkdir()
        if args.action == 'survey':
            survey(args.video, info, args.out)
        else:
            extract(args.video, info, args.draft, args.out)


if __name__ == '__main__':
    main()
