"use client";
import { signIn } from "next-auth/react";
import { useState } from "react";
import Link from "next/link";
import { ToastContainer } from "react-toastify";
import { toast } from "react-toastify";

export function LoginPage() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const result = await signIn('credentials', {
        redirect: false,
        username,
        password,
      });
      if (result?.error) {
        toast.error("用户名或密码错误，请核对后重试")
      } else {
        toast.success('登录成功，正在跳转…')
        setTimeout(() => {
          window.location.reload();
        }, 800);
      }
    } catch (error) {
      console.log('Error during sign in:', error);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center px-6">
      <div className="relative z-10 w-full max-w-sm">
        <Link href="/" className="mb-8 flex items-center justify-center gap-3">
          <svg viewBox="0 0 32 32" className="h-9 w-9 t-accent" fill="none">
            <path d="M16 2.5 27.7 9.2v13.6L16 29.5 4.3 22.8V9.2L16 2.5Z" stroke="currentColor" strokeWidth="1.2" opacity="0.85" />
            <path d="M10.5 20.5 16 9.5l5.5 11h-3.2L16 15.4l-2.3 5.1h-3.2Z" fill="currentColor" opacity="0.9" />
          </svg>
          <div className="leading-none">
            <div className="t-main text-sm font-semibold tracking-[0.18em]">TELEGRAPH<span className="text-cyan-300">/</span>IMAGE</div>
            <div className="t-faint mt-1 text-[10px] tracking-[0.3em]">SECURE ACCESS</div>
          </div>
        </Link>

        <div className="panel panel-hud overflow-hidden p-6">
          <div className="scanline" />
          <div className="t-faint text-[10px] tracking-[0.3em]">AUTHENTICATION</div>
          <h1 className="t-main mt-2 text-lg font-semibold">登录控制台</h1>

          <form className="mt-6 space-y-4" onSubmit={handleSubmit}>
            <div>
              <label className="t-muted mb-1.5 block text-[11px] tracking-[0.14em]" htmlFor="username">用户名</label>
              <input
                id="username"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
                className="field w-full"
                placeholder="admin"
              />
            </div>
            <div>
              <label className="t-muted mb-1.5 block text-[11px] tracking-[0.14em]" htmlFor="password">密码</label>
              <input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                className="field w-full"
                placeholder="••••••••"
              />
            </div>
            <button type="submit" disabled={submitting} className="btn btn-primary w-full">
              {submitting ? '验证中…' : '进入 →'}
            </button>
          </form>
        </div>

        <div className="mt-6 text-center">
          <Link href="/" className="t-faint text-[11px] tracking-[0.18em] transition hover:t-accent">
            ← 返回上传页
          </Link>
        </div>
      </div>
      <ToastContainer theme="light" position="top-center" autoClose={2000} />
    </div>
  );
}
