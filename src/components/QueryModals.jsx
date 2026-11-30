import React, { useState, useEffect, useMemo, useRef } from 'react';
import { motion } from 'framer-motion';
import { Search, X, CheckSquare, Square, ListFilter, Plus, Trash2 } from 'lucide-react';
import {
    checkSmartMatch,
    formatMultiSelectValues,
    parseMultiSelectInitialValues
} from '../filterUtils';
import { useDialogFocus } from './DialogShell';

export const ColumnSelectorModal = ({ isOpen, onClose, columns, onSelect, title = 'Chọn cột dữ liệu' }) => {
    const [searchTerm, setSearchTerm] = useState('');
    const inputRef = useRef(null);
    const dialogRef = useDialogFocus({ isOpen, onClose, initialFocusRef: inputRef });

    useEffect(() => {
        if (isOpen) setSearchTerm('');
    }, [isOpen]);

    if (!isOpen) return null;
    const filteredCols = columns.filter((c) => checkSmartMatch(c, searchTerm));

    return (
        <div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm" onClick={onClose}>
            <motion.div ref={dialogRef} tabIndex={-1} initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} className="bg-white w-full max-w-md rounded-xl shadow-2xl flex flex-col max-h-[80vh] outline-none" onClick={(e) => e.stopPropagation()}>
                <div className="p-4 border-b border-slate-100 flex justify-between items-center">
                    <h3 className="font-bold text-blue-900">{title}</h3>
                    <button onClick={onClose} aria-label="Đóng hộp thoại" className="p-1.5 hover:bg-slate-100 rounded-full"><X size={20} /></button>
                </div>
                <div className="p-3 bg-slate-50 border-b border-slate-100">
                    <div className="relative">
                        <Search size={16} className="absolute left-3 top-2.5 text-slate-500" aria-hidden="true" />
                        <input ref={inputRef} type="text" className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none" placeholder="Tìm kiếm tên cột..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} />
                    </div>
                </div>
                <div className="flex-1 overflow-y-auto p-2">
                    {filteredCols.length > 0 ? (
                        <div className="grid grid-cols-1 gap-1">
                            {filteredCols.map((col) => (
                                <button key={col} onClick={() => { onSelect(col); onClose(); }} className="text-left px-4 py-3 hover:bg-blue-50 rounded-lg text-sm text-slate-700 hover:text-blue-900 transition-colors flex items-center gap-2">
                                    <div className="w-1.5 h-1.5 rounded-full bg-slate-400 shrink-0" />
                                    {col}
                                </button>
                            ))}
                        </div>
                    ) : (
                        <div className="p-8 text-center text-slate-500 text-sm">Không tìm thấy cột nào</div>
                    )}
                </div>
            </motion.div>
        </div>
    );
};

export const MultiValueSelectModal = ({ isOpen, onClose, options, optionCounts = null, initialValue, currentCondition, onSave, title = 'Chọn giá trị', zIndexClass = 'z-50' }) => {
    const [searchTerm, setSearchTerm] = useState('');
    const [selected, setSelected] = useState(new Set());
    const [preferExactMode, setPreferExactMode] = useState(true);
    const wasOpenRef = useRef(false);
    const inputRef = useRef(null);
    const dialogRef = useDialogFocus({ isOpen, onClose, initialFocusRef: inputRef });

    const isSubstringCondition = currentCondition === 'contains' || currentCondition === 'not_contains';

    useEffect(() => {
        if (isOpen && !wasOpenRef.current) {
            setSelected(new Set(parseMultiSelectInitialValues(initialValue, options)));
            setPreferExactMode(isSubstringCondition);
            setSearchTerm('');
        }
        wasOpenRef.current = isOpen;
    }, [isOpen, initialValue, options, isSubstringCondition]);

    const handleConfirm = () => {
        const valueString = formatMultiSelectValues(selected);
        const suggestedCondition =
            preferExactMode && selected.size > 0
                ? currentCondition === 'contains'
                    ? 'equals'
                    : currentCondition === 'not_contains'
                        ? 'not_equals'
                        : null
                : null;
        onSave(valueString, suggestedCondition);
        onClose();
    };

    useEffect(() => {
        if (!isOpen) return;
        const handleKeyDown = (e) => {
            if (e.key === 'Enter') {
                if (e.target?.tagName === 'BUTTON') return;
                e.stopPropagation();
                handleConfirm();
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    });

    const allMatchedOptions = useMemo(() => {
        if (!searchTerm.trim()) return options;
        return options.filter((opt) => checkSmartMatch(opt, searchTerm));
    }, [options, searchTerm]);
    const filteredOptions = allMatchedOptions.slice(0, 250);

    const toggleSelection = (val) => {
        const newSet = new Set(selected);
        if (newSet.has(val)) newSet.delete(val); else newSet.add(val);
        setSelected(newSet);
    };

    if (!isOpen) return null;

    return (
        <div role="dialog" aria-modal="true" aria-label={title} className={`fixed inset-0 ${zIndexClass} flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm`} onClick={onClose}>
            <motion.div ref={dialogRef} tabIndex={-1} initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} className="bg-white w-full max-w-md rounded-xl shadow-2xl flex flex-col max-h-[85vh] outline-none" onClick={(e) => e.stopPropagation()}>
                <div className="p-4 border-b border-slate-100 flex justify-between items-center">
                    <h3 className="font-bold text-blue-900">{title}</h3>
                    <div className="flex gap-2">
                        <button onClick={handleConfirm} className="px-3 py-1 bg-blue-900 text-white text-xs rounded hover:bg-blue-800">Xác nhận (Enter)</button>
                        <button onClick={onClose} aria-label="Đóng hộp thoại" className="p-1.5 hover:bg-slate-100 rounded-full" title="Esc"><X size={20} /></button>
                    </div>
                </div>

                <div className="p-3 bg-slate-50 border-b border-slate-100">
                    <div className="relative">
                        <Search size={16} className="absolute left-3 top-2.5 text-slate-500" aria-hidden="true" />
                        <input ref={inputRef} type="text" className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none" placeholder="Tìm kiếm..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} />
                    </div>
                    {isSubstringCondition && (
                        <label className="mt-2 flex items-start gap-2 p-2 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-900 cursor-pointer">
                            <input
                                type="checkbox"
                                checked={preferExactMode}
                                onChange={(e) => setPreferExactMode(e.target.checked)}
                                className="mt-0.5 rounded text-blue-900 focus:ring-blue-900 shrink-0"
                            />
                            <span>
                                {currentCondition === 'not_contains' ? (
                                    <>
                                        <strong>Lọc &quot;Khác (≠)&quot; cho các mục đã chọn</strong>
                                        <span className="block text-[11px] text-blue-700/90">
                                            Tránh loại nhầm giá trị có từ giống nhau (VD: loại &quot;Thôi học&quot; không loại nhầm &quot;Buộc thôi học&quot;)
                                        </span>
                                    </>
                                ) : (
                                    <>
                                        <strong>Lọc &quot;Bằng tuyệt đối (=)&quot; cho các mục đã chọn</strong>
                                        <span className="block text-[11px] text-blue-700/90">
                                            Tránh lẫn giá trị có từ giống nhau (VD: chọn &quot;Thôi học&quot; không bị lẫn &quot;Buộc thôi học&quot;)
                                        </span>
                                    </>
                                )}
                            </span>
                        </label>
                    )}
                    <div className="flex justify-between items-center gap-2 mt-2 text-xs text-slate-600">
                        <span className="tabular-nums">Đã chọn: {selected.size}</span>
                        <div className="flex items-center gap-3">
                            {allMatchedOptions.length > 0 && allMatchedOptions.length <= 250 && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        const next = new Set(selected);
                                        allMatchedOptions.forEach((opt) => next.add(opt));
                                        setSelected(next);
                                    }}
                                    className="text-blue-700 hover:underline font-medium"
                                >
                                    {searchTerm.trim() ? `Chọn tất cả khớp (${allMatchedOptions.length})` : `Chọn tất cả (${allMatchedOptions.length})`}
                                </button>
                            )}
                            <button type="button" onClick={() => setSelected(new Set())} className="text-red-600 hover:underline">Bỏ chọn hết</button>
                        </div>
                    </div>
                </div>
                <div className="flex-1 overflow-y-auto p-2">
                    {filteredOptions.length > 0 ? (
                        <div className="grid grid-cols-1 gap-1">
                            {filteredOptions.map((opt) => {
                                const optCount = optionCounts ? optionCounts[opt] : undefined;
                                return (
                                    <button type="button" key={opt} onClick={() => toggleSelection(opt)} className={`w-full text-left flex items-center justify-between gap-3 px-4 py-2.5 rounded-lg text-sm cursor-pointer transition-colors ${selected.has(opt) ? 'bg-blue-50 text-blue-900 font-medium' : 'hover:bg-slate-50 text-slate-700'}`}>
                                        <span className="flex items-center gap-3 min-w-0">
                                            {selected.has(opt) ? <CheckSquare size={18} className="text-blue-600 shrink-0" aria-hidden="true" /> : <Square size={18} className="text-slate-400 shrink-0" aria-hidden="true" />}
                                            <span className="break-words">{opt}</span>
                                        </span>
                                        {optCount !== undefined && (
                                            <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 tabular-nums shrink-0">
                                                {optCount.toLocaleString('vi-VN')}
                                            </span>
                                        )}
                                    </button>
                                );
                            })}
                            {allMatchedOptions.length > filteredOptions.length && (
                                <div className="px-3 py-2 text-center text-[11px] text-slate-500 tabular-nums">
                                    Đang hiện {filteredOptions.length}/{allMatchedOptions.length} giá trị — gõ thêm từ khóa để thu hẹp
                                </div>
                            )}
                        </div>
                    ) : (
                        <div className="p-8 text-center text-slate-500 text-sm">Không tìm thấy dữ liệu</div>
                    )}
                </div>
            </motion.div>
        </div>
    );
};

export const AdvancedSortModal = ({ isOpen, onClose, columns, sortRules, onApply }) => {
    const [localRules, setLocalRules] = useState(sortRules || []);
    const dialogRef = useDialogFocus({ isOpen, onClose });

    useEffect(() => {
        if (isOpen) setLocalRules(sortRules || []);
    }, [isOpen, sortRules]);

    useEffect(() => {
        if (!isOpen) return;
        const handleKeyDown = (e) => {
            if (e.key === 'Enter') {
                const tag = e.target?.tagName;
                if (tag === 'SELECT' || tag === 'BUTTON' || tag === 'TEXTAREA') return;
                onApply(localRules);
                onClose();
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [isOpen, localRules, onApply, onClose]);

    const addRule = () => setLocalRules([...localRules, { column: columns[0], direction: 'asc' }]);
    const removeRule = (idx) => setLocalRules(localRules.filter((_, i) => i !== idx));
    const updateRule = (idx, field, val) => {
        setLocalRules(localRules.map((rule, i) => i === idx ? { ...rule, [field]: val } : rule));
    };

    if (!isOpen) return null;

    return (
        <div role="dialog" aria-modal="true" aria-label="Sắp xếp nâng cao" className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm" onClick={onClose}>
            <motion.div ref={dialogRef} tabIndex={-1} initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="bg-white w-full max-w-lg rounded-xl shadow-2xl flex flex-col max-h-[85vh] outline-none" onClick={(e) => e.stopPropagation()}>
                <div className="p-4 border-b border-slate-100 flex justify-between items-center">
                    <h3 className="font-bold text-blue-900 flex items-center gap-2"><ListFilter size={18} aria-hidden="true" /> Sắp xếp nâng cao</h3>
                    <div className="flex gap-2">
                        <button onClick={() => { onApply(localRules); onClose(); }} className="px-3 py-1 bg-blue-900 text-white text-xs rounded hover:bg-blue-800">Áp dụng (Enter)</button>
                        <button onClick={onClose} aria-label="Đóng hộp thoại" className="p-1.5 hover:bg-slate-100 rounded-full" title="Esc"><X size={20} /></button>
                    </div>
                </div>
                <div className="p-4 overflow-y-auto flex-1">
                    {localRules.length === 0 ? (
                        <div className="text-center text-slate-500 py-8">Chưa có điều kiện sắp xếp nào.</div>
                    ) : (
                        <div className="space-y-3">
                            {localRules.map((rule, idx) => (
                                <div key={idx} className="flex gap-2 items-center bg-slate-50 p-2 rounded border border-slate-200">
                                    <span className="text-xs font-bold text-slate-600 w-16">{idx === 0 ? 'Sắp xếp' : 'Rồi theo'}</span>
                                    <select aria-label="Chọn cột sắp xếp" className="flex-1 text-sm border border-slate-300 rounded p-1.5" value={rule.column} onChange={(e) => updateRule(idx, 'column', e.target.value)}>
                                        {columns.map((c) => <option key={c} value={c}>{c}</option>)}
                                    </select>
                                    <select aria-label="Chọn chiều sắp xếp" className="w-32 text-sm border border-slate-300 rounded p-1.5" value={rule.direction} onChange={(e) => updateRule(idx, 'direction', e.target.value)}>
                                        <option value="asc">Tăng dần (A-Z)</option>
                                        <option value="desc">Giảm dần (Z-A)</option>
                                    </select>
                                    <button onClick={() => removeRule(idx)} aria-label="Xóa mức sắp xếp" className="text-slate-500 hover:text-red-600 p-1.5 rounded hover:bg-red-50"><Trash2 size={16} /></button>
                                </div>
                            ))}
                        </div>
                    )}
                    <button onClick={addRule} className="mt-4 flex items-center gap-1 text-xs font-bold text-blue-700 hover:bg-blue-50 px-3 py-2 rounded transition-colors"><Plus size={14} aria-hidden="true" /> Thêm mức sắp xếp</button>
                </div>
            </motion.div>
        </div>
    );
};
