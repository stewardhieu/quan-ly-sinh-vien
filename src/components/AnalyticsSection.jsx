import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import * as XLSX from 'xlsx';
import {
    PieChart, Pie, Cell, BarChart, Bar, LineChart, Line, AreaChart, Area,
    XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, ResponsiveContainer, Legend, LabelList
} from 'recharts';
import {
    Table as TableIcon, FileSpreadsheet, Check, List, X, Plus, Trash2, ChevronDown,
    GripVertical, ArrowLeft, ArrowRight, BarChart3, ArrowUp, ArrowDown, Split, Pencil,
    Bookmark, BookmarkPlus, Pin, CopyPlus, Maximize2, Minimize2, LayoutGrid, FolderPlus, AlertTriangle
} from 'lucide-react';
import { DEFAULT_KPI_LAYOUT, DEFAULT_CHART_LAYOUT } from '../presetStorage';
import { summarizePreset } from './PresetModals';
import {
    filterRowsByConditions,
    formatConditionLogicSummary,
    inspectConditionMatchGroups,
    buildColumnOptionsWithCounts,
    parseStrictNumber,
    normalizeTextKey,
    stripInvisibleChars,
    isConditionActive,
    NO_VALUE_CONDITIONS
} from '../filterUtils';
import { MultiValueSelectModal } from './QueryModals';
import { QuickExtractModal } from './QuickExtractModal';
import { useDialogFocus } from './DialogShell';

export const KPI_LAYOUT_GRID_COLS = {
    2: 'grid-cols-1 sm:grid-cols-2',
    3: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3',
    4: 'grid-cols-2 md:grid-cols-3 lg:grid-cols-4',
    6: 'grid-cols-2 md:grid-cols-3 lg:grid-cols-6'
};

export const getKpiSpanClass = (span, columns) => {
    const numericSpan = Number(span) || 1;
    const numericCols = Number(columns) || 6;
    if (numericCols === 2) return numericSpan >= 2 ? 'sm:col-span-2' : '';
    if (numericCols === 3) {
        if (numericSpan >= 3) return 'sm:col-span-2 lg:col-span-3';
        if (numericSpan === 2) return 'sm:col-span-2';
        return '';
    }
    if (numericSpan >= 3) return 'col-span-2 md:col-span-3';
    if (numericSpan === 2) return 'col-span-2';
    return '';
};

export const CHART_LAYOUT_GRID_COLS = {
    1: 'grid-cols-1',
    2: 'grid-cols-1 lg:grid-cols-2',
    3: 'grid-cols-1 lg:grid-cols-2 xl:grid-cols-3'
};

export const getChartSpanClass = (span, columns) => {
    if ((Number(span) || 1) >= 2 && (Number(columns) || 2) >= 2) {
        return 'lg:col-span-2';
    }
    return '';
};

export const normalizeKpiLayout = (layout, items = []) => {
    const columns = [2, 3, 4, 6].includes(Number(layout?.columns)) ? Number(layout.columns) : DEFAULT_KPI_LAYOUT.columns;
    const density = ['compact', 'normal', 'large'].includes(layout?.density) ? layout.density : DEFAULT_KPI_LAYOUT.density;
    const rawSections = Array.isArray(layout?.sections)
        ? layout.sections.map((s) => String(s || '').trim()).filter(Boolean)
        : [...DEFAULT_KPI_LAYOUT.sections];
    const seen = new Set();
    const sections = [];
    for (const s of rawSections) {
        if (!seen.has(s)) { seen.add(s); sections.push(s); }
    }
    for (const item of items || []) {
        const sec = String(item?.section || '').trim();
        if (sec && !seen.has(sec)) { seen.add(sec); sections.push(sec); }
    }
    if (sections.length === 0) sections.push('Tổng quan');
    const collapsed = {};
    if (layout?.collapsed && typeof layout.collapsed === 'object') {
        for (const [k, v] of Object.entries(layout.collapsed)) {
            if (v) collapsed[k] = true;
        }
    }
    return { columns, density, sections, collapsed };
};

export const normalizeChartLayout = (layout, items = []) => {
    const columns = [1, 2, 3].includes(Number(layout?.columns)) ? Number(layout.columns) : DEFAULT_CHART_LAYOUT.columns;
    const height = ['compact', 'normal', 'tall'].includes(layout?.height) ? layout.height : DEFAULT_CHART_LAYOUT.height;
    const rawSections = Array.isArray(layout?.sections)
        ? layout.sections.map((s) => String(s || '').trim()).filter(Boolean)
        : [...DEFAULT_CHART_LAYOUT.sections];
    const seen = new Set();
    const sections = [];
    for (const s of rawSections) {
        if (!seen.has(s)) { seen.add(s); sections.push(s); }
    }
    for (const item of items || []) {
        const sec = String(item?.section || '').trim();
        if (sec && !seen.has(sec)) { seen.add(sec); sections.push(sec); }
    }
    if (sections.length === 0) sections.push('Phân tích chung');
    const collapsed = {};
    if (layout?.collapsed && typeof layout.collapsed === 'object') {
        for (const [k, v] of Object.entries(layout.collapsed)) {
            if (v) collapsed[k] = true;
        }
    }
    return { columns, height, sections, collapsed };
};

const CustomChartTooltip = ({ active, payload, label, grandTotal, canExtract = false }) => {
    if (!active || !payload || !payload.length) return null;

    const rowPayload = payload[0]?.payload;
    const total = typeof rowPayload?._total === 'number'
        ? rowPayload._total
        : payload.reduce((sum, entry) => sum + (Number(entry.value) || 0), 0);

    const activeItems = payload.length > 1
        ? payload.filter((entry) => Number(entry.value) > 0)
        : payload;
    const displayItems = activeItems.length > 0 ? activeItems : payload;

    return (
        <div className="bg-white/95 backdrop-blur-sm p-3 rounded-lg shadow-xl border border-slate-200 text-xs max-w-xs z-50">
            <div className="font-bold text-blue-900 border-b border-slate-100 pb-1.5 mb-1.5 flex justify-between items-center gap-4">
                <span className="truncate">{label || payload[0]?.name}</span>
                <span className="bg-blue-100 text-blue-900 px-1.5 py-0.5 rounded font-extrabold whitespace-nowrap tabular-nums">
                    Tổng: {total.toLocaleString('vi-VN')}
                </span>
            </div>
            <div className="space-y-1 max-h-48 overflow-y-auto">
                {displayItems.map((entry, idx) => {
                    const val = Number(entry.value) || 0;
                    const pct = total > 0 ? ((val / total) * 100).toFixed(1) : '0.0';
                    return (
                        <div key={idx} className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-1.5 min-w-0">
                                <span
                                    className="w-2.5 h-2.5 rounded-sm shrink-0"
                                    style={{ backgroundColor: entry.color || entry.fill || '#003366' }}
                                />
                                <span className="text-slate-700 truncate">{entry.name}:</span>
                            </div>
                            <div className="font-bold text-slate-900 whitespace-nowrap tabular-nums">
                                {val.toLocaleString('vi-VN')}
                                {payload.length > 1 && (
                                    <span className="text-[10px] font-normal text-slate-500 ml-1">({pct}%)</span>
                                )}
                            </div>
                        </div>
                    );
                })}
            </div>
            {payload.length > 1 && (
                <div className="mt-2 pt-1.5 border-t border-slate-200 flex justify-between items-center font-bold text-blue-900 tabular-nums">
                    <span>Tổng cộng (Sum):</span>
                    <span>
                        {total.toLocaleString('vi-VN')}
                        {grandTotal > 0 && (
                            <span className="text-[10px] font-normal text-slate-600 ml-1">
                                ({((total / grandTotal) * 100).toFixed(1)}%)
                            </span>
                        )}
                    </span>
                </div>
            )}
            {canExtract && (
                <div className="mt-1.5 pt-1 border-t border-slate-100 text-[10px] font-medium text-blue-700">
                    Nhấp vào cột / mảng màu để bốc nhanh danh sách SV
                </div>
            )}
        </div>
    );
};

const CHART_HEIGHT_CLASSES = {
    compact: 'h-[270px]',
    normal: 'h-[350px]',
    tall: 'h-[460px]'
};

const ChartCard = ({
    config,
    data,
    onDelete,
    onUpdate,
    onSaveChart,
    onDuplicate,
    onFullscreen,
    onExtractData,
    onMovePrev,
    onMoveNext,
    isFullscreenModal = false,
    onCloseFullscreen,
    heightPreset = 'normal',
    gridColumns = 2,
    sections = [],
    isDragging = false,
    isDragOver = false,
    onDragStart,
    onDragOver,
    onDragLeave,
    onDrop,
    onDragEnd
}) => {
    const type = config.type || 'bar';
    const xAxis = config.x || '';
    const segmentBy = config.segmentBy || '';
    const showTotal = config.showTotal !== false;
    const sortBy = config.sortBy || 'name_asc';
    const limit = config.limit || 20;
    const title = config.title || '';
    const cardSpan = Number(config.span) || 1;
    const [displayMode, setDisplayMode] = useState('chart');
    const [isDragArmed, setIsDragArmed] = useState(false);
    const segmentClickedRef = useRef(false);

    const columns = Object.keys(data[0] || {}).filter((c) => c !== '_isBlank');

    const updateConfig = (key, value) => {
        onUpdate({ [key]: value });
    };

    const processed = useMemo(() => {
        const validData = data.filter((d) => !d._isBlank);
        const buildCanonicalResolver = (colName) => {
            const countsByKey = new Map();
            for (const row of validData) {
                const clean = stripInvisibleChars(row[colName]).normalize('NFC').trim().replace(/\s+/g, ' ');
                if (!clean) continue;
                const key = normalizeTextKey(clean);
                let entry = countsByKey.get(key);
                if (!entry) {
                    entry = new Map();
                    countsByKey.set(key, entry);
                }
                entry.set(clean, (entry.get(clean) || 0) + 1);
            }
            const canonical = new Map();
            for (const [key, variants] of countsByKey.entries()) {
                let bestLabel = '';
                let bestCount = -1;
                for (const [label, count] of variants.entries()) {
                    if (count > bestCount) {
                        bestCount = count;
                        bestLabel = label;
                    }
                }
                canonical.set(key, bestLabel);
            }
            return (rawVal) => {
                const clean = stripInvisibleChars(rawVal).normalize('NFC').trim().replace(/\s+/g, ' ');
                if (!clean) return 'N/A';
                return canonical.get(normalizeTextKey(clean)) || clean;
            };
        };

        const resolveX = buildCanonicalResolver(xAxis);
        const resolveSeg = segmentBy ? buildCanonicalResolver(segmentBy) : null;
        const segments = segmentBy
            ? [...new Set(validData.map((r) => resolveSeg(r[segmentBy])))].sort((a, b) =>
                String(a).localeCompare(String(b), 'vi', { numeric: true })
            )
            : ['count'];
        const segmentTotals = {};
        segments.forEach((seg) => { segmentTotals[seg] = 0; });

        const rowsByX = new Map();
        const rowsBySeg = new Map();
        const rowsByCell = new Map();
        const xHasNonEmpty = new Map();
        const segHasNonEmpty = new Map();

        const grouped = validData.reduce((acc, row) => {
            const rawXClean = stripInvisibleChars(row[xAxis]).normalize('NFC').trim();
            const xVal = resolveX(row[xAxis]);
            if (rawXClean) xHasNonEmpty.set(xVal, true);

            if (!acc[xVal]) {
                acc[xVal] = { name: xVal, _total: 0 };
                segments.forEach((seg) => { acc[xVal][seg] = 0; });
            }
            if (!rowsByX.has(xVal)) rowsByX.set(xVal, []);
            rowsByX.get(xVal).push(row);

            const segKey = segmentBy ? resolveSeg(row[segmentBy]) : 'count';
            if (segmentBy) {
                const rawSegClean = stripInvisibleChars(row[segmentBy]).normalize('NFC').trim();
                if (rawSegClean) segHasNonEmpty.set(segKey, true);
                if (!rowsBySeg.has(segKey)) rowsBySeg.set(segKey, []);
                rowsBySeg.get(segKey).push(row);
                const cellKey = `${xVal}\0${segKey}`;
                if (!rowsByCell.has(cellKey)) rowsByCell.set(cellKey, []);
                rowsByCell.get(cellKey).push(row);
            }

            acc[xVal][segKey] += 1;
            acc[xVal]._total += 1;
            segmentTotals[segKey] = (segmentTotals[segKey] || 0) + 1;
            return acc;
        }, {});

        const compareNaturalName = (a, b) =>
            String(a.name).localeCompare(String(b.name), 'vi', { numeric: true, sensitivity: 'base' });

        const applySort = (arr) => {
            const copy = [...arr];
            copy.sort((a, b) => {
                if (sortBy === 'name_asc') return compareNaturalName(a, b);
                if (sortBy === 'name_desc') return compareNaturalName(b, a);
                if (sortBy === 'total_asc') return a._total - b._total;
                return b._total - a._total;
            });
            return copy;
        };

        const allGroups = Object.values(grouped);
        const allSortedData = applySort(allGroups);

        const limitedBase = limit === 'all'
            ? allGroups
            : [...allGroups].sort((a, b) => b._total - a._total).slice(0, Number(limit) || 20);
        const displayData = applySort(limitedBase);

        return {
            data: displayData,
            allSortedData,
            totalGroupsCount: allGroups.length,
            keys: segments,
            segmentTotals,
            grandTotal: validData.length,
            validData,
            rowsByX,
            rowsBySeg,
            rowsByCell,
            xHasNonEmpty,
            segHasNonEmpty
        };
    }, [data, xAxis, segmentBy, sortBy, limit]);

    const getXBreakdown = (xVal) => {
        if (!segmentBy || xVal === null || xVal === undefined) return [];
        return processed.keys
            .map((seg) => {
                const rows = processed.rowsByCell.get(`${xVal}\0${seg}`) || [];
                return { label: seg, count: rows.length, rows };
            })
            .filter((item) => item.count > 0)
            .sort((a, b) => b.count - a.count);
    };

    const openExtract = ({ scope, xValue = null, segmentValue = null }) => {
        if (!onExtractData) return;
        const xRows = xValue !== null && xValue !== undefined ? (processed.rowsByX.get(xValue) || []) : [];
        const xBreakdown = getXBreakdown(xValue);
        const effectiveSeg = segmentValue !== null && segmentValue !== undefined
            ? segmentValue
            : (xBreakdown[0]?.label ?? null);
        const cellRows = (xValue !== null && xValue !== undefined && effectiveSeg !== null)
            ? (processed.rowsByCell.get(`${xValue}\0${effectiveSeg}`) || [])
            : [];
        const segRows = effectiveSeg !== null ? (processed.rowsBySeg.get(effectiveSeg) || []) : [];

        const targetRows = scope === 'cell'
            ? cellRows
            : scope === 'x'
                ? xRows
                : scope === 'segment'
                    ? segRows
                    : processed.validData;
        if (!targetRows || targetRows.length === 0) return;

        const segmentByMap = {};
        for (const [k, v] of processed.rowsBySeg.entries()) {
            segmentByMap[k] = v;
        }

        const makeFilterRule = (col, val, hasNonEmptyMap) => {
            const isEmptyGroup = val === 'N/A' && !hasNonEmptyMap.get(val);
            return {
                id: Date.now() + Math.floor(Math.random() * 10000),
                column: col,
                condition: isEmptyGroup ? 'is_empty' : 'equals',
                value: isEmptyGroup ? '' : String(val),
                operator: 'AND'
            };
        };

        onExtractData({
            sourceTitle: title || `Biểu đồ: ${xAxis || 'Dữ liệu'}${segmentBy ? ' × ' + segmentBy : ''}`,
            sourceType: 'chart',
            xAxis,
            xValue,
            segmentBy: segmentBy || '',
            segmentValue: effectiveSeg,
            initialScope: scope,
            rowsByScope: {
                cell: cellRows,
                x: xRows,
                segment: segRows,
                segmentByMap,
                all: processed.validData
            },
            xBreakdown,
            buildFilterRules: (chosenScope, chosenSeg) => {
                const rules = [];
                if ((chosenScope === 'cell' || chosenScope === 'x') && xAxis && xValue !== null && xValue !== undefined) {
                    rules.push(makeFilterRule(xAxis, xValue, processed.xHasNonEmpty));
                }
                if ((chosenScope === 'cell' || chosenScope === 'segment') && segmentBy && chosenSeg !== null && chosenSeg !== undefined) {
                    rules.push(makeFilterRule(segmentBy, chosenSeg, processed.segHasNonEmpty));
                }
                return rules;
            }
        });
    };

    const COLORS = ['#003366', '#FF8042', '#00C49F', '#FFBB28', '#FF4444', '#8884d8', '#82ca9d'];

    const renderTotalLabel = (props) => {
        const { x, y, width, value } = props;
        if (value === undefined || value === null || Number(value) <= 0) return null;
        const centerX = (Number(x) || 0) + (Number(width) || 0) / 2;
        const topY = (Number(y) || 0) - 5;
        return (
            <text
                x={centerX}
                y={topY}
                fill="#1e3a8a"
                textAnchor="middle"
                dominantBaseline="auto"
                fontSize={10}
                fontWeight="700"
            >
                {Number(value).toLocaleString('vi-VN')}
            </text>
        );
    };

    const renderHorizontalTotalLabel = (props) => {
        const { x, y, width, height, value } = props;
        if (value === undefined || value === null || Number(value) <= 0) return null;
        const rightX = (Number(x) || 0) + (Number(width) || 0) + 5;
        const centerY = (Number(y) || 0) + (Number(height) || 0) / 2;
        return (
            <text
                x={rightX}
                y={centerY}
                fill="#1e3a8a"
                textAnchor="start"
                dominantBaseline="central"
                fontSize={10}
                fontWeight="700"
            >
                {Number(value).toLocaleString('vi-VN')}
            </text>
        );
    };

    const handleExportChartExcel = () => {
        if (!processed.allSortedData.length) {
            alert('Không có dữ liệu để xuất!');
            return;
        }
        const xColHeader = xAxis || 'Nhóm';
        const rows = processed.allSortedData.map((row) => {
            const out = { [xColHeader]: row.name };
            if (!segmentBy) {
                out['Số lượng'] = row.count || 0;
                out['Tỷ lệ (%)'] = processed.grandTotal > 0
                    ? Number((((row.count || 0) / processed.grandTotal) * 100).toFixed(1))
                    : 0;
            } else {
                processed.keys.forEach((seg) => {
                    out[seg] = row[seg] || 0;
                });
                out['Tổng cộng'] = row._total || 0;
            }
            return out;
        });

        const totalRow = { [xColHeader]: 'Tổng cộng (Sum)' };
        if (!segmentBy) {
            totalRow['Số lượng'] = processed.grandTotal;
            totalRow['Tỷ lệ (%)'] = 100;
        } else {
            processed.keys.forEach((seg) => {
                totalRow[seg] = processed.segmentTotals[seg] || 0;
            });
            totalRow['Tổng cộng'] = processed.grandTotal;
        }
        rows.push(totalRow);

        const ws = XLSX.utils.json_to_sheet(rows);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'ThongKe');
        const safeName = (title || `ThongKe_${xColHeader}`).replace(/[\\/:*?"<>|]/g, '_');
        XLSX.writeFile(wb, `${safeName}.xlsx`);
    };

    const renderTableView = () => (
        <div className="h-full flex flex-col border border-slate-200 rounded-lg overflow-hidden">
            <div className="flex-1 overflow-auto">
                <table className="min-w-full text-left text-xs border-collapse">
                    <thead className="bg-slate-100 text-slate-700 font-bold sticky top-0 z-10">
                        <tr>
                            <th className="p-2 border-b border-r border-slate-200 sticky left-0 bg-slate-100 z-20 min-w-[130px]">
                                {xAxis || 'Nhóm'}
                            </th>
                            {!segmentBy ? (
                                <>
                                    <th className="p-2 border-b border-r border-slate-200 text-right">Số lượng</th>
                                    <th className="p-2 border-b border-slate-200 text-right">Tỷ lệ %</th>
                                </>
                            ) : (
                                <>
                                    {processed.keys.map((seg) => (
                                        <th key={seg} className="p-2 border-b border-r border-slate-200 text-right whitespace-nowrap max-w-[140px] truncate" title={seg}>
                                            {seg}
                                        </th>
                                    ))}
                                    <th className="p-2 border-b border-slate-200 text-right bg-blue-50 text-blue-900 whitespace-nowrap">
                                        Tổng
                                    </th>
                                </>
                            )}
                        </tr>
                    </thead>
                    <tbody>
                        {processed.data.map((row) => (
                            <tr key={row.name} className="hover:bg-slate-50 border-b border-slate-100">
                                <td
                                    onClick={() => openExtract({ scope: 'x', xValue: row.name })}
                                    title={onExtractData ? `Nhấp để bốc nhanh ${row._total.toLocaleString('vi-VN')} SV của "${row.name}"` : undefined}
                                    className={`p-2 border-r border-slate-200 font-medium text-slate-800 sticky left-0 bg-white ${onExtractData ? 'cursor-pointer hover:text-blue-800 hover:bg-blue-50/70' : ''}`}
                                >
                                    {row.name}
                                </td>
                                {!segmentBy ? (
                                    <>
                                        <td
                                            onClick={() => (row.count || 0) > 0 && openExtract({ scope: 'x', xValue: row.name })}
                                            title={onExtractData && (row.count || 0) > 0 ? `Nhấp để bốc nhanh ${(row.count || 0).toLocaleString('vi-VN')} SV` : undefined}
                                            className={`p-2 border-r border-slate-200 text-right font-semibold text-blue-900 tabular-nums ${onExtractData && (row.count || 0) > 0 ? 'cursor-pointer hover:bg-blue-100/70 hover:underline underline-offset-2' : ''}`}
                                        >
                                            {(row.count || 0).toLocaleString('vi-VN')}
                                        </td>
                                        <td className="p-2 text-right text-slate-600 tabular-nums">
                                            {processed.grandTotal > 0 ? (((row.count || 0) / processed.grandTotal) * 100).toFixed(1) : '0.0'}%
                                        </td>
                                    </>
                                ) : (
                                    <>
                                        {processed.keys.map((seg) => {
                                            const cellCount = row[seg] || 0;
                                            const clickable = Boolean(onExtractData) && cellCount > 0;
                                            return (
                                                <td
                                                    key={seg}
                                                    onClick={() => clickable && openExtract({ scope: 'cell', xValue: row.name, segmentValue: seg })}
                                                    title={clickable ? `Nhấp để bốc nhanh ${cellCount.toLocaleString('vi-VN')} SV (${row.name} × ${seg})` : undefined}
                                                    className={`p-2 border-r border-slate-200 text-right text-slate-700 tabular-nums ${clickable ? 'cursor-pointer hover:bg-blue-100/70 hover:text-blue-900 hover:font-semibold hover:underline underline-offset-2' : ''}`}
                                                >
                                                    {cellCount > 0 ? cellCount.toLocaleString('vi-VN') : <span className="text-slate-400">0</span>}
                                                </td>
                                            );
                                        })}
                                        <td
                                            onClick={() => (row._total || 0) > 0 && openExtract({ scope: 'x', xValue: row.name })}
                                            title={onExtractData && (row._total || 0) > 0 ? `Nhấp để bốc nhanh cả hàng "${row.name}" (${(row._total || 0).toLocaleString('vi-VN')} SV)` : undefined}
                                            className={`p-2 text-right font-bold text-blue-900 bg-blue-50/50 tabular-nums ${onExtractData && (row._total || 0) > 0 ? 'cursor-pointer hover:bg-blue-100 hover:underline underline-offset-2' : ''}`}
                                        >
                                            {(row._total || 0).toLocaleString('vi-VN')}
                                        </td>
                                    </>
                                )}
                            </tr>
                        ))}
                    </tbody>
                    <tfoot className="bg-slate-100 font-bold text-blue-900 sticky bottom-0 z-10 border-t border-slate-300">
                        <tr>
                            <td className="p-2 border-r border-slate-200 sticky left-0 bg-slate-100">Tổng cộng (Sum)</td>
                            {!segmentBy ? (
                                <>
                                    <td
                                        onClick={() => processed.grandTotal > 0 && openExtract({ scope: 'all' })}
                                        title={onExtractData ? 'Nhấp để bốc nhanh toàn bộ danh sách' : undefined}
                                        className={`p-2 border-r border-slate-200 text-right tabular-nums ${onExtractData ? 'cursor-pointer hover:bg-blue-200/70 hover:underline' : ''}`}
                                    >
                                        {processed.grandTotal.toLocaleString('vi-VN')}
                                    </td>
                                    <td className="p-2 text-right tabular-nums">100%</td>
                                </>
                            ) : (
                                <>
                                    {processed.keys.map((seg) => {
                                        const segTotal = processed.segmentTotals[seg] || 0;
                                        const clickable = Boolean(onExtractData) && segTotal > 0;
                                        return (
                                            <td
                                                key={seg}
                                                onClick={() => clickable && openExtract({ scope: 'segment', segmentValue: seg })}
                                                title={clickable ? `Nhấp để bốc nhanh toàn bộ nhánh "${seg}" (${segTotal.toLocaleString('vi-VN')} SV)` : undefined}
                                                className={`p-2 border-r border-slate-200 text-right tabular-nums ${clickable ? 'cursor-pointer hover:bg-blue-200/70 hover:underline' : ''}`}
                                            >
                                                {segTotal.toLocaleString('vi-VN')}
                                            </td>
                                        );
                                    })}
                                    <td
                                        onClick={() => processed.grandTotal > 0 && openExtract({ scope: 'all' })}
                                        title={onExtractData ? 'Nhấp để bốc nhanh toàn bộ danh sách' : undefined}
                                        className={`p-2 text-right bg-blue-100 tabular-nums ${onExtractData ? 'cursor-pointer hover:bg-blue-200 hover:underline' : ''}`}
                                    >
                                        {processed.grandTotal.toLocaleString('vi-VN')}
                                    </td>
                                </>
                            )}
                        </tr>
                    </tfoot>
                </table>
            </div>
            {onExtractData && (
                <div className="px-3 py-1 bg-blue-50/70 border-t border-blue-100 text-[11px] text-blue-800 flex justify-between items-center gap-2">
                    <span>Nhấp trực tiếp vào bất kỳ con số hoặc tên nhóm nào để bốc nhanh danh sách SV.</span>
                    {processed.totalGroupsCount > processed.data.length && (
                        <button onClick={() => updateConfig('limit', 'all')} className="font-bold underline hover:text-blue-950 shrink-0 tabular-nums">
                            Hiện tất cả ({processed.totalGroupsCount})
                        </button>
                    )}
                </div>
            )}
            {!onExtractData && processed.totalGroupsCount > processed.data.length && (
                <div className="px-3 py-1 bg-amber-50 border-t border-amber-200 text-[11px] text-amber-900 flex justify-between items-center">
                    <span className="tabular-nums">Đang hiển thị {processed.data.length}/{processed.totalGroupsCount} nhóm</span>
                    <button onClick={() => updateConfig('limit', 'all')} className="font-bold underline hover:text-amber-950">
                        Hiện tất cả
                    </button>
                </div>
            )}
        </div>
    );

    const renderContent = () => {
        if (displayMode === 'table') return renderTableView();

        const Cmp = { bar: BarChart, bar_horizontal: BarChart, line: LineChart, area: AreaChart, pie: PieChart }[type] || BarChart;

        const handleChartSlotClick = (state) => {
            if (!onExtractData || segmentClickedRef.current) return;
            const xVal = state?.activeLabel;
            if (xVal === undefined || xVal === null) return;
            if (segmentBy) {
                const breakdown = getXBreakdown(xVal);
                if (breakdown.length === 1) {
                    openExtract({ scope: 'cell', xValue: xVal, segmentValue: breakdown[0].label });
                } else {
                    openExtract({ scope: 'x', xValue: xVal, segmentValue: breakdown[0]?.label ?? null });
                }
            } else {
                openExtract({ scope: 'x', xValue: xVal });
            }
        };

        const handleSegmentClick = (segKey, xVal) => {
            if (!onExtractData || xVal === undefined || xVal === null) return;
            segmentClickedRef.current = true;
            setTimeout(() => { segmentClickedRef.current = false; }, 0);
            if (segmentBy && segKey !== 'count') {
                openExtract({ scope: 'cell', xValue: xVal, segmentValue: segKey });
            } else {
                openExtract({ scope: 'x', xValue: xVal });
            }
        };

        const handleLegendClick = (entry) => {
            if (!onExtractData || !entry) return;
            if (type === 'pie') {
                const xVal = entry.value;
                if (xVal !== undefined && xVal !== null) openExtract({ scope: 'x', xValue: xVal });
                return;
            }
            if (segmentBy && entry.dataKey && entry.dataKey !== 'count') {
                openExtract({ scope: 'segment', segmentValue: entry.dataKey });
            }
        };

        if (type === 'pie') {
            return (
                <ResponsiveContainer width="100%" height="100%">
                    <PieChart margin={{ top: 8, right: 16, left: 16, bottom: 8 }}>
                        <Pie
                            data={processed.data}
                            dataKey="_total"
                            nameKey="name"
                            cx="50%"
                            cy="50%"
                            outerRadius={isFullscreenModal ? '68%' : '58%'}
                            labelLine={{ strokeWidth: 1 }}
                            label={({ value, percent }) => percent >= 0.03 ? `${Number(value).toLocaleString('vi-VN')} (${(percent * 100).toFixed(1)}%)` : ''}
                            onClick={(sliceData) => {
                                const xVal = sliceData?.name ?? sliceData?.payload?.name;
                                if (xVal !== undefined && xVal !== null) openExtract({ scope: 'x', xValue: xVal });
                            }}
                            style={{ cursor: onExtractData ? 'pointer' : 'default' }}
                        >
                            {processed.data.map((e, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                        </Pie>
                        <RechartsTooltip content={<CustomChartTooltip grandTotal={processed.grandTotal} canExtract={Boolean(onExtractData)} />} />
                        <Legend
                            onClick={handleLegendClick}
                            wrapperStyle={{ maxHeight: 72, overflowY: 'auto', fontSize: 11, cursor: onExtractData ? 'pointer' : 'default' }}
                        />
                    </PieChart>
                </ResponsiveContainer>
            );
        }

        if (type === 'bar_horizontal') {
            const needsInnerScroll = !isFullscreenModal && processed.data.length > 10;
            const innerHeight = Math.max(280, processed.data.length * 32 + 64);
            const chartEl = (
                <ResponsiveContainer width="100%" height={needsInnerScroll ? innerHeight : '100%'}>
                    <BarChart
                        data={processed.data}
                        layout="vertical"
                        margin={{ top: 10, right: 58, left: 8, bottom: 8 }}
                        onClick={handleChartSlotClick}
                        style={{ cursor: onExtractData ? 'pointer' : 'default' }}
                    >
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis type="number" tick={{ fontSize: 11 }} />
                        <YAxis
                            type="category"
                            dataKey="name"
                            width={140}
                            tick={{ fontSize: 11 }}
                            interval={0}
                            tickFormatter={(val) => {
                                const s = String(val || '');
                                return s.length > 22 ? `${s.slice(0, 21)}…` : s;
                            }}
                        />
                        <RechartsTooltip content={<CustomChartTooltip grandTotal={processed.grandTotal} canExtract={Boolean(onExtractData)} />} />
                        <Legend
                            onClick={handleLegendClick}
                            wrapperStyle={{ maxHeight: 68, overflowY: 'auto', fontSize: 11, paddingTop: 4, cursor: onExtractData && segmentBy ? 'pointer' : 'default' }}
                            formatter={(value, entry) => {
                                if (!segmentBy) return value;
                                const segTotal = processed.segmentTotals[entry.dataKey];
                                return segTotal !== undefined ? `${value} (${segTotal.toLocaleString('vi-VN')})` : value;
                            }}
                        />
                        {processed.keys.map((key, idx) => {
                            const color = COLORS[idx % COLORS.length];
                            const isLastSegment = idx === processed.keys.length - 1;
                            const totalLabel = showTotal && isLastSegment ? (
                                <LabelList dataKey="_total" content={renderHorizontalTotalLabel} />
                            ) : null;
                            return (
                                <Bar
                                    key={key}
                                    dataKey={key}
                                    fill={color}
                                    stroke={color}
                                    stackId={segmentBy ? 'a' : undefined}
                                    name={key === 'count' ? 'Số lượng' : key}
                                    isAnimationActive={false}
                                    cursor={onExtractData ? 'pointer' : 'default'}
                                    onClick={(barData) => handleSegmentClick(key, barData?.payload?.name ?? barData?.name)}
                                >
                                    {totalLabel}
                                </Bar>
                            );
                        })}
                    </BarChart>
                </ResponsiveContainer>
            );
            return needsInnerScroll ? (
                <div className="h-full overflow-y-auto pr-1">{chartEl}</div>
            ) : chartEl;
        }

        const xAxisInterval = processed.data.length > 14 ? 'preserveStartEnd' : 0;

        return (
            <ResponsiveContainer width="100%" height="100%">
                <Cmp
                    data={processed.data}
                    margin={{ top: 28, right: 18, left: 6, bottom: 8 }}
                    onClick={handleChartSlotClick}
                    style={{ cursor: onExtractData ? 'pointer' : 'default' }}
                >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis
                        dataKey="name"
                        height={76}
                        tick={{ fontSize: 11 }}
                        interval={xAxisInterval}
                        minTickGap={4}
                        angle={-30}
                        textAnchor="end"
                        tickFormatter={(val) => {
                            const s = String(val || '');
                            return s.length > 18 ? `${s.slice(0, 17)}…` : s;
                        }}
                    />
                    <YAxis width={54} tick={{ fontSize: 11 }} />
                    <RechartsTooltip content={<CustomChartTooltip grandTotal={processed.grandTotal} canExtract={Boolean(onExtractData)} />} />
                    <Legend
                        onClick={handleLegendClick}
                        wrapperStyle={{ maxHeight: 72, overflowY: 'auto', fontSize: 11, paddingTop: 4, cursor: onExtractData && segmentBy ? 'pointer' : 'default' }}
                        formatter={(value, entry) => {
                            if (!segmentBy) return value;
                            const segTotal = processed.segmentTotals[entry.dataKey];
                            return segTotal !== undefined ? `${value} (${segTotal.toLocaleString('vi-VN')})` : value;
                        }}
                    />
                    {processed.keys.map((key, idx) => {
                        const color = COLORS[idx % COLORS.length];
                        const isLastSegment = idx === processed.keys.length - 1;
                        const props = {
                            key,
                            dataKey: key,
                            fill: color,
                            stroke: color,
                            stackId: segmentBy ? 'a' : undefined,
                            name: key === 'count' ? 'Số lượng' : key,
                            isAnimationActive: false
                        };
                        const totalLabel = showTotal && isLastSegment ? (
                            <LabelList dataKey="_total" content={renderTotalLabel} />
                        ) : null;

                        if (type === 'bar') {
                            return (
                                <Bar
                                    {...props}
                                    cursor={onExtractData ? 'pointer' : 'default'}
                                    onClick={(barData) => handleSegmentClick(key, barData?.payload?.name ?? barData?.name)}
                                >
                                    {totalLabel}
                                </Bar>
                            );
                        }
                        const dotAction = onExtractData
                            ? {
                                r: 5,
                                cursor: 'pointer',
                                onClick: (_e, dotPayload) => handleSegmentClick(key, dotPayload?.payload?.name)
                            }
                            : undefined;
                        if (type === 'line') return <Line type="monotone" {...props} strokeWidth={2} activeDot={dotAction}>{!segmentBy && totalLabel}</Line>;
                        if (type === 'area') return <Area type="monotone" {...props} activeDot={dotAction}>{totalLabel}</Area>;
                        return (
                            <Bar
                                {...props}
                                cursor={onExtractData ? 'pointer' : 'default'}
                                onClick={(barData) => handleSegmentClick(key, barData?.payload?.name ?? barData?.name)}
                            >
                                {totalLabel}
                            </Bar>
                        );
                    })}
                </Cmp>
            </ResponsiveContainer>
        );
    };

    const canvasHeightClass = isFullscreenModal
        ? 'flex-1 min-h-[300px]'
        : (CHART_HEIGHT_CLASSES[heightPreset] || CHART_HEIGHT_CLASSES.normal);
    const spanClass = isFullscreenModal ? '' : getChartSpanClass(cardSpan, gridColumns);

    return (
        <div
            draggable={!isFullscreenModal && Boolean(onDragStart) && (isDragArmed || isDragging)}
            onDragStart={onDragStart}
            onDragOver={onDragOver}
            onDragLeave={onDragLeave}
            onDrop={onDrop}
            onDragEnd={() => {
                setIsDragArmed(false);
                if (onDragEnd) onDragEnd();
            }}
            className={`${spanClass} bg-white p-4 rounded-xl shadow-sm border border-slate-200 ${isFullscreenModal ? 'h-full' : ''} flex flex-col transition-all ${isDragging ? 'opacity-40 scale-[0.98]' : ''} ${isDragOver ? 'ring-2 ring-blue-500 border-dashed bg-blue-50/20' : ''}`}
        >
            <div className="flex flex-wrap items-center justify-between gap-1.5 mb-2">
                <div className="flex items-center gap-1 flex-1 min-w-[150px]">
                    {!isFullscreenModal && onDragStart && (
                        <span
                            role="button"
                            tabIndex={0}
                            aria-label="Kéo để sắp xếp biểu đồ"
                            onMouseEnter={() => setIsDragArmed(true)}
                            onMouseLeave={() => { if (!isDragging) setIsDragArmed(false); }}
                            onMouseDown={() => setIsDragArmed(true)}
                            onMouseUp={() => setIsDragArmed(false)}
                            className="min-w-[24px] min-h-[24px] flex items-center justify-center text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded cursor-grab active:cursor-grabbing shrink-0 select-none"
                            title="Kéo thả để sắp xếp lại vị trí hoặc kéo sang ngăn khác"
                        >
                            <GripVertical size={15} aria-hidden="true" />
                        </span>
                    )}
                    <input
                        type="text"
                        aria-label="Tên biểu đồ"
                        value={title}
                        onChange={(e) => updateConfig('title', e.target.value)}
                        placeholder={`Biểu đồ: ${xAxis || 'Chưa chọn'}${segmentBy ? ' × ' + segmentBy : ''} (nhấn để đặt tên)`}
                        className="flex-1 min-w-0 text-xs font-bold text-blue-900 placeholder:text-slate-500 placeholder:font-normal bg-transparent border border-transparent hover:border-slate-200 focus:border-blue-500 focus:bg-slate-50 rounded px-2 py-1 outline-none truncate transition-colors"
                    />
                </div>
                <div className="flex items-center gap-1 shrink-0">
                    <button
                        type="button"
                        onClick={() => openExtract({ scope: 'all' })}
                        disabled={!onExtractData || processed.grandTotal === 0}
                        title={onExtractData ? 'Nhấp để bốc nhanh toàn bộ danh sách sinh viên của biểu đồ này' : undefined}
                        className={`text-[11px] font-bold text-blue-900 bg-blue-50 px-2 py-0.5 rounded whitespace-nowrap tabular-nums transition-colors ${onExtractData && processed.grandTotal > 0 ? 'hover:bg-blue-100 cursor-pointer' : ''}`}
                    >
                        Tổng: {processed.grandTotal.toLocaleString('vi-VN')}
                    </button>
                    {!isFullscreenModal && (onMovePrev || onMoveNext) && (
                        <div className="flex items-center">
                            <button
                                type="button"
                                disabled={!onMovePrev}
                                onClick={onMovePrev}
                                aria-label="Di chuyển biểu đồ lên trước"
                                title="Di chuyển lên trước"
                                className="min-w-[24px] min-h-[24px] flex items-center justify-center rounded text-slate-500 hover:text-blue-800 hover:bg-slate-100 disabled:opacity-30 transition-colors"
                            >
                                <ArrowLeft size={13} aria-hidden="true" />
                            </button>
                            <button
                                type="button"
                                disabled={!onMoveNext}
                                onClick={onMoveNext}
                                aria-label="Di chuyển biểu đồ ra sau"
                                title="Di chuyển ra sau"
                                className="min-w-[24px] min-h-[24px] flex items-center justify-center rounded text-slate-500 hover:text-blue-800 hover:bg-slate-100 disabled:opacity-30 transition-colors"
                            >
                                <ArrowRight size={13} aria-hidden="true" />
                            </button>
                        </div>
                    )}
                    <button
                        onClick={() => setDisplayMode((m) => (m === 'chart' ? 'table' : 'chart'))}
                        aria-label={displayMode === 'table' ? 'Chuyển về xem biểu đồ' : 'Xem bảng số liệu tổng hợp Cross-tab'}
                        className={`min-w-[26px] min-h-[26px] flex items-center justify-center p-1 rounded border text-[11px] gap-1 transition-colors ${displayMode === 'table' ? 'bg-blue-900 text-white border-blue-900' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'}`}
                        title={displayMode === 'table' ? 'Chuyển về xem biểu đồ' : 'Xem bảng số liệu tổng hợp (Cross-tab)'}
                    >
                        <TableIcon size={13} aria-hidden="true" />
                    </button>
                    {gridColumns > 1 && !isFullscreenModal && (
                        <button
                            onClick={() => updateConfig('span', cardSpan >= 2 ? 1 : 2)}
                            aria-label={cardSpan >= 2 ? 'Thu gọn biểu đồ về 1 cột' : 'Mở rộng biểu đồ chiếm 2 cột'}
                            className={`min-w-[26px] min-h-[26px] px-1.5 py-0.5 rounded border text-[10px] font-bold transition-colors ${cardSpan >= 2 ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'}`}
                            title={cardSpan >= 2 ? 'Thu gọn về 1 cột' : 'Mở rộng chiếm 2 cột'}
                        >
                            {cardSpan >= 2 ? '2x' : '1x'}
                        </button>
                    )}
                    {onDuplicate && (
                        <button
                            onClick={() => onDuplicate(config)}
                            aria-label="Nhân bản biểu đồ"
                            className="min-w-[26px] min-h-[26px] flex items-center justify-center p-1 text-slate-500 hover:text-indigo-700 hover:bg-indigo-50 rounded transition-colors"
                            title="Nhân bản biểu đồ này để chỉnh sửa nhanh"
                        >
                            <CopyPlus size={14} aria-hidden="true" />
                        </button>
                    )}
                    <button
                        onClick={handleExportChartExcel}
                        aria-label="Xuất bảng thống kê ra Excel"
                        className="min-w-[26px] min-h-[26px] flex items-center justify-center p-1 text-green-700 hover:bg-green-50 rounded border border-transparent hover:border-green-200 transition-colors"
                        title="Xuất bảng thống kê này ra Excel"
                    >
                        <FileSpreadsheet size={15} aria-hidden="true" />
                    </button>
                    {onSaveChart && (
                        <button
                            onClick={() => onSaveChart(config)}
                            aria-label="Lưu mẫu biểu đồ vào thư viện"
                            className="min-w-[26px] min-h-[26px] flex items-center justify-center p-1 text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded transition-colors"
                            title="Lưu mẫu biểu đồ này vào thư viện"
                        >
                            <BookmarkPlus size={15} aria-hidden="true" />
                        </button>
                    )}
                    {!isFullscreenModal && onFullscreen && (
                        <button
                            onClick={() => onFullscreen(config.id)}
                            aria-label="Xem biểu đồ toàn màn hình"
                            className="min-w-[26px] min-h-[26px] flex items-center justify-center p-1 text-slate-500 hover:text-blue-800 hover:bg-blue-50 rounded transition-colors"
                            title="Xem toàn màn hình (hoặc nhấp đúp vào vùng biểu đồ)"
                        >
                            <Maximize2 size={14} aria-hidden="true" />
                        </button>
                    )}
                    {isFullscreenModal && onCloseFullscreen && (
                        <button
                            onClick={onCloseFullscreen}
                            aria-label="Thu nhỏ biểu đồ"
                            className="px-2.5 py-1 text-xs font-bold bg-blue-900 text-white hover:bg-blue-800 rounded flex items-center gap-1 transition-colors"
                            title="Thu nhỏ (Esc)"
                        >
                            <Minimize2 size={13} aria-hidden="true" /> Thu nhỏ
                        </button>
                    )}
                    {!isFullscreenModal && (
                        <button onClick={onDelete} aria-label="Xóa biểu đồ" className="min-w-[26px] min-h-[26px] flex items-center justify-center p-1 text-slate-500 hover:text-red-600 rounded hover:bg-red-50 transition-colors" title="Xóa biểu đồ"><X size={16} aria-hidden="true" /></button>
                    )}
                </div>
            </div>

            <div className="flex flex-wrap justify-between items-center mb-2 border-b border-slate-100 pb-2 gap-1.5">
                <div className="flex flex-wrap gap-1.5 items-center flex-1">
                    <select aria-label="Loại biểu đồ" className="text-xs border rounded p-1 font-bold text-blue-900" value={type} onChange={(e) => updateConfig('type', e.target.value)}><option value="bar">Cột</option><option value="bar_horizontal">Cột ngang</option><option value="line">Đường</option><option value="pie">Tròn</option><option value="area">Vùng</option></select>
                    <span className="text-xs text-slate-500 whitespace-nowrap">Trục X:</span>
                    <select aria-label="Chọn cột trục X" className="text-xs border rounded p-1 max-w-[110px]" value={xAxis} onChange={(e) => updateConfig('x', e.target.value)}>{columns.map((c) => <option key={c} value={c}>{c}</option>)}</select>

                    {type !== 'pie' && (
                        <>
                            <span className="text-xs text-slate-500 whitespace-nowrap flex items-center gap-1"><Split size={12} aria-hidden="true" /> Chia theo:</span>
                            <select aria-label="Chia theo cột" className="text-xs border rounded p-1 max-w-[110px]" value={segmentBy} onChange={(e) => updateConfig('segmentBy', e.target.value)}>
                                <option value="">(Không)</option>
                                {columns.map((c) => <option key={c} value={c}>{c}</option>)}
                            </select>
                        </>
                    )}
                    <select
                        aria-label="Thứ tự sắp xếp"
                        className="text-[11px] border rounded p-1 text-slate-700"
                        value={sortBy}
                        onChange={(e) => updateConfig('sortBy', e.target.value)}
                        title="Thứ tự sắp xếp"
                    >
                        <option value="name_asc">X: Nhỏ → Lớn</option>
                        <option value="name_desc">X: Lớn → Nhỏ</option>
                        <option value="total_desc">Tổng: Cao → Thấp</option>
                        <option value="total_asc">Tổng: Thấp → Cao</option>
                    </select>
                    <select
                        aria-label="Số nhóm hiển thị tối đa"
                        className="text-[11px] border rounded p-1 text-slate-700"
                        value={String(limit)}
                        onChange={(e) => updateConfig('limit', e.target.value === 'all' ? 'all' : Number(e.target.value))}
                        title="Số nhóm hiển thị tối đa"
                    >
                        <option value="10">Top 10</option>
                        <option value="20">Top 20</option>
                        <option value="50">Top 50</option>
                        <option value="all">Tất cả ({processed.totalGroupsCount})</option>
                    </select>
                    {type !== 'pie' && (
                        <button
                            onClick={() => updateConfig('showTotal', !showTotal)}
                            className={`text-[11px] px-2 py-0.5 rounded border whitespace-nowrap transition-colors ${showTotal ? 'bg-blue-50 text-blue-800 border-blue-200 font-semibold' : 'bg-slate-50 text-slate-600 border-slate-200'}`}
                            title="Bật/tắt hiển thị số tổng trên cột"
                        >
                            ∑ Hiện tổng
                        </button>
                    )}
                    {sections.length > 1 && !isFullscreenModal && (
                        <select
                            aria-label="Chuyển biểu đồ sang ngăn khác"
                            className="text-[11px] border rounded p-1 text-slate-600 bg-slate-50 max-w-[120px]"
                            value={config.section && sections.includes(config.section) ? config.section : sections[0]}
                            onChange={(e) => updateConfig('section', e.target.value)}
                            title="Chuyển sang ngăn khác"
                        >
                            {sections.map((sec) => (
                                <option key={sec} value={sec}>Ngăn: {sec}</option>
                            ))}
                        </select>
                    )}
                </div>
            </div>

            {displayMode === 'chart' && type === 'pie' && processed.totalGroupsCount > 5 && (
                <div className="mb-2 px-2.5 py-1.5 bg-amber-50 border border-amber-200 rounded-lg text-[11px] text-amber-900 flex flex-wrap items-center justify-between gap-2">
                    <span>
                        Biểu đồ tròn có <strong className="tabular-nums">{processed.totalGroupsCount}</strong> nhóm (&gt;5 nhóm dễ rối nhãn)
                    </span>
                    <button
                        type="button"
                        onClick={() => updateConfig('type', 'bar_horizontal')}
                        className="px-2 py-0.5 bg-amber-600 hover:bg-amber-700 text-white rounded font-bold transition-colors whitespace-nowrap"
                    >
                        Chuyển sang Cột ngang
                    </button>
                </div>
            )}

            <div
                className={`${canvasHeightClass} w-full text-xs font-medium`}
                onDoubleClick={() => {
                    if (!isFullscreenModal && onFullscreen) onFullscreen(config.id);
                }}
            >
                {renderContent()}
            </div>
        </div>
    );
};

// --- KPI COMPONENT & HELPERS ---
export const KPI_COLOR_THEMES = {
    blue: {
        label: 'Xanh dương',
        card: 'bg-blue-50 border-blue-200',
        title: 'text-blue-700',
        value: 'text-blue-900',
        sub: 'text-blue-700/80',
        swatch: 'bg-blue-600'
    },
    sky: {
        label: 'Xanh trời',
        card: 'bg-sky-50 border-sky-200',
        title: 'text-sky-700',
        value: 'text-sky-900',
        sub: 'text-sky-700/80',
        swatch: 'bg-sky-500'
    },
    cyan: {
        label: 'Xanh ngọc',
        card: 'bg-cyan-50 border-cyan-200',
        title: 'text-cyan-700',
        value: 'text-cyan-900',
        sub: 'text-cyan-700/80',
        swatch: 'bg-cyan-600'
    },
    teal: {
        label: 'Xanh két',
        card: 'bg-teal-50 border-teal-200',
        title: 'text-teal-700',
        value: 'text-teal-900',
        sub: 'text-teal-700/80',
        swatch: 'bg-teal-600'
    },
    emerald: {
        label: 'Xanh lá',
        card: 'bg-emerald-50 border-emerald-200',
        title: 'text-emerald-700',
        value: 'text-emerald-800',
        sub: 'text-emerald-700/80',
        swatch: 'bg-emerald-600'
    },
    lime: {
        label: 'Xanh cốm',
        card: 'bg-lime-50 border-lime-200',
        title: 'text-lime-700',
        value: 'text-lime-900',
        sub: 'text-lime-700/85',
        swatch: 'bg-lime-600'
    },
    amber: {
        label: 'Vàng hổ phách',
        card: 'bg-amber-50 border-amber-200',
        title: 'text-amber-700',
        value: 'text-amber-900',
        sub: 'text-amber-700/85',
        swatch: 'bg-amber-500'
    },
    orange: {
        label: 'Cam đậm',
        card: 'bg-orange-50 border-orange-200',
        title: 'text-orange-700',
        value: 'text-orange-900',
        sub: 'text-orange-700/85',
        swatch: 'bg-orange-500'
    },
    red: {
        label: 'Đỏ cảnh báo',
        card: 'bg-red-50 border-red-200',
        title: 'text-red-700',
        value: 'text-red-800',
        sub: 'text-red-700/85',
        swatch: 'bg-red-600'
    },
    rose: {
        label: 'Hồng đỏ',
        card: 'bg-rose-50 border-rose-200',
        title: 'text-rose-700',
        value: 'text-rose-900',
        sub: 'text-rose-700/85',
        swatch: 'bg-rose-500'
    },
    pink: {
        label: 'Hồng pastel',
        card: 'bg-pink-50 border-pink-200',
        title: 'text-pink-700',
        value: 'text-pink-900',
        sub: 'text-pink-700/85',
        swatch: 'bg-pink-500'
    },
    purple: {
        label: 'Tím',
        card: 'bg-purple-50 border-purple-200',
        title: 'text-purple-700',
        value: 'text-purple-900',
        sub: 'text-purple-700/85',
        swatch: 'bg-purple-600'
    },
    indigo: {
        label: 'Chàm',
        card: 'bg-indigo-50 border-indigo-200',
        title: 'text-indigo-700',
        value: 'text-indigo-900',
        sub: 'text-indigo-700/85',
        swatch: 'bg-indigo-600'
    },
    slate: {
        label: 'Xám trung tính',
        card: 'bg-slate-100 border-slate-300',
        title: 'text-slate-700',
        value: 'text-slate-800',
        sub: 'text-slate-600',
        swatch: 'bg-slate-600'
    }
};

const normalizeHexColor = (hex) => {
    if (typeof hex !== 'string') return '#2563eb';
    const clean = hex.trim();
    return /^#[0-9a-fA-F]{6}$/.test(clean) ? clean : '#2563eb';
};

const adjustHexColor = (hex, factor = 0.72) => {
    const valid = normalizeHexColor(hex);
    const r = Math.max(0, Math.min(255, Math.round(parseInt(valid.slice(1, 3), 16) * factor)));
    const g = Math.max(0, Math.min(255, Math.round(parseInt(valid.slice(3, 5), 16) * factor)));
    const b = Math.max(0, Math.min(255, Math.round(parseInt(valid.slice(5, 7), 16) * factor)));
    return `rgb(${r}, ${g}, ${b})`;
};

const buildCustomKPIStyles = (hex) => {
    const base = normalizeHexColor(hex);
    return {
        cardStyle: { backgroundColor: `${base}14`, borderColor: `${base}55` },
        titleStyle: { color: adjustHexColor(base, 0.72) },
        valueStyle: { color: adjustHexColor(base, 0.56) },
        subStyle: { color: adjustHexColor(base, 0.78) }
    };
};

const getKPIEffectiveConditions = (kpiConfig, fallbackColumn = '') => {
    if (Array.isArray(kpiConfig?.conditions) && kpiConfig.conditions.length > 0) {
        return kpiConfig.conditions;
    }
    const col = kpiConfig?.column || fallbackColumn;
    const rawTarget = String(kpiConfig?.targetValue ?? '').trim();
    if (!rawTarget) {
        return col ? [{ id: 1, column: col, condition: 'contains', value: '', operator: 'OR' }] : [];
    }

    const opMatch = rawTarget.match(/^(<=|>=|<|>|=)\s*(-?\d+(?:[.,]\d+)?)$/);
    if (opMatch) {
        const opMap = { '<': 'lt', '<=': 'lte', '>': 'gt', '>=': 'gte', '=': 'equals' };
        return [{
            id: 1,
            column: col,
            condition: opMap[opMatch[1]] || 'lt',
            value: opMatch[2].replace(',', '.'),
            operator: 'OR'
        }];
    }

    if (!Number.isNaN(parseFloat(rawTarget)) && /^-?\d+(?:[.,]\d+)?$/.test(rawTarget)) {
        return [{ id: 1, column: col, condition: 'lt', value: rawTarget.replace(',', '.'), operator: 'OR' }];
    }

    return [{ id: 1, column: col, condition: 'contains', value: rawTarget, operator: 'OR' }];
};

export const evaluateKPIRows = (validData, kpiConfig) => {
    const activeConds = getKPIEffectiveConditions(kpiConfig).filter(isConditionActive);
    if (activeConds.length === 0) return validData;
    return filterRowsByConditions(validData, activeConds);
};

export const computeKPIResult = (data, config) => {
    if (!data || !data.length) return { value: '0', suffix: '', extra: '' };

    const validData = data.filter((d) => !d._isBlank);
    const { column, operation } = config || {};
    const matchedRows = evaluateKPIRows(validData, config || {});

    if (operation === 'avg' || operation === 'sum') {
        const nums = matchedRows
            .map((r) => parseStrictNumber(r[column]))
            .filter((n) => !Number.isNaN(n));
        const sum = nums.reduce((a, b) => a + b, 0);
        if (operation === 'sum') {
            return {
                value: Number.isInteger(sum) ? sum.toLocaleString('vi-VN') : sum.toLocaleString('vi-VN', { maximumFractionDigits: 2 }),
                suffix: '',
                extra: `${nums.length.toLocaleString('vi-VN')} dòng`
            };
        }
        const avg = nums.length ? sum / nums.length : 0;
        return {
            value: avg.toLocaleString('vi-VN', { minimumFractionDigits: 0, maximumFractionDigits: 2 }),
            suffix: '',
            extra: `${nums.length.toLocaleString('vi-VN')} dòng`
        };
    }

    if (operation === 'percent_match') {
        const pct = validData.length ? ((matchedRows.length / validData.length) * 100).toFixed(1) : '0.0';
        return {
            value: pct.replace('.', ','),
            suffix: '%',
            extra: `${matchedRows.length.toLocaleString('vi-VN')} / ${validData.length.toLocaleString('vi-VN')} SV`
        };
    }

    return {
        value: matchedRows.length.toLocaleString('vi-VN'),
        suffix: 'SV',
        extra: ''
    };
};

export const KPI_OPERATOR_LABELS = {
    contains: 'chứa',
    not_contains: 'không chứa',
    equals: '=',
    not_equals: '≠',
    starts: 'bắt đầu',
    is_empty: 'trống',
    is_not_empty: 'không trống',
    greater: '≥',
    less: '≤',
    lt: '<',
    lte: '≤',
    gt: '>',
    gte: '≥'
};

const KPI_DENSITY_STYLES = {
    compact: {
        card: 'p-3',
        title: 'text-[11px]',
        value: 'text-lg mt-1',
        sub: 'text-[11px] mt-1.5'
    },
    normal: {
        card: 'p-4',
        title: 'text-xs',
        value: 'text-2xl mt-1.5',
        sub: 'text-[11px] mt-2'
    },
    large: {
        card: 'p-5',
        title: 'text-sm',
        value: 'text-3xl mt-2',
        sub: 'text-xs mt-2.5'
    }
};

const KPIWidget = ({
    config,
    data,
    onDelete,
    onEdit,
    onDuplicate,
    onInspect,
    onQuickExtract,
    onMovePrev,
    onMoveNext,
    density = 'normal',
    gridColumns = 6,
    isDragging = false,
    isDragOver = false,
    onDragStart,
    onDragOver,
    onDragLeave,
    onDrop,
    onDragEnd
}) => {
    const isCustomColor = config.color === 'custom' && Boolean(config.customColor);
    const theme = KPI_COLOR_THEMES[config.color] || KPI_COLOR_THEMES.blue;
    const customStyles = isCustomColor ? buildCustomKPIStyles(config.customColor) : null;
    const densityCls = KPI_DENSITY_STYLES[density] || KPI_DENSITY_STYLES.normal;
    const spanCls = getKpiSpanClass(config.span, gridColumns);

    const result = useMemo(() => computeKPIResult(data, config), [data, config]);

    const summaryText = useMemo(() => {
        const activeConds = getKPIEffectiveConditions(config).filter(isConditionActive);
        const opPrefix = config.operation === 'avg' ? `TB ${config.column}` : config.operation === 'sum' ? `Tổng ${config.column}` : '';
        if (activeConds.length === 0) {
            return opPrefix || (config.column ? `${config.column} (Tất cả)` : 'Toàn bộ dữ liệu');
        }
        const condText = activeConds
            .map((c, idx) => {
                const joiner = idx > 0 ? (c.operator === 'AND' ? ' VÀ ' : ' HOẶC ') : '';
                const opSym = KPI_OPERATOR_LABELS[c.condition] || '';
                if (NO_VALUE_CONDITIONS.has(c.condition)) {
                    return `${joiner}${c.column} ${opSym}`;
                }
                return `${joiner}${c.column} ${opSym} "${c.value}"`;
            })
            .join('');
        return opPrefix ? `${opPrefix} · ${condText}` : condText;
    }, [config]);

    return (
        <div
            draggable
            onDragStart={onDragStart}
            onDragOver={onDragOver}
            onDragLeave={onDragLeave}
            onDrop={onDrop}
            onDragEnd={onDragEnd}
            style={customStyles ? customStyles.cardStyle : undefined}
            className={`${spanCls} relative group ${densityCls.card} rounded-xl border flex flex-col justify-between min-w-0 transition-all shadow-sm hover:shadow cursor-grab active:cursor-grabbing select-none ${isCustomColor ? '' : theme.card} ${isDragging ? 'opacity-40 scale-95' : ''} ${isDragOver ? 'ring-2 ring-blue-500 border-dashed scale-[1.02]' : ''}`}
            title={`${summaryText} (Kéo thả để sắp xếp lại vị trí hoặc chuyển ngăn)`}
        >
            {/* Floating desktop top-right actions (0px layout footprint until hovered/focused) */}
            <div className="hidden md:flex items-center gap-0.5 absolute top-1.5 right-1.5 z-10 bg-white/95 backdrop-blur-sm border border-slate-200/90 shadow-sm rounded-lg px-1 py-0.5 opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto group-focus-within:opacity-100 group-focus-within:pointer-events-auto transition-opacity">
                {onInspect && (
                    <button
                        onClick={(e) => { e.stopPropagation(); onInspect(); }}
                        aria-label={`Xem danh sách ${config.title || 'KPI'}`}
                        className="min-w-[24px] min-h-[24px] flex items-center justify-center text-slate-600 hover:text-emerald-700 rounded hover:bg-emerald-50"
                        title="Xem danh sách sinh viên thuộc KPI này"
                    >
                        <TableIcon size={12} aria-hidden="true" />
                    </button>
                )}
                {onDuplicate && (
                    <button
                        onClick={(e) => { e.stopPropagation(); onDuplicate(); }}
                        aria-label={`Nhân bản ${config.title || 'KPI'}`}
                        className="min-w-[24px] min-h-[24px] flex items-center justify-center text-slate-600 hover:text-indigo-700 rounded hover:bg-indigo-50"
                        title="Nhân bản KPI này để sửa nhanh"
                    >
                        <CopyPlus size={12} aria-hidden="true" />
                    </button>
                )}
                {onEdit && (
                    <button
                        onClick={(e) => { e.stopPropagation(); onEdit(); }}
                        aria-label={`Chỉnh sửa ${config.title || 'KPI'}`}
                        className="min-w-[24px] min-h-[24px] flex items-center justify-center text-slate-600 hover:text-blue-700 rounded hover:bg-blue-50"
                        title="Chỉnh sửa KPI"
                    >
                        <Pencil size={12} aria-hidden="true" />
                    </button>
                )}
                <button
                    onClick={(e) => { e.stopPropagation(); onDelete(); }}
                    aria-label={`Xóa ${config.title || 'KPI'}`}
                    className="min-w-[24px] min-h-[24px] flex items-center justify-center text-slate-600 hover:text-red-600 rounded hover:bg-red-50"
                    title="Xóa KPI"
                >
                    <X size={13} aria-hidden="true" />
                </button>
            </div>

            {/* Full-width title */}
            <div className="flex items-start gap-1 min-w-0">
                <GripVertical size={13} className="text-slate-500 opacity-50 group-hover:opacity-100 shrink-0 -ml-1 mt-0.5" aria-hidden="true" />
                <span
                    style={customStyles ? customStyles.titleStyle : undefined}
                    className={`${densityCls.title} font-bold uppercase tracking-wide line-clamp-2 leading-snug break-words min-w-0 flex-1 ${isCustomColor ? '' : theme.title}`}
                >
                    {config.title || 'Chỉ số'}
                </span>
            </div>

            {/* Value row */}
            <div
                style={customStyles ? customStyles.valueStyle : undefined}
                className={`${densityCls.value} font-bold flex items-baseline gap-x-1.5 gap-y-0.5 flex-wrap leading-tight tabular-nums ${isCustomColor ? '' : theme.value}`}
            >
                <span className="inline-flex items-baseline gap-1 whitespace-nowrap">
                    <span>{result.value}</span>
                    {result.suffix && (
                        <span
                            style={customStyles ? customStyles.subStyle : undefined}
                            className={`text-sm font-semibold ${isCustomColor ? '' : theme.sub}`}
                        >
                            {result.suffix}
                        </span>
                    )}
                </span>
                {result.extra && (
                    <span
                        style={customStyles ? customStyles.subStyle : undefined}
                        className={`text-[11px] font-medium whitespace-nowrap ${isCustomColor ? '' : theme.sub}`}
                    >
                        ({result.extra})
                    </span>
                )}
            </div>

            {/* Full-width condition summary (2-line clamp, readable, never squeezed by invisible buttons) */}
            <div
                style={customStyles ? customStyles.subStyle : undefined}
                className={`${densityCls.sub} line-clamp-2 leading-snug break-words ${isCustomColor ? '' : theme.sub}`}
                title={summaryText}
            >
                {summaryText}
            </div>

            {/* Floating desktop bottom-right move + quick extract pill */}
            {(onMovePrev || onMoveNext || onQuickExtract || onInspect) && (
                <div className="hidden md:flex items-center gap-1 absolute bottom-1.5 right-1.5 z-10 bg-white/95 backdrop-blur-sm border border-slate-200/90 shadow-sm rounded-lg px-1.5 py-0.5 opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto group-focus-within:opacity-100 group-focus-within:pointer-events-auto transition-opacity">
                    {(onMovePrev || onMoveNext) && (
                        <span className="flex items-center">
                            <button
                                type="button"
                                disabled={!onMovePrev}
                                onClick={(e) => { e.stopPropagation(); if (onMovePrev) onMovePrev(); }}
                                aria-label="Di chuyển KPI lên trước"
                                title="Di chuyển lên trước"
                                className="min-w-[22px] min-h-[22px] flex items-center justify-center rounded text-slate-600 hover:text-blue-800 hover:bg-blue-50 disabled:opacity-25"
                            >
                                <ArrowLeft size={11} aria-hidden="true" />
                            </button>
                            <button
                                type="button"
                                disabled={!onMoveNext}
                                onClick={(e) => { e.stopPropagation(); if (onMoveNext) onMoveNext(); }}
                                aria-label="Di chuyển KPI ra sau"
                                title="Di chuyển ra sau"
                                className="min-w-[22px] min-h-[22px] flex items-center justify-center rounded text-slate-600 hover:text-blue-800 hover:bg-blue-50 disabled:opacity-25"
                            >
                                <ArrowRight size={11} aria-hidden="true" />
                            </button>
                        </span>
                    )}
                    {(onQuickExtract || onInspect) && (
                        <button
                            onClick={(e) => {
                                e.stopPropagation();
                                if (onQuickExtract) onQuickExtract();
                                else if (onInspect) onInspect();
                            }}
                            title="Bốc nhanh danh sách SV (Copy bảng, Copy 1 cột, Xuất Excel)"
                            className="text-[11px] font-bold text-blue-700 hover:underline whitespace-nowrap px-1"
                        >
                            {onQuickExtract ? 'Bốc nhanh →' : 'Xem DS →'}
                        </button>
                    )}
                </div>
            )}

            {/* Touch-friendly mobile footer actions */}
            <div className="flex md:hidden items-center justify-between gap-1 pt-2 mt-2 border-t border-black/10">
                <div className="flex items-center gap-0.5">
                    {onDuplicate && (
                        <button
                            onClick={(e) => { e.stopPropagation(); onDuplicate(); }}
                            aria-label={`Nhân bản ${config.title || 'KPI'}`}
                            className="min-w-[26px] min-h-[26px] flex items-center justify-center text-slate-600 hover:text-indigo-700 rounded hover:bg-white/80"
                        >
                            <CopyPlus size={12} aria-hidden="true" />
                        </button>
                    )}
                    {onEdit && (
                        <button
                            onClick={(e) => { e.stopPropagation(); onEdit(); }}
                            aria-label={`Chỉnh sửa ${config.title || 'KPI'}`}
                            className="min-w-[26px] min-h-[26px] flex items-center justify-center text-slate-600 hover:text-blue-700 rounded hover:bg-white/80"
                        >
                            <Pencil size={12} aria-hidden="true" />
                        </button>
                    )}
                    <button
                        onClick={(e) => { e.stopPropagation(); onDelete(); }}
                        aria-label={`Xóa ${config.title || 'KPI'}`}
                        className="min-w-[26px] min-h-[26px] flex items-center justify-center text-slate-600 hover:text-red-600 rounded hover:bg-white/80"
                    >
                        <X size={13} aria-hidden="true" />
                    </button>
                </div>
                <div className="flex items-center gap-1">
                    {(onMovePrev || onMoveNext) && (
                        <>
                            <button
                                type="button"
                                disabled={!onMovePrev}
                                onClick={(e) => { e.stopPropagation(); if (onMovePrev) onMovePrev(); }}
                                aria-label="Di chuyển KPI lên trước"
                                className="min-w-[24px] min-h-[24px] flex items-center justify-center rounded text-slate-600 disabled:opacity-25"
                            >
                                <ArrowLeft size={12} aria-hidden="true" />
                            </button>
                            <button
                                type="button"
                                disabled={!onMoveNext}
                                onClick={(e) => { e.stopPropagation(); if (onMoveNext) onMoveNext(); }}
                                aria-label="Di chuyển KPI ra sau"
                                className="min-w-[24px] min-h-[24px] flex items-center justify-center rounded text-slate-600 disabled:opacity-25"
                            >
                                <ArrowRight size={12} aria-hidden="true" />
                            </button>
                        </>
                    )}
                    {(onQuickExtract || onInspect) && (
                        <button
                            onClick={(e) => {
                                e.stopPropagation();
                                if (onQuickExtract) onQuickExtract();
                                else if (onInspect) onInspect();
                            }}
                            className="text-[11px] font-bold text-blue-700 hover:underline whitespace-nowrap"
                        >
                            {onQuickExtract ? 'Bốc nhanh →' : 'Xem DS →'}
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
};

// --- SUPER ANALYTICS DASHBOARD ---
const resolveItemSection = (item, sections) =>
    item?.section && sections.includes(item.section) ? item.section : sections[0];

const createSectionManager = ({ normalizedLayout, setLayout, setItems }) => ({
    addSection: (rawName) => {
        const clean = String(rawName || '').trim();
        if (!clean || !setLayout) return false;
        if (normalizedLayout.sections.includes(clean)) return false;
        setLayout({
            ...normalizedLayout,
            sections: [...normalizedLayout.sections, clean]
        });
        return true;
    },
    toggleCollapse: (sectionName) => {
        if (!setLayout) return;
        setLayout({
            ...normalizedLayout,
            collapsed: {
                ...normalizedLayout.collapsed,
                [sectionName]: !normalizedLayout.collapsed?.[sectionName]
            }
        });
    },
    moveSection: (sectionName, direction) => {
        if (!setLayout) return;
        const idx = normalizedLayout.sections.indexOf(sectionName);
        const targetIdx = idx + direction;
        if (idx === -1 || targetIdx < 0 || targetIdx >= normalizedLayout.sections.length) return;
        const nextSections = [...normalizedLayout.sections];
        const [moved] = nextSections.splice(idx, 1);
        nextSections.splice(targetIdx, 0, moved);
        if (setItems) {
            setItems((prev) => prev.map((item) => ({
                ...item,
                section: resolveItemSection(item, normalizedLayout.sections)
            })));
        }
        setLayout({ ...normalizedLayout, sections: nextSections });
    },
    renameSection: (oldName, rawNewName) => {
        const clean = String(rawNewName || '').trim();
        if (!clean || clean === oldName || !setLayout) return;
        const deduped = [];
        const seen = new Set();
        for (const sec of normalizedLayout.sections) {
            const mapped = sec === oldName ? clean : sec;
            if (!seen.has(mapped)) { seen.add(mapped); deduped.push(mapped); }
        }
        const nextCollapsed = { ...(normalizedLayout.collapsed || {}) };
        if (nextCollapsed[oldName] !== undefined) {
            nextCollapsed[clean] = nextCollapsed[oldName];
            delete nextCollapsed[oldName];
        }
        if (setItems) {
            setItems((prev) => prev.map((item) => (
                resolveItemSection(item, normalizedLayout.sections) === oldName
                    ? { ...item, section: clean }
                    : { ...item, section: resolveItemSection(item, normalizedLayout.sections) }
            )));
        }
        setLayout({ ...normalizedLayout, sections: deduped, collapsed: nextCollapsed });
    },
    deleteSection: (sectionName) => {
        if (normalizedLayout.sections.length <= 1 || !setLayout) return;
        const nextSections = normalizedLayout.sections.filter((s) => s !== sectionName);
        const fallbackSection = nextSections[0];
        const nextCollapsed = { ...(normalizedLayout.collapsed || {}) };
        delete nextCollapsed[sectionName];
        if (setItems) {
            setItems((prev) => prev.map((item) => (
                resolveItemSection(item, normalizedLayout.sections) === sectionName
                    ? { ...item, section: fallbackSection }
                    : { ...item, section: resolveItemSection(item, normalizedLayout.sections) }
            )));
        }
        setLayout({ ...normalizedLayout, sections: nextSections, collapsed: nextCollapsed });
    },
    setLayoutProp: (key, val) => {
        if (!setLayout) return;
        setLayout({ ...normalizedLayout, [key]: val });
    }
});

export const SuperAnalytics = ({
    data,
    charts,
    kpis,
    setCharts,
    kpiLayout: rawKpiLayout = DEFAULT_KPI_LAYOUT,
    setKpiLayout,
    chartLayout: rawChartLayout = DEFAULT_CHART_LAYOUT,
    setChartLayout,
    addKPI,
    updateKPI,
    duplicateKPI,
    reorderKPI,
    removeKPI,
    onInspectKPI,
    onDrilldownRows,
    onApplyExtractToQuery,
    onNotify,
    visibleCols = [],
    onUpdate,
    duplicateChart,
    reorderChart,
    columns,
    savedChartPresets = [],
    onApplySavedChart,
    onSaveChartRequest,
    onOpenLibrary
}) => {
    const hasData = Boolean(data && data.length > 0);
    const cols = useMemo(() => {
        if (!hasData) return (columns || []).filter((c) => c !== '_isBlank');
        return (columns || Object.keys(data[0] || {})).filter((c) => c !== '_isBlank');
    }, [hasData, columns, data]);

    const normalizedKpiLayout = useMemo(
        () => normalizeKpiLayout(rawKpiLayout, kpis),
        [rawKpiLayout, kpis]
    );
    const normalizedChartLayout = useMemo(
        () => normalizeChartLayout(rawChartLayout, charts),
        [rawChartLayout, charts]
    );

    const createDefaultKPIForm = useCallback((defaultCol, defaultSection) => ({
        title: '',
        column: defaultCol || '',
        operation: 'count_match',
        color: 'blue',
        customColor: '#0f766e',
        section: defaultSection || normalizedKpiLayout.sections[0] || 'Tổng quan',
        span: 1,
        conditions: [{ id: Date.now(), column: defaultCol || '', condition: 'contains', value: '', operator: 'OR' }]
    }), [normalizedKpiLayout.sections]);

    const [isKPIModalOpen, setIsKPIModalOpen] = useState(false);
    const [editingKPIId, setEditingKPIId] = useState(null);
    const [kpiForm, setKpiForm] = useState(() => createDefaultKPIForm(cols[0]));
    const [kpiSuggestionCondId, setKpiSuggestionCondId] = useState(null);
    const [extractContext, setExtractContext] = useState(null);
    const kpiTitleInputRef = useRef(null);

    const [draggingKpiId, setDraggingKpiId] = useState(null);
    const [dragOverKpiId, setDragOverKpiId] = useState(null);
    const [dragOverKpiSection, setDragOverKpiSection] = useState(null);

    const [draggingChartId, setDraggingChartId] = useState(null);
    const [dragOverChartId, setDragOverChartId] = useState(null);
    const [dragOverChartSection, setDragOverChartSection] = useState(null);
    const [fullscreenChartId, setFullscreenChartId] = useState(null);
    const [chartTargetSection, setChartTargetSection] = useState(normalizedChartLayout.sections[0]);

    const [isAddingKpiSection, setIsAddingKpiSection] = useState(false);
    const [newKpiSectionName, setNewKpiSectionName] = useState('');
    const [renamingKpiSection, setRenamingKpiSection] = useState(null);
    const [renameKpiSectionVal, setRenameKpiSectionVal] = useState('');

    const [isAddingChartSection, setIsAddingChartSection] = useState(false);
    const [newChartSectionName, setNewChartSectionName] = useState('');
    const [renamingChartSection, setRenamingChartSection] = useState(null);
    const [renameChartSectionVal, setRenameChartSectionVal] = useState('');

    const fullscreenChart = useMemo(
        () => charts.find((c) => String(c.id) === String(fullscreenChartId)) || null,
        [charts, fullscreenChartId]
    );

    const kpiDialogRef = useDialogFocus({
        isOpen: isKPIModalOpen,
        onClose: () => setIsKPIModalOpen(false),
        initialFocusRef: kpiTitleInputRef
    });
    const fullscreenDialogRef = useDialogFocus({
        isOpen: Boolean(fullscreenChart),
        onClose: () => setFullscreenChartId(null)
    });

    useEffect(() => {
        if (!normalizedChartLayout.sections.includes(chartTargetSection)) {
            setChartTargetSection(normalizedChartLayout.sections[0]);
        }
    }, [normalizedChartLayout.sections, chartTargetSection]);

    useEffect(() => {
        if (cols.length > 0 && !kpiForm.column) {
            setKpiForm((prev) => ({
                ...prev,
                column: cols[0],
                conditions: prev.conditions.map((c) => (c.column ? c : { ...c, column: cols[0] }))
            }));
        }
    }, [cols, kpiForm.column]);

    const templates = useMemo(() => {
        const find = (k) => cols.find((c) => c.toLowerCase().includes(k));
        return [
            { label: 'Trạng thái', x: find('trạng thái') || find('status') },
            { label: 'Giới tính', x: find('giới tính') || find('phái'), type: 'pie' },
            { label: 'Ngành học', x: find('ngành') || find('chương trình') },
            { label: 'Lớp', x: find('lớp') },
            { label: 'Khu vực', x: find('khu vực') }
        ].filter((t) => t.x);
    }, [cols]);

    const quickSavedCharts = useMemo(() => {
        return [...savedChartPresets]
            .sort((a, b) => (Boolean(b.pinned) - Boolean(a.pinned)))
            .slice(0, 8);
    }, [savedChartPresets]);

    const activeKPISuggestionCond = useMemo(
        () => (kpiForm.conditions || []).find((c) => c.id === kpiSuggestionCondId) || null,
        [kpiForm.conditions, kpiSuggestionCondId]
    );

    const kpiSuggestionData = useMemo(
        () => buildColumnOptionsWithCounts(data, activeKPISuggestionCond?.column),
        [activeKPISuggestionCond?.column, data]
    );

    const kpiConditionDiagnostics = useMemo(() => {
        if (!isKPIModalOpen || !data?.length) return {};
        const out = {};
        for (const cond of kpiForm.conditions || []) {
            if (isConditionActive(cond)) {
                out[cond.id] = inspectConditionMatchGroups(data, cond);
            }
        }
        return out;
    }, [isKPIModalOpen, data, kpiForm.conditions]);

    const kpiFormPreview = useMemo(() => {
        if (!isKPIModalOpen || !data?.length) return null;
        return computeKPIResult(data, kpiForm);
    }, [isKPIModalOpen, data, kpiForm.column, kpiForm.operation, kpiForm.conditions]);

    if (!hasData) return <div className="p-10 text-center text-slate-500">Chưa có dữ liệu. Vui lòng chạy truy vấn.</div>;

    const updateKpisBatch = (updater) => {
        const nextList = updater(kpis);
        for (const item of nextList) {
            const prevItem = kpis.find((k) => k.id === item.id);
            if (prevItem && prevItem.section !== item.section && updateKPI) {
                updateKPI(item.id, { section: item.section });
            }
        }
    };

    const kpiSecMgr = createSectionManager({
        normalizedLayout: normalizedKpiLayout,
        setLayout: setKpiLayout,
        setItems: updateKpisBatch
    });

    const chartSecMgr = createSectionManager({
        normalizedLayout: normalizedChartLayout,
        setLayout: setChartLayout,
        setItems: setCharts
    });

    const openCreateKPIModal = (defaultSection) => {
        setEditingKPIId(null);
        setKpiForm(createDefaultKPIForm(cols[0] || '', defaultSection || normalizedKpiLayout.sections[0]));
        setIsKPIModalOpen(true);
    };

    const openEditKPIModal = (kpi) => {
        const normalizedConds = getKPIEffectiveConditions(kpi, cols[0] || '');
        setEditingKPIId(kpi.id);
        setKpiForm({
            title: kpi.title || '',
            column: kpi.column || cols[0] || '',
            operation: kpi.operation || 'count_match',
            color: kpi.color || 'blue',
            customColor: kpi.customColor || '#0f766e',
            section: resolveItemSection(kpi, normalizedKpiLayout.sections),
            span: Number(kpi.span) || 1,
            conditions: normalizedConds.length > 0
                ? normalizedConds.map((c, idx) => ({ ...c, id: c.id || Date.now() + idx }))
                : [{ id: Date.now(), column: kpi.column || cols[0] || '', condition: 'contains', value: '', operator: 'OR' }]
        });
        setIsKPIModalOpen(true);
    };

    const addKPICondition = () => {
        setKpiForm((prev) => ({
            ...prev,
            conditions: [
                ...prev.conditions,
                {
                    id: Date.now() + Math.floor(Math.random() * 1000),
                    column: prev.conditions[0]?.column || prev.column || cols[0] || '',
                    condition: 'contains',
                    value: '',
                    operator: 'OR'
                }
            ]
        }));
    };

    const updateKPICondition = (condId, field, value) => {
        setKpiForm((prev) => ({
            ...prev,
            conditions: prev.conditions.map((c) => (c.id === condId ? { ...c, [field]: value } : c))
        }));
    };

    const removeKPICondition = (condId) => {
        setKpiForm((prev) => ({
            ...prev,
            conditions: prev.conditions.filter((c) => c.id !== condId)
        }));
    };

    const handleSaveKPI = (e) => {
        e.preventDefault();
        const primaryColumn = (kpiForm.operation === 'avg' || kpiForm.operation === 'sum')
            ? kpiForm.column
            : (kpiForm.conditions[0]?.column || kpiForm.column || cols[0] || '');

        const payload = {
            title: kpiForm.title.trim() || 'Chỉ số',
            column: primaryColumn,
            operation: kpiForm.operation,
            color: kpiForm.color || 'blue',
            customColor: kpiForm.color === 'custom' ? normalizeHexColor(kpiForm.customColor) : '',
            section: kpiForm.section || normalizedKpiLayout.sections[0],
            span: Number(kpiForm.span) || 1,
            conditions: kpiForm.conditions,
            targetValue: ''
        };

        if (editingKPIId && updateKPI) {
            updateKPI(editingKPIId, payload);
        } else {
            addKPI(payload);
        }
        setIsKPIModalOpen(false);
        setEditingKPIId(null);
    };

    const addChart = (config, explicitSection) => {
        const targetSec = explicitSection && normalizedChartLayout.sections.includes(explicitSection)
            ? explicitSection
            : chartTargetSection;
        setCharts((p) => [...p, { id: Date.now() + Math.floor(Math.random() * 1000), section: targetSec, ...config }]);
    };

    const removeChart = (id) => {
        if (String(fullscreenChartId) === String(id)) setFullscreenChartId(null);
        setCharts((p) => p.filter((c) => String(c.id) !== String(id)));
    };

    const handleQuickExtractKPI = (kpiConfig) => {
        const validData = (data || []).filter((d) => !d._isBlank);
        const matchedRows = evaluateKPIRows(validData, kpiConfig);
        if (matchedRows.length === 0) {
            if (onNotify) onNotify(`Không có sinh viên nào khớp với KPI "${kpiConfig.title || 'Chỉ số'}"`);
            return;
        }
        const activeConds = getKPIEffectiveConditions(kpiConfig).filter(isConditionActive);
        setExtractContext({
            sourceTitle: `KPI: ${kpiConfig.title || 'Chỉ số'}`,
            sourceType: 'kpi',
            initialScope: 'all',
            rowsByScope: { all: matchedRows },
            buildFilterRules: activeConds.length > 0
                ? () => activeConds.map((c, i) => ({
                    id: Date.now() + i,
                    column: c.column,
                    condition: c.condition || 'contains',
                    value: c.value ?? '',
                    operator: i === 0 ? 'AND' : (c.operator || 'OR')
                }))
                : null
        });
    };

    const parseDragId = (e, fallbackState, prefix) => {
        if (fallbackState) return fallbackState;
        const raw = e?.dataTransfer?.getData('text/plain') || '';
        return raw.startsWith(prefix) ? raw.slice(prefix.length) : null;
    };

    const kpiGridCls = KPI_LAYOUT_GRID_COLS[normalizedKpiLayout.columns] || KPI_LAYOUT_GRID_COLS[6];
    const chartGridCls = CHART_LAYOUT_GRID_COLS[normalizedChartLayout.columns] || CHART_LAYOUT_GRID_COLS[2];

    return (
        <div className="flex flex-col bg-slate-50 rounded-b-xl">
            {/* KPI LAYOUT DESIGNER TOOLBAR */}
            <div className="p-4 pb-3 space-y-3 border-b border-slate-200 bg-slate-50/70">
                <div className="bg-white border border-slate-200 rounded-xl px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 shadow-sm">
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-blue-900 flex items-center gap-1.5">
                            <LayoutGrid size={14} className="text-blue-700" aria-hidden="true" /> Bố cục KPI
                        </span>
                        <span className="hidden md:inline text-[11px] text-slate-500">
                            (Kéo thả thẻ để đổi vị trí hoặc kéo vào ngăn khác)
                        </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg border border-slate-200">
                            <span className="text-[10px] font-bold text-slate-600 px-1.5">Cột:</span>
                            {[2, 3, 4, 6].map((colCount) => (
                                <button
                                    key={colCount}
                                    type="button"
                                    onClick={() => kpiSecMgr.setLayoutProp('columns', colCount)}
                                    className={`px-2 py-0.5 rounded text-[11px] font-bold transition-colors ${normalizedKpiLayout.columns === colCount ? 'bg-blue-900 text-white shadow-sm' : 'text-slate-600 hover:bg-white'}`}
                                >
                                    {colCount}
                                </button>
                            ))}
                        </div>

                        <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg border border-slate-200">
                            <span className="text-[10px] font-bold text-slate-600 px-1.5">Cỡ thẻ:</span>
                            {[
                                { key: 'compact', label: 'Gọn' },
                                { key: 'normal', label: 'Vừa' },
                                { key: 'large', label: 'Lớn' }
                            ].map((opt) => (
                                <button
                                    key={opt.key}
                                    type="button"
                                    onClick={() => kpiSecMgr.setLayoutProp('density', opt.key)}
                                    className={`px-2 py-0.5 rounded text-[11px] font-bold transition-colors ${normalizedKpiLayout.density === opt.key ? 'bg-blue-900 text-white shadow-sm' : 'text-slate-600 hover:bg-white'}`}
                                >
                                    {opt.label}
                                </button>
                            ))}
                        </div>

                        {isAddingKpiSection ? (
                            <form
                                onSubmit={(e) => {
                                    e.preventDefault();
                                    if (kpiSecMgr.addSection(newKpiSectionName)) {
                                        setNewKpiSectionName('');
                                        setIsAddingKpiSection(false);
                                    }
                                }}
                                className="flex items-center gap-1"
                            >
                                <input
                                    type="text"
                                    autoFocus
                                    aria-label="Tên ngăn KPI mới"
                                    value={newKpiSectionName}
                                    onChange={(e) => setNewKpiSectionName(e.target.value)}
                                    placeholder="Tên ngăn KPI..."
                                    className="border border-blue-400 rounded px-2 py-1 text-xs outline-none w-36 bg-white"
                                />
                                <button type="submit" className="px-2 py-1 bg-blue-900 text-white rounded text-xs font-bold hover:bg-blue-800">Tạo</button>
                                <button type="button" aria-label="Hủy tạo ngăn KPI" onClick={() => { setIsAddingKpiSection(false); setNewKpiSectionName(''); }} className="p-1 text-slate-500 hover:text-slate-700"><X size={13} /></button>
                            </form>
                        ) : (
                            <button
                                type="button"
                                onClick={() => setIsAddingKpiSection(true)}
                                className="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 text-xs font-bold flex items-center gap-1 transition-colors"
                            >
                                <FolderPlus size={13} aria-hidden="true" /> + Chia ngăn KPI
                            </button>
                        )}
                    </div>
                </div>

                {/* KPI SECTIONS */}
                {normalizedKpiLayout.sections.map((sectionName, secIdx) => {
                    const sectionKpis = kpis.filter((k) => resolveItemSection(k, normalizedKpiLayout.sections) === sectionName);
                    const isCollapsed = Boolean(normalizedKpiLayout.collapsed?.[sectionName]);
                    const isSectionDropTarget = draggingKpiId && dragOverKpiSection === sectionName;

                    return (
                        <div
                            key={sectionName}
                            onDragOver={(e) => {
                                if (!draggingKpiId) return;
                                e.preventDefault();
                                if (dragOverKpiSection !== sectionName) setDragOverKpiSection(sectionName);
                            }}
                            onDragLeave={(e) => {
                                if (!e.currentTarget.contains(e.relatedTarget) && dragOverKpiSection === sectionName) {
                                    setDragOverKpiSection(null);
                                }
                            }}
                            onDrop={(e) => {
                                const srcId = parseDragId(e, draggingKpiId, 'kpi:');
                                if (!srcId) return;
                                e.preventDefault();
                                if (reorderKPI) reorderKPI(srcId, null, sectionName);
                                setDraggingKpiId(null);
                                setDragOverKpiId(null);
                                setDragOverKpiSection(null);
                            }}
                            className={`rounded-xl border transition-all p-3 ${isSectionDropTarget ? 'border-blue-400 bg-blue-50/40 ring-2 ring-blue-200' : 'border-slate-200/80 bg-white/75'}`}
                        >
                            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 mb-2.5 border-b border-slate-100">
                                <div className="flex items-center gap-1.5 min-w-0">
                                    <button
                                        type="button"
                                        onClick={() => kpiSecMgr.toggleCollapse(sectionName)}
                                        aria-label={isCollapsed ? `Mở ngăn ${sectionName}` : `Thu gọn ngăn ${sectionName}`}
                                        className="min-w-[24px] min-h-[24px] flex items-center justify-center p-1 text-slate-600 hover:text-blue-900 rounded hover:bg-slate-100"
                                        title={isCollapsed ? 'Mở ngăn' : 'Thu gọn ngăn'}
                                    >
                                        <ChevronDown size={15} className={`transition-transform ${isCollapsed ? '-rotate-90' : ''}`} aria-hidden="true" />
                                    </button>
                                    {renamingKpiSection === sectionName ? (
                                        <form
                                            onSubmit={(e) => {
                                                e.preventDefault();
                                                kpiSecMgr.renameSection(sectionName, renameKpiSectionVal);
                                                setRenamingKpiSection(null);
                                            }}
                                            className="flex items-center gap-1"
                                        >
                                            <input
                                                type="text"
                                                autoFocus
                                                aria-label="Tên mới của ngăn KPI"
                                                value={renameKpiSectionVal}
                                                onChange={(e) => setRenameKpiSectionVal(e.target.value)}
                                                className="border border-blue-400 rounded px-2 py-0.5 text-xs font-bold text-blue-900 outline-none"
                                            />
                                            <button type="submit" className="px-2 py-0.5 bg-blue-900 text-white rounded text-[11px] font-bold">Lưu</button>
                                            <button type="button" aria-label="Hủy đổi tên" onClick={() => setRenamingKpiSection(null)} className="text-slate-500 hover:text-slate-700 p-0.5"><X size={12} /></button>
                                        </form>
                                    ) : (
                                        <>
                                            <span
                                                onDoubleClick={() => {
                                                    setRenamingKpiSection(sectionName);
                                                    setRenameKpiSectionVal(sectionName);
                                                }}
                                                className="text-xs font-bold uppercase tracking-wide text-slate-700 cursor-pointer hover:text-blue-900"
                                                title="Nhấp đúp để đổi tên ngăn"
                                            >
                                                {sectionName}
                                            </span>
                                            <span className="text-[11px] font-semibold bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded-full tabular-nums">
                                                {sectionKpis.length}
                                            </span>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setRenamingKpiSection(sectionName);
                                                    setRenameKpiSectionVal(sectionName);
                                                }}
                                                aria-label={`Đổi tên ngăn ${sectionName}`}
                                                className="min-w-[24px] min-h-[24px] flex items-center justify-center p-1 text-slate-500 hover:text-blue-700 rounded"
                                                title="Đổi tên ngăn"
                                            >
                                                <Pencil size={11} aria-hidden="true" />
                                            </button>
                                        </>
                                    )}
                                </div>

                                <div className="flex items-center gap-1">
                                    {normalizedKpiLayout.sections.length > 1 && (
                                        <>
                                            <button
                                                type="button"
                                                disabled={secIdx === 0}
                                                onClick={() => kpiSecMgr.moveSection(sectionName, -1)}
                                                aria-label={`Đưa ngăn ${sectionName} lên trên`}
                                                className="min-w-[24px] min-h-[24px] flex items-center justify-center p-1 text-slate-500 hover:text-blue-900 disabled:opacity-30 rounded hover:bg-slate-100"
                                                title="Đưa ngăn lên trên"
                                            >
                                                <ArrowUp size={13} aria-hidden="true" />
                                            </button>
                                            <button
                                                type="button"
                                                disabled={secIdx === normalizedKpiLayout.sections.length - 1}
                                                onClick={() => kpiSecMgr.moveSection(sectionName, 1)}
                                                aria-label={`Đưa ngăn ${sectionName} xuống dưới`}
                                                className="min-w-[24px] min-h-[24px] flex items-center justify-center p-1 text-slate-500 hover:text-blue-900 disabled:opacity-30 rounded hover:bg-slate-100"
                                                title="Đưa ngăn xuống dưới"
                                            >
                                                <ArrowDown size={13} aria-hidden="true" />
                                            </button>
                                        </>
                                    )}
                                    <button
                                        type="button"
                                        onClick={() => openCreateKPIModal(sectionName)}
                                        className="px-2 py-1 bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-900 rounded text-[11px] font-bold flex items-center gap-1 transition-colors"
                                    >
                                        <Plus size={12} aria-hidden="true" /> KPI
                                    </button>
                                    {normalizedKpiLayout.sections.length > 1 && (
                                        <button
                                            type="button"
                                            onClick={() => kpiSecMgr.deleteSection(sectionName)}
                                            aria-label={`Xóa ngăn ${sectionName}`}
                                            className="min-w-[24px] min-h-[24px] flex items-center justify-center p-1 text-slate-500 hover:text-red-600 rounded hover:bg-red-50"
                                            title="Xóa ngăn này (các KPI sẽ được chuyển về ngăn đầu tiên)"
                                        >
                                            <Trash2 size={13} aria-hidden="true" />
                                        </button>
                                    )}
                                </div>
                            </div>

                            {!isCollapsed && (
                                <div className={`grid ${kpiGridCls} gap-3`}>
                                    {sectionKpis.map((kpi, kIdx) => (
                                        <KPIWidget
                                            key={kpi.id}
                                            config={kpi}
                                            data={data}
                                            density={normalizedKpiLayout.density}
                                            gridColumns={normalizedKpiLayout.columns}
                                            onInspect={onInspectKPI ? () => onInspectKPI(kpi) : undefined}
                                            onQuickExtract={() => handleQuickExtractKPI(kpi)}
                                            onDuplicate={duplicateKPI ? () => duplicateKPI(kpi) : undefined}
                                            onMovePrev={kIdx > 0 && reorderKPI ? () => reorderKPI(kpi.id, sectionKpis[kIdx - 1].id, sectionName) : undefined}
                                            onMoveNext={kIdx < sectionKpis.length - 1 && reorderKPI ? () => reorderKPI(kpi.id, sectionKpis[kIdx + 1].id, sectionName) : undefined}
                                            onEdit={() => openEditKPIModal(kpi)}
                                            onDelete={() => removeKPI(kpi.id)}
                                            isDragging={String(draggingKpiId) === String(kpi.id)}
                                            isDragOver={String(dragOverKpiId) === String(kpi.id) && String(draggingKpiId) !== String(kpi.id)}
                                            onDragStart={(e) => {
                                                e.stopPropagation();
                                                e.dataTransfer.effectAllowed = 'move';
                                                e.dataTransfer.setData('text/plain', `kpi:${kpi.id}`);
                                                setDraggingKpiId(kpi.id);
                                            }}
                                            onDragOver={(e) => {
                                                if (!draggingKpiId) return;
                                                e.preventDefault();
                                                e.stopPropagation();
                                                e.dataTransfer.dropEffect = 'move';
                                                if (dragOverKpiId !== kpi.id) setDragOverKpiId(kpi.id);
                                                if (dragOverKpiSection !== sectionName) setDragOverKpiSection(sectionName);
                                            }}
                                            onDragLeave={() => {
                                                if (dragOverKpiId === kpi.id) setDragOverKpiId(null);
                                            }}
                                            onDrop={(e) => {
                                                const srcId = parseDragId(e, draggingKpiId, 'kpi:');
                                                if (!srcId) return;
                                                e.preventDefault();
                                                e.stopPropagation();
                                                if (reorderKPI) reorderKPI(srcId, kpi.id, sectionName);
                                                setDraggingKpiId(null);
                                                setDragOverKpiId(null);
                                                setDragOverKpiSection(null);
                                            }}
                                            onDragEnd={() => {
                                                setDraggingKpiId(null);
                                                setDragOverKpiId(null);
                                                setDragOverKpiSection(null);
                                            }}
                                        />
                                    ))}
                                    <button
                                        onClick={() => openCreateKPIModal(sectionName)}
                                        className="p-3 rounded-xl border-2 border-dashed border-slate-300 flex flex-col items-center justify-center text-slate-500 hover:border-blue-500 hover:text-blue-700 transition-colors min-h-[88px]"
                                    >
                                        <Plus size={20} aria-hidden="true" />
                                        <span className="text-[11px] font-bold mt-1">
                                            {sectionKpis.length === 0 ? 'Kéo KPI vào đây hoặc bấm + Thêm' : 'Thêm KPI'}
                                        </span>
                                    </button>
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>

            {/* CHART TEMPLATES, SAVED CHARTS & LAYOUT BAR */}
            <div className="px-4 py-3 border-b border-slate-200 space-y-2.5 bg-white">
                <div className="flex flex-wrap gap-2 items-center">
                    <span className="text-xs font-bold text-slate-600 uppercase mr-1">Biểu đồ mẫu:</span>
                    {templates.map((t) => (
                        <button key={t.label} onClick={() => addChart({ x: t.x, y: ['count'], type: t.type || 'bar' })} className="px-3 py-1.5 rounded-full bg-slate-50 text-blue-800 text-xs font-medium hover:bg-blue-50 border border-slate-200 transition-colors">+ {t.label}</button>
                    ))}
                    <div className="h-6 w-px bg-slate-200 mx-1"></div>
                    <button onClick={() => addChart({ x: cols[0], y: 'count', type: 'bar' })} className="px-3 py-1.5 rounded-full bg-slate-800 text-white text-xs font-medium hover:bg-black transition-colors flex items-center gap-1"><Plus size={12} aria-hidden="true" /> Tùy chỉnh</button>
                    {normalizedChartLayout.sections.length > 1 && (
                        <select
                            aria-label="Ngăn đích khi thêm biểu đồ"
                            value={chartTargetSection}
                            onChange={(e) => setChartTargetSection(e.target.value)}
                            className="text-xs border border-slate-300 rounded-full px-2.5 py-1 bg-slate-50 text-slate-700 font-medium"
                            title="Ngăn đích khi bấm thêm biểu đồ nhanh"
                        >
                            {normalizedChartLayout.sections.map((sec) => (
                                <option key={sec} value={sec}>Vào ngăn: {sec}</option>
                            ))}
                        </select>
                    )}
                    {charts.length > 0 && <button onClick={() => setCharts([])} aria-label="Xóa tất cả biểu đồ" className="ml-auto text-red-600 hover:bg-red-50 p-2 rounded-full" title="Xóa tất cả biểu đồ"><Trash2 size={16} aria-hidden="true" /></button>}
                </div>

                <div className="flex flex-wrap gap-2 items-center">
                    <span className="text-xs font-bold text-emerald-700 uppercase mr-1 flex items-center gap-1">
                        <Bookmark size={12} aria-hidden="true" /> Mẫu đã lưu:
                    </span>
                    {quickSavedCharts.length > 0 ? (
                        <>
                            {quickSavedCharts.map((item) => (
                                <button
                                    key={item.id}
                                    onClick={() => onApplySavedChart && onApplySavedChart(item)}
                                    className="px-3 py-1 rounded-full bg-emerald-50 text-emerald-800 text-xs font-medium hover:bg-emerald-100 border border-emerald-200 transition-colors flex items-center gap-1"
                                    title={`${item.group || 'Chung'} · ${summarizePreset(item)}`}
                                >
                                    {item.pinned && <Pin size={10} className="text-amber-600" aria-hidden="true" />}
                                    <span>+ {item.name}</span>
                                </button>
                            ))}
                            {onOpenLibrary && (
                                <button
                                    onClick={() => onOpenLibrary('chart')}
                                    className="px-2.5 py-1 rounded-full bg-white text-slate-700 text-xs font-medium hover:bg-slate-100 border border-slate-200 tabular-nums"
                                >
                                    Thư viện ({savedChartPresets.length})
                                </button>
                            )}
                        </>
                    ) : (
                        <span className="text-xs text-slate-500">
                            Chưa có — bấm biểu tượng <BookmarkPlus size={12} className="inline mx-0.5 text-blue-600" aria-hidden="true" /> ở góc mỗi biểu đồ để lưu mẫu dùng lại
                        </span>
                    )}
                </div>

                {/* CHART LAYOUT DESIGNER TOOLBAR */}
                <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-indigo-900 flex items-center gap-1.5">
                            <LayoutGrid size={14} className="text-indigo-600" aria-hidden="true" /> Bố cục bảng biểu
                        </span>
                        <span className="hidden md:inline text-[11px] text-slate-500">
                            (Kéo tay cầm <GripVertical size={11} className="inline" aria-hidden="true" /> để sắp xếp · bấm <Maximize2 size={11} className="inline" aria-hidden="true" /> hoặc nhấp đúp để xem toàn màn hình)
                        </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg border border-slate-200">
                            <span className="text-[10px] font-bold text-slate-600 px-1.5">Cột:</span>
                            {[1, 2, 3].map((colCount) => (
                                <button
                                    key={colCount}
                                    type="button"
                                    onClick={() => chartSecMgr.setLayoutProp('columns', colCount)}
                                    className={`px-2 py-0.5 rounded text-[11px] font-bold transition-colors ${normalizedChartLayout.columns === colCount ? 'bg-indigo-700 text-white shadow-sm' : 'text-slate-600 hover:bg-white'}`}
                                >
                                    {colCount}
                                </button>
                            ))}
                        </div>

                        <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg border border-slate-200">
                            <span className="text-[10px] font-bold text-slate-600 px-1.5">Chiều cao:</span>
                            {[
                                { key: 'compact', label: 'Gọn' },
                                { key: 'normal', label: 'Vừa' },
                                { key: 'tall', label: 'Cao' }
                            ].map((opt) => (
                                <button
                                    key={opt.key}
                                    type="button"
                                    onClick={() => chartSecMgr.setLayoutProp('height', opt.key)}
                                    className={`px-2 py-0.5 rounded text-[11px] font-bold transition-colors ${normalizedChartLayout.height === opt.key ? 'bg-indigo-700 text-white shadow-sm' : 'text-slate-600 hover:bg-white'}`}
                                >
                                    {opt.label}
                                </button>
                            ))}
                        </div>

                        {isAddingChartSection ? (
                            <form
                                onSubmit={(e) => {
                                    e.preventDefault();
                                    if (chartSecMgr.addSection(newChartSectionName)) {
                                        setNewChartSectionName('');
                                        setIsAddingChartSection(false);
                                    }
                                }}
                                className="flex items-center gap-1"
                            >
                                <input
                                    type="text"
                                    autoFocus
                                    aria-label="Tên ngăn biểu đồ mới"
                                    value={newChartSectionName}
                                    onChange={(e) => setNewChartSectionName(e.target.value)}
                                    placeholder="Tên ngăn biểu đồ..."
                                    className="border border-indigo-400 rounded px-2 py-1 text-xs outline-none w-40 bg-white"
                                />
                                <button type="submit" className="px-2 py-1 bg-indigo-700 text-white rounded text-xs font-bold hover:bg-indigo-800">Tạo</button>
                                <button type="button" aria-label="Hủy tạo ngăn biểu đồ" onClick={() => { setIsAddingChartSection(false); setNewChartSectionName(''); }} className="p-1 text-slate-500 hover:text-slate-700"><X size={13} /></button>
                            </form>
                        ) : (
                            <button
                                type="button"
                                onClick={() => setIsAddingChartSection(true)}
                                className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-xs font-bold flex items-center gap-1 transition-colors"
                            >
                                <FolderPlus size={13} aria-hidden="true" /> + Chia ngăn bảng biểu
                            </button>
                        )}
                    </div>
                </div>
            </div>

            {/* CHART SECTIONS CANVAS */}
            <div className="flex-1 p-4 md:p-6 space-y-6 pb-20">
                {charts.length === 0 && normalizedChartLayout.sections.length === 1 ? (
                    <div className="h-full flex flex-col items-center justify-center text-slate-500 min-h-[220px]">
                        <BarChart3 size={48} className="mb-2 opacity-50" aria-hidden="true" />
                        <p>Chọn mẫu biểu đồ ở trên để bắt đầu phân tích</p>
                    </div>
                ) : (
                    normalizedChartLayout.sections.map((sectionName, secIdx) => {
                        const sectionCharts = charts.filter((c) => resolveItemSection(c, normalizedChartLayout.sections) === sectionName);
                        const isCollapsed = Boolean(normalizedChartLayout.collapsed?.[sectionName]);
                        const isSectionDropTarget = draggingChartId && dragOverChartSection === sectionName;
                        const showHeader = normalizedChartLayout.sections.length > 1 || charts.length > 0;

                        return (
                            <div
                                key={sectionName}
                                onDragOver={(e) => {
                                    if (!draggingChartId) return;
                                    e.preventDefault();
                                    if (dragOverChartSection !== sectionName) setDragOverChartSection(sectionName);
                                }}
                                onDragLeave={(e) => {
                                    if (!e.currentTarget.contains(e.relatedTarget) && dragOverChartSection === sectionName) {
                                        setDragOverChartSection(null);
                                    }
                                }}
                                onDrop={(e) => {
                                    const srcId = parseDragId(e, draggingChartId, 'chart:');
                                    if (!srcId) return;
                                    e.preventDefault();
                                    if (reorderChart) reorderChart(srcId, null, sectionName);
                                    setDraggingChartId(null);
                                    setDragOverChartId(null);
                                    setDragOverChartSection(null);
                                }}
                                className={`rounded-xl transition-all ${showHeader ? 'border p-3 md:p-4' : ''} ${isSectionDropTarget ? 'border-indigo-400 bg-indigo-50/40 ring-2 ring-indigo-200' : 'border-slate-200/80 bg-slate-50/60'}`}
                            >
                                {showHeader && (
                                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 mb-4 border-b border-slate-200/80">
                                        <div className="flex items-center gap-1.5 min-w-0">
                                            <button
                                                type="button"
                                                onClick={() => chartSecMgr.toggleCollapse(sectionName)}
                                                aria-label={isCollapsed ? `Mở ngăn ${sectionName}` : `Thu gọn ngăn ${sectionName}`}
                                                className="min-w-[24px] min-h-[24px] flex items-center justify-center p-1 text-slate-600 hover:text-indigo-900 rounded hover:bg-white"
                                                title={isCollapsed ? 'Mở ngăn' : 'Thu gọn ngăn'}
                                            >
                                                <ChevronDown size={15} className={`transition-transform ${isCollapsed ? '-rotate-90' : ''}`} aria-hidden="true" />
                                            </button>
                                            {renamingChartSection === sectionName ? (
                                                <form
                                                    onSubmit={(e) => {
                                                        e.preventDefault();
                                                        chartSecMgr.renameSection(sectionName, renameChartSectionVal);
                                                        setRenamingChartSection(null);
                                                    }}
                                                    className="flex items-center gap-1"
                                                >
                                                    <input
                                                        type="text"
                                                        autoFocus
                                                        aria-label="Tên mới của ngăn biểu đồ"
                                                        value={renameChartSectionVal}
                                                        onChange={(e) => setRenameChartSectionVal(e.target.value)}
                                                        className="border border-indigo-400 rounded px-2 py-0.5 text-xs font-bold text-indigo-900 outline-none bg-white"
                                                    />
                                                    <button type="submit" className="px-2 py-0.5 bg-indigo-700 text-white rounded text-[11px] font-bold">Lưu</button>
                                                    <button type="button" aria-label="Hủy đổi tên ngăn" onClick={() => setRenamingChartSection(null)} className="text-slate-500 hover:text-slate-700 p-0.5"><X size={12} /></button>
                                                </form>
                                            ) : (
                                                <>
                                                    <span
                                                        onDoubleClick={() => {
                                                            setRenamingChartSection(sectionName);
                                                            setRenameChartSectionVal(sectionName);
                                                        }}
                                                        className="text-xs font-bold uppercase tracking-wide text-slate-700 cursor-pointer hover:text-indigo-900"
                                                        title="Nhấp đúp để đổi tên ngăn"
                                                    >
                                                        {sectionName}
                                                    </span>
                                                    <span className="text-[11px] font-semibold bg-white border border-slate-200 text-slate-600 px-1.5 py-0.5 rounded-full tabular-nums">
                                                        {sectionCharts.length}
                                                    </span>
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setRenamingChartSection(sectionName);
                                                            setRenameChartSectionVal(sectionName);
                                                        }}
                                                        aria-label={`Đổi tên ngăn ${sectionName}`}
                                                        className="min-w-[24px] min-h-[24px] flex items-center justify-center p-1 text-slate-500 hover:text-indigo-700 rounded"
                                                        title="Đổi tên ngăn"
                                                    >
                                                        <Pencil size={11} aria-hidden="true" />
                                                    </button>
                                                </>
                                            )}
                                        </div>

                                        <div className="flex items-center gap-1">
                                            {normalizedChartLayout.sections.length > 1 && (
                                                <>
                                                    <button
                                                        type="button"
                                                        disabled={secIdx === 0}
                                                        onClick={() => chartSecMgr.moveSection(sectionName, -1)}
                                                        aria-label={`Đưa ngăn ${sectionName} lên trên`}
                                                        className="min-w-[24px] min-h-[24px] flex items-center justify-center p-1 text-slate-500 hover:text-indigo-900 disabled:opacity-30 rounded hover:bg-white"
                                                        title="Đưa ngăn lên trên"
                                                    >
                                                        <ArrowUp size={13} aria-hidden="true" />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        disabled={secIdx === normalizedChartLayout.sections.length - 1}
                                                        onClick={() => chartSecMgr.moveSection(sectionName, 1)}
                                                        aria-label={`Đưa ngăn ${sectionName} xuống dưới`}
                                                        className="min-w-[24px] min-h-[24px] flex items-center justify-center p-1 text-slate-500 hover:text-indigo-900 disabled:opacity-30 rounded hover:bg-white"
                                                        title="Đưa ngăn xuống dưới"
                                                    >
                                                        <ArrowDown size={13} aria-hidden="true" />
                                                    </button>
                                                </>
                                            )}
                                            <button
                                                type="button"
                                                onClick={() => addChart({ x: cols[0], y: 'count', type: 'bar' }, sectionName)}
                                                className="px-2 py-1 bg-white border border-slate-200 hover:bg-indigo-50 text-slate-700 hover:text-indigo-900 rounded text-[11px] font-bold flex items-center gap-1 transition-colors"
                                            >
                                                <Plus size={12} aria-hidden="true" /> Biểu đồ
                                            </button>
                                            {normalizedChartLayout.sections.length > 1 && (
                                                <button
                                                    type="button"
                                                    onClick={() => chartSecMgr.deleteSection(sectionName)}
                                                    aria-label={`Xóa ngăn ${sectionName}`}
                                                    className="min-w-[24px] min-h-[24px] flex items-center justify-center p-1 text-slate-500 hover:text-red-600 rounded hover:bg-red-50"
                                                    title="Xóa ngăn này (các biểu đồ sẽ được chuyển về ngăn đầu tiên)"
                                                >
                                                    <Trash2 size={13} aria-hidden="true" />
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                )}

                                {!isCollapsed && (
                                    sectionCharts.length === 0 ? (
                                        <div className="py-10 border-2 border-dashed border-slate-300 rounded-xl flex flex-col items-center justify-center text-slate-500 text-xs">
                                            <p>Kéo biểu đồ từ ngăn khác thả vào đây hoặc bấm <strong>+ Biểu đồ</strong></p>
                                        </div>
                                    ) : (
                                        <div className={`grid ${chartGridCls} gap-5`}>
                                            {sectionCharts.map((chart, cIdx) => (
                                                <ChartCard
                                                    key={chart.id}
                                                    config={chart}
                                                    data={data}
                                                    heightPreset={normalizedChartLayout.height}
                                                    gridColumns={normalizedChartLayout.columns}
                                                    sections={normalizedChartLayout.sections}
                                                    onDelete={() => removeChart(chart.id)}
                                                    onUpdate={(newData) => onUpdate(chart.id, newData)}
                                                    onSaveChart={onSaveChartRequest}
                                                    onDuplicate={duplicateChart ? () => duplicateChart(chart) : undefined}
                                                    onMovePrev={cIdx > 0 && reorderChart ? () => reorderChart(chart.id, sectionCharts[cIdx - 1].id, sectionName) : undefined}
                                                    onMoveNext={cIdx < sectionCharts.length - 1 && reorderChart ? () => reorderChart(chart.id, sectionCharts[cIdx + 1].id, sectionName) : undefined}
                                                    onFullscreen={(id) => setFullscreenChartId(id)}
                                                    onExtractData={setExtractContext}
                                                    isDragging={String(draggingChartId) === String(chart.id)}
                                                    isDragOver={String(dragOverChartId) === String(chart.id) && String(draggingChartId) !== String(chart.id)}
                                                    onDragStart={(e) => {
                                                        e.stopPropagation();
                                                        e.dataTransfer.effectAllowed = 'move';
                                                        e.dataTransfer.setData('text/plain', `chart:${chart.id}`);
                                                        setDraggingChartId(chart.id);
                                                    }}
                                                    onDragOver={(e) => {
                                                        if (!draggingChartId) return;
                                                        e.preventDefault();
                                                        e.stopPropagation();
                                                        e.dataTransfer.dropEffect = 'move';
                                                        if (dragOverChartId !== chart.id) setDragOverChartId(chart.id);
                                                        if (dragOverChartSection !== sectionName) setDragOverChartSection(sectionName);
                                                    }}
                                                    onDragLeave={() => {
                                                        if (dragOverChartId === chart.id) setDragOverChartId(null);
                                                    }}
                                                    onDrop={(e) => {
                                                        const srcId = parseDragId(e, draggingChartId, 'chart:');
                                                        if (!srcId) return;
                                                        e.preventDefault();
                                                        e.stopPropagation();
                                                        if (reorderChart) reorderChart(srcId, chart.id, sectionName);
                                                        setDraggingChartId(null);
                                                        setDragOverChartId(null);
                                                        setDragOverChartSection(null);
                                                    }}
                                                    onDragEnd={() => {
                                                        setDraggingChartId(null);
                                                        setDragOverChartId(null);
                                                        setDragOverChartSection(null);
                                                    }}
                                                />
                                            ))}
                                        </div>
                                    )
                                )}
                            </div>
                        );
                    })
                )}
            </div>

            {/* CHART FULLSCREEN MODAL */}
            {fullscreenChart && (
                <div
                    role="dialog"
                    aria-modal="true"
                    aria-label="Xem biểu đồ toàn màn hình"
                    className="fixed inset-0 z-50 bg-slate-900/75 backdrop-blur-sm p-2 sm:p-5 flex items-center justify-center"
                    onClick={() => setFullscreenChartId(null)}
                >
                    <div
                        ref={fullscreenDialogRef}
                        tabIndex={-1}
                        className="w-full max-w-[1440px] h-[92vh] flex flex-col outline-none"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <ChartCard
                            config={fullscreenChart}
                            data={data}
                            isFullscreenModal
                            onCloseFullscreen={() => setFullscreenChartId(null)}
                            onExtractData={setExtractContext}
                            onUpdate={(newData) => onUpdate(fullscreenChart.id, newData)}
                            onSaveChart={onSaveChartRequest}
                            onDuplicate={duplicateChart ? () => duplicateChart(fullscreenChart) : undefined}
                            sections={normalizedChartLayout.sections}
                        />
                    </div>
                </div>
            )}

            {/* KPI MODAL */}
            {isKPIModalOpen && (
                <div role="dialog" aria-modal="true" aria-label={editingKPIId ? 'Chỉnh sửa chỉ số KPI' : 'Tạo chỉ số KPI mới'} className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm" onClick={() => setIsKPIModalOpen(false)}>
                    <div ref={kpiDialogRef} tabIndex={-1} className="bg-white w-full max-w-2xl rounded-xl shadow-2xl border border-slate-200 overflow-hidden max-h-[90vh] flex flex-col outline-none" onClick={(e) => e.stopPropagation()}>
                        <div className="px-5 py-4 border-b border-slate-100 bg-slate-50 flex justify-between items-center">
                            <h3 className="font-bold text-base text-blue-900">
                                {editingKPIId ? 'Chỉnh sửa chỉ số KPI' : 'Tạo chỉ số KPI mới'}
                            </h3>
                            <button onClick={() => setIsKPIModalOpen(false)} aria-label="Đóng hộp thoại KPI" className="p-1.5 hover:bg-slate-200 rounded-full text-slate-600">
                                <X size={18} />
                            </button>
                        </div>

                        <form onSubmit={handleSaveKPI} className="p-5 space-y-4 overflow-y-auto text-sm">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                    <label htmlFor="kpi-title-input" className="text-xs font-bold text-slate-600 block mb-1">Tên chỉ số</label>
                                    <input
                                        id="kpi-title-input"
                                        ref={kpiTitleInputRef}
                                        type="text"
                                        className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                                        placeholder="VD: SV thôi học & bảo lưu"
                                        value={kpiForm.title}
                                        onChange={(e) => setKpiForm({ ...kpiForm, title: e.target.value })}
                                    />
                                </div>
                                <div>
                                    <label htmlFor="kpi-op-select" className="text-xs font-bold text-slate-600 block mb-1">Phép tính</label>
                                    <select
                                        id="kpi-op-select"
                                        className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white focus:ring-2 focus:ring-blue-500 outline-none"
                                        value={kpiForm.operation}
                                        onChange={(e) => setKpiForm({ ...kpiForm, operation: e.target.value })}
                                    >
                                        <option value="count_match">Đếm số lượng (thỏa tiêu chí)</option>
                                        <option value="percent_match">Tính tỷ lệ % (thỏa tiêu chí)</option>
                                        <option value="avg">Tính trung bình cộng</option>
                                        <option value="sum">Tính tổng cộng (Sum)</option>
                                    </select>
                                </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                    <label htmlFor="kpi-section-select" className="text-xs font-bold text-slate-600 block mb-1">Thuộc ngăn</label>
                                    <select
                                        id="kpi-section-select"
                                        className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white focus:ring-2 focus:ring-blue-500 outline-none"
                                        value={kpiForm.section || normalizedKpiLayout.sections[0]}
                                        onChange={(e) => setKpiForm({ ...kpiForm, section: e.target.value })}
                                    >
                                        {normalizedKpiLayout.sections.map((sec) => (
                                            <option key={sec} value={sec}>{sec}</option>
                                        ))}
                                    </select>
                                </div>
                                <div>
                                    <label className="text-xs font-bold text-slate-600 block mb-1">Độ rộng thẻ</label>
                                    <div className="grid grid-cols-3 gap-1.5">
                                        {[
                                            { val: 1, label: '1 ô (Chuẩn)' },
                                            { val: 2, label: '2 ô (Vừa)' },
                                            { val: 3, label: '3 ô (Rộng)' }
                                        ].map((opt) => {
                                            const active = (Number(kpiForm.span) || 1) === opt.val;
                                            return (
                                                <button
                                                    key={opt.val}
                                                    type="button"
                                                    onClick={() => setKpiForm({ ...kpiForm, span: opt.val })}
                                                    className={`py-2 px-2 rounded-lg border text-xs font-bold transition-colors ${active ? 'bg-blue-900 text-white border-blue-900 shadow-sm' : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'}`}
                                                >
                                                    {opt.label}
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                            </div>

                            {(kpiForm.operation === 'avg' || kpiForm.operation === 'sum') && (
                                <div>
                                    <label htmlFor="kpi-agg-col-select" className="text-xs font-bold text-slate-600 block mb-1">
                                        Cột cần tính {kpiForm.operation === 'avg' ? 'trung bình' : 'tổng'}
                                    </label>
                                    <select
                                        id="kpi-agg-col-select"
                                        className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white"
                                        value={kpiForm.column}
                                        onChange={(e) => setKpiForm({ ...kpiForm, column: e.target.value })}
                                    >
                                        {kpiForm.column && !cols.includes(kpiForm.column) && (
                                            <option value={kpiForm.column}>{kpiForm.column} (không có trong bảng này)</option>
                                        )}
                                        {cols.map((c) => <option key={c} value={c}>{c}</option>)}
                                    </select>
                                </div>
                            )}

                            <div>
                                <div className="flex items-center justify-between mb-1.5">
                                    <label className="text-xs font-bold text-slate-600">Màu sắc thẻ KPI</label>
                                    <span className="text-[11px] font-medium text-slate-600">
                                        {kpiForm.color === 'custom'
                                            ? `Màu tùy chọn (${normalizeHexColor(kpiForm.customColor)})`
                                            : (KPI_COLOR_THEMES[kpiForm.color]?.label || 'Xanh dương')}
                                    </span>
                                </div>
                                <div className="flex flex-wrap items-center gap-2 p-2.5 bg-slate-50 border border-slate-200 rounded-xl">
                                    {Object.entries(KPI_COLOR_THEMES).map(([colorKey, theme]) => {
                                        const selected = (kpiForm.color || 'blue') === colorKey;
                                        return (
                                            <button
                                                key={colorKey}
                                                type="button"
                                                aria-label={`Chọn màu ${theme.label}`}
                                                onClick={() => setKpiForm({ ...kpiForm, color: colorKey })}
                                                title={theme.label}
                                                className={`w-7 h-7 rounded-full flex items-center justify-center transition-transform ${theme.swatch} ${selected ? 'ring-2 ring-offset-2 ring-slate-800 scale-110 shadow-sm' : 'opacity-85 hover:opacity-100 hover:scale-105'}`}
                                            >
                                                {selected && <Check size={13} className="text-white" strokeWidth={3} aria-hidden="true" />}
                                            </button>
                                        );
                                    })}
                                    <label
                                        className={`h-7 px-2.5 rounded-full border text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-all bg-white ${kpiForm.color === 'custom' ? 'ring-2 ring-offset-1 ring-slate-800 border-slate-400 text-slate-800' : 'border-slate-300 text-slate-600 hover:bg-slate-100'}`}
                                        title="Chọn màu tùy thích bất kỳ"
                                    >
                                        <input
                                            type="color"
                                            aria-label="Chọn mã màu tùy chọn"
                                            value={normalizeHexColor(kpiForm.customColor)}
                                            onChange={(e) => setKpiForm({ ...kpiForm, color: 'custom', customColor: e.target.value })}
                                            className="w-4 h-4 p-0 border-0 bg-transparent cursor-pointer rounded-full"
                                        />
                                        <span>Tùy chọn</span>
                                    </label>
                                </div>
                            </div>

                            <div className="space-y-2 pt-1">
                                <div className="flex justify-between items-center gap-2">
                                    <div>
                                        <label className="text-xs font-bold text-slate-600">
                                            Tiêu chí / Giá trị mục tiêu
                                        </label>
                                        <p className="text-[11px] text-slate-500">
                                            Chọn nhiều giá trị bằng dấu phẩy / chấm phẩy hoặc bấm nút danh sách <List size={11} className="inline text-blue-600" aria-hidden="true" /> ; thêm nhiều dòng bằng &quot;+ Thêm tiêu chí&quot;. Dùng <strong>Bằng tuyệt đối</strong> để tránh lẫn từ gần giống.
                                        </p>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={addKPICondition}
                                        className="px-2.5 py-1.5 bg-blue-50 text-blue-800 border border-blue-200 rounded-lg text-xs font-bold hover:bg-blue-100 flex items-center gap-1 shrink-0"
                                    >
                                        <Plus size={13} aria-hidden="true" /> Thêm tiêu chí
                                    </button>
                                </div>

                                <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                                    {kpiForm.conditions.length === 0 ? (
                                        <div className="p-3 text-center text-xs text-slate-500 bg-slate-50 rounded-lg border border-dashed border-slate-200">
                                            Không có tiêu chí lọc — KPI sẽ tính trên toàn bộ dữ liệu hiện tại.
                                        </div>
                                    ) : (
                                        kpiForm.conditions.map((cond, idx) => {
                                            const matchInfo = kpiConditionDiagnostics[cond.id] || null;
                                            const isNoValueCond = NO_VALUE_CONDITIONS.has(cond.condition);
                                            const isMissingCol = Boolean(cond.column) && cols.length > 0 && !cols.includes(cond.column);
                                            return (
                                                <div key={cond.id} className="space-y-1">
                                                    <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
                                                        <div className="w-[78px] shrink-0">
                                                            {idx > 0 ? (
                                                                <select
                                                                    aria-label="Toán tử kết hợp điều kiện"
                                                                    value={cond.operator || 'OR'}
                                                                    onChange={(e) => updateKPICondition(cond.id, 'operator', e.target.value)}
                                                                    className="w-full border border-slate-300 bg-white rounded px-1.5 py-1.5 text-xs font-bold text-blue-900"
                                                                >
                                                                    <option value="OR">HOẶC</option>
                                                                    <option value="AND">VÀ</option>
                                                                </select>
                                                            ) : (
                                                                <span className="block text-center text-[11px] font-mono text-slate-500">Nếu</span>
                                                            )}
                                                        </div>

                                                        <select
                                                            aria-label="Cột điều kiện"
                                                            className={`sm:w-32 border rounded px-2 py-1.5 text-xs bg-white ${isMissingCol ? 'border-red-400 text-red-700' : 'border-slate-300'}`}
                                                            value={cond.column}
                                                            onChange={(e) => updateKPICondition(cond.id, 'column', e.target.value)}
                                                        >
                                                            {isMissingCol && (
                                                                <option value={cond.column}>{cond.column} (không có trong bảng này)</option>
                                                            )}
                                                            {cols.map((c) => <option key={c} value={c}>{c}</option>)}
                                                        </select>

                                                        <select
                                                            aria-label="Kiểu so sánh"
                                                            className="sm:w-36 border border-slate-300 rounded px-2 py-1.5 text-xs bg-white"
                                                            value={cond.condition}
                                                            onChange={(e) => updateKPICondition(cond.id, 'condition', e.target.value)}
                                                        >
                                                            <option value="contains">Chứa từ khóa</option>
                                                            <option value="equals">Bằng tuyệt đối (=)</option>
                                                            <option value="not_contains">Không chứa</option>
                                                            <option value="not_equals">Khác (≠)</option>
                                                            <option value="starts">Bắt đầu với</option>
                                                            <option value="is_empty">Trống (rỗng)</option>
                                                            <option value="is_not_empty">Không trống</option>
                                                            <option value="lt">Nhỏ hơn (&lt;)</option>
                                                            <option value="lte">Nhỏ hơn/bằng (≤)</option>
                                                            <option value="gt">Lớn hơn (&gt;)</option>
                                                            <option value="gte">Lớn hơn/bằng (≥)</option>
                                                        </select>

                                                        <div className="flex-1 flex gap-1 min-w-[140px]">
                                                            {isNoValueCond ? (
                                                                <div className="flex-1 px-2.5 py-1.5 rounded border border-dashed border-slate-300 bg-slate-100 text-[11px] text-slate-500 italic">
                                                                    Không cần nhập giá trị
                                                                </div>
                                                            ) : (
                                                                <>
                                                                    <input
                                                                        type="text"
                                                                        aria-label="Giá trị tiêu chí"
                                                                        className="flex-1 min-w-0 border border-slate-300 rounded px-2.5 py-1.5 text-xs bg-white focus:ring-2 focus:ring-blue-500 outline-none"
                                                                        placeholder="VD: Buộc thôi học, Thôi học"
                                                                        value={cond.value}
                                                                        onChange={(e) => updateKPICondition(cond.id, 'value', e.target.value)}
                                                                    />
                                                                    <button
                                                                        type="button"
                                                                        aria-label="Chọn giá trị từ danh sách cột"
                                                                        onClick={() => setKpiSuggestionCondId(cond.id)}
                                                                        className="p-1.5 border border-slate-300 rounded bg-white hover:bg-blue-50 text-blue-700 shrink-0"
                                                                        title="Chọn nhiều giá trị có sẵn từ cột"
                                                                    >
                                                                        <List size={14} aria-hidden="true" />
                                                                    </button>
                                                                </>
                                                            )}
                                                        </div>

                                                        <button
                                                            type="button"
                                                            onClick={() => removeKPICondition(cond.id)}
                                                            aria-label="Xóa tiêu chí"
                                                            className="p-1.5 text-slate-500 hover:text-red-600 self-end sm:self-center shrink-0"
                                                            title="Xóa tiêu chí này"
                                                        >
                                                            <Trash2 size={14} aria-hidden="true" />
                                                        </button>
                                                    </div>

                                                    {matchInfo && (
                                                        matchInfo.invalidNumber ? (
                                                            <div className="px-2.5 py-1.5 rounded bg-amber-50 border border-amber-200 text-[11px] text-amber-900 flex items-center gap-1.5">
                                                                <AlertTriangle size={13} className="text-amber-600 shrink-0" aria-hidden="true" />
                                                                <span>Giá trị &quot;{cond.value}&quot; không phải số hợp lệ để so sánh (VD: 2.5 hoặc 2,5).</span>
                                                            </div>
                                                        ) : matchInfo.suggestExactSwitch ? (
                                                            <div className="px-2.5 py-1.5 rounded bg-amber-50 border border-amber-200 text-[11px] text-amber-900 flex flex-wrap items-center justify-between gap-2">
                                                                <div className="flex items-start gap-1.5 min-w-0">
                                                                    <AlertTriangle size={13} className="text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
                                                                    {matchInfo.suggestedCondition === 'not_equals' ? (
                                                                        <span>
                                                                            Đang dùng <strong>Không chứa</strong> nên loại luôn{' '}
                                                                            {matchInfo.excludedGroups.slice(0, 3).map((g) => `"${g.label}" (${g.count.toLocaleString('vi-VN')})`).join(', ')}
                                                                            {matchInfo.excludedGroups.length > 3 ? ` +${matchInfo.excludedGroups.length - 3} nhóm` : ''} (loại {matchInfo.excludedTotal.toLocaleString('vi-VN')}, còn <strong>{matchInfo.matchedTotal.toLocaleString('vi-VN')} SV</strong>).
                                                                        </span>
                                                                    ) : (
                                                                        <span>
                                                                            Đang dùng <strong>Chứa từ khóa</strong> nên gộp{' '}
                                                                            {matchInfo.groups.slice(0, 3).map((g) => `"${g.label}" (${g.count.toLocaleString('vi-VN')})`).join(', ')}
                                                                            {matchInfo.groups.length > 3 ? ` +${matchInfo.groups.length - 3} nhóm` : ''} = <strong>{matchInfo.matchedTotal.toLocaleString('vi-VN')} SV</strong>.
                                                                        </span>
                                                                    )}
                                                                </div>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => updateKPICondition(cond.id, 'condition', matchInfo.suggestedCondition || 'equals')}
                                                                    className="shrink-0 px-2 py-0.5 bg-amber-600 hover:bg-amber-700 text-white rounded text-[11px] font-semibold transition-colors"
                                                                >
                                                                    {matchInfo.suggestedCondition === 'not_equals' ? 'Chỉ loại đúng giá trị (≠)' : 'Chỉ lấy đúng giá trị (=)'}
                                                                </button>
                                                            </div>
                                                        ) : (
                                                            <div className="px-2.5 py-1 rounded bg-slate-50 border border-slate-200 text-[11px] text-slate-600">
                                                                {matchInfo.matchedTotal === 0 ? (
                                                                    <span>Khớp <strong>0</strong> SV — kiểm tra lại giá trị hoặc bấm nút danh sách để chọn.</span>
                                                                ) : (
                                                                    <span>
                                                                        Khớp <strong className="tabular-nums">{matchInfo.matchedTotal.toLocaleString('vi-VN')}</strong> SV:{' '}
                                                                        {matchInfo.groups.slice(0, 3).map((g) => `"${g.label}" (${g.count.toLocaleString('vi-VN')})`).join(', ')}
                                                                        {matchInfo.groups.length > 3 ? ` +${matchInfo.groups.length - 3} nhóm` : ''}
                                                                    </span>
                                                                )}
                                                            </div>
                                                        )
                                                    )}
                                                </div>
                                            );
                                        })
                                    )}
                                </div>
                                {(() => {
                                    const kpiLogicSummary = formatConditionLogicSummary(kpiForm.conditions, KPI_OPERATOR_LABELS);
                                    if (!kpiLogicSummary) return null;
                                    const showWarn = kpiLogicSummary.hasMixedOperators || kpiLogicSummary.sameColumnAndConflict;
                                    return (
                                        <div className={`px-2.5 py-1.5 rounded border text-[11px] ${showWarn ? 'bg-amber-50 border-amber-200 text-amber-800' : 'bg-slate-50 border-slate-200 text-slate-600'}`}>
                                            <div><strong>Thứ tự gộp:</strong> {kpiLogicSummary.expr}</div>
                                            {kpiLogicSummary.sameColumnAndConflict && (
                                                <div className="text-[10px] text-amber-800 font-medium mt-0.5">
                                                    Cảnh báo: Nhiều dòng cùng cột &quot;{kpiLogicSummary.sameColumnAndConflict}&quot; đang nối bằng VÀ có điều kiện mâu thuẫn (ra 0 SV). Hãy đổi thành HOẶC hoặc chỉnh lại tiêu chí.
                                                </div>
                                            )}
                                            {kpiLogicSummary.hasMixedOperators && (
                                                <div className="text-[10px] text-amber-700 mt-0.5">
                                                    Lưu ý: điều kiện VÀ/HOẶC được gộp lần lượt từ trên xuống. Để lọc nhiều giá trị trong cùng một cột, nên gộp vào cùng 1 dòng.
                                                </div>
                                            )}
                                        </div>
                                    );
                                })()}
                                {kpiFormPreview && (
                                    <div className="px-3 py-2 rounded-lg bg-blue-50/80 border border-blue-200 flex items-center justify-between gap-3">
                                        <span className="text-[11px] font-semibold text-blue-900">Xem trước kết quả KPI:</span>
                                        <span className="text-sm font-black text-blue-900 tabular-nums">
                                            {kpiFormPreview.value}{kpiFormPreview.suffix ? ` ${kpiFormPreview.suffix}` : ''}
                                            {kpiFormPreview.extra ? <span className="text-[11px] font-medium text-blue-700 ml-1.5">({kpiFormPreview.extra})</span> : null}
                                        </span>
                                    </div>
                                )}
                            </div>

                            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                                <button
                                    type="button"
                                    onClick={() => setIsKPIModalOpen(false)}
                                    className="px-4 py-2 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100"
                                >
                                    Hủy
                                </button>
                                <button
                                    type="submit"
                                    className="px-5 py-2 bg-blue-900 text-white rounded-lg text-xs font-bold hover:bg-blue-800 shadow-sm flex items-center gap-1.5"
                                >
                                    <Check size={15} aria-hidden="true" /> {editingKPIId ? 'Lưu thay đổi' : 'Thêm KPI'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            <MultiValueSelectModal
                isOpen={!!kpiSuggestionCondId}
                onClose={() => setKpiSuggestionCondId(null)}
                options={kpiSuggestionData.options}
                optionCounts={kpiSuggestionData.counts}
                initialValue={activeKPISuggestionCond?.value || ''}
                currentCondition={activeKPISuggestionCond?.condition}
                onSave={(valStr, suggestedCond) => {
                    if (kpiSuggestionCondId) {
                        const nextCondition = typeof suggestedCond === 'string'
                            ? suggestedCond
                            : suggestedCond
                                ? 'equals'
                                : null;
                        setKpiForm((prev) => ({
                            ...prev,
                            conditions: prev.conditions.map((c) =>
                                c.id === kpiSuggestionCondId
                                    ? { ...c, value: valStr, ...(nextCondition ? { condition: nextCondition } : {}) }
                                    : c
                            )
                        }));
                        setKpiSuggestionCondId(null);
                    }
                }}
                title={`Chọn giá trị: ${activeKPISuggestionCond?.column || ''}`}
                zIndexClass="z-[60]"
            />

            <QuickExtractModal
                isOpen={Boolean(extractContext)}
                onClose={() => setExtractContext(null)}
                extractContext={extractContext}
                allColumns={cols}
                defaultVisibleCols={visibleCols}
                onOpenInTable={(label, rows, chosenCols) => {
                    setFullscreenChartId(null);
                    if (onDrilldownRows) onDrilldownRows(label, rows, chosenCols);
                }}
                onApplyToQueryFilter={(rules, label) => {
                    setFullscreenChartId(null);
                    if (onApplyExtractToQuery) onApplyExtractToQuery(rules, label);
                }}
                onNotify={onNotify}
            />
        </div>
    );
};
