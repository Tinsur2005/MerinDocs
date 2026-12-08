<script setup>
import { ref, onBeforeUnmount } from 'vue';
import { showToast } from '../toast';

/**
 * 文章分享按钮：右下角悬浮，与昼夜切换按钮竖排同组（位于其正上方）。
 * 点击复制「标题 + 短链」，方便直接粘贴到聊天窗口。
 */
const props = defineProps({
  // 文章标题；为空时退回浏览器标签页标题
  title: { type: String, default: '' },
});

// 复制成功后短暂切成对勾图标，给出即时反馈
const copied = ref(false);
let resetTimer = 0;
onBeforeUnmount(() => clearTimeout(resetTimer));

/**
 * 写剪贴板：https / localhost 用 Clipboard API；
 * 内网 http 访问不是安全上下文，Clipboard API 不可用，回退到 execCommand
 */
async function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      /* 继续走回退方案 */
    }
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

async function onShare() {
  const title = props.title || document.title;
  // 只取 origin + pathname：清掉 hl/anchor 这类定位参数，分享出去的是干净的短链
  const url = window.location.origin + window.location.pathname;
  const ok = await copyText(`标题：${title}\n链接：${url}\n`);
  if (!ok) {
    showToast('复制失败，请从地址栏手动复制链接');
    return;
  }
  copied.value = true;
  showToast('链接已复制，可直接粘贴分享');
  clearTimeout(resetTimer);
  resetTimer = setTimeout(() => (copied.value = false), 1600);
}
</script>

<template>
  <button
    class="share-toggle"
    :class="{ 'is-copied': copied }"
    :title="copied ? '已复制到剪贴板' : '复制本页链接'"
    :aria-label="copied ? '已复制到剪贴板' : '复制本页链接'"
    @click="onShare"
  >
    <!-- 复制成功后短暂显示对勾 -->
    <svg
      v-if="copied"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <polyline points="20 6 9 17 4 12"></polyline>
    </svg>
    <svg
      v-else
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <circle cx="18" cy="5" r="3"></circle>
      <circle cx="6" cy="12" r="3"></circle>
      <circle cx="18" cy="19" r="3"></circle>
      <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line>
      <line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line>
    </svg>
  </button>
</template>
