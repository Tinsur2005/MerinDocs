import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { NOTE_DIR } from '../config.js';
import { scanTree, getFlatList } from './scanner.js';
import { getSiteConfig } from './siteConfig.js';
import { extractPassword } from '../utils/protect.js';

/**
 * MerinDocs 原生订阅协议。
 *
 * 设计目标：给 Wokit 提供比 RSS 更完整的文档目录，而不是把 Markdown 站点
 * 强行转成 RSS。Wokit 通过 catalog 获得分类树、更新时间、摘要和内容哈希，
 * 再通过现有 /api/doc、/api/search 打开正文和搜索。
 *
 * 注意：这里只读取公开文档的元数据；密码文档只返回标题、路径、分类和状态，
 * 不返回摘要或正文，避免通过订阅接口泄露私人内容。
 */

const PROTOCOL = 'merindocs-subscribe';
const VERSION = 1;

/** 目录结果缓存：文件变化通过 mtime 判定，刷新接口可强制清空 */
let catalogCache = null;
let catalogCacheAt = 0;
const CATALOG_TTL_MS = 10_000;

/** 单文件元数据缓存，避免每次生成目录都重复读取全部 Markdown */
const fileMetaCache = new Map();

function toIso(value) {
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function sha1(value) {
  return crypto.createHash('sha1').update(value).digest('hex');
}

function normalizeBaseUrl(raw) {
  const value = String(raw || '').trim();
  if (!value) return '';
  try {
    const url = new URL(value);
    url.hash = '';
    url.search = '';
    return url.toString().replace(/\/$/, '');
  } catch {
    return '';
  }
}

/** 从 Markdown 正文提取纯文本摘要，去掉密码行、代码块、链接和标记符号 */
function buildSummary(body) {
  let text = String(body || '');
  // front matter：仅当文件以 --- 开头时才处理，避免误伤正文分隔线
  text = text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '');
  text = text.replace(/^\s*password\s*\([\s\S]*?\)\s*$/gim, '');
  text = text.replace(/```[\s\S]*?```/g, ' ');
  text = text.replace(/~~~[\s\S]*?~~~/g, ' ');
  text = text.replace(/!\[[^\]]*\]\([^)]*\)/g, ' ');
  text = text.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1');
  text = text.replace(/<[^>]+>/g, ' ');
  text = text.replace(/^\s{0,3}#{1,6}\s+/gm, '');
  text = text.replace(/^\s*(?:[-*+]|\d+[.)])\s+/gm, '');
  text = text.replace(/[`*_>|~]/g, '');
  text = text.replace(/\s+/g, ' ').trim();
  if (text.length > 160) text = `${text.slice(0, 160)}…`;
  return text;
}

function categoryPathOf(relPath) {
  const parts = String(relPath).split('/').filter(Boolean);
  return parts.slice(0, -1);
}

/** 读取单篇 Markdown 的订阅元数据；PDF 只读文件信息 */
async function readDocMeta(file) {
  const absPath = path.join(NOTE_DIR, file.path);
  const stat = await fs.stat(absPath);
  const cached = fileMetaCache.get(absPath);
  if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) {
    return cached.meta;
  }

  const kind = file.kind || (/\.pdf$/i.test(file.path) ? 'pdf' : 'md');
  const categoryPath = categoryPathOf(file.path);
  let raw = '';
  let body = '';
  let password = null;
  let summary = '';
  let contentHash = sha1(`${stat.size}:${stat.mtimeMs}`);

  if (kind === 'md') {
    raw = await fs.readFile(absPath, 'utf-8');
    const extracted = extractPassword(raw);
    password = extracted.password || null;
    body = extracted.body || '';
    contentHash = sha1(raw);
    if (!password) summary = buildSummary(body);
  }

  const titleMatch = body.match(/^#\s+(.+)$/m);
  const title = titleMatch ? titleMatch[1].trim() : file.name;
  const publishedAt = toIso(stat.birthtimeMs > 0 ? stat.birthtime : stat.mtime);
  const updatedAt = toIso(stat.mtime);

  const meta = {
    path: file.path,
    slug: file.slug || null,
    title,
    category: file.category || categoryPath[0] || '',
    categoryPath,
    kind,
    protected: Boolean(password),
    locked: Boolean(password),
    redirect: file.redirect || null,
    publishedAt,
    updatedAt,
    contentHash,
    summary,
  };
  fileMetaCache.set(absPath, { mtimeMs: stat.mtimeMs, size: stat.size, meta });
  return meta;
}

function collectCategoryNames(tree, out = []) {
  for (const node of tree || []) {
    if (node.type === 'dir') {
      out.push(node.name);
      collectCategoryNames(node.children || [], out);
    }
  }
  return out;
}

/** 生成完整目录；受限于文件数量和内存，一次性生成后缓存 10 秒 */
async function buildCatalog(baseUrl) {
  const [siteConfig, categories, flat] = await Promise.all([
    getSiteConfig(),
    scanTree(),
    getFlatList(),
  ]);

  const docs = [];
  for (const file of flat) {
    try {
      docs.push(await readDocMeta(file));
    } catch {
      // 单个文件读失败不影响整站目录
    }
  }
  docs.sort((a, b) => {
    const t = String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
    if (t !== 0) return t;
    return a.path.localeCompare(b.path, 'zh-CN');
  });

  const title = String(siteConfig.siteTitle || '').trim() || 'MerinDocs';
  const description =
    String(siteConfig.siteDescription || '').trim() || `${title} 在线文档站`;
  const etag = `"merindocs-${sha1(
    docs.map((d) => `${d.path}:${d.updatedAt}:${d.contentHash}`).join('|')
  )}"`;

  return {
    protocol: PROTOCOL,
    version: VERSION,
    generatedAt: new Date().toISOString(),
    etag,
    site: {
      title,
      description,
      url: normalizeBaseUrl(baseUrl),
      docCount: docs.length,
      categoryCount: categories.length,
      categories: collectCategoryNames(categories),
    },
    capabilities: {
      catalog: true,
      tree: true,
      doc: true,
      search: true,
      toc: true,
      pdf: true,
      protected: true,
      redirect: true,
    },
    categories,
    docs,
  };
}

export async function getSubscriptionCatalog(baseUrl) {
  const now = Date.now();
  if (catalogCache && now - catalogCacheAt < CATALOG_TTL_MS) {
    return catalogCache;
  }
  catalogCache = await buildCatalog(baseUrl);
  catalogCacheAt = now;
  return catalogCache;
}

export async function getSubscriptionManifest(baseUrl) {
  const [siteConfig, categories, flat] = await Promise.all([
    getSiteConfig(),
    scanTree(),
    getFlatList(),
  ]);
  const title = String(siteConfig.siteTitle || '').trim() || 'MerinDocs';
  return {
    protocol: PROTOCOL,
    version: VERSION,
    generatedAt: new Date().toISOString(),
    site: {
      title,
      description: String(siteConfig.siteDescription || '').trim() || `${title} 在线文档站`,
      url: normalizeBaseUrl(baseUrl),
      docCount: flat.length,
      categoryCount: categories.length,
      categories: collectCategoryNames(categories),
    },
    capabilities: {
      catalog: true,
      tree: true,
      doc: true,
      search: true,
      toc: true,
      pdf: true,
      protected: true,
      redirect: true,
    },
  };
}

export function clearSubscriptionCache() {
  catalogCache = null;
  catalogCacheAt = 0;
  fileMetaCache.clear();
}
