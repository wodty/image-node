export const runtime = 'edge';
import { getRequestContext } from '@cloudflare/next-on-pages';

// 后台专用取图代理：/api/admin/:path* 已被 middleware 拦住，只有登录管理员能访问。
// 用途：被屏蔽（rating=3）的记录也能在后台看到缩略图/大图——公共的 /api/cfile、/api/thumb
// 一律以库里的评级为准，不再靠可伪造的 Referer 放行。
//   ?name=2026/12/23/00101.jpeg   按分级路径取预览图
//   ?name=<file_id>               按 file_id 取预览图（老记录）
//   ?id=7                         按记录 id 取
//   加 &raw=1                     取原图（大图预览、视频播放）

const MIME = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif',
  webp: 'image/webp', bmp: 'image/bmp', svg: 'image/svg+xml',
  mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime',
  mkv: 'video/x-matroska', avi: 'video/x-msvideo', pdf: 'application/pdf',
};

function stripExt(value) {
  const matched = /^(.*?)\.([A-Za-z0-9]{2,5})$/.exec(value || '');
  return matched ? matched[1] : (value || '');
}

function mimeOf(name) {
  const ext = String(name || '').split('.').pop().toLowerCase();
  return MIME[ext] || 'application/octet-stream';
}

export async function GET(request) {
  const { env } = getRequestContext();
  const url = new URL(request.url);
  const name = url.searchParams.get('name') || '';
  const id = url.searchParams.get('id') || '';
  const raw = url.searchParams.get('raw') === '1';

  if (!env.TG_BOT_TOKEN) {
    return new Response('TG_BOT_TOKEN is not set', { status: 500 });
  }
  if (!name && !id) {
    return new Response('missing name or id', { status: 400 });
  }

  let row = null;
  try {
    if (id) {
      row = await env.IMG
        .prepare('SELECT id, url, code, ext, preview_id FROM imginfo WHERE id = ? LIMIT 1')
        .bind(Number(id))
        .first();
    } else if (name.includes('/')) {
      row = await env.IMG
        .prepare('SELECT id, url, code, ext, preview_id FROM imginfo WHERE code = ? LIMIT 1')
        .bind(stripExt(name))
        .first();
    } else {
      const fileId = stripExt(name);
      row = await env.IMG
        .prepare('SELECT id, url, code, ext, preview_id FROM imginfo WHERE url = ? LIMIT 1')
        .bind(`/cfile/${fileId}`)
        .first();
      if (!row) row = { url: `/cfile/${fileId}`, code: null, ext: null, preview_id: null };
    }
  } catch (error) {
    console.log('admin thumb lookup failed:', error?.message);
  }

  if (!row) {
    return new Response('Not Found', { status: 404 });
  }

  const fileId = String(row.url || '').slice(String(row.url || '').lastIndexOf('/') + 1);
  const targetId = raw ? fileId : (row.preview_id || fileId);
  if (!targetId) {
    return new Response('Not Found', { status: 404 });
  }

  try {
    const info = await fetch(`https://api.telegram.org/bot${env.TG_BOT_TOKEN}/getFile?file_id=${targetId}`);
    const infoJson = await info.json();
    if (!infoJson?.ok) {
      return new Response('Not Found', { status: 404 });
    }
    const filePath = infoJson.result.file_path;

    // 转发 Range：视频拖动进度、大图按需加载都靠它
    const range = request.headers.get('range');
    const upstream = await fetch(`https://api.telegram.org/file/bot${env.TG_BOT_TOKEN}/${filePath}`, {
      headers: range ? { Range: range } : {},
    });

    if (!upstream.ok && upstream.status !== 206) {
      return new Response('Upstream error', { status: 500 });
    }

    const headers = new Headers();
    headers.set('Content-Type', MIME[String(filePath).split('.').pop().toLowerCase()] || mimeOf(filePath));
    headers.set('Accept-Ranges', 'bytes');
    headers.set('Cache-Control', 'private, max-age=300');
    for (const key of ['content-length', 'content-range', 'etag', 'last-modified']) {
      const value = upstream.headers.get(key);
      if (value) headers.set(key, value);
    }
    if (!headers.has('Content-Length') && !headers.has('content-length')) {
      const length = infoJson.result?.file_size;
      if (length) headers.set('Content-Length', String(length));
    }

    return new Response(upstream.body, { status: upstream.status, headers });
  } catch (error) {
    return new Response('Upstream error', { status: 500 });
  }
}
