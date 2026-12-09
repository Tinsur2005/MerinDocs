/**
 * 自定义站点统计代码注入。
 * 配置项来自 server/site.config.json 的 analytics 字段（或 server/analytics.html），
 * 可以整段粘贴第三方统计脚本（51LA / 百度统计 / Google Analytics / Umami 等），
 * 支持外链脚本与内联脚本，按原顺序依次执行。
 * 只注入一次：同一段代码重复调用不会重复执行。
 */

let injectedCode = '';

/**
 * 重建并执行单个节点。
 * DOMParser 解析出来的 <script> 直接 append 不会执行，必须重建元素并带上原有属性，
 * 外链脚本才会按 src 去拉取、内联脚本才会执行。
 * 外链脚本返回一个 Promise：等它加载完（成功或失败）再继续下一个节点，
 * 否则后面依赖它的内联脚本（如 LA.init / gtag 配置）会先跑而报未定义。
 */
function mountNode(node) {
  if (node.nodeType === Node.COMMENT_NODE) return Promise.resolve();

  // 纯空白文本节点直接跳过，避免往页面塞无用节点
  if (node.nodeType === Node.TEXT_NODE) {
    if (!node.textContent.trim()) return Promise.resolve();
    document.body.appendChild(document.createTextNode(node.textContent));
    return Promise.resolve();
  }

  if (node.nodeType !== Node.ELEMENT_NODE) return Promise.resolve();

  if (node.tagName !== 'SCRIPT') {
    document.body.appendChild(node.cloneNode(true));
    return Promise.resolve();
  }

  const el = document.createElement('script');
  for (const attr of Array.from(node.attributes)) el.setAttribute(attr.name, attr.value);
  el.dataset.siteAnalytics = '1';
  el.textContent = node.textContent || '';

  const hasSrc = !!el.getAttribute('src');
  if (!hasSrc) {
    document.body.appendChild(el);
    return Promise.resolve();
  }

  const loaded = new Promise((resolve) => {
    const done = () => resolve();
    el.addEventListener('load', done, { once: true });
    el.addEventListener('error', done, { once: true });
    // 外链挂了也不能卡死后续脚本
    setTimeout(done, 5000);
  });
  document.body.appendChild(el);
  return loaded;
}

/**
 * 注入统计代码。顺序执行，失败不抛错（统计失效不该影响站点本身）。
 */
export async function injectAnalytics(code) {
  const html = typeof code === 'string' ? code.trim() : '';
  if (!html || html === injectedCode) return;
  injectedCode = html;

  let parsed;
  try {
    parsed = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  } catch (e) {
    console.error('[analytics] 统计代码解析失败：', e);
    return;
  }

  for (const node of Array.from(parsed.body.childNodes)) {
    try {
      await mountNode(node);
    } catch (e) {
      console.error('[analytics] 统计代码执行失败：', e);
    }
  }
}
