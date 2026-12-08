import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { NOTE_DIR } from '../config.js';
import { getFlatList } from './scanner.js';

const pExecFile = promisify(execFile);

/**
 * 首页「最近动态」数据：最近更新的文档列表。
 * 时间优先取笔记 git 仓库的提交记录（一次 git log 批量取全库，避免逐文件开进程）：
 *   added   —— 文件首次加入仓库的提交时间（发布时间）
 *   touched —— 文件最近一次被改动的提交时间（更新时间）
 * 未跟踪文件 / 非 git 环境回退到文件创建时间与修改时间。
 * 结果短时缓存，避免首页反复请求时重复扫描。
 */

const CACHE_TTL_MS = 60 * 1000;
let cache = { at: 0, items: [] };

/** 解析 `git log --format=%x01%aI --name-status` 输出 */
function parseGitLog(stdout) {
  const added = new Map();
  const touched = new Map();
  let date = '';
  for (const line of stdout.split(/\r?\n/)) {
    if (!line) continue;
    if (line.charCodeAt(0) === 1) {
      date = line.slice(1).trim();
      continue;
    }
    // 状态字母（可带相似度数字）+ 制表符 + 路径；log 为新→旧，首次出现即最近改动
    const m = line.match(/^([AMDRT])\d*\t(.+)$/);
    if (!m || !date) continue;
    const [, status, file] = m;
    if (!touched.has(file)) touched.set(file, date);
    if (status === 'A') added.set(file, date); // 持续覆盖，最终留下最早一次新增
  }
  return { added, touched };
}

async function readGitDates() {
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
    { timeout: 8000, maxBuffer: 64 * 1024 * 1024, windowsHide: true }
  );
  return parseGitLog(stdout);
}

function toIso(value) {
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** 同一自然日（服务器本地时区） */
function sameDay(a, b) {
  const da = new Date(a);
  const db = new Date(b);
  return (
    da.getFullYear() === db.getFullYear() &&
    da.getMonth() === db.getMonth() &&
    da.getDate() === db.getDate()
  );
}

/** 最近更新的文档（按更新时间倒序） */
export async function getRecentDocs(limit = 5) {
  const now = Date.now();
  if (cache.items.length && now - cache.at < CACHE_TTL_MS) {
    return cache.items.slice(0, limit);
  }

  const flat = await getFlatList();
  let git = null;
  try {
    git = await readGitDates();
  } catch {
    git = null;
  }

  const items = [];
  for (const f of flat) {
    let publishedAt = git ? git.added.get(f.path) || null : null;
    let updatedAt = git ? git.touched.get(f.path) || null : null;

    if (!publishedAt || !updatedAt) {
      try {
        const stat = await fs.stat(path.join(NOTE_DIR, f.path));
        if (!publishedAt) {
          const birth = stat.birthtimeMs > 0 ? stat.birthtime : stat.mtime;
          publishedAt = toIso(birth);
        }
        if (!updatedAt) updatedAt = toIso(stat.mtime);
      } catch {
        continue;
      }
    }

    items.push({
      path: f.path,
      slug: f.slug,
      name: f.name,
      category: f.category,
      kind: f.kind,
      redirect: f.redirect || null,
      publishedAt,
      updatedAt,
      isNew: sameDay(publishedAt, updatedAt),
    });
  }

  items.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
  cache = { at: now, items: items.slice(0, 20) };
  return cache.items.slice(0, limit);
}
