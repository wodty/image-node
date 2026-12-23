// 后台操作留痕：屏蔽/恢复、删除这类会改变数据或访问效果的动作都记一条
// 表懒创建，失败不影响主流程（记录不了日志也照常完成操作）

let ready = false;

export async function ensureOpsTable(env) {
  if (ready) return;
  await env.IMG.prepare(`CREATE TABLE IF NOT EXISTS admin_ops (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    action TEXT NOT NULL,
    target TEXT,
    detail TEXT,
    ip TEXT,
    time TEXT
  )`).run();
  ready = true;
}

export async function logOp(env, request, action, target = '', detail = '') {
  try {
    await ensureOpsTable(env);
    const ip = request?.headers?.get('cf-connecting-ip') || '';
    const time = new Date().toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false });
    await env.IMG.prepare('INSERT INTO admin_ops (action, target, detail, ip, time) VALUES (?, ?, ?, ?, ?)')
      .bind(String(action), String(target).slice(0, 512), String(detail).slice(0, 512), ip, time)
      .run();
  } catch (_) {
    // 留痕失败不阻断业务
  }
}
