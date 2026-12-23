'use client';

// 根级错误边界：连根布局都崩了才会走到这里，所以必须自带 html/body，且样式全部内联。
// 作用同上：不让用户看到 Next.js 默认的英文白屏，给一个明确的恢复入口。
export default function GlobalError({ error, reset }) {
  return (
    <html lang="zh-CN">
      <body style={{ margin: 0, fontFamily: 'Inter, system-ui, sans-serif', background: '#eef4fb', color: '#0f172a' }}>
        <main style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '64px 24px' }}>
          <div style={{ maxWidth: 520 }}>
            <div style={{ fontSize: 11, letterSpacing: '0.3em', color: '#64748b' }}>FATAL FAULT / 已拦截</div>
            <h1 style={{ margin: '12px 0 0', fontSize: 20, fontWeight: 600 }}>页面没能加载出来</h1>
            <p style={{ marginTop: 12, fontSize: 14, lineHeight: 1.7, color: '#475569' }}>
              应用在初始化时出错了。已上传的文件不受影响，仍在 Telegram 频道里。
              先点重试，如果还不行，回首页刷新一次。
            </p>
            <div style={{ marginTop: 24, display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => reset()}
                style={{ padding: '10px 18px', borderRadius: 10, border: '1px solid #0ea5e9', background: '#0ea5e9', color: '#fff', cursor: 'pointer' }}
              >
                重试
              </button>
              <a
                href="/"
                style={{ padding: '10px 18px', borderRadius: 10, border: '1px solid #cbd5e1', color: '#0f172a', textDecoration: 'none' }}
              >
                返回首页
              </a>
            </div>
            {process.env.NODE_ENV !== 'production' && error?.message ? (
              <pre style={{ marginTop: 24, fontSize: 11, color: '#94a3b8', whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>
                {error.message}
              </pre>
            ) : null}
          </div>
        </main>
      </body>
    </html>
  );
}
