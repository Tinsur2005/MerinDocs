<script setup>
import { ref, onMounted } from 'vue';
import { RouterLink } from 'vue-router';
import RedirectConfirm from './RedirectConfirm.vue';
import { getRecent } from '../api';

const items = ref([]);

// 外链型笔记：与侧边栏一致，先弹确认窗，确认后新标签打开
const redirectUrl = ref('');
const showRedirect = ref(false);

onMounted(async () => {
  try {
    const data = await getRecent();
    items.value = (data.items || []).slice(0, 5);
  } catch (e) {
    console.error('加载最近动态失败', e);
  }
});

/** 外链笔记拦截默认跳转；普通文档交给 RouterLink */
function onLinkClick(item, e) {
  if (!item.redirect) return;
  e.preventDefault();
  redirectUrl.value = item.redirect;
  showRedirect.value = true;
}

function onRedirectConfirm() {
  window.open(redirectUrl.value, '_blank');
  showRedirect.value = false;
}

/** ISO → 今年的显示「12月7日」，往年的带年份 */
function formatDay(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const md = `${d.getMonth() + 1}月${d.getDate()}日`;
  return d.getFullYear() === new Date().getFullYear() ? md : `${d.getFullYear()}年${md}`;
}
</script>

<template>
  <section v-if="items.length" class="recent-inline" aria-label="最近动态">
    <h3 class="recent-inline-title">最近动态</h3>
    <div class="recent-timeline">
      <span class="recent-timeline-rail" aria-hidden="true"></span>
      <ol class="recent-timeline-list">
        <li v-for="item in items" :key="item.path" class="recent-timeline-item">
          <span class="recent-timeline-dot" aria-hidden="true"></span>
          <!-- 外链笔记渲染为 <a>，普通笔记用 RouterLink -->
          <component
            :is="item.redirect ? 'a' : RouterLink"
            class="recent-timeline-link"
            v-bind="
              item.redirect
                ? { href: item.redirect }
                : item.slug
                  ? { to: { name: 'doc-slug', params: { slug: item.slug } } }
                  : { to: { name: 'doc', params: { docPath: item.path } } }
            "
            @click="onLinkClick(item, $event)"
          >
            <span class="recent-timeline-name">{{ item.name }}</span>
            <span v-if="item.category" class="recent-timeline-tag">{{ item.category }}</span>
            <span class="recent-timeline-date">{{ formatDay(item.updatedAt) }}</span>
            <span class="recent-timeline-status" :class="item.isNew ? 'is-new' : 'is-update'">
              {{ item.isNew ? '发布' : '更新' }}
            </span>
          </component>
        </li>
      </ol>
    </div>

    <RedirectConfirm v-model="showRedirect" :url="redirectUrl" @confirm="onRedirectConfirm" />
  </section>
</template>

