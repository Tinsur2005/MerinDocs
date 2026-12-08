import { createRouter, createWebHistory } from 'vue-router';
import HomeView from '../views/HomeView.vue';
import DocView from '../views/DocView.vue';
import NotFoundView from '../views/NotFoundView.vue';
import { showViewLoading } from '../loading';

const routes = [
  { path: '/', name: 'home', component: HomeView },
  // 短链入口：/p/{短码}；文档内容一致，只是地址更短
  { path: '/p/:slug', name: 'doc-slug', component: DocView },
  // 老链接兼容：历史分享 / 外部引用仍是中文长路径，进来后自动换成短链
  { path: '/doc/:docPath(.*)', name: 'doc', component: DocView },
  { path: '/:pathMatch(.*)*', name: 'notfound', component: NotFoundView },
];

const router = createRouter({
  history: createWebHistory(),
  routes,
});

/** 视图类型：短链与长路径都是文档视图，切换时不应触发跨视图遮罩 */
function viewKind(name) {
  if (name === 'home') return 'home';
  if (name === 'notfound') return 'notfound';
  return 'doc';
}

// 跨视图切换（首页↔文档等）：路由确认前先显示全局遮罩，盖在当前视图上转圈，
// 由目标视图内容就绪后 hideViewLoading() 隐藏——避免旧视图先卸载、转圈盖在空白上；
// 同视图内切换（文档↔文档、长路径↔短链）不触发，由组件自己管理遮罩
router.beforeEach((to, from) => {
  if (viewKind(to.name) !== viewKind(from.name)) showViewLoading();
});

export default router;
