import json
import unittest
import tempfile
from publication import FILES, prepare, record_render
from copy import deepcopy
from pathlib import Path
from measure import analyze

ROOT = Path(__file__).resolve().parents[1]
REFERENCE = ROOT / 'IMG_0005' / 'RallyLab.json'


class WorkflowTests(unittest.TestCase):
    def setUp(self):
        self.data = json.loads((ROOT/'RallyLab.json').read_text(encoding='utf8'))
        self.hits = self.data['rows'][0]['shots']

    def test_recalculate(self):
        self.hits[1]['speed'] = 999
        self.hits[2]['ms'] = 99
        self.assertEqual(analyze(self.data, 540), 60)
        self.assertTrue(0 < self.hits[1]['speed'] < 360)
        self.assertEqual(self.hits[2]['ms'], 500)
        self.assertFalse(self.data['complete'])

    def test_missing_evidence(self):
        self.hits[0].pop('scale')
        self.hits[1]['samples'] = self.hits[1]['samples'][:3]
        analyze(self.data, 540)
        for hit in self.hits[:2]:
            self.assertNotIn('speed', hit)
            self.assertTrue(hit['review'])

    def test_same_team(self):
        self.hits[2]['player'] = '丁'
        with self.assertRaisesRegex(ValueError, '對手殺球'):
            analyze(self.data, 540)

    def test_sample_outside_shot(self):
        self.hits[1]['samples'][-1][0] = 46
        with self.assertRaisesRegex(ValueError, '球心超出'):
            analyze(self.data, 540)

    def test_require_event(self):
        for changes, error in [
            (dict(kind='未分類'), '分類'),
            (dict(reason=' '), '依據'),
            (dict(keyShot=1), '關鍵拍序'),
            (dict(winner='A'), '得分隊'),
            (dict(kind='發球失誤'), '發球失誤'),
            (dict(kind='末拍待核'), '不能歸責'),
            (dict(check=False), '待複核'),
            (dict(kind='非受迫性失誤', player='乙', keyShot=3, winner='B', check=False), '待複核'),
            (dict(kind='主動失誤', player='乙', keyShot=3, winner='A'), '得分隊'),
        ]:
            with self.subTest(changes=changes):
                data = deepcopy(self.data)
                data['rows'][0].update(changes)
                with self.assertRaisesRegex(ValueError, error):
                    analyze(data, 540)

    def test_score_calls(self):
        row = self.data['rows'][0]
        row.update(scoreCorrection=1)
        with self.assertRaisesRegex(ValueError, '缺少報分'):
            analyze(self.data, 540)
        row.update(scoreCorrection=0, scoreCall=dict(before=[1, 0], time=0))
        with self.assertRaisesRegex(ValueError, '現場報分不符'):
            analyze(self.data, 540)

    def test_unseen_finish(self):
        self.data['rows'][0].update(kind='末拍待核', keyShot=None, player='', reason='末段出鏡')
        self.assertEqual(analyze(self.data, 540), 60)

    @unittest.skipUnless(REFERENCE.exists(), '本機未保留參照場次')
    def test_reference(self):
        original = json.loads(REFERENCE.read_text(encoding='utf8'))
        data = deepcopy(original)
        self.assertEqual(analyze(data, 540), 4513)
        hits = [h for row in data['rows'] for h in row['shots']]
        self.assertEqual(len(hits), 160)
        self.assertEqual(sum(h['type']=='殺球' for h in hits), 20)
        self.assertEqual(sum('ms' in h for h in hits), 11)
        for a,b in zip(original['rows'],data['rows'],strict=True):
            self.assertEqual(a['cutFrame'], b['cutFrame'])
            for x,y in zip(a['shots'],b['shots'],strict=True):
                for key in ('speed','drag','errorPx','ms','review'):
                    self.assertEqual(x.get(key), y.get(key), (x['time'],key))


class PublicationTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.source = self.root/'private'
        self.source.mkdir()
        for name in (*FILES, 'original.MOV', 'previous.json', 'draft.json', 'raw.mp4'):
            (self.source/name).write_text(name)
        (self.root/'IMG_0005').mkdir()
        (self.root/'IMG_0005/RallyLab.json').write_text('existing')
        self.catalog = self.root/'public-matches.json'
        self.catalog.write_text('["IMG_0005"]')
        record_render(self.source, self.root)

    def test_publish_files_only(self):
        self.assertEqual(prepare(self.source, self.root), 'match-004')
        self.assertEqual(set(p.name for p in (self.root/'match-004').iterdir()), set(FILES))
        self.assertEqual(json.loads(self.catalog.read_text()), ['IMG_0005', 'match-004'])
        with self.assertRaisesRegex(ValueError, '已發布'):
            prepare(self.source, self.root)
        self.assertFalse((self.root/'match-005').exists())

    def test_swapped_video(self):
        (self.source/'LIVE.mp4').write_text('original.MOV')
        with self.assertRaisesRegex(ValueError, '不符'):
            prepare(self.source, self.root)
        self.assertFalse((self.root/'match-004').exists())
        self.assertEqual(json.loads(self.catalog.read_text()), ['IMG_0005'])

    def test_symlink(self):
        (self.source/'LIVE.mp4').unlink()
        (self.source/'LIVE.mp4').symlink_to(self.source/'original.MOV')
        with self.assertRaises(ValueError):
            prepare(self.source, self.root)

    def test_never_overwrite(self):
        (self.root/'match-004').mkdir()
        with self.assertRaises(FileExistsError):
            prepare(self.source, self.root)
