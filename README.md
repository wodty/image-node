# image-node · Telegram 频道图床

基于 Cloudflare Pages（Next.js edge）与 Telegram 频道存储的极简图床：文件直传你的 Telegram 频道，站点只保存一条索引，对外只暴露永久直链。

- 线上站点：<https://image.scy.cc.cd>
- 备用地址：<https://image-node.pages.dev>

只做一件事：**上传 → 存 Telegram → 返回直链**。没有 R2 / S3 / 腾讯云 / Telegraph 等多存储后端，也没有多余的兼容路由。

## 特性

- **仅 TG 单一存储**：文件本体只存在自己的 Telegram 频道里，Cloudflare 侧只存一条元数据
- **免登录上传**：网页支持拖拽、粘贴、多选批量上传；也可以直接把 `POST /api/enableauthapi/tgchannel` 当接口用（已开 CORS）
- **永久直链**：形如 `https://你的域名/api/cfile/<file_id>`，与频道消息绑定，不依赖任何中转缓存
- **限定媒体类型**：只收图片与视频，单文件上限 20 MB
- **后台管理**：全量浏览、关键词搜索、每页 10/20/50/100、多选与批量删除、IP 与 Referer 统计、访问日志
- **近期展示墙**：首页瀑布缩略图展示最近 20 张上传（数量可配），点缩略图直接复制直链，被判为色情的自动隐藏
- **可开关的鉴黄**：接入 Sightengine 免费额度，命中色情即标记并拦截访问，未配置时不影响上传
- **第三方上传接口**：`POST /api/upload`，支持可选的 `x-api-key` 鉴权，方便脚本 / 图床上传工具对接
- **明暗双主题**：默认亮色科技风，右上角一键切换，偏好写入 localStorage
- **零服务器**：全部跑在 Cloudflare 免费额度内（Pages + D1 + Telegram Bot API）

## 架构

```
浏览器 / 第三方程序
        │  POST /api/enableauthapi/tgchannel (multipart/form-data)
        ▼
Cloudflare Pages（Next.js edge runtime）
        ├── Telegram Bot API sendDocument ──▶ Telegram 频道（文件本体）
        └── D1 (imginfo / tgimglog)        ──▶ 只存 url / ip / referer / 时间
        ▲
        │  GET /api/cfile/<file_id>  →  Bot getFile 取流回源
   访问者 / <img> / <video>
```

D1 两张表（`tgimglog.sql`）：

| 表 | 用途 |
| --- | --- |
| `imginfo` | 上传索引：`url`（`/cfile/<file_id>`）、`ip`、`referer`、`rating`、`total`、`time` |
| `tgimglog` | 访问/上传日志流水 |
| `site_config` | 站点配置键值对（站点名称、副标题、Logo、底部提示），首次访问自动建表 |

`imginfo` 只是索引，丢了文件不会丢（还在频道里），但直链会 404 —— 所以务必定期导出备份，或用补录接口回填，见下文。

## 部署

完整步骤（含 Cloudflare 面板逐项设置、环境变量、D1 绑定、自定义域）见 **[docs/deploy.md](./docs/deploy.md)**。最简版本：

1. 找 [@BotFather](https://t.me/BotFather) 建机器人，拿 `TG_BOT_TOKEN`；新建一个频道，把机器人设为管理员，拿频道 `TG_CHAT_ID`
2. Cloudflare 建 D1 数据库，执行 `tgimglog.sql`
3. Pages 连接本仓库，构建命令 `npx @cloudflare/next-on-pages@1`，输出目录 `.vercel/output/static`
4. 配置环境变量（见下表），绑定 D1，变量名必须是 `IMG`
5. 首次部署完成后访问 `/login`，用 `BASIC_USER` / `BASIC_PASS` 登录后台

## 环境变量

| 变量 | 必填 | 说明 |
| --- | --- | --- |
| `TG_BOT_TOKEN` | 是 | BotFather 签发的机器人 Token |
| `TG_CHAT_ID` | 是 | 目标频道 ID（`-100...`）或公开频道用户名（`@channel`），机器人需为管理员 |
| `BASIC_USER` | 是 | 后台登录用户名 |
| `BASIC_PASS` | 是 | 后台登录密码 |
| `SECRET` | 是 | NextAuth 会话签名密钥，随便一串长随机字符 |
| `ENABLE_AUTH_API` | 否 | 是否开启访客密码验证，默认 `false`（即免登录上传） |
| `REGULAR_USER` / `REGULAR_PASS` | 否 | 开启访客验证时的访客账号 |

## 接口

| 方法 | 路径 | 鉴权 | 说明 |
| --- | --- | --- | --- |
| GET | `/api/total` | 公开 | 已托管文件总数 |
| GET | `/api/config` | 公开 | 站点配置（站点名称、副标题、Logo、底部提示） |
| GET | `/api/recent?limit=20` | 公开 | 展示墙数据：最近上传的图片（已过滤 rating=3 的色情命中项） |
| POST | `/api/upload` | 公开（可选 `x-api-key`） | 第三方上传入口，与网页上传同一套逻辑 |
| POST | `/api/enableauthapi/tgchannel` | 公开 | 上传，`multipart/form-data`，字段名 `file`，返回 `{ url, path, code, ext, url_fileid, name }` |
| GET | `/api/cfile/<file_id>` | 公开 | 取文件（带长缓存头），老式直链，永久可用 |
| GET | `/api/cfile/<file_id>.<ext>` | 公开 | 老式带后缀直链，形如 `/api/cfile/<file_id>.jpeg` |
| GET | `/api/cfile/YYYY/MM/DD/00001.jpeg` | 公开 | 新记录的**按天分级路径**（北京时间切日 + 5 位当日流水号），推荐对外使用 |
| GET | `/api/thumb/YYYY/MM/DD/00001.jpeg` | 公开 | 同一张图的**预览图**（Telegram 自带小尺寸，约 320px 宽）；无缩略图时自动退回原图 |
| GET | `/api/thumb/<file_id>` | 公开 | 预览图的老格式入口 |
| POST | `/api/admin/list` | 后台 | 列表，body `{ page, query, limit }`，`limit` ∈ 10/20/50/100 |
| POST | `/api/admin/batch-delete` | 后台 | 批量删除，body `{ urls: [] }` |
| DELETE | `/api/admin/delete` | 后台 | 单条删除，body `{ name }` |
| PUT | `/api/admin/block` | 后台 | 设置屏蔽状态，body `{ name, rating }` |
| POST | `/api/admin/log` | 后台 | 访问日志，body `{ page, query }` |
| GET | `/api/admin/ip` | 后台 | 当前请求 IP 归属信息 |
| GET | `/api/admin/config` | 后台 | 读取站点配置 |
| PUT | `/api/admin/config` | 后台 | 保存站点配置，body `{ site_name, site_tagline, logo_url, footer_notice, mod_provider, mod_key, mod_threshold, wall_limit }` |
| POST | `/api/admin/purge` | 后台 | 清空数据，body `{ target: "imginfo"｜"tgimglog"｜"all", confirm: "PURGE" }` |

## 第三方上传接入

```bash
curl -X POST https://你的域名/api/upload \
  -H "x-api-key: 你的KEY" \
  -F "file=@./photo.jpg;type=image/jpeg"
```

返回（示例）：`{ "url": ".../api/cfile/2026/12/23/00001.jpeg", "url_preview": ".../api/thumb/2026/12/23/00001.jpeg", "path": "2026/12/23/00001.jpeg", "code": "2026/12/23/00001", "ext": "jpeg", "url_fileid": ".../api/cfile/<file_id>" }`。`url` 是原图，`url_preview` 是预览图，`url_fileid` 是兼容老格式的 file_id 直链，三条都永久有效。

只有配置了 Pages 环境变量 `UPLOAD_API_KEY` 才会校验密钥（请求头 `x-api-key`、`Authorization: Bearer`、`?key=` 三种写法都认）；不配置就是完全公开上传。

## 鉴黄

在后台「站点设置 → MODERATION / 鉴黄」里选服务、填密钥、设阈值即可，不需要改环境变量。

- 目前支持 **Sightengine**：免费额度 2,000 次/月、500 次/天，密钥填成 `api_user:api_secret`
- 命中阈值（默认 0.6）的图片会写入 `rating=3`：展示墙自动隐藏、直链访问被拦截
- 检测失败或额度用尽时按"未检测"处理，不上墙不过滤，也不阻断上传
- 只检测图片，视频跳过
| POST | `/api/admin/import` | 后台 | 补录索引，body `{ rows: [{ url, time, ip, referer, rating, total }] }`，单次 ≤ 200 条，按 `url` 去重 |

## 数据备份与恢复

```bash
# 导出（Cloudflare 控制台 → D1 → imginfo → 导出，或走 wrangler）
npx wrangler d1 export IMG --remote --table=imginfo --output=imginfo-backup.csv
```

恢复时不必手写 SQL：登录后台后调用补录接口即可，接口内部用 `INSERT ... WHERE NOT EXISTS` 按 `url` 去重，重复提交安全。

```bash
curl -X POST https://你的域名/api/admin/import \
  -H 'Content-Type: application/json' -b cookie.txt \
  -d '{"rows":[{"url":"/cfile/xxxx","time":"2026-12-22 10:00:00"}]}'
```

## 注意事项

- **`TG_BOT_TOKEN` 不要更换**：`file_id` 是 bot 作用域内的标识，换 token 后历史直链会全部失效
- **频道里的消息不要删除**：删消息 = `file_id` 失效，直链 404
- **单文件 20 MB**：受 Telegram Bot API `getFile` 限制，也是项目刻意保留的上限
- **上传接口默认无鉴权**：这是"免登录上传"的设计取舍。公开部署建议叠加 Cloudflare WAF 速率限制或 Turnstile
- 取图走 Bot API 回源，首字节延迟取决于 Cloudflare 到 Telegram 的网络，直链本身长期有效

## 链接与缓存约定

- 流水号由 `code_seq` 计数器分配，**只增不减**：删掉当天的记录后再上传不会复用旧号，避免同一个链接先后指向两张不同的图。
- 取图响应带 `Cache-Control: public, max-age=3600`（浏览器）和 `CDN-Cache-Control: no-store`（禁止 CDN 按 URL 再缓存一层）；边缘缓存由 Cache API 按 `file_id` 作键，内容是天然不可变的，不会被新图覆盖。
- 排查"取到的图不对/像是旧图"时，在直链后加 `?raw=1` 可跳过边缘缓存直接回源。
- `POST /api/admin/seq`（后台）可把某天的计数器设到指定值，body `{ "prefix": "2026/12/23", "last": 100 }`。

## 本地开发

```bash
npm ci
npm run dev          # http://localhost:3000
```

本地需要 `.env.local` 提供上述环境变量；想跑 Cloudflare 运行时则用 `npx @cloudflare/next-on-pages` + `wrangler pages dev .vercel/output/static`（需要 bash，Windows 建议在 WSL 里构建）。

## 目录结构

```
src/app/               页面（首页 / 登录 / 后台）
src/app/api/           接口：上传、取图、总数、admin/*
src/components/        UI 组件（表格、灯箱、主题切换等）
src/middleware.js      后台路由保护
tgimglog.sql           D1 建表脚本
docs/deploy.md         部署手册
```

## 致谢

最初版本来自 [x-dr/telegraph-Image](https://github.com/x-dr/telegraph-Image)，本仓库已重构为 Telegram 单存储、免登录上传、亮色科技风界面，并补齐后台批量管理与索引恢复能力。
