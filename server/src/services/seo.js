import fs from 'node:fs/promises';
import path from 'node:path';
import { NOTE_DIR } from '../config.js';
import { getFlatList, resolveSlug, getSlugForPath } from './scanner.js';
import { renderFile } from './parser.js';
import { getSiteConfig } from './siteConfig.js';

/**
 * 分享卡片 + 基础 SEO。
 * 前端是 SPA，爬虫和社交平台的抓取器拿不到渲染后的内容，所以这里在返回
 * index.html 之前，按请求路径把 title / description / og / canonical 注入进 <head>。
 * 只读元信息，不输出正文；加密文档只暴露标题，并标记 noindex。
 */

// 文档元信息缓存：key = 绝对路径，value = { mtimeMs, meta }
const metaCache = new Map();

// sitemap 缓存：全站扫描 + 逐文件取 mtime 都不便宜，10 分钟内复用
const SITEMAP_TTL_MS = 10 * 60 * 1000;
let sitemapCache = { at: 0, base: '', xml: '' };

/** 笔记更新后（/api/refresh）一并清掉，保证分享卡片描述和 sitemap 是新内容 */
export function clearSeoCache() {
  metaCache.clear();
  sitemapCache = { at: 0, base: '', xml: '' };
}

/** 请求路径 -> 文档相对路径；首页、普通 SPA 路由分别标记 */
async function resolveRoute(routePath) {
  const p = String(routePath || '/').split('?')[0];

  if (p === '/' || p === '/index.html') return { home: true };

  const slugMatch = /^\/p\/([0-9A-Za-z]+)$/.exec(p);
  if (slugMatch) {
    const relPath = await resolveSlug(slugMatch[1]);
    return relPath ? { relPath } : { missing: true };
  }

  if (p.startsWith('/doc/')) {
    let relPath;
    try {
      relPath = decodeURIComponent(p.slice('/doc/'.length));
    } catch {
      return { missing: true };
    }
    // 和 /api/doc 同一套防穿越校验，避免拿任意路径探磁盘
    const absPath = path.resolve(NOTE_DIR, relPath);
    if (!absPath.startsWith(NOTE_DIR)) return { missing: true };
    return { relPath };
  }

  return { missing: true };
}

/** 正文摘要：去掉标题、代码块与标签，压成一行，取前 120 字 */
function summarize(html, title) {
  let text = String(html || '')
    .replace(/<h1[^>]*>[\s\S]*?<\/h1>/i, ' ')
    .replace(/<(script|style|pre)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&amp;/gi, '&')
    .replace(/&#\d+;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (title && text.startsWith(title)) text = text.slice(title.length).trim();
  return text.length > 120 ? `${text.slice(0, 120)}…` : text;
}

/** 取正文第一张图片做分享封面；只认站内绝对路径和外链，相对路径无法拼出绝对地址 */
function firstImage(html) {
  const m = /<img[^>]+src="([^"]+)"/i.exec(String(html || ''));
  if (!m) return '';
  const src = m[1];
  if (/^https?:\/\//i.test(src)) return src;
  if (src.startsWith('/')) return src;
  return '';
}

function absoluteUrl(base, src) {
  if (!src) return '';
  return /^https?:\/\//i.test(src) ? src : `${base}${encodeURI(src)}`;
}

function esc(value) {
  const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return String(value).replace(/[&<>"']/g, (c) => map[c]);
}

/** 组装 <head> 内的标签；description / url / image 缺省时对应标签不输出 */
function buildTags({ siteTitle, title, description, url, image, type, robots }) {
  const tags = [];
  if (description) tags.push(`<meta name="description" content="${esc(description)}">`);
  if (url) tags.push(`<link rel="canonical" href="${esc(url)}">`);
  tags.push(`<meta name="robots" content="${robots || 'index,follow'}">`);
  tags.push(`<meta property="og:site_name" content="${esc(siteTitle)}">`);
  tags.push(`<meta property="og:type" content="${type}">`);
  tags.push(`<meta property="og:title" content="${esc(title)}">`);
  if (description) tags.push(`<meta property="og:description" content="${esc(description)}">`);
  if (url) tags.push(`<meta property="og:url" content="${esc(url)}">`);
  if (image) tags.push(`<meta property="og:image" content="${esc(image)}">`);
  tags.push(`<meta property="og:locale" content="zh_CN">`);
  tags.push(`<meta name="twitter:card" content="${image ? 'summary_large_image' : 'summary'}">`);
  if (image) tags.push(`<meta name="twitter:image" content="${esc(image)}">`);
  return `    ${tags.join('\n    ')}`;
}

/** 单篇文档的元信息（标题 / 摘要 / 封面），按 mtime 缓存 */
async function docMeta(relPath) {
  const absPath = path.resolve(NOTE_DIR, relPath);

  // PDF 不能当 markdown 读：只取文件名做标题，摘要与封面留给站点默认值
  if (/\.pdf$/i.test(relPath)) {
    const stat = await fs.stat(absPath);
    const cachedPdf = metaCache.get(absPath);
    if (cachedPdf && cachedPdf.mtimeMs === stat.mtimeMs) return cachedPdf.meta;
    const meta = {
      relPath,
      slug: await getSlugForPath(relPath),
      title: path.basename(relPath, path.extname(relPath)),
      locked: false,
      description: '',
      image: '',
    };
    metaCache.set(absPath, { mtimeMs: stat.mtimeMs, meta });
    return meta;
  }

  const entry = await renderFile(absPath);

  const cached = metaCache.get(absPath);
  if (cached && cached.mtimeMs === entry.mtimeMs) return cached.meta;

  const title = entry.title || path.basename(relPath, path.extname(relPath));
  const locked = Boolean(entry.password);
  const meta = {
    relPath,
    slug: await getSlugForPath(relPath),
    title,
    locked,
    // 加密文档不输出任何正文摘要，避免分享卡片把受保护内容抖出去
    description: locked ? '' : summarize(entry.html, title),
    image: locked ? '' : firstImage(entry.html),
  };

  metaCache.set(absPath, { mtimeMs: entry.mtimeMs, meta });
  return meta;
}

/**
 * 按当前页面组装标题与 head 标签。
 * 返回的 title 交给 index.js 复用现有的 <title> 替换逻辑。
 */
export async function buildPageMeta({ routePath, base }) {
  const cfg = await getSiteConfig();
  const siteTitle = String(cfg.siteTitle || '').trim() || 'MerinDocs';
  const siteDesc = String(cfg.siteDescription || '').trim();
  const siteImage = `${base}/logo.png`;

  const route = await resolveRoute(routePath);

  if (route.home) {
    const description = siteDesc || `${siteTitle} 在线文档站`;
    return {
      title: siteTitle,
      tags: buildTags({
        siteTitle,
        title: siteTitle,
        description,
        url: `${base}/`,
        image: siteImage,
        type: 'website',
      }),
    };
  }

  if (route.relPath) {
    try {
      const meta = await docMeta(route.relPath);
      const url = meta.slug
        ? `${base}/p/${meta.slug}`
        : `${base}${encodeURI(`/doc/${meta.relPath}`)}`;
      return {
        // 加密文档的标题在侧栏本来就可见，这里照常注入；摘要与封面则留空
        title: `${meta.title} - ${siteTitle}`,
        tags: buildTags({
          siteTitle,
          title: meta.title,
          description: meta.description || siteDesc,
          url,
          image: absoluteUrl(base, meta.image) || siteImage,
          type: 'article',
          // 加密文档的页面只是密码框，没必要让搜索引擎收录
          robots: meta.locked ? 'noindex,follow' : 'index,follow',
        }),
      };
    } catch {
      // 文档被删 / 读不到：当作未找到处理
    }
  }

  // 未找到的路径：保留站点标题，明确告知不要收录
  return {
    title: siteTitle,
    tags: buildTags({
      siteTitle,
      title: siteTitle,
      description: siteDesc,
      image: siteImage,
      type: 'website',
      robots: 'noindex,follow',
    }),
  };
}

/** 只读文件头判断是否是加密文档，避免为了 sitemap 把全站正文都渲染一遍 */
async function isProtected(relPath) {
  let handle;
  try {
    handle = await fs.open(path.resolve(NOTE_DIR, relPath), 'r');
    const buf = Buffer.alloc(160);
    const { bytesRead } = await handle.read(buf, 0, 160, 0);
    return /^(?:﻿)?password[（(]/i.test(buf.subarray(0, bytesRead).toString('utf8'));
  } catch {
    return false;
  } finally {
    await handle?.close();
  }
}

/** 生成 sitemap.xml：首页 + 所有非加密文档的短链，带文件修改时间 */
export async function buildSitemap(base) {
  const now = Date.now();
  if (sitemapCache.xml && sitemapCache.base === base && now - sitemapCache.at < SITEMAP_TTL_MS) {
    return sitemapCache.xml;
  }

  const rows = [`  <url><loc>${esc(`${base}/`)}</loc></url>`];
  const flat = await getFlatList();

  for (const file of flat) {
    if (!file.slug) continue;
    if (await isProtected(file.path)) continue;

    let lastmod = '';
    try {
      const stat = await fs.stat(path.resolve(NOTE_DIR, file.path));
      lastmod = `<lastmod>${stat.mtime.toISOString()}</lastmod>`;
    } catch {
      // 取不到时间就不带 lastmod，不影响收录
    }
    rows.push(`  <url><loc>${esc(`${base}/p/${file.slug}`)}</loc>${lastmod}</url>`);
  }

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...rows,
    '</urlset>',
    '',
  ].join('\n');

  sitemapCache = { at: now, base, xml };
  return xml;
}

/** 生成 robots.txt：只挡接口路径，图片要允许抓取（正文里会引用） */
export function buildRobots(base) {
  return [
    'User-agent: *',
    'Allow: /',
    'Disallow: /api/',
    '',
    `Sitemap: ${base}/sitemap.xml`,
    '',
  ].join('\n');
}
