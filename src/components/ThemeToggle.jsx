"use client";
import { useEffect, useState } from "react";

export default function ThemeToggle({ className = "" }) {
  const [theme, setTheme] = useState("light");

  useEffect(() => {
    const saved = typeof window !== "undefined" ? window.localStorage.getItem("ti-theme") : null;
    const t = saved === "dark" ? "dark" : "light";
    setTheme(t);
    document.documentElement.dataset.theme = t;
  }, []);

  const toggle = () => {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.dataset.theme = next;
    window.localStorage.setItem("ti-theme", next);
  };

  return (
    <button
      onClick={toggle}
      className={`btn btn-ghost h-8 px-3 text-[11px] ${className}`}
      title={theme === "dark" ? "切换到亮色" : "切换到暗色"}
      aria-label="切换明暗主题"
    >
      {theme === "dark" ? "☀ 亮色" : "☾ 暗色"}
    </button>
  );
}
