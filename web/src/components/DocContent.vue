<script setup>
import { ref, computed, watch, nextTick, onMounted, onUpdated, onBeforeUnmount } from 'vue';
import TocNode from './TocNode.vue';
import RedirectConfirm from './RedirectConfirm.vue';
import DocMeta from './DocMeta.vue';
import { showToast } from '../toast';
import { readPos, savePos, clearPos } from '../readingPos';
import { isProgrammaticScroll, markProgrammaticScroll } from '../scrollIntent';
import { pageScrollTop, pageScrollRange, scrollPageTo, onPageScroll } from '../pageScroll';

const props = defineProps({
  doc: { type: Object, default: null },
  highlight: { type: String, default: '' }, // 搜索结果关键词（空格分隔），用于正文高亮
  anchor: { type: Number, default: null }, // 命中小节序号（toc-{n}），用于滚动定位
  resume: { type: Boolean, default: false }, // 是否允许还原阅读位置（只在页面刚打开时为 true）
});
const emit = defineEmits(['navigate']);

const activeId = ref('');

// ---- 正文宽度：拖动右边缘调整，localStorage 记忆（刷新不丢失）----
const DOC_WIDTH_KEY = 'merindocs-doc-width';
const DOC_MIN_WIDTH = 480; // 再窄正文就挤成一条竖排
const DOC_GAP = 40; // 正文与目录间距，与 .doc-layout 的 gap 一致
const DOC_MOBILE_MAX = 900; // 与 CSS 中隐藏目录的断点一致
// 正文块是居中的：宽度每变化 1px，右边缘只移动 0.5px，故按 2 倍换算，让边缘跟手
const DRAG_GAIN = 2;

const layoutRef = ref(null);
const articleRef = ref(null);
const tocRef = ref(null);
// 同步读取记忆宽度：首帧渲染就带上了，刷新时不会先铺满再缩窄
const docWidth = ref(readSavedDocWidth());
const wideScreen = ref(window.innerWidth > DOC_MOBILE_MAX); // 窄屏不套用自定义宽度

function readSavedDocWidth() {
  try {
    const v = Number(localStorage.getItem(DOC_WIDTH_KEY)) || 0;
    return v >= DOC_MIN_WIDTH ? v : 0;
  } catch {
    return 0; // 隐私模式下 localStorage 不可用
  }
}

const articleStyle = computed(() =>
  docWidth.value && wideScreen.value
    ? { flex: `0 0 ${docWidth.value}px`, width: `${docWidth.value}px` }
    : null
);

// 可拖动的宽度上限：布局可用宽度减去目录与间距
function maxDocWidth() {
  const layout = layoutRef.value;
  if (!layout) return DOC_MIN_WIDTH;
  const tocW = tocRef.value ? tocRef.value.offsetWidth + DOC_GAP : 0;
  return Math.max(DOC_MIN_WIDTH, layout.clientWidth - tocW);
}

// 设到上限即等同铺满，直接回到「未自定义」，避免窗口变大后留白
function applyDocWidth(px) {
  if (px >= maxDocWidth()) {
    docWidth.value = 0;
    return;
  }
  docWidth.value = Math.max(DOC_MIN_WIDTH, Math.round(px));
}

function saveDocWidth() {
  try {
    if (docWidth.value) localStorage.setItem(DOC_WIDTH_KEY, String(docWidth.value));
    else localStorage.removeItem(DOC_WIDTH_KEY);
  } catch {
    /* 隐私模式下 localStorage 不可用，忽略即可 */
  }
}

let docResize = null;

function startDocResize(e) {
  if (e.button != null && e.button !== 0) return;
  e.preventDefault();
  docResize = { startX: e.clientX, startWidth: articleRef.value?.offsetWidth || 0 };
  document.documentElement.classList.add('resizing-doc');
  // 指针捕获：拖到窗口外也能持续收到 pointermove，不会卡在拖拽态
  e.currentTarget.setPointerCapture?.(e.pointerId);
  window.addEventListener('pointermove', onDocResizeMove);
  window.addEventListener('pointerup', endDocResize);
  window.addEventListener('pointercancel', endDocResize);
}

function onDocResizeMove(e) {
  if (!docResize) return;
  applyDocWidth(docResize.startWidth + (e.clientX - docResize.startX) * DRAG_GAIN);
}

function endDocResize() {
  if (!docResize) return;
  docResize = null;
  document.documentElement.classList.remove('resizing-doc');
  window.removeEventListener('pointermove', onDocResizeMove);
  window.removeEventListener('pointerup', endDocResize);
  window.removeEventListener('pointercancel', endDocResize);
  saveDocWidth();
}

// 双击手柄：恢复铺满并清掉记忆值
function resetDocWidth() {
  docWidth.value = 0;
  saveDocWidth();
}

function syncDocWidth() {
  wideScreen.value = window.innerWidth > DOC_MOBILE_MAX;
  // 窗口变小导致自定义宽度超上限：回到铺满，避免目录被挤出视口
  if (docWidth.value && docWidth.value >= maxDocWidth()) docWidth.value = 0;
}

onMounted(() => {
  // 首帧已带上记忆宽度，这里按当前可用宽度再校验一次（超出就回到铺满）
  if (docWidth.value) {
    const max = maxDocWidth();
    // 留几像素容差：滚动条出现/消失会让可用宽度小幅变化
    docWidth.value =
      docWidth.value < max + 8 ? Math.max(DOC_MIN_WIDTH, Math.min(docWidth.value, max - 1)) : 0;
  }
  window.addEventListener('resize', syncDocWidth);
});

onBeforeUnmount(() => {
  window.removeEventListener('resize', syncDocWidth);
});

// ---- 阅读位置记忆：按文档短码记录滚动位置，下次进入自动落回原处 ----
const POS_MIN_Y = 200; // 滚动不到这个距离就不写位置，免得下次进来只跳几十像素
const POS_TOP_EPS = 4; // 视作"已经在顶部"的容差
const POS_LINE = 90; // 判定"读到哪一节"的参考线，与目录高亮阈值保持一致
const POS_SUPPRESS_MS = 600; // 切文档后短暂屏蔽记录，避免把归零后的滚动写进新文档
const POS_MIN_JUMP = 120; // 与上次位置相差太小时不跳，省得页面抖一下

const resumeHint = ref(false);
let posKey = ''; // 当前文档的短码；空字符串表示不记录（加密文档等）
let posTimer = 0;
let posSuppressUntil = 0;
let hintTimer = 0;
let hintAt = 0;
// 本篇是否由用户真正滚动过：换文档时正文变短，浏览器会把 scrollY 夹到新正文底部，
// 这类被动位移不是阅读进度，绝不能记成这篇的位置
let userScrolled = false;
// 滚动监听的注销函数（页面可能是视口在滚，也可能是 body 在滚）
let offActiveScroll = null;
let offSaveScroll = null;

/** 用短码做键：长链 / 短链进来的是同一篇，刷新、换设备都落在同一条记录上 */
function currentPosKey() {
  const d = props.doc;
  if (!d || d.locked) return '';
  return d.slug || d.path || '';
}

function scrollRange() {
  return pageScrollRange();
}

// ---- 归顶守卫：切换文档后的一小段时间内反复把页面压到顶部 ----
// 正文替换、代码块重排、图片占位撑开都会在归顶之后继续改变文档高度，
// 单次 scrollTo 很容易被这些后续布局再顶回去，所以这里盯住一小段时间，直到用户自己动手滚动
let topGuardToken = 0;
let topGuardTimer = 0;

function scrollTopNow() {
  scrollPageTo(0);
  // 双保险：不管当前是视口还是 body 在滚，都把两边归零
  window.scrollTo(0, 0);
  document.documentElement.scrollTop = 0;
  document.body.scrollTop = 0;
}

/** 归顶并压住 holdMs 毫秒；随后的位置还原 / 搜索定位要先 cancelTopGuard() */
function holdScrollTop(holdMs = 500) {
  const token = ++topGuardToken;
  clearTimeout(topGuardTimer);
  scrollTopNow();
  const until = performance.now() + holdMs;
  const tick = () => {
    if (token !== topGuardToken) return;
    if (performance.now() > until) return;
    if (pageScrollTop() > 0) scrollTopNow();
    topGuardTimer = setTimeout(tick, 50);
  };
  topGuardTimer = setTimeout(tick, 50);
}

/** 取消归顶守卫：任何"要离开顶部"的滚动前都必须调用 */
function cancelTopGuard() {
  topGuardToken += 1;
  clearTimeout(topGuardTimer);
  topGuardTimer = 0;
}

/**
 * 找滚动位置上方最近的标题，把位置锚在"第几节 + 节内偏移"上。
 * 标题用正文里的实际元素（id 形如 toc-N），因此切换文档的瞬间（DOM 还是旧内容）也能正确取值。
 */
function headingAbove(y) {
  const body = document.querySelector('.markdown-body');
  if (!body) return null;
  let id = '';
  let off = 0;
  for (const el of body.querySelectorAll('h1[id], h2[id], h3[id], h4[id], h5[id], h6[id]')) {
    const top = el.getBoundingClientRect().top + y;
    if (top <= y + POS_LINE) {
      id = el.id;
      off = y - top;
    }
  }
  return id ? { id, off } : null;
}

function saveNow() {
  if (!posKey) return;
  // 用户没真正滚过这篇，就没有可记的阅读进度
  if (!userScrolled) return;
  if (isProgrammaticScroll()) return;
  const y = pageScrollTop();
  const max = scrollRange();
  if (max <= 0) return;
  // 用户自己滚回了顶部：把这篇的记录删掉，下次进来就该从头看
  if (y <= POS_TOP_EPS) {
    clearPos(posKey);
    return;
  }
  if (y < POS_MIN_Y) return;
  const anchor = headingAbove(y);
  savePos(posKey, {
    y: Math.round(y),
    r: Math.min(1, y / max),
    id: anchor ? anchor.id : '',
    off: anchor ? Math.round(anchor.off) : 0,
  });
}

// 防抖：滚动停下来 400ms 才写一次，连续滚动期间不反复序列化 localStorage
function scheduleSave() {
  if (!posKey) return;
  clearTimeout(posTimer);
  posTimer = setTimeout(() => {
    posTimer = 0;
    saveNow();
  }, 400);
}

/** 上/下篇：先把当前的阅读进度落盘，再交给父组件归顶、跳转 */
function onNavClick(target) {
  saveNow();
  emit('navigate', target);
}

function onScrollSave() {
  // 用户自己滚动就收起提示：程序化滚动（回位、还原位置）都发生在提示出现后的短时间内，不会误关
  if (resumeHint.value && Date.now() - hintAt > 500) hideResumeHint();
  // 代码驱动的滚动（归顶、还原位置、内容替换后的自动夹位）都不算阅读进度
  if (isProgrammaticScroll()) return;
  if (Date.now() < posSuppressUntil) return;
  userScrolled = true;
  scheduleSave();
}

function onVisibility() {
  if (document.visibilityState === 'hidden') saveNow();
}

function showResumeHint() {
  resumeHint.value = true;
  hintAt = Date.now();
  clearTimeout(hintTimer);
  hintTimer = setTimeout(() => (resumeHint.value = false), 8000);
}

function hideResumeHint() {
  resumeHint.value = false;
  clearTimeout(hintTimer);
}

function backToTop() {
  hideResumeHint();
  scrollPageTo(0, true);
}

/** 落回上次位置；返回是否真的跳了（跳了才弹提示） */
function restorePos() {
  if (!posKey) return false;
  cancelTopGuard();
  const pos = readPos(posKey);
  if (!pos) return false;
  const max = scrollRange();
  if (max <= 0) return false;

  let target = null;
  const anchorEl = pos.id ? document.getElementById(pos.id) : null;
  if (anchorEl) {
    // 按标题定位：窗口宽度、字号变化后仍落在同一段内容上
    target = anchorEl.getBoundingClientRect().top + pageScrollTop() + (pos.off || 0);
  } else if (typeof pos.r === 'number') {
    // 标题对不上（笔记改过结构）就退回全文比例
    target = pos.r * max;
  }
  if (target == null) return false;

  target = Math.max(0, Math.min(target, max));
  if (Math.abs(pageScrollTop() - target) < POS_MIN_JUMP) return false;

  // 这一跳是代码定位，别当成用户读到了这个位置
  markProgrammaticScroll(600);
  scrollPageTo(target);
  showResumeHint();
  return true;
}

// 加密文档顶部的黄色提示条：可手动关闭，切换到新文档时重新出现
const showProtectedNotice = ref(true);

// ---- 目录树：把扁平 toc 按标题层级挂成树，支持逐级展开/收起 ----
// 折叠状态：记录被收起的节点 id（Set）；点击箭头切换，滚动到某节时自动展开其祖先链
const collapsed = ref(new Set());
const tocTree = computed(() => buildTocTree(props.doc?.toc || []));

// 扁平目录 → 树：用栈维护当前层级，同级/更浅级标题弹出栈，子项挂到父标题下
function buildTocTree(items) {
  const root = [];
  const stack = [{ level: 0, children: root }];
  for (const item of items) {
    const node = { ...item, children: [] };
    while (stack.length > 1 && stack[stack.length - 1].level >= node.level) stack.pop();
    stack[stack.length - 1].children.push(node);
    stack.push({ level: node.level, children: node.children });
  }
  return root;
}

// 默认折叠规则：1~2 级展开；3 级及以上默认收起（仅对确有子项的标题生效）
function seedCollapsed(items) {
  const s = new Set();
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (it.level < 3) continue;
    let hasChild = false;
    for (let j = i + 1; j < items.length; j++) {
      if (items[j].level <= it.level) break;
      hasChild = true;
    }
    if (hasChild) s.add(it.id);
  }
  return s;
}

// 向上查找某标题的全部祖先 id（从最近父级到根）
function ancestorIds(id) {
  const items = props.doc?.toc || [];
  const idx = items.findIndex((it) => it.id === id);
  if (idx < 0) return [];
  const result = [];
  let cur = idx;
  while (cur > 0) {
    let p = -1;
    for (let i = cur - 1; i >= 0; i--) {
      if (items[i].level < items[cur].level) {
        p = i;
        break;
      }
    }
    if (p < 0) break;
    result.push(items[p].id);
    cur = p;
  }
  return result;
}

function onToggleToc(id) {
  const s = new Set(collapsed.value);
  if (s.has(id)) s.delete(id);
  else s.add(id);
  collapsed.value = s;
}

// 滚动到某节（activeId 变化）：目录跟随阅读位置——先重置为默认状态
// （1~2 级展开、3 级及以上收起），再展开当前所在节的祖先链；
// 滑出该节后自动收回默认，实现"滑到展开、滑出收起"
watch(activeId, (id) => {
  if (!id) return;
  const s = seedCollapsed(props.doc?.toc || []);
  for (const pid of [id, ...ancestorIds(id)]) s.delete(pid);
  collapsed.value = s;
});

// 灯箱状态
const lightboxSrc = ref('');
const scale = ref(1);

function scrollToHeading(id) {
  const el = document.getElementById(id);
  if (el) {
    cancelTopGuard();
    const top = el.getBoundingClientRect().top + pageScrollTop() - 70;
    scrollPageTo(top, true);
  }
}

// 灯箱
function openLightbox(src) {
  lightboxSrc.value = src;
  scale.value = 1;
  // 灯箱打开期间锁定页面滚动（滚轮 / 触摸 / 键盘都滚不动背景）
  document.body.style.overflow = 'hidden';
}
function closeLightbox() {
  lightboxSrc.value = '';
  scale.value = 1;
  document.body.style.overflow = '';
}
function onWheel(e) {
  e.preventDefault();
  const step = e.deltaY > 0 ? -0.15 : 0.15;
  scale.value = Math.max(0.2, Math.min(5, scale.value + step));
}
function onKey(e) {
  if (e.key === 'Escape') closeLightbox();
}

// ---- 正文图片：灯箱 + 懒加载骨架 ----
// 图片在屏幕外时由浏览器延后下载；接近视口才铺一块骨架，加载完淡入，失败给提示。
// 骨架只在快滚到跟前时出现（提前 300px），避免整页提前铺满灰块。
let imgObserver = null;

function imageObserver() {
  if (imgObserver) return imgObserver;
  imgObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const img = entry.target;
        imgObserver?.unobserve(img);
        const frame = img.parentElement;
        if (!frame || !frame.classList.contains('img-frame')) continue;
        if (img.complete && img.naturalWidth > 0) {
          frame.classList.add('is-loaded');
          continue;
        }
        // 稍等一帧再显示骨架：刚进视口就加载完的小图不会闪一下灰块
        setTimeout(() => {
          if (!img.complete && frame.isConnected && !frame.classList.contains('is-error')) {
            frame.classList.add('is-loading');
          }
        }, 120);
      }
    },
    { rootMargin: '300px 0px' }
  );
  return imgObserver;
}

function resetImageObserver() {
  if (imgObserver) {
    imgObserver.disconnect();
    imgObserver = null;
  }
}

function markImageError(frame) {
  frame.classList.remove('is-loading', 'is-loaded');
  frame.classList.add('is-error');
  if (!frame.querySelector('.img-error-text')) {
    const tip = document.createElement('span');
    tip.className = 'img-error-text';
    tip.textContent = '图片加载失败';
    frame.appendChild(tip);
  }
}

/** 包一层占位框：图片本身淡入，框负责骨架/失败态，不改变原有居中与间距 */
function wrapImage(img) {
  if (img.parentElement?.classList.contains('img-frame')) return;

  const frame = document.createElement('span');
  frame.className = 'img-frame';
  img.parentNode.insertBefore(frame, img);
  frame.appendChild(img);

  if (img.complete) {
    if (img.naturalWidth > 0) frame.classList.add('is-loaded');
    else markImageError(frame); // 已经失败过的（如缓存里就是坏图）
    return;
  }

  img.addEventListener(
    'load',
    () => {
      frame.classList.remove('is-loading');
      frame.classList.add('is-loaded');
    },
    { once: true }
  );
  img.addEventListener('error', () => markImageError(frame), { once: true });

  imageObserver().observe(img);
}

// 给正文图片加灯箱点击
function enhanceImages() {
  const root = document.querySelector('.doc-article');
  if (!root) return;
  for (const img of root.querySelectorAll('.markdown-body img')) {
    if (img.dataset.lightbox) continue;
    img.dataset.lightbox = '1';
    img.style.cursor = 'zoom-in';
    img.addEventListener('click', () => openLightbox(img.src));
    wrapImage(img);
  }
}

// 把 <pre class="hljs"> 包成结构化的代码块：header（语言+复制）+ content（行号+代码）
function enhanceCodeBlocks() {
  const root = document.querySelector('.doc-article');
  if (!root) return;
  root.querySelectorAll('pre.hljs').forEach((pre) => {
    if (pre.dataset.enhanced) return;
    pre.dataset.enhanced = '1';
    const code = pre.querySelector('code');

    // 外层 wrapper
    const block = document.createElement('div');
    block.className = 'code-block';

    // Header：语言 + 复制按钮
    const header = document.createElement('div');
    header.className = 'code-header';
    const langName = pre.dataset.lang || '';
    const langSpan = document.createElement('span');
    langSpan.className = 'code-lang';
    langSpan.textContent = langName;
    header.appendChild(langSpan);

    const btn = document.createElement('button');
    btn.className = 'code-copy';
    btn.textContent = '复制';
    btn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(code.textContent);
        btn.textContent = '已复制';
        setTimeout(() => (btn.textContent = '复制'), 1500);
        showToast('复制成功');
      } catch {
        btn.textContent = '失败';
      }
    });
    header.appendChild(btn);

    // Content：行号 + 原 pre
    const content = document.createElement('div');
    content.className = 'code-content';

    const lineCount = code.textContent.replace(/\n$/, '').split('\n').length;
    const gutter = document.createElement('span');
    gutter.className = 'code-gutter';
    let nums = '';
    for (let i = 1; i <= lineCount; i++) nums += i + '\n';
    gutter.textContent = nums;

    pre.parentNode.insertBefore(block, pre);
    block.appendChild(header);
    content.appendChild(gutter);
    content.appendChild(pre);
    block.appendChild(content);
  });
}

function updateActive() {
  if (!props.doc?.toc?.length) return;
  let current = props.doc.toc[0].id;
  for (const item of props.doc.toc) {
    const el = document.getElementById(item.id);
    if (el && el.getBoundingClientRect().top < 90) current = item.id;
  }
  activeId.value = current;
}

watch(
  () => props.doc,
  (d) => {
    // 先把上一篇的阅读位置落盘：此刻正文 DOM 仍是旧内容，取到的标题与偏移才是对的
    saveNow();
    clearTimeout(posTimer);
    posTimer = 0;
    userScrolled = false;
    posSuppressUntil = Date.now() + POS_SUPPRESS_MS;
    posKey = d && !d.locked ? d.slug || d.path || '' : '';
    hideResumeHint();
    // 上一批图片即将随 v-html 替换消失，先把观察器断开，避免留着旧节点的引用
    resetImageObserver();

    // 新文档：重置加密提示条与目录折叠状态（1~2 级展开、3 级及以上收起），并展开首个标题链
    showProtectedNotice.value = true;
    collapsed.value = seedCollapsed(d?.toc || []);
    const first = d?.toc?.[0];
    if (first) {
      const s = new Set(collapsed.value);
      s.delete(first.id);
      collapsed.value = s;
    }
    nextTick(() => {
      // 切换文章一律从头开始：归顶并压住一小段时间，抵消正文替换后的布局回弹；
      // 阅读位置只在页面打开时还原（见 onMounted 的 resume）
      holdScrollTop(500);
      try {
        enhanceCodeBlocks();
        enhanceImages();
        updateActive();
      } catch (e) {
        // 正文增强失败不能挡住归零与位置还原
        console.error('正文增强失败', e);
      }
      applySearchHighlight();
      // 切换文章一律从头开始：阅读位置只在刷新 / 重新打开时还原（见 onMounted）
      scrollToSearchAnchor();
      // 新文档渐显：移除再重新加回淡入 class，触发 CSS 动画重播
      const el = document.querySelector('.doc-layout');
      if (el) {
        el.classList.remove('doc-fade-in');
        void el.offsetWidth; // 强制重排以重新触发动画
        el.classList.add('doc-fade-in');
      }
    });
  }
);

// v-html 更新会重建正文内部 DOM，清掉之前手动加的复制按钮 / 行号 / 灯箱绑定，
// 导致代码块偶现没有增强；每次重新渲染后都补跑一遍（data-enhanced 标记保证幂等）
onUpdated(() => {
  nextTick(() => {
    enhanceCodeBlocks();
    enhanceImages();
    applySearchHighlight(); // v-html 重渲染会清掉高亮标记，这里重建（不滚动）
  });
});

// ---- 搜索结果定位：高亮正文中的命中关键词，并按需滚动到命中小节 ----
function escapeReg(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

let appliedQuery = ''; // 已应用高亮的查询；标记还在且查询没变时跳过重建，避免滚动等重渲染反复操作 DOM
function clearSearchHighlight() {
  const body = document.querySelector('.markdown-body');
  if (!body) return;
  body.querySelectorAll('.search-highlight').forEach((m) => {
    m.parentNode.replaceChild(document.createTextNode(m.textContent), m);
  });
  body.normalize();
}

function applySearchHighlight() {
  const body = document.querySelector('.markdown-body');
  if (!body) return;
  const q = (props.highlight || '').trim();
  if (body.querySelectorAll('.search-highlight').length && appliedQuery === q) return;
  clearSearchHighlight();
  appliedQuery = q;
  if (!q) return;
  const terms = q.split(/\s+/).filter(Boolean).map(escapeReg);
  const re = new RegExp(`(${terms.join('|')})`, 'gi');
  // 遍历正文所有文本节点（含代码块），把命中词包成 <mark class="search-highlight">
  const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const node of nodes) {
    const text = node.nodeValue;
    re.lastIndex = 0;
    if (!re.test(text)) continue;
    re.lastIndex = 0;
    const frag = document.createDocumentFragment();
    let last = 0;
    let m;
    while ((m = re.exec(text))) {
      if (m.index > last) frag.appendChild(document.createTextNode(text.slice(last, m.index)));
      const mark = document.createElement('mark');
      mark.className = 'search-highlight';
      mark.textContent = m[0];
      frag.appendChild(mark);
      last = m.index + m[0].length;
    }
    if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
    node.parentNode.replaceChild(frag, node);
  }
}

// 滚动到关键词出现的位置：优先第一个高亮标记（命中词所在的正文/代码块），
// 让关键词落在视口上部偏中、周围上下文可见；无高亮时退回命中小节标题。
// 返回是否真的定位过——定位过就不再做"回到上次阅读位置"，搜索意图优先
function scrollToSearchAnchor() {
  const body = document.querySelector('.markdown-body');
  const mark = body && body.querySelector('.search-highlight');
  if (mark) {
    cancelTopGuard();
    const top =
      mark.getBoundingClientRect().top + pageScrollTop() - Math.max(70, Math.round(window.innerHeight * 0.2));
    scrollPageTo(top, true);
    return true;
  }
  if (props.anchor == null) return false;
  const id = `toc-${props.anchor}`;
  if (!document.getElementById(id)) return false;
  scrollToHeading(id);
  return true;
}

// 同一篇文档内反复点搜索结果（docPath 不变、仅 query 变）：重新高亮并滚动定位
watch(
  () => [props.highlight, props.anchor],
  () => {
    nextTick(() => {
      applySearchHighlight();
      scrollToSearchAnchor();
    });
  }
);

// 用户手动复制页面内容（Ctrl+C / 右键复制）：弹提示引导标注来源。
// 代码块内的"复制"按钮走 navigator.clipboard，不触发 copy 事件，不会重复弹
function onCopy() {
  const sel = window.getSelection();
  if (!sel || !sel.toString().trim()) return; // 没选中内容（如空选区）不提示
  showToast('复制成功，转载请标注来源');
}

// ---- 正文外链：点击 http(s) 链接先弹确认窗（安全域名判断在 RedirectConfirm 内），确认后新标签打开 ----
const redirectUrl = ref('');
const showRedirect = ref(false);

function onClick(e) {
  const a = e.target.closest('.markdown-body a');
  if (!a) return;
  const href = a.getAttribute('href');
  if (!/^https?:\/\//i.test(href || '')) return; // 站内/锚点/相对链接不拦截
  e.preventDefault();
  redirectUrl.value = href;
  showRedirect.value = true;
}

function onRedirectConfirm() {
  window.open(redirectUrl.value, '_blank');
  showRedirect.value = false;
}

onMounted(() => {
  offActiveScroll = onPageScroll(updateActive);
  offSaveScroll = onPageScroll(onScrollSave);
  window.addEventListener('pagehide', saveNow);
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('keydown', onKey);
  document.addEventListener('copy', onCopy);
  document.addEventListener('click', onClick);
  // 用户自己动手滚动（滚轮 / 触摸 / 键盘）就立刻放开归顶守卫，不做无谓对抗
  window.addEventListener('wheel', cancelTopGuard, { passive: true });
  window.addEventListener('touchstart', cancelTopGuard, { passive: true });
  window.addEventListener('keydown', cancelTopGuard);

  // 进入新文档（组件挂载）：补跑代码块/图片增强、刷新 TOC 高亮；
  // 只有页面刚打开（resume=true，含刷新 / 重新打开）才落回上次阅读位置，其余一律从顶部开始
  posKey = currentPosKey();
  userScrolled = false;
  nextTick(() => {
    holdScrollTop(500);
    try {
      enhanceCodeBlocks();
      enhanceImages();
      updateActive();
    } catch (e) {
      console.error('正文增强失败', e);
    }
    applySearchHighlight();
    // 深链接（刷新带 ?hl= 的地址）以搜索定位为准
    const searching = Boolean((props.highlight || '').trim()) || props.anchor != null;
    if (searching) scrollToSearchAnchor();
    else if (props.resume) restorePos();
  });
});
onBeforeUnmount(() => {
  // 离开前把当前位置记下来：切首页、关页面、换文档都靠这一手
  saveNow();
  clearTimeout(posTimer);
  clearTimeout(hintTimer);
  cancelTopGuard();
  resetImageObserver();
  if (offActiveScroll) offActiveScroll();
  if (offSaveScroll) offSaveScroll();
  window.removeEventListener('pagehide', saveNow);
  document.removeEventListener('visibilitychange', onVisibility);
  window.removeEventListener('keydown', onKey);
  window.removeEventListener('wheel', cancelTopGuard);
  window.removeEventListener('touchstart', cancelTopGuard);
  window.removeEventListener('keydown', cancelTopGuard);
  document.removeEventListener('copy', onCopy);
  document.removeEventListener('click', onClick);
  // 组件卸载时若有灯箱残留，恢复页面滚动
  document.body.style.overflow = '';
});
</script>

<template>
  <!-- 先渲染内容：切换文章时保留旧内容可见，避免整屏闪"加载中" -->
  <div v-if="doc" ref="layoutRef" class="doc-layout doc-fade-in">
    <article ref="articleRef" class="doc-article" :style="articleStyle">
      <!-- 拖拽手柄：贴在卡片右边缘，拖动改宽度，双击恢复铺满 -->
      <button
        class="doc-resizer"
        type="button"
        title="拖动调整正文宽度，双击恢复铺满"
        aria-label="拖动调整正文宽度"
        @pointerdown="startDocResize"
        @dblclick="resetDocWidth"
      ></button>
      <!-- 发布/更新时间信息条 -->
      <DocMeta :published-at="doc.publishedAt" :updated-at="doc.updatedAt" :author="doc.author" />
      <!-- 加密文档提示条：仅解锁后的加密文档显示，可关闭 -->
      <div v-if="doc.protected && showProtectedNotice" class="protected-notice" role="note">
        <svg class="protected-notice-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path>
          <line x1="12" y1="9" x2="12" y2="13"></line>
          <line x1="12" y1="17" x2="12.01" y2="17"></line>
        </svg>
        <span class="protected-notice-text">您正在访问的是加密文档，本文档不允许任何形式的转发及二创，包括但不限于转发给其他人、发布到其他网站或平台等，谢谢配合。</span>
        <button class="protected-notice-close" type="button" aria-label="关闭提示" @click="showProtectedNotice = false">×</button>
      </div>
      <!-- 标题由 markdown-body 里的 h1 自然渲染，避免重复 -->
      <div class="markdown-body" v-html="doc.html"></div>
      <!-- 正文尾部扩展区（首页用于渲染「最近动态」） -->
      <slot name="after-content"></slot>
      <nav class="doc-nav">
        <button v-if="doc.prev" class="nav-btn" @click="onNavClick(doc.prev)">
          <span class="nav-btn-label">上一篇：{{ doc.prev.name }}</span>
          <!-- 外链型文档：标题后显示外链标识 -->
          <svg
            v-if="doc.prev.redirect"
            class="nav-btn-link"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2.5"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path>
            <polyline points="15 3 21 3 21 9"></polyline>
            <line x1="10" y1="14" x2="21" y2="3"></line>
          </svg>
        </button>
        <span v-else />
        <button v-if="doc.next" class="nav-btn" @click="onNavClick(doc.next)">
          <span class="nav-btn-label">下一篇：{{ doc.next.name }}</span>
          <!-- 外链型文档：标题后显示外链标识 -->
          <svg
            v-if="doc.next.redirect"
            class="nav-btn-link"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2.5"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path>
            <polyline points="15 3 21 3 21 9"></polyline>
            <line x1="10" y1="14" x2="21" y2="3"></line>
          </svg>
        </button>
      </nav>
    </article>
    <aside v-if="doc.toc && doc.toc.length" ref="tocRef" class="doc-toc">
      <div class="toc-title">本页目录</div>
      <TocNode
        :nodes="tocTree"
        :active-id="activeId"
        :collapsed="collapsed"
        @toggle="onToggleToc"
        @scroll="scrollToHeading"
      />
    </aside>
  </div>
  <div v-else class="doc-placeholder">请从左侧选择一篇文档</div>

  <!-- 正文外链跳转确认弹窗（含安全域名判断） -->
  <RedirectConfirm v-model="showRedirect" :url="redirectUrl" @confirm="onRedirectConfirm" />

  <!-- 回到上次阅读位置提示：teleport 到 body，避免被正文卡片的 overflow/渐显位移影响定位 -->
  <teleport to="body">
    <Transition name="resume-fade">
      <div v-if="resumeHint" class="read-resume" role="status">
        <span>已回到上次阅读位置</span>
        <button type="button" class="read-resume-btn" @click="backToTop">回到顶部</button>
      </div>
    </Transition>
  </teleport>

  <!-- 图片灯箱：@wheel.prevent 拦截整个蒙层的滚轮，保证背景页面不被滑动 -->
  <teleport to="body">
    <div v-if="lightboxSrc" class="lightbox-overlay" @click="closeLightbox" @wheel.prevent>
      <div class="lightbox-stage" @click.stop>
        <img
          :src="lightboxSrc"
          class="lightbox-img"
          :style="{ transform: `scale(${scale})` }"
          alt="预览"
          @wheel="onWheel"
        />
      </div>
      <button class="lightbox-close" title="关闭" aria-label="关闭" @click.stop="closeLightbox">×</button>
      <div class="lightbox-hint">滚轮缩放 · 点击空白关闭</div>
    </div>
  </teleport>
</template>
