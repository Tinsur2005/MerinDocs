import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { NOTE_DIR } from '../config.js';
import { getFlatList } from './scanner.js';

const pExecFile = promisify(execFile);

/**
 * 首页「最近动态」数据。
 * 更新时间一次批量 git log 取全库；发布时间必须逐篇带 --follow，
 * 因为文件被改名/移动后，批量 --no-renames 会把移动那次当成"新增"，
 * 导致老文章的更新被误判成首次发布。判定口径与文档页一致：发布与更新不在同一天即「更新」。
 */
const CACHE_TTL_MS = 60 * 1000;
const CANDIDATES = 12;
const GIT_TIMEOUT_MS = 4000;
const CONCURRENCY = 6;

let cache = { at: 0, items: [] };
const pubCache = new Map();

/** 解析 `git log --format=%x01%aI --name-status`，每个路径最近一次改动时间 */
function parseTouched(stdout) {
  const touched = new Map();
  let date = '';
  for (const line of stdout.split(/\r?\n/)) {
    if (!line) continue;
    if (line.charCodeAt(0) === 1) {
      date = line.slice(1).trim();
      continue;
    }
    const m = line.match(/^([AMDRT])\d*\t(.+)$/);
    if (!m || !date) continue;
    const file = m[2];
    // log 为新→旧，首次出现即最近改动
    if (!touched.has(file)) touched.set(file, date);
  }
  return touched;
}

async function readTouchedDates() {
  const { stdout } = await pExecFile(
    'git',
    [
      '-C',
      NOTE_DIR,
      '-c',
      'core.quotepath=false',
      'log',
      '--format=%x01%aI',
      '--name-status',
      '--no-renames',
    ],
    { timeout: 12000, maxBuffer: 64 * 1024 * 1024, windowsHide: true }
  );
  return parseTouched(stdout);
}

function toIso(value) {
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** 首次加入仓库时间：--follow 沿着改名历史追到最初那次提交 */
async function readPublishedAt(relPath, absPath, mtimeMs) {
  const cached = pubCache.get(absPath);
  if (cached && cached.mtimeMs === mtimeMs) return cached.publishedAt;

  const relPosix = relPath.split(path.sep).join('/');
  let publishedAt = null;
  try {
    const { stdout } = await pExecFile(
      'git',
      [
        '-C',
        NOTE_DIR,
        '-c',
        'core.quotepath=false',
        'log',
        '--diff-filter=A',
        '--follow',
        '-n',
        '1',
        '--format=%aI',
        '--',
        relPosix,
      ],
      { timeout: GIT_TIMEOUT_MS, windowsHide: true }
    );
    const line = stdout.trim().split(/\r?\n/).filter(Boolean).pop();
    publishedAt = line ? toIso(line) : null;
  } catch {
    publishedAt = null;
  }

  if (!publishedAt) publishedAt = toIso(mtimeMs);
  pubCache.set(absPath, { mtimeMs, publishedAt });
  return publishedAt;
}

/** 按北京时间取日期，用来判断发布与更新是否同一天 */
function dayKey(iso) {
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return '';
  const d = new Date(t + 8 * 60 * 60 * 1000);
  return `${d.getUTCFullYear()}-${d.getUTCMonth() + 1}-${d.getUTCDate()}`;
}

/** 限制并发，避免一次拉起太多 git 进程 */
async function mapLimit(list, limit, fn) {
  const out = new Array(list.length);
  let cursor = 0;
  const worker = async () => {
    while (cursor < list.length) {
      const i = cursor++;
      out[i] = await fn(list[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, list.length) }, worker));
  return out;
}

/** 最近更新的文档（按更新时间倒序） */
export async function getRecentDocs(limit = 5) {
  const now = Date.now();
  if (cache.items.length && now - cache.at < CACHE_TTL_MS) {
    return cache.items.slice(0, limit);
  }

  const flat = await getFlatList();

  let touched = null;
  try {
    touched = await readTouchedDates();
  } catch (e) {
    console.error('[recent] 批量读取 git 时间失败，改用文件时间：', e.message);
  }

  const withStat = (
    await Promise.all(
      flat.map(async (f) => {
        try {
          const s = await fs.stat(path.join(NOTE_DIR, f.path));
          return { f, mtimeMs: s.mtimeMs };
        } catch {
          return null;
        }
      })
    )
  ).filter(Boolean);

  const candidates = withStat
    .map((x) => ({
      ...x,
      updatedAt: (touched && touched.get(x.f.path) && toIso(touched.get(x.f.path))) || toIso(x.mtimeMs),
    }))
    .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt))
    .slice(0, CANDIDATES);

  const items = await mapLimit(candidates, CONCURRENCY, async (c) => {
    const publishedAt = await readPublishedAt(c.f.path, path.join(NOTE_DIR, c.f.path), c.mtimeMs);
    if (!publishedAt || !c.updatedAt) return null;
    return {
      path: c.f.path,
      slug: c.f.slug,
      name: c.f.name,
      category: c.f.category,
      kind: c.f.kind,
      redirect: c.f.redirect || null,
      publishedAt,
      updatedAt: c.updatedAt,
      // 发布与更新不在同一天 → 改过的老文章；同一天 → 首次发布
      isNew: dayKey(publishedAt) === dayKey(c.updatedAt),
    };
  });

  cache = { at: now, items: items.filter(Boolean).slice(0, 20) };
  return cache.items.slice(0, limit);
}
