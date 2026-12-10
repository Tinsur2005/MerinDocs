<script setup>
import { ref, watch, onBeforeUnmount } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import DocContent from '../components/DocContent.vue';
import PasswordGate from '../components/PasswordGate.vue';
import PdfViewer from '../components/PdfViewer.vue';
import ProgressBar from '../components/ProgressBar.vue';
import RedirectConfirm from '../components/RedirectConfirm.vue';
import ShareButton from '../components/ShareButton.vue';
import NotFoundView from './NotFoundView.vue';
import { getDoc, getDocBySlug, getCachedDoc, cacheDoc, slugOfPath, pathOfSlug } from '../api';
import { siteConfig } from '../siteConfig';
import { hideViewLoading } from '../loading';
import { currentDocPath } from '../currentDoc';
import { markProgrammaticScroll } from '../scrollIntent';
import { takeResumeSlot } from '../readingPos';
import { pageScrollTop, scrollPageTo } from '../pageScroll';
import { showToast } from '../toast';

const route = useRoute();
const router = useRouter();
const doc = ref(null);
const loading = ref(false);
// 两种失败要分开：文档真的不存在（404）与网络异常（断网/超时），后者不能渲染成 404
const notFound = ref(false);
const offline = ref(false);

// 阅读位置只在本次页面加载后"第一次进入文档视图"时还原：
// 刷新 / 重新打开 = 还原；站内切换文章、回看旧文章 = 一律从顶部开始
const resumeAllowed = takeResumeSlot();

// 加载序号：快速连续切换时只认最后一次请求，避免旧响应覆盖新内容
let loadSeq = 0;
// 加载遮罩的最短展示时长，避免缓存命中也“秒开”显得太突兀
const MIN_LOADING_MS = 300;
// 已加载（或正在加载）的文档标识：s:短码 / p:相对路径。
// 老链接换成短链后路由会再触发一次 watch，靠它跳过重复请求
let loadedKey = '';

async function load() {
  const slug = route.params.slug || '';
  const docPath = route.params.docPath || '';
  if (!slug && !docPath) return;
  const key = slug ? `s:${slug}` : `p:${docPath}`;
  if (key === loadedKey) return;
  loadedKey = key;

  const seq = ++loadSeq;
  loading.value = true;
  notFound.value = false;
  offline.value = false;
  // 侧边栏高亮用真实路径：短链入口先查本地反查表，命中即可在加载期间就高亮
  currentDocPath.value = docPath || pathOfSlug(slug) || '';
  // 不"先跳回顶部再加载"：遮罩覆盖当前滚动位置即可（sticky 居中），
  // 新内容就绪后由 DocContent 在渲染时滚回顶部
  // 最短展示时长与请求并行计时：即使命中缓存，遮罩也至少停留一小会儿
  const minDelay = new Promise((r) => setTimeout(r, MIN_LOADING_MS));
  try {
    // 老链接先查本地对照表：命中短码就能复用会话缓存与已保存的密码令牌
    const cacheSlug = slug || slugOfPath(docPath);
    const hit = cacheSlug ? getCachedDoc(cacheSlug) : null;
    const data = hit || (slug ? await getDocBySlug(slug) : await getDoc(docPath));
    if (seq !== loadSeq) return;

    cacheDoc(data);
    currentDocPath.value = data.path || docPath;

    // 老链接（/doc/中文路径）：拿到短码后把地址栏换成短链。
    // replace 不新增历史，返回键行为不变；query 原样保留，搜索定位不丢
    if (!slug && data.slug) {
      loadedKey = `s:${data.slug}`;
      router.replace({ name: 'doc-slug', params: { slug: data.slug }, query: { ...route.query } });
    }

    // 新视图首次挂载且命中缓存（如跨视图预加载后跳转）：直接显示，
    // 不等待最短时长，避免旧视图已卸载、这里却还在转圈的"空白+遮罩"空档
    if (hit && !doc.value) {
      doc.value = data;
      setDocTitle(data.title);
      return;
    }
    await minDelay;
    if (seq !== loadSeq) return;
    // 新文档就绪：同帧切换内容并关闭遮罩，形成“遮罩淡出 + 新内容渐显”的过渡
    doc.value = data;
    setDocTitle(data.title);
  } catch (e) {
    if (seq !== loadSeq) return;
    console.error('加载文档失败', e);
    loadedKey = '';
    const status = e && e.response ? e.response.status : 0;
    if (status === 404) {
      // 服务端明确回了 404：文档确实不存在，才展示 404 页
      doc.value = null;
      currentDocPath.value = '';
      notFound.value = true;
      document.title = `404 - ${siteConfig.value.navbar.title}`;
    } else {
      // 没有响应（断网 / 超时）或服务端异常：判定为网络问题，保留已显示的旧内容
      offline.value = true;
      showToast('请求失败，请检查网络连接或稍后再试');
    }
  } finally {
    if (seq === loadSeq) {
      loading.value = false;
      // 内容已就绪（或 404）：收起跨视图切换的全局遮罩
      hideViewLoading();
    }
  }
}

// 网络恢复后手动重试：清掉已加载标记，让 load() 重新请求同一篇
function retry() {
  loadedKey = '';
  offline.value = false;
  load();
}

// 文档页浏览器标题 = 笔记标题 + " - " + 导航栏标题（来自 site.config.json 的 navbar.title）
function setDocTitle(title) {
  document.title = title ? `${title} - ${siteConfig.value.navbar.title}` : siteConfig.value.siteTitle;
}

// 短链与长路径两种入口统一走 load()，具体取哪种由路由参数决定
watch(
  () => [route.params.slug, route.params.docPath],
  () => load(),
  { immediate: true }
);

// 搜索结果定位：hl = 要高亮的关键词，anchor = 命中小节序号（toc-{n}）
const hlQuery = ref(route.query.hl || '');
const anchorIndex = ref(route.query.anchor != null && route.query.anchor !== '' ? Number(route.query.anchor) : null);

// 同一篇文档内的定位变化（docPath 不变、仅 query 变，如反复点不同搜索结果）：
// 更新传给 DocContent 的 props，由它重新高亮 + 滚动
watch(
  () => [route.query.hl, route.query.anchor],
  ([hl, anchor]) => {
    hlQuery.value = hl || '';
    anchorIndex.value = anchor != null && anchor !== '' ? Number(anchor) : null;
  }
);

// 上一篇/下一篇：先丝滑滚回顶部，真正滚到顶后再加载新文章
// 用 rAF 手动动画而非依赖 scrollend/超时：长页面滚动耗时长也不会提前跳转
let scrollRaf = 0;
onBeforeUnmount(() => {
  cancelAnimationFrame(scrollRaf);
  currentDocPath.value = '';
});

function smoothScrollTop(done) {
  const startY = pageScrollTop();
  // 已在顶部：直接跳转
  if (startY <= 1) {
    done();
    return;
  }
  // 这段归顶是代码驱动的，别让阅读位置记成"用户自己滚到了顶部"，否则已读进度会被清掉
  markProgrammaticScroll(1600);
  // 系统开启「减少动态效果」：直接跳到顶部再跳转
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    scrollPageTo(0);
    done();
    return;
  }
  const startTime = performance.now();
  // 滚动耗时随距离增长但封顶，避免超长页面拖太久
  const duration = Math.min(800, 150 + startY * 0.1);
  const ease = (t) => 1 - Math.pow(1 - t, 3); // easeOutCubic
  const step = (now) => {
    const progress = Math.min(1, (now - startTime) / duration);
    scrollPageTo(startY * (1 - ease(progress)));
    if (progress < 1) {
      scrollRaf = requestAnimationFrame(step);
    } else {
      scrollPageTo(0); // 收尾对齐到顶
      done();
    }
  };
  scrollRaf = requestAnimationFrame(step);
}

// 上一篇/下一篇：先丝滑滚回顶部，滚动结束后再跳转加载
const redirectUrl = ref('');
const showRedirect = ref(false);

function goRel(p) {
  if (!p) return;
  // 链接型笔记：先弹窗确认，确认后再新标签页跳转，不打开 md
  if (p.redirect) {
    redirectUrl.value = p.redirect;
    showRedirect.value = true;
    return;
  }
  // 上下篇优先用短码跳转，保持地址栏始终是短链；无短码（异常数据）时退回长路径
  const target = p.slug
    ? { name: 'doc-slug', params: { slug: p.slug } }
    : { name: 'doc', params: { docPath: p.path } };
  smoothScrollTop(() => router.push(target));
}

function onRedirectConfirm() {
  window.open(redirectUrl.value, '_blank');
  showRedirect.value = false;
}

// 密码校验通过：直接用解锁响应替换为正文（已在 API 层完成缓存与令牌持久化）
function onUnlocked(data) {
  doc.value = data;
  currentDocPath.value = data.path || currentDocPath.value;
  setDocTitle(data.title);
}
</script>

<template>
  <!-- 加载进度条：与遮罩同现同隐，固定在页面最顶端 -->
  <ProgressBar :loading="loading" />
  <!-- 加载遮罩：fixed 盖在整页上，半透明隐约透出旧文档，新文档就绪后淡出 -->
  <Transition name="overlay-fade">
    <div v-if="loading" class="doc-loading-overlay">
      <div class="doc-loading-center">
        <div class="spinner" aria-hidden="true"></div>
        <p>加载中…</p>
      </div>
    </div>
  </Transition>

  <!-- PDF 文档：浏览器内置预览 -->
  <PdfViewer v-if="doc && doc.kind === 'pdf'" :doc="doc" @navigate="goRel" />
  <!-- 加密文档：先显示密码输入页，解锁后替换为正文 -->
  <PasswordGate
    v-else-if="doc && doc.locked"
    :doc-path="doc.path || route.params.docPath"
    :title="doc.title"
    @unlocked="onUnlocked"
  />
  <!-- 切换文档时旧文档保留在页面下方，新文档就绪后内容替换并渐显 -->
  <DocContent
    v-else-if="doc"
    :doc="doc"
    :highlight="hlQuery"
    :anchor="anchorIndex"
    :resume="resumeAllowed"
    @navigate="goRel"
  />
  <!-- 文档确实不存在：404 -->
  <NotFoundView v-else-if="notFound" />
  <!-- 网络异常：给出明确提示与重试入口，而不是伪装成 404 -->
  <div v-else-if="offline" class="doc-offline">
    <p class="doc-offline-title">请求失败，请检查网络连接或稍后再试</p>
    <p class="doc-offline-desc">这篇笔记暂时无法加载，网络恢复后可点击下方按钮重试。</p>
    <button type="button" class="doc-offline-btn" @click="retry">重新加载</button>
  </div>

  <!-- 文章分享：右下角悬浮，与昼夜切换按钮同组；加密文档阅读中不提供分享 -->
  <ShareButton v-if="doc && !doc.locked" :title="doc.title" />

  <!-- 外链跳转确认弹窗 -->
  <RedirectConfirm v-model="showRedirect" :url="redirectUrl" @confirm="onRedirectConfirm" />
</template>
