"""Generate candidates for visual review. Never assume a peak/track is a hit."""
import subprocess as sp
import math
import json
from collections import deque
import cv2 as cv
import numpy as np
from scipy.ndimage import maximum_filter1d
from measure import frame

cv.setNumThreads(1)


def frames(video, width, height, filters):
    cmd = ['ffmpeg','-nostdin','-v','error','-i',str(video),'-an','-vf',
           f'{filters},scale={width}:{height}', '-fps_mode','passthrough',
           '-pix_fmt','bgr24','-f','rawvideo','pipe:1']
    with sp.Popen(cmd, stdout=sp.PIPE) as process:
        while buf := process.stdout.read(width*height*3):
            yield np.frombuffer(buf, np.uint8).reshape(height, width, 3)
        if process.wait():
            raise ValueError('影格解碼失敗')


def write_image(path, image):
    if not cv.imwrite(str(path), image):
        raise OSError(path)


def survey(video, info, out):
    (out/'source.json').write_text(json.dumps(info, indent=2))
    if info['audio']:
        buf = sp.check_output(['ffmpeg','-nostdin','-v','error','-i',str(video),'-vn',
                               '-af','aresample=16000:async=1:first_pts=0',
                               '-ac','1','-f','s16le','pipe:1'])
        pcm = np.frombuffer(buf, '<i2')
        windows = pcm[:len(pcm)//160*160].reshape(-1,160)
        if len(windows):
            power = np.abs(np.fft.rfft(windows*np.hanning(160)))[:,15:75].mean(1)
            prev = np.median([np.roll(power,i) for i in range(2,11)], axis=0)
            score = np.minimum(power/np.maximum(1,prev),20)*power**.55
            peaks = np.where((score == maximum_filter1d(score,31)) &
                             (score > np.percentile(score,98.9)))[0]
            np.savetxt(out/'audio.csv', np.c_[peaks/100,score[peaks]], delimiter=',',
                       header='seconds,strength', comments='', fmt='%.2f')
    w, h = 320, round(info['height']/3)
    sheet = None
    for i, image in enumerate(frames(video,w,h,'fps=30:start_time=0,select=not(mod(n\\,15))')):
        if i % 24 == 0:
            sheet = np.zeros((6*h,4*w,3), np.uint8)
        y, x = i%24//4*h, i%4*w
        sheet[y:y+h,x:x+w] = image
        cv.putText(sheet, f'{i/2:.1f}s', (x+3,y+18), cv.FONT_HERSHEY_SIMPLEX,.54,(0,255,255),2)
        if i % 24 == 23:
            write_image(out/f'{i//24*12:05d}.jpg', sheet)
    if sheet is not None and i % 24 != 23:
        write_image(out/f'{i//24*12:05d}.jpg', sheet)


def detect(before, image, after):
    """Bright moving blobs, filtered for the 960 px working width."""
    diff = cv.subtract(image, cv.max(before, after))
    mask = cv.threshold(diff, 15, 255, cv.THRESH_BINARY)[1]
    contours, _ = cv.findContours(mask, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE)
    points = []
    for contour in contours:
        x, y, w, h = cv.boundingRect(contour)
        if w*h < 5 or w > 58 or h > 28:
            continue
        patch = diff[y:y+h,x:x+w]
        if patch.max() < 22 or image[y:y+h,x:x+w].max() < 84:
            continue
        moments = cv.moments(patch)
        if moments['m00']:
            u = x + round(moments['m10']/moments['m00'])
            v = y + round(moments['m01']/moments['m00'])
            points.append((u, v, int(patch.max())))
    return sorted(points, key=lambda p: -p[2])[:55]


def extend(track, points):
    while len(track) < 60:
        f, x, y = track[-1]
        prev, u, v = track[-2]
        dx, dy = (x-u)/(f-prev), (y-v)/(f-prev)
        if abs(dx) < 3 or f >= len(points)-2:
            break
        speed = math.hypot(dx, dy)
        match = None
        for step in (1, 2):
            drag = 1/(1 + .0025*speed*(f-prev+step)/2)
            tx = x + dx*drag*step
            ty = y + dy*drag*step + .76*step*(f-prev+step)/2
            best = max(5.3, speed*.19)*step
            for a,b,_ in points[f+step]:
                if (a-x)*dx <= 0 or abs(a-tx) > best or abs(b-ty) > best:
                    continue
                distance = math.hypot(a-tx, b-ty)
                if distance < best:
                    best, match = distance, (f+step, a, b)
            if match:
                break
        if not match:
            break
        track.append(match)


def find(points):
    tracks = []
    for f in range(1, len(points)-4):
        for x,y,_ in points[f]:
            for u,v,_ in points[f+1]:
                if not 5 <= abs(u-x) < 165 or abs(v-y) > 90:
                    continue
                track = [(f,x,y),(f+1,u,v)]
                extend(track, points)
                if len(track) >= 4 and abs(track[-1][1]-x) >= 58:
                    tracks.append(track)
    keep, taken = [], set()
    for track in sorted(tracks, key=lambda a: len(a)+abs(a[-1][1]-a[0][1])/500, reverse=True):
        if len(set(track) & taken) <= 1:
            taken.update(track)
            keep.append(track)
    return sorted(keep)


def positions(paths, calibration):
    """Optional side-view hints. Recalibrate torso bands and colours per camera."""
    files = sorted(paths)
    sample = files[::max(1,len(files)//30)]
    bg = np.median([cv.imread(str(p)) for p in sample], axis=0)
    result = {name: [] for name in calibration['shirts']}
    top, bottom = calibration['torso']
    low, high = calibration['feet']
    for path in files[::3]:
        image = cv.imread(str(path))
        moving = np.max(abs(image-bg), axis=2) > 30
        rgb = image[:,:,::-1]
        shoes = cv.inRange(rgb[low:high], *map(tuple, calibration['shoes']))
        y, x = np.where((shoes > 0) & moving[low:high])
        guesses = {}
        for name, bounds in calibration['shirts'].items():
            mask = cv.inRange(rgb[top:bottom], *map(tuple,bounds))
            hist = np.convolve(((mask > 0) & moving[top:bottom]).sum(0), np.ones(36), 'same')
            centre = int(hist.argmax())
            near = abs(x-centre) < 46
            if hist[centre] >= 160 and near.sum() >= 36:
                guesses[name] = (np.median(x[near]), low+np.percentile(y[near],90))
        for name, (u,v) in guesses.items():
            if any(abs(other[0]-u)<40 for key,other in guesses.items() if key != name):
                continue
            result[name].append([round(int(path.stem)/30,4), round(float(u)/960,5),
                                 round(float(v)/image.shape[0],5)])
    return result


def extract(video, info, draft, out):
    draft_data = json.loads(draft.read_text(encoding='utf-8-sig'))
    rows = draft_data['rows']
    if not rows:
        raise ValueError('缺少回合範圍')
    ranges = []
    for row in rows:
        if not 0 <= row['start'] < row['end'] <= info['duration']:
            raise ValueError('請核對原片秒數')
        ranges.append((max(0, frame(row['start'])-15),
                       min(frame(info['duration']),frame(row['end'])+15)))
    # Merge overlapping review margins before decoding so each frame is read once.
    spans = []
    for a,b in sorted(ranges):
        if spans and a <= spans[-1][1]:
            spans[-1][1] = max(spans[-1][1],b)
        else:
            spans.append([a,b])
    expr = '+'.join(f'between(n,{a},{b-1})' for a,b in spans)
    filters = f"fps=30:start_time=0,trim=end_frame={spans[-1][1]},select='{expr}'"
    stream = frames(video,960,info['height'],filters)
    for a,b in spans:
        history = deque(maxlen=3)
        pts = [[]]
        for f in range(a,b):
            im = next(stream)
            write_image(out/f'{f:07d}.png', im)
            history.append(cv.cvtColor(im,cv.COLOR_BGR2GRAY))
            if len(history) == 3:
                pts.append(detect(*history))
        pts.append([])
        for i,(lo,hi) in enumerate(ranges,1):
            if a <= lo and hi <= b:
                candidates = find(pts[lo-a:hi-a])
                absolute = [[[f+lo,x,y] for f,x,y in traj] for traj in candidates]
                (out/f'rally-{i:03d}.json').write_text(json.dumps(absolute))
    if next(stream, None) is not None:
        raise ValueError('影格範圍不符')
    if draft_data.get('calibration'):
        tracks = positions(out.glob('*.png'), draft_data['calibration'])
        (out/'feet.json').write_text(json.dumps(tracks, ensure_ascii=False), encoding='utf8')
