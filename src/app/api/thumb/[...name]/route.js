export const runtime = 'edge';
import { getRequestContext } from '@cloudflare/next-on-pages';

// 预览图 / 缩略图取图入口
//   /api/thumb/2026/12/23/00001.jpeg   —— 按日期分级路径取同一张图的 Telegram 小尺寸
//   /api/thumb/<file_id>               —— 兼容老格式
// 记录里没有预览图（视频无缩略图、或老数据）时，退回原图，链接始终可用。

const KNOWN_EXT = new Set([
  'jpg', 'jpeg', 'png', 'gif', 'bmp', 'webp', 'svg',
  'mp4', 'mov', 'webm', 'mkv', 'avi', 'wmv', 'flv',
]);

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
};

function stripExt(raw) {
  const matched = /^(.*?)\.([A-Za-z0-9]{2,5})$/.exec(raw || '');
  if (matched && KNOWN_EXT.has(matched[2].toLowerCase()) && matched[1]) return matched[1];
  return raw || '';
}

function getContentType(name) {
  const ext = String(name || '').split('.').pop().toLowerCase();
  const map = {
    jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif',
    webp: 'image/webp', bmp: 'image/bmp', svg: 'image/svg+xml',
    mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', mkv: 'video/x-matroska',
  };
  return map[ext] || null;
}

function sniff(bytes, fallback) {
  if (!bytes || bytes.length < 12) return fallback || 'application/octet-stream';
  if (bytes[0] === 0xFF && bytes[1] === 0xD8 && bytes[2] === 0xFF) return 'image/jpeg';
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4E && bytes[3] === 0x47) return 'image/png';
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) return 'image/gif';
  return fallback || 'application/octet-stream';
}

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: corsHeaders });
}

export async function GET(request, { params }) {
  const { env, ctx } = getRequestContext();
  const segments = (Array.isArray(params?.name) ? params.name : [params?.name]).filter(Boolean);
  const joined = segments.join('/');

  if (!env.TG_BOT_TOKEN) {
    return new Response('TG_BOT_TOKEN is not set', { status: 500, headers: corsHeaders });
  }

  let fileId = null;
  let extHint = null;
  let rating = 0;
  // known: null = 库没查成（异常），true = 有记录，false = 明确没有记录（图已删）
  let known = null;

  try {
    if (segments.length > 1) {
      const code = stripExt(joined);
      const row = await env.IMG
        .prepare('SELECT url, rating, preview_id FROM imginfo WHERE code = ? LIMIT 1')
        .bind(code)
        .first();
      if (row) {
        known = true;
        rating = Number(row.rating) || 0;
        const fromUrl = String(row.url || '');
        const fallbackId = fromUrl.slice(fromUrl.lastIndexOf('/') + 1);
        fileId = row.preview_id || fallbackId;
      } else {
        known = false;
      }
    } else {
      const id = stripExt(joined);
      const row = await env.IMG
        .prepare('SELECT rating, preview_id FROM imginfo WHERE url = ? LIMIT 1')
        .bind(`/cfile/${id}`)
        .first();
      if (row) {
        known = true;
        rating = Number(row.rating) || 0;
        fileId = row.preview_id || id;
      } else {
        // 记录已被删除：缩略图同样 404，不能靠 file_id 继续把图取出来
        known = false;
        fileId = id;
      }
    }
  } catch (error) {
    // 库读失败时按原图处理，别让缩略图 500
    known = null;
    fileId = fileId || stripExt(joined).split('/').pop();
  }

  if (known === false) {
    return new Response('Not Found', {
      status: 404,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', ...corsHeaders },
    });
  }

  const origin = new URL(request.url).origin;
  if (rating === 3) {
    return Response.redirect(`${origin}/img/blocked.png`, 302);
  }

  const cacheKey = new Request(`${origin}/api/_edgecache/v5/thumb/${fileId}`, { method: 'GET' });
  const cache = caches.default;
  const cached = await cache.match(cacheKey);
  if (cached) return cached;

  try {
    const info = await fetch(`https://api.telegram.org/bot${env.TG_BOT_TOKEN}/getFile?file_id=${fileId}`);
    const infoJson = await info.json();
    if (!infoJson.ok) {
      return new Response('Not Found', { status: 404, headers: { 'Cache-Control': 'no-store', ...corsHeaders } });
    }
    const filePath = infoJson.result.file_path;

    const res = await fetch(`https://api.telegram.org/file/bot${env.TG_BOT_TOKEN}/${filePath}`);
    if (!res.ok) {
      // 502 会被 Cloudflare 换成自家错误页，这里用 500 保住正文
      return new Response('Upstream error', { status: 500, headers: { 'Cache-Control': 'no-store', ...corsHeaders } });
    }

    const buffer = await res.arrayBuffer();
    const name = filePath.split('/').pop();
    const contentType = getContentType(name) || sniff(new Uint8Array(buffer.slice(0, 16)));

    const response = new Response(buffer, {
      headers: {
        'Content-Type': contentType,
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'private, max-age=300',
        'CDN-Cache-Control': 'no-store',
      },
    });
    ctx.waitUntil(cache.put(cacheKey, response.clone()));
    return response;
  } catch (error) {
    return Response.json({ success: false, message: error?.message || 'preview failed' }, { status: 500, headers: corsHeaders });
  }
}
