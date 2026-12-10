import axios from 'axios';

const http = axios.create({ baseURL: '/' });

export const getTree = () => http.get('/api/tree').then((r) => r.data);

// 文档内容会话缓存：以短码为键，同一页面内重复打开同一篇文档时秒开（刷新页面会清空）
const docCache = new Map();
export const getCachedDoc = (slug) => docCache.get(slug);

// 短码与真实路径的本地对照表：老链接（/doc/相对路径）据此换成短链请求，
// 加密文档也能直接带上已保存的令牌，避免重新输密码
const SLUG_MAP_KEY = 'merindocs_slug_by_path';
const PATH_MAP_KEY = 'merindocs_path_by_slug';
// 加密文档的密码令牌：按短码存储；笔记密码修改后服务端校验不过，前端会重新要求输入
const TOKEN_STORE_KEY = 'merindocs_doc_tokens';

function readStore(key) {
  try {
    return JSON.parse(localStorage.getItem(key)) || {};
  } catch {
    return {};
  }
}

function writeStore(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* 存储写入失败（隐私模式/额度满）不影响访问，只是下次要多一次请求 */
  }
}

export function slugOfPath(docPath) {
  return readStore(SLUG_MAP_KEY)[docPath] || '';
}

export function pathOfSlug(slug) {
  return readStore(PATH_MAP_KEY)[slug] || '';
}

/** 每次文档响应都回填 path <-> slug，老链接下次即可直接走短链 */
export const cacheDoc = (data) => {
  if (!data || !data.slug) return data;
  if (data.path) {
    const byPath = readStore(SLUG_MAP_KEY);
    if (byPath[data.path] !== data.slug) {
      byPath[data.path] = data.slug;
      writeStore(SLUG_MAP_KEY, byPath);
    }
    const bySlug = readStore(PATH_MAP_KEY);
    if (bySlug[data.slug] !== data.path) {
      bySlug[data.slug] = data.path;
      writeStore(PATH_MAP_KEY, bySlug);
    }
  }
  // 锁定响应不入缓存：解锁后同一篇需要能拿到新内容
  if (!data.locked) docCache.set(data.slug, data);
  return data;
};

const fetchDoc = (params) => http.get('/api/doc', { params }).then((r) => r.data);

export const getDocBySlug = (slug) => {
  const hit = docCache.get(slug);
  if (hit) return Promise.resolve(hit);
  const tokens = readStore(TOKEN_STORE_KEY);
  // 短码下没有令牌时回退查按路径保存的旧令牌：升级短链后加密笔记不用重新输密码
  const token = tokens[slug] || tokens[pathOfSlug(slug)] || '';
  return fetchDoc({ slug, token });
};

// 老链接入口：已知短码就走短链（能带令牌），否则退回按路径请求
export const getDoc = (docPath) => {
  const slug = slugOfPath(docPath);
  if (slug) return getDocBySlug(slug);
  return fetchDoc({ path: docPath });
};

// 提交密码解锁：成功后持久化令牌并写入会话缓存
export const unlockDoc = (docPath, password) =>
  http.post('/api/unlock', { path: docPath, password }).then((r) => {
    if (r.data.slug) {
      const tokens = readStore(TOKEN_STORE_KEY);
      tokens[r.data.slug] = r.data.token;
      writeStore(TOKEN_STORE_KEY, tokens);
    }
    return cacheDoc(r.data);
  });

// 首页内容会话缓存：与文档缓存同理，跨视图切回首页时命中即秒开（刷新页面会清空）
let homeCache = null;
export const getCachedHome = () => homeCache;
export const getHome = () => {
  if (homeCache) return Promise.resolve(homeCache);
  return http.get('/api/home').then((r) => {
    homeCache = r.data;
    return r.data;
  });
};

export const searchNotes = (q) =>
  http.get('/api/search', { params: { q } }).then((r) => r.data);

// 首页最近动态：最近更新的文档
export const getRecent = () => http.get('/api/recent').then((r) => r.data);

export const getSiteConfig = () => http.get('/api/site-config').then((r) => r.data);

// 站点统计：上报一次访问并取回统计（篇数 / 字数 / 累计人次）
// 结果按页面加载缓存，避免同一页面重复上报；失败后允许下次重试
let visitPromise = null;
export const reportVisit = () => {
  if (!visitPromise) {
    visitPromise = http.post('/api/stats/visit').then(
      (r) => r.data,
      (e) => {
        visitPromise = null; // 失败后允许下次重试
        throw e;
      }
    );
  }
  return visitPromise;
};
// 只读统计，不计数
export const getStats = () => http.get('/api/stats').then((r) => r.data);
