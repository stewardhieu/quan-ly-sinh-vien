import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
    X, Copy, Check, FileSpreadsheet, Table as TableIcon, Filter, Search,
    Columns, Layers, ArrowUpRight, ListChecks
} from 'lucide-react';
import { formatValue, secureCopy, exportToExcel } from '../constants';
import { checkSmartMatch } from '../filterUtils';
import { useDialogFocus } from './DialogShell';

const PREVIEW_LIMIT = 200;

const sanitizeFilename = (name) =>
    String(name || 'BocNhanh')
        .replace(/[\\/:*?"<>|]/g, '_')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 80) || 'BocNhanh';

export const QuickExtractModal = ({
    isOpen,
    onClose,
    extractContext,
    allColumns = [],
    defaultVisibleCols = [],
    onOpenInTable,
    onApplyToQueryFilter,
    onNotify
}) => {
    const [activeScope, setActiveScope] = useState('cell');
    const [activeSegOverride, setActiveSegOverride] = useState(null);
    const [searchTerm, setSearchTerm] = useState('');
    const [selectedCols, setSelectedCols] = useState([]);
    const [copyColName, setCopyColName] = useState('');
    const [dedupeSingleCol, setDedupeSingleCol] = useState(false);
    const [showColPicker, setShowColPicker] = useState(false);
    const [showAllPreview, setShowAllPreview] = useState(false);
    const [copiedFeedback, setCopiedFeedback] = useState('');

    const searchInputRef = useRef(null);
    const wasOpenRef = useRef(false);
    const lastContextRef = useRef(null);
    const feedbackTimerRef = useRef(null);

    const dialogRef = useDialogFocus({
        isOpen,
        onClose,
        initialFocusRef: searchInputRef
    });

    const resolvedAllCols = useMemo(() => {
        const list = (allColumns || []).filter((c) => c && c !== '_isBlank');
        if (list.length > 0) return list;
        const sample = extractContext?.rowsByScope?.all?.[0]
            || extractContext?.rowsByScope?.x?.[0]
            || extractContext?.rowsByScope?.cell?.[0]
            || extractContext?.rowsByScope?.segment?.[0];
        return sample ? Object.keys(sample).filter((c) => c !== '_isBlank' && c !== 'STT') : [];
    }, [allColumns, extractContext]);

    useEffect(() => {
        if (isOpen && (!wasOpenRef.current || lastContextRef.current !== extractContext)) {
            const initScope = extractContext?.initialScope || 'cell';
            setActiveScope(initScope);
            setActiveSegOverride(extractContext?.segmentValue ?? null);
            setSearchTerm('');
            setShowAllPreview(false);
            setShowColPicker(false);
            setCopiedFeedback('');

            const validDefault = (defaultVisibleCols || []).filter((c) => resolvedAllCols.includes(c));
            const initCols = validDefault.length > 0 ? validDefault : resolvedAllCols.slice(0, 6);
            setSelectedCols(initCols);

            const preferredSingle =
                resolvedAllCols.find((c) => /mã\s*sv|mssv|mã sinh viên|code/i.test(c)) ||
                initCols[0] ||
                resolvedAllCols[0] ||
                '';
            setCopyColName(preferredSingle);
            lastContextRef.current = extractContext;
        }
        if (!isOpen) {
            lastContextRef.current = null;
        }
        wasOpenRef.current = isOpen;
    }, [isOpen, extractContext, defaultVisibleCols, resolvedAllCols]);

    useEffect(() => () => {
        if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    }, []);

    const flashCopied = (key, toastText) => {
        setCopiedFeedback(key);
        if (onNotify && toastText) onNotify(toastText);
        if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
        feedbackTimerRef.current = setTimeout(() => setCopiedFeedback(''), 1800);
    };

    const currentSlice = useMemo(() => {
        if (!extractContext) return { rows: [], label: '' };
        const { xAxis, xValue, segmentBy, rowsByScope = {}, xBreakdown = [] } = extractContext;

        if (activeScope === 'cell' && activeSegOverride !== null && xValue !== null && xValue !== undefined) {
            const fromBreakdown = xBreakdown.find((b) => b.label === activeSegOverride);
            const rows = fromBreakdown ? fromBreakdown.rows : (rowsByScope.cell || []);
            return {
                rows,
                label: `${xValue} × ${activeSegOverride}`,
                detail: `${xAxis} = "${xValue}" VÀ ${segmentBy} = "${activeSegOverride}"`
            };
        }
        if (activeScope === 'x' && xValue !== null && xValue !== undefined) {
            return {
                rows: rowsByScope.x || [],
                label: `${xAxis}: ${xValue}`,
                detail: `${xAxis} = "${xValue}"`
            };
        }
        if (activeScope === 'segment' && activeSegOverride !== null) {
            const rows = rowsByScope.segmentByMap?.[activeSegOverride] || rowsByScope.segment || [];
            return {
                rows,
                label: `${segmentBy}: ${activeSegOverride}`,
                detail: `${segmentBy} = "${activeSegOverride}"`
            };
        }
        return {
            rows: rowsByScope.all || [],
            label: extractContext.sourceTitle || 'Danh sách trích xuất',
            detail: extractContext.subtitle || ''
        };
    }, [extractContext, activeScope, activeSegOverride]);

    const effectiveCols = useMemo(() => {
        const valid = selectedCols.filter((c) => resolvedAllCols.includes(c));
        return valid.length > 0 ? valid : resolvedAllCols.slice(0, 6);
    }, [selectedCols, resolvedAllCols]);

    const filteredRows = useMemo(() => {
        const kw = searchTerm.trim();
        if (!kw) return currentSlice.rows;
        const colsToSearch = effectiveCols.length > 0 ? effectiveCols : resolvedAllCols;
        return currentSlice.rows.filter((row) =>
            colsToSearch.some((col) => checkSmartMatch(formatValue(row?.[col]), kw))
        );
    }, [currentSlice.rows, searchTerm, effectiveCols, resolvedAllCols]);

    const previewRows = useMemo(
        () => (showAllPreview ? filteredRows : filteredRows.slice(0, PREVIEW_LIMIT)),
        [filteredRows, showAllPreview]
    );

    if (!isOpen || !extractContext) return null;

    const {
        sourceTitle,
        xAxis,
        xValue,
        segmentBy,
        rowsByScope = {},
        xBreakdown = [],
        buildFilterRules
    } = extractContext;

    const hasX = xValue !== null && xValue !== undefined && Boolean(xAxis);
    const hasSeg = Boolean(segmentBy) && activeSegOverride !== null;
    const activeSegRows = activeSegOverride !== null
        ? (rowsByScope.segmentByMap?.[activeSegOverride] || rowsByScope.segment || [])
        : [];
    const activeCellRows = hasX && hasSeg
        ? (xBreakdown.find((b) => b.label === activeSegOverride)?.rows || rowsByScope.cell || [])
        : [];

    const handleCopyTable = async () => {
        if (filteredRows.length === 0) return;
        const headers = effectiveCols.join('\t');
        const body = filteredRows
            .map((row) => effectiveCols.map((col) => formatValue(row?.[col])).join('\t'))
            .join('\n');
        await secureCopy(`${headers}\n${body}`);
        flashCopied('table', `Đã copy ${filteredRows.length.toLocaleString('vi-VN')} dòng (${effectiveCols.length} cột) — dán thẳng vào Excel!`);
    };

    const handleCopySingleColumn = async () => {
        if (filteredRows.length === 0 || !copyColName) return;
        const rawVals = filteredRows
            .map((row) => formatValue(row?.[copyColName]).trim())
            .filter(Boolean);
        const finalVals = dedupeSingleCol ? Array.from(new Set(rawVals)) : rawVals;
        if (finalVals.length === 0) {
            if (onNotify) onNotify(`Cột "${copyColName}" không có dữ liệu để copy.`);
            return;
        }
        await secureCopy(finalVals.join('\n'));
        flashCopied(
            'col',
            `Đã copy ${finalVals.length.toLocaleString('vi-VN')} giá trị cột "${copyColName}"${dedupeSingleCol ? ' (đã lọc trùng)' : ''}!`
        );
    };

    const handleExportExcel = () => {
        if (filteredRows.length === 0) return;
        const fileName = `${sanitizeFilename(currentSlice.label)}.xlsx`;
        exportToExcel(filteredRows, effectiveCols, fileName);
        if (onNotify) onNotify(`Đã xuất ${filteredRows.length.toLocaleString('vi-VN')} dòng ra file ${fileName}`);
    };

    const handleOpenFullTable = () => {
        if (!onOpenInTable || filteredRows.length === 0) return;
        const label = searchTerm.trim()
            ? `${currentSlice.label} (lọc: "${searchTerm.trim()}")`
            : currentSlice.label;
        onOpenInTable(label, filteredRows, effectiveCols);
        onClose();
    };

    const handlePushToQuery = () => {
        if (!onApplyToQueryFilter || !buildFilterRules) return;
        const rules = buildFilterRules(activeScope, activeSegOverride);
        if (!rules || rules.length === 0) return;
        onApplyToQueryFilter(rules, currentSlice.label);
        onClose();
    };

    const toggleCol = (col) => {
        setSelectedCols((prev) =>
            prev.includes(col)
                ? (prev.length > 1 ? prev.filter((c) => c !== col) : prev)
                : [...prev, col]
        );
    };

    const canPushToQuery = Boolean(
        onApplyToQueryFilter &&
        buildFilterRules &&
        (activeScope !== 'all' || extractContext.sourceType === 'kpi')
    );

    return (
        <div
            role="dialog"
            aria-modal="true"
            aria-label={`Bốc nhanh dữ liệu: ${currentSlice.label}`}
            className="fixed inset-0 z-[60] bg-slate-900/60 backdrop-blur-sm p-2 sm:p-4 flex items-center justify-center"
            onClick={onClose}
        >
            <div
                ref={dialogRef}
                tabIndex={-1}
                className="bg-white w-full max-w-5xl h-[88vh] rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden outline-none"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Header */}
                <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-100 text-blue-900 text-[11px] font-bold">
                                <Layers size={12} aria-hidden="true" /> Bốc nhanh dữ liệu
                            </span>
                            <span className="text-xs text-slate-500 truncate max-w-md">{sourceTitle}</span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-2">
                            <h3 className="font-bold text-base text-slate-900 break-words">
                                {currentSlice.label}
                            </h3>
                            <span className="px-2 py-0.5 rounded-full bg-blue-900 text-white text-xs font-bold tabular-nums">
                                {searchTerm.trim()
                                    ? `${filteredRows.length.toLocaleString('vi-VN')} / ${currentSlice.rows.length.toLocaleString('vi-VN')} SV`
                                    : `${currentSlice.rows.length.toLocaleString('vi-VN')} SV`}
                            </span>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Đóng hộp thoại bốc nhanh dữ liệu"
                        title="Đóng (Esc)"
                        className="p-1.5 rounded-full text-slate-500 hover:bg-slate-200 hover:text-slate-800 shrink-0"
                    >
                        <X size={20} aria-hidden="true" />
                    </button>
                </div>

                {/* Scope Switcher & Breakdown */}
                {(hasX || hasSeg) && (
                    <div className="px-4 sm:px-5 py-2.5 bg-blue-50/60 border-b border-blue-100 space-y-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[11px] font-bold text-slate-600 mr-1">Phạm vi bốc:</span>
                            {hasX && hasSeg && (
                                <button
                                    type="button"
                                    onClick={() => { setActiveScope('cell'); setShowAllPreview(false); }}
                                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors tabular-nums ${activeScope === 'cell' ? 'bg-blue-900 text-white border-blue-900 shadow-sm' : 'bg-white text-slate-700 border-slate-200 hover:border-blue-400'}`}
                                >
                                    Đúng ô: {xValue} × {activeSegOverride} ({activeCellRows.length.toLocaleString('vi-VN')})
                                </button>
                            )}
                            {hasX && (
                                <button
                                    type="button"
                                    onClick={() => { setActiveScope('x'); setShowAllPreview(false); }}
                                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors tabular-nums ${activeScope === 'x' ? 'bg-blue-900 text-white border-blue-900 shadow-sm' : 'bg-white text-slate-700 border-slate-200 hover:border-blue-400'}`}
                                >
                                    Cả cột {xAxis}: {xValue} ({(rowsByScope.x || []).length.toLocaleString('vi-VN')})
                                </button>
                            )}
                            {hasSeg && (
                                <button
                                    type="button"
                                    onClick={() => { setActiveScope('segment'); setShowAllPreview(false); }}
                                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors tabular-nums ${activeScope === 'segment' ? 'bg-blue-900 text-white border-blue-900 shadow-sm' : 'bg-white text-slate-700 border-slate-200 hover:border-blue-400'}`}
                                >
                                    Cả nhánh {segmentBy}: {activeSegOverride} ({activeSegRows.length.toLocaleString('vi-VN')})
                                </button>
                            )}
                        </div>

                        {hasX && xBreakdown.length > 1 && (
                            <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-blue-100/80">
                                <span className="text-[11px] font-medium text-slate-500 mr-1">
                                    Nhánh trong &quot;{xValue}&quot;:
                                </span>
                                {xBreakdown.map((seg) => {
                                    const isSelected = activeScope === 'cell' && activeSegOverride === seg.label;
                                    return (
                                        <button
                                            key={seg.label}
                                            type="button"
                                            onClick={() => {
                                                setActiveSegOverride(seg.label);
                                                setActiveScope('cell');
                                                setShowAllPreview(false);
                                            }}
                                            className={`px-2 py-0.5 rounded-full text-[11px] font-medium border transition-colors tabular-nums ${isSelected ? 'bg-indigo-700 text-white border-indigo-700' : 'bg-white text-slate-700 border-slate-200 hover:bg-indigo-50 hover:border-indigo-300'}`}
                                        >
                                            {seg.label} <span className={isSelected ? 'text-indigo-100' : 'text-slate-500'}>({seg.count.toLocaleString('vi-VN')})</span>
                                        </button>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                )}

                {/* Quick Action Bar */}
                <div className="px-4 sm:px-5 py-3 border-b border-slate-200 bg-white space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                        <button
                            type="button"
                            disabled={filteredRows.length === 0}
                            onClick={handleCopyTable}
                            className="px-3 py-1.5 rounded-lg bg-blue-900 hover:bg-blue-800 disabled:bg-slate-300 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition-colors"
                            title="Copy toàn bộ dòng & cột đang chọn để dán thẳng vào Excel/Google Sheets"
                        >
                            {copiedFeedback === 'table' ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                            {copiedFeedback === 'table' ? 'Đã copy bảng!' : `Copy bảng (${filteredRows.length.toLocaleString('vi-VN')})`}
                        </button>

                        <button
                            type="button"
                            disabled={filteredRows.length === 0}
                            onClick={handleExportExcel}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition-colors"
                            title="Tải ngay file Excel (.xlsx) của danh sách này"
                        >
                            <FileSpreadsheet size={14} aria-hidden="true" />
                            Xuất Excel
                        </button>

                        {/* Quick Single-Column Copy */}
                        <div className="flex flex-wrap items-center gap-1 bg-slate-50 border border-slate-200 rounded-lg p-1">
                            <select
                                aria-label="Chọn 1 cột để copy nhanh danh sách"
                                value={copyColName}
                                onChange={(e) => setCopyColName(e.target.value)}
                                className="text-xs bg-white border border-slate-200 rounded px-2 py-1 text-slate-700 max-w-[160px]"
                            >
                                {resolvedAllCols.map((c) => (
                                    <option key={c} value={c}>{c}</option>
                                ))}
                            </select>
                            <label className="flex items-center gap-1 text-[11px] text-slate-600 px-1.5 cursor-pointer select-none" title="Loại bỏ các giá trị trùng lặp khi copy 1 cột">
                                <input
                                    type="checkbox"
                                    checked={dedupeSingleCol}
                                    onChange={(e) => setDedupeSingleCol(e.target.checked)}
                                    className="rounded text-blue-900"
                                />
                                Lọc trùng
                            </label>
                            <button
                                type="button"
                                disabled={filteredRows.length === 0 || !copyColName}
                                onClick={handleCopySingleColumn}
                                className="px-2.5 py-1 rounded bg-white hover:bg-blue-50 text-blue-900 border border-blue-200 disabled:opacity-40 text-xs font-bold flex items-center gap-1 transition-colors"
                                title="Copy nhanh danh sách giá trị của riêng 1 cột (VD: Mã SV, Email, SĐT)"
                            >
                                {copiedFeedback === 'col' ? <Check size={13} className="text-emerald-600" aria-hidden="true" /> : <ListChecks size={13} aria-hidden="true" />}
                                {copiedFeedback === 'col' ? 'Đã copy!' : 'Copy cột này'}
                            </button>
                        </div>

                        <div className="flex items-center gap-2 ml-auto">
                            {canPushToQuery && (
                                <button
                                    type="button"
                                    onClick={handlePushToQuery}
                                    className="px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-xs font-bold flex items-center gap-1 transition-colors"
                                    title="Đưa điều kiện của nhóm này lên Bộ lọc truy vấn để lọc sâu thêm"
                                >
                                    <Filter size={13} aria-hidden="true" /> Lọc tiếp ở Truy vấn
                                </button>
                            )}
                            {onOpenInTable && (
                                <button
                                    type="button"
                                    disabled={filteredRows.length === 0}
                                    onClick={handleOpenFullTable}
                                    className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-800 border border-slate-200 text-xs font-bold flex items-center gap-1 transition-colors"
                                    title="Mở toàn bộ danh sách này trong tab Kết Quả"
                                >
                                    <TableIcon size={13} aria-hidden="true" /> Mở tab Kết Quả <ArrowUpRight size={13} aria-hidden="true" />
                                </button>
                            )}
                        </div>
                    </div>

                    {/* Search + Column Picker Row */}
                    <div className="flex flex-wrap items-center gap-2">
                        <div className="relative flex-1 min-w-[200px]">
                            <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" aria-hidden="true" />
                            <input
                                ref={searchInputRef}
                                type="text"
                                aria-label="Tìm nhanh trong danh sách vừa bốc"
                                value={searchTerm}
                                onChange={(e) => { setSearchTerm(e.target.value); setShowAllPreview(false); }}
                                placeholder={`Tìm nhanh trong ${currentSlice.rows.length.toLocaleString('vi-VN')} SV này (hỗ trợ gõ không dấu)...`}
                                className="w-full pl-8 pr-8 py-1.5 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                            />
                            {searchTerm && (
                                <button
                                    type="button"
                                    aria-label="Xóa từ khóa tìm nhanh"
                                    onClick={() => setSearchTerm('')}
                                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-red-600"
                                >
                                    <X size={13} aria-hidden="true" />
                                </button>
                            )}
                        </div>

                        <button
                            type="button"
                            onClick={() => setShowColPicker((v) => !v)}
                            className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-colors ${showColPicker ? 'bg-blue-50 border-blue-300 text-blue-900' : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'}`}
                        >
                            <Columns size={13} aria-hidden="true" />
                            Cột hiển thị & xuất ({effectiveCols.length}/{resolvedAllCols.length})
                        </button>
                    </div>

                    {showColPicker && (
                        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                            <div className="flex items-center justify-between text-[11px]">
                                <span className="font-semibold text-slate-600">Chọn các cột muốn xem / copy / xuất Excel:</span>
                                <div className="flex gap-3">
                                    <button type="button" onClick={() => setSelectedCols(resolvedAllCols)} className="text-blue-700 hover:underline font-semibold">Chọn tất cả</button>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            const validDefault = (defaultVisibleCols || []).filter((c) => resolvedAllCols.includes(c));
                                            setSelectedCols(validDefault.length > 0 ? validDefault : resolvedAllCols.slice(0, 6));
                                        }}
                                        className="text-slate-600 hover:underline"
                                    >
                                        Theo bảng chính
                                    </button>
                                </div>
                            </div>
                            <div className="max-h-28 overflow-y-auto grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-1">
                                {resolvedAllCols.map((col) => (
                                    <label key={col} className="flex items-center gap-1.5 text-xs text-slate-700 hover:bg-white px-1.5 py-1 rounded cursor-pointer" title={col}>
                                        <input
                                            type="checkbox"
                                            checked={effectiveCols.includes(col)}
                                            onChange={() => toggleCol(col)}
                                            className="rounded text-blue-900 shrink-0"
                                        />
                                        <span className="truncate">{col}</span>
                                    </label>
                                ))}
                            </div>
                        </div>
                    )}
                </div>

                {/* Preview Table */}
                <div className="flex-1 min-h-0 overflow-auto bg-white">
                    {filteredRows.length === 0 ? (
                        <div className="h-full flex flex-col items-center justify-center text-slate-500 p-8 text-center">
                            <Search size={36} className="mb-2 opacity-30" aria-hidden="true" />
                            <p className="text-sm font-medium">Không tìm thấy sinh viên nào khớp với từ khóa.</p>
                        </div>
                    ) : (
                        <table className="min-w-full text-left text-xs border-collapse">
                            <thead className="bg-slate-100 text-slate-700 font-bold sticky top-0 z-10 shadow-sm">
                                <tr>
                                    <th className="px-2.5 py-2 border-b border-r border-slate-200 text-center w-11 bg-slate-100">#</th>
                                    {effectiveCols.map((col) => (
                                        <th key={col} className="px-3 py-2 border-b border-r border-slate-200 whitespace-nowrap max-w-[220px] truncate" title={col}>
                                            {col}
                                        </th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {previewRows.map((row, idx) => (
                                    <tr key={idx} className="hover:bg-blue-50/50">
                                        <td className="px-2.5 py-1.5 border-r border-slate-200 text-center text-slate-500 tabular-nums bg-slate-50/60">
                                            {idx + 1}
                                        </td>
                                        {effectiveCols.map((col) => {
                                            const val = formatValue(row?.[col]);
                                            return (
                                                <td
                                                    key={col}
                                                    title={val || undefined}
                                                    className="px-3 py-1.5 border-r border-slate-100 whitespace-nowrap max-w-[260px] truncate text-slate-800 tabular-nums"
                                                >
                                                    {val}
                                                </td>
                                            );
                                        })}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    )}
                </div>

                {/* Footer Preview Notice */}
                <div className="px-4 sm:px-5 py-2 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                    <span className="tabular-nums">
                        {filteredRows.length > previewRows.length
                            ? `Đang xem trước ${previewRows.length.toLocaleString('vi-VN')} / ${filteredRows.length.toLocaleString('vi-VN')} dòng (Copy & Xuất Excel luôn lấy đủ ${filteredRows.length.toLocaleString('vi-VN')} dòng)`
                            : `Hiển thị đầy đủ ${filteredRows.length.toLocaleString('vi-VN')} dòng`}
                    </span>
                    {filteredRows.length > previewRows.length && (
                        <button
                            type="button"
                            onClick={() => setShowAllPreview(true)}
                            className="text-blue-700 hover:underline font-bold"
                        >
                            Hiển thị toàn bộ {filteredRows.length.toLocaleString('vi-VN')} dòng
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
};
