import { ref } from 'vue';

/**
 * 当前打开文档的真实相对路径。
 * 短链模式下路由里只有短码，侧边栏拿不到路径做高亮 / 祖先展开，
 * 因此由 DocView 在文档加载成功后写入，离开文档页时清空。
 */
export const currentDocPath = ref('');
