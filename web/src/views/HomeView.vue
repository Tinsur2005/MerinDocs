<script setup>
import { ref, onMounted } from 'vue';
import DocContent from '../components/DocContent.vue';
import RecentUpdates from '../components/RecentUpdates.vue';
import ProgressBar from '../components/ProgressBar.vue';
import { getHome, getCachedHome } from '../api';
import { siteConfig } from '../siteConfig';
import { hideViewLoading } from '../loading';
import { showToast } from '../toast';

const doc = ref(null);
const loading = ref(true);
const missing = ref(false);
// 首页内容加载失败（断网等）与「真的没有 README.md」要区分开
const offline = ref(false);

function applyHome(data) {
  doc.value = {
    title: data.title,
    html: data.html,
    toc: data.toc,
    category: '',
    prev: null,
    next: null,
  };
}

// 取首页内容：命中缓存即时渲染；失败时区分「网络异常」与「没有 README.md」
async function loadHome() {
  loading.value = true;
  missing.value = false;
  offline.value = false;
  const hit = getCachedHome();
  if (hit) {
    if (hit.exists) applyHome(hit);
    else missing.value = true;
    loading.value = false;
    hideViewLoading();
    return;
  }
  try {
    const data = await getHome();
    if (data.exists) applyHome(data);
    else missing.value = true;
  } catch (e) {
    console.error('加载首页失败', e);
    const status = e && e.response ? e.response.status : 0;
    if (status === 404) missing.value = true;
    else {
      offline.value = true;
      showToast('请求失败，请检查网络连接或稍后再试');
    }
  } finally {
    loading.value = false;
    // 首页内容已就绪：收起跨视图切换的全局遮罩
    hideViewLoading();
  }
}

onMounted(() => {
  // 回到首页时，浏览器标题恢复为站点标题（来自 site.config.json）
  document.title = siteConfig.value.siteTitle;
  // 跨视图切换时可能已预取过首页（getHome 预热缓存）：命中则即时渲染，不再等网络
  loadHome();
});
</script>

<template>
  <ProgressBar :loading="loading" />
  <!-- 加载遮罩：与文档页同款样式，首页加载 / 首页与文档间切换的转圈体验保持一致 -->
  <Transition name="overlay-fade">
    <div v-if="loading" class="doc-loading-overlay">
      <div class="doc-loading-center">
        <div class="spinner" aria-hidden="true"></div>
        <p>加载中…</p>
      </div>
    </div>
  </Transition>
  <DocContent v-if="doc" :doc="doc">
    <!-- 正文下方的最近动态（站点统计只在页脚展示） -->
    <template #after-content>
      <RecentUpdates />
    </template>
  </DocContent>
  <div v-if="!loading && missing" class="doc-placeholder">
    尚未创建 README.md，请在 note 目录添加首页内容。
  </div>
  <!-- 网络异常：区别于「没有 README.md」，提供重试入口 -->
  <div v-else-if="!loading && offline" class="doc-offline">
    <p class="doc-offline-title">请求失败，请检查网络连接或稍后再试</p>
    <p class="doc-offline-desc">首页内容暂时无法加载，网络恢复后可点击下方按钮重试。</p>
    <button type="button" class="doc-offline-btn" @click="loadHome">重新加载</button>
  </div>
</template>
