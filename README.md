# image-node

**把 Telegram 频道当图床用。** 一个跑在 Cloudflare Pages 上的极简图床：文件直传你的 Telegram 频道，站点只保存一条索引，对外返回永久直链。

- 线上站点：<https://image.scy.cc.cd>（备用：<https://image-node.pages.dev>）
- 技术栈：Next.js 14（edge runtime）· Cloudflare Pages · D1 · Telegram Bot API
- 不需要服务器、不需要对象存储，全部在 Cloudflare 免费额度内

只做一件事：**上传 → 存进 Telegram → 返回直链**。没有第二套存储后端，也没有历史遗留的兼容路由。

---

## 目录

- [特性](#特性)
- [架构](#架构)
- [部署上线](#部署上线)（最关键的章节，含逐步操作与验收）
- [环境变量](#环境变量)
- [D1 表结构](#d1-表结构)
- [上线检查清单](#上线检查清单)
- [接口一览](#接口一览)
- [链接与命名规则](#链接与命名规则)
- [第三方上传接入](#第三方上传接入)
- [鉴黄](#鉴黄)
- [后台功能](#后台功能)
- [备份、恢复与重置](#备份恢复与重置)
- [更新已有部署（升级）](#更新已有部署升级)
- [回滚与降级](#回滚与降级)
- [常见问题](#常见问题)
- [本地开发](#本地开发)
- [目录结构](#目录结构)
- [安全边界与已知限制](#安全边界与已知限制)

---

## 特性

| 能力 | 说明 |
| --- | --- |
| 单一存储 | 文件本体只在你的 Telegram 频道里，Cloudflare 侧仅存元数据 |
| 免登录上传 | 网页支持拖拽、粘贴、多选批量上传；也可直接当接口调用（已开 CORS） |
| 永久直链 | `https://你的域名/api/cfile/2026/12/23/00001.jpeg`，与频道消息绑定 |
| 按天分级命名 | 北京时间切日 + 5 位当日流水号，路径天然可排序、可归档 |
| 原图 + 预览 | 每条记录返回原图直链、预览图直链、老式 file_id 直链三种 |
| 内容去重 | 同一份文件按 SHA-256 预判，命中直接复用首次链接，不再占频道和流水号 |
| 上传限频 | 按 IP 每分钟 / 每小时双窗口，后台可调，超限返回 `429` + `Retry-After` |
| 可开关鉴黄 | 接入 Sightengine 免费额度，命中即标记；严格模式下直接拒收 |
| 近期展示墙 | 首页瀑布流展示最近 N 张（默认 20），点缩略图即复制直链，被屏蔽的自动隐藏 |
| 后台管理 | 全量浏览、搜索、每页 10/20/50/100、多选批量删除、屏蔽开关、访问日志、操作记录 |
| 站点自定义 | 后台可改站点名、副标题、Logo、底部提示、鉴黄参数、限频阈值 |
| 明暗双主题 | 默认亮色科技风，右上角一键切换，偏好存 localStorage |
| 零运维 | 没有常驻进程、没有数据库连接池，全部无状态函数 |

---

## 架构

```
        上传                                 取图
浏览器 / 第三方程序                        访问者 / <img> / <video>
        │                                        ▲
        │ POST /api/enableauthapi/tgchannel       │ GET /api/cfile/<code 或 file_id>
        │      （multipart/form-data）             │
        ▼                                        │
┌──────────────────────────────────────────────────────────┐
│  Cloudflare Pages · Next.js edge runtime                 │
│                                                          │
│  鉴黄（可选）→ 内容哈希去重 → 限频 → 命名流水号            │
│         │                              │                 │
│         │ sendPhoto / sendVideo /       │ INSERT 索引      │
│         │ sendDocument                  ▼                 │
│         ▼                        ┌──────────────┐        │
│  Telegram Bot API ──────────────▶│ D1 (imginfo) │        │
│         │                        └──────────────┘        │
│         │ getFile（回源取流）                              │
└─────────┼────────────────────────────────────────────────┘
          ▼
   Telegram 频道（文件本体就在这里）
```

要点：

- **Cloudflare 不存文件**，只存 `file_id`、路径、评级、PV 等元数据。
- 取图是 Cloudflare 拿 `file_id` 去 Bot API `getFile` 再流式回给访问者，文件内容在边缘缓存里按 `file_id` 复用。
- 因此：**`TG_BOT_TOKEN` 不能换、频道消息不能删**，否则历史直链全部失效。

---

## 部署上线

> 完整逐步手册（含每个面板的路径、常见坑、自定义域、迁移）见 **[docs/deploy.md](./docs/deploy.md)**。
> 下面是精简版，照着做 15 分钟能上线。

### 0. 前置条件

- 一个 Cloudflare 账号（Pages + D1 免费额度足够）
- 一个 GitHub 账号（Pages 从仓库构建）
- 一个 Telegram 账号
- 本地装了 Node.js 18+（只有本地跑/验证才需要）

### 1. Telegram 侧：机器人和频道

1. 在 Telegram 找 [@BotFather](https://t.me/BotFather)，发 `/newbot`，按提示填名称与用户名（用户名必须以 `bot` 结尾），拿到形如 `1234567890:AAxxxxxxxxxxxxxxxxx` 的 **Token**。
2. 新建一个**频道**（公开/私有都行，不要用群组）。
3. 频道 → 管理员 → 添加管理员 → 搜索你的机器人 → 添加，权限至少给「发布消息」。
4. 取频道 ID：在频道里发一条消息，浏览器访问
   `https://api.telegram.org/bot<TOKEN>/getUpdates`
   在返回 JSON 里找 `"chat":{"id":-100xxxxxxxxxx}`，这个负数就是频道 ID。
   公开频道也可以直接用 `@channelusername`。

### 2. Cloudflare 侧：建 D1

控制台 → `存储和数据库` → `D1 SQLite` → `创建`，名称随意（下文以 `image-node` 为例）。

建好后进入该库的 `控制台` 标签，把仓库根目录的 [`schema.sql`](./schema.sql) 整段粘贴执行。

> 脚本全是 `CREATE ... IF NOT EXISTS`，可重复执行、不会删数据。**不执行也能跑**——应用首次访问会按需建表补列，执行只是为了少踩坑。

### 3. Cloudflare 侧：建 Pages 项目

控制台 → `Workers 和 Pages` → `创建` → `Pages` → `连接到 Git` → 选中你的仓库，构建配置按下表填：

| 配置项 | 值 |
| --- | --- |
| 框架预设 | `Next.js`（选 None 也可以，构建命令会覆盖） |
| 构建命令 | `npx @cloudflare/next-on-pages@1` |
| 构建输出目录 | `.vercel/output/static` |
| 根目录 | 留空 |
| 环境变量（构建期，可选） | `NODE_VERSION=20` |

保存并部署。**首次构建可能成功但页面报错**，因为还没配环境变量和 D1 绑定——正常，继续下一步，最后重试一次部署即可。

### 4. 配置环境变量

项目 → `设置` → `变量和机密` → **生产环境**，逐条添加：

| 变量 | 必填 | 值 / 说明 |
| --- | --- | --- |
| `TG_BOT_TOKEN` | ✅ | BotFather 给的 Token，类型选「机密」 |
| `TG_CHAT_ID` | ✅ | `-100...` 数字 ID 或 `@channel`，类型选「机密」 |
| `BASIC_USER` | ✅ | 后台登录用户名，如 `admin` |
| `BASIC_PASS` | ✅ | 后台登录密码，类型选「机密」，别用弱密码 |
| `SECRET` | ✅ | NextAuth 会话签名密钥，`openssl rand -hex 32` 生成，类型选「机密」 |
| `ENABLE_AUTH_API` | 否 | 默认 `false`＝任何人免登录可上传；`true`＝需登录 |
| `REGULAR_USER` / `REGULAR_PASS` | 否 | `ENABLE_AUTH_API=true` 时的访客账号 |
| `UPLOAD_API_KEY` | 否 | 第三方接口密钥；不填＝匿名可传 |
| `TG_WEBHOOK_SECRET` | 否 | 只有用 `setWebhook` 时才需要 |

> `SECRET` 一旦设定后不要随意更换——换了所有已登录会话立即失效，需要重新登录。
> 不要使用任何示例值或网上抄来的固定值，它直接决定登录态能否被伪造。

### 5. 绑定 D1 与兼容性标志

同一页 `设置` → `函数`（部分界面叫 `绑定`）：

1. **D1 数据库绑定** → 添加
   - 变量名：`IMG`（**必须一字不差**，代码里写死）
   - D1 数据库：选第 2 步建好的库
2. **兼容性标志** → 生产环境添加 `nodejs_compat`
3. **兼容性日期** → 填 `2026-09-02`（或任意 ≥ 2026-08-04 的日期）

代码用到的 `process.env`、`Buffer`、`AsyncLocalStorage` 来自 Cloudflare 的 Node 兼容层，它是否默认开启**取决于兼容性日期**：

| 兼容性日期 | `nodejs_compat` 行为 |
| --- | --- |
| ≥ `2026-08-04` | **默认开启**，标志可以不写（此时写上也兼容，不会被判错） |
| `2024-09-23` ~ `2026-08-03` | **必须显式加**，否则运行时报错，页面被替换成 `no-nodejs_compat` 错误页 |
| ≤ `2024-09-22` | 需要 `nodejs_compat` + `nodejs_compat_v2` |

所以：日期填新一点、标志也写上，两条路都堵死。写成 `2024-09-23` 配空标志、或 `2026-09-02` 配 `nodejs_compat`，都能跑；**唯一会挂的组合是「日期落在 2024-09-23 ~ 2026-08-03 之间，却没加标志」**。

改完去 `部署` 页，对最新一次部署点 **重试部署**，让新变量和绑定生效。

### 6. 验收

打开 `https://<项目名>.pages.dev`：

| 检查项 | 预期 |
| --- | --- |
| 首页 | 200，能看到上传框和「近期展示墙」空状态 |
| `/api/total` | `{"code":200,"success":true,"total":0}` |
| 拖一张图上传 | 返回 `url` / `url_preview` / `code`，页面出现缩略图 |
| 打开返回的 `url` | 200，`Content-Type` 是图片类型 |
| `/login` | 能用 `BASIC_USER` / `BASIC_PASS` 登录，看到刚才那条记录 |
| `/api-docs` | 接口文档页正常渲染 |

命令行版验收：

```bash
# 首页
curl -I https://<项目名>.pages.dev/

# 总数
curl https://<项目名>.pages.dev/api/total

# 上传一张本地图片
curl -X POST https://<项目名>.pages.dev/api/enableauthapi/tgchannel \
  -F "file=@./test.png;type=image/png"

# 用返回的 url 取图
curl -I https://<项目名>.pages.dev/api/cfile/2026/12/23/00001.jpeg
```

### 7. 绑定自定义域名（可选）

前提：域名托管在同一个 Cloudflare 账号。

1. Pages 项目 → `自定义域` → `设置自定义域` → 填 `image.example.com`
2. 按提示在 DNS 添加 CNAME：`image` → `<项目名>.pages.dev`，**代理开启（橙云）**
3. 回到自定义域页等到状态变成 `Active`（证书签发通常 1–5 分钟）

> 最常见的坑：域名以前指向别的 Pages 项目，DNS 里 CNAME 还指着旧项目的 `*.pages.dev`，此时自定义域一直 `pending`、访问 522。把 CNAME 内容改成新项目即可。

---

## 环境变量

[`.env.example`](./.env.example) 是完整模板，本地开发复制成 `.env.local` 使用。

| 变量 | 必填 | 默认 | 作用 |
| --- | --- | --- | --- |
| `TG_BOT_TOKEN` | ✅ | — | 机器人 Token。**更换会让所有历史 `file_id` 失效** |
| `TG_CHAT_ID` | ✅ | — | 目标频道 ID 或 `@username`，机器人须为管理员 |
| `BASIC_USER` / `BASIC_PASS` | ✅ | — | 后台管理员账号密码 |
| `SECRET` | ✅ | — | NextAuth JWT 签名密钥，缺省时不提供任何兜底值 |
| `ENABLE_AUTH_API` | 否 | `false` | `true` 时上传需要登录 |
| `REGULAR_USER` / `REGULAR_PASS` | 否 | 空 | 访客账号；不配置则该角色直接关闭 |
| `UPLOAD_API_KEY` | 否 | 空 | 第三方上传密钥，三种写法都认：`x-api-key` / `Authorization: Bearer` / `?key=` |
| `TG_WEBHOOK_SECRET` | 否 | 空 | 只有调用 `setWebhook` 时才作为 `secret_token` |

D1 绑定名固定为 **`IMG`**，不通过环境变量配置。

---

## D1 表结构

完整定义见 [`schema.sql`](./schema.sql)，6 张表：

| 表 | 用途 | 关键列 |
| --- | --- | --- |
| `imginfo` | 上传索引，一条记录对应频道里的一条消息 | `url`、`code`、`ext`、`preview_id`、`hash`、`rating`、`total`(PV)、`time` |
| `code_seq` | 每日流水号计数器，**只增不减** | `prefix`（2026/12/23）、`last` |
| `tgimglog` | 每次取图的访问日志 | `url`、`ip`、`referer`、`time` |
| `site_config` | 站点设置键值对，后台可改 | `key`、`value` |
| `admin_ops` | 后台操作留痕（屏蔽/恢复/删除/导入/拒收） | `action`、`target`、`detail`、`ip`、`time` |
| `rate_hit` | 上传限频计数桶（IP + 分钟/小时窗口） | `k`、`cnt`、`expire` |

`site_config` 可配置项（后台「站点设置」面板对应）：

| 键 | 默认 | 说明 |
| --- | --- | --- |
| `site_name` | `IMAGE NODE` | 站点名，显示在页头和浏览器标题 |
| `site_tagline` | `STORAGE NODE` | 副标题 |
| `logo_url` | 空 | 自定义 Logo 图片地址（可直接上传后填回） |
| `footer_notice` | 法规提示 | 页脚文字，支持换行 |
| `mod_provider` | `off` | 鉴黄服务商，目前支持 `sightengine` |
| `mod_api_user` / `mod_api_secret` | 空 | Sightengine 的 API user / secret |
| `mod_threshold` | `0.6` | 命中阈值（0–1，越低越严格） |
| `mod_strict` | `0` | `1`＝命中直接拒收；`0`＝入库但不上墙 |
| `wall_limit` | `20` | 首页展示墙张数 |
| `rate_per_min` / `rate_per_hour` | `30` / `600` | 每 IP 上传限频，`0`＝不限 |

---

## 上线检查清单

部署完照着勾一遍，任何一项不对都别急着对外：

- [ ] 首页 200，且没有 500
- [ ] `/api/total` 返回数字（0 也算正常）
- [ ] 上传一张图成功，返回 `code` 形如 `2026/12/23/00001`
- [ ] 该图的新链接、预览链接、`url_fileid` 链接**三条都能打开**
- [ ] 后台 `/admin` 能看到这条记录，缩略图正常显示
- [ ] 后台删除该记录后，三条链接**立即变 404**（这是正确行为）
- [ ] 后台「站点设置」保存一次，刷新后值还在
- [ ] 若开启鉴黄：点「鉴黄检测」返回连通；严格模式勾选后保存能保留
- [ ] 自定义域（如有）状态为 `Active`，HTTPS 可访问
- [ ] 已确认 `SECRET` 是自己随机生成的，不是示例值

---

## 接口一览

鉴权列：**公开**＝无需登录；**后台**＝需管理员会话（`/api/admin/*` 由 middleware 拦截）。

### 上传与读取

| 方法 | 路径 | 鉴权 | 说明 |
| --- | --- | --- | --- |
| POST | `/api/enableauthapi/tgchannel` | 公开* | 网页上传，`multipart/form-data`，字段名 `file` |
| POST | `/api/upload` | 公开（可选 `x-api-key`） | 第三方上传，与网页上传同一套逻辑 |
| GET | `/api/cfile/<code>` | 公开 | 按分级路径取原图，如 `/api/cfile/2026/12/23/00001.jpeg` |
| GET | `/api/cfile/<file_id>[.ext]` | 公开 | 老格式直链，长期兼容 |
| GET | `/api/thumb/<code>` | 公开 | 预览图（Telegram 小尺寸），无预览时退回原图 |
| GET | `/api/thumb/<file_id>` | 公开 | 预览图的老格式入口 |

\* 当 `ENABLE_AUTH_API=true` 时需要登录。

### 公开信息

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/total` | 已托管文件总数 |
| GET | `/api/config` | 站点公开展示字段（站点名/副标题/Logo/页脚/展示墙上限/鉴黄开关），不含任何密钥 |
| GET | `/api/recent?limit=20` | 展示墙数据，`limit` 取值 1–50，默认取后台配置；已过滤 `rating=3` |
| GET | `/api/ip` | 返回请求方 IP（页面自检用，不写库） |
| GET | `/api/enableauthapi/isauth` | 当前会话状态与是否开启访客验证 |

### 后台

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/api/admin/list` | 列表，body `{ page, query, limit }`，`limit` ∈ 10/20/50/100 |
| POST | `/api/admin/log` | 访问日志，body `{ page, query, limit }`，`limit` ≤ 200，默认 20 |
| POST | `/api/admin/ops` | 操作记录，body `{ page, query }` |
| DELETE | `/api/admin/delete` | 单条删除，body 给 `id` / `name` / `url` / `code` 之一 |
| POST | `/api/admin/batch-delete` | 批量删除，body `{ ids: [] }` 或 `{ urls: [] }` |
| PUT | `/api/admin/block` | 屏蔽开关，body `{ name, rating }`，`3`＝屏蔽、`1`＝恢复 |
| POST | `/api/admin/import` | 补录索引，body `{ rows: [...] }`，单次 ≤ 200 条，按 `url` 去重 |
| GET | `/api/admin/config` | 读取完整站点配置（含鉴黄密钥，仅管理员） |
| PUT | `/api/admin/config` | 保存站点配置，只写 body 里出现的键 |
| GET | `/api/admin/thumb` | 后台取图代理，`?name=<分级路径或 file_id>`（也支持 `?id=<file_id>`）；`&raw=1` 取原图；支持 Range |
| POST | `/api/admin/tg` | Telegram 运维，body `{ action }`：`inspect` / `setCommands` / `setMenuButton` / `setWebhook` / `deleteWebhook` |
| POST | `/api/admin/mod-test` | 鉴黄连通性自检，返回 `{ ok, rating, reason }` |
| POST | `/api/admin/purge` | 清空数据，body `{ target, confirm: "PURGE" }` |
| POST | `/api/admin/seq` | 设定某天流水号，body `{ prefix: "2026/12/23", last: 100 }` |

上传接口响应示例：

```json
{
  "url": "https://你的域名/api/cfile/2026/12/23/00001.jpeg",
  "url_ext": "https://你的域名/api/cfile/2026/12/23/00001.jpeg",
  "url_preview": "https://你的域名/api/thumb/2026/12/23/00001.jpeg",
  "url_fileid": "https://你的域名/api/cfile/AgACAgUAAxkD...",
  "path": "2026/12/23/00001.jpeg",
  "code": "2026/12/23/00001",
  "ext": "jpeg",
  "status": 200,
  "name": "AQADZhVrGxsFWVV8",
  "sizes": ["60x90", "213x320", "533x800", "853x1280"],
  "msg": "2",
  "dedup": false,
  "rating_index": 1,
  "moderation": { "score": 0.001, "threshold": 0.6 },
  "mod_skipped": null,
  "mod_strict": true
}
```

`msg`：`"2"` 新记录、`"3"` 命中去重（复用已有链接）；`"1"` 表示当前环境没有 D1 绑定（只上传不写索引）。
`dedup: true` 时不会往频道里再发一条，也不会新增流水号。
`mod_skipped`：跳过鉴黄的原因（视频 / 超过 12 MB）。
超限时 HTTP 429，响应头带 `Retry-After`（秒）；严格模式命中时 HTTP 403，不返回任何链接。

---

## 链接与命名规则

- **分级路径**：`YYYY/MM/DD/NNNNN.<ext>`，日期按**北京时间**切分，`NNNNN` 是当日 5 位流水号，从 `00001` 开始。
- **流水号只增不减**：由 `code_seq` 计数器维护。删掉当天最后一条再传，不会把旧号发出去，避免同一个链接先后指向两张不同的图。
- **老格式仍然有效**：`/api/cfile/<file_id>` 永久兼容，新记录额外提供分级路径。
- **删除即失效**：索引被删后，分级路径、file_id、预览图三条链接全部 404（库异常时不会误杀，只是照常返回）。
- **缓存**：取图响应为 `Cache-Control: private, max-age=60` + `CDN-Cache-Control: no-store`（浏览器只缓存 1 分钟，CDN 不再按 URL 缓存一层，保证删除后立刻失效）；边缘缓存由 Cache API 按 `file_id` 复用。排查"取到旧图"时给直链加 `?raw=1` 跳过边缘缓存。
- **可重置计数器**：`POST /api/admin/seq` 可把某天设到指定值，用于导入历史数据后对齐序号。

---

## 第三方上传接入

任何能发 `multipart/form-data` 的客户端都能用。

```bash
curl -X POST https://你的域名/api/upload \
  -H "x-api-key: 你的KEY" \
  -F "file=@./photo.jpg;type=image/jpeg"
```

```js
const fd = new FormData();
fd.append('file', fileInput.files[0]);

const res = await fetch('https://你的域名/api/upload', {
  method: 'POST',
  headers: { 'x-api-key': '你的KEY' },
  body: fd,
});
console.log(await res.json()); // { url, url_preview, url_fileid, code, ... }
```

```python
import requests

r = requests.post(
    'https://你的域名/api/upload',
    headers={'x-api-key': '你的KEY'},
    files={'file': ('photo.jpg', open('photo.jpg', 'rb'), 'image/jpeg')},
)
print(r.json()['url'])
```

规则：

- 字段名必须是 `file`
- 只接受 `image/*` 与 `video/*`，单文件 ≤ 20 MB
- 只有配置了 `UPLOAD_API_KEY` 才校验密钥；不配置＝完全公开
- 命中去重时返回 `dedup: true` 且 `url` 是首次上传的链接

---

## 鉴黄

在后台「站点设置 → 鉴黄」里配置，不需要改环境变量、不需要重新部署。

| 项 | 说明 |
| --- | --- |
| 服务商 | 目前支持 **Sightengine**（免费 2,000 次/月、500 次/天） |
| 密钥 | 填 `api_user` 与 `api_secret` 两个字段（早期只有一个 `mod_key`，写成 `user:secret` 也兼容） |
| 阈值 | 默认 `0.6`，`score >= 阈值` 判为命中（`rating=3`） |
| 检测范围 | 只检测图片；视频跳过；超过 12 MB 的图片跳过并注明原因 |
| 失败处理 | 接口失败/额度用尽按「未检测」处理，不阻断上传、不上墙 |
| 普通模式 | 命中后入库，但展示墙隐藏、站外直链跳转拦截图 |
| 严格模式 | 命中直接 `403` 拒收，不写库、不返回任何链接 |
| 自检 | 后台「鉴黄检测」按钮只读体检，不改数据 |

> 说明：Telegram 的"预览图"不一定真的更小。sendPhoto 上传后，某些小尺寸 `file_id` 用 `getFile` 取回来仍是原图，这是 Telegram 侧行为，不是本项目的 bug；页面已用固定尺寸容器 + 懒加载控制流量。

---

## 后台功能

`/admin` 四个视图：

1. **数据列表** — 缩略图、复制链接、上传者 IP / Referer / PV / 时间，屏蔽开关，单条删除，多选批量删除，关键词搜索，每页 10/20/50/100。
2. **访问日志** — 每次取图的 IP、Referer、时间；图片记录删除后历史日志仍保留。
3. **操作记录** — 屏蔽/恢复、删除、导入、鉴黄拒收等动作留痕，带操作 IP 与时间。
4. **站点设置** — 站点名/副标题/Logo/页脚、鉴黄参数、严格模式、展示墙数量、上传限频；底部还有 Telegram 菜单按钮的设置（把图床挂成会话输入框旁的 Web App 按钮）。

登录：`/login`，账号为环境变量 `BASIC_USER` / `BASIC_PASS`。

---

## 备份、恢复与重置

`imginfo` 只是索引。**索引丢了文件不会丢**（还在频道里），但所有直链会 404，所以建议定期导出。

```bash
# 导出索引（需要本机装 wrangler 并已登录）
npx wrangler d1 export image-node --remote --table=imginfo --output=imginfo-$(date +%F).csv
```

恢复不必手写 SQL：登录后台后调补录接口，内部按 `url` 去重，重复提交安全。

```bash
curl -X POST https://你的域名/api/admin/import \
  -H 'Content-Type: application/json' \
  -H 'Cookie: <后台会话 Cookie>' \
  -d '{"rows":[{"url":"/cfile/AgACAgU...","time":"2026-12-22 10:00:00","code":"2026/12/22/00001","ext":"jpeg"}]}'
```

单次最多 200 条，超出分批。返回 `{ submitted, inserted }`。

重置站点（只清 D1，不碰频道消息）：

```bash
# target: imginfo | tgimglog | admin_ops | code_seq | rate_hit | all（索引+日志）| full（全部初始化，保留站点设置）
curl -X POST https://你的域名/api/admin/purge \
  -H 'Content-Type: application/json' -b cookie.txt \
  -d '{"target":"full","confirm":"PURGE"}'
```

> 清 `code_seq` 会让流水号从 `00001` 重新开始。若频道里仍有历史消息、或 CDN 上还有旧链接缓存，建议**不要**清 `code_seq`，避免新旧链接撞号。

---

## 更新已有部署（升级）

新版本通常只改代码，不动数据。升级的本质就是：**把新代码重新构建部署一次**。D1 结构向后兼容，不会因为升级删你的记录。

### 先确认你是哪种部署方式

| 你的部署方式 | 该看哪一节 |
| --- | --- |
| Cloudflare Pages 连了 GitHub 仓库（最常见） | §A 同步上游并推送，自动构建 |
| 本地 `wrangler pages deploy` 手工上传 | §B 本地构建再上传 |
| 只在本机 `next dev` 跑着玩 | 拉代码 + `npm ci` 即可，不涉及线上 |

一直没动过的部署，升级不需要重做建库、建频道、建 Pages 项目那套流程。

### §A GitHub 集成：同步上游，推送构建

1. **同步上游代码**

   - 自己 fork 的：仓库页点 `Sync fork` → `Update branch`；或本地
     ```bash
     git remote add upstream https://github.com/xinya585/image-node.git
     git fetch upstream
     git merge upstream/main
     ```
   - 直接 clone 的：`git pull origin main`

2. **看这次到底改了什么**（决定要不要动 D1、要不要补变量）

   ```bash
   git log --oneline -10
   git diff HEAD@{1} -- .env.example schema.sql package.json
   ```

   - `.env.example` 多了条目 → 去 Pages 补变量，见 §环境变量变更
   - `schema.sql` 有变化 → 按 §D1 侧要做什么 处理
   - `package.json` / lock 变化 → 不用管，构建时会自动装依赖

3. **本地先构建一遍**（强烈建议，能提前暴露编译错误）

   ```bash
   npm ci
   npx next lint
   npx next build
   ```

   `next-on-pages` 在 Windows 原生环境跑不起来（会 `spawn bash ENOENT`），本地验到 `next build` 通过就够，真正的 edge 构建交给 Cloudflare。

4. **推送**

   ```bash
   git add -A        # 注意 -am 不会带上新增的未跟踪文件
   git commit -m "chore: sync upstream"
   git push origin main
   ```

5. **等构建完成**：Pages → 你的项目 → `部署`，最新一条的 `queued / initialize / clone_repo / build / deploy` 五个阶段全部 `success`，一般 1–3 分钟。失败就点进去看日志，不要在线上留半成品。

6. **验收**：照 §升级后自检 跑一遍。

7. **出问题先回滚**：见 §回滚与降级，不要边在线上试边改。

### §B 手工 wrangler 上传

```bash
git pull origin main
npm ci
npx @cloudflare/next-on-pages@1     # 产出 .vercel/output/static
npx wrangler pages deploy .vercel/output/static --project-name <你的项目名>
```

需在 Linux / macOS / WSL 下执行。重新上传不会丢环境变量和 D1 绑定，它们挂在 Pages 项目上，不跟着产物走。

### D1 侧要做什么

多数升级**什么都不用做**，代码会自己补：

| 对象 | 升级时是否自动处理 |
| --- | --- |
| `imginfo` 的新列 `ext` / `code` / `preview_id` / `hash` | 自动 `ALTER TABLE ADD COLUMN`（首次请求时补） |
| `code_seq` / `admin_ops` / `rate_hit` / `site_config` 表 | 自动 `CREATE TABLE IF NOT EXISTS` |
| `imginfo.rating`（老库可能没有这一列） | **不会自动补**，见下 |
| 索引 `idx_imginfo_time` / `idx_imginfo_code` / `idx_imginfo_hash` | 不自动建，建议顺手补 |

如果是从更早的版本升上来、`imginfo` 里还没有 `rating` 列，后台列表和取图会报 `no such column: rating`。升级前先在 D1 控制台执行：

```sql
ALTER TABLE imginfo ADD COLUMN rating INTEGER;
```

不确定自己缺哪些列，直接整段跑一遍仓库里的 `schema.sql`：全脚本都是 `CREATE ... IF NOT EXISTS`，幂等，重复执行不会删数据，还会把索引补齐。两种执行方式任选：

- D1 控制台 → 你的库 → 控制台，粘贴 `schema.sql` 全文执行
- `npx wrangler d1 execute <库名> --remote --file=./schema.sql`

索引对几百条数据无所谓，上万条后列表和按 `code` 查链接的差别就很明显，所以即使不报错也建议补一次。

### 环境变量变更

Pages 的环境变量不跟着代码走，新版本用到的新变量必须自己加：

1. 对比 `.env.example` 与线上已有清单（Pages → 设置 → 变量和机密）
2. 缺的补上；**生产环境和预览环境是两套**，线上跑生产就至少要在生产里配
3. 加完必须点一次「重试部署」才生效——改变量本身不触发部署

两条红线：`TG_BOT_TOKEN` 换了历史直链全部作废；`SECRET` 换了所有人后台登录态失效（重新登录即可，数据不受影响）。

### 兼容性日期与标志

`compatibility_date` / `compatibility_flags` 是 Pages 项目级设置，不会因为代码更新而变化。新版本如果要求更高的兼容性日期，要去 Pages → 设置 → 运行时 手动对齐，再重试部署。判断标准见 [部署上线](#部署上线) 的 §5。

### 升级后自检

```bash
SITE=https://你的域名

curl -s -o /dev/null -w '%{http_code}\n' $SITE/           # 200
curl -s $SITE/api/total                                   # {"success":true,...,"total":N}；用 GET，别用 curl -I
curl -s -o /dev/null -w '%{http_code}\n' $SITE/api-docs   # 200

curl -s -F 'file=@./test.jpg' $SITE/api/upload            # 拿到 url
curl -s -o /dev/null -w '%{http_code} %{content_type}\n' "$SITE<上一步返回的 url>"
```

浏览器再确认四件事：首页展示墙出图正常；`/admin` 数据列表能翻页、快速连点不白屏；点缩略图能开大图；后台「站点设置 → 测试鉴黄」返回连通。

### 升级常见故障

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| 构建失败 | 依赖或语法问题，或新增文件没提交 | 看构建日志，本地 `next build` 复现 |
| 部署 success 但整站 500 | 漏环境变量、D1 绑定名不是 `IMG`、变量只加在预览环境 | 补齐后重试部署 |
| 打开跳到 `cdn-cgi/errors/no-nodejs_compat` | 兼容性日期在 2024-09-23 ~ 2026-08-03 之间却没加 `nodejs_compat` | 补标志，或把日期改到 `2026-09-02` |
| 后台列表 / 取图报 `no such column` | 老库缺列（典型是 `rating`） | 执行 `schema.sql` 或对应 `ALTER TABLE` |
| 样式错乱、还是旧版界面 | 浏览器或 CDN 缓存 | 硬刷新；确认响应头没被改成可缓存 |
| 历史直链全部 404 | 换过 `TG_BOT_TOKEN` / 频道，或频道消息被删 | 无法恢复，见 §安全边界与已知限制 |

---

## 回滚与降级

1. **回滚代码**：Pages → 你的项目 → `部署` → 找到上一个正常版本 → `...` → `回滚到此部署`。秒级生效，不需要重新构建，GitHub 集成和手工上传的部署都走这里。
2. **数据不用回滚**：表结构只加列、不删列，旧代码能直接跑在新库上；升级时自动补过的列留在库里不影响运行。
3. **回滚后仍 500**：确认环境变量、D1 绑定、兼容性日期是不是被新版本改过，对照 `.env.example` 与 [部署上线](#部署上线) 的 §4、§5 逐项核一遍。

---

## 常见问题

**首页 500 / 取图报错**
按顺序查三件事：① `TG_BOT_TOKEN`、`TG_CHAT_ID` 是否加在**生产环境**；② D1 绑定变量名是否严格为 `IMG`；③ 兼容性日期是否 ≥ `2026-08-04`（此日期起 Node 兼容默认开启），或是否显式加了 `nodejs_compat`，加完有没有重试部署。

**部署成功，但一打开就白屏/报错，地址跳到 `cdn-cgi/errors/no-nodejs_compat`**
Node 兼容层没生效：兼容性日期落在 `2024-09-23` ~ `2026-08-03` 之间却漏了 `nodejs_compat`。补上标志（或把日期改到 `2026-09-02`）再重试部署即可。注意构建阶段不会报这个错，它只在访问时出现。

**上传返回 500，提示 TG_BOT_TOKEN 未设置**
变量加在了预览环境、或加完没重试部署。Pages 的预览环境和生产环境变量是分开的。

**上传返回 400 `no file`**
`multipart/form-data` 的字段名必须是 `file`。

**上传返回 400 `only image or video allowed`**
只收图片和视频，把频道当文件盘用的上传会被拒。

**上传返回 400 `file too large, max 20MB`**
Telegram Bot API 的 `getFile` 单文件上限就是 20 MB，放开也取不回来。

**上传返回 429**
触发按 IP 限频。等 `Retry-After` 秒，或到后台把 `rate_per_min` / `rate_per_hour` 调大/设为 0。

**直链 404**
两种可能：频道里对应消息被删了（无解，文件已不在 Telegram），或 `imginfo` 里这条索引被删了（可用补录接口恢复）。

**删除记录后链接还能打开（且过了几分钟仍能打开）**
先确认是不是浏览器本地缓存（强刷 / 无痕），再检查 CDN 是否缓存了旧响应。本项目响应头已强制 `private` + `CDN-Cache-Control: no-store`，正常情况下删除即 404。

**后台能登录但看不到任何数据**
数据列表为空是正常的（还没上传）。若上传成功但列表没有，检查 D1 绑定是否指到了正确的库。

**想换机器人 Token**
换完所有历史 `file_id` 全部失效、直链全 404。除非确认放弃历史文件，否则不要换。

**能换 Telegram 频道吗**
可以，但等于从零开始：旧文件仍在旧频道、旧 token 作用域下，新频道里没有任何历史消息。换之前先把旧数据导出留档。

---

## 本地开发

```bash
npm ci
cp .env.example .env.local     # 填 TG_BOT_TOKEN / TG_CHAT_ID / BASIC_USER / BASIC_PASS / SECRET
npm run dev                    # http://localhost:3000
```

本地没有 Cloudflare 的 D1 绑定时，涉及数据库的接口会退化（上传不写索引），页面本身可以正常浏览。

想连通真实 D1 跑完整链路：

```bash
# 1. 复制示例并填自己的 account_id / database_id
cp wrangler.toml.example wrangler.toml

# 2. 建本地 D1 表（等价于在控制台执行 schema.sql）
npm run d1

# 3. 用 Cloudflare 运行时启动
npx @cloudflare/next-on-pages
npx wrangler pages dev .vercel/output/static --d1 IMG=<库名>
```

> `next-on-pages` 的构建步骤依赖 bash，Windows 建议在 WSL 或 Git Bash 里执行。

---

## 目录结构

```
src/
├─ app/
│  ├─ page.js                 前台：上传、展示墙、明暗切换
│  ├─ admin/page.js           后台：列表 / 访问日志 / 操作记录 / 站点设置
│  ├─ login/page.jsx          登录页
│  ├─ api-docs/page.js        接口文档页
│  ├─ layout.js               全局布局与元信息
│  └─ api/
│     ├─ cfile/[...name]/     取原图（分级路径 + 老 file_id）
│     ├─ thumb/[...name]/     取预览图
│     ├─ enableauthapi/       网页上传 tgchannel、会话状态 isauth
│     ├─ upload/              第三方上传入口
│     ├─ recent/ total/ config/ ip/
│     └─ admin/               列表、日志、删除、批量删除、屏蔽、导入、配置、取图代理、Telegram 运维、清空、序号
├─ components/                表格、开关、灯箱、主题切换等 UI
├─ lib/
│  ├─ naming.js               分级命名 + 流水号 + SHA-256
│  ├─ moderation.js           Sightengine 鉴黄
│  ├─ rateLimit.js            按 IP 的分钟/小时限流
│  ├─ siteConfig.js           站点配置读写与默认值
│  ├─ oplog.js                后台操作留痕
│  └─ http.js                 统一的客户端 IP 解析
├─ auth.js                    NextAuth 配置（Credentials）
└─ middleware.js              后台路由与接口守卫

schema.sql                    D1 建表脚本（幂等）
wrangler.toml.example         本地 D1 绑定示例
.env.example                  环境变量模板
docs/deploy.md                完整部署手册
```

---

## 安全边界与已知限制

- **登录**：单管理员账号（`BASIC_USER`/`BASIC_PASS`），会话 JWT 由 `SECRET` 签名；代码里**不含任何内置兜底密钥**，`SECRET` 缺失时登录直接不可用，不会退化成可伪造状态。
- **接口鉴权**：`/api/admin/*` 由 middleware 统一拦截——未登录返回 401，非管理员返回 403；`/api/enableauthapi/*` 在 `ENABLE_AUTH_API=true` 时要求会话。
- **上传默认公开**：这是"免登录图床"的设计取舍。已内置按 IP 限频，若对外公开建议再叠加 Cloudflare WAF Rate Limiting 或 Turnstile。
- **文件类型**：按 `Content-Type` 只放行 `image/*`、`video/*`，并校验 20 MB 上限；不解析文件内容做二次校验。
- **数据一致性**：索引与频道消息是弱一致——删索引不删消息（链接失效但文件还在频道），删消息不删索引（链接 404 且不可恢复）。
- **免费额度**：Pages 请求数、D1 读写行数、Telegram Bot API 调用频率都在免费额度内可跑，但公开图床被刷会消耗额度，务必配好限频。

---

## License

私有项目，未随附开源许可证（即保留所有权利）。
