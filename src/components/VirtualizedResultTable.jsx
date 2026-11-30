import React, { useState, useEffect, useRef } from 'react';
import { ArrowUp, ArrowDown, ArrowUpDown } from 'lucide-react';
import { formatValue } from '../constants';

const ROW_HEIGHT = 37;
const VIRTUAL_THRESHOLD = 80;
const OVERSCAN = 12;

export const LoadingTableSkeleton = () => (
    <div className="flex-1 p-4 space-y-3 overflow-hidden" role="status" aria-label="Đang tải dữ liệu từ Google Sheets">
        <div className="flex items-center justify-between gap-3">
            <div className="h-4 w-48 rounded pka-skeleton" />
            <div className="h-4 w-28 rounded pka-skeleton" />
        </div>
        <div className="border border-slate-200 rounded-lg overflow-hidden">
            <div className="grid grid-cols-6 gap-2 bg-slate-100 p-2.5 border-b border-slate-200">
                {Array.from({ length: 6 }).map((_, idx) => (
                    <div key={idx} className="h-4 rounded pka-skeleton" />
                ))}
            </div>
            <div className="divide-y divide-slate-100 bg-white">
                {Array.from({ length: 10 }).map((_, rIdx) => (
                    <div key={rIdx} className="grid grid-cols-6 gap-2 p-2.5">
                        {Array.from({ length: 6 }).map((__, cIdx) => (
                            <div key={cIdx} className="h-3.5 rounded pka-skeleton" />
                        ))}
                    </div>
                ))}
            </div>
        </div>
        <p className="text-xs text-slate-500 text-center">Đang đồng bộ dữ liệu từ Google Sheets...</p>
    </div>
);

export const VirtualizedResultTable = ({
    tableRef,
    rows,
    visibleCols,
    columnWidths,
    hasCustomColWidths,
    resizingCol,
    resizingRef,
    justResizedRef,
    sortRules,
    onQuickSort,
    onStartResizing,
    onAutoFitColumn,
    onSetResizingCol,
    onDragStart,
    onDrop,
    itemsPerPage,
    currentPage,
    selection,
    setSelection,
    isCellSelected,
    onCellClick,
    onCellMouseDown,
    onCellMouseEnter
}) => {
    const [scrollTop, setScrollTop] = useState(0);
    const [viewportHeight, setViewportHeight] = useState(520);
    const scrollBucketRef = useRef(0);

    useEffect(() => {
        const container = tableRef?.current;
        if (!container) return;
        const updateHeight = () => {
            if (container.clientHeight > 0) {
                setViewportHeight(container.clientHeight);
            }
        };
        updateHeight();
        if (typeof ResizeObserver !== 'undefined') {
            const ro = new ResizeObserver(updateHeight);
            ro.observe(container);
            return () => ro.disconnect();
        }
        window.addEventListener('resize', updateHeight);
        return () => window.removeEventListener('resize', updateHeight);
    }, [tableRef]);

    useEffect(() => {
        const container = tableRef?.current;
        if (container) container.scrollTop = 0;
        scrollBucketRef.current = 0;
        setScrollTop(0);
    }, [rows, currentPage, itemsPerPage, tableRef]);

    const handleScroll = (e) => {
        const top = e.currentTarget.scrollTop;
        if (rows.length <= VIRTUAL_THRESHOLD) return;
        const bucket = Math.floor(top / (ROW_HEIGHT * 2));
        if (bucket !== scrollBucketRef.current) {
            scrollBucketRef.current = bucket;
            setScrollTop(top);
        }
    };

    const isVirtualized = rows.length > VIRTUAL_THRESHOLD;
    const startIdx = isVirtualized ? Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN) : 0;
    const visibleCount = isVirtualized ? Math.ceil(viewportHeight / ROW_HEIGHT) + OVERSCAN * 2 : rows.length;
    const endIdx = isVirtualized ? Math.min(rows.length, startIdx + visibleCount) : rows.length;
    const visibleRows = isVirtualized ? rows.slice(startIdx, endIdx) : rows;
    const topSpacerHeight = isVirtualized ? startIdx * ROW_HEIGHT : 0;
    const bottomSpacerHeight = isVirtualized ? Math.max(0, (rows.length - endIdx) * ROW_HEIGHT) : 0;

    const handleTableKeyDown = (e) => {
        if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return;
        const tag = document.activeElement?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        if (rows.length === 0 || visibleCols.length === 0) return;

        e.preventDefault();
        const curR = selection.end.row ?? selection.start.row ?? 0;
        const curC = selection.end.col ?? selection.start.col ?? 0;
        let nextR = curR;
        let nextC = curC;

        if (e.key === 'ArrowUp') nextR = Math.max(0, curR - 1);
        if (e.key === 'ArrowDown') nextR = Math.min(rows.length - 1, curR + 1);
        if (e.key === 'ArrowLeft') nextC = Math.max(0, curC - 1);
        if (e.key === 'ArrowRight') nextC = Math.min(visibleCols.length - 1, curC + 1);

        if (e.shiftKey && selection.start.row !== null) {
            setSelection((prev) => ({ ...prev, end: { row: nextR, col: nextC }, isDragging: false }));
        } else {
            setSelection({ start: { row: nextR, col: nextC }, end: { row: nextR, col: nextC }, isDragging: false });
        }

        const container = tableRef?.current;
        if (container) {
            const headerOffset = 42;
            const rowTop = nextR * ROW_HEIGHT;
            const rowBottom = rowTop + ROW_HEIGHT;
            if (rowTop < container.scrollTop) {
                container.scrollTop = rowTop;
            } else if (rowBottom + headerOffset > container.scrollTop + container.clientHeight) {
                container.scrollTop = Math.max(0, rowBottom + headerOffset - container.clientHeight);
            }

            const headerEl = container.querySelectorAll('thead th[data-col]')?.[nextC];
            let colLeft = 44;
            let colWidth = columnWidths[visibleCols[nextC]] || 150;
            if (headerEl) {
                colLeft = headerEl.offsetLeft;
                colWidth = headerEl.offsetWidth;
            } else {
                for (let i = 0; i < nextC; i += 1) {
                    colLeft += columnWidths[visibleCols[i]] || 150;
                }
            }
            const stickyIndexOffset = 44;
            if (colLeft < container.scrollLeft + stickyIndexOffset) {
                container.scrollLeft = Math.max(0, colLeft - stickyIndexOffset);
            } else if (colLeft + colWidth > container.scrollLeft + container.clientWidth) {
                container.scrollLeft = Math.max(0, colLeft + colWidth - container.clientWidth);
            }
        }
    };

    const explicitTableWidth = 44 + visibleCols.reduce((sum, colName) => sum + (columnWidths[colName] || 150), 0);

    return (
        <div
            ref={tableRef}
            tabIndex={0}
            role="grid"
            aria-label="Bảng dữ liệu kết quả sinh viên"
            onScroll={handleScroll}
            onKeyDown={handleTableKeyDown}
            className="flex-1 overflow-auto select-none outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-700"
        >
            <table
                className={`${hasCustomColWidths ? '' : 'min-w-full '}text-left text-sm border-collapse`}
                style={
                    hasCustomColWidths
                        ? { tableLayout: 'fixed', width: explicitTableWidth }
                        : { tableLayout: 'fixed' }
                }
            >
                <thead className="bg-slate-100 text-slate-700 font-bold sticky top-0 z-10 shadow-sm">
                    <tr>
                        <th className="w-11 p-2 border border-slate-300 bg-slate-200 text-center sticky left-0 z-20" style={{ width: 44 }}>#</th>
                        {visibleCols.map((col, cIdx) => {
                            const activeSort = sortRules.length > 0 && sortRules[0].column === col ? sortRules[0].direction : null;
                            const isLastCol = cIdx === visibleCols.length - 1;
                            return (
                                <th
                                    key={col}
                                    data-col={col}
                                    aria-sort={activeSort === 'asc' ? 'ascending' : activeSort === 'desc' ? 'descending' : 'none'}
                                    onClick={() => { if (!justResizedRef.current) onQuickSort(col); }}
                                    style={{ width: columnWidths[col] || 150 }}
                                    className="relative p-2 pr-3 border border-slate-300 group hover:bg-blue-50 transition-colors cursor-pointer"
                                    draggable={resizingCol !== col}
                                    onDragStart={(e) => onDragStart(e, cIdx, col)}
                                    onDragOver={(e) => e.preventDefault()}
                                    onDrop={(e) => onDrop(e, cIdx)}
                                >
                                    <div className="flex items-center justify-between gap-1 w-full overflow-hidden">
                                        <span className="truncate" title={col}>{col}</span>
                                        {activeSort === 'asc' ? (
                                            <ArrowUp size={12} className="text-blue-600 shrink-0" aria-hidden="true" />
                                        ) : activeSort === 'desc' ? (
                                            <ArrowDown size={12} className="text-blue-600 shrink-0" aria-hidden="true" />
                                        ) : (
                                            <ArrowUpDown size={12} className="text-slate-400 opacity-0 group-hover:opacity-100 shrink-0" aria-hidden="true" />
                                        )}
                                    </div>
                                    <div
                                        role="separator"
                                        aria-orientation="vertical"
                                        aria-label={`Điều chỉnh độ rộng cột ${col}`}
                                        onMouseEnter={() => { if (!resizingRef.current) onSetResizingCol(col); }}
                                        onMouseLeave={() => { if (!resizingRef.current) onSetResizingCol(null); }}
                                        onPointerDown={(e) => onStartResizing(e, col)}
                                        onDoubleClick={(e) => { e.stopPropagation(); onAutoFitColumn(col); }}
                                        onClick={(e) => e.stopPropagation()}
                                        style={{ touchAction: 'none' }}
                                        title="Kéo để chỉnh độ rộng cột (nhấp đúp để tự khớp nội dung)"
                                        className={`absolute top-0 ${isLastCol ? 'right-0 w-2.5' : '-right-1.5 w-3'} h-full cursor-col-resize z-20 flex items-center justify-center group/resize`}
                                    >
                                        <span className={`h-full transition-colors ${resizingCol === col ? 'bg-blue-600 w-[3px]' : 'w-0.5 bg-transparent group-hover/resize:bg-blue-400'}`} />
                                    </div>
                                </th>
                            );
                        })}
                    </tr>
                </thead>
                <tbody>
                    {topSpacerHeight > 0 && (
                        <tr aria-hidden="true">
                            <td colSpan={visibleCols.length + 1} style={{ height: topSpacerHeight, padding: 0, border: 0 }} />
                        </tr>
                    )}
                    {visibleRows.map((row, localIdx) => {
                        const rIdx = startIdx + localIdx;
                        return (
                            <tr key={rIdx} style={{ height: ROW_HEIGHT }} className={`hover:bg-slate-50 ${row._isBlank ? 'bg-red-50/40' : ''}`}>
                                <td className="px-2 border border-slate-300 text-center text-xs text-slate-600 bg-slate-50 sticky left-0 z-10 tabular-nums">
                                    {row._isBlank ? 'Không có' : (itemsPerPage === 'all' ? rIdx : (currentPage - 1) * itemsPerPage + rIdx) + 1}
                                </td>
                                {visibleCols.map((col, cIdx) => {
                                    const cellText = formatValue(row[col]);
                                    return (
                                        <td
                                            key={`${rIdx}-${col}`}
                                            title={cellText || undefined}
                                            onClick={() => onCellClick(rIdx, cIdx)}
                                            onMouseDown={(e) => onCellMouseDown(e, rIdx, cIdx)}
                                            onMouseEnter={() => onCellMouseEnter(rIdx, cIdx)}
                                            className={`px-2 border border-slate-300 whitespace-nowrap overflow-hidden text-ellipsis cursor-cell tabular-nums ${isCellSelected(rIdx, cIdx) ? 'bg-blue-600 text-white' : ''}`}
                                        >
                                            {cellText}
                                        </td>
                                    );
                                })}
                            </tr>
                        );
                    })}
                    {bottomSpacerHeight > 0 && (
                        <tr aria-hidden="true">
                            <td colSpan={visibleCols.length + 1} style={{ height: bottomSpacerHeight, padding: 0, border: 0 }} />
                        </tr>
                    )}
                </tbody>
            </table>
        </div>
    );
};
