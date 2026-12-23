# 部署手册

从零把 image-node 部署到自己的 Cloudflare 账号 + Telegram 频道。全程免费额度内可跑完。

预计耗时 20 分钟。

---

## 0. 准备

- 一个 Cloudflare 账号（`Workers & Pages` 与 `D1` 免费额度足够）
- 一个 GitHub 账号（Pages 从仓库构建）
- 一个 Telegram 账号
- Node.js 18+（仅本地验证用，可选）

---

## 1. 准备 Telegram 侧

### 1.1 建机器人，拿 Token

在 Telegram 里找 [@BotFather](https://t.me/BotFather)：

```
/newbot
→ 依次输入机器人名称、用户名（需以 bot 结尾）
→ 拿到形如 1234567890:AAxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx 的 Token
```

这个字符串就是 `TG_BOT_TOKEN`。

### 1.2 建频道，把机器人设为管理员

- 新建一个**频道**（公开/私有都行）
- 频道 → 管理员 → 添加管理员 → 搜索你的机器人用户名 → 添加
- 权限至少保留「发布消息」即可

> 不要用群组，也不要在之后删除频道里的消息：文件本体就是频道消息，删了直链就失效。

### 1.3 拿频道 ID

把机器人拉进频道后，在频道里随便发一条消息，然后访问：

```
https://api.telegram.org/bot<TG_BOT_TOKEN>/getUpdates
```

在返回的 JSON 里找 `"chat":{"id":-100xxxxxxxxxx`，这个负数就是 `TG_CHAT_ID`。

公开频道也可以用 `@channelusername` 形式。私密频道只能用数字 ID。

---

## 2. 准备仓库

两种方式任选：

- **Fork** 本仓库到自己账号（推荐，方便后续改）
- 或下载代码后 `git push` 到你自己的新仓库

仓库保持默认分支 `main`。

---

## 3. 建 D1 数据库

Cloudflare 控制台 → `存储和数据库` → `D1 SQLite` → `创建`

- 名称随意，例如 `IMG`
- 创建后在 `控制台` 标签里执行建表脚本：把仓库根目录 `schema.sql` 的内容整段粘进去执行（脚本全是 `CREATE ... IF NOT EXISTS`，可重复执行；不执行也能跑，应用会按需建表补列）

数据结构：

| 表 | 用途 |
| --- | --- |
| `imginfo` | 上传索引：`url` / `ip` / `referer` / `rating` / `total` / `time` / `ext` / `code` / `preview_id` / `hash` |
| `code_seq` | 每日流水号计数器（只增不减，避免删记录后重号） |
| `tgimglog` | 访问与上传日志 |
| `site_config` | 站点设置（站点名、Logo、底部提示、鉴黄、限频等，后台可改） |
| `admin_ops` | 后台操作留痕（屏蔽/恢复、删除、导入） |
| `rate_hit` | 上传限频计数桶（按 IP 的分钟/小时窗口） |

---

## 4. 创建 Pages 项目

控制台 → `Workers 和 Pages` → `创建` → `Pages` → `连接到 Git`

选中你的仓库，构建设置按下面填：

| 项 | 值 |
| --- | --- |
| 框架预设 | Next.js（或 None，都能用，构建命令会覆盖） |
| 构建命令 | `npx @cloudflare/next-on-pages@1` |
| 构建输出目录 | `.vercel/output/static` |
| 根目录 | 留空 |
| 环境变量（构建期） | `NODE_VERSION=20`（可选，锁 Node 大版本） |

保存并部署。首次构建会失败或跑不通页面，因为还缺环境变量和 D1 绑定，属正常，继续下一步。

---

## 5. 配置环境变量

项目 → `设置` → `变量和机密` → 生产环境，逐个添加（机密类型选「机密」）：

| 变量 | 示例 | 类型 |
| --- | --- | --- |
| `TG_BOT_TOKEN` | `1234567890:AAxxxxxxxx...` | 机密 |
| `TG_CHAT_ID` | `-1001234567890` | 机密 |
| `BASIC_USER` | `admin` | 文本 |
| `BASIC_PASS` | 强密码 | 机密 |
| `SECRET` | 64 位随机串 | 机密 |
| `ENABLE_AUTH_API` | `false` | 文本 |

`SECRET` 生成方式：

```bash
openssl rand -hex 32
```

> `ENABLE_AUTH_API=false` 表示**任何人免登录即可上传**，这是本项目的默认形态。如果你要限制上传者，改成 `true` 并同时配置 `REGULAR_USER` / `REGULAR_PASS`。

---

## 6. 绑定 D1

项目 → `设置` → `函数`（或 `绑定`）→ `D1 数据库绑定` → 添加：

| 项 | 值 |
| --- | --- |
| 变量名 | `IMG` ← **必须是这个，写死在代码里** |
| D1 数据库 | 选第 3 步建的那个 |

---

## 7. 兼容性标志

项目 → `设置` → `函数` → `兼容性标志`：

- 生产环境添加 `nodejs_compat`
- 兼容性日期填一个较新的日期（例如 `2024-09-23` 之后的任意日期）

改完去 `部署` 页，找到最新一次部署点 **重试部署**，让新配置生效。

---

## 8. 验收

```bash
# 首页应为 200
curl -I https://<你的项目>.pages.dev/

# 总数接口应返回 total 数字（0 也算正常）
curl https://<你的项目>.pages.dev/api/total

# 免登录上传一张图
curl -X POST https://<你的项目>.pages.dev/api/enableauthapi/tgchannel \
  -F "file=@./test.png;type=image/png"

# 把返回的 url 取一次，应为 200 且 content-type 为图片
curl -I https://<你的项目>.pages.dev/api/cfile/<file_id>
```

后台：访问 `/login`，用 `BASIC_USER` / `BASIC_PASS` 登录，应能看到刚才上传的记录，并可多选批量删除。

---

## 9. 绑定自定义域名

前提：域名已托管在同一个 Cloudflare 账号下。

1. Pages 项目 → `自定义域` → `设置自定义域` → 输入 `image.example.com`
2. 若域名在同一账号，控制台会提示需要一条 CNAME：

   | 类型 | 名称 | 内容 | 代理 |
   | --- | --- | --- | --- |
   | CNAME | `image` | `<项目名>.pages.dev` | 已代理（橙云） |

3. 到 `DNS` → `记录` 里确认/修正这条 CNAME 指向**当前项目**的 `*.pages.dev`
4. 回到 Pages 自定义域页，状态变为 `Active` 即生效（通常 1 分钟内，证书签发再等一会）

> 常见坑：域名从别的 Pages 项目搬过来时，CNAME 还指着旧项目的 `*.pages.dev`，此时自定义域会一直 `pending`，访问返回 522。把 CNAME 内容改成新项目的 `*.pages.dev` 即可。

---

## 10. 备份与恢复

索引表 `imginfo` 丢了不会丢文件（文件还在 Telegram 频道），但所有直链会 404。建议做定期备份：

```bash
npx wrangler d1 export IMG --remote --table=imginfo --output=imginfo-$(date +%F).csv
```

需要回填时，登录后台后调补录接口（按 `url` 去重，可重复执行）：

```bash
curl -X POST https://image.example.com/api/admin/import \
  -H 'Content-Type: application/json' \
  -H 'Cookie: <后台会话 Cookie>' \
  -d '{"rows":[{"url":"/cfile/AgACAgU...","time":"2026-12-22 10:00:00","ip":"restored","referer":"restored"}]}'
```

单次最多 200 条，超出请分批。返回 `{ submitted, inserted }`。

---

## 常见问题

**部署成功但首页 500 / 取图报错**
检查三件事：`TG_BOT_TOKEN`、`TG_CHAT_ID` 是否配置在**生产环境**；D1 绑定变量名是否为 `IMG`；兼容性标志是否包含 `nodejs_compat` 并已重试部署。

**上传返回 500，消息里提示 TG_BOT_TOKEN 未设置**
环境变量加在了预览环境而访问的是生产域名，或改完没有重试部署。

**上传返回 400 `no file`**
`multipart/form-data` 的字段名必须是 `file`。

**直链突然 404**
两种可能：频道里的对应消息被删了，或 `imginfo` 里该条索引被删了。前者无解（文件已不在 Telegram），后者可用补录接口恢复。

**想换机器人 Token**
换完之后所有历史 `file_id` 都会失效，直链全部 404。除非你确认放弃历史文件，否则不要换。

**20 MB 上限能不能放开**
Telegram Bot API 的 `getFile` 只允许下载 20 MB 以内的文件，放开也取不回来。大文件请另存 R2 或其他对象存储。
