<p align="center">
  <img src="logo.png" width="118" alt="MerinDocs" />
</p>

<h1 align="center">MerinDocs 个人技术文档站</h1>

<p align="center">把 <code>note/</code> 里的 Markdown 笔记变成带分类导航、全文搜索、密码保护的在线文档站 —— 无数据库，一条命令即可跑起来</p>

<p align="center">
  <img src="https://img.shields.io/badge/license-GPL%20v3-blue.svg" alt="license" />
  <img src="https://img.shields.io/badge/Node.js-%E2%89%A520-339933?logo=node.js&logoColor=white" alt="node" />
  <img src="https://img.shields.io/badge/Vue-3.5-42b883?logo=vue.js&logoColor=white" alt="vue" />
  <img src="https://img.shields.io/badge/Express-4.x-000000?logo=express&logoColor=white" alt="express" />
  <img src="https://img.shields.io/badge/Vite-5-646CFF?logo=vite&logoColor=white" alt="vite" />
  <img src="https://img.shields.io/badge/Markdown--it-14-000000?logo=markdown&logoColor=white" alt="markdown" />
  <img src="https://img.shields.io/badge/dev-Tinsur-ff69b4.svg" alt="dev" />
</p>

<p align="center">
  <a href="#-简介">简介</a> ·
  <a href="#-功能特性">功能特性</a> ·
  <a href="#-笔记书写规范">笔记规范</a> ·
  <a href="#-站点配置">站点配置</a> ·
  <a href="#-部署">部署</a> ·
  <a href="#-本地开发">本地开发</a> ·
  <a href="#-在线演示">在线演示</a>
</p>

---

## 📖 简介

MerinDocs 是一个为「个人长期笔记」设计的轻量文档站：笔记就是普通文件夹里的 `.md`，目录结构即侧栏导航，文件名前缀即排序顺序，正文提交记录即「发布于 / 更新于 / 发布者」。没有数据库、没有管理后台、没有封面图，写完 push 就上线。

系统分三块：

| 模块 | 说明 | 技术栈 |
| --- | --- | --- |
| 前端 `web/` | 文档阅读界面：侧栏导航、目录大纲、搜索、深浅主题 | Vue 3 / Vite / Vue Router |
| 后端 `server/` | 扫描笔记目录、预渲染 Markdown、搜索、SEO、单端口托管前端 | Node.js / Express（ESM）/ markdown-it + highlight.js |
| 数据源 `note/` | 纯 Markdown 笔记仓库（可独立建 git 仓库，push 后自动同步） | Git + Markdown + 图片 |

> 后端在生产环境同时托管 `web/dist`，**只跑一个 3000 端口的 Node 进程**即可对外服务；Nginx 只做反向代理。

---

## ✨ 功能特性

**📚 阅读体验**

- 📑 **目录即导航**：`note/` 下的文件夹层级自动变成可折叠侧栏，支持多层嵌套，当前文章所在目录自动展开
- 🗂 **文件名即排序**：`1-`、`2-` 前缀决定同层顺序；同编号的多篇按发布时间先后排列，最新发布排在最下面
- 🧭 **右侧大纲**：按正文标题自动生成 TOC，滚动时高亮当前小节，点击即定位
- 🎨 **深浅双主题**：跟随系统偏好，可手动切换并记住选择；首帧前就应用主题，刷新不闪白
- 📱 **移动端适配**：窄屏侧栏变抽屉、信息条自动换行、代码块横向滑动
- 💾 **阅读位置记忆**：刷新或重新打开会落回上次读到的地方并提示；站内切换文章一律从头开始
- 🖱 **可调导航栏**：PC 端拖拽中间手柄可调宽度（160–420px），点击手柄可整体收起

**🔍 检索与跳转**

- 🔎 **全库全文搜索**：输入即防抖查询，标题命中优先，命中关键词附近截取摘要；点结果直接定位到命中小节并高亮
- 🔗 **短链分享**：每篇文档有稳定短链 `/p/{短码}`（由路径摘要派生，重启/迁移不失效），右下角一键复制「标题 + 链接」
- ⏮ **上一篇 / 下一篇**：按侧栏顺序连续翻阅，切篇前先记下当前进度
- 🧾 **PDF 原文预览**：`.pdf` 放进目录即可，浏览器内分段加载、支持搜索文本

**🔐 访问控制**

- 🔒 **单篇密码保护**：Markdown 首行写 `password(密码)`，该篇即被加密；未解锁只暴露标题，正文与摘要都不下发
- 🛡 **输错冷却**：按「IP + 文档」计数，连续错 5 次冷却 1 分钟，之后每次 5 次冷却 10 → 100 分钟递增，封顶 24 小时
- 🧩 **外链型笔记**：整篇只有一行 URL，点击时弹确认窗、再新标签打开，可直接把站外资源收进同一份目录

**⚙️ 运营与配置**

- ⚙️ **站点配置单文件**：标题、导航按钮、页脚备案、安全外链域名、自定义统计代码都写在 `server/site.config.json`，改完刷新即生效，不用重新构建
- 📊 **自定义统计代码**：整段粘贴 51LA / 百度统计 / Umami / GA 脚本即可注入，也支持单独放在 `analytics.html`
- 🔎 **搜索引擎友好**：首屏 HTML 直出 `<title>`、`og:title/description/image`、`canonical`；自带 `/sitemap.xml` 与 `/robots.txt`；加密文章自动 `noindex`
- 🕘 **首页最近动态**：按 git 更新时间倒序，自动区分「发布」与「更新」（同一天算发布，跨天算更新）
- 📡 **订阅接口**：`/api/subscribe/catalog` 与 `/api/subscribe/manifest` 输出完整目录与内容哈希，供客户端增量同步

**🛠 工程细节**

- 🚀 **零数据库**：目录树、渲染结果、搜索文本、时间戳全部内存缓存，按文件 mtime 自动失效
- ♻️ **热刷新**：`POST /api/refresh` 一次清空全部缓存，新增/修改笔记无需重启
- 🖥 **单端口托管**：API + 图片 + 页面 + SPA 路由回退在一个 Express 实例里，Nginx 一反代即可
- 🧱 **纯后端渲染**：Markdown 在后端预渲染为 HTML，首屏不依赖 JS 解析，长文/多图打开也快

---

## 📝 笔记书写规范

### 目录与文件名

```
note/
├── README.md              # 首页（不进侧栏导航）
├── assets/                 # 图片资源目录（不作为分类展示）
│   └── 1-Docker入门/
│       └── image.png
├── JavaSE/
│   ├── 1-基础语法.md
│   └── 2-集合框架.md
├── Linux/
│   ├── 1-Linux常见指令.md
│   └── 2-SELinux相关.md
└── DataEase-V3/
    ├── 1-部署.md
    └── 2-数据源配置.md
```

| 约定 | 说明 |
| --- | --- |
| 顶层文件夹 | 顺序由 `server/src/config.js` 的 `CATEGORY_ORDER` 决定，未列出的按字母序排后面 |
| 文件夹内文档 | **先按文件名数字前缀升序，同编号再按发布时间升序**（最新发布的在最下面）；文件夹始终排在文档前面 |
| 文件名前缀 | `1-`、`12_`、`3 `、`4.` 都能识别；没有编号的视为 999，排在最后并按发布时间定序 |
| 扩展名 | 只收录 `.md` 与 `.pdf`；其他文件忽略 |
| `assets/` | 图片目录，不参与分类，也不会出现在侧栏 |
| 侧栏显示名 | 文件名去掉扩展名（保留编号前缀）；正文标题另取一级标题 |

### 文章标题

正文第一个 `# 一级标题` 就是文章标题（页面 `<title>`、大纲、SEO 都用它）；没有一级标题时退回文件名。

### 图片

图片建议统一放 `note/assets/` 下，正文用**相对 md 所在目录**的路径引用：

```markdown
![架构图](../assets/1-Docker入门/arch.png)
```

服务端会把相对路径重写到 `/assets/...` 并对越出 `note/` 的路径做拦截，图片自动懒加载。

### 支持的 Markdown 能力

- 代码块按语言高亮，自动加**语言标签、行号和一键复制**按钮（`vue` 走 HTML 高亮规则）
- 任务清单 `- [ ]` / `- [x]` 渲染为只读复选框
- `:warning:` 这类 emoji 短码转成表情（只认短码，不做 `:)` 之类的裸缩写转换）
- 表格、链接、表格内代码、自动识别裸链接等常用语法全支持

### 外链式笔记

整份文件**只有一行 URL**（允许前后空行），这篇笔记就变成「跳转入口」：

```markdown
https://example.com/some-article
```

```markdown
[某篇外站文章](https://example.com/some-article)
```

- 点击侧栏该条目：弹出确认窗 → 确认后**新标签页打开**，不进入文档页
- 在 `site.config.json` 的 `safeDomains` 里列出的域名会显示「安全」样式，否则提示谨慎访问
- 注意：只要文件里还有第二行非空内容，就不再算外链笔记，会按普通 Markdown 渲染

### 密码保护笔记

在文件**第一行**写密码标记，这一行不会显示在正文里：

```markdown
password(你的密码)
# 一篇私人笔记

正文从这里开始……
```

| 细节 | 说明 |
| --- | --- |
| 位置 | 必须是文件开头第一行，独占一行 |
| 括号 | 半角 `()` 和全角 `（）` 都可以 |
| 密码内容 | 非空、不能包含括号、不跨行 |
| 未解锁 | 侧栏只暴露标题，正文、摘要、封面都不下发 |
| 解锁后 | 浏览器持久化保存密码令牌；改了密码，旧令牌自动失效 |
| 防爆破 | 连续输错 5 次冷却 1 分钟，之后每 5 次升级（10 / 100 … 分钟），封顶 24 小时 |
| 搜索收录 | 加密文章不会被搜索引擎收录 |

### 发布时间 / 更新时间 / 发布者

这三个字段都来自 `note/` 的 **git 提交记录**，所以 `note/` 要是一个 git 仓库：

- **发布时间** = 该文件的首次提交时间（`--follow` 追踪改名与移动，目录整理不会把老文章算成新发布）
- **更新时间** = 最近一次提交时间
- **发布者** = 首次提交的作者名
- 没有 git 记录时（比如本地临时文件）退回文件系统时间

首页「最近动态」的口径与此一致：发布与更新**不在同一天**标「更新」，同一天标「发布」。

### 链接形式

| 地址 | 用途 |
| --- | --- |
| `/p/{7~12位短码}` | 站内标准短链，由相对路径派生，重启/迁移不失效；文件改名或移动后短码会变 |
| `/doc/{相对路径}` | 老链接兼容入口（历史分享、外部引用），打开后自动换成短链 |

---

## ⚙️ 站点配置

所有站点级文案都在 **`server/site.config.json`** 里，**改完刷新浏览器即生效**，不需要重新构建、也不需要重启服务。

### 字段说明

| 字段 | 作用 |
| --- | --- |
| `siteTitle` | 浏览器标签页标题、首页 `<title>`、SEO 默认标题 |
| `siteDescription` | 站点描述，用于首页与分享卡片 |
| `safeDomains` | 安全外链域名，逗号分隔；命中时外链确认窗显示「安全」样式 |
| `navbar.title` | 品牌标识的 `alt` 文本（导航栏本身显示的是 LOGO 图片） |
| `navbar.buttons` | 导航栏右侧按钮数组：`text` / `url` / `target`；`url` 以 `/` 开头走站内路由，其余为外链 |
| `footer.copyrightText` / `copyrightUrl` | 页脚版权文案与链接 |
| `footer.poweredByText` / `poweredByUrl` | 页脚 Powered By 文案与链接 |
| `footer.beian.icpText` / `icpUrl` | ICP 备案号与查询链接（留空则不显示） |
| `footer.beian.gonganText` / `gonganUrl` / `gonganIcon` | 公网安备号、查询链接与图标 |
| `analytics` | 自定义统计代码（整段 HTML / `<script>` 片段），留空不注入 |

示例：

```json
{
  "siteTitle": "MerinDocs",
  "siteDescription": "Tinsur 的个人技术文档站",
  "safeDomains": "tinsur.cn,github.com",
  "navbar": {
    "title": "MerinDocs",
    "buttons": [
      { "text": "返回博客", "url": "https://www.tinsur.cn", "target": "_blank" },
      { "text": "文档首页", "url": "/", "target": "_self" }
    ]
  },
  "footer": {
    "copyrightText": "Tinsur",
    "copyrightUrl": "https://www.tinsur.cn",
    "poweredByText": "MerinDocs文档系统",
    "poweredByUrl": "https://github.com/Tinsur2005/MerinDocs",
    "beian": {
      "icpText": "某ICP备00000000号-1",
      "icpUrl": "https://beian.miit.gov.cn/",
      "gonganText": "某公网安备 00000000000000号",
      "gonganUrl": "https://beian.mps.gov.cn/",
      "gonganIcon": ""
    }
  }
}
```

> `_说明` 是以 `_` 开头的注释字段，前端会忽略，可保留。任何字段留空字符串即隐藏对应内容。

### 修改 LOGO

导航栏左上角的品牌标识是**图片字标**（图片里自带站点名文字），不是文字 + 图标，所以换 LOGO 就是换两张图：

| 文件 | 用在哪 |
| --- | --- |
| `web/public/logo.png` | 浅色主题下的导航栏 LOGO |
| `web/public/logo-dark.png` | 深色主题下的导航栏 LOGO（一般是浅色文字版） |

替换步骤：

1. 准备**两张同尺寸**的横版字标（推荐 **501 × 96** 或等比例的 2 倍图），一张深色文字给浅色主题，一张浅色文字给深色主题
2. 覆盖到 `web/public/logo.png` 与 `web/public/logo-dark.png`（保持文件名不变）
3. 顶部导航里的显示高度固定为 **30px**、宽度自适应（见 `web/src/styles/main.css` 的 `.header-logo-img`），所以图片宽高比决定它占多宽——太宽的图在窄屏会把导航按钮挤成「更多 ▾」下拉
4. 重新构建前端：`npm run build`，再刷新页面

> 只有方形图标、没有站点名文字时，建议先在作图工具里拼成「图标 + 站点名」的横版图再替换；否则导航栏只剩一个方标，看不出站名。若想改成「图标 + 文字」两段式布局，需要同时改 `web/src/components/DocHeader.vue` 的品牌区结构和 `main.css` 对应样式。
>
> 另外，`/logo.png` 还被用作分享卡片的默认封面（`og:image`），换成方图时建议用接近 1200 × 630 的横图比例，社交平台展示效果更好。
>
> 顺带说明：**仓库根目录的 `logo.png`（也就是本 README 顶部这张）只用于 README 展示，和站点导航栏无关**，换站点 LOGO 不用动它。

### 添加自定义代码 / 统计代码

`analytics` 字段（或 `server/analytics.html` 文件）里的内容会被**原样注入到页面底部**，适合放 51LA、百度统计、Umami、Google Analytics 这类第三方脚本。

**方式一：直接写进 `site.config.json`**

```json
"analytics": "<script async src=\"https://cloud.umami.is/script.js\" data-website-id=\"xxxx\"></script>"
```

JSON 字符串不能带裸换行，多行脚本要么挤成一行，要么用 `\n` 转义。

**方式二：单独放 `server/analytics.html`（推荐）**

在 `server/` 下新建 `analytics.html`，把第三方平台给的整段代码原样粘进去，换行不用处理：

```html
<script charset="UTF-8" id="LA_COLLECT" src="//sdk.51.la/js-sdk-pro.min.js"></script>
<script>LA.init({id:"你的ID",ck:"你的ID"})</script>
```

这个文件存在时，会覆盖 `site.config.json` 里的 `analytics` 字段。

注入行为说明：

- 空值或文件不存在 → 完全不注入，页面零额外脚本
- 脚本**按原有顺序依次执行**：外链脚本会等加载完成（失败或 5 秒超时也放行）再执行后面的内联脚本，避免 `LA.init is not defined` 这类问题
- 同一段代码只注入一次，站内切页不会重复执行
- 自定义代码只在前端运行，不影响 `/sitemap.xml` 抓取
- ⚠️ 这段代码会被浏览器原样执行，**只粘贴可信来源的脚本**

---

## 🚀 部署

完整版（宝塔面板 + 域名 + HTTPS + pm2 守护 + 笔记自动同步）见 **[deploy.md](deploy.md)**，这里是最小可用流程：

```bash
# 1. 服务器装 Node 20 与 pm2
npm install -g pm2

# 2. 上传项目（不要带 node_modules 和 web/dist）
cd /www/wwwroot/merin-docs

# 3. 装依赖并构建前端（国内外网慢可加 --registry=https://registry.npmmirror.com）
npm run install:all
npm run build

# 4. pm2 启动 + 开机自启
pm2 start ecosystem.config.js
pm2 save && pm2 startup
```

```bash
# 5. Nginx（宝塔）只做反向代理
#    站点 → 反向代理 → 目标 URL: http://127.0.0.1:3000
#    后端已自带页面 / 图片 / API / SPA 刷新回退，无需再配静态目录或伪静态

# 6. 验证
curl -s http://127.0.0.1:3000/api/tree | head -c 200
pm2 status
```

| 关键点 | 说明 |
| --- | --- |
| 端口 | 默认 `3000`，改 `ecosystem.config.js` 的 `PORT` 后 `pm2 restart merin-docs` |
| 笔记目录 | 默认 `<项目根>/note`，可用环境变量 `NOTE_DIR` 指向任意路径 |
| 只改笔记 | `curl -X POST http://127.0.0.1:3000/api/refresh`，不用重启、不用重建 |
| 改了前端 | `npm run build` + `pm2 restart merin-docs` |
| 只改 `site.config.json` | 什么都不用做，刷新页面即生效 |
| 自动同步 | Gitee WebHook + 宝塔 Webhook 插件：`git pull` 后 POST `/api/refresh`，详见 deploy.md 第 9 节 |

---

## 💻 本地开发

```bash
npm run install:all   # 首次：安装根 / server / web 三处依赖
npm run dev           # 同时起前后端：API 3000，页面 5173（Vite 代理 /api、/assets）
npm run dev:server    # 只起后端（node --watch）
npm run dev:web       # 只起前端
npm run build         # 构建到 web/dist
npm start             # 构建 + 单端口启动（生产形态）
```

开发模式下打开 `http://localhost:5173`，改动前端热更新；改 Markdown 后调一次 `POST /api/refresh` 即可看到最新内容。

项目无测试框架，无数据库，无环境变量依赖（可选 `NOTE_DIR` / `PORT`）。

---

## 📁 目录结构

```
MerinDocs/
├── logo.png                  # README 顶部展示用 LOGO
├── package.json              # 根脚本：dev / build / install:all 统一编排
├── ecosystem.config.js       # pm2 守护配置（端口、内存上限）
├── deploy.md                 # 宝塔 + pm2 + Webhook 完整部署教程
├── server/
│   ├── site.config.json      # ⚙️ 站点配置（标题 / 导航 / 页脚 / 统计代码）
│   ├── analytics.html        # 📊 可选：自定义统计代码（存在时覆盖配置字段）
│   └── src/
│       ├── index.js          # Express 入口：API + 图片 + 前端托管 + SPA 回退 + SEO 注入
│       ├── config.js         # NOTE_DIR / PORT / CATEGORY_ORDER
│       ├── routes/
│       │   ├── doc.js        # tree · home · doc · pdf · unlock · search · refresh · site-config
│       │   └── subscribe.js  # 订阅协议：catalog / manifest
│       ├── services/
│       │   ├── scanner.js    # 目录扫描、编号排序、短码分配
│       │   ├── parser.js     # Markdown 渲染、图片重写、TOC、密码行提取、渲染缓存
│       │   ├── search.js     # 全文搜索（含 PDF 文本）
│       │   ├── recent.js     # 首页最近动态（发布 / 更新判定）
│       │   ├── seo.js        # title / og / canonical / sitemap / robots
│       │   ├── siteConfig.js # 站点配置读取（按 mtime 缓存）
│       │   └── subscription.js # 订阅目录生成
│       └── utils/            # protect（密码）· slug（短码）· timestamps（git 时间）· path
├── web/
│   ├── public/
│   │   ├── logo.png          # 浅色主题导航栏 LOGO（换 LOGO 改这里）
│   │   └── logo-dark.png     # 深色主题导航栏 LOGO
│   └── src/
│       ├── App.vue           # 布局、侧栏、外链确认
│       ├── analytics.js      # 统计代码注入（按顺序执行、只注入一次）
│       ├── siteConfig.js     # 站点配置读取与默认值兜底
│       ├── pageScroll.js     # 页面滚动容器自适应
│       ├── readingPos.js     # 阅读位置存储
│       ├── views/            # HomeView · DocView · NotFoundView
│       └── components/       # 侧栏、正文、目录、密码框、PDF、分享、主题切换…
└── note/                     # 📚 你的 Markdown 笔记（git 仓库，默认不入此仓库）
```

---

## 🔗 在线演示

- 站点：<https://note.tinsur.cn>
- API 示例：`/api/tree`、`/api/doc?path=...`、`/api/recent`、`/api/search?q=...`、`/sitemap.xml`
- 订阅接口：`/api/subscribe/manifest`、`/api/subscribe/catalog`

---

## ❓ 常见问题

| 现象 | 处理 |
| --- | --- |
| 改了笔记页面没变 | 后端有多层缓存，`curl -X POST http://127.0.0.1:3000/api/refresh` 或重启进程 |
| 改了 `site.config.json` 没生效 | 先确认改的是**服务器上**那份（本地是模板，备案号等可能是占位符），然后强刷浏览器 |
| 图片裂开 | 图片要放在 `note/assets/` 内，正文用相对 md 的路径引用；越出 `note/` 的路径会被拦截 |
| 发布时间不对 / 全站都显示「发布」 | `note/` 要是 git 仓库且提交记录完整；文件被移动过时会用 `--follow` 追真实首提时间 |
| 首页「最近动态」显示文件名 | 该列表刻意用文件名（含编号）以便对应侧栏，文章标题请看文档页 |
| 密码改了解锁失效 | 令牌由密码算出，改密码即失效，重新输入一次即可 |
| 打开文档总是从顶部开始 | 这是设计行为：只有刷新 / 重新打开才还原上次阅读位置 |
| 502 / 空白页 | `pm2 status` 看进程、`pm2 logs merin-docs` 看报错；确认 `web/dist` 已构建、反代指向 3000 |

---

## 📄 许可证

基于 [GPL-3.0](LICENSE) 开源。

页脚默认保留「Powered by MerinDocs」与版权链接，如无特殊情况请留着 —— 这也是对作者的一点支持。🙏

<p align="center">Made with ☕ by <a href="https://www.tinsur.cn">Tinsur</a></p>
