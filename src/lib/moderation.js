// 图片鉴黄：把上传的字节直接交给第三方审核接口，避免依赖"图片公网可访问"
// 目前支持 Sightengine（免费 2000 次/月、500 次/天，接口接受二进制文件上传）
// 返回值约定：1=安全，3=命中色情（会被展示墙隐藏并拦截访问），0=未检测/检测失败

const BLOCK_KEYS = ['sexual_activity', 'sexual_display', 'erotica', 'sextoy'];

export function moderationEnabled(cfg) {
  return !!(cfg && cfg.mod_provider && cfg.mod_provider !== 'off' && cfg.mod_key);
}

function toBytes(input) {
  if (input instanceof Uint8Array) return input;
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  return null;
}

/**
 * @param {Object} cfg site_config 里的鉴黄配置
 * @param {Uint8Array|ArrayBuffer} bytes 原图字节
 * @param {string} mime
 * @param {string} filename
 * @returns {Promise<{rating:number, detail?:any, error?:string}>}
 */
export async function rateImage(cfg, bytes, mime, filename) {
  if (!moderationEnabled(cfg)) return { rating: 0, detail: 'moderation off' };

  const buffer = toBytes(bytes);
  if (!buffer || buffer.length === 0) return { rating: 0, error: 'empty image' };

  const threshold = Number(cfg.mod_threshold) > 0 ? Number(cfg.mod_threshold) : 0.6;

  if (cfg.mod_provider === 'sightengine') {
    // mod_key 形如 "api_user:api_secret"
    const raw = String(cfg.mod_key).trim();
    const idx = raw.indexOf(':');
    if (idx <= 0) return { rating: 0, error: 'mod_key 格式应为 api_user:api_secret' };
    const apiUser = raw.slice(0, idx);
    const apiSecret = raw.slice(idx + 1);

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
        detail: { score, threshold, nudity },
      };
    } catch (error) {
      return { rating: 0, error: error?.message || 'sightengine request failed' };
    }
  }

  return { rating: 0, error: `unsupported provider: ${cfg.mod_provider}` };
}
