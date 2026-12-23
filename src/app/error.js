'use client';

import { useEffect } from 'react';

// 路由级错误边界：任何页面在渲染期抛错时，用它接住，
// 避免直接掉到 Next.js 默认的 "Application error: a client-side exception has occurred" 白屏。
// 用户上传的文件本身在 Telegram 频道里，刷新不会丢，所以这里只做“稳住 + 给出口”。
export default function Error({ error, reset }) {
  useEffect(() => {
    console.error('页面渲染出错:', error);
  }, [error]);

  return (
    <main className="relative flex min-h-screen w-full items-center justify-center px-6 py-16">
      <div className="panel w-full max-w-lg p-6">
        <div className="t-faint text-[11px] tracking-[0.3em]">CLIENT FAULT / 已拦截</div>
        <h1 className="title-grad mt-3 text-xl font-semibold">页面遇到了一点问题</h1>
        <p className="t-sub mt-3 text-sm leading-relaxed">
          刚才的操作触发了前端异常，页面已被保护性中断，没有影响已上传的文件。
          文件本体仍在 Telegram 频道里，回到首页刷新就能继续用。
        </p>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button type="button" className="btn btn-primary" onClick={() => reset()}>
            重试当前页
          </button>
          <a className="btn btn-ghost" href="/">
            返回首页
          </a>
          <a className="btn btn-ghost" href="/admin">
            打开后台
          </a>
        </div>

        {process.env.NODE_ENV !== 'production' && error?.message ? (
          <pre className="t-faint mt-6 max-h-40 overflow-auto whitespace-pre-wrap break-all text-[11px]">
            {error.message}
          </pre>
        ) : null}
      </div>
    </main>
  );
}
