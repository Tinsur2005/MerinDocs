import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NOTE_DIR, PORT } from './config.js';
import docRouter from './routes/doc.js';
import subscribeRouter from './routes/subscribe.js';
import statsRouter from './routes/stats.js';
import { buildPageMeta, buildSitemap, buildRobots } from './services/seo.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();

// nginx 反代一跳：信任 X-Forwarded-*，req.ip 取真实客户端 IP（解锁冷却按 IP 计数）
app.set('trust proxy', 1);

app.use(cors());
app.use(express.json());

// 静态图片资源：note/assets -> /assets/...
// 浏览器请求中文路径时会自动百分号编码，express.static 会自动解码匹配磁盘文件
app.use(
  '/assets',
  express.static(path.join(NOTE_DIR, 'assets'), {
    fallthrough: true,
  })
);

// API 路由
// 原生订阅协议单独挂载，避免和现有文档 API 的路由命名混在一起
app.use('/api/subscribe', subscribeRouter);
app.use('/api', statsRouter);
app.use('/api', docRouter);

// 搜索引擎入口：sitemap 由后端现算（带 10 分钟缓存），robots 只挡接口路径
app.get('/sitemap.xml', async (req, res) => {
  try {
    const base = `${req.protocol}://${req.get('host')}`;
    res
      .type('application/xml')
      .set('Cache-Control', 'public, max-age=600')
      .send(await buildSitemap(base));
  } catch (e) {
    res.status(500).type('text/plain').send(e.message);
  }
});

app.get('/robots.txt', (req, res) => {
  const base = `${req.protocol}://${req.get('host')}`;
  res.type('text/plain').set('Cache-Control', 'public, max-age=600').send(buildRobots(base));
});

// 生产模式：托管前端构建产物（web/dist），单端口运行
const WEB_DIST = path.resolve(__dirname, '..', '..', 'web', 'dist');
const INDEX_HTML = path.join(WEB_DIST, 'index.html');

// 首屏注入：index.html 的 head 是静态模板，若交给前端等 /api/site-config 返回后再改，
// 标签页会先闪默认标题、抓取器也只会看到空壳。这里在返回 HTML 前就按请求路径
// 注入 <title> 与分享卡片（og / canonical），浏览器首帧与社交平台抓取都拿到正确内容。
let htmlTemplate = null;
let htmlTemplateMtime = 0;

function escapeHtml(str) {
  const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return String(str).replace(/[&<>"']/g, (c) => map[c]);
}

/**
 * 返回注入过标题与分享卡片的 HTML。
 * routePath 决定注入哪篇文档的 og:title / og:description / og:image / canonical，
 * 抓取器（搜索引擎、微信、飞书）拿到的就是带内容的 head，而不是空壳 SPA。
 */
async function renderIndexHtml(routePath, base) {
  // 模板按 mtime 缓存，前端重新构建后自动失效
  const stat = await fs.promises.stat(INDEX_HTML);
  if (!htmlTemplate || htmlTemplateMtime !== stat.mtimeMs) {
    htmlTemplate = await fs.promises.readFile(INDEX_HTML, 'utf-8');
    htmlTemplateMtime = stat.mtimeMs;
  }

  const meta = await buildPageMeta({ routePath, base });
  let html = htmlTemplate.replace(/<title>[^<]*<\/title>/, `<title>${escapeHtml(meta.title)}</title>`);
  if (meta.tags) html = html.replace('</head>', `${meta.tags}\n  </head>`);
  return html;
}

if (fs.existsSync(INDEX_HTML)) {
  // 统一出口：返回注入 title 后的 HTML；配置改完刷新即生效，HTML 不能被缓存住
  const sendIndexHtml = async (req, res) => {
    try {
      const base = `${req.protocol}://${req.get('host')}`;
      res.set('Cache-Control', 'no-cache').type('html').send(await renderIndexHtml(req.path, base));
    } catch (e) {
      console.error('[MerinDocs] 渲染 index.html 失败：', e.message);
      res.sendFile(INDEX_HTML);
    }
  };

  // 首页与 index.html 必须排在静态中间件之前：express.static 会把 /index.html 原样吐出，
  // 绕过 title 注入（index: false 只对目录请求生效）
  app.get(['/', '/index.html'], sendIndexHtml);

  app.use(express.static(WEB_DIST, { index: false }));

  // SPA history 回退：非 /api、/assets 的 GET 一律回退到 index.html，
  // 否则刷新 /doc/xxx 这类前端路由会 404
  app.get(/^\/(?!api|assets)/, sendIndexHtml);

  console.log(`[MerinDocs] serving frontend from ${WEB_DIST}`);
} else {
  console.log('[MerinDocs] 未找到前端构建产物(web/dist)，仅提供 API（开发模式）');
}

app.listen(PORT, () => {
  console.log(`[MerinDocs] server running at http://localhost:${PORT}`);
  console.log(`[MerinDocs] note dir: ${NOTE_DIR}`);
});
