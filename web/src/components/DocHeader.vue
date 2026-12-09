<script setup>
import { ref, onMounted, onBeforeUnmount, watch, nextTick } from 'vue';
import { useRoute } from 'vue-router';
import { siteConfig } from '../siteConfig';
import { showToast } from '../toast';

defineEmits(['toggle-sidebar']);

const route = useRoute();

// 导航按钮的 url 以 / 开头视为站内路由（router-link），否则为外链（<a>）
function isInternal(url) {
  return typeof url === 'string' && url.startsWith('/');
}

// 已在文档首页时点击「文档首页」按钮：拦截跳转并弹提示
function onNavClick(b, e) {
  if (!isInternal(b.url)) return;
  if (route.name === 'home' && route.path === b.url) {
    e.preventDefault();
    showToast('已经在首页啦！');
  }
}

// 品牌区 + 两个按钮放不下一整行时，把「返回博客 / 文档首页」折叠成「更多」下拉
const compact = ref(false);
const dropOpen = ref(false);
const headerRef = ref(null);
const brandRef = ref(null);
const navRef = ref(null);
const probeRef = ref(null);
const menuBtnRef = ref(null);
const dropRef = ref(null);

function measure() {
  const header = headerRef.value;
  const brand = brandRef.value;
  const probe = probeRef.value;
  if (!header || !brand || !probe) return;

  const cs = getComputedStyle(header);
  const pad = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
  const navGap = parseFloat(getComputedStyle(navRef.value).columnGap) || 0;
  const mb = menuBtnRef.value;
  const menuW = mb && mb.offsetWidth > 0 ? mb.offsetWidth + 12 : 0;

  // 探针整块是"收缩适应"宽度，中文会被逐字换行压得很窄；逐个按钮取宽才是完整展开所需
  let need = brand.getBoundingClientRect().width + menuW + pad + 4;
  const kids = probe.children;
  for (let i = 0; i < kids.length; i++) {
    need += kids[i].getBoundingClientRect().width;
    if (i) need += navGap;
  }

  compact.value = need > header.clientWidth;
}

function onDocClick(e) {
  if (dropRef.value && !dropRef.value.contains(e.target)) dropOpen.value = false;
}

let ro = null;

onMounted(() => {
  measure();
  window.addEventListener('resize', measure);
  document.addEventListener('click', onDocClick);
  // 字体加载完、地址栏收放、旋转屏幕都会改变可用宽度，交给 ResizeObserver 兜底
  if (typeof ResizeObserver !== 'undefined' && headerRef.value) {
    ro = new ResizeObserver(() => measure());
    ro.observe(headerRef.value);
  }
});

// 导航按钮文案来自站点配置（异步加载），变了要重新量一次
watch(
  () => siteConfig.value.navbar.buttons,
  () => nextTick(measure),
  { deep: true, flush: 'post' }
);

onBeforeUnmount(() => {
  window.removeEventListener('resize', measure);
  document.removeEventListener('click', onDocClick);
  if (ro) {
    ro.disconnect();
    ro = null;
  }
});
</script>

<template>
  <header ref="headerRef" class="header">
    <button ref="menuBtnRef" class="menu-btn" @click="$emit('toggle-sidebar')" aria-label="菜单">
      <span></span><span></span><span></span>
    </button>
    <div ref="brandRef" class="header-brand">
      <img class="header-logo-img header-logo-light" src="/logo.png" :alt="siteConfig.navbar.title" @load="measure" />
      <img class="header-logo-img header-logo-dark" src="/logo-dark.png" alt="" aria-hidden="true" @load="measure" />
    </div>
    <nav ref="navRef" class="header-nav">
      <!-- 空间足够：按钮平铺 -->
      <template v-if="!compact">
        <template v-for="b in siteConfig.navbar.buttons" :key="b.text">
          <router-link
            v-if="isInternal(b.url)"
            class="header-link"
            :to="b.url"
            @click="onNavClick(b, $event)"
          >{{ b.text }}</router-link>
          <a v-else class="header-link" :href="b.url" :target="b.target || '_blank'" rel="noopener">{{ b.text }}</a>
        </template>
      </template>
      <!-- 空间不足：合并为一个下拉 -->
      <div v-else ref="dropRef" class="header-drop">
        <button class="header-drop-btn" type="button" @click="dropOpen = !dropOpen">
          更多 ▾
        </button>
        <div v-if="dropOpen" class="header-drop-menu">
          <template v-for="b in siteConfig.navbar.buttons" :key="b.text">
            <router-link
              v-if="isInternal(b.url)"
              class="header-drop-item"
              :to="b.url"
              @click="dropOpen = false; onNavClick(b, $event)"
            >{{ b.text }}</router-link>
            <a
              v-else
              class="header-drop-item"
              :href="b.url"
              :target="b.target || '_blank'"
              rel="noopener"
              @click="dropOpen = false"
            >{{ b.text }}</a>
          </template>
        </div>
      </div>

      <!-- 测量探针：始终保留按钮完整宽度，不参与布局 -->
      <span ref="probeRef" class="header-nav-probe" aria-hidden="true">
        <template v-for="b in siteConfig.navbar.buttons" :key="'p' + b.text">
          <router-link v-if="isInternal(b.url)" class="header-link" :to="b.url">{{ b.text }}</router-link>
          <a v-else class="header-link" :href="b.url" :target="b.target || '_blank'" rel="noopener">{{ b.text }}</a>
        </template>
      </span>
    </nav>
  </header>
</template>
