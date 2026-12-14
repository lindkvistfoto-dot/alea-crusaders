import unittest
from step27 import correlate, stats


class TestMovementProbe(unittest.TestCase):
    def setUp(self):
        self.events = [dict(step=i, warmup=False, transactionMs=t, requestMs=400,
                            dbToCueMs=80, lastMs=310 if i else 180)
                       for i,t in enumerate([1000,3000])]
        self.windows = [dict(start=900, end=5000, samples=400, gap=12,
                             counters=[[900,90,600,0,0],[1200,91,680,0,0],[3500,92,765,2,0]],
                             moves=[[3010,3001,'example',30,'Lock','transactionid',1,3],
                                    [3040,3001,'example',30,None,None,0,1]])]

    def test_rounding_and_unseen_move(self):
        r=correlate(self.events,self.windows)
        self.assertEqual(r['late']['blocked'],1)
        self.assertEqual(r['within']['sampled'],0)
        self.assertEqual(r['all']['sql'],stats([80,85]))
        self.assertNotIn('example',str(r))

    def test_reject_ambiguous_intervals(self):
        self.windows[0]['moves'].append([3020,3000,'another',12,None,None,0,2])
        self.windows[0]['counters'][-1][1]+=1
        r=correlate(self.events,self.windows)
        self.assertEqual(r['late']['sampled'],0)
        self.assertEqual(r['late']['sql']['n'],0)

    def test_counter_reset_and_missing_times(self):
        self.windows[0]['counters'][-1][2]=5
        self.assertEqual(correlate(self.events,self.windows)['late']['sql']['n'],0)
        self.events[0]['transactionMs']=None
        with self.assertRaises(ValueError):
            correlate(self.events,self.windows)

    def test_percentile_and_warmup(self):
        self.assertEqual(stats(range(1,21))['p95'],19)
        self.events[0]['warmup']=True
        self.assertEqual(correlate(self.events,self.windows)['all']['n'],1)


if __name__ == '__main__':
    unittest.main()
