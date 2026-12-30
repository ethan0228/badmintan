"""Prepare one append-only GitHub Pages match from a verified local render."""
import hashlib
import json
from pathlib import Path
import shutil
import tempfile

ROOT = Path(__file__).resolve().parents[1]
FILES = ('RallyLab.json', 'Shots.csv', 'LIVE.mp4', 'LAB.mp4')


def fingerprint(path):
    if path.is_symlink() or not path.is_file() or not path.stat().st_size:
        raise ValueError(f'檔案遺失、空白或為連結，無法公開 {path.name}')
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def receipt(root, key):
    return root / '.rally-work' / 'renders' / (key + '.json')


def record_render(folder, root=ROOT):
    """Called only by finish after both FFmpeg renders pass frame/stream checks."""
    hashes = {name: fingerprint(folder/name) for name in FILES}
    path = receipt(root, hashes['LAB.mp4'])
    path.parent.mkdir(exist_ok=True, parents=True)
    path.write_text(json.dumps(hashes), encoding='utf8')


def prepare(folder, root=ROOT):
    catalog = root/'public-matches.json'
    ids = json.loads(catalog.read_text(encoding='utf8'))
    if ids != ['IMG_0005'] + [f'match-{n:03d}' for n in range(4, len(ids)+3)]:
        raise ValueError('公開場次清單順序錯誤')
    key = f'match-{len(ids)+3:03d}'
    destination = root/key
    if destination.exists() or destination.is_symlink():
        raise FileExistsError(destination)
    check = receipt(root, fingerprint(folder/'LAB.mp4'))
    if not check.is_file():
        raise ValueError('找不到本機成片驗證紀錄，請先執行完整 finish')
    expected = json.loads(check.read_text(encoding='utf8'))
    if any(fingerprint(root/id_/'RallyLab.json') == expected['RallyLab.json'] for id_ in ids):
        raise ValueError('這份分析已發布')
    with tempfile.TemporaryDirectory(dir=root, prefix='.rally-work-') as tmp:
        stage = Path(tmp)/key
        stage.mkdir()
        for name in FILES:
            source = folder/name
            if source.is_symlink() or not source.is_file():
                raise ValueError(f'只能發布一般檔案 {name}')
            if source.stat().st_size >= 100*1024*1024:
                raise ValueError(f'{name} 過大，請調整編碼後重新製作兩版成片')
            target = stage/name
            shutil.copyfile(source, target)
            if fingerprint(target) != expected[name]:
                raise ValueError(f'{name} 與已驗證的成片或資料不符')
        updated = Path(tmp)/catalog.name
        updated.write_text(json.dumps(ids+[key], indent=2)+'\n', encoding='utf8')
        stage.rename(destination)
        updated.replace(catalog)
    return key
