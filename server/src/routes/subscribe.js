import { Router } from 'express';
import {
  getSubscriptionManifest,
  getSubscriptionCatalog,
} from '../services/subscription.js';

/**
 * MerinDocs 原生订阅协议入口。
 * 只读、无鉴权，和 MerinDocs 现有公开文档 API 的权限边界一致；
 * 密码文档在目录中只暴露标题和状态，不暴露摘要与正文。
 */
const router = Router();

function requestBaseUrl(req) {
  return `${req.protocol}://${req.get('host')}`;
}

router.get('/manifest', async (req, res) => {
  try {
    res.set('Cache-Control', 'public, max-age=60');
    res.json(await getSubscriptionManifest(requestBaseUrl(req)));
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/catalog', async (req, res) => {
  try {
    const catalog = await getSubscriptionCatalog(requestBaseUrl(req));
    res.set('Cache-Control', 'public, max-age=60');
    res.set('ETag', catalog.etag);
    res.set('Last-Modified', new Date(catalog.generatedAt).toUTCString());
    if (req.get('if-none-match') === catalog.etag) {
      return res.status(304).end();
    }
    res.json(catalog);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

export default router;
