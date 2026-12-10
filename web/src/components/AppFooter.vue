<script setup>
import { ref, onMounted, computed } from 'vue';
import { siteConfig } from '../siteConfig';
import { reportVisit, getStats } from '../api';

const year = new Date().getFullYear();

/**
 * 页脚站点统计：已发布篇数、累计字数、总访问人次，纯文字展示。
 * 页面加载上报一次访问（服务端按 IP + UA 当天去重），上报失败退回只读接口，两者都失败则不展示。
 */
const stats = ref(null);

const statsText = computed(() => {
  if (!stats.value) return '';
  const docs = Number(stats.value.docs) || 0;
  const chars = Number(stats.value.chars) || 0;
  const charsText = chars >= 10000 ? `${(chars / 10000).toFixed(1)} 万字` : `${chars} 字`;
  const visits = (Number(stats.value.visits) || 0).toLocaleString('zh-CN');
  return `已发布 ${docs} 篇 · 共 ${charsText} · 总访问 ${visits} 人次`;
});

onMounted(async () => {
  try {
    stats.value = await reportVisit();
  } catch (e) {
    try {
      stats.value = await getStats();
    } catch (err) {
      console.error('加载站点统计失败', err);
    }
  }
});
</script>

<template>
  <footer class="app-footer">
    <div class="app-footer-inner">
      <p v-if="statsText" class="footer-stats">{{ statsText }}</p>
      <p class="footer-line">
        Copyright © {{ year }}
        <a
          v-if="siteConfig.footer.copyrightText"
          :href="siteConfig.footer.copyrightUrl || '#'"
          target="_blank"
          rel="noopener"
          style="color:var(--color-text-secondary);text-decoration:none;"
        >{{ siteConfig.footer.copyrightText }}</a>
        All rights reserved
      </p>
      <p class="footer-line">
        Powered By
        <a
          v-if="siteConfig.footer.poweredByText"
          class="footer-link"
          :href="siteConfig.footer.poweredByUrl || '#'"
          target="_blank"
          rel="noopener"
        >{{ siteConfig.footer.poweredByText }}</a>
      </p>

      <div
        v-if="siteConfig.footer.beian.icpText || siteConfig.footer.beian.gonganText"
        class="footer-beian"
      >
        <a
          v-if="siteConfig.footer.beian.icpText"
          class="beian-ico"
          target="_blank"
          :href="siteConfig.footer.beian.icpUrl || 'https://beian.miit.gov.cn/'"
          rel="nofollow"
          :title="siteConfig.footer.beian.icpText"
        >{{ siteConfig.footer.beian.icpText }}</a>
        <a
          v-if="siteConfig.footer.beian.gonganText"
          :href="siteConfig.footer.beian.gonganUrl || '#'"
          rel="noreferrer"
          target="_blank"
        >
          <img
            v-if="siteConfig.footer.beian.gonganIcon"
            :src="siteConfig.footer.beian.gonganIcon"
            alt="公安备案图标"
            style="width:15px;height:auto;vertical-align:middle;margin:0 4px;"
          >
          {{ siteConfig.footer.beian.gonganText }}
        </a>
      </div>
    </div>
  </footer>
</template>
