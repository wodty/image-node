export const runtime = 'edge';
import { getRequestContext } from '@cloudflare/next-on-pages';
import { readConfig, writeConfig, CONFIG_KEYS } from '@/lib/siteConfig';

export async function GET() {
  const { env } = getRequestContext();
  const config = await readConfig(env.IMG);
  return Response.json({ success: true, code: 200, config });
}

// 保存站点配置（仅后台：/api/admin/* 由 middleware 校验管理员会话）
export async function PUT(request) {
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
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return Response.json({ success: false, message: '请求体需为对象' }, { status: 400 });
  }

  const patch = {};
  for (const key of CONFIG_KEYS) {
    if (key in body) patch[key] = body[key];
  }
  if (!Object.keys(patch).length) {
    return Response.json({ success: false, message: '没有可更新的字段' }, { status: 400 });
  }

  try {
    const updated = await writeConfig(env.IMG, patch);
    const config = await readConfig(env.IMG);
    return Response.json({ success: true, code: 200, updated, config });
  } catch (error) {
    return Response.json({ success: false, message: error?.message || '保存失败' }, { status: 500 });
  }
}
