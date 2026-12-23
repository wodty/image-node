export const DEFAULT_CONFIG = {
  site_name: 'TELEGRAPH/IMAGE',
  site_tagline: 'STORAGE NODE',
  logo_url: '',
  footer_notice: '请勿上传违反所在地法律法规的内容，违者后果自负',
  // 鉴黄：off 关闭；sightengine 需填 api_user + api_secret（或把两者用冒号连写进 mod_key）
  mod_provider: 'off',
  mod_api_user: '',
  mod_api_secret: '',
  mod_key: '',
  mod_threshold: '0.6',
  // 严格模式：1 = 命中鉴黄直接拒收（返回 403、不返回链接）；0 = 保存但不上墙
  mod_strict: '0',
  // 展示墙每次展示的缩略图数量
  wall_limit: '20',
  // 上传限频（按 IP）：每分钟 / 每小时上限，0 = 不限
  rate_per_min: '30',
  rate_per_hour: '600',
};

export const CONFIG_KEYS = Object.keys(DEFAULT_CONFIG);

// 站点配置表按需创建，旧库升级时不需要手动执行 SQL
export async function ensureConfigTable(db) {
  await db
    .prepare('CREATE TABLE IF NOT EXISTS site_config (key TEXT PRIMARY KEY, value TEXT)')
    .run();
}

export async function readConfig(db) {
  const config = { ...DEFAULT_CONFIG };
  if (!db) return config;
  try {
    await ensureConfigTable(db);
    const { results } = await db.prepare('SELECT key, value FROM site_config').all();
    for (const row of results || []) {
      if (row && typeof row.key === 'string' && row.value !== null) {
        config[row.key] = row.value;
      }
    }
  } catch (error) {
    console.log('readConfig failed:', error?.message);
  }
  return config;
}

export async function writeConfig(db, patch) {
  await ensureConfigTable(db);
  const statements = [];
  for (const key of CONFIG_KEYS) {
    if (!(key in patch)) continue;
    const value = patch[key] === null || patch[key] === undefined ? '' : String(patch[key]);
    statements.push(
      db
        .prepare('INSERT INTO site_config (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = ?2')
        .bind(key, value)
    );
  }
  if (statements.length) await db.batch(statements);
  return statements.length;
}
