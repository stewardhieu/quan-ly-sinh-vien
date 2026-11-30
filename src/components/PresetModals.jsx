import React, { useState, useEffect, useMemo, useRef } from 'react';
import { motion } from 'framer-motion';
import {
    Bookmark, BookmarkPlus, BookmarkCheck, Pin, PinOff, Clock, Tag, Layers,
    CopyPlus, Search, X, Play, Pencil, Trash2, Check, RefreshCw, Cloud,
    Filter, BarChart3, LayoutTemplate, AlertCircle, Save
} from 'lucide-react';
import { DEFAULT_PRESET_GROUPS, formatDateTimeVN } from '../presetStorage';
import { checkSmartMatch, isConditionActive } from '../filterUtils';
import { useDialogFocus } from './DialogShell';

const KIND_META = {
    view: {
        label: 'View hoàn chỉnh',
        shortLabel: 'View',
        badgeClass: 'bg-blue-100 text-blue-800 border-blue-200',
        Icon: LayoutTemplate
    },
    chart: {
        label: 'Mẫu biểu đồ',
        shortLabel: 'Biểu đồ',
        badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
        Icon: BarChart3
    },
    filter: {
        label: 'Bộ tiêu chí lọc',
        shortLabel: 'Bộ lọc',
        badgeClass: 'bg-amber-100 text-amber-800 border-amber-200',
        Icon: Filter
    }
};

const CHART_TYPE_LABELS = {
    bar: 'Cột',
    bar_horizontal: 'Cột ngang',
    line: 'Đường',
    pie: 'Tròn',
    area: 'Vùng'
};

export const summarizePreset = (preset) => {
    const p = preset?.payload || {};
    if (preset.kind === 'chart' && p.chart) {
        const c = p.chart;
        const typeLabel = CHART_TYPE_LABELS[c.type] || 'Cột';
        const seg = c.segmentBy ? ` × ${c.segmentBy}` : '';
        return `Biểu đồ ${typeLabel}: ${c.x || '(Chưa chọn cột)'}${seg}`;
    }

    const parts = [];
    const colCount = p.queryConfig?.selectedCols?.length || 0;
    const activeFilters = (p.queryConfig?.filters || []).filter(isConditionActive).length;
    const hasBulk = Boolean(p.queryConfig?.bulkFilter?.values?.trim() && p.queryConfig?.bulkFilter?.column);

    if (colCount > 0) parts.push(`${colCount} cột`);
    if (activeFilters > 0) parts.push(`${activeFilters} điều kiện`);
    if (hasBulk) parts.push('Lọc DS Excel');
    if (p.sortRules?.length > 0) parts.push(`${p.sortRules.length} sắp xếp`);

    if (preset.kind === 'view') {
        const chartCount = p.charts?.length || 0;
        const kpiCount = p.kpis?.length || 0;
        parts.push(`${chartCount} biểu đồ`);
        if (kpiCount > 0) parts.push(`${kpiCount} KPI`);
    }

    return parts.length > 0 ? parts.join(' · ') : 'Cấu hình trống';
};

export const SavePresetModal = ({
    isOpen,
    onClose,
    onSave,
    initialData,
    existingGroups = [],
    summaryText = '',
    existingPresets = [],
    defaultTargetId = null
}) => {
    const [saveAction, setSaveAction] = useState('new');
    const [targetPresetId, setTargetPresetId] = useState('');
    const [kind, setKind] = useState('view');
    const [name, setName] = useState('');
    const [group, setGroup] = useState('Chung');
    const [note, setNote] = useState('');
    const [pinned, setPinned] = useState(false);
    const [updatePayloadOnEdit, setUpdatePayloadOnEdit] = useState(false);
    const [error, setError] = useState('');
    const inputRef = useRef(null);
    const dialogRef = useDialogFocus({ isOpen, onClose, initialFocusRef: inputRef });

    const isEditingMetadata = initialData?.mode === 'edit';
    const isChartLocked = initialData?.lockKind === 'chart' || initialData?.kind === 'chart';

    const overwriteCandidates = useMemo(
        () => existingPresets.filter((p) => p.kind === kind),
        [existingPresets, kind]
    );

    const applyCandidateMetadata = (presetObj) => {
        if (!presetObj) return;
        setName(presetObj.name || '');
        setGroup(presetObj.group || 'Chung');
        setNote(presetObj.note || '');
        setPinned(Boolean(presetObj.pinned));
    };

    useEffect(() => {
        if (!isOpen) return;
        const initAction = initialData?.initialAction === 'overwrite' ? 'overwrite' : 'new';
        const initKind = initialData?.kind || 'view';
        setSaveAction(initAction);
        setKind(initKind);
        setUpdatePayloadOnEdit(false);
        setError('');

        if (initAction === 'overwrite') {
            const candidates = existingPresets.filter((p) => p.kind === initKind);
            const preferred = candidates.find((p) => p.id === (initialData?.targetId || defaultTargetId)) || candidates[0];
            if (preferred) {
                setTargetPresetId(preferred.id);
                applyCandidateMetadata(preferred);
            } else {
                setSaveAction('new');
                setTargetPresetId('');
                setName(initialData?.name || '');
                setGroup(initialData?.group || 'Chung');
                setNote(initialData?.note || '');
                setPinned(Boolean(initialData?.pinned));
            }
        } else {
            setTargetPresetId('');
            setName(initialData?.name || '');
            setGroup(initialData?.group || 'Chung');
            setNote(initialData?.note || '');
            setPinned(Boolean(initialData?.pinned));
        }

        if (isOpen) {
            setError('');
        }
    }, [isOpen, initialData, existingPresets, defaultTargetId]);

    const handleSwitchAction = (nextAction) => {
        setSaveAction(nextAction);
        setError('');
        if (nextAction === 'overwrite') {
            const preferred = overwriteCandidates.find((p) => p.id === (targetPresetId || defaultTargetId)) || overwriteCandidates[0];
            if (preferred) {
                setTargetPresetId(preferred.id);
                applyCandidateMetadata(preferred);
            }
        } else {
            setName(initialData?.name || '');
            setGroup(initialData?.group || 'Chung');
            setNote(initialData?.note || '');
            setPinned(Boolean(initialData?.pinned));
        }
    };

    const handleKindChange = (nextKind) => {
        setKind(nextKind);
        setError('');
        if (saveAction === 'overwrite') {
            const candidates = existingPresets.filter((p) => p.kind === nextKind);
            const preferred = candidates.find((p) => p.id === defaultTargetId) || candidates[0];
            if (preferred) {
                setTargetPresetId(preferred.id);
                applyCandidateMetadata(preferred);
            } else {
                setTargetPresetId('');
            }
        }
    };

    const handleTargetSelect = (id) => {
        setTargetPresetId(id);
        const found = overwriteCandidates.find((p) => p.id === id);
        if (found) applyCandidateMetadata(found);
    };

    const suggestedGroups = useMemo(() => {
        const merged = new Set([...existingGroups, ...DEFAULT_PRESET_GROUPS]);
        return Array.from(merged).filter(Boolean);
    }, [existingGroups]);

    if (!isOpen) return null;

    const handleSubmit = (e) => {
        e.preventDefault();
        if (saveAction === 'overwrite' && !isEditingMetadata) {
            if (!targetPresetId) {
                setError('Vui lòng chọn mẫu cần cập nhật đè.');
                return;
            }
        }
        const trimmedName = name.trim();
        if (!trimmedName) {
            setError('Vui lòng nhập tên gợi nhớ cho mẫu.');
            inputRef.current?.focus();
            return;
        }
        onSave({
            saveAction: isEditingMetadata ? 'edit' : saveAction,
            targetPresetId,
            updatePayload: isEditingMetadata ? updatePayloadOnEdit : true,
            kind,
            name: trimmedName,
            group: group.trim() || 'Chung',
            note: note.trim(),
            pinned
        });
        onClose();
    };

    const modalTitle = isEditingMetadata
        ? 'Chỉnh sửa mẫu đã lưu'
        : isChartLocked
            ? 'Lưu mẫu biểu đồ vào thư viện'
            : initialData?.mode === 'save_as'
                ? 'Lưu thành bản mẫu mới'
                : 'Lưu hoặc Cập nhật View / Bộ lọc';

    return (
        <div
            role="dialog"
            aria-modal="true"
            aria-label={modalTitle}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
            onClick={onClose}
        >
            <motion.div
                ref={dialogRef}
                tabIndex={-1}
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="bg-white w-full max-w-md rounded-xl shadow-2xl border border-slate-200 overflow-hidden max-h-[92vh] flex flex-col outline-none"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="px-5 py-4 border-b border-slate-100 flex justify-between items-center bg-slate-50">
                    <h3 className="font-bold text-blue-900 flex items-center gap-2 text-base">
                        <BookmarkPlus size={18} aria-hidden="true" /> {modalTitle}
                    </h3>
                    <button onClick={onClose} aria-label="Đóng hộp thoại" className="p-1.5 hover:bg-slate-200 rounded-full text-slate-600">
                        <X size={18} />
                    </button>
                </div>

                <form onSubmit={handleSubmit} className="p-5 space-y-4 text-sm overflow-y-auto">
                    {!isEditingMetadata && existingPresets.length > 0 && initialData?.mode !== 'save_as' && (
                        <div className="grid grid-cols-2 p-1 bg-slate-100 rounded-lg border border-slate-200">
                            <button
                                type="button"
                                onClick={() => handleSwitchAction('new')}
                                className={`py-1.5 px-3 rounded-md text-xs font-bold transition-all ${saveAction === 'new' ? 'bg-white text-blue-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                            >
                                + Lưu mẫu mới
                            </button>
                            <button
                                type="button"
                                onClick={() => handleSwitchAction('overwrite')}
                                className={`py-1.5 px-3 rounded-md text-xs font-bold transition-all ${saveAction === 'overwrite' ? 'bg-white text-amber-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                            >
                                ↻ Cập nhật mẫu đã có
                            </button>
                        </div>
                    )}

                    {!isEditingMetadata && !isChartLocked && (
                        <div>
                            <label className="block text-xs font-bold text-slate-500 uppercase mb-1.5">
                                Loại dữ liệu lưu
                            </label>
                            <div className="grid grid-cols-2 gap-2">
                                <button
                                    type="button"
                                    onClick={() => handleKindChange('view')}
                                    className={`p-2.5 rounded-lg border text-left transition-all ${kind === 'view' ? 'border-blue-600 bg-blue-50 text-blue-900 ring-1 ring-blue-600' : 'border-slate-200 hover:bg-slate-50 text-slate-600'}`}
                                >
                                    <div className="font-bold text-xs flex items-center gap-1.5">
                                        <LayoutTemplate size={14} /> View hoàn chỉnh
                                    </div>
                                    <div className="text-[11px] opacity-75 mt-0.5">
                                        Bộ lọc + Cột + KPI + Biểu đồ
                                    </div>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => handleKindChange('filter')}
                                    className={`p-2.5 rounded-lg border text-left transition-all ${kind === 'filter' ? 'border-amber-600 bg-amber-50 text-amber-900 ring-1 ring-amber-600' : 'border-slate-200 hover:bg-slate-50 text-slate-600'}`}
                                >
                                    <div className="font-bold text-xs flex items-center gap-1.5">
                                        <Filter size={14} /> Chỉ bộ tiêu chí lọc
                                    </div>
                                    <div className="text-[11px] opacity-75 mt-0.5">
                                        Cột hiển thị + Điều kiện + Sort
                                    </div>
                                </button>
                            </div>
                        </div>
                    )}

                    {!isEditingMetadata && saveAction === 'overwrite' && (
                        <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-lg space-y-1.5">
                            <label className="block text-xs font-bold text-amber-900">
                                Chọn mẫu muốn cập nhật đè:
                            </label>
                            {overwriteCandidates.length > 0 ? (
                                <select
                                    value={targetPresetId}
                                    onChange={(e) => handleTargetSelect(e.target.value)}
                                    className="w-full px-3 py-2 border border-amber-300 rounded-lg text-xs font-semibold bg-white text-slate-800 focus:ring-2 focus:ring-amber-500 outline-none"
                                >
                                    {overwriteCandidates.map((c) => (
                                        <option key={c.id} value={c.id}>
                                            [{c.group || 'Chung'}] {c.name} (Sửa: {formatDateTimeVN(c.updatedAt || c.createdAt)})
                                        </option>
                                    ))}
                                </select>
                            ) : (
                                <p className="text-xs text-amber-800">
                                    Chưa có {KIND_META[kind]?.label?.toLowerCase()} nào để cập nhật. Hãy chuyển sang tab &quot;Lưu mẫu mới&quot;.
                                </p>
                            )}
                        </div>
                    )}

                    {summaryText && (
                        <div className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600">
                            <span className="font-semibold text-slate-700">
                                {saveAction === 'overwrite' ? 'Cấu hình hiện tại sẽ ghi đè: ' : 'Nội dung: '}
                            </span>
                            {summaryText}
                        </div>
                    )}

                    {isEditingMetadata && kind !== 'chart' && (
                        <label className="flex items-start gap-2.5 p-2.5 rounded-lg border border-amber-200 bg-amber-50/60 cursor-pointer hover:bg-amber-50 transition-colors">
                            <input
                                type="checkbox"
                                checked={updatePayloadOnEdit}
                                onChange={(e) => setUpdatePayloadOnEdit(e.target.checked)}
                                className="rounded text-amber-700 focus:ring-amber-700 mt-0.5"
                            />
                            <div className="text-xs">
                                <div className="font-bold text-amber-900">
                                    Đồng thời cập nhật đè cấu hình hiện tại vào mẫu này
                                </div>
                                <div className="text-[11px] text-amber-700 mt-0.5">
                                    Lưu lại bộ lọc, cột, sắp xếp, biểu đồ &amp; KPI đang hiển thị trên màn hình
                                </div>
                            </div>
                        </label>
                    )}

                    <div>
                        <label className="block text-xs font-bold text-slate-600 mb-1">
                            Tên gợi nhớ <span className="text-red-500">*</span>
                        </label>
                        <input
                            ref={inputRef}
                            type="text"
                            value={name}
                            onChange={(e) => {
                                setName(e.target.value);
                                if (error) setError('');
                            }}
                            placeholder={
                                kind === 'chart'
                                    ? 'VD: SV theo Khóa và Khoa'
                                    : 'VD: Thống kê quy mô SV chính quy'
                            }
                            className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-sm"
                        />
                        {error && <p className="text-xs text-red-500 mt-1">{error}</p>}
                    </div>

                    <div>
                        <label className="block text-xs font-bold text-slate-600 mb-1">
                            Nhóm / Danh mục
                        </label>
                        <input
                            type="text"
                            value={group}
                            onChange={(e) => setGroup(e.target.value)}
                            placeholder="Nhập hoặc chọn nhóm bên dưới..."
                            className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-sm"
                        />
                        <div className="flex flex-wrap gap-1.5 mt-2">
                            {suggestedGroups.map((g) => (
                                <button
                                    key={g}
                                    type="button"
                                    onClick={() => setGroup(g)}
                                    className={`px-2.5 py-1 rounded-full text-[11px] border transition-colors ${group === g ? 'bg-blue-900 text-white border-blue-900 font-semibold' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'}`}
                                >
                                    {g}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div>
                        <label className="block text-xs font-bold text-slate-600 mb-1">
                            Ghi chú (tùy chọn)
                        </label>
                        <textarea
                            rows={2}
                            value={note}
                            onChange={(e) => setNote(e.target.value)}
                            placeholder="VD: Dùng để báo cáo giao ban thứ 2 hàng tuần..."
                            className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-xs resize-none"
                        />
                    </div>

                    <label className="flex items-center gap-2.5 p-2.5 rounded-lg border border-slate-200 bg-slate-50 cursor-pointer hover:bg-blue-50/40 transition-colors">
                        <input
                            type="checkbox"
                            checked={pinned}
                            onChange={(e) => setPinned(e.target.checked)}
                            className="rounded text-blue-900 focus:ring-blue-900"
                        />
                        <Pin size={14} className={pinned ? 'text-blue-700' : 'text-slate-400'} />
                        <span className="text-xs font-medium text-slate-700">
                            Ghim lên thanh truy cập nhanh
                        </span>
                    </label>

                    <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                        <button
                            type="button"
                            onClick={onClose}
                            className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg"
                        >
                            Hủy
                        </button>
                        <button
                            type="submit"
                            disabled={saveAction === 'overwrite' && overwriteCandidates.length === 0}
                            className={`px-4 py-2 text-xs font-bold text-white rounded-lg flex items-center gap-1.5 shadow-sm disabled:opacity-50 ${saveAction === 'overwrite' ? 'bg-amber-700 hover:bg-amber-800' : 'bg-blue-900 hover:bg-blue-800'}`}
                        >
                            {saveAction === 'overwrite' ? <Save size={15} /> : <Check size={15} />}
                            {isEditingMetadata
                                ? 'Lưu thay đổi'
                                : saveAction === 'overwrite'
                                    ? 'Cập nhật đè mẫu này'
                                    : 'Lưu mẫu mới'}
                        </button>
                    </div>
                </form>
            </motion.div>
        </div>
    );
};

export const SavedLibraryModal = ({
    isOpen,
    onClose,
    presets,
    activeViewId,
    syncStatus,
    syncError,
    onSyncNow,
    onApplyPreset,
    onOverwritePreset,
    onEditPreset,
    onDuplicatePreset,
    onTogglePin,
    onDeletePreset,
    onOpenSaveCurrent,
    initialKindFilter = 'all'
}) => {
    const [kindFilter, setKindFilter] = useState(initialKindFilter);
    const [groupFilter, setGroupFilter] = useState('all');
    const [searchTerm, setSearchTerm] = useState('');
    const [sortOrder, setSortOrder] = useState('updated_desc');
    const [confirmDeleteId, setConfirmDeleteId] = useState(null);
    const [confirmOverwriteId, setConfirmOverwriteId] = useState(null);
    const searchRef = useRef(null);
    const dialogRef = useDialogFocus({ isOpen, onClose, initialFocusRef: searchRef });

    useEffect(() => {
        if (!isOpen) return;
        setKindFilter(initialKindFilter || 'all');
        setConfirmDeleteId(null);
        setConfirmOverwriteId(null);
        if (!isOpen) return;
        setKindFilter(initialKindFilter || 'all');
        setConfirmDeleteId(null);
        setConfirmOverwriteId(null);
    }, [isOpen, initialKindFilter]);

    const countsByKind = useMemo(() => {
        const counts = { all: presets.length, view: 0, chart: 0, filter: 0 };
        presets.forEach((p) => {
            if (counts[p.kind] !== undefined) counts[p.kind] += 1;
        });
        return counts;
    }, [presets]);

    const groupStats = useMemo(() => {
        const map = new Map();
        presets
            .filter((p) => kindFilter === 'all' || p.kind === kindFilter)
            .forEach((p) => {
                const g = p.group || 'Chung';
                map.set(g, (map.get(g) || 0) + 1);
            });
        return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0], 'vi'));
    }, [presets, kindFilter]);

    useEffect(() => {
        if (groupFilter !== 'all' && !groupStats.some(([g]) => g === groupFilter)) {
            setGroupFilter('all');
        }
    }, [groupStats, groupFilter]);

    const filteredPresets = useMemo(() => {
        const kw = searchTerm.trim();
        const list = presets.filter((item) => {
            if (kindFilter !== 'all' && item.kind !== kindFilter) return false;
            if (groupFilter !== 'all' && (item.group || 'Chung') !== groupFilter) return false;
            if (!kw) return true;
            const hay = `${item.name} ${item.group || ''} ${item.note || ''} ${summarizePreset(item)}`;
            return checkSmartMatch(hay, kw);
        });

        return [...list].sort((a, b) => {
            if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
            if (sortOrder === 'name_asc') {
                return (a.name || '').localeCompare(b.name || '', 'vi', { numeric: true });
            }
            if (sortOrder === 'created_desc') {
                return (new Date(b.createdAt || 0).getTime() || 0) - (new Date(a.createdAt || 0).getTime() || 0);
            }
            return (new Date(b.updatedAt || b.createdAt || 0).getTime() || 0) -
                (new Date(a.updatedAt || a.createdAt || 0).getTime() || 0);
        });
    }, [presets, kindFilter, groupFilter, searchTerm, sortOrder]);

    if (!isOpen) return null;

    return (
        <div
            role="dialog"
            aria-modal="true"
            aria-label="Thư viện View và Mẫu Biểu đồ"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 md:p-6 backdrop-blur-sm"
            onClick={onClose}
        >
            <motion.div
                ref={dialogRef}
                tabIndex={-1}
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.96 }}
                className="bg-white w-full max-w-4xl rounded-2xl shadow-2xl border border-slate-200 flex flex-col max-h-[88vh] overflow-hidden outline-none"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Header */}
                <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex flex-wrap justify-between items-center gap-3">
                    <div className="flex items-center gap-2.5">
                        <div className="p-2 bg-blue-900 text-white rounded-lg">
                            <Bookmark size={18} />
                        </div>
                        <div>
                            <h3 className="font-bold text-blue-900 text-base">
                                Thư viện View & Mẫu Biểu đồ
                            </h3>
                            <p className="text-xs text-slate-500">
                                Áp dụng nhanh, cập nhật đè cấu hình hiện tại hoặc quản lý nhóm mẫu
                            </p>
                        </div>
                    </div>

                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={onSyncNow}
                            disabled={syncStatus === 'syncing'}
                            className={`px-2.5 py-1.5 rounded-lg border text-xs flex items-center gap-1.5 transition-colors ${syncError ? 'bg-red-50 text-red-700 border-red-200' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'}`}
                            title={syncError || 'Đồng bộ với Google Drive cá nhân (_PKA_SAVED_VIEWS_V1)'}
                        >
                            {syncStatus === 'syncing' ? (
                                <RefreshCw size={13} className="animate-spin text-blue-600" />
                            ) : syncError ? (
                                <AlertCircle size={13} className="text-red-500" />
                            ) : (
                                <Cloud size={13} className="text-green-600" />
                            )}
                            <span className="hidden sm:inline">
                                {syncStatus === 'syncing'
                                    ? 'Đang đồng bộ...'
                                    : syncError
                                        ? 'Lỗi đồng bộ'
                                        : 'Đồng bộ Drive'}
                            </span>
                        </button>

                        <button
                            type="button"
                            onClick={() => {
                                onClose();
                                onOpenSaveCurrent();
                            }}
                            className="px-3 py-1.5 bg-blue-900 text-white rounded-lg text-xs font-bold hover:bg-blue-800 flex items-center gap-1.5"
                        >
                            <BookmarkPlus size={14} /> Lưu / Cập nhật
                        </button>

                        <button
                            type="button"
                            onClick={onClose}
                            aria-label="Đóng thư viện mẫu"
                            className="p-1.5 hover:bg-slate-200 rounded-full text-slate-600"
                        >
                            <X size={18} />
                        </button>
                    </div>
                </div>

                {/* Filters Bar */}
                <div className="px-5 py-3 border-b border-slate-100 bg-white space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap gap-1.5">
                            {[
                                { id: 'all', label: 'Tất cả' },
                                { id: 'view', label: 'View hoàn chỉnh' },
                                { id: 'chart', label: 'Mẫu biểu đồ' },
                                { id: 'filter', label: 'Bộ tiêu chí lọc' }
                            ].map((tab) => (
                                <button
                                    key={tab.id}
                                    type="button"
                                    onClick={() => setKindFilter(tab.id)}
                                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 ${kindFilter === tab.id ? 'bg-blue-900 text-white shadow-sm' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
                                >
                                    <span>{tab.label}</span>
                                    <span className={`px-1.5 py-0.2 rounded-full text-[10px] ${kindFilter === tab.id ? 'bg-blue-700 text-white' : 'bg-white text-slate-500'}`}>
                                        {countsByKind[tab.id]}
                                    </span>
                                </button>
                            ))}
                        </div>

                        <div className="flex items-center gap-2 w-full sm:w-auto">
                            <div className="relative flex-1 sm:w-56">
                                <Search size={14} className="absolute left-2.5 top-2 text-slate-500" aria-hidden="true" />
                                <input
                                    ref={searchRef}
                                    type="text"
                                    aria-label="Tìm tên, nhóm, ghi chú"
                                    value={searchTerm}
                                    onChange={(e) => setSearchTerm(e.target.value)}
                                    placeholder="Tìm tên, nhóm, ghi chú..."
                                    className="w-full pl-8 pr-7 py-1.5 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-blue-500 outline-none"
                                />
                                {searchTerm && (
                                    <button
                                        type="button"
                                        aria-label="Xóa từ khóa tìm kiếm"
                                        onClick={() => setSearchTerm('')}
                                        className="absolute right-2 top-2 text-slate-500 hover:text-red-600"
                                    >
                                        <X size={13} />
                                    </button>
                                )}
                            </div>
                            <select
                                aria-label="Sắp xếp thư viện mẫu"
                                value={sortOrder}
                                onChange={(e) => setSortOrder(e.target.value)}
                                className="border border-slate-300 rounded-lg px-2 py-1.5 text-xs text-slate-700 bg-white"
                            >
                                <option value="updated_desc">Mới sửa gần nhất</option>
                                <option value="created_desc">Mới tạo</option>
                                <option value="name_asc">Tên A → Z</option>
                            </select>
                        </div>
                    </div>

                    {groupStats.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                            <span className="text-[11px] font-bold text-slate-500 uppercase flex items-center gap-1 mr-1">
                                <Layers size={12} aria-hidden="true" /> Nhóm:
                            </span>
                            <button
                                type="button"
                                onClick={() => setGroupFilter('all')}
                                className={`px-2.5 py-0.5 rounded-full text-[11px] border transition-colors ${groupFilter === 'all' ? 'bg-slate-800 text-white border-slate-800 font-semibold' : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'}`}
                            >
                                Tất cả
                            </button>
                            {groupStats.map(([gName, gCount]) => (
                                <button
                                    key={gName}
                                    type="button"
                                    onClick={() => setGroupFilter(gName)}
                                    className={`px-2.5 py-0.5 rounded-full text-[11px] border transition-colors flex items-center gap-1 ${groupFilter === gName ? 'bg-blue-100 text-blue-900 border-blue-300 font-semibold' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}
                                >
                                    <Tag size={10} /> {gName} ({gCount})
                                </button>
                            ))}
                        </div>
                    )}
                </div>

                {/* Preset List */}
                <div className="flex-1 overflow-y-auto p-4 md:p-5 bg-slate-50">
                    {filteredPresets.length === 0 ? (
                        <div className="h-56 flex flex-col items-center justify-center text-slate-500 text-center px-4">
                            <BookmarkCheck size={40} className="mb-2 opacity-35" aria-hidden="true" />
                            <p className="text-sm font-semibold text-slate-500">
                                {presets.length === 0
                                    ? 'Chưa có mẫu nào được lưu'
                                    : 'Không tìm thấy mẫu phù hợp với bộ lọc'}
                            </p>
                            <p className="text-xs mt-1 max-w-md">
                                {presets.length === 0
                                    ? 'Hãy thiết lập bộ lọc, biểu đồ ưng ý rồi bấm "Lưu View" hoặc biểu tượng lưu trên từng biểu đồ để dùng lại nhanh ở các phiên sau.'
                                    : 'Thử xóa từ khóa tìm kiếm hoặc chọn "Tất cả nhóm".'}
                            </p>
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                            {filteredPresets.map((item) => {
                                const meta = KIND_META[item.kind] || KIND_META.view;
                                const KindIcon = meta.Icon;
                                const isActive = activeViewId === item.id;
                                const isConfirmingDelete = confirmDeleteId === item.id;
                                const isConfirmingOverwrite = confirmOverwriteId === item.id;

                                return (
                                    <div
                                        key={item.id}
                                        className={`bg-white rounded-xl border p-4 flex flex-col justify-between gap-3 transition-all shadow-sm hover:shadow-md ${isActive ? 'border-blue-500 ring-1 ring-blue-500' : 'border-slate-200'}`}
                                    >
                                        <div className="space-y-2">
                                            <div className="flex items-start justify-between gap-2">
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border ${meta.badgeClass}`}>
                                                        <KindIcon size={11} /> {meta.shortLabel}
                                                    </span>
                                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium bg-slate-100 text-slate-600 border border-slate-200">
                                                        <Tag size={10} /> {item.group || 'Chung'}
                                                    </span>
                                                    {isActive && (
                                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-green-100 text-green-800 border border-green-200">
                                                            Đang mở
                                                        </span>
                                                    )}
                                                </div>

                                                <button
                                                    type="button"
                                                    onClick={() => onTogglePin(item.id)}
                                                    aria-label={item.pinned ? `Bỏ ghim ${item.name}` : `Ghim ${item.name}`}
                                                    className={`p-1.5 rounded-lg transition-colors ${item.pinned ? 'text-amber-700 bg-amber-50 hover:bg-amber-100' : 'text-slate-500 hover:text-slate-700 hover:bg-slate-100'}`}
                                                    title={item.pinned ? 'Bỏ ghim khỏi thanh nhanh' : 'Ghim lên thanh nhanh'}
                                                >
                                                    {item.pinned ? <Pin size={14} aria-hidden="true" /> : <PinOff size={14} aria-hidden="true" />}
                                                </button>
                                            </div>

                                            <div>
                                                <h4 className="font-bold text-slate-800 text-sm leading-snug">
                                                    {item.name}
                                                </h4>
                                                {item.note && (
                                                    <p className="text-xs text-slate-500 mt-1 line-clamp-2">
                                                        {item.note}
                                                    </p>
                                                )}
                                            </div>

                                            <div className="text-[11px] text-slate-600 bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-100">
                                                {summarizePreset(item)}
                                            </div>
                                        </div>

                                        <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                                            <div className="text-[11px] text-slate-500 space-y-0.5">
                                                <div className="flex items-center gap-1" title={`Tạo lúc: ${formatDateTimeVN(item.createdAt)}`}>
                                                    <Clock size={10} aria-hidden="true" /> Sửa: {formatDateTimeVN(item.updatedAt || item.createdAt)}
                                                </div>
                                                {item.sourceName && (
                                                    <div className="truncate max-w-[160px]" title={`Tạo từ nguồn: ${item.sourceName}`}>
                                                        Nguồn: {item.sourceName}
                                                    </div>
                                                )}
                                            </div>

                                            <div className="flex flex-wrap items-center gap-1">
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        onApplyPreset(item);
                                                        onClose();
                                                    }}
                                                    className="px-2.5 py-1.5 bg-blue-900 text-white rounded-lg text-xs font-bold hover:bg-blue-800 flex items-center gap-1 transition-colors"
                                                >
                                                    <Play size={12} fill="currentColor" />
                                                    {item.kind === 'chart' ? 'Thêm vào' : 'Áp dụng'}
                                                </button>

                                                {(item.kind === 'view' || item.kind === 'filter') && onOverwritePreset && (
                                                    isConfirmingOverwrite ? (
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                onOverwritePreset(item);
                                                                setConfirmOverwriteId(null);
                                                            }}
                                                            className="px-2 py-1.5 bg-amber-600 text-white rounded-lg text-[11px] font-bold hover:bg-amber-700 flex items-center gap-1"
                                                            title="Xác nhận lưu đè bộ lọc & biểu đồ hiện tại vào mẫu này"
                                                        >
                                                            <Save size={12} /> Lưu đè?
                                                        </button>
                                                    ) : (
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                setConfirmOverwriteId(item.id);
                                                                setConfirmDeleteId(null);
                                                            }}
                                                            className="px-2 py-1.5 bg-amber-50 text-amber-800 border border-amber-200 rounded-lg text-xs font-semibold hover:bg-amber-100 flex items-center gap-1 transition-colors"
                                                            title="Cập nhật bộ lọc / biểu đồ hiện tại vào mẫu này"
                                                        >
                                                            <Save size={12} /> Cập nhật
                                                        </button>
                                                    )
                                                )}

                                                <button
                                                    type="button"
                                                    onClick={() => onEditPreset(item)}
                                                    className="p-1.5 text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded-lg transition-colors"
                                                    title="Sửa tên / nhóm / ghi chú"
                                                >
                                                    <Pencil size={14} />
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => onDuplicatePreset(item)}
                                                    className="p-1.5 text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg transition-colors"
                                                    title="Nhân bản mẫu"
                                                >
                                                    <CopyPlus size={14} />
                                                </button>
                                                {isConfirmingDelete ? (
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            onDeletePreset(item.id);
                                                            setConfirmDeleteId(null);
                                                        }}
                                                        className="px-2 py-1 bg-red-600 text-white rounded-lg text-[11px] font-bold hover:bg-red-700"
                                                    >
                                                        Xác nhận?
                                                    </button>
                                                ) : (
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setConfirmDeleteId(item.id);
                                                            setConfirmOverwriteId(null);
                                                        }}
                                                        aria-label={`Xóa mẫu ${item.name}`}
                                                        className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                                                        title="Xóa mẫu"
                                                    >
                                                        <Trash2 size={14} />
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            </motion.div>
        </div>
    );
};
