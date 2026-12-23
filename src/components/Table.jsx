import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import Switcher from '@/components/SwitchButton';
import { toast } from "react-toastify";
import TooltipItem from '@/components/Tooltip';
import FullScreenIcon from "@/components/FullScreenIcon"
import { PhotoProvider, PhotoView } from 'react-photo-view';

export default function Table({ data: initialData = [], onChanged }) {

    const [data, setData] = useState(initialData);
    const [modalData, setModalData] = useState(null);
    const [selectedIds, setSelectedIds] = useState([]);
    const [busy, setBusy] = useState(false);
    const modalRef = useRef(null);

    useEffect(() => {
        setData(initialData);
        setSelectedIds([]);
    }, [initialData]);

    const origin = typeof window !== 'undefined' ? window.location.origin : '';

    const getImgUrl = (url) => {
        return url.startsWith("/file/") || url.startsWith("/cfile/") || url.startsWith("/rfile/") ? `${origin}/api${url}` : url;
    };

    // 新记录带按天分级路径（2026/12/23/00001.jpeg）：展示/复制优先用它，老记录退回 file_id 直链
    const displayUrl = (item) => (item && item.code ? `${origin}/api/cfile/${item.code}${item.ext ? `.${item.ext}` : ''}` : getImgUrl(item?.url || ''));
    // 预览图（Telegram 小尺寸）直链；没有预览记录时为空，前端自动退回原图
    const previewUrl = (item) => {
        if (!item || !item.preview_id) return '';
        const code = item.code ? `${item.code}${item.ext ? `.${item.ext}` : ''}` : '';
        return code ? `${origin}/api/thumb/${code}` : `${origin}/api/thumb/${String(item.url || '').split('/').pop()}`;
    };

    // 后台表格里的图走受保护的代理：这样被屏蔽（rating=3）的记录也能看到缩略图，
    // 而公共的 /api/cfile、/api/thumb 依旧一律按评级拦截
    const adminThumb = (item, raw = false) => {
        if (!item) return '';
        const key = item.code
            ? `${item.code}${item.ext ? `.${item.ext}` : ''}`
            : String(item.url || '').split('/').pop();
        return `${origin}/api/admin/thumb?name=${encodeURIComponent(key)}${raw ? '&raw=1' : ''}`;
    };

    const handleClickOutside = (e) => {
        if (modalRef.current && !modalRef.current.contains(e.target)) {
            setModalData(null);
        }
    };

    const handleCopy = (text) => {
        navigator.clipboard.writeText(text).then(() => {
            toast.success(`链接复制成功`);
        });
    };

    const ids = useMemo(() => data.map((d) => d.id), [data]);
    const allChecked = ids.length > 0 && selectedIds.length === ids.length;
    const someChecked = selectedIds.length > 0 && !allChecked;

    const toggleAll = () => {
        setSelectedIds(allChecked ? [] : ids);
    };

    const toggleOne = (id) => {
        setSelectedIds((prev) => prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]);
    };

    const deleteByIds = useCallback(async (targetIds) => {
        if (!targetIds.length) return;
        setBusy(true);
        try {
            const res = await fetch('/api/admin/batch-delete', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ids: targetIds }),
            });
            const res_data = await res.json();
            if (res_data.success) {
                toast.success(`已删除 ${res_data.deleted ?? targetIds.length} 条记录`);
                setData((prev) => prev.filter((item) => !targetIds.includes(item.id)));
                setSelectedIds((prev) => prev.filter((id) => !targetIds.includes(id)));
                if (onChanged) onChanged();
            } else {
                toast.error(res_data.message || '删除失败');
            }
        } catch (error) {
            toast.error(error.message);
        } finally {
            setBusy(false);
        }
    }, [onChanged]);

    const handleDelete = async (item) => {
        const confirmed = window.confirm(`确定删除这条记录吗？\n${item.url}`);
        if (confirmed) await deleteByIds([item.id]);
    };

    const handleBatchDelete = async () => {
        if (!selectedIds.length) return;
        const confirmed = window.confirm(`确定删除选中的 ${selectedIds.length} 条记录吗？此操作不可撤销。`);
        if (confirmed) await deleteByIds(selectedIds);
    };

    function getLastSegment(url) {
        const lastSlashIndex = url.lastIndexOf('/');
        return url.substring(lastSlashIndex + 1);
    }

    const renderFile = (fileUrl, index) => {
        const _url = getLastSegment(fileUrl);
        const getFileExtension = (url) => {
            const parts = url.split('.');
            return parts.length > 1 ? parts.pop().toLowerCase() : '';
        };
        const fileExtension = getFileExtension(_url);

        const imageExtensions = [
            'jpg', 'jpeg', 'png', 'gif', 'bmp', 'tiff', 'tif', 'webp',
            'svg', 'ico', 'heic', 'heif', 'raw', 'psd', 'ai', 'eps'
        ];
        const videoExtensions = [
            'mp4', 'mkv', 'avi', 'mov', 'wmv', 'flv', 'webm', 'ogg',
            'ogv', 'm4v', '3gp', '3g2', 'mpg', 'mpeg', 'mxf', 'vob'
        ];

        if (videoExtensions.includes(fileExtension)) {
            return (
                <video key={`video-${index}`} src={fileUrl} className="h-full w-full object-cover" controls>
                    Your browser does not support the video tag.
                </video>
            );
        }
        if (imageExtensions.includes(fileExtension)) {
            return <img key={`image-${index}`} src={fileUrl} alt={`Uploaded ${index}`} loading="lazy" className="h-full w-full object-cover" />;
        }
        // cfile 直链没有扩展名，按图片处理
        return <img key={`image-${index}`} src={fileUrl} alt={`Uploaded ${index}`} loading="lazy" className="h-full w-full object-cover" />;
    };

    function toggleFullScreen() {
        if (document.fullscreenElement) {
            document.exitFullscreen();
        } else {
            const element = document.querySelector('.PhotoView-Portal');
            if (element) {
                element.requestFullscreen();
            }
        }
    }

    const isVideo = (url) => {
        return /\.(mp4|mkv|avi|mov|wmv|flv|webm|ogg|ogv|m4v|3gp|3g2|mpg|mpeg|mxf|vob)$/i.test(url);
    }

    const elementSize = 400;

    const headCell = "px-3 py-2.5 text-left text-[11px] font-medium uppercase tracking-[0.14em] t-faint";
    const bodyCell = "px-3 py-2.5 text-xs t-sub align-middle";

    return (
        <div className="panel panel-hud overflow-hidden">
            {/* 工具条 */}
            <div className="divider-y flex flex-wrap items-center gap-3 px-4 py-3">
                <div className="t-faint flex items-center gap-2 text-[11px] tracking-[0.2em]">
                    MEDIA INDEX
                    <span className="panel-soft t-accent px-2 py-0.5 font-mono text-[10px]">
                        {data.length} 行
                    </span>
                </div>

                <div className="ml-auto flex items-center gap-2">
                    <span className="t-muted font-mono text-[11px]">
                        已选 <span className={selectedIds.length ? 't-accent' : ''}>{selectedIds.length}</span>
                    </span>
                    <button
                        onClick={() => setSelectedIds(allChecked ? [] : ids)}
                        className="btn btn-ghost h-8 text-[11px]"
                        disabled={!data.length}
                    >
                        {allChecked ? '取消全选' : '全选本页'}
                    </button>
                    <button
                        onClick={handleBatchDelete}
                        className="btn btn-danger h-8 text-[11px]"
                        disabled={!selectedIds.length || busy}
                    >
                        {busy ? '处理中…' : `批量删除${selectedIds.length ? `（${selectedIds.length}）` : ''}`}
                    </button>
                </div>
            </div>

            <div className="max-h-[calc(100vh-260px)] overflow-auto">
                <table className="min-w-full border-collapse">
                    <thead>
                        <tr className="tbl-head sticky top-0 z-20">
                            <th className="w-10 px-3 py-2.5">
                                <input
                                    type="checkbox"
                                    checked={allChecked}
                                    ref={(el) => { if (el) el.indeterminate = someChecked; }}
                                    onChange={toggleAll}
                                    className="h-3.5 w-3.5 cursor-pointer accent-cyan-600"
                                    aria-label="全选"
                                />
                            </th>
                            <th className={headCell}>名称 / 直链</th>
                            <th className={headCell}>预览</th>
                            <th className={`${headCell} hidden md:table-cell`}>时间</th>
                            <th className={`${headCell} hidden xl:table-cell`}>来源</th>
                            <th className={`${headCell} hidden lg:table-cell`}>IP</th>
                            <th className={`${headCell} hidden text-center md:table-cell`}>PV</th>
                            <th className={`${headCell} hidden text-center sm:table-cell`}>ID</th>
                            <th className={`${headCell} text-right`}>操作</th>
                        </tr>
                    </thead>
                    <tbody>
                        <PhotoProvider
                            maskOpacity={0.85}
                            toolbarRender={({ rotate, onRotate, onScale, scale }) => {
                                return (
                                    <>
                                        <svg className="PhotoView-Slider__toolbarIcon" width="44" height="44" viewBox="0 0 768 768" fill="white" onClick={() => onScale(scale + 0.5)}>
                                            <path d="M384 640.5q105 0 180.75-75.75t75.75-180.75-75.75-180.75-180.75-75.75-180.75 75.75-75.75 180.75 75.75 180.75 180.75 75.75zM384 64.5q132 0 225.75 93.75t93.75 225.75-93.75 225.75-225.75 93.75-225.75-93.75-93.75-225.75 93.75-225.75 225.75-93.75zM415.5 223.5v129h129v63h-129v129h-63v-129h-129v-63h129v-129h63z" />
                                        </svg>
                                        <svg className="PhotoView-Slider__toolbarIcon" width="44" height="44" viewBox="0 0 768 768" fill="white" onClick={() => onScale(scale - 0.5)}>
                                            <path d="M384 640.5q105 0 180.75-75.75t75.75-180.75-75.75-180.75-180.75-75.75-180.75 75.75-75.75 180.75 75.75 180.75 180.75 75.75zM384 64.5q132 0 225.75 93.75t93.75 225.75-93.75 225.75-225.75 93.75-225.75-93.75-93.75-225.75 93.75-225.75 225.75-93.75zM223.5 352.5h321v63h-321v-63z" />
                                        </svg>
                                        <svg className="PhotoView-Slider__toolbarIcon" onClick={() => onRotate(rotate + 90)} width="44" height="44" fill="white" viewBox="0 0 768 768">
                                            <path d="M565.5 202.5l75-75v225h-225l103.5-103.5c-34.5-34.5-82.5-57-135-57-106.5 0-192 85.5-192 192s85.5 192 192 192c84 0 156-52.5 181.5-127.5h66c-28.5 111-127.5 192-247.5 192-141 0-255-115.5-255-256.5s114-256.5 255-256.5c70.5 0 135 28.5 181.5 75z" />
                                        </svg>
                                        {typeof document !== 'undefined' && document.fullscreenEnabled && <FullScreenIcon onClick={toggleFullScreen} />}
                                    </>
                                );
                            }}>
                            {data.map((item, index) => (
                                <tr
                                    key={item.id}
                                    className={`tbl-row transition-colors ${selectedIds.includes(item.id) ? 'is-sel' : ''}`}
                                >
                                    <td className="px-3 py-2">
                                        <input
                                            type="checkbox"
                                            checked={selectedIds.includes(item.id)}
                                            onChange={() => toggleOne(item.id)}
                                            className="h-3.5 w-3.5 cursor-pointer accent-cyan-600"
                                        />
                                    </td>
                                    <td
                                        onClick={() => setModalData(item)}
                                        className="t-accent max-w-[240px] cursor-pointer truncate px-3 py-2 font-mono text-[11px] hover:opacity-80"
                                        title="点击查看可复制链接"
                                    >
                                        {displayUrl(item)}
                                    </td>
                                    <td className="px-3 py-2">
                                        <div className="thumb h-14 w-14">
                                            {isVideo(`x.${item.ext || ''}`) || isVideo(getImgUrl(item.url)) ? (
                                                <PhotoView key={item.url} width={elementSize} height={elementSize} render={({ scale, attrs }) => {
                                                    const width = attrs.style.width;
                                                    const offset = (width - elementSize) / elementSize;
                                                    const childScale = scale === 1 ? scale + offset : 1 + offset;
                                                    return (
                                                        <div {...attrs} className={`flex-none bg-black ${attrs.className || ''}`}>
                                                            {renderFile(adminThumb(item, true), index)}
                                                        </div>
                                                    )
                                                }}>
                                                    {renderFile(adminThumb(item, true), index)}
                                                </PhotoView>
                                            ) : (
                                                <PhotoView key={item.url} src={adminThumb(item, true)}>
                                                    {renderFile(adminThumb(item), index)}
                                                </PhotoView>
                                            )}
                                        </div>
                                    </td>
                                    <td className={`${bodyCell} t-faint hidden whitespace-nowrap md:table-cell`}>{item.time}</td>
                                    <td className={`${bodyCell} hidden max-w-[180px] truncate xl:table-cell`}>
                                        <TooltipItem tooltipsText={item.referer} position="bottom">{item.referer}</TooltipItem>
                                    </td>
                                    <td className={`${bodyCell} hidden max-w-[140px] truncate lg:table-cell`}>
                                        <TooltipItem tooltipsText={item.ip} position="bottom">{item.ip}</TooltipItem>
                                    </td>
                                    <td className={`${bodyCell} hidden text-center font-mono md:table-cell`}>{item.total}</td>
                                    <td className={`${bodyCell} t-faint hidden text-center font-mono sm:table-cell`}>{item.id}</td>
                                    <td className={`${bodyCell} whitespace-nowrap text-right`}>
                                        <div className="flex items-center justify-end gap-2">
                                            <Switcher initialChecked={item.rating} initName={item.url} onChanged={onChanged} />
                                            <button
                                                onClick={() => handleDelete(item)}
                                                className="rounded-md border border-rose-400/40 bg-rose-500/10 px-2.5 py-1 text-[11px] text-rose-600 transition hover:border-rose-500 hover:bg-rose-500/20"
                                            >
                                                删除
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </PhotoProvider>
                    </tbody>
                </table>

                {data.length === 0 && (
                    <div className="t-faint py-16 text-center text-xs tracking-[0.2em]">NO DATA</div>
                )}
            </div>

            {modalData && (
                <div onClick={handleClickOutside} className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/60 p-4 backdrop-blur-sm">
                    <div ref={modalRef} className="panel panel-hud relative flex w-full max-w-xl flex-col p-5">
                        <button className="t-muted absolute right-3 top-3 transition hover:text-rose-500" onClick={() => setModalData(null)}>
                            <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                            </svg>
                        </button>
                        <div className="t-faint mb-3 text-[11px] tracking-[0.22em]">COPY LINK</div>
                        <div className="flex flex-col gap-1.5">
                            {[
                                { text: displayUrl(modalData), onClick: () => handleCopy(displayUrl(modalData)) },
                                { text: previewUrl(modalData) || '（该记录无预览图）', onClick: () => handleCopy(previewUrl(modalData) || displayUrl(modalData)) },
                                { text: `![img](${displayUrl(modalData)})`, onClick: () => handleCopy(`![${modalData.name || 'image'}](${displayUrl(modalData)})`) },
                                { text: `<a href="${displayUrl(modalData)}" target="_blank"><img src="${displayUrl(modalData)}"></a>`, onClick: () => handleCopy(`<a href="${displayUrl(modalData)}" target="_blank"><img src="${displayUrl(modalData)}"></a>`) },
                                { text: `[img]${displayUrl(modalData)}[/img]`, onClick: () => handleCopy(`[img]${displayUrl(modalData)}[/img]`) },
                            ].map((item, i) => (
                                <input
                                    key={`input-${i}`}
                                    readOnly
                                    value={item.text}
                                    onClick={item.onClick}
                                    title="点击复制"
                                    className="field cursor-pointer truncate"
                                />
                            ))}
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
