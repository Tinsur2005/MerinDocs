<p align="center">
  <img src="logo.png" width="110" alt="MerinDocs" />
</p>

<h1 align="center">MerinDocs 个人技术文档站</h1>

<p align="center">基于 Vue3 使用 Markdown 文档的简单易用的知识库文档系统</p>

<p align="center">
  <img src="https://img.shields.io/badge/license-GPL%20v3-blue.svg" alt="license" />
  <img src="https://img.shields.io/badge/Node.js-%E2%89%A520-339933?logo=node.js&logoColor=white" alt="node" />
  <img src="https://img.shields.io/badge/Vue-3.5-42b883?logo=vue.js&logoColor=white" alt="vue" />
  <img src="https://img.shields.io/badge/Express-4.x-000000?logo=express&logoColor=white" alt="express" />
  <img src="https://img.shields.io/badge/Vite-5-646CFF?logo=vite&logoColor=white" alt="vite" />
  <img src="https://img.shields.io/badge/dev-Tinsur-ff69b4.svg" alt="dev" />
</p>
<p align="center">
  <a href="#一简介">简介</a> ·
  <a href="#二功能特性">功能特性</a> ·
  <a href="#三笔记目录与排序">笔记目录</a> ·
  <a href="#四特殊文件格式">特殊格式</a> ·
  <a href="#五笔记的时间与作者">时间与作者</a> ·
  <a href="#六站点配置">站点配置</a> ·
  <a href="#七部署">部署</a> ·
  <a href="#八本地开发">本地开发</a>
</p>

<br />

## 一、简介

### 1.1 项目定位

MerinDocs 是一个轻量的个人文档站系统。笔记就是普通文件夹里的 `.md` 文件，文件夹层级即侧栏导航，文件名前缀即排序顺序，git 提交记录即「发布于 / 更新于 / 发布者」。没有数据库、没有管理后台，写完提交就上线。

### 1.2 系统构成

| 模块 | 职责 | 技术栈 |
| --- | --- | --- |
| 前端 `web/` | 阅读界面：侧栏导航、目录大纲、搜索、深浅主题 | Vue 3 / Vite / Vue Router |
| 后端 `server/` | 扫描笔记目录、预渲染 Markdown、搜索、SEO、托管前端 | Node.js / Express（ESM）/ markdown-it + highlight.js |
| 数据源 `note/` | 纯 Markdown 与图片，可单独建 git 仓库 | Markdown / Git / PDF |

### 1.3 运行形态

后端在生产环境同时托管 `web/dist`，整站只跑一个 3000 端口的 Node 进程（`pm2` 守护），Nginx 只做反向代理。目录树、渲染结果、搜索文本、时间戳全部为内存缓存，按文件 mtime 自动失效；`POST /api/refresh` 可一次清空全部缓存。

## 二、功能特性

### 2.1 阅读

- **分类导航**：`note/` 的文件夹层级自动生成可折叠侧栏，支持多层嵌套，当前文章所在目录自动展开；PC 端可拖拽调整宽度（160–420px）并整体收起
- **分类标签**：在文件夹里放一个 `_classification.json`，侧栏该文件夹旁即显示「更新中」「热门」等小标签，颜色自动匹配预设
- **目录大纲**：按正文标题生成 TOC，滚动时高亮当前小节，点击定位
- **深浅主题**：跟随系统偏好，可手动切换并记住选择；首帧渲染前应用主题，刷新不闪白
- **阅读位置**：刷新或重新打开文档会落回上次阅读位置并提示；站内切换文章一律从头开始
- **移动端**：窄屏侧栏改为抽屉，信息条与上下篇按钮自动换行

### 2.2 检索与跳转

- **全文搜索**：侧栏输入即查，标题命中优先，命中关键词附近截取摘要；点结果定位到对应小节并高亮正文
- **短链**：每篇文档有稳定短链 `/p/{短码}`，右下角一键复制「标题 + 链接」
- **上下篇**：按侧栏顺序连续翻阅，切篇前先记录当前进度
- **PDF 预览**：`.pdf` 放入目录即可在浏览器内分段加载

### 2.3 访问控制

- **单篇密码**：正文首行写密码标记，该篇即加密；未解锁时只返回标题，不返回正文与摘要
- **输错冷却**：按「IP + 文档」计数，连续错 5 次冷却 1 分钟，之后每 5 次升一档（10 / 100 … 分钟），封顶 24 小时
- **外链笔记**：整篇只有一行 URL 时，点击弹确认窗后新标签页打开

### 2.4 运营与收录

- **单文件配置**：站点标题、导航按钮、页脚备案、安全域名、统计代码都在 `server/site.config.json`，改完刷新即生效
- **统计代码**：支持整段粘贴第三方统计脚本，也可单独放在 `analytics.html`
- **首屏 SEO**：HTML 返回前就注入 `<title>`、`og:title/description/image`、`canonical`；自带 `/sitemap.xml`、`/robots.txt`；加密文章标记 `noindex`
- **首页最近动态**：按 git 更新时间倒序，发布与更新不在同一天标「更新」，同一天标「发布」
- **站点统计**：页脚版权上方一行纯文字展示已发布篇数、累计字数与总访问人次；篇数与字数随目录扫描缓存更新，访问人次由服务端自建计数（按 IP + UA 当天去重，单 IP 每小时上限 20 次）
- **订阅接口**：`/api/subscribe/catalog`、`/api/subscribe/manifest` 输出目录与内容哈希，供客户端增量同步

### 2.5 工程实现

- Markdown 在后端预渲染为 HTML，首屏不依赖前端解析，长文与多图页面打开较快
- 单端口托管 API、图片、页面与 SPA 路由回退，刷新 `/p/xxx` 不会 404
- 无测试框架、无数据库、无必填环境变量（可选 `NOTE_DIR`、`PORT`）

## 三、笔记目录与排序

### 3.1 目录结构

```
note/
├── README.md                  # 首页，不进侧栏导航
├── assets/                    # 图片资源，不作为分类展示
│   └── 1-Docker入门/
│       └── arch.png
├── JavaSE/
│   ├── 1-基础语法.md
│   └── 2-集合框架.md
├── Linux/
│   ├── 1-Linux常见指令.md
│   └── 2-SELinux相关.md
├── LangChain/
│   ├── _classification.json   # 分类标签配置，不进入导航
│   └── 1-环境搭建.md
└── DataEase-V3/
    ├── 1-部署.md
    └── 2-数据源配置.md
```

### 3.2 排序与命名规则

| 规则 | 说明 |
| --- | --- |
| 顶层文件夹顺序 | 由 `server/src/config.js` 的 `CATEGORY_ORDER` 指定，未列出的按字母序排在后面 |
| 文件夹内文档顺序 | 先按文件名数字前缀升序，同编号再按发布时间升序，最新发布的排在最下面 |
| 文件夹与文档混排 | 同一层里文件夹始终排在文档前面 |
| 文件名前缀 | `1-`、`12_`、`3 `、`4.` 均可识别；无编号视为 999，排在最后并按发布时间定序 |
| 收录类型 | 仅 `.md` 与 `.pdf`，其他文件忽略 |
| 分类标签 | 目录内的 `_classification.json` 决定侧栏标签文字与颜色，详见 3.5 |
| 侧栏显示名 | 文件名去掉扩展名（保留编号前缀） |
| 文章标题 | 取正文第一个一级标题，没有则退回文件名 |

### 3.3 图片引用

图片统一放在 `note/assets/` 下，正文用相对 md 所在目录的路径引用，服务端会重写到 `/assets/...` 并拦截越出 `note/` 的路径：

```markdown
![架构图](../assets/1-Docker入门/arch.png)
```

### 3.4 Markdown 渲染支持

代码块按语言高亮，带语言标签、行号与一键复制按钮；任务清单 `- [ ]` 渲染为只读复选框；`:warning:` 这类 emoji 短码会转成表情；表格、链接与自动识别裸链接均可用。

### 3.5 分类标签

给某个文件夹打标签既不用改代码，也不用动站点配置，只要在**该文件夹里**放一个 `_classification.json`：

```json
{
  "label": "更新中"
}
```

侧栏里这个文件夹的名字后面就会多出一个同色小标签。因为配置跟着笔记一起提交，`git push` 之后服务器 `git pull`，再调一次 `POST /api/refresh`，刷新页面即可看到。

**字段说明**

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `label` | 是 | 标签文字，超过 12 个字符截断；只有空白字符视为未配置 |
| `labelColor` | 否 | 自定义颜色，只接受 `#rgb` 或 `#rrggbb`；非法值会被忽略并回落到预设色 |

**预设配色**

不写 `labelColor` 时按标签文字自动匹配，常用的几种不必逐个配颜色：

| 标签文字 | 颜色 |
| --- | --- |
| 更新中 | 橙 |
| 热门 | 红 |
| 新 | 绿 |
| 归档 / 完结 | 灰 |
| 其他文字 | 灰 |

**极简写法**

只想加个文字标签、不关心颜色时，也可以在该目录放一个 `_label` 文件，第一行写标签文字即可；`_classification.json` 存在时优先读它。

**注意**

1. 配置文件要放在**要打标签的那个目录**里，顶层与多层嵌套目录都支持，一个目录一个标签
2. 空目录本来就不进导航，放配置文件也不会显示
3. `_classification.json` 与 `_label` 不是笔记，不会被收进侧栏，也不会被全文搜索索引
4. 不要把它们写进 `.gitignore`，否则服务器上拿不到

## 四、特殊文件格式

### 4.1 格式总览

除了普通 `.md` 笔记，目录里还可以直接放下面几种「特殊文档」，全部按文件内容识别，不需要额外配置：

| 类型 | 识别方式 | 打开时的行为 |
| --- | --- | --- |
| 普通笔记 | `.md` 文件 | 正常渲染正文、大纲、上下篇 |
| 外链式笔记 | `.md` 全文只有一行 URL | 弹确认窗，确认后新标签页打开，不进入文档页 |
| 密码保护笔记 | `.md` 首行是 `password(密码)` | 先显示密码输入页，解锁后才拿到正文 |
| PDF 文档 | `.pdf` 文件 | 浏览器内嵌预览，支持分段加载 |
| 图片资源 | `note/assets/**` | 以 `/assets/...` 静态访问，不进入侧栏 |

### 4.2 外链式笔记

整份文件只有一行 URL（允许前后空行），这篇笔记就变成跳转入口，适合把站外文章、视频、工具页收进同一份目录：

```markdown
https://example.com/some-article
```

也可以用 Markdown 链接形式：

```markdown
[某篇外站文章](https://example.com/some-article)
```

点击侧栏条目后弹确认窗，确认后在新标签页打开。域名写在 `site.config.json` 的 `safeDomains` 里会显示「安全」样式，否则提示谨慎访问。只要文件里还有第二行非空内容，就不再算外链笔记，按普通 Markdown 渲染。

### 4.3 密码保护笔记

在文件第一行写密码标记，这一行不会出现在正文里：

```markdown
password(你的密码)
# 一篇私人笔记

正文从这里开始……
```

| 细节 | 说明 |
| --- | --- |
| 位置 | 必须是文件开头第一行，独占一行 |
| 括号 | 半角 `()` 与全角 `（）` 均可 |
| 密码内容 | 非空、不含括号、不跨行 |
| 未解锁 | 侧栏只暴露标题，正文、摘要、封面都不下发 |
| 解锁后 | 浏览器持久化保存密码令牌，改密码后旧令牌自动失效 |
| 防爆破 | 连续输错 5 次冷却 1 分钟，之后每 5 次升档（10 / 100 … 分钟），封顶 24 小时 |
| 搜索引擎 | 加密文章标记为 `noindex`，不参与收录 |

### 4.4 PDF 文档

`.pdf` 直接放进分类目录即可，侧栏按文件名编号排序，打开后由后端内联返回、前端内嵌预览；PDF 文本也会进入全文搜索索引，不需要转成 Markdown。

## 五、笔记的时间与作者

### 5.1 字段来源

发布时间、更新时间、发布者都读取 `note/` 的 git 提交记录，因此 `note/` 需要是一个 git 仓库：

| 字段 | 来源 |
| --- | --- |
| 发布时间 | 文件首次提交时间，用 `--follow` 追踪改名与移动，目录整理不会把老文章算成新发布 |
| 更新时间 | 文件最近一次提交时间 |
| 发布者 | 首次提交的作者名 |
| 无 git 记录时 | 退回文件系统时间，作者为空则不显示 |

### 5.2 首页「最近动态」的判定

首页列表按更新时间倒序取最近若干篇。发布时间与更新时间不在同一天，标「更新」；同一天则标「发布」。列表显示的是文件名（含编号），以便与侧栏条目对应。

## 六、站点配置

### 6.1 字段说明

站点级文案都在 **`server/site.config.json`**，改完刷新浏览器即生效，不需要重新构建或重启服务。以 `_` 开头的字段是注释，前端忽略；任何字段留空字符串即隐藏对应内容。

| 字段 | 作用 |
| --- | --- |
| `siteTitle` | 浏览器标签页标题、首页 `<title>`、SEO 默认标题 |
| `siteDescription` | 站点描述，用于首页与分享卡片 |
| `safeDomains` | 安全外链域名，逗号分隔，命中时外链确认窗显示「安全」样式 |
| `authors` | 作者名到 GitHub 用户名（或完整 `http(s)` 主页链接）的映射；配了才把文档页的「发布者」渲染成可点击外链，没配则保持纯文本 |
| `navbar.title` | 品牌标识的 `alt` 文本（导航栏显示的是 LOGO 图片） |
| `navbar.buttons` | 导航按钮数组，每项 `text` / `url` / `target`；`url` 以 `/` 开头走站内路由，其余为外链 |
| `footer.copyrightText` / `copyrightUrl` | 页脚版权文案与链接 |
| `footer.poweredByText` / `poweredByUrl` | 页脚 Powered By 文案与链接 |
| `footer.beian.icpText` / `icpUrl` | ICP 备案号与查询链接 |
| `footer.beian.gonganText` / `gonganUrl` / `gonganIcon` | 公网安备号、查询链接与图标 |
| `analytics` | 自定义统计代码，整段 HTML 或 `<script>` 片段，留空不注入 |

```json
{
  "siteTitle": "MerinDocs",
  "siteDescription": "Tinsur 的个人技术文档站",
  "safeDomains": "tinsur.cn,github.com",
  "authors": {
    "Tinsur": "Tinsur2005"
  },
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
      "gonganText": "",
      "gonganUrl": "https://beian.mps.gov.cn/",
      "gonganIcon": ""
    }
  }
}
```

### 6.2 修改 LOGO

#### 6.2.1 需要替换的文件

导航栏左上角是**图片字标**（图片里自带站点名），不是「图标 + 文字」两段式，所以换 LOGO 就是换两张图：

| 文件 | 用在哪 |
| --- | --- |
| `web/public/logo.png` | 浅色主题的导航栏 LOGO |
| `web/public/logo-dark.png` | 深色主题的导航栏 LOGO，通常是浅色文字版 |

#### 6.2.2 替换步骤

1. 准备两张同尺寸横版字标，推荐 **501 × 96** 或等比例的 2 倍图；一张深色文字给浅色主题，一张浅色文字给深色主题
2. 覆盖 `web/public/logo.png` 与 `web/public/logo-dark.png`，保持文件名不变
3. 导航栏显示高度固定 30px、宽度自适应（见 `web/src/styles/main.css` 的 `.header-logo-img`），图片宽高比决定它占多宽，太宽的图在窄屏会把导航按钮挤成「更多 ▾」下拉
4. 重新构建前端 `npm run build`，刷新页面

#### 6.2.3 注意事项

- 如果只有方形图标、没有站名文字，建议先拼成「图标 + 站名」的横版图再替换，否则导航栏只剩一个图标看不出站名
- 若想改成图标与文字分开的两段式布局，需要同时调整 `web/src/components/DocHeader.vue` 的品牌区结构和 `main.css` 对应样式
- `/logo.png` 同时被用作分享卡片默认封面（`og:image`），换图时最好兼顾横图比例
- 仓库根目录的 `logo.png`（README 顶部这张）只用于 README 展示，与站点导航栏无关

### 6.3 自定义代码与统计代码

`analytics` 字段或 `server/analytics.html` 的内容会被原样注入到页面底部，适合放 51LA、百度统计、Umami、Google Analytics 等第三方脚本。

#### 6.3.1 写入 site.config.json

JSON 字符串不能带裸换行，多行脚本需挤成一行或用 `\n` 转义：

```json
"analytics": "<script async src=\"https://cloud.umami.is/script.js\" data-website-id=\"xxxx\"></script>"
```

#### 6.3.2 使用 analytics.html

在 `server/` 下新建 `analytics.html`，把平台给的整段代码原样粘进去，换行不用处理。这个文件存在时会覆盖配置里的 `analytics` 字段：

```html
<script charset="UTF-8" id="LA_COLLECT" src="//sdk.51.la/js-sdk-pro.min.js"></script>
<script>LA.init({id:"你的ID",ck:"你的ID"})</script>
```

#### 6.3.3 注入行为

- 值为空或文件不存在时不注入，页面零额外脚本
- 脚本按原顺序执行，外链脚本会等加载完成（失败或 5 秒超时也放行）再执行后面的内联脚本，避免 `LA.init is not defined`
- 同一段代码只注入一次，站内切页不重复执行
- 只在前端运行，不影响 `/sitemap.xml` 抓取
- 这段代码会被浏览器原样执行，只粘贴可信来源的脚本

## 七、部署

### 7.1 服务器部署

完整流程（宝塔面板 + 域名 + HTTPS + pm2 守护 + 笔记 Webhook 自动同步）见 **[deploy.md](deploy.md)**，下面是精简版：

```bash
# 服务器安装 Node 20 LTS 与 pm2
npm install -g pm2

# 上传项目，不要带 node_modules 和 web/dist
cd /www/wwwroot/merin-docs

# 安装三处依赖并构建前端；国内网络可加 --registry=https://registry.npmmirror.com
npm run install:all
npm run build

# 启动并设置开机自启
pm2 start ecosystem.config.js
pm2 save && pm2 startup
```

宝塔里新建站点后只需配置反向代理，目标 `http://127.0.0.1:3000`。后端已自带页面、图片、API 与 SPA 刷新回退，不需要单独的静态目录或伪静态规则。

### 7.2 更新与维护

| 场景 | 需要做什么 |
| --- | --- |
| 只改了 `note/` 里的笔记 | `curl -X POST http://127.0.0.1:3000/api/refresh`，不重启不重建 |
| 只改了 `site.config.json` | 什么都不用做，刷新页面 |
| 改了前端代码 | `npm run build` 后 `pm2 restart merin-docs` |
| 改端口 | 编辑 `ecosystem.config.js` 的 `PORT`，再 `pm2 restart merin-docs` |
| 笔记目录不在项目内 | 用环境变量 `NOTE_DIR` 指向目标路径 |
| 访问计数存放位置 | `server/data/visit.json`，已加入 `.gitignore`；可用环境变量 `DATA_DIR` 改到别处，删除该文件即清零重新累计 |

## 八、本地开发

```bash
npm run install:all   # 首次安装根 / server / web 三处依赖
npm run dev           # 同时启动前后端，API 3000，页面 5173（Vite 代理 /api、/assets）
npm run dev:server    # 只启动后端，node --watch 热重载
npm run dev:web       # 只启动前端
npm run build         # 构建到 web/dist
npm start             # 构建并以单端口启动，生产形态
```

开发时访问 `http://localhost:5173`。改 Markdown 后调用一次 `POST /api/refresh` 即可看到最新内容。

## 九、目录结构

```
MerinDocs/
├── logo.png                  # README 顶部展示用 LOGO
├── package.json              # 根脚本：dev / build / install:all
├── ecosystem.config.js       # pm2 守护配置
├── deploy.md                 # 宝塔 + pm2 + Webhook 部署教程
├── server/
│   ├── site.config.json      # 站点配置：标题、导航、页脚、统计代码
│   ├── analytics.html        # 可选：自定义统计代码，存在时覆盖配置字段
│   └── src/
│       ├── index.js          # Express 入口：API + 图片 + 前端托管 + SPA 回退 + SEO 注入
│       ├── config.js         # NOTE_DIR / PORT / CATEGORY_ORDER
│       ├── routes/
│       │   ├── doc.js        # tree · home · doc · pdf · unlock · search · refresh · site-config
│       │   ├── stats.js      # 站点统计：stats / stats/visit
│       │   └── subscribe.js  # 订阅协议 catalog / manifest
│       ├── services/
│       │   ├── scanner.js    # 目录扫描、编号排序、短码分配
│       │   ├── parser.js     # Markdown 渲染、图片重写、TOC、密码行提取
│       │   ├── search.js     # 全文搜索，含 PDF 文本
│       │   ├── recent.js     # 首页最近动态与发布/更新判定
│       │   ├── seo.js        # title / og / canonical / sitemap / robots
│       │   ├── siteConfig.js # 站点配置读取
│       │   ├── stats.js      # 篇数 / 字数 / 访问计数
│       │   └── subscription.js # 订阅目录生成
│       └── utils/            # protect 密码 · slug 短码 · timestamps git 时间 · text 正文清洗 · path
├── web/
│   ├── public/
│   │   ├── logo.png          # 浅色主题导航栏 LOGO
│   │   └── logo-dark.png     # 深色主题导航栏 LOGO
│   └── src/
│       ├── App.vue           # 布局、侧栏、外链确认
│       ├── analytics.js      # 统计代码注入
│       ├── siteConfig.js     # 站点配置读取与默认值兜底
│       ├── pageScroll.js     # 页面滚动容器适配
│       ├── readingPos.js     # 阅读位置存储
│       ├── views/            # HomeView · DocView · NotFoundView
│       └── components/       # 侧栏、正文、目录、密码框、PDF、分享、最近动态、页脚
└── note/                     # Markdown 笔记目录，默认不提交到本仓库
```

## 十、在线演示

- 站点：<https://note.tinsur.cn>
- 接口示例：`/api/tree`、`/api/doc?path=...`、`/api/recent`、`/api/search?q=...`、`/api/stats`、`/sitemap.xml`
- 订阅接口：`/api/subscribe/manifest`、`/api/subscribe/catalog`

## 十一、许可证

基于 [GPL-3.0](LICENSE) 开源。页脚默认保留「Powered by MerinDocs」与版权链接，如无特殊情况麻烦保留，谢谢~
