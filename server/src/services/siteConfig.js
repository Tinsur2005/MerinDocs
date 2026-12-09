import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const CONFIG_FILE = path.resolve(__dirname, '..', '..', 'site.config.json');
// 统计代码也可以单独放在这个文件里：多行脚本直接粘贴，不用在 JSON 里转义换行
const ANALYTICS_FILE = path.resolve(__dirname, '..', '..', 'analytics.html');

let cached = null;
let cachedKey = '';

/**
 * 读取站点自定义配置（server/site.config.json）。
 * 按文件修改时间缓存：用户改了配置刷新页面即可生效，无需重启服务。
 * 配置缺失/损坏时返回空对象，前端会自动回退到内置默认值。
 * 统计代码优先取 server/analytics.html（存在时覆盖配置里的 analytics 字段）。
 */
export async function getSiteConfig() {
  try {
    const stat = await fs.stat(CONFIG_FILE);
    let analyticsStat = null;
    try {
      analyticsStat = await fs.stat(ANALYTICS_FILE);
    } catch {
      analyticsStat = null;
    }

    const key = `${stat.mtimeMs}:${analyticsStat ? analyticsStat.mtimeMs : 0}`;
    if (cached && cachedKey === key) return cached;

    const raw = await fs.readFile(CONFIG_FILE, 'utf-8');
    let config = JSON.parse(raw);
    if (analyticsStat) {
      config = { ...config, analytics: await fs.readFile(ANALYTICS_FILE, 'utf-8') };
    }

    cached = config;
    cachedKey = key;
    return config;
  } catch (e) {
    console.error('[MerinDocs] 读取 site.config.json 失败：', e.message);
    return {};
  }
}
