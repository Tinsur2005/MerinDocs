const STORE_KEY = 'merindocs-read-pos';
const MAX_ENTRIES = 300;
// 超过 30 天的位置不再恢复：笔记早就改过了，跳回去反而像走错页
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

function readStore() {
  try {
    return JSON.parse(localStorage.getItem(STORE_KEY)) || {};
  } catch {
    return {};
  }
}

function writeStore(map) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(map));
  } catch {
    /* 隐私模式 / 配额满：不记位置，不影响阅读 */
  }
}

/**
 * 读取某篇文档的阅读位置。
 * pos = { y: 像素位置, r: 全文比例, id: 最近的小节标题 id, off: 相对该标题的偏移, t: 时间戳 }
 */
export function readPos(key) {
  if (!key) return null;
  const pos = readStore()[key];
  if (!pos) return null;
  if (pos.t && Date.now() - pos.t > MAX_AGE_MS) return null;
  return pos;
}

/** 记录某篇文档的阅读位置；页数上限按最后记录时间淘汰最旧的 */
export function savePos(key, pos) {
  if (!key || !pos) return;
  const map = readStore();
  map[key] = { ...pos, t: Date.now() };

  // 条目上限：避免 localStorage 无限膨胀
  const keys = Object.keys(map);
  if (keys.length > MAX_ENTRIES) {
    keys.sort((a, b) => (map[a].t || 0) - (map[b].t || 0));
    for (const k of keys.slice(0, keys.length - MAX_ENTRIES)) delete map[k];
  }

  writeStore(map);
}
