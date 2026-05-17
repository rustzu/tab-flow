# TabFlow

[![Deploy to Cloudflare Workers](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/rustzu/tab-flow)

轻量个人新标签页 / 书签管理器，运行在 [Cloudflare Workers](https://workers.cloudflare.com/) 上，数据存储在 [Workers KV](https://developers.cloudflare.com/kv/)。单文件 Worker，无需额外前端构建产物即可部署。

## 功能

- **书签管理**：添加、编辑、删除、收藏
- **标签分类**：为书签打标签，按标签筛选
- **拖拽排序**：拖动卡片调整顺序，自动同步到 KV
- **自定义图标**：网站 favicon 或自定义颜色 + 文字
- **内置搜索**：Google / Bing / 百度，可切换引擎
- **时钟与日期**：新标签页风格首页
- **密码保护**：登录后访问，密码存于 KV（可自定义）

## 技术栈

| 层级   | 技术                                     |
| ------ | ---------------------------------------- |
| 运行时 | Cloudflare Workers                       |
| 存储   | Workers KV (`TAB_FLOW_KV`)               |
| 前端   | Preact（esm.sh CDN）+ HTM                |
| 样式   | Tailwind CSS 3（构建后嵌入 `worker.js`） |
| 部署   | Wrangler                                 |

## 本地开发

### 环境要求

- [Node.js](https://nodejs.org/) 18+
- [pnpm](https://pnpm.io/)（或 npm）
- [Wrangler CLI](https://developers.cloudflare.com/workers/wrangler/install-and-update/)（`npm i -g wrangler` 或通过 `npx` 使用）

### 安装与启动

```bash
git clone https://github.com/YOUR_USERNAME/tab-flow.git
cd tab-flow
pnpm install
pnpm dev
```

`pnpm dev` 会依次执行：编译 Tailwind → 将 CSS 嵌入 `worker.js` → 启动 `wrangler dev` 本地预览。

浏览器打开终端提示的地址（通常为 `http://localhost:8787`）。默认登录密码为 `password`（见下方「修改密码」）。

### 构建

```bash
pnpm run build
```

仅重新生成并嵌入样式，不启动开发服务器。部署前建议先执行一次。

## 部署到 Cloudflare

### 方式一：一键部署

1. 将本仓库推送到你的 GitHub 账号。
2. 将 README 顶部按钮链接中的 `YOUR_USERNAME` 替换为你的 GitHub 用户名。
3. 点击 **Deploy to Cloudflare Workers**，按页面提示登录 Cloudflare 并授权。
4. 部署向导会引导创建 Worker；若提示绑定 KV，请创建命名空间并绑定到 `TAB_FLOW_KV`。
5. 部署完成后访问分配的 `*.workers.dev` 地址，使用默认密码 `password` 登录。
6. **务必**在 KV 中设置自己的密码（见下方）。

> 一键部署依赖仓库根目录的 `wrangler.toml`。若 KV 命名空间 ID 仍为占位符 `-`，请在 [Cloudflare 控制台](https://dash.cloudflare.com/) → Workers & Pages → KV 中创建命名空间，并把 `wrangler.toml` 里的 `id` 更新为真实 ID 后重新部署。

### 方式二：Wrangler 命令行部署

#### 1. 登录 Cloudflare

```bash
npx wrangler login
```

#### 2. 创建 KV 命名空间

```bash
npx wrangler kv namespace create TAB_FLOW_KV
```

命令输出中的 `id` 填入 `wrangler.toml`：

```toml
[[kv_namespaces]]
binding = "TAB_FLOW_KV"
id = "xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"  # 替换为实际 ID
```

#### 3. 构建并部署

```bash
pnpm install
pnpm run deploy
```

等价于 `pnpm run build && npx wrangler deploy`。

#### 4. 修改登录密码（推荐）

默认密码为 `password`。部署后请写入 KV：

```bash
npx wrangler kv key put --binding=TAB_FLOW_KV auth_password "你的强密码"
```

或在 Cloudflare 控制台 → Workers & Pages → KV → 对应命名空间 → 添加键 `auth_password`。

## 项目结构

```
tab-flow/
├── worker.js           # Worker 入口（路由、API、内嵌 HTML/CSS）
├── wrangler.toml       # Cloudflare Workers 配置
├── tailwind.input.css  # Tailwind 源样式
├── tailwind.config.js
├── scripts/
│   └── embed-tailwind.mjs  # 将编译后的 CSS 写入 worker.js
├── dist/               # 构建产物（git 忽略，本地生成）
└── package.json
```

## API 概览

需登录（Cookie `auth_token`）后访问：

| 方法   | 路径                     | 说明               |
| ------ | ------------------------ | ------------------ |
| GET    | `/api/bookmarks`         | 获取全部书签       |
| POST   | `/api/bookmarks`         | 新增书签           |
| PUT    | `/api/bookmarks`         | 更新书签（含收藏） |
| DELETE | `/api/bookmarks?id={id}` | 删除书签           |
| POST   | `/api/bookmarks/reorder` | 批量更新排序       |

公开路由：`GET /login`、`POST /login`、`GET /favicon.ico`。

## KV 数据键

| 键名            | 说明                                    |
| --------------- | --------------------------------------- |
| `bookmarks`     | JSON 数组，书签列表                     |
| `auth_password` | 登录密码（未设置时使用默认 `password`） |

## 自定义域名（可选）

在 Cloudflare 控制台为 Worker 添加 **Custom Domain** 或 **Route**，即可绑定自己的域名。Workers 会自动提供 HTTPS。

## 许可证

MIT（如仓库未包含 LICENSE 文件，可自行添加。）
