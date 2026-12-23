# 部署手册

从零把 image-node 部署到自己的 Cloudflare 账号 + Telegram 频道，全程在免费额度内。

预计耗时 20 分钟。**第 1–7 步走完才能上线，第 8 步必须逐项验收。**

```
Telegram 机器人 + 频道  →  D1 数据库  →  Pages 项目  →  环境变量  →  D1 绑定 + 兼容性  →  重试部署  →  验收  →  绑域名
      §1                     §2           §3            §4          §5–6               §7        §8       §9
```

---

## 0. 准备

| 需要的 | 说明 |
| --- | --- |
| Cloudflare 账号 | Pages + D1 免费额度足够 |
| GitHub 账号 | Pages 从仓库构建，需要仓库读权限 |
| Telegram 账号 | 一个机器人 + 一个频道 |
| Node.js 18+ | 只有本地构建/D1 命令行操作才需要，纯网页操作可跳过 |

先把仓库弄到你自己的 GitHub 账号下（Fork，或新建仓库后 `git push`），默认分支保持 `main`。

---

## 1. Telegram 侧

### 1.1 建机器人，拿 Token

Telegram 里找 [@BotFather](https://t.me/BotFather)：

```
/newbot
→ 输入机器人显示名（随便写）
→ 输入用户名（必须以 bot 结尾，全局唯一）
→ 收到 Token：1234567890:AAxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
```

这个字符串就是 `TG_BOT_TOKEN`。**它决定所有历史直链能不能取回文件，一旦上线就不要更换。**

### 1.2 建频道，把机器人设为管理员

- 新建**频道**（公开、私有都行；不要用群组）
- 频道 → 管理员 → 添加管理员 → 搜索机器人用户名 → 添加
- 权限保留「发布消息」即可（删消息权限也没必要给）

> 频道里的消息就是文件本体。**不要清理频道消息**，删一条就有一条直链永久失效。

### 1.3 拿频道 ID

在频道里随便发一条消息，然后浏览器打开：

```
https://api.telegram.org/bot<TG_BOT_TOKEN>/getUpdates
```

在返回的 JSON 里找：

```json
"chat": { "id": -1001234567890, "title": "...", "type": "channel" }
```

这个负数 `-1001234567890` 就是 `TG_CHAT_ID`。

- 私有频道：只能用数字 ID。
- 公开频道：也可以用 `@channelusername` 形式。

`getUpdates` 返回空？把机器人从频道移除再加回来，先发消息、再刷接口；或改用 `https://api.telegram.org/bot<TOKEN>/getChat?chat_id=@channelusername`。

---

## 2. 建 D1 数据库

Cloudflare 控制台 → `存储和数据库`（Storage & Databases）→ `D1 SQLite` → `创建`

- 数据库名：随意，例如 `image-node`（这个名字后面只在命令行导出时用到，代码里不依赖）
- 创建后进入该库 → `控制台`（Console）标签 → 把仓库根目录 [`schema.sql`](../schema.sql) 整段粘贴 → 执行

脚本全部是 `CREATE ... IF NOT EXISTS`，**可以重复执行、不会删任何数据**。

> 不执行也能跑：应用首次访问会按需建表、按需补列。执行脚本只是为了把结构一次建全，省去冷启动期间的建表请求。

建完的 6 张表：

| 表 | 用途 |
| --- | --- |
| `imginfo` | 上传索引，一条记录 = 频道里的一条消息（`url` / `code` / `ext` / `preview_id` / `hash` / `rating` / `total` / `time` …） |
| `code_seq` | 每日流水号计数器，只增不减，避免删记录后链接重号 |
| `tgimglog` | 每次取图的访问日志 |
| `site_config` | 站点设置（站点名、Logo、页脚、鉴黄、限频），后台可改 |
| `admin_ops` | 后台操作留痕（屏蔽/恢复、删除、导入、鉴黄拒收） |
| `rate_hit` | 上传限频计数桶（按 IP 的分钟/小时窗口） |

---

## 3. 创建 Pages 项目

控制台 → `Workers 和 Pages` → `创建` → `Pages` → `连接到 Git` → 选仓库 → `开始设置`。

构建配置：

| 项 | 值 | 说明 |
| --- | --- | --- |
| 项目名 | 例如 `image-node` | 决定默认域名 `image-node.pages.dev` |
| 生产分支 | `main` | 之后每次 push 到 main 都会自动部署 |
| 框架预设 | `Next.js`（选 `None` 也行） | 构建命令会覆盖预设行为 |
| 构建命令 | `npx @cloudflare/next-on-pages@1` | 必须，产出 Cloudflare 格式 |
| 构建输出目录 | `.vercel/output/static` | 必须一字不差，注意前面的点 |
| 根目录 | 留空 | 仓库根就是 Next 项目根 |
| 环境变量（构建期） | `NODE_VERSION=20` | 可选，锁住 Node 大版本，避免平台升级带来意外 |

点「保存并部署」，等第一次构建结束。

> 首次部署**页面报错是正常的**——此时还没有环境变量、没有 D1 绑定。继续第 4、5、6 步，最后统一重试部署（第 7 步）。
> 若构建直接失败，先看日志里是不是 `next-on-pages` 提示缺少 `nodejs_compat`（第 6 步）或 Node 版本过低。

---

## 4. 配置环境变量

项目 → `设置` → `变量和机密`（Variables and Secrets）→ **生产环境** → 逐条添加：

| 变量 | 示例 | 类型 | 必填 |
| --- | --- | --- | --- |
| `TG_BOT_TOKEN` | `1234567890:AAxxxx...` | 机密 | ✅ |
| `TG_CHAT_ID` | `-1001234567890` | 机密 | ✅ |
| `BASIC_USER` | `admin` | 文本 | ✅ |
| `BASIC_PASS` | 你自己定的强密码 | 机密 | ✅ |
| `SECRET` | 64 位随机串 | 机密 | ✅ |
| `ENABLE_AUTH_API` | `false` | 文本 | 否 |
| `REGULAR_USER` | `guest` | 文本 | 否 |
| `REGULAR_PASS` | 访客密码 | 机密 | 否 |
| `UPLOAD_API_KEY` | 第三方接口密钥 | 机密 | 否 |
| `TG_WEBHOOK_SECRET` | 随机串 | 机密 | 否 |

生成 `SECRET`：

```bash
openssl rand -hex 32
```

```powershell
# Windows PowerShell 没有 openssl 时
-join ((1..64) | ForEach-Object { '{0:x}' -f (Get-Random -Max 16) })
```

几个要点：

- **`SECRET` 必须自己生成**。代码里没有任何兜底默认值，缺失时登录不可用；用过示例值等于把登录态交出去。
- `ENABLE_AUTH_API=false`（默认）＝**任何人免登录可上传**，这是"公开图床"形态。要限制上传者就设 `true`，并配好 `REGULAR_USER` / `REGULAR_PASS`。
- `UPLOAD_API_KEY` 不填＝第三方上传接口完全公开。对外提供服务时建议填上。
- **预览环境和生产环境的变量是分开的**：只加在预览环境，访问生产域名会报 "TG_BOT_TOKEN is not Set"。

---

## 5. 绑定 D1

项目 → `设置` → `函数`（Functions）→ `D1 数据库绑定` → `添加绑定`：

| 项 | 值 |
| --- | --- |
| 变量名 | `IMG` ← **必须一字不差，代码里写死** |
| D1 数据库 | 选第 2 步建的库 |

没有"函数"标签的旧界面，绑定在 `设置` → `绑定`（Bindings）里，操作一样。

---

## 6. 兼容性标志

同一页 `设置` → `函数` → `兼容性标志`（Compatibility flags）：

| 项 | 填什么 |
| --- | --- |
| `生产环境` 标志 | `nodejs_compat` |
| `预览环境` 标志 | `nodejs_compat`（建议与生产一致） |
| `兼容性日期`（Compatibility date） | `2026-09-02`（或任意 ≥ `2026-08-04` 的日期） |

### 这个标志到底是不是必须的

它**不是无条件必须**，取决于兼容性日期。Cloudflare 的规则是：

| 兼容性日期 | `nodejs_compat` | 结果 |
| --- | --- | --- |
| ≥ `2026-08-04` | 默认开启，可写可不写 | 能跑。已设了 flag 的项目不必删，官方明确向后兼容 |
| `2024-09-23` ~ `2026-08-03` | **必须显式加** | 不加就报错 |
| ≤ `2024-09-22` | 需 `nodejs_compat` + `nodejs_compat_v2` | 只加一个会缺 v2 行为 |

关于"报错"，要说清它长什么样：

- **构建阶段不会因为缺这个标志失败**。`@cloudflare/next-on-pages` 在构建时只做一件事——把 Cloudflare 自带的一个错误页复制到产物里（`cdn-cgi/errors/no-nodejs_compat.html`），并不会去校验你的 flag。
- **报错发生在访问时**：Worker 一加载就撞上缺失的 Node API（`process`、`Buffer`、`AsyncLocalStorage`），请求被替换成那个 `no-nodejs_compat` 错误页。表现是「部署成功、一打开就报错/白屏」，很容易被误判成代码问题或 D1 问题。

所以最省心的组合是：**日期填新（≥ 2026-08-04）＋ 标志照写**。两边都成立时不会互相冲突，且以后有人把日期改回旧值也不会把站点弄挂。

### 事后核对线上到底配了什么

控制台看不全时，用 API 直接看项目实际生效值：

```bash
curl -s -H "Authorization: Bearer $CF_TOKEN" \
  "https://api.cloudflare.com/client/v4/accounts/<ACCOUNT_ID>/pages/projects/<项目名>" \
  | grep -o '"compatibility_date":"[^"]*"\|"compatibility_flags":\[[^]]*\]'
```

返回 `compatibility_flags: []` 且 `compatibility_date` ≥ `2026-08-04` → 说明走的是"默认开启"，正常。
返回 `compatibility_flags: []` 且日期落在 `2024-09-23` ~ `2026-08-03` → 一定会有 `no-nodejs_compat` 错误页，把 flag 补上再重试部署。


---

## 7. 重试部署（关键一步）

环境变量、D1 绑定、兼容性标志这三类配置**不会自动进入已存在的部署**。

去项目 → `部署`（Deployments）→ 找到最新一次部署 → 右侧 `...` → **重试部署**（Retry deployment）。

也可以往 `main` 推一个空提交触发新构建：

```bash
git commit --allow-empty -m "chore: retrigger deploy" && git push
```

等状态变成 `成功 / success`（构建约 1–3 分钟）。

---

## 8. 验收

### 8.1 网页验收

打开 `https://<项目名>.pages.dev`，逐项确认：

| 检查项 | 预期结果 |
| --- | --- |
| 首页 | 200，能看到上传区与「近期展示墙」空状态，无报错弹窗 |
| 上传一张图 | 出现缩略图，给出三条链接（原图 / 预览 / 带后缀） |
| 点「复制链接」后新窗口打开 | 200，`Content-Type` 是对应图片类型，地址带 `.jpeg` 等后缀 |
| `/login` 用 `BASIC_USER` / `BASIC_PASS` 登录 | 进入 `/admin`，列表里有刚才那条记录 |
| 后台删除该记录 | 三条链接**立即 404**（正确行为） |
| 后台「站点设置」改站点名 → 保存 → 刷新首页 | 新名字生效并保留 |
| `/api-docs` | 接口文档页正常渲染 |

### 8.2 命令行验收

```bash
# 首页
curl -I https://<项目名>.pages.dev/

# 总数（0 也算正常）
curl https://<项目名>.pages.dev/api/total

# 免登录上传
curl -X POST https://<项目名>.pages.dev/api/enableauthapi/tgchannel \
  -F "file=@./test.png;type=image/png"

# 用返回的 url 取图，应为 200 + 图片类型
curl -I https://<项目名>.pages.dev/api/cfile/2026/12/23/00001.jpeg
```

```powershell
# Windows PowerShell 等价写法
curl.exe -I https://<项目名>.pages.dev/
curl.exe https://<项目名>.pages.dev/api/total
curl.exe -X POST https://<项目名>.pages.dev/api/enableauthapi/tgchannel -F "file=@.\test.png;type=image/png"
curl.exe -I https://<项目名>.pages.dev/api/cfile/2026/12/23/00001.jpeg
```

> PowerShell 里 `curl` 是 `Invoke-WebRequest` 的别名，参数不兼容，必须写 `curl.exe`。

### 8.3 上线前最后一遍

- [ ] `SECRET` 是自己随机生成的
- [ ] `BASIC_PASS` 不是弱密码，没有和别处复用
- [ ] 对外公开时已开启限频（后台可调），或额外加了 WAF 限速
- [ ] 已在后台点过「鉴黄检测」（若开启鉴黄），确认额度与密钥可用
- [ ] 已确认 Telegram 频道里的消息不会被日常清理

---

## 9. 绑定自定义域名

前提：域名托管在**同一个 Cloudflare 账号**。

1. Pages 项目 → `自定义域`（Custom domains）→ `设置自定义域` → 输入 `image.example.com`
2. 按提示在 DNS 添加记录：

   | 类型 | 名称 | 内容 | 代理状态 |
   | --- | --- | --- | --- |
   | CNAME | `image` | `<项目名>.pages.dev` | 已代理（橙云） |

3. 到 `DNS` → `记录` 确认这条 CNAME 指向的是**当前项目**的 `*.pages.dev`
4. 回到自定义域页，状态变 `Active` 即生效（证书签发通常 1–5 分钟）

**最常见的坑**：域名以前指向别的 Pages 项目，CNAME 还挂在旧项目的 `*.pages.dev` 上。此时自定义域一直 `pending`、访问返回 522。把 CNAME 内容改成新项目的域名，删掉旧记录，再等证书签一次。

域名不在 Cloudflare？把 NS 迁过来最省事；用 CNAME 接入的话证书和缓存策略都要单独配，不建议。

---

## 10. 上线之后：升级、回滚、迁移

### 10.1 更新已有部署

已经上线过一次的站点，升级不用重做 §1–§9 的任何一步：频道、D1 库、Pages 项目、环境变量、绑定全都留着，只有代码换新。

#### 第 1 步：拿到新代码

```bash
# 自己 fork 的（推荐这条）
git remote add upstream https://github.com/xinya585/image-node.git   # 只需一次
git fetch upstream
git merge upstream/main

# 直接 clone 的
git pull origin main
```

不想用命令行，也可以在 GitHub 仓库页点 `Sync fork` → `Update branch`，效果一样。

#### 第 2 步：判断这次要不要动数据库和变量

```bash
git log --oneline -10
git diff HEAD@{1} -- .env.example schema.sql package.json
```

| diff 里出现了什么 | 要做什么 |
| --- | --- |
| `.env.example` 新增条目 | 去 Pages → 设置 → 变量和机密 补上，然后重试部署（见第 4 步） |
| `schema.sql` 有改动 | 按第 3 步执行一次（幂等，安全） |
| `package.json` / lock 变化 | 什么都不用做，构建时会自动装依赖 |
| 以上都没有 | 纯代码升级，直接进第 3 步 |

#### 第 3 步：数据库迁移（多数情况可跳过）

代码自身会在首次请求时补：`imginfo` 的 `ext` / `code` / `preview_id` / `hash` 四列，以及 `code_seq` / `admin_ops` / `rate_hit` / `site_config` 四张表。

不会自动补的只有两类，需要手动处理（下面两条命令任选其一；直接跑 `schema.sql` 会一次性补全，含索引）：

```sql
-- 老库可能缺这一列，缺了后台列表和取图会报 no such column: rating
ALTER TABLE imginfo ADD COLUMN rating INTEGER;
```

```bash
# 索引不会自动建；全脚本幂等，重复执行不会删数据
npx wrangler d1 execute <库名> --remote --file=./schema.sql
```

也可以在 D1 控制台整段粘贴 `schema.sql` 执行。数据量上万时索引差别明显，建议顺手补。

#### 第 4 步：构建并部署

GitHub 集成（Pages 连了仓库）：

```bash
npm ci
npx next lint
npx next build      # 可选但强烈建议，本地先暴露编译错误
git add -A          # 注意：-am 不会带上新增的未跟踪文件
git commit -m "chore: sync upstream"
git push origin main
```

push 后自动构建，1–3 分钟。到 Pages → 你的项目 → `部署`，确认最新一条五个阶段全绿。

手工 wrangler 上传（需 Linux / macOS / WSL，Windows 原生不行）：

```bash
git pull origin main
npm ci
npx @cloudflare/next-on-pages@1
npx wrangler pages deploy .vercel/output/static --project-name <你的项目名>
```

改了环境变量、D1 绑定或兼容性设置，**必须点一次「重试部署」**才生效——这三类改动本身不会触发部署。

#### 第 5 步：验收到能用的程度

```bash
SITE=https://你的域名
curl -s -o /dev/null -w '%{http_code}\n' $SITE/           # 200
curl -s $SITE/api/total                                   # success:true（用 GET，curl -I 走 HEAD 会 500）
curl -s -F 'file=@./test.jpg' $SITE/api/upload            # 拿到 url
curl -s -o /dev/null -w '%{http_code}\n' "$SITE<上一步的 url>"
```

再走一遍浏览器：首页展示墙出图、`/admin` 列表能翻页且快速连点不白屏、缩略图能开大图、后台「测试鉴黄」连通。四项都过才算升级完成。

#### 第 6 步：出问题怎么退

看 §10.2 回滚。原则是**先回滚再排查**，不要在线上直接改代码试。

### 10.2 回滚

`部署` 页 → 找到上一个正常版本 → `...` → `回滚到此部署`。GitHub 集成和手工 `wrangler pages deploy` 的部署都在这一个列表里，秒级生效、不用重新构建。

数据结构向后兼容（只加列、不删列），旧代码可以直接跑在新库上，升级时自动补的列留着也不影响旧代码。

回滚后仍报 500，按 §12 排错的前三条核对环境变量、D1 绑定名与兼容性设置。

### 10.3 清空 / 初始化站点

后台有清空入口，也可以调接口（`target` ∈ `imginfo` / `tgimglog` / `admin_ops` / `code_seq` / `rate_hit` / `all` / `full`）：

```bash
curl -X POST https://image.example.com/api/admin/purge \
  -H 'Content-Type: application/json' -b cookie.txt \
  -d '{"target":"full","confirm":"PURGE"}'
```

`full` = 清空所有业务表，**保留 `site_config`**（站点设置不丢）。

> 清 `code_seq` 会让流水号从 `00001` 重来。如果频道里还有历史消息、或 CDN 上还有缓存，**不要清 `code_seq`**，否则新旧链接会撞号。

想保留索引、只重置计数，用：

```bash
curl -X POST https://image.example.com/api/admin/seq \
  -H 'Content-Type: application/json' -b cookie.txt \
  -d '{"prefix":"2026/12/23","last":100}'
```

### 10.4 换域名 / 换账号

- **换域名**：新域名绑上后，旧链接全部失效（链接里含域名）。建议保留旧域名继续解析，或批量更新索引里的 `url` 字段前先备份。
- **换 Cloudflare 账号**：等于重做 §2–§9，D1 需要导出再导入，Pages 项目要重建。
- **换机器人 Token**：所有历史 `file_id` 全部失效，直链全 404。除非确认放弃历史文件，否则不要换。
- **换频道**：旧文件仍在旧频道作用域下，新频道里没有任何历史消息，等价于从零开始；换之前先导出索引留档。

---

## 11. 备份与恢复

`imginfo` 只是索引，文件本体在 Telegram。索引丢了文件不会丢，但所有直链会 404。

```bash
# 导出索引（需本机装 wrangler 并已 wrangler login）
npx wrangler d1 export <库名> --remote --table=imginfo --output=imginfo-2026-12-23.csv
```

恢复走补录接口，按 `url` 去重，重复提交安全：

```bash
curl -X POST https://image.example.com/api/admin/import \
  -H 'Content-Type: application/json' \
  -H 'Cookie: <后台会话 Cookie>' \
  -d '{"rows":[{"url":"/cfile/AgACAgU...","time":"2026-12-22 10:00:00","code":"2026/12/22/00001","ext":"jpeg","ip":"restored","referer":"restored"}]}'
```

单次最多 200 条，超出分批。返回 `{ submitted, inserted }`。

---

## 12. 排错

| 现象 | 原因与处理 |
| --- | --- |
| 构建失败，日志提示 `nodejs_compat` | 兼容性标志/日期没设对；也先确认构建命令与输出目录是否与 §3 一致 |
| 部署成功，但一打开就白屏/报错，地址变成 `cdn-cgi/errors/no-nodejs_compat` | 兼容性日期落在 `2024-09-23`~`2026-08-03` 且没加 `nodejs_compat`；补标志（或把日期改到 ≥ `2026-08-04`）后重试部署 |
| 构建成功但首页 500 | 三连查：生产环境变量齐不齐 → D1 绑定名是否严格为 `IMG` → `nodejs_compat` 加了有没有重试部署 |
| 上传 500，提示 `TG_BOT_TOKEN is not Set` | 变量加在了预览环境；或加完没重试部署 |
| 上传 400 `no file` | `multipart/form-data` 字段名必须是 `file` |
| 上传 400 `only image or video allowed` | 只收图片和视频，把频道当文件盘会被拒 |
| 上传 400 `file too large, max 20MB` | Telegram `getFile` 的硬上限，放开也没用 |
| 上传 429 | 触发按 IP 限频，等 `Retry-After` 秒，或后台调大 `rate_per_min` / `rate_per_hour` |
| 直链 404 | 频道消息被删了（不可恢复），或索引被删了（可用补录接口恢复） |
| 删了记录，链接还能打开 | 先强刷/无痕排除浏览器缓存；本项目响应头是 `private, max-age=60` + `CDN-Cache-Control: no-store`，正常情况删除即 404 |
| 取到的图是旧图 | 边缘缓存按 `file_id` 复用，加 `?raw=1` 直连 Telegram 对比 |
| 后台登录转圈后回到 `/login` | `SECRET` 缺失或改动过（改 `SECRET` 会让所有会话立即失效，需重新登录） |
| 后台能登录但列表空 | 数据列表空是正常的（还没上传）；上传成功仍空则检查 D1 绑定指向的库 |
| 自定义域一直 `pending` / 访问 522 | CNAME 还指着旧项目的 `*.pages.dev`，改成当前项目 |
| 鉴黄检测报错 | `api_user` / `api_secret` 填反或额度用尽；`mod_key` 写法需为 `user:secret` |

---

## 附：本地跑完整链路

```bash
npm ci
cp .env.example .env.local     # 填 5 个必填变量
npm run dev                    # http://localhost:3000
```

本地没有 D1 绑定时，涉及数据库的接口会退化（上传不写索引），页面仍可浏览。想连通真实 D1：

```bash
cp wrangler.toml.example wrangler.toml   # 填 account_id / database_id
npm run d1                                # 建本地表
npx @cloudflare/next-on-pages
npx wrangler pages dev .vercel/output/static --d1 IMG=<库名>
```

> `next-on-pages` 的构建步骤依赖 bash，Windows 请在 WSL 或 Git Bash 里执行。
