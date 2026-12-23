'use client'
import { signOut } from "next-auth/react"
import Table from "@/components/Table"
import ThemeToggle from "@/components/ThemeToggle"
import { useState, useEffect, useCallback } from 'react';
import { ToastContainer, toast } from "react-toastify";
import Link from 'next/link'

export default function Admin() {
  const [listData, setListData] = useState([])
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [totalRows, setTotalRows] = useState(0);
  const [inputPage, setInputPage] = useState(1);
  const [view, setView] = useState('list');
  const [searchQuery, setSearchQuery] = useState('');
  const [pageSize, setPageSize] = useState(20);
  const [loading, setLoading] = useState(false);

  const getListdata = useCallback(async (page, size = pageSize, query = searchQuery, v = view) => {
    setLoading(true)
    try {
      const res = await fetch(`/api/admin/${v}`, {
        method: "POST",
        headers: {
          'Content-Type': 'application/json',
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/110.0.0.0 Safari/537.36",
        },
        body: JSON.stringify({
          page: (page - 1),
          limit: size,
          query: query,
        })
      })
      const res_data = await res.json()
      if (!res_data?.success) {
        toast.error(res_data.message)
      } else {
        setListData(res_data.data || [])
        setTotalRows(res_data.total || 0)
        setTotalPages(Math.max(1, Math.ceil((res_data.total || 0) / size)))
      }
    } catch (error) {
      toast.error(error.message)
    } finally {
      setLoading(false)
    }
  }, [pageSize, searchQuery, view])

  useEffect(() => {
    getListdata(currentPage)
  }, [currentPage, view, pageSize]);

  const handleNextPage = () => {
    const nextPage = currentPage + 1;
    if (nextPage > totalPages) {
      toast.error('当前已为最后一页！')
      return
    }
    setCurrentPage(nextPage);
    setInputPage(nextPage)
  };

  const handlePrevPage = () => {
    const prevPage = currentPage - 1;
    if (prevPage >= 1) {
      setCurrentPage(prevPage);
      setInputPage(prevPage)
    }
  };

  const handleJumpPage = () => {
    const page = parseInt(inputPage, 10);
    if (!isNaN(page) && page >= 1 && page <= totalPages) {
      setCurrentPage(page);
    } else {
      toast.error('请输入有效的页码！');
    }
  };

  const handleViewToggle = () => {
    setView(view === 'list' ? 'log' : 'list');
    setCurrentPage(1);
    setInputPage(1);
  };

  const handleSearch = (event) => {
    event.preventDefault();
    setCurrentPage(1);
    setInputPage(1);
    getListdata(1, pageSize, searchQuery, view);
  };

  const handleSizeChange = (e) => {
    const size = Number(e.target.value);
    setPageSize(size);
    setCurrentPage(1);
    setInputPage(1);
  };

  const refresh = () => getListdata(currentPage);

  return (
    <div className="relative min-h-screen w-full">
      <header className="fixed inset-x-0 top-0 z-50 backdrop-blur-xl" style={{ background: 'var(--nav)', borderBottom: '1px solid var(--line-soft)' }}>
        <div className="mx-auto flex h-14 max-w-[1400px] items-center gap-3 px-4">
          <div className="flex items-center gap-2.5">
            <svg viewBox="0 0 32 32" className="h-7 w-7 t-accent" fill="none">
              <path d="M16 2.5 27.7 9.2v13.6L16 29.5 4.3 22.8V9.2L16 2.5Z" stroke="currentColor" strokeWidth="1.2" opacity="0.85" />
              <path d="M10.5 20.5 16 9.5l5.5 11h-3.2L16 15.4l-2.3 5.1h-3.2Z" fill="currentColor" opacity="0.9" />
            </svg>
            <div className="leading-none">
              <div className="t-main text-[13px] font-semibold tracking-[0.14em]">CONTROL<span className="t-accent">/</span>CONSOLE</div>
              <div className="t-faint mt-1 text-[9px] tracking-[0.26em]">MEDIA NODE</div>
            </div>
          </div>

          <button onClick={handleViewToggle} className="btn btn-ghost ml-3 h-8 text-[11px]">
            切换到 {view === 'list' ? '访问日志' : '数据列表'}
          </button>

          <form onSubmit={handleSearch} className="ml-auto hidden items-center gap-2 md:flex">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="field w-52"
              placeholder="搜索直链关键词…"
            />
            <button type="submit" className="btn btn-ghost h-8 text-[11px]">搜索</button>
          </form>

          <ThemeToggle className="ml-auto md:ml-0" />
          <Link href="/" className="btn btn-ghost h-8 text-[11px]">前台</Link>
          <button onClick={() => signOut({ callbackUrl: "/" })} className="btn btn-ghost h-8 text-[11px]">登出</button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1400px] px-4 pb-24 pt-20">
        <div className="mb-4 flex flex-wrap items-end gap-3">
          <div>
            <div className="t-faint text-[11px] tracking-[0.28em]">{view === 'list' ? 'STORAGE INDEX' : 'ACCESS LOG'}</div>
            <h1 className="t-main mt-1 text-xl font-semibold">
              {view === 'list' ? '全部上传内容' : '访问日志'}
            </h1>
          </div>

          <div className="ml-auto flex flex-wrap items-center gap-3">
            <div className="panel-soft t-muted px-3 py-2 font-mono text-[11px]">
              共 <span className="t-accent">{totalRows}</span> 条
            </div>
            <div className="t-muted flex items-center gap-2 text-[11px]">
              每页
              <select value={pageSize} onChange={handleSizeChange} className="field h-8 py-0 pr-6">
                {[10, 20, 50, 100].map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
            <button onClick={refresh} className="btn btn-ghost h-8 text-[11px]" disabled={loading}>
              {loading ? '刷新中…' : '刷新'}
            </button>
          </div>
        </div>

        <Table data={listData} onChanged={refresh} />

        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          <button className="btn btn-ghost h-8 text-[11px]" onClick={handlePrevPage} disabled={currentPage === 1}>
            上一页
          </button>
          <span className="t-muted font-mono text-[11px]">
            第 <span className="t-accent">{currentPage}</span> / {totalPages || 1} 页
          </span>
          <button className="btn btn-ghost h-8 text-[11px]" onClick={handleNextPage} disabled={currentPage >= totalPages}>
            下一页
          </button>
          <div className="ml-2 flex items-center gap-2">
            <input
              type="number"
              value={inputPage}
              onChange={(e) => setInputPage(e.target.value)}
              className="field h-8 w-16 text-center"
              placeholder="页码"
            />
            <button className="btn btn-ghost h-8 text-[11px]" onClick={handleJumpPage}>跳转</button>
          </div>
        </div>
      </main>

      <ToastContainer theme="light" position="top-center" autoClose={2200} />
    </div>
  )
}
