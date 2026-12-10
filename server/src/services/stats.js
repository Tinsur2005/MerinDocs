import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { DATA_DIR } from '../config.js';
import { getFlatList } from './scanner.js';

/**
 * 站点统计：文档总数、正文字数、累计访问人次。
 * 篇数与字数直接读目录扫描缓存（字数在扫描时随文件读取一并算好），
 * 访问计数存在进程内存里，定时异步落盘，避免每次访问都产生磁盘 IO。
 */

const STATS_TTL_MS = 5 * 60 * 1000;
// 落盘节流：最多每分钟写一次
const FLUSH_DELAY_MS = 60 * 1000;
// 单个 IP 每小时最多计入 20 次，挡住刷新与脚本刷量
const IP_HOURLY_LIMIT = 20;

const VISIT_FILE = path.join(DATA_DIR, 'visit.json');

let docStats = { at: 0, value: null };

/** 篇数与字数；5 分钟内复用，/api/refresh 会清空 */
export async function getDocStats() {
  const now = Date.now();
  if (docStats.value && now - docStats.at < STATS_TTL_MS) return docStats.value;

  const flat = await getFlatList();
  let chars = 0;
  for (const f of flat) chars += Number(f.chars) || 0;

  docStats = { at: now, value: { docs: flat.length, chars } };
  return docStats.value;
}

export function clearStatsCache() {
  docStats = { at: 0, value: null };
}

/** 按北京时间取日期，跨天重置当日去重表 */
function dayKey(date = new Date()) {
  const d = new Date(date.getTime() + 8 * 60 * 60 * 1000);
  return `${d.getUTCFullYear()}-${d.getUTCMonth() + 1}-${d.getUTCDate()}`;
}

function hash(value) {
  return crypto.createHash('sha256').update(String(value || ''), 'utf8').digest('hex').slice(0, 16);
}

/** 访问计数：{ total, day, seen, hourly }，只保存哈希，不保存原始 IP */
let store = null;
let flushTimer = null;

function normalize(raw) {
  const data = raw && typeof raw === 'object' ? raw : {};
  return {
    total: Number(data.total) || 0,
    day: String(data.day || ''),
    seen: data.seen && typeof data.seen === 'object' ? data.seen : {},
    hourly: data.hourly && typeof data.hourly === 'object' ? data.hourly : {},
  };
}

async function loadStore() {
  if (store) return store;
  try {
    store = normalize(JSON.parse(await fs.readFile(VISIT_FILE, 'utf-8')));
  } catch {
    // 首次运行或文件损坏：从 0 开始，不阻塞站点
    store = normalize(null);
  }
  return store;
}

/** 写临时文件再重命名，避免写一半断电留下半个 JSON */
async function flushStore() {
  if (!store) return;
  const data = JSON.stringify({
    total: store.total,
    day: store.day,
    seen: store.seen,
    hourly: store.hourly,
    updatedAt: new Date().toISOString(),
  });
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
    const tmp = `${VISIT_FILE}.tmp`;
    await fs.writeFile(tmp, data, 'utf-8');
    await fs.rename(tmp, VISIT_FILE);
  } catch (e) {
    console.error('[stats] 访问计数落盘失败：', e.message);
  }
}

function scheduleFlush() {
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    flushStore();
  }, FLUSH_DELAY_MS);
  // 不因为等落盘而拖住进程退出
  flushTimer.unref?.();
}

/** 记录一次访问并返回累计人次；同一 IP+UA 当天只计一次 */
export async function reportVisit(ip, ua) {
  const s = await loadStore();
  const day = dayKey();
  if (s.day !== day) {
    s.day = day;
    s.seen = {};
    s.hourly = {};
  }

  const ipKey = hash(ip);
  const visitorKey = hash(`${ip}|${ua}`);
  const hour = Math.floor(Date.now() / 3600000);
  const [hHour, hCount] = s.hourly[ipKey] || [0, 0];
  if (hHour === hour && hCount >= IP_HOURLY_LIMIT) return s.total;

  if (!s.seen[visitorKey]) {
    s.seen[visitorKey] = 1;
    s.total += 1;
  }
  s.hourly[ipKey] = hHour === hour ? [hour, hCount + 1] : [hour, 1];
  scheduleFlush();
  return s.total;
}

/** 只读累计人次，不计数 */
export async function getVisitTotal() {
  const s = await loadStore();
  return s.total;
}
