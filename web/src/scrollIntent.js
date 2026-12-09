// 程序化滚动的时间窗：用来区分"用户自己滚的"和"代码滚的"。
// 上/下篇会先动画归顶，如果那一下也算"用户滚到顶部"，就会把已读进度清掉。
let until = 0;

/** 标记接下来这段时间内的滚动来自代码，最多持续 ms 毫秒 */
export function markProgrammaticScroll(ms = 900) {
  until = Math.max(until, Date.now() + ms);
}

/** 当前滚动是否还在程序化窗口内 */
export function isProgrammaticScroll() {
  return Date.now() < until;
}
