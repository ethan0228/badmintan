"""RALLY LAB 2.0, 30 fps analysis clock. Input times are on the uncut video."""
import csv
import math
import numpy as np
from scipy.optimize import least_squares

METHOD = ('球場線與擊球深度校正，取離拍後 4–10 格球心，扣除垂直加速度近似項後'
          '擬合二次阻力曲線。單機位僅推估影像平面離拍初速，未校正景深。'
          '接殺間隔包含球飛行及回拍時間，非生理反應。')


def frame(t):
    return math.floor(t * 30 + 0.5)


def fit(points, contact, scale):
    """Fit s(t) = offset + log(1 + k*v*t) / k with a soft prior on k."""
    if len(points) < 4 or points[0][0] - contact > 4.1 or not scale:
        return None
    pts = np.array(points, float)
    t = (pts[:, 0] - contact) / 30
    xy = pts[:, 1:] / scale
    xy[:, 1] -= 4.2 * t**2
    direction = xy[-1] - xy[0]
    dist = np.linalg.norm(direction)
    if dist < .185:
        return None
    displacement = (xy - xy[0]) @ direction / dist

    def residual(params):
        start, v, k = params
        delta = start + np.log1p(k * v * t) / k - displacement
        return np.r_[delta * scale, (k - .202) / .022 * 2.5]

    result = least_squares(residual, [0, min(110, dist / (t[-1] - t[0])), .202],
                           bounds=([-6, 0, .12], [2, 110, .32]), loss='soft_l1', f_scale=3)
    offset, v, k = result.x
    error = float(np.mean(result.fun[:-1]**2)**.5)
    if not result.success or error > 5 or v > 100 or -offset * scale > 220 or round(v*3.6) <= 0:
        return None
    return dict(speed=round(v*3.6), errorPx=round(error, 2),
                drag=round(float(k), 4), speedMethod='drag-fit')


def measure(hit, stop, prev, names, height):
    for key in ('speed', 'speedMethod', 'speedWindow', 'errorPx', 'drag', 'ms'):
        hit.pop(key, None)
    if hit['type'] == '接殺':
        if not (prev and prev['type'] == '殺球' and
                names.index(prev['player']) // 2 != names.index(hit['player']) // 2):
            raise ValueError('接殺前一拍必須是對手殺球')
        hit['ms'] = 10 * round(round((hit['time'] - prev['time']) * 1000) / 10)
    pts = hit.get('samples', [])
    # Restore hundredths of a frame from the four-decimal JSON time.
    start = round(30 * hit['time'], 2)
    scale = hit.get('scale')
    if scale is not None and (not math.isfinite(scale) or scale <= 0):
        raise ValueError('scale 必須為正數')
    for i, (f, x, y) in enumerate(pts):
        if not (type(f) is int and start < f <= start + 10.002 and f < 30 * stop
                and 0 <= x < 960 and 0 <= y < height):
            raise ValueError('球心超出初段影格或畫面')
        if i and (not 1 <= f - pts[i-1][0] <= 2 or
                  (x - pts[i-1][1]) * (pts[1][1] - pts[0][1]) <= 0):
            raise ValueError('球心順序、方向或間隔異常，請拆段重查')
    result = fit(pts, start, scale)
    if not result:
        hit['review'] = hit.get('review') or '缺乏比例、初段取樣不足或軌跡擬合不穩定'
        return
    hit.update(result)
    if (hit['errorPx'] > 3 or len(pts) < 5 or hit['drag'] >= .315 or hit['speed'] > 190):
        hit['review'] = hit.get('review') or '取樣、角度或觸球點敏感，請複核'


EVENTS = ('有效進攻', '防守反擊', '發球失誤', '非受迫性失誤', '主動失誤', '末拍待核')


def check_event(row, names, i):
    kind, player, key = row.get('kind'), row.get('player'), row.get('keyShot')
    shots, winner = row['shots'], row.get('winner')
    if kind not in EVENTS or not isinstance(row.get('reason'), str) or not row['reason'].strip():
        raise ValueError(f'回合 {i} 請逐球分類並記錄判讀依據')
    reviewed = row.get('reviewed') is True
    if type(row.get('check')) is not bool or (not row['check'] and
            (kind == '末拍待核' or not winner or
             (kind in ('非受迫性失誤', '主動失誤') and not reviewed))):
        raise ValueError(f'回合 {i} 請核對待複核標記')
    if kind == '末拍待核':
        if player != '' or key is not None:
            raise ValueError(f'回合 {i} 末拍待核不能歸責')
        return
    # A human may identify an off-camera player without a measurable contact.
    unseen = reviewed and key is None and kind != '發球失誤'
    if player not in names or (not unseen and
            (type(key) is not int or not 1 <= key <= len(shots) or shots[key-1]['player'] != player)):
        raise ValueError(f'回合 {i} 關鍵拍序與球員不符')
    if kind == '發球失誤' and (key != 1 or len(shots) != 1):
        raise ValueError(f'回合 {i} 發球失誤須確認未形成來回')
    if not unseen and kind in ('非受迫性失誤', '主動失誤') and (key == 1 or key != len(shots)):
        raise ValueError(f'回合 {i} 請核對失誤末拍')
    team = 'A' if names.index(player) < 2 else 'B'
    if winner and (team == winner) != (kind in ('有效進攻', '防守反擊')):
        raise ValueError(f'回合 {i} 分類與得分隊矛盾')


def analyze(data, height):
    names = data['players']
    if data.get('fps') != 30 or data.get('version') != 2 or not data.get('rows'):
        raise ValueError('標準流程需要 v2、30 fps 分析時間軸與回合')
    if set(data.get('profiles', {})) != set(names):
        raise ValueError('請補齊四人復盤')
    data.update(method=METHOD, workflow='RALLY LAB 2.0', sampleWidth=960, sampleHeight=height)
    data.pop('speedCalibration', None)
    data['complete'] = data.get('complete') is True and all(r.get('winner') for r in data['rows'])
    total = 0
    points = [0, 0]
    for i, row in enumerate(data['rows'], 1):
        shots = row.get('shots', [])
        if not (shots and shots[0]['type'] == '發球' and shots[0]['player'] == row.get('server')
                and abs(shots[0]['time'] - row['start']) < .002 and frame(row['end']) > frame(row['start'])):
            raise ValueError(f'回合 {i} 請核對發球者、首拍與剪輯邊界')
        if not (row.get('headline') and row.get('note') and row.get('kind')):
            raise ValueError(f'回合 {i} 缺少分類、標題或戰術字幕')
        check_event(row, names, i)
        call = row.get('scoreCall')
        shift = row.get('scoreCorrection', 0)
        if call is not None and not isinstance(call, dict):
            raise ValueError(f'回合 {i} 現場報分格式錯誤')
        if type(shift) is not int or abs(shift) > 1 or (shift and not call):
            raise ValueError(f'回合 {i} 比分校準缺少報分或超出一分')
        points[0] += shift
        points[1] -= shift
        if min(points) < 0 or (call is not None and call.get('before') != points):
            raise ValueError(f'回合 {i} 發球前累計 {points} 與現場報分不符，請回看原片')
        if row.get('winner'):
            points['AB'.index(row['winner'])] += 1
        if not (row.get('ball') and any(row.get('tracks', {}).values())) and not row.get('trackingReview'):
            raise ValueError(f'回合 {i} 需補球路和腳下軌跡，無法辨識時填 trackingReview 說明')
        row['cutFrame'] = total
        total += frame(row['end']) - frame(row['start'])
        for j, hit in enumerate(shots):
            stop = shots[j+1]['time'] if j+1 < len(shots) else row['end']
            try:
                if hit['time'] >= stop or (j and hit['type'] == '發球'):
                    raise ValueError('擊球順序錯誤')
                measure(hit, stop, shots[j-1] if j else None, names, height)
            except ValueError as exc:
                raise ValueError(f'回合 {i} 第 {j+1} 拍 {exc}') from exc
    return total


def write_csv(data, path):
    with path.open('w', encoding='utf-8-sig', newline='') as stream:
        w = csv.writer(stream)
        w.writerow(['回合','拍序','球員','球種','推估離拍初速(km/h)','接殺間隔(ms)','原片秒','成片秒',
                    '比例(px/m)','阻力係數(1/m)','擬合誤差(px)','取樣格數',
                    f"球心(960×{data['sampleHeight']}，影格/x/y)",'備註'])
        for i, row in enumerate(data['rows'], 1):
            for j, h in enumerate(row['shots'], 1):
                pts = h.get('samples', [])
                cut = row['cutFrame']/30 + max(0, h['time'] - frame(row['start'])/30)
                w.writerow([i,j,h['player'],h['type'],h.get('speed'),h.get('ms'),h['time'],round(cut,3),
                            h.get('scale'),h.get('drag'),h.get('errorPx'),len(pts),
                            ' | '.join('/'.join(map(str, z)) for z in pts),h.get('review')])
