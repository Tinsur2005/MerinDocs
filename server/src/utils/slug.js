import crypto from 'node:crypto';

/**
 * 文档短链（slug）：由相对路径确定性派生，不落盘、不需要映射表。
 * 同一路径在任何机器、任何时间算出的短码都一致，因此老链接不会因为
 * 服务重启 / 迁移服务器 / 清缓存而失效。
 *
 * 代价：文档改名或移动目录后，短码会变（旧短链失效）。
 * 站内所有生成链接处都用最新短码；历史 /doc/相对路径 的老链接仍然可用。
 */

const BASE62 = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
const MIN_LEN = 7;
// 62^7 ≈ 3.5e12，两万篇文档的碰撞概率约 6e-5；万一撞上，按冲突组整体加长一位
const MAX_LEN = 12;
// 命名空间前缀：换个值即可让全站短链整体换一代（一般不需要）
const SALT = 'merindocs/v1';

/**
 * 取相对路径的短码。sha256 保证雪崩效应：相邻文件名也是完全不同的短码。
 * 用 BigInt 转 62 进制，分布比"逐字节取模"更均匀。
 */
export function slugForPath(relPath, len = MIN_LEN) {
  const hex = crypto.createHash('sha256').update(`${SALT}:${relPath}`, 'utf8').digest('hex');
  let v = BigInt(`0x${hex}`);
  let out = '';
  for (let i = 0; i < len; i++) {
    out += BASE62[Number(v % 62n)];
    v /= 62n;
  }
  return out;
}

/**
 * 为一组路径分配互不冲突的短码。
 * 冲突时不重排、不依赖输入顺序：冲突组内全部路径一起加长一位重算，
 * 因此分配结果只由「路径集合」决定（排序后再算，跨机器一致）。
 */
export function assignSlugs(paths) {
  const bySlug = new Map(); // slug -> path
  const byPath = new Map(); // path -> slug
  let len = MIN_LEN;
  let pending = [...paths].sort();

  while (pending.length) {
    if (len > MAX_LEN) throw new Error('短码分配失败：碰撞次数超出上限');
    const buckets = new Map();
    for (const p of pending) {
      const s = slugForPath(p, len);
      const group = buckets.get(s);
      if (group) group.push(p);
      else buckets.set(s, [p]);
    }
    const collide = [];
    for (const [s, group] of buckets) {
      if (group.length === 1) {
        bySlug.set(s, group[0]);
        byPath.set(group[0], s);
      } else {
        collide.push(...group);
      }
    }
    pending = collide.sort();
    len += 1;
  }

  return { bySlug, byPath };
}

/** 短码格式校验（服务端解析参数前先挡掉非法输入，避免拿任意字符串查索引） */
export function isValidSlug(slug) {
  return typeof slug === 'string' && /^[0-9A-Za-z]{4,16}$/.test(slug);
}
