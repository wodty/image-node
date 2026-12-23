import { getRequestContext } from '@cloudflare/next-on-pages';

export const runtime = 'edge';

// 管理 Telegram 侧设置：查当前 bot/频道菜单、设置命令列表与菜单按钮
// 只有后台会话能调（/api/admin/* 由 middleware 校验）
const API = 'https://api.telegram.org';

async function tg(env, method, payload) {
  const res = await fetch(`${API}/bot${env.TG_BOT_TOKEN}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload || {}),
  });
  const data = await res.json().catch(() => ({ ok: false, description: 'bad json' }));
  return data;
}

export async function POST(request) {
  const { env } = getRequestContext();
  if (!env.TG_BOT_TOKEN) {
    return Response.json({ success: false, message: 'TG_BOT_TOKEN 未配置' }, { status: 500 });
  }

  const body = await request.json().catch(() => ({}));
  const action = body.action || 'inspect';
  const chatId = env.TG_CHAT_ID;

  try {
    if (action === 'inspect') {
      const [me, chat, menu, commands, admins, hook] = await Promise.all([
        tg(env, 'getMe'),
        chatId ? tg(env, 'getChat', { chat_id: chatId }) : null,
        chatId ? tg(env, 'getChatMenuButton', { chat_id: chatId }) : null,
        tg(env, 'getMyCommands'),
        chatId ? tg(env, 'getChatAdministrators', { chat_id: chatId }) : null,
        tg(env, 'getWebhookInfo'),
      ]);
      return Response.json({
        success: true,
        me: me?.result || me,
        chat: chat?.result || chat,
        menu_button: menu?.result || menu,
        commands: commands?.result || commands,
        admins: (admins?.result || []).map((a) => ({
          id: a.user?.id, name: [a.user?.first_name, a.user?.last_name].filter(Boolean).join(' '), username: a.user?.username, status: a.status, is_bot: a.user?.is_bot,
        })),
        webhook: hook?.result || hook,
      });
    }

    if (action === 'setCommands') {
      const commands = Array.isArray(body.commands) ? body.commands.slice(0, 20) : [];
      const r = await tg(env, 'setMyCommands', { commands });
      return Response.json({ success: !!r.ok, result: r.result, message: r.description });
    }

    if (action === 'setMenuButton') {
      const url = String(body.url || '').trim();
      const text = String(body.text || '打开图床').slice(0, 32);
      const menu_button = url
        ? { type: 'web_app', text, web_app: { url } }
        : { type: 'default' };
      const r = await tg(env, 'setChatMenuButton', chatId ? { chat_id: chatId, menu_button } : { menu_button });
      return Response.json({ success: !!r.ok, result: r.result, message: r.description });
    }

    if (action === 'setWebhook') {
      const secret = String(env.TG_WEBHOOK_SECRET || '');
      const url = String(body.url || '').trim();
      if (!url) return Response.json({ success: false, message: 'url 必填' }, { status: 400 });
      const r = await tg(env, 'setWebhook', {
        url,
        secret_token: secret || undefined,
        allowed_updates: ['message', 'callback_query'],
        drop_pending_updates: true,
      });
      return Response.json({ success: !!r.ok, result: r.result, message: r.description });
    }

    if (action === 'deleteWebhook') {
      const r = await tg(env, 'deleteWebhook', { drop_pending_updates: true });
      return Response.json({ success: !!r.ok, result: r.result, message: r.description });
    }

    return Response.json({ success: false, message: `未知 action: ${action}` }, { status: 400 });
  } catch (error) {
    return Response.json({ success: false, message: error?.message || 'tg api failed' }, { status: 500 });
  }
}
