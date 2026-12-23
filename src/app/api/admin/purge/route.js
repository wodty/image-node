export const runtime = 'edge';
import { getRequestContext } from '@cloudflare/next-on-pages';

// 后台清空接口：只允许显式确认后清空索引或日志，避免误触
export async function POST(request) {
  const { env } = getRequestContext();
  if (!env.IMG) {
    return Response.json({ success: false, message: 'D1 未绑定（变量名需为 IMG）' }, { status: 500 });
  }

  let body;
  try {
    body = await request.json();
  } catch (error) {
    return Response.json({ success: false, message: '请求体不是合法 JSON' }, { status: 400 });
  }

  const target = body?.target;
  if (body?.confirm !== 'PURGE') {
    return Response.json({ success: false, message: '缺少确认标记 confirm=PURGE' }, { status: 400 });
  }
  if (!['imginfo', 'tgimglog', 'all'].includes(target)) {
    return Response.json({ success: false, message: 'target 只能是 imginfo / tgimglog / all' }, { status: 400 });
  }

  const result = {};
  try {
    if (target === 'imginfo' || target === 'all') {
      const res = await env.IMG.prepare('DELETE FROM imginfo').run();
      result.imginfo = res?.meta?.changes || 0;
    }
    if (target === 'tgimglog' || target === 'all') {
      const res = await env.IMG.prepare('DELETE FROM tgimglog').run();
      result.tgimglog = res?.meta?.changes || 0;
    }
    return Response.json({ success: true, code: 200, deleted: result });
  } catch (error) {
    return Response.json({ success: false, message: error?.message || '清空失败' }, { status: 500 });
  }
}
