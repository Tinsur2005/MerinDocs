import { Router } from 'express';
import { getDocStats, getVisitTotal, reportVisit } from '../services/stats.js';

/**
 * 站点统计接口：文档篇数、正文字数、累计访问人次。
 * 上报接口带计数副作用，所以用 POST，避免被预取或缓存命中。
 */
const router = Router();

router.get('/stats', async (req, res) => {
  try {
    const [docs, visits] = await Promise.all([getDocStats(), getVisitTotal()]);
    res.set('Cache-Control', 'no-store');
    res.json({ ...docs, visits });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/stats/visit', async (req, res) => {
  try {
    const [docs, visits] = await Promise.all([
      getDocStats(),
      reportVisit(req.ip, req.get('user-agent') || ''),
    ]);
    res.set('Cache-Control', 'no-store');
    res.json({ ...docs, visits });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

export default router;
