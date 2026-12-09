/**
 * 页面滚动容器与位置读写。
 * 正常情况下页面在视口上滚（documentElement）；但 body 一旦因为 overflow 设置本身变成滚动容器
 * （本项目 body 是 height:100% + overflow-y:auto），window.scrollY / window.scrollTo 就完全失效，
 * 滚动事件也不会再冒到 window。这里统一认"真正在滚的那个元素"，两种情形都能用。
 */

function bodyScrolls() {
  const b = document.body;
  if (!b) return false;
  const oy = getComputedStyle(b).overflowY;
  if (oy !== 'auto' && oy !== 'scroll') return false;
  return b.scrollHeight > b.clientHeight + 1;
}

function scroller() {
  return bodyScrolls() ? document.body : document.documentElement;
}

/** 当前页面已滚动的像素数 */
export function pageScrollTop() {
  return Math.max(
    document.body ? document.body.scrollTop : 0,
    document.documentElement.scrollTop || 0,
    window.scrollY || 0
  );
}

/** 还能滚动的距离（正文总高 - 可视高度） */
export function pageScrollRange() {
  const s = scroller();
  const viewH = s.clientHeight > 0 ? s.clientHeight : window.innerHeight;
  return Math.max(0, s.scrollHeight - viewH);
}

/** 滚到指定位置；smooth 为真时交给浏览器做平滑滚动 */
export function scrollPageTo(top, smooth = false) {
  const t = Math.max(0, Math.round(top));
  const s = scroller();
  if (smooth) s.scrollTo({ top: t, behavior: 'smooth' });
  else s.scrollTop = t;
  // 兜底：另一种滚动模式同步归零，避免两种容器各留一个值
  if (s === document.body) document.documentElement.scrollTop = 0;
  else if (document.body) document.body.scrollTop = 0;
}

/** 监听页面滚动：视口模式挂 window，body 模式额外挂 body；返回注销函数 */
export function onPageScroll(handler) {
  window.addEventListener('scroll', handler, { passive: true });
  const body = document.body;
  if (body) body.addEventListener('scroll', handler, { passive: true });
  return () => {
    window.removeEventListener('scroll', handler);
    if (body) body.removeEventListener('scroll', handler);
  };
}
