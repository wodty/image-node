-- image-node · D1 表结构
-- 幂等脚本：全部 CREATE ... IF NOT EXISTS，可重复执行，不会删除任何已有数据。
-- 用法：Cloudflare 控制台 → D1 → 你的库 → 控制台，整段粘贴执行；
--       或 npx wrangler d1 execute <库名> --remote --file=./schema.sql
-- 说明：应用本身会按需建表/补列，全新部署时执行本脚本只是为了少走弯路，不执行也能跑。

-- 上传索引：一条记录 = 频道里的一条消息
CREATE TABLE IF NOT EXISTS imginfo (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  url TEXT,             -- 老式直链主体：/cfile/<file_id>（也用于去重命中判断）
  referer TEXT,         -- 上传时的来源页
  ip VARCHAR(255),      -- 上传者 IP
  rating INTEGER,       -- 1 正常 / 3 鉴黄命中（展示墙隐藏、站外直链拦截）
  total INTEGER,        -- 访问计数（PV）：每次取图 +1，上传时为 0
  time DATE,            -- 上传时间
  ext TEXT,             -- 扩展名，如 jpeg / png / mp4
  code TEXT,             -- 按天分级路径，如 2026/12/23/00001
  preview_id TEXT,      -- Telegram 预览图 file_id（缩略图用）
  hash TEXT             -- 内容 SHA-256，用于"同一份内容不重复存频道"
);

CREATE INDEX IF NOT EXISTS idx_imginfo_time ON imginfo (time DESC);
CREATE INDEX IF NOT EXISTS idx_imginfo_code ON imginfo (code);
CREATE INDEX IF NOT EXISTS idx_imginfo_hash ON imginfo (hash);

-- 上传流水号计数器：每天一个 prefix，只增不减
CREATE TABLE IF NOT EXISTS code_seq (
  prefix TEXT PRIMARY KEY,   -- 2026/12/23
  last INTEGER NOT NULL      -- 当天已用到的最大序号
);

-- 访问与上传日志
CREATE TABLE IF NOT EXISTS tgimglog (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  url TEXT,
  referer TEXT,
  ip VARCHAR(255),
  time DATE
);

CREATE INDEX IF NOT EXISTS idx_tgimglog_time ON tgimglog (time DESC);

-- 站点设置（键值对；不存在时按代码里的默认值走）
CREATE TABLE IF NOT EXISTS site_config (
  key TEXT PRIMARY KEY,
  value TEXT
);

-- 后台操作留痕：屏蔽/恢复、删除、导入等
CREATE TABLE IF NOT EXISTS admin_ops (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  action TEXT NOT NULL,
  target TEXT,
  detail TEXT,
  ip TEXT,
  time TEXT
);

-- 上传限频计数桶（按 IP + 分钟/小时窗口）
CREATE TABLE IF NOT EXISTS rate_hit (
  k TEXT PRIMARY KEY,
  cnt INTEGER NOT NULL,
  expire INTEGER NOT NULL
);
