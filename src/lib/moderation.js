// 图片鉴黄：把上传的字节直接交给第三方审核接口，避免依赖"图片公网可访问"
// 目前支持 Sightengine（免费 2000 次/月、500 次/天，接口接受二进制文件上传）
// 返回值约定：1=安全，3=命中色情（会被展示墙隐藏并拦截访问），0=未检测/检测失败

const BLOCK_KEYS = ['sexual_activity', 'sexual_display', 'erotica', 'sextoy'];

// 连通性自检用的小图（64x64 灰白方形）
const SAMPLE_PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAAEASURBVHhe7ZAhjgMBDMT6zv3/K0p63ORkNFrFwMRglPjz/X5/l/lQXKMAFNcoAMU1CkBxjX8DPM/zavgPKQAF4eDb4D+kABTEDq6x9xaAgtjBNfbeAlAQO7jG3lsACmIH19h7C0BB7OAae28BKIgdXGPvLQAFsYNr7L0FoCB2cI29twAUxA6usfcWgILYwTX23gJQEDu4xt5bAApiB9fYewtAQezgGntvASiIHVxj7y0ABbGDa+y9BaAgdnCNvbcAFMQOrrH3FoCC2ME19t4CUBA7uMbeWwAKYgfX2HsLQEE4+Db4DykABeHg2+A/pAAU1ygAxTUKQHGNAlBc43yAP8GCq1hMGSlKAAAAAElFTkSuQmCC';

function toBytes(input) {
  if (input instanceof Uint8Array) return input;
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  return null;
}

// 凭据解析：优先用拆分字段，其次兼容 "api_user:api_secret" 连写
export function resolveCredentials(cfg) {
  const user = String(cfg?.mod_api_user || '').trim();
  const secret = String(cfg?.mod_api_secret || '').trim();
  if (user && secret) return { apiUser: user, apiSecret: secret };

  const combined = String(cfg?.mod_key || '').trim();
  const idx = combined.indexOf(':');
  if (idx > 0) {
    return { apiUser: combined.slice(0, idx).trim(), apiSecret: combined.slice(idx + 1).trim() };
  }
  if (combined) {
    // 只填了一串密钥（多半是 api_secret），缺 api_user
    return { apiUser: '', apiSecret: combined };
  }
  return { apiUser: '', apiSecret: '' };
}

export function moderationEnabled(cfg) {
  if (!cfg || !cfg.mod_provider || cfg.mod_provider === 'off') return false;
  const { apiUser, apiSecret } = resolveCredentials(cfg);
  return !!(apiUser && apiSecret);
}

export function moderationStatus(cfg) {
  if (!cfg || !cfg.mod_provider || cfg.mod_provider === 'off') {
    return { ready: false, reason: '鉴黄未开启（服务=关闭）' };
  }
  const { apiUser, apiSecret } = resolveCredentials(cfg);
  if (!apiUser && apiSecret) return { ready: false, reason: '缺少 api_user：Sightengine 需要「API user（数字）+ API secret（32 位）」两项' };
  if (!apiSecret) return { ready: false, reason: '缺少 api_secret' };
  return { ready: true, reason: 'ok', apiUser };
}

/**
 * @param {Object} cfg site_config 里的鉴黄配置
 * @param {Uint8Array|ArrayBuffer} bytes 原图字节
 * @param {string} mime
 * @param {string} filename
 * @returns {Promise<{rating:number, detail?:any, error?:string}>}
 */
export async function rateImage(cfg, bytes, mime, filename) {
  if (!moderationEnabled(cfg)) {
    const st = moderationStatus(cfg);
    return { rating: 0, error: st.ready ? 'moderation off' : st.reason };
  }

  const buffer = toBytes(bytes);
  if (!buffer || buffer.length === 0) return { rating: 0, error: 'empty image' };

  const threshold = Number(cfg.mod_threshold) > 0 ? Number(cfg.mod_threshold) : 0.6;
  const { apiUser, apiSecret } = resolveCredentials(cfg);

  if (cfg.mod_provider === 'sightengine') {
    const form = new FormData();
    form.append('models', 'nudity-2.1');
    form.append('api_user', apiUser);
    form.append('api_secret', apiSecret);
    form.append('media', new Blob([buffer], { type: mime || 'application/octet-stream' }), filename || 'image');

    try {
      const res = await fetch('https://api.sightengine.com/1.0/check.json', { method: 'POST', body: form });
      const data = await res.json();
      if (data?.status !== 'success') {
        return { rating: 0, error: data?.error?.message || `sightengine status=${data?.status}` };
      }
      const nudity = data.nudity || {};
      const score = Math.max(...BLOCK_KEYS.map((k) => Number(nudity[k]) || 0));
      return {
        rating: score >= threshold ? 3 : 1,
        detail: { score: Number(score.toFixed(4)), threshold, nudity },
      };
    } catch (error) {
      return { rating: 0, error: error?.message || 'sightengine request failed' };
    }
  }

  return { rating: 0, error: `unsupported provider: ${cfg.mod_provider}` };
}

// 后台"测试鉴黄"用：拿内置小图走一次真实调用
export async function testModeration(cfg) {
  const status = moderationStatus(cfg);
  if (!status.ready) return { ok: false, reason: status.reason };
  const bytes = Uint8Array.from(atob(SAMPLE_PNG), (c) => c.charCodeAt(0));
  const started = Date.now();
  const result = await rateImage(cfg, bytes, 'image/png', 'probe.png');
  return {
    ok: !result.error,
    reason: result.error || 'ok',
    rating: result.rating,
    detail: result.detail || null,
    elapsed_ms: Date.now() - started,
  };
}
