import fs from 'node:fs/promises';
import path from 'node:path';
import { NOTE_DIR, CATEGORY_ORDER } from '../config.js';
import { parseFileName } from '../utils/path.js';
import { assignSlugs, isValidSlug } from '../utils/slug.js';
import { getPublishedAt } from '../utils/timestamps.js';
import { extractPassword } from '../utils/protect.js';
import { countChars } from '../utils/text.js';

let cache = null;
// 首次扫描进行中的 Promise：并发请求（首页树 + 统计）共用同一次扫描，不重复读盘
let pending = null;
// 短码索引：slug -> 相对路径；以及反查表 path -> slug（随目录扫描一起重建）
let slugIndex = null;
let slugByPath = null;

/**
 * 目录标签元数据：放在目标文件夹里随笔记一起提交，git push 后刷新即可生效。
 * 用下划线开头而非点开头——Windows 资源管理器默认不显示点开头的文件，
 * 找起来还得先开「显示隐藏文件」。
 * 优先读 _classification.json（可带颜色），退而支持 _label（只写一行文字）。
 */
const META_FILE = '_classification.json';
const LABEL_FILE = '_label';
// 标签文字上限：太长会把侧栏撑变形，超出直接截断
const LABEL_MAX_LEN = 12;
// 只接受 #rgb / #rrggbb，挡住任意字符串注入到 style 里
const LABEL_COLOR_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

/** 读取目录元数据：没有元数据文件时零额外 IO（先看 entries 里有没有） */
async function readDirMeta(dirPath, entries) {
  const has = (name) => entries.some((e) => e.isFile() && e.name === name);

  if (has(META_FILE)) {
    try {
      const raw = await fs.readFile(path.join(dirPath, META_FILE), 'utf-8');
      return normalizeMeta(JSON.parse(raw));
    } catch (e) {
      // 单个目录的 JSON 写坏只丢这个标签，不能影响整棵树
      console.warn(`[scanner] 目录元数据无效已忽略：${dirPath} ${e.message}`);
      return null;
    }
  }

  if (has(LABEL_FILE)) {
    try {
      const raw = await fs.readFile(path.join(dirPath, LABEL_FILE), 'utf-8');
      return normalizeMeta({ label: raw });
    } catch {
      return null;
    }
  }

  return null;
}

/** 规整元数据：去 BOM / 换行 / 控制字符，压成单行并截断；颜色非法则忽略 */
function normalizeMeta(data) {
  if (!data || typeof data !== 'object') return null;
  const rawLabel = data.label == null ? '' : String(data.label);
  const label = rawLabel
    .replace(/^\uFEFF/, '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, LABEL_MAX_LEN);
  if (!label) return null;

  const color = typeof data.labelColor === 'string' && LABEL_COLOR_RE.test(data.labelColor) ? data.labelColor : '';
  return { label, labelColor: color };
}

/** 只把有值的字段挂到节点上，避免树里多出一堆空 key */
function labelFields(meta) {
  if (!meta) return {};
  const out = { label: meta.label };
  if (meta.labelColor) out.labelColor = meta.labelColor;
  return out;
}


/**
 * 扫描 note 目录，构建分类导航树（结果内存缓存）。
 * 支持文件夹嵌套：note/A -> A/B -> A/B/C，递归实现，天然支持三层及更多层。
 * 节点统一为 { type, name, order, path, ... }：
 *   - 文件夹：{ type: 'dir', name, order, path, children }
 *   - 文档：  { type: 'file', name, order, path, slug, redirect }
 * 顶层只收集文件夹（README.md 是首页，不进导航树）；嵌套层同时收集子文件夹与 md 文档。
 */
export async function scanTree() {
  if (cache) return cache;
  if (pending) return pending;
  pending = (async () => {
    try {
      const { nodes: categories } = await scanDir(NOTE_DIR, '', 0);
      await sortFilesByPublished(categories);
      buildSlugIndex(categories);
      cache = categories;
      return categories;
    } finally {
      pending = null;
    }
  })();
  return pending;
}

/**
 * 文件夹内的文档排序：先按文件名数字前缀（有编号的整体排在前面、按编号从小到大），
 * 编号相同的再按发布时间升序——最晚发布的排在最后面，与更新时间无关。
 * 文件夹之间的顺序（数字前缀 / 分类顺序）完全不动。
 */
async function sortFilesByPublished(nodes) {
  const files = [];
  const collect = (list) => {
    for (const n of list) {
      if (n.type === 'file') files.push(n);
      else if (n.children) collect(n.children);
    }
  };
  collect(nodes);
  if (!files.length) return;

  // 只有"同一个文件夹内编号重复"的文件需要拿发布时间定序，编号唯一的直接按编号排即可
  const needTime = [];
  const collectGroups = (list) => {
    const groups = new Map();
    for (const n of list) {
      if (n.type !== 'file') continue;
      if (!groups.has(n.order)) groups.set(n.order, []);
      groups.get(n.order).push(n);
    }
    for (const g of groups.values()) if (g.length > 1) needTime.push(...g);
    for (const n of list) if (n.children) collectGroups(n.children);
  };
  collectGroups(nodes);

  const dates = new Map();
  if (needTime.length) {
    const CONCURRENCY = 12;
    let cursor = 0;
    const worker = async () => {
      while (cursor < needTime.length) {
        const node = needTime[cursor++];
        try {
          dates.set(node.path, await getPublishedAt(node.path, path.join(NOTE_DIR, node.path)));
        } catch {
          dates.set(node.path, null);
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, needTime.length) }, worker));
  }

  const timeOf = (node) => {
    const v = dates.get(node.path);
    const t = v ? new Date(v).getTime() : NaN;
    return Number.isNaN(t) ? Number.MAX_SAFE_INTEGER : t;
  };

  const apply = (list) => {
    for (const n of list) if (n.children) apply(n.children);
    const fileNodes = list.filter((n) => n.type === 'file');
    if (fileNodes.length < 2) return;
    // sort 本身稳定：编号与发布时间都相同的文档保持原来的文件名顺序
    fileNodes.sort((a, b) => a.order - b.order || timeOf(a) - timeOf(b));
    const dirNodes = list.filter((n) => n.type === 'dir');
    list.length = 0;
    list.push(...dirNodes, ...fileNodes);
  };
  apply(nodes);
}

/**
 * 扫描完成后统一分配短码：短码是全局唯一的，必须在拿到全量文档路径后才能算，
 * 所以不放在 scanDir 里，而是扫完整棵树再回填到每个 file 节点上。
 */
function buildSlugIndex(nodes) {
  const paths = [];
  const collect = (list) => {
    for (const n of list) {
      if (n.type === 'file') paths.push(n.path);
      else if (n.children) collect(n.children);
    }
  };
  collect(nodes);

  const { bySlug, byPath } = assignSlugs(paths);
  slugIndex = bySlug;
  slugByPath = byPath;

  const apply = (list) => {
    for (const n of list) {
      if (n.type === 'file') n.slug = byPath.get(n.path);
      else if (n.children) apply(n.children);
    }
  };
  apply(nodes);
}

/** 短码 -> 相对路径；短码非法或找不到返回 null */
export async function resolveSlug(slug) {
  await scanTree();
  if (!isValidSlug(slug)) return null;
  return (slugIndex && slugIndex.get(slug)) || null;
}

/** 相对路径 -> 短码；文档不存在返回 null */
export async function getSlugForPath(relPath) {
  await scanTree();
  return (slugByPath && slugByPath.get(relPath)) || null;
}

/** 递归扫描一层目录：返回该目录下排序后的 子文件夹 + md 文档 节点，以及自身标签 */
async function scanDir(dirPath, relPath, depth) {
  const entries = await fs.readdir(dirPath, { withFileTypes: true });
  // 本目录自己的标签元数据：由父层在构建节点时取走
  const meta = await readDirMeta(dirPath, entries);
  const nodes = [];
  for (const entry of entries) {
    if (entry.name === 'assets') continue; // 资源目录，不作为分类
    if (entry.name === META_FILE || entry.name === LABEL_FILE) continue; // 元数据文件不是笔记
    const childRel = relPath ? `${relPath}/${entry.name}` : entry.name;

    if (entry.isDirectory()) {
      const child = await scanDir(path.join(dirPath, entry.name), childRel, depth + 1);
      if (child.nodes.length === 0) continue; // 空目录不展示
      const { order, name } = parseFileName(entry.name);
      nodes.push({
        type: 'dir',
        name,
        order,
        path: childRel,
        children: child.nodes,
        ...labelFields(child.meta),
      });
    } else if (depth > 0 && entry.isFile() && /\.(md|pdf)$/i.test(entry.name)) {
      const { order, name } = parseFileName(entry.name);
      const kind = /\.pdf$/i.test(entry.name) ? 'pdf' : 'md';

      // 读一次内容：检测"整份文件只有一行 URL"的链接型笔记，并统计正文字数
      // （加密文档不下发正文、外链笔记没有正文，两者都不计字数）
      let redirect = null;
      let chars = 0;
      if (kind === 'md') {
        try {
          const content = await fs.readFile(path.join(dirPath, entry.name), 'utf-8');
          redirect = extractRedirect(content);
          if (!redirect && !extractPassword(content).password) chars = countChars(content);
        } catch {
          // 读不到内容就当普通文档
        }
      }

      nodes.push({ type: 'file', name, order, path: childRel, kind, redirect, chars });
    }
  }
  nodes.sort(sortNodes(depth));
  return { nodes, meta };
}

/** 顶层按 CATEGORY_ORDER 自定义排序，嵌套层按文件名数字前缀排序（文件夹优先） */
function sortNodes(depth) {
  return (a, b) => {
    if (depth === 0) {
      return getCategoryOrder(a.name) - getCategoryOrder(b.name) || a.name.localeCompare(b.name);
    }
    return (
      a.order - b.order ||
      (a.type === b.type ? 0 : a.type === 'dir' ? -1 : 1) ||
      a.name.localeCompare(b.name)
    );
  };
}

/**
 * 若整份内容只有一行 URL（去掉空行后），返回该 URL；否则返回 null。
 * 支持裸链接 http(s)://... 和 markdown 链接 [文字](http(s)://...)。
 */
function extractRedirect(content) {
  const lines = content
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length !== 1) return null;

  const line = lines[0];
  if (/^https?:\/\/\S+$/i.test(line)) return line;
  const m = line.match(/^\[([^\]]*)\]\((https?:\/\/\S+)\)$/);
  if (m) return m[2];
  return null;
}

function getCategoryOrder(name) {
  const idx = CATEGORY_ORDER.indexOf(name);
  return idx === -1 ? 1000 : idx;
}

/** 清空扫描缓存（新增笔记后调用） */
export function clearCache() {
  cache = null;
  pending = null;
  slugIndex = null;
  slugByPath = null;
}

/**
 * 扁平化文档列表（按目录树深度优先 + 分类顺序），用于上一篇/下一篇导航。
 * category 取文件所属的最顶层文件夹。
 */
export async function getFlatList() {
  const tree = await scanTree();
  const list = [];
  const walk = (nodes) => {
    for (const n of nodes) {
      if (n.type === 'file') {
        list.push({ ...n, category: n.path.split('/')[0] });
      } else if (n.children) {
        walk(n.children);
      }
    }
  };
  walk(tree);
  return list;
}
