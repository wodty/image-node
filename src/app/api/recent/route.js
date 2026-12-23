export const runtime = 'edge';
import { getRequestContext } from '@cloudflare/next-on-pages';
import { readConfig } from '@/lib/siteConfig';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'GET,OPTIONS',
  'Access-Control-Max-Age': '86400',
  'Content-Type': 'application/json',
};

const VIDEO_EXT = ['mp4', 'mov', 'webm', 'mkv', 'avi', 'wmv', 'flv'];

export async function OPTIONS() {
  return new Response(null, { headers: corsHeaders });
}

// 展示墙数据：最近上传的图片，过滤掉被判为色情（rating=3）的记录
export async function GET(request) {
  const { env } = getRequestContext();
  const url = new URL(request.url);
  const cfg = await readConfig(env.IMG);

  const max = Math.max(1, Math.min(50, Number(url.searchParams.get('limit')) || Number(cfg.wall_limit) || 20));

  if (!env.IMG) {
    return Response.json({ success: true, code: 200, items: [] }, { headers: corsHeaders });
  }

  try {
    const placeholders = VIDEO_EXT.map(() => '?').join(',');
    const base = url.origin;
    let results = [];
    let wallTotal = 0;
    try {
      const res = await env.IMG.prepare(
        `SELECT id, url, ext, code, preview_id, total, time FROM imginfo
         WHERE COALESCE(CAST(rating AS REAL), 0) <> 3
           AND LOWER(COALESCE(ext, '')) NOT IN (${placeholders})
         ORDER BY id DESC
         LIMIT ?`
      )
        .bind(...VIDEO_EXT, max)
        .all();
      results = res.results || [];
      const cnt = await env.IMG.prepare(
        `SELECT COUNT(*) AS total FROM imginfo
         WHERE COALESCE(CAST(rating AS REAL), 0) <> 3
           AND LOWER(COALESCE(ext, '')) NOT IN (${placeholders})`
      )
        .bind(...VIDEO_EXT)
        .first();
      wallTotal = Number(cnt?.total) || 0;
    } catch (error) {
      // 旧库还没有 ext/code 列：退回最基础的查询
      const res = await env.IMG.prepare(
        `SELECT id, url, total, time FROM imginfo
         WHERE COALESCE(CAST(rating AS REAL), 0) <> 3
         ORDER BY id DESC
         LIMIT ?`
      )
        .bind(max)
        .all();
      results = res.results || [];
      const cnt = await env.IMG.prepare(
        `SELECT COUNT(*) AS total FROM imginfo WHERE COALESCE(CAST(rating AS REAL), 0) <> 3`
      ).first();
      wallTotal = Number(cnt?.total) || 0;
    }

    const items = results.map((row) => {
      const code = row.code || '';
      const path = code ? `${code}${row.ext ? `.${row.ext}` : ''}` : '';
      const fileId = String(row.url || '').slice(String(row.url || '').lastIndexOf('/') + 1);
      const thumbPath = row.preview_id ? (path || fileId) : '';
      return {
        id: row.id,
        // 新记录直接用日期分级路径（2026/12/23/00001.jpeg）；老记录退回 file_id 直链
        url: path ? `${base}/api/cfile/${path}` : `${base}/api${row.url}`,
        url_fileid: `${base}/api${row.url}`,
        url_preview: thumbPath ? `${base}/api/thumb/${thumbPath}` : '',
        path,
        ext: row.ext || '',
        total: row.total || 0,
        time: row.time || '',
      };
    });

    return Response.json(
      // total 是展示墙上的图片总数（过滤掉屏蔽/视频），count 是本次返回的条数
      { success: true, code: 200, total: wallTotal, count: items.length, items },
      { headers: { ...corsHeaders, 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    return Response.json(
      { success: false, code: 500, message: error?.message || '读取失败', items: [] },
      { status: 500, headers: corsHeaders }
    );
  }
}
