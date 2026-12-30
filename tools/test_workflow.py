import json
import unittest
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

    @unittest.skipUnless(REFERENCE.exists(), '本機未保留參照場次')
    def test_reference(self):
        original = json.loads(REFERENCE.read_text(encoding='utf8'))
        data = deepcopy(original)
        self.assertEqual(analyze(data, 540), 4475)
        hits = [h for row in data['rows'] for h in row['shots']]
        self.assertEqual(len(hits), 157)
        self.assertEqual(sum(h['type']=='殺球' for h in hits), 20)
        self.assertEqual(sum('ms' in h for h in hits), 11)
        for a,b in zip(original['rows'],data['rows'],strict=True):
            self.assertEqual(a['cutFrame'], b['cutFrame'])
            for x,y in zip(a['shots'],b['shots'],strict=True):
                for key in ('speed','drag','errorPx','ms','review'):
                    self.assertEqual(x.get(key), y.get(key), (x['time'],key))
