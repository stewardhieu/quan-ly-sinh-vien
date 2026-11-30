import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useGoogleLogin } from '@react-oauth/google';
import axios from 'axios';
import * as XLSX from 'xlsx'; // Import thư viện Excel
import { motion, AnimatePresence } from 'framer-motion';
import { 
  PieChart, Pie, Cell, BarChart, Bar, LineChart, Line, AreaChart, Area,
  XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, ResponsiveContainer, Legend, LabelList
} from 'recharts';
import { 
  Search, RefreshCw, Undo, Redo, LayoutTemplate, Table as TableIcon, PieChart as ChartIcon, 
  Settings, LogOut, FileSpreadsheet, Check, Filter, List, Copy, Play, X, Plus, Trash2, ChevronDown, 
  GripVertical, ChevronUp, History, Database, ArrowLeft, ArrowRight, BarChart3, ArrowUpDown, ArrowUp, ArrowDown,
  CheckCircle2, CheckSquare, Square, Split, ListFilter, RotateCcw, UploadCloud, Cloud, Pencil, Save, AlertCircle, ClipboardCheck, CloudCog, MousePointer2, Calculator,
  Bookmark, BookmarkPlus, Pin, PinOff, CopyPlus
} from 'lucide-react';
import {
  loadLocalPresets,
  saveLocalPresets,
  recordDeletedPreset,
  clearDeletedPreset,
  syncPresetsWithDrive,
  writePresetsToDrive,
  createViewSignature,
  collectMissingColumns
} from './presetStorage';
import { SavePresetModal, SavedLibraryModal, summarizePreset } from './components/PresetModals';

// --- CẤU HÌNH ---
const API_KEY = import.meta.env.VITE_GOOGLE_API_KEY;
const CONFIG_SHEET_NAME = '_PKA_CONFIG'; 
const GLOBAL_HISTORY_FILE_NAME = '_PKA_GLOBAL_HISTORY_V1'; 
const AUTO_SAVE_DELAY = 5000;

// --- UTILS ---
const formatValue = (value) => {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
};

const removeVietnameseTones = (str) => {
    str = str.replace(/à|á|ạ|ả|ã|â|ầ|ấ|ậ|ẩ|ẫ|ă|ằ|ắ|ặ|ẳ|ẵ/g,"a"); 
    str = str.replace(/è|é|ẹ|ẻ|ẽ|ê|ề|ế|ệ|ể|ễ/g,"e"); 
    str = str.replace(/ì|í|ị|ỉ|ĩ/g,"i"); 
    str = str.replace(/ò|ó|ọ|ỏ|õ|ô|ồ|ố|ộ|ổ|ỗ|ơ|ờ|ớ|ợ|ở|ỡ/g,"o"); 
    str = str.replace(/ù|ú|ụ|ủ|ũ|ư|ừ|ứ|ự|ử|ữ/g,"u"); 
    str = str.replace(/ỳ|ý|ỵ|ỷ|ỹ/g,"y"); 
    str = str.replace(/đ/g,"d");
    str = str.replace(/À|Á|Ạ|Ả|Ã|Â|Ầ|Ấ|Ậ|Ẩ|Ẫ|Ă|Ằ|Ắ|Ặ|Ẳ|Ẵ/g, "A");
    str = str.replace(/È|É|Ẹ|Ẻ|Ẽ|Ê|Ề|Ế|Ệ|Ể|Ễ/g, "E");
    str = str.replace(/Ì|Í|Ị|Ỉ|Ĩ/g, "I");
    str = str.replace(/Ò|Ó|Ọ|Ỏ|Õ|Ô|Ồ|Ố|Ộ|Ổ|Ỗ|Ơ|Ờ|Ớ|Ợ|Ở|Ỡ/g, "O");
    str = str.replace(/Ù|Ú|Ụ|Ủ|Ũ|Ư|Ừ|Ứ|Ự|Ử|Ữ/g, "U");
    str = str.replace(/Ỳ|Ý|Ỵ|Ỷ|Ỹ/g, "Y");
    str = str.replace(/Đ/g, "D");
    return str;
}

const checkSmartMatch = (target, search) => {
    if (!target) return false;
    if (!search) return true;
    const targetStr = removeVietnameseTones(String(target).toLowerCase());
    const searchStr = removeVietnameseTones(String(search).toLowerCase());
    const keywords = searchStr.split(/[\s,]+/).filter(k => k.trim() !== '');
    return keywords.every(kw => targetStr.includes(kw));
};

const ToastNotification = ({ message, isVisible, onClose }) => {
    return (
        <AnimatePresence>
            {isVisible && (
                <motion.div 
                    initial={{ opacity: 0, y: 50, scale: 0.9 }} 
                    animate={{ opacity: 1, y: 0, scale: 1 }} 
                    exit={{ opacity: 0, y: 20, scale: 0.9 }}
                    className="fixed bottom-6 left-1/2 transform -translate-x-1/2 bg-slate-800 text-white px-4 py-3 rounded-lg shadow-xl flex items-center gap-3 z-50 whitespace-nowrap"
                >
                    <ClipboardCheck className="text-green-400" size={20} />
                    <span className="text-sm font-medium">{message}</span>
                </motion.div>
            )}
        </AnimatePresence>
    );
};

const secureCopy = async (text) => {
    if (navigator.clipboard && window.isSecureContext) {
        try { await navigator.clipboard.writeText(text); return true; } catch (err) { console.error(err); }
    }
    const textArea = document.createElement("textarea");
    textArea.value = text;
    textArea.style.position = "fixed";
    textArea.style.left = "-9999px";
    textArea.style.top = "0";
    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();
    try { document.execCommand('copy'); document.body.removeChild(textArea); return true; } 
    catch (err) { document.body.removeChild(textArea); return false; }
};

const exportToExcel = (data, columns, filename) => {
    if (!data || data.length === 0) {
        alert("Không có dữ liệu để xuất!");
        return;
    }
    const exportData = data.map(row => {
        const newRow = {};
        columns.forEach(col => {
            newRow[col] = row[col];
        });
        return newRow;
    });
    const ws = XLSX.utils.json_to_sheet(exportData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "DanhSach");
    XLSX.writeFile(wb, filename);
};

// --- MODALS ---
const ColumnSelectorModal = ({ isOpen, onClose, columns, onSelect, title = "Chọn cột dữ liệu" }) => {
    const [searchTerm, setSearchTerm] = useState("");
    const inputRef = useRef(null);
    useEffect(() => { 
        if (isOpen) {
            if (inputRef.current) setTimeout(() => inputRef.current.focus(), 100); 
            setSearchTerm("");
            const handleKeyDown = (e) => { if (e.key === 'Escape') onClose(); };
            window.addEventListener('keydown', handleKeyDown);
            return () => window.removeEventListener('keydown', handleKeyDown);
        }
    }, [isOpen, onClose]);

    if (!isOpen) return null;
    const filteredCols = columns.filter(c => c.toLowerCase().includes(searchTerm.toLowerCase()));
    
    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm" onClick={onClose}>
            <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} className="bg-white w-full max-w-md rounded-xl shadow-2xl flex flex-col max-h-[80vh]" onClick={e => e.stopPropagation()}>
                <div className="p-4 border-b border-slate-100 flex justify-between items-center"><h3 className="font-bold text-blue-900">{title}</h3><button onClick={onClose} className="p-1 hover:bg-slate-100 rounded-full"><X size={20}/></button></div>
                <div className="p-3 bg-slate-50 border-b border-slate-100"><div className="relative"><Search size={16} className="absolute left-3 top-2.5 text-slate-400"/><input ref={inputRef} type="text" className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none" placeholder="Tìm kiếm tên cột..." value={searchTerm} onChange={e => setSearchTerm(e.target.value)} /></div></div>
                <div className="flex-1 overflow-y-auto p-2">{filteredCols.length > 0 ? (<div className="grid grid-cols-1 gap-1">{filteredCols.map(col => (<button key={col} onClick={() => { onSelect(col); onClose(); }} className="text-left px-4 py-3 hover:bg-blue-50 rounded-lg text-sm text-slate-700 hover:text-blue-900 transition-colors flex items-center gap-2"><div className="w-1.5 h-1.5 rounded-full bg-slate-300"></div>{col}</button>))}</div>) : (<div className="p-8 text-center text-slate-400 text-sm">Không tìm thấy cột nào</div>)}</div>
            </motion.div>
        </div>
    );
};

const MultiValueSelectModal = ({ isOpen, onClose, options, initialValue, onSave, title = "Chọn giá trị", zIndexClass = "z-50" }) => {
    const [searchTerm, setSearchTerm] = useState("");
    const [selected, setSelected] = useState(new Set());
    const inputRef = useRef(null);

    useEffect(() => {
        if (isOpen) {
            const initSet = new Set(initialValue ? String(initialValue).split(/[,;]+/).map(s => s.trim()).filter(s => s) : []);
            setSelected(initSet);
            setSearchTerm("");
            if (inputRef.current) setTimeout(() => inputRef.current.focus(), 100);
        }
    }, [isOpen, initialValue]);

    useEffect(() => {
        if (!isOpen) return;
        const handleKeyDown = (e) => {
            if (e.key === 'Escape') {
                e.stopPropagation();
                onClose();
            }
            if (e.key === 'Enter') {
                e.stopPropagation();
                handleConfirm();
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [isOpen, selected]);

    const filteredOptions = options.filter(opt => String(opt).toLowerCase().includes(searchTerm.toLowerCase())).slice(0, 100);

    const toggleSelection = (val) => {
        const newSet = new Set(selected);
        if (newSet.has(val)) newSet.delete(val); else newSet.add(val);
        setSelected(newSet);
    };

    const handleConfirm = () => {
        const valueString = Array.from(selected).join(', ');
        onSave(valueString);
        onClose();
    };

    if (!isOpen) return null;

    return (
        <div className={`fixed inset-0 ${zIndexClass} flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm`} onClick={onClose}>
            <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} className="bg-white w-full max-w-md rounded-xl shadow-2xl flex flex-col max-h-[85vh]" onClick={e => e.stopPropagation()}>
                <div className="p-4 border-b border-slate-100 flex justify-between items-center">
                    <h3 className="font-bold text-blue-900">{title}</h3>
                    <div className="flex gap-2">
                        <button onClick={handleConfirm} className="px-3 py-1 bg-blue-900 text-white text-xs rounded hover:bg-blue-800">Xác nhận (Enter)</button>
                        <button onClick={onClose} className="p-1 hover:bg-slate-100 rounded-full" title="Esc"><X size={20}/></button>
                    </div>
                </div>
                
                <div className="p-3 bg-slate-50 border-b border-slate-100">
                    <div className="relative">
                        <Search size={16} className="absolute left-3 top-2.5 text-slate-400"/>
                        <input ref={inputRef} type="text" className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none" placeholder="Tìm kiếm..." value={searchTerm} onChange={e => setSearchTerm(e.target.value)} />
                    </div>
                    <div className="flex justify-between mt-2 text-xs text-slate-500">
                        <span>Đã chọn: {selected.size}</span>
                        <button onClick={() => setSelected(new Set())} className="text-red-500 hover:underline">Bỏ chọn hết</button>
                    </div>
                </div>
                <div className="flex-1 overflow-y-auto p-2">
                    {filteredOptions.length > 0 ? (
                        <div className="grid grid-cols-1 gap-1">
                            {filteredOptions.map((opt, idx) => (
                                <div key={idx} onClick={() => toggleSelection(opt)} className={`flex items-center gap-3 px-4 py-3 rounded-lg text-sm cursor-pointer transition-colors ${selected.has(opt) ? 'bg-blue-50 text-blue-900 font-medium' : 'hover:bg-slate-50 text-slate-700'}`}>
                                    {selected.has(opt) ? <CheckSquare size={18} className="text-blue-600"/> : <Square size={18} className="text-slate-300"/>}
                                    <span className="truncate">{opt}</span>
                                </div>
                            ))}
                        </div>
                    ) : (<div className="p-8 text-center text-slate-400 text-sm">Không tìm thấy dữ liệu</div>)}
                </div>
            </motion.div>
        </div>
    );
};

const AdvancedSortModal = ({ isOpen, onClose, columns, sortRules, onApply }) => {
    const [localRules, setLocalRules] = useState(sortRules || []);

    useEffect(() => {
        if (isOpen) setLocalRules(sortRules || []);
    }, [isOpen, sortRules]);

    useEffect(() => {
        const handleKeyDown = (e) => {
            if (!isOpen) return;
            if (e.key === 'Escape') onClose();
            if (e.key === 'Enter') { onApply(localRules); onClose(); }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [isOpen, localRules]);

    const addRule = () => setLocalRules([...localRules, { column: columns[0], direction: 'asc' }]);
    const removeRule = (idx) => setLocalRules(localRules.filter((_, i) => i !== idx));
    const updateRule = (idx, field, val) => {
        const newRules = [...localRules];
        newRules[idx][field] = val;
        setLocalRules(newRules);
    };

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm" onClick={onClose}>
            <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="bg-white w-full max-w-lg rounded-xl shadow-2xl flex flex-col max-h-[85vh]" onClick={e => e.stopPropagation()}>
                <div className="p-4 border-b border-slate-100 flex justify-between items-center">
                    <h3 className="font-bold text-blue-900 flex items-center gap-2"><ListFilter size={18}/> Sắp xếp nâng cao</h3>
                    <div className="flex gap-2">
                        <button onClick={() => { onApply(localRules); onClose(); }} className="px-3 py-1 bg-blue-900 text-white text-xs rounded hover:bg-blue-800">Áp dụng (Enter)</button>
                        <button onClick={onClose} className="p-1 hover:bg-slate-100 rounded-full" title="Esc"><X size={20}/></button>
                    </div>
                </div>
                <div className="p-4 overflow-y-auto flex-1">
                    {localRules.length === 0 ? (
                        <div className="text-center text-slate-400 py-8">Chưa có điều kiện sắp xếp nào.</div>
                    ) : (
                        <div className="space-y-3">
                            {localRules.map((rule, idx) => (
                                <div key={idx} className="flex gap-2 items-center bg-slate-50 p-2 rounded border border-slate-200">
                                    <span className="text-xs font-bold text-slate-500 w-16">{idx === 0 ? 'Sắp xếp' : 'Rồi theo'}</span>
                                    <select className="flex-1 text-sm border border-slate-300 rounded p-1.5" value={rule.column} onChange={(e) => updateRule(idx, 'column', e.target.value)}>
                                        {columns.map(c => <option key={c} value={c}>{c}</option>)}
                                    </select>
                                    <select className="w-28 text-sm border border-slate-300 rounded p-1.5" value={rule.direction} onChange={(e) => updateRule(idx, 'direction', e.target.value)}>
                                        <option value="asc">Tăng dần (A-Z)</option>
                                        <option value="desc">Giảm dần (Z-A)</option>
                                    </select>
                                    <button onClick={() => removeRule(idx)} className="text-slate-400 hover:text-red-500 p-1"><Trash2 size={16}/></button>
                                </div>
                            ))}
                        </div>
                    )}
                    <button onClick={addRule} className="mt-4 flex items-center gap-1 text-xs font-bold text-blue-700 hover:bg-blue-50 px-3 py-2 rounded transition-colors"><Plus size={14}/> Thêm mức sắp xếp</button>
                </div>
            </motion.div>
        </div>
    );
};

// --- MAIN COMPONENTS ---

const LoginScreen = ({ onLoginSuccess }) => {
  const [loading, setLoading] = useState(false);
  
  const login = useGoogleLogin({
    onSuccess: async (tokenResponse) => {
      setLoading(true);
      try {
        const userInfo = await axios.get('https://www.googleapis.com/oauth2/v3/userinfo', {
          headers: { Authorization: `Bearer ${tokenResponse.access_token}` },
        });
        
        const expiresAt = Date.now() + (tokenResponse.expires_in || 3599) * 1000 - 100000;

        const userData = {
            name: userInfo.data.name,
            email: userInfo.data.email,
            imageUrl: userInfo.data.picture,
            accessToken: tokenResponse.access_token,
            expiresAt: expiresAt 
        };
        localStorage.setItem('pka_user_session', JSON.stringify(userData));
        onLoginSuccess(userData);
      } catch (error) {
        console.error("Lỗi lấy thông tin user:", error);
        alert("Đăng nhập thành công nhưng không lấy được thông tin.");
      }
      setLoading(false);
    },
    onError: (error) => { console.error("Login Failed:", error); alert("Đăng nhập thất bại."); },
    scope: "https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/drive.file",
  });

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="min-h-screen flex flex-col items-center justify-center bg-slate-50 text-slate-800 font-sans px-4">
      <div className="w-full max-w-md p-8 bg-white rounded-xl shadow-lg border border-slate-200">
        <div className="text-center mb-8">
          <div className="mx-auto w-16 h-16 bg-blue-900 rounded-lg flex items-center justify-center mb-4"><LayoutTemplate className="text-white w-8 h-8" /></div>
          <h1 className="text-2xl font-bold text-blue-900 uppercase tracking-wide">PKA Management</h1>
          <p className="text-slate-500 text-sm mt-2">Trường Kỹ thuật Phenikaa</p>
        </div>
        
        <button onClick={() => login()} disabled={loading} className="w-full flex items-center justify-center gap-3 px-4 py-3 border border-slate-300 rounded-lg hover:bg-slate-50 transition-all group">
            {loading ? <RefreshCw className="animate-spin w-5 h-5 text-blue-900"/> : (<svg className="w-5 h-5" viewBox="0 0 24 24"><path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/><path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/><path d="M5.84 14.11c-.22-.66-.35-1.36-.35-2.11s.13-1.45.35-2.11V7.05H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.95l3.66-2.84z" fill="#FBBC05"/><path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.05l3.66 2.84c.87-2.6 3.3-4.51 6.16-4.51z" fill="#EA4335"/></svg>)}
            <span className="font-medium text-slate-700 group-hover:text-blue-900">{loading ? 'Đang kết nối...' : 'Đăng nhập bằng Google'}</span>
        </button>
      </div>
    </motion.div>
  );
};

const SetupScreen = ({ user, onConfig, onLogout }) => {
  const [sheetId, setSheetId] = useState('');
  const [range, setRange] = useState('Sheet1!A:Z');
  const [name, setName] = useState(''); 
  const [history, setHistory] = useState([]);
  const [editingId, setEditingId] = useState(null); 
  const [checking, setChecking] = useState(false);
  const [syncingHistory, setSyncingHistory] = useState(false);
  const [drivePermissionError, setDrivePermissionError] = useState(false); 
  
  const syncHistoryWithDrive = useCallback(async () => {
    setSyncingHistory(true);
    setDrivePermissionError(false);
    try {
        const searchUrl = `https://www.googleapis.com/drive/v3/files?q=name='${GLOBAL_HISTORY_FILE_NAME}' and trashed=false&fields=files(id, name)`;
        const searchRes = await axios.get(searchUrl, { headers: { Authorization: `Bearer ${user.accessToken}` } });
        
        let fileId = null;
        let cloudHistory = [];

        if (searchRes.data.files && searchRes.data.files.length > 0) {
            fileId = searchRes.data.files[0].id;
            const readUrl = `https://sheets.googleapis.com/v4/spreadsheets/${fileId}/values/Sheet1!A1:A1?key=${API_KEY}`;
            const readRes = await axios.get(readUrl, { headers: { Authorization: `Bearer ${user.accessToken}` } });
            if (readRes.data.values && readRes.data.values[0]) {
                try {
                    cloudHistory = JSON.parse(readRes.data.values[0][0]);
                } catch (e) { console.error("Lỗi parse history từ cloud", e); }
            }
        } else {
            const createRes = await axios.post('https://sheets.googleapis.com/v4/spreadsheets', {
                properties: { title: GLOBAL_HISTORY_FILE_NAME }
            }, { headers: { Authorization: `Bearer ${user.accessToken}` } });
            fileId = createRes.data.spreadsheetId;
        }

        const localHistory = JSON.parse(localStorage.getItem('sheet_history_v2') || '[]');
        const combined = [...localHistory, ...cloudHistory];
        
        const uniqueHistory = [];
        const map = new Map();
        for (const item of combined) {
            if (!map.has(item.key)) {
                map.set(item.key, true);
                uniqueHistory.push(item);
            }
        }
        
        const finalHistory = uniqueHistory.slice(0, 20); 

        setHistory(finalHistory);
        localStorage.setItem('sheet_history_v2', JSON.stringify(finalHistory));

        if (fileId) {
             const updateUrl = `https://sheets.googleapis.com/v4/spreadsheets/${fileId}/values/Sheet1!A1:A1?valueInputOption=RAW`;
             await axios.put(updateUrl, { values: [[JSON.stringify(finalHistory)]] }, { headers: { Authorization: `Bearer ${user.accessToken}` } });
             localStorage.setItem('pka_global_history_id', fileId); 
        }

    } catch (error) {
        console.error("Lỗi đồng bộ lịch sử Drive:", error);
        if (error.response && (error.response.status === 403 || error.response.status === 401)) {
            setDrivePermissionError(true);
        }
    }
    setSyncingHistory(false);
  }, [user.accessToken]);

  useEffect(() => {
      syncHistoryWithDrive();
  }, [syncHistoryWithDrive]);


  const updateCloudHistory = async (newHistory) => {
      const fileId = localStorage.getItem('pka_global_history_id');
      if (fileId) {
          try {
             const updateUrl = `https://sheets.googleapis.com/v4/spreadsheets/${fileId}/values/Sheet1!A1:A1?valueInputOption=RAW`;
             await axios.put(updateUrl, { values: [[JSON.stringify(newHistory)]] }, { headers: { Authorization: `Bearer ${user.accessToken}` } });
          } catch(e) { console.error("Lỗi cập nhật cloud history", e); }
      }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setChecking(true);
    const cleanId = sheetId.trim();
    const cleanRange = range.trim();
    const cleanName = name.trim();

    try {
        const metadataUrl = `https://sheets.googleapis.com/v4/spreadsheets/${cleanId}?key=${API_KEY}`;
        await axios.get(metadataUrl, { headers: { Authorization: `Bearer ${user.accessToken}` } });
    } catch (error) {
        setChecking(false);
        if (error.response && (error.response.status === 401 || error.response.status === 403)) {
            alert("Phiên đăng nhập đã hết hạn hoặc bạn không có quyền truy cập Sheet này. Vui lòng đăng nhập lại.");
            onLogout();
            return;
        } else {
             alert("Không thể tìm thấy ID Sheet này. Vui lòng kiểm tra lại.");
             return;
        }
    }

    const uniqueKey = `${cleanId}-${cleanRange}`;
    const newItem = {
        key: uniqueKey,
        id: cleanId,
        range: cleanRange,
        name: cleanName || `${cleanRange} (${cleanId.slice(0, 6)}...)`, 
        date: new Date().toLocaleDateString('vi-VN')
    };

    const newHistory = [newItem, ...history.filter(h => h.key !== uniqueKey)].slice(0, 20);
    setHistory(newHistory);
    localStorage.setItem('sheet_history_v2', JSON.stringify(newHistory));
    updateCloudHistory(newHistory);
    
    setChecking(false);
    onConfig(cleanId, cleanRange, newItem.name);
  };

  const useHistoryItem = (item) => {
      setSheetId(item.id);
      setRange(item.range);
      setName(item.name);
  };

  const deleteHistoryItem = (e, keyToDelete) => {
      e.stopPropagation();
      const newHistory = history.filter(h => h.key !== keyToDelete);
      setHistory(newHistory);
      localStorage.setItem('sheet_history_v2', JSON.stringify(newHistory));
      updateCloudHistory(newHistory);
  };

  const startEditing = (e, item) => {
      e.stopPropagation();
      setEditingId(item.key);
      setSheetId(item.id);
      setRange(item.range);
      setName(item.name);
  };

  return (
    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="min-h-screen flex flex-col bg-slate-50">
        <div className="px-4 py-3 bg-white border-b border-slate-200 flex justify-between items-center shadow-sm">
             <div className="font-bold text-blue-900 flex items-center gap-2"><Settings size={18}/> THIẾT LẬP DỮ LIỆU</div>
             <div className="flex items-center gap-2">
                 <span className="text-sm font-medium text-slate-700 hidden md:block">{user.name}</span>
                 {user.imageUrl && <img src={user.imageUrl} alt="Avatar" className="w-8 h-8 rounded-full border border-slate-200" />}
                 <button onClick={onLogout} className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-full transition-colors" title="Đăng xuất"><LogOut size={18}/></button>
             </div>
        </div>

      <div className="flex-1 flex flex-col items-center justify-center px-4 py-8">
      <div className="w-full max-w-lg p-8 bg-white rounded-xl shadow-lg border border-slate-200">
        
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Tên dữ liệu (Gợi nhớ)</label>
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="VD: K19 - CNTT (Tuỳ chọn)" className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-900 outline-none" />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Spreadsheet ID</label>
            <input type="text" required value={sheetId} onChange={(e) => setSheetId(e.target.value)} placeholder="Dán ID của Google Sheet..." className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-900 outline-none font-mono text-sm" />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Data Range (Tab)</label>
            <input type="text" required value={range} onChange={(e) => setRange(e.target.value)} placeholder="Ví dụ: Sheet1!A:Z" className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-900 outline-none font-mono text-sm" />
          </div>

          <button type="submit" disabled={checking} className="w-full bg-blue-900 text-white py-2 rounded-lg hover:bg-blue-800 transition-colors font-medium flex justify-center items-center gap-2 mt-4 disabled:opacity-70">
            {checking ? <RefreshCw className="animate-spin w-4 h-4"/> : <Check className="w-4 h-4" />} {checking ? 'Đang kiểm tra...' : (editingId ? 'Cập nhật Dữ liệu' : 'Kết nối Dữ liệu')}
          </button>
        </form>

        <div className="mt-6 pt-4 border-t border-slate-100">
            <div className="flex justify-between items-center mb-3">
                <p className="text-xs font-bold text-slate-400 uppercase flex items-center gap-1"><History size={12}/> Lịch sử truy cập</p>
                {syncingHistory && <span className="text-xs text-blue-500 flex items-center gap-1"><RefreshCw size={10} className="animate-spin"/> Đang đồng bộ...</span>}
            </div>

            {drivePermissionError && (
                <div className="mb-3 p-4 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800 flex flex-col items-center text-center gap-2">
                    <div className="flex items-center gap-2 font-bold"><AlertCircle size={18}/> Phiên làm việc hết hạn</div>
                    <p className="text-xs">Để đảm bảo bảo mật, Google yêu cầu xác thực lại sau mỗi giờ.</p>
                    <button onClick={onLogout} className="mt-1 px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 font-bold flex items-center gap-2 transition-colors">
                        <ArrowRight size={16}/> Đăng nhập lại ngay
                    </button>
                </div>
            )}
            
            {!drivePermissionError && history.length > 0 && (
                <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                    {history.map((h) => (
                        <div key={h.key} onClick={() => useHistoryItem(h)} className={`group relative p-3 bg-slate-50 hover:bg-blue-50 rounded-lg cursor-pointer border transition-all ${sheetId === h.id && range === h.range ? 'border-blue-500 ring-1 ring-blue-500 bg-blue-50' : 'border-slate-200 hover:border-blue-300'}`}>
                            <div className="flex justify-between items-start">
                                <div className="font-bold text-blue-900 text-sm truncate pr-6 flex items-center gap-1">
                                    {h.name}
                                    <CloudCog size={12} className="text-blue-400" title="Đã đồng bộ Cloud"/>
                                </div>
                                <div className="text-[10px] text-slate-400 whitespace-nowrap">{h.date}</div>
                            </div>
                            <div className="text-xs text-slate-500 mt-1 font-mono truncate" title={h.id}>ID: {h.id.slice(0,8)}...</div>
                            <div className="text-xs text-slate-500 font-mono truncate">Tab: {h.range}</div>
                            
                            <div className="absolute top-2 right-2 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity bg-white/80 rounded backdrop-blur-sm">
                                <button onClick={(e) => startEditing(e, h)} className="p-1.5 text-slate-500 hover:text-blue-600 rounded hover:bg-blue-100" title="Sửa tên"><Pencil size={14} /></button>
                                <button onClick={(e) => deleteHistoryItem(e, h.key)} className="p-1.5 text-slate-500 hover:text-red-600 rounded hover:bg-red-100" title="Xóa"><Trash2 size={14} /></button>
                            </div>
                        </div>
                    ))}
                </div>
            )}
            
            {!drivePermissionError && history.length === 0 && (
                <div className="text-center text-slate-400 text-xs py-4">Chưa có dữ liệu nào.</div>
            )}
        </div>
      </div>
      </div>
    </motion.div>
  );
};

const Dashboard = ({ user, config, onLogout, onChangeSource, onRenewUser }) => {
  const [rawData, setRawData] = useState([]);
  const [allColumns, setAllColumns] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(null);
  
  const [toastMsg, setToastMsg] = useState('');
  const [showToast, setShowToast] = useState(false);

  const [saveStatus, setSaveStatus] = useState('saved'); 
  const [isConfigLoaded, setIsConfigLoaded] = useState(false); 

  const [bulkFilterMode, setBulkFilterMode] = useState('exact'); 
  const [activeSuggestionFilter, setActiveSuggestionFilter] = useState(null);

  const [sortRules, setSortRules] = useState([]); 
  const [isSortModalOpen, setIsSortModalOpen] = useState(false);

  const [isMobileSelectMode, setIsMobileSelectMode] = useState(false);

  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(50);

  const [isQueryBuilderOpen, setIsQueryBuilderOpen] = useState(true);
  const [colSearchTerm, setColSearchTerm] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalTarget, setModalTarget] = useState({ type: '', id: null });

  const kpisStorageKey = `pka_dashboard_kpis_${config.id}`;
  const chartsStorageKey = `pka_dashboard_charts_${config.id}`;
  const queryStorageKey = `pka_query_config_${config.id}`;

  const [kpis, setKpis] = useState(() => {
      try {
          const saved = localStorage.getItem(kpisStorageKey);
          return saved ? JSON.parse(saved) : [];
      } catch {
          return [];
      }
  });
  useEffect(() => localStorage.setItem(kpisStorageKey, JSON.stringify(kpis)), [kpis, kpisStorageKey]);

  const [charts, setCharts] = useState(() => {
      try {
          const saved = localStorage.getItem(chartsStorageKey);
          return saved ? JSON.parse(saved) : [];
      } catch {
          return [];
      }
  });
  useEffect(() => localStorage.setItem(chartsStorageKey, JSON.stringify(charts)), [charts, chartsStorageKey]);

  const [queryConfig, setQueryConfig] = useState(() => {
      try {
          const saved = localStorage.getItem(queryStorageKey);
          return saved ? JSON.parse(saved) : {
            selectedCols: [],
            bulkFilter: { column: '', values: '' },
            filters: [{ id: 1, column: '', condition: 'contains', value: '', operator: 'AND' }]
          };
      } catch {
          return {
            selectedCols: [],
            bulkFilter: { column: '', values: '' },
            filters: [{ id: 1, column: '', condition: 'contains', value: '', operator: 'AND' }]
          };
      }
  });

  useEffect(() => { localStorage.setItem(queryStorageKey, JSON.stringify(queryConfig)); }, [queryConfig, queryStorageKey]);

  const [resultState, setResultState] = useState({ data: [], visibleCols: [], isExecuted: false });
  const [kpiDrilldown, setKpiDrilldown] = useState(null);
  const [selection, setSelection] = useState({ start: { row: null, col: null }, end: { row: null, col: null }, isDragging: false });
  const [history, setHistory] = useState({ past: [], future: [] });
  const [view, setView] = useState('table');
  const [columnWidths, setColumnWidths] = useState({});
  const tableRef = useRef(null);
  const resizingRef = useRef(null);
  const toastTimerRef = useRef(null);
  const hasLoadedSheetConfigRef = useRef(false);
  const pendingPresetApplyRef = useRef(null);
  const queryConfigRef = useRef(queryConfig);
  const bulkFilterModeRef = useRef(bulkFilterMode);
  const resultStateRef = useRef(resultState);
  const computeFilteredDataRef = useRef(null);

  useEffect(() => { queryConfigRef.current = queryConfig; }, [queryConfig]);
  useEffect(() => { bulkFilterModeRef.current = bulkFilterMode; }, [bulkFilterMode]);
  useEffect(() => { resultStateRef.current = resultState; }, [resultState]);

  const [sessionMinutesLeft, setSessionMinutesLeft] = useState(() =>
      user?.expiresAt ? Math.floor((user.expiresAt - Date.now()) / 60000) : 60
  );
  const [renewingSession, setRenewingSession] = useState(false);

  useEffect(() => {
      const updateRemaining = () => {
          if (!user?.expiresAt) {
              setSessionMinutesLeft(60);
              return;
          }
          setSessionMinutesLeft(Math.floor((user.expiresAt - Date.now()) / 60000));
      };
      updateRemaining();
      const timer = setInterval(updateRemaining, 30000);
      return () => clearInterval(timer);
  }, [user?.expiresAt]);

  const renewSession = useGoogleLogin({
      onSuccess: async (tokenResponse) => {
          setRenewingSession(true);
          try {
              const expiresAt = Date.now() + (tokenResponse.expires_in || 3599) * 1000 - 100000;
              let refreshedProfile = {};
              try {
                  const userInfo = await axios.get('https://www.googleapis.com/oauth2/v3/userinfo', {
                      headers: { Authorization: `Bearer ${tokenResponse.access_token}` }
                  });
                  refreshedProfile = {
                      name: userInfo.data.name,
                      email: userInfo.data.email,
                      imageUrl: userInfo.data.picture
                  };
              } catch {
                  refreshedProfile = {};
              }
              const updatedUser = {
                  ...user,
                  ...refreshedProfile,
                  accessToken: tokenResponse.access_token,
                  expiresAt
              };
              if (onRenewUser) onRenewUser(updatedUser);
              setSessionMinutesLeft(Math.floor((expiresAt - Date.now()) / 60000));
              triggerToast('Đã gia hạn phiên Google thành công!');
          } catch (err) {
              console.error('Lỗi gia hạn phiên:', err);
              triggerToast('Không thể gia hạn phiên Google.');
          }
          setRenewingSession(false);
      },
      onError: () => {
          setRenewingSession(false);
          triggerToast('Gia hạn phiên Google không thành công.');
      },
      scope: "https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/drive.file"
  });

  useEffect(() => {
      hasLoadedSheetConfigRef.current = false;
  }, [config.id]);

  // --- SAVED VIEWS & PRESETS STATE ---
  const [savedPresets, setSavedPresets] = useState(() => loadLocalPresets());
  const [presetSyncStatus, setPresetSyncStatus] = useState('idle');
  const [presetSyncError, setPresetSyncError] = useState(null);
  const [activeViewId, setActiveViewId] = useState(() => localStorage.getItem(`pka_active_view_id_${config.id}`) || null);
  const [isLibraryOpen, setIsLibraryOpen] = useState(false);
  const [libraryInitialKind, setLibraryInitialKind] = useState('all');
  const [saveModalContext, setSaveModalContext] = useState(null);
  const [isQuickBarPinned, setIsQuickBarPinned] = useState(() => {
      const saved = localStorage.getItem('pka_quickbar_pinned');
      return saved === null ? true : saved === 'true';
  });

  const toggleQuickBarPin = () => {
      setIsQuickBarPinned((prev) => {
          const next = !prev;
          localStorage.setItem('pka_quickbar_pinned', String(next));
          return next;
      });
  };

  useEffect(() => {
      setActiveViewId(localStorage.getItem(`pka_active_view_id_${config.id}`) || null);
  }, [config.id]);

  const updateActiveViewId = useCallback((nextId) => {
      setActiveViewId(nextId);
      const storageKey = `pka_active_view_id_${config.id}`;
      if (nextId) localStorage.setItem(storageKey, nextId);
      else localStorage.removeItem(storageKey);
  }, [config.id]);

  const triggerToast = useCallback((msg, duration = 2500) => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      setToastMsg(msg);
      setShowToast(true);
      toastTimerRef.current = setTimeout(() => setShowToast(false), duration);
  }, []);

  const syncSavedPresets = useCallback(async (showFeedback = false) => {
      if (!user?.accessToken) return;
      setPresetSyncStatus('syncing');
      setPresetSyncError(null);
      try {
          const merged = await syncPresetsWithDrive(user.accessToken, API_KEY);
          setSavedPresets(merged);
          setPresetSyncStatus('synced');
          if (showFeedback) triggerToast('Đã đồng bộ thư viện mẫu với Google Drive!');
      } catch (err) {
          console.error('Lỗi đồng bộ thư viện mẫu:', err);
          setPresetSyncStatus('error');
          setPresetSyncError(
              err.response && (err.response.status === 401 || err.response.status === 403)
                  ? 'Phiên Google Drive hết hạn hoặc thiếu quyền truy cập.'
                  : 'Không thể đồng bộ Google Drive lúc này.'
          );
          if (showFeedback) triggerToast('Không thể đồng bộ Drive, dữ liệu vẫn được lưu cục bộ.');
      }
  }, [user?.accessToken, triggerToast]);

  useEffect(() => {
      syncSavedPresets(false);
  }, [syncSavedPresets]);

  const persistPresets = useCallback(async (nextPresets) => {
      setSavedPresets(nextPresets);
      saveLocalPresets(nextPresets);
      if (!user?.accessToken) return;
      setPresetSyncStatus('syncing');
      setPresetSyncError(null);
      try {
          await writePresetsToDrive(nextPresets, user.accessToken, API_KEY);
          setPresetSyncStatus('synced');
      } catch (err) {
          console.error('Lỗi lưu thư viện mẫu lên Drive:', err);
          setPresetSyncStatus('error');
          setPresetSyncError('Chưa lưu được lên Drive (đã lưu trên trình duyệt).');
      }
  }, [user?.accessToken]);

  const resetFilters = () => {
      const findCol = (keywords) => allColumns.find(c => keywords.some(k => c.toLowerCase().includes(k)));
      const defaultCols = [
          findCol(['mã', 'mssv', 'code']), 
          findCol(['họ tên', 'tên', 'name']), 
          findCol(['khoá', 'khóa', 'course']), 
          findCol(['khoa', 'department'])
      ].filter(Boolean);
      const defaultFilterCol = findCol(['mã', 'mssv', 'code']) || '';
      setQueryConfig({
          selectedCols: defaultCols.length > 0 ? defaultCols : allColumns.slice(0, 5),
          bulkFilter: { column: defaultFilterCol, values: '' },
          filters: [{ id: Date.now(), column: defaultFilterCol, condition: 'contains', value: '', operator: 'AND' }]
      });
  };

  const updateChart = (id, newConfig) => {
      setCharts(prev => prev.map(c => c.id === id ? { ...c, ...newConfig } : c));
  };
  
  const addKPI = (kpiConfig) => {
      setKpis(prev => [...prev, { id: Date.now(), ...kpiConfig }]);
  };

  const updateKPI = (id, updatedConfig) => {
      setKpis(prev => prev.map(k => k.id === id ? { ...k, ...updatedConfig, id } : k));
  };

  const reorderKPI = (sourceId, targetId) => {
      if (!sourceId || !targetId || sourceId === targetId) return;
      setKpis(prev => {
          const fromIdx = prev.findIndex(k => k.id === sourceId);
          const toIdx = prev.findIndex(k => k.id === targetId);
          if (fromIdx === -1 || toIdx === -1) return prev;
          const next = [...prev];
          const [moved] = next.splice(fromIdx, 1);
          next.splice(toIdx, 0, moved);
          return next;
      });
  };
  
  const removeKPI = (id) => {
      setKpis(prev => prev.filter(k => k.id !== id));
  };

  const performSave = useCallback(async (currentCharts, currentQuery, currentKpis) => {
      setSaveStatus('saving');
      try {
          const configData = {
              charts: currentCharts,
              kpis: currentKpis, 
              queryConfig: currentQuery,
              meta: { 
                  name: config.name, 
                  lastUpdated: new Date().toISOString()
              }
          };
          const configString = JSON.stringify(configData);

          const metadataUrl = `https://sheets.googleapis.com/v4/spreadsheets/${config.id}?key=${API_KEY}`;
          const metadataRes = await axios.get(metadataUrl, { headers: { Authorization: `Bearer ${user.accessToken}` } });
          const sheets = metadataRes.data.sheets || [];
          const configSheetExists = sheets.some(s => s.properties.title === CONFIG_SHEET_NAME);

          if (!configSheetExists) {
              const addSheetUrl = `https://sheets.googleapis.com/v4/spreadsheets/${config.id}:batchUpdate`;
              await axios.post(addSheetUrl, {
                  requests: [{
                      addSheet: {
                          properties: { title: CONFIG_SHEET_NAME, hidden: true }
                      }
                  }]
              }, { headers: { Authorization: `Bearer ${user.accessToken}` } });
          }

          const updateUrl = `https://sheets.googleapis.com/v4/spreadsheets/${config.id}/values/${CONFIG_SHEET_NAME}!A1:A1?valueInputOption=RAW`;
          await axios.put(updateUrl, {
              values: [[configString]]
          }, { headers: { Authorization: `Bearer ${user.accessToken}` } });

          setSaveStatus('saved');
      } catch (error) {
          console.error("Lỗi lưu cấu hình:", error);
          setSaveStatus('unsaved'); 
      }
  }, [config.id, config.name, user.accessToken]);

  useEffect(() => {
      if (!isConfigLoaded) return;
      setSaveStatus('unsaved'); 
      const timer = setTimeout(() => {
          performSave(charts, queryConfig, kpis);
      }, AUTO_SAVE_DELAY); 

      return () => clearTimeout(timer); 
  }, [charts, queryConfig, kpis, isConfigLoaded, performSave]);

  const loadConfigFromSheet = async () => {
      try {
          const url = `https://sheets.googleapis.com/v4/spreadsheets/${config.id}/values/${CONFIG_SHEET_NAME}!A1:A1?key=${API_KEY}`;
          const response = await axios.get(url, { headers: { Authorization: `Bearer ${user.accessToken}` } });
          const rows = response.data.values;
          
          if (rows && rows.length > 0 && rows[0][0]) {
              const savedConfig = JSON.parse(rows[0][0]);
              if (savedConfig.charts) setCharts(savedConfig.charts);
              if (savedConfig.kpis) setKpis(savedConfig.kpis); 
              if (savedConfig.queryConfig) setQueryConfig(savedConfig.queryConfig);
              console.log("Đã tải cấu hình từ Sheet thành công.");
          }
      } catch (error) {
          console.log("Chưa có cấu hình trên Sheet hoặc không thể đọc.");
      } finally {
          setIsConfigLoaded(true); 
      }
  };

  const fetchGoogleSheetData = useCallback(async (isManualReload = false) => {
    setLoading(true); setLoadError(null);
    try {
        const url = `https://sheets.googleapis.com/v4/spreadsheets/${config.id}/values/${config.range}?key=${API_KEY}`;
        const response = await axios.get(url, { headers: { Authorization: `Bearer ${user.accessToken}` } });
        const result = response.data;
        const rows = result.values;
        if (!rows || rows.length === 0) { setLoadError("Không tìm thấy dữ liệu trong vùng đã chọn."); setLoading(false); return; }
        
        const headers = rows[0]; 
        const dataRows = rows.slice(1);
        const formattedData = dataRows.map((row, index) => {
            const rowObject = { 'STT': index + 1 };
            headers.forEach((header, i) => { rowObject[header] = row[i] ? String(row[i]) : ""; });
            return rowObject;
        });
        setRawData(formattedData); setAllColumns(headers); 
        if (!hasLoadedSheetConfigRef.current && !pendingPresetApplyRef.current) {
            await loadConfigFromSheet();
            hasLoadedSheetConfigRef.current = true;
        } else {
            hasLoadedSheetConfigRef.current = true;
            setIsConfigLoaded(true);
        }
        setQueryConfig(prev => { 
            if (prev.selectedCols.length === 0) {
                const findCol = (keywords) => headers.find(c => keywords.some(k => c.toLowerCase().includes(k)));
                const defaultCols = [findCol(['mã', 'mssv']), findCol(['họ tên', 'tên']), findCol(['khoá', 'khóa']), findCol(['khoa'])].filter(Boolean);
                return { ...prev, selectedCols: defaultCols.length > 0 ? defaultCols : headers.slice(0, 5) }; 
            }
            return prev; 
        });
        const initWidths = {}; headers.forEach(h => initWidths[h] = 150); setColumnWidths(initWidths);

        if (isManualReload && resultStateRef.current?.isExecuted && computeFilteredDataRef.current) {
            const curCfg = queryConfigRef.current;
            const validCols = (curCfg.selectedCols || []).filter(c => headers.includes(c));
            const finalCols = validCols.length > 0 ? validCols : headers.slice(0, 5);
            const refreshedFiltered = computeFilteredDataRef.current(
                formattedData,
                headers,
                curCfg,
                bulkFilterModeRef.current
            );
            setResultState({ data: refreshedFiltered, visibleCols: finalCols, isExecuted: true });
            setKpiDrilldown(null);
            triggerToast(`Đã tải lại dữ liệu mới (${formattedData.length.toLocaleString('vi-VN')} dòng) & cập nhật kết quả!`);
        }

    } catch (error) {
        console.error("Lỗi tải Sheet:", error);
        setLoadError(error.response?.status === 403 ? "Bạn không có quyền truy cập file này (Lỗi 403)." : "Lỗi kết nối! Kiểm tra lại ID Sheet hoặc Mạng.");
    }
    setLoading(false);
  }, [config, user.accessToken, triggerToast]);

  useEffect(() => { fetchGoogleSheetData(); }, [fetchGoogleSheetData]);

  useEffect(() => {
      const handleShortcut = (e) => {
          if (isLibraryOpen || saveModalContext || isModalOpen || activeSuggestionFilter || isSortModalOpen) return;
          if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') runQuery();
      };
      window.addEventListener('keydown', handleShortcut);
      return () => window.removeEventListener('keydown', handleShortcut);
  });

  const openColumnModal = (type, id = null) => { setModalTarget({ type, id }); setIsModalOpen(true); };
  const handleColumnSelect = (colName) => {
      if (modalTarget.type === 'bulk') setQueryConfig(p => ({ ...p, bulkFilter: { ...p.bulkFilter, column: colName } }));
      else if (modalTarget.type === 'filter') updateFilter(modalTarget.id, 'column', colName);
  };

  useEffect(() => {
    const handleMouseMove = (e) => { if (resizingRef.current) { const { col, startX, startWidth } = resizingRef.current; setColumnWidths(prev => ({ ...prev, [col]: Math.max(50, startWidth + (e.clientX - startX)) })); }};
    const handleMouseUp = () => { resizingRef.current = null; document.body.style.cursor = 'default'; };
    document.addEventListener('mousemove', handleMouseMove); document.addEventListener('mouseup', handleMouseUp);
    return () => { document.removeEventListener('mousemove', handleMouseMove); document.removeEventListener('mouseup', handleMouseUp); };
  }, []);
  const startResizing = (e, col) => { e.preventDefault(); e.stopPropagation(); resizingRef.current = { col, startX: e.clientX, startWidth: columnWidths[col] || 150 }; document.body.style.cursor = 'col-resize'; };
  const handleDragStart = (e, ci) => e.dataTransfer.setData("colIndex", ci);
  const handleDrop = (e, ti) => {
      const si = parseInt(e.dataTransfer.getData("colIndex"));
      if (si === ti) return;
      const nc = [...resultState.visibleCols];
      const [mc] = nc.splice(si, 1);
      nc.splice(ti, 0, mc);
      setResultState(p => ({ ...p, visibleCols: nc }));
      setQueryConfig(p => ({ ...p, selectedCols: nc }));
  };

  const addFilterCondition = () => setQueryConfig(prev => ({ ...prev, filters: [...prev.filters, { id: Date.now(), column: '', condition: 'contains', value: '', operator: 'AND' }] }));
  const removeFilterCondition = (id) => setQueryConfig(prev => ({ ...prev, filters: prev.filters.filter(f => f.id !== id) }));
  const updateFilter = (id, field, value) => setQueryConfig(prev => ({ ...prev, filters: prev.filters.map(f => f.id === id ? { ...f, [field]: value } : f) }));
  
  const openSuggestionModal = (filterId) => { setActiveSuggestionFilter(filterId); };
  const handleSuggestionSave = (value) => {
      if (activeSuggestionFilter) { updateFilter(activeSuggestionFilter, 'value', value); setActiveSuggestionFilter(null); }
  };

  const checkCondition = useCallback((row, filter) => {
      if (!filter.column || !filter.value) return true; 
      const cellStr = String(row[filter.column] || '').trim();
      const cellLower = cellStr.toLowerCase();
      const cellNum = parseFloat(cellStr.replace(',', '.'));
      const searchVals = String(filter.value).split(/[,;]+/).map(s => s.trim()).filter(s => s);
      if (searchVals.length === 0) return true;

      if (filter.condition === 'not_contains') {
          return searchVals.every(sv => !checkSmartMatch(cellStr, sv));
      }
      if (filter.condition === 'not_equals') {
          return searchVals.every(sv => cellLower !== sv.toLowerCase());
      }
      
      return searchVals.some(searchVal => {
          const targetNum = parseFloat(searchVal.replace(',', '.'));
          switch (filter.condition) {
              case 'contains': return checkSmartMatch(cellStr, searchVal); 
              case 'equals': return cellLower === searchVal.toLowerCase();
              case 'starts': return cellLower.startsWith(searchVal.toLowerCase());
              case 'greater':
              case 'gte': return !Number.isNaN(cellNum) && !Number.isNaN(targetNum) && cellNum >= targetNum;
              case 'gt': return !Number.isNaN(cellNum) && !Number.isNaN(targetNum) && cellNum > targetNum;
              case 'less':
              case 'lte': return !Number.isNaN(cellNum) && !Number.isNaN(targetNum) && cellNum <= targetNum;
              case 'lt': return !Number.isNaN(cellNum) && !Number.isNaN(targetNum) && cellNum < targetNum;
              default: return true;
          }
      });
  }, []);

  const computeFilteredData = useCallback((sourceData, columnsList, cfg, filterMode) => {
    let filtered = [...sourceData];
    let orderedData = [];

    // LỌC THEO PASTE EXCEL (CHỈNH SỬA: Chèn dòng trắng nếu không tìm thấy)
    if (cfg?.bulkFilter?.values?.trim() && cfg?.bulkFilter?.column) {
      const targetCol = cfg.bulkFilter.column;
      const rawValues = cfg.bulkFilter.values.split(/[\n\r]+/).map(s => s.trim()).filter(s => s !== ''); 
      
      if (rawValues.length > 0) {
          rawValues.forEach(val => {
              let matches = [];
              const cellValLower = val.toLowerCase();

              if (filterMode === 'exact') {
                  matches = filtered.filter(row => String(row[targetCol] || '').trim().toLowerCase() === cellValLower);
              } else {
                  matches = filtered.filter(row => checkSmartMatch(String(row[targetCol] || ''), val));
              }

              if (matches.length > 0) {
                  orderedData.push(...matches);
              } else {
                  const blankRow = { _isBlank: true };
                  columnsList.forEach(col => blankRow[col] = '');
                  blankRow[targetCol] = val;
                  orderedData.push(blankRow);
              }
          });
          filtered = orderedData;
      }
    }

    filtered = filtered.filter(row => {
        if (row._isBlank) return true;
        let result = true; 
        (cfg?.filters || []).forEach((filter, index) => {
            const isMatch = checkCondition(row, filter);
            if (index === 0) result = isMatch;
            else if (filter.operator === 'AND') result = result && isMatch;
            else if (filter.operator === 'OR') result = result || isMatch;
        });
        return result;
    });

    return filtered;
  }, [checkCondition]);

  computeFilteredDataRef.current = computeFilteredData;

  const runQuery = useCallback(() => {
    setHistory(prev => ({ past: [...prev.past, { config: { ...queryConfig }, result: { ...resultState } }], future: [] }));
    const filtered = computeFilteredData(rawData, allColumns, queryConfig, bulkFilterMode);
    setResultState({ data: filtered, visibleCols: queryConfig.selectedCols, isExecuted: true });
    setKpiDrilldown(null);
    setCurrentPage(1); setSortRules([]); 
    setView('table'); if (window.innerWidth < 768) setIsQueryBuilderOpen(false);
  }, [rawData, allColumns, queryConfig, bulkFilterMode, resultState, computeFilteredData]);

  // --- PRESET HANDLERS ---
  const activeView = useMemo(
      () => savedPresets.find((p) => p.id === activeViewId && p.kind === 'view') || null,
      [savedPresets, activeViewId]
  );

  const isActiveViewDirty = useMemo(() => {
      if (!activeView || !activeView.payload) return false;
      const currentSig = createViewSignature({ queryConfig, bulkFilterMode, sortRules, kpis, charts });
      const baseSig = createViewSignature(activeView.payload);
      return currentSig !== baseSig;
  }, [activeView, queryConfig, bulkFilterMode, sortRules, kpis, charts]);

  const existingPresetGroups = useMemo(
      () => Array.from(new Set(savedPresets.map((p) => p.group).filter(Boolean))),
      [savedPresets]
  );

  const pinnedPresets = useMemo(
      () => savedPresets.filter((p) => p.pinned),
      [savedPresets]
  );

  const savedChartPresets = useMemo(
      () => savedPresets.filter((p) => p.kind === 'chart'),
      [savedPresets]
  );

  const openSaveCurrentModal = (mode = 'create') => {
      setSaveModalContext({
          mode,
          kind: 'view',
          name: mode === 'save_as' && activeView ? `${activeView.name} (Bản sao)` : '',
          group: activeView?.group || 'Chung',
          note: '',
          pinned: false,
          summaryText: summarizePreset({
              kind: 'view',
              payload: { queryConfig, sortRules, kpis, charts }
          })
      });
  };

  const openSaveChartModal = (chartConfig) => {
      const autoTitle = chartConfig.title?.trim()
          || (chartConfig.segmentBy
              ? `${chartConfig.x} theo ${chartConfig.segmentBy}`
              : `Thống kê ${chartConfig.x || 'biểu đồ'}`);
      const cleanChart = {
          title: chartConfig.title || '',
          type: chartConfig.type || 'bar',
          x: chartConfig.x || '',
          segmentBy: chartConfig.segmentBy || '',
          sortBy: chartConfig.sortBy || 'name_asc',
          limit: chartConfig.limit || 20,
          showTotal: chartConfig.showTotal !== false
      };
      setSaveModalContext({
          mode: 'create',
          lockKind: 'chart',
          kind: 'chart',
          name: autoTitle,
          group: activeView?.group || 'Chung',
          note: '',
          pinned: false,
          chartPayload: cleanChart,
          summaryText: summarizePreset({ kind: 'chart', payload: { chart: cleanChart } })
      });
  };

  const openEditPresetModal = (item) => {
      setSaveModalContext({
          mode: 'edit',
          editingId: item.id,
          kind: item.kind,
          lockKind: item.kind === 'chart' ? 'chart' : undefined,
          name: item.name,
          group: item.group || 'Chung',
          note: item.note || '',
          pinned: Boolean(item.pinned),
          summaryText: summarizePreset(item)
      });
  };

  const buildCurrentViewPayload = () => ({
      queryConfig: JSON.parse(JSON.stringify(queryConfig)),
      bulkFilterMode,
      sortRules: JSON.parse(JSON.stringify(sortRules)),
      kpis: JSON.parse(JSON.stringify(kpis)),
      charts: JSON.parse(JSON.stringify(charts)),
      activeView: view
  });

  const buildCurrentFilterPayload = () => ({
      queryConfig: JSON.parse(JSON.stringify(queryConfig)),
      bulkFilterMode,
      sortRules: JSON.parse(JSON.stringify(sortRules))
  });

  const handleSavePresetSubmit = ({ saveAction, targetPresetId, updatePayload, kind, name, group, note, pinned }) => {
      const nowIso = new Date().toISOString();

      if (saveAction === 'edit' && saveModalContext?.editingId) {
          const updatedList = savedPresets.map((item) => {
              if (item.id !== saveModalContext.editingId) return item;
              const nextPayload = updatePayload
                  ? (item.kind === 'filter' ? buildCurrentFilterPayload() : item.kind === 'view' ? buildCurrentViewPayload() : item.payload)
                  : item.payload;
              return {
                  ...item,
                  name,
                  group,
                  note,
                  pinned,
                  updatedAt: nowIso,
                  sourceName: updatePayload ? (config.name || item.sourceName || '') : item.sourceName,
                  payload: nextPayload
              };
          });
          persistPresets(updatedList);
          triggerToast(updatePayload ? `Đã cập nhật thông tin & cấu hình cho "${name}"!` : `Đã cập nhật "${name}"!`);
          return;
      }

      if (saveAction === 'overwrite' && targetPresetId) {
          const nextPayload = kind === 'chart'
              ? { chart: { ...(saveModalContext?.chartPayload || {}), title: saveModalContext?.chartPayload?.title || name } }
              : kind === 'filter'
                  ? buildCurrentFilterPayload()
                  : buildCurrentViewPayload();

          const updatedList = savedPresets.map((item) =>
              item.id === targetPresetId
                  ? {
                        ...item,
                        name,
                        group,
                        note,
                        pinned,
                        updatedAt: nowIso,
                        sourceName: config.name || item.sourceName || '',
                        payload: nextPayload
                    }
                  : item
          );
          persistPresets(updatedList);
          if (kind === 'view') {
              updateActiveViewId(targetPresetId);
          }
          triggerToast(`Đã cập nhật đè "${name}"!`);
          return;
      }

      const id = `preset_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      let payload;
      if (kind === 'chart') {
          const chartBase = saveModalContext?.chartPayload || {};
          payload = { chart: { ...chartBase, title: chartBase.title || name } };
      } else if (kind === 'filter') {
          payload = buildCurrentFilterPayload();
      } else {
          payload = buildCurrentViewPayload();
      }

      const newPreset = {
          id,
          kind,
          name,
          group,
          note,
          pinned,
          createdAt: nowIso,
          updatedAt: nowIso,
          sourceName: config.name || '',
          payload
      };

      clearDeletedPreset(id);
      const nextList = [newPreset, ...savedPresets];
      persistPresets(nextList);
      if (kind === 'view') {
          updateActiveViewId(id);
      }
      triggerToast(`Đã lưu "${name}" vào thư viện!`);
  };

  const handleOverwritePresetItem = (targetItem) => {
      if (!targetItem) return;
      const nowIso = new Date().toISOString();
      const nextPayload = targetItem.kind === 'filter'
          ? buildCurrentFilterPayload()
          : buildCurrentViewPayload();
      const updatedList = savedPresets.map((item) =>
          item.id === targetItem.id
              ? {
                    ...item,
                    updatedAt: nowIso,
                    sourceName: config.name || item.sourceName || '',
                    payload: nextPayload
                }
              : item
      );
      persistPresets(updatedList);
      if (targetItem.kind === 'view') {
          updateActiveViewId(targetItem.id);
      }
      triggerToast(`Đã cập nhật đè cấu hình hiện tại vào "${targetItem.name}"!`);
  };

  const handleOverwriteActiveView = () => {
      if (!activeView) return;
      handleOverwritePresetItem(activeView);
  };

  const handleDuplicatePreset = (item) => {
      const nowIso = new Date().toISOString();
      const id = `preset_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const cloned = {
          ...JSON.parse(JSON.stringify(item)),
          id,
          name: `${item.name} (Bản sao)`,
          pinned: false,
          createdAt: nowIso,
          updatedAt: nowIso
      };
      clearDeletedPreset(id);
      persistPresets([cloned, ...savedPresets]);
      triggerToast(`Đã nhân bản "${item.name}"`);
  };

  const handleTogglePinPreset = (id) => {
      const nextList = savedPresets.map((item) =>
          item.id === id ? { ...item, pinned: !item.pinned } : item
      );
      persistPresets(nextList);
  };

  const handleDeletePreset = (id) => {
      recordDeletedPreset(id);
      const nextList = savedPresets.filter((item) => item.id !== id);
      persistPresets(nextList);
      if (activeViewId === id) updateActiveViewId(null);
      triggerToast('Đã xóa mẫu khỏi thư viện.');
  };

  const handleApplyPreset = (item) => {
      if (!item || !item.payload) return;
      const missingCols = collectMissingColumns(item, allColumns);

      if (item.kind === 'chart') {
          const chartCfg = item.payload.chart || {};
          const newChart = {
              ...chartCfg,
              id: Date.now() + Math.floor(Math.random() * 1000),
              title: chartCfg.title || item.name
          };
          setCharts((prev) => [...prev, newChart]);

          if (!resultState.isExecuted && rawData.length > 0) {
              const filtered = computeFilteredData(rawData, allColumns, queryConfig, bulkFilterMode);
              const visible = queryConfig.selectedCols.length > 0 ? queryConfig.selectedCols : allColumns.slice(0, 5);
              setResultState({ data: filtered, visibleCols: visible, isExecuted: true });
          }
          setView('analytics');
          if (missingCols.length > 0) {
              triggerToast(`Đã thêm biểu đồ "${item.name}". Lưu ý thiếu cột: ${missingCols.join(', ')}`, 4500);
          } else {
              triggerToast(`Đã thêm biểu đồ "${item.name}"`);
          }
          return;
      }

      setHistory((prev) => ({
          past: [...prev.past, { config: { ...queryConfig }, result: { ...resultState } }],
          future: []
      }));

      const p = item.payload;
      const rawSelected = p.queryConfig?.selectedCols || [];
      const validSelected = allColumns.length > 0
          ? rawSelected.filter((c) => allColumns.includes(c))
          : rawSelected;
      const finalCols = validSelected.length > 0 ? validSelected : allColumns.slice(0, 5);

      const nextQuery = {
          selectedCols: finalCols,
          bulkFilter: p.queryConfig?.bulkFilter
              ? { ...p.queryConfig.bulkFilter }
              : { column: '', values: '' },
          filters: Array.isArray(p.queryConfig?.filters) && p.queryConfig.filters.length > 0
              ? p.queryConfig.filters.map((f, idx) => ({ ...f, id: f.id || Date.now() + idx }))
              : [{ id: Date.now(), column: '', condition: 'contains', value: '', operator: 'AND' }]
      };
      const nextBulkMode = p.bulkFilterMode || 'exact';
      const nextSortRules = Array.isArray(p.sortRules) ? [...p.sortRules] : [];

      setQueryConfig(nextQuery);
      setBulkFilterMode(nextBulkMode);
      setSortRules(nextSortRules);
      setKpiDrilldown(null);
      setCurrentPage(1);

      if (item.kind === 'view') {
          setKpis(Array.isArray(p.kpis) ? p.kpis : []);
          setCharts(Array.isArray(p.charts) ? p.charts : []);
          updateActiveViewId(item.id);
          setView(p.activeView === 'analytics' ? 'analytics' : 'table');
      } else {
          if (!resultState.isExecuted) setView('table');
      }

      if (rawData.length > 0) {
          const filtered = computeFilteredData(rawData, allColumns, nextQuery, nextBulkMode);
          setResultState({ data: filtered, visibleCols: finalCols, isExecuted: true });
          pendingPresetApplyRef.current = null;
      } else {
          pendingPresetApplyRef.current = item;
      }
      if (window.innerWidth < 768) setIsQueryBuilderOpen(false);

      if (missingCols.length > 0) {
          triggerToast(
              `Đã áp dụng "${item.name}". Lưu ý ${missingCols.length} cột không có ở Sheet này: ${missingCols.slice(0, 3).join(', ')}`,
              5000
          );
      } else {
          triggerToast(`Đã áp dụng "${item.name}"!`);
      }
  };

  useEffect(() => {
      if (rawData.length > 0 && pendingPresetApplyRef.current) {
          const pendingItem = pendingPresetApplyRef.current;
          pendingPresetApplyRef.current = null;
          handleApplyPreset(pendingItem);
      }
  });

  const getColumnOptions = useCallback((colName) => {
      if (!colName || !rawData.length) return [];
      return [...new Set(rawData.map(r => r[colName]))].sort().filter(v => v);
  }, [rawData]);

  const handleUndo = () => { if (history.past.length === 0) return; const prev = history.past[history.past.length - 1]; setHistory({ past: history.past.slice(0, -1), future: [{ config: { ...queryConfig }, result: { ...resultState } }, ...history.future] }); setQueryConfig(prev.config); setResultState(prev.result); setKpiDrilldown(null); };
  const handleRedo = () => { if (history.future.length === 0) return; const next = history.future[0]; setHistory({ past: [...history.past, { config: { ...queryConfig }, result: { ...resultState } }], future: history.future.slice(1) }); setQueryConfig(next.config); setResultState(next.result); setKpiDrilldown(null); };
  
  const handleCellClick = (r, c) => {
      if (!isMobileSelectMode) return;
      if (selection.start.row === null || !selection.isDragging) {
           setSelection({ start: { row: r, col: c }, end: { row: r, col: c }, isDragging: true });
           triggerToast("Hãy chạm vào ô cuối cùng để chọn vùng");
      } else {
           setSelection(prev => ({ ...prev, end: { row: r, col: c }, isDragging: false }));
      }
  };

  // CHỈNH SỬA MOUSE DOWN: Thêm tính năng Shift + Click
  const handleMouseDown = (e, r, c) => { 
      if (!isMobileSelectMode) {
          if (e.shiftKey && selection.start.row !== null) {
              // Nếu giữ Shift -> Cập nhật điểm cuối, giữ nguyên điểm đầu
              setSelection(prev => ({ ...prev, end: { row: r, col: c }, isDragging: false }));
              window.getSelection()?.removeAllRanges(); // Chống bôi đen text xanh
          } else {
              // Click bình thường -> Bắt đầu vùng chọn mới
              setSelection({ start: { row: r, col: c }, end: { row: r, col: c }, isDragging: true }); 
          }
      } 
  };
  
  const handleMouseEnter = (r, c) => { if (selection.isDragging && !isMobileSelectMode) setSelection(prev => ({ ...prev, end: { row: r, col: c } })); };
  useEffect(() => { const up = () => { if (selection.isDragging && !isMobileSelectMode) setSelection(p => ({ ...p, isDragging: false })); }; window.addEventListener('mouseup', up); return () => window.removeEventListener('mouseup', up); }, [selection.isDragging, isMobileSelectMode]);
  
  const activeTableRows = kpiDrilldown ? kpiDrilldown.data : resultState.data;

  const handleInspectKPI = (kpiConfig) => {
      const validData = resultState.data.filter(d => !d._isBlank);
      const matchedRows = evaluateKPIRows(validData, kpiConfig);
      if (matchedRows.length === 0) {
          triggerToast(`Không có sinh viên nào khớp với KPI "${kpiConfig.title || 'Chỉ số'}"`);
          return;
      }
      setKpiDrilldown({ title: kpiConfig.title || 'Chỉ số', data: matchedRows });
      setCurrentPage(1);
      setSelection({ start: { row: null, col: null }, end: { row: null, col: null }, isDragging: false });
      setView('table');
      triggerToast(`Đang xem ${matchedRows.length.toLocaleString('vi-VN')} SV từ KPI "${kpiConfig.title || 'Chỉ số'}"`);
  };

  const getSelectionRange = useCallback(() => { const { start, end } = selection; if (start.row === null) return null; return { minR: Math.min(start.row, end.row), maxR: Math.max(start.row, end.row), minC: Math.min(start.col, end.col), maxC: Math.max(start.col, end.col) }; }, [selection]);
  const handleCopyAll = () => { if (!activeTableRows.length) return; const headers = resultState.visibleCols.join('\t'); const body = activeTableRows.map(row => resultState.visibleCols.map(col => formatValue(row[col])).join('\t')).join('\n'); secureCopy(`${headers}\n${body}`).then(() => triggerToast(`Đã copy toàn bộ ${activeTableRows.length} dòng!`)); };
  
  const isCellSelected = (r, c) => { const rg = getSelectionRange(); return rg && r >= rg.minR && r <= rg.maxR && c >= rg.minC && c <= rg.maxC; };
  const filteredColumns = allColumns.filter(c => c.toLowerCase().includes(colSearchTerm.toLowerCase()));

  const handleQuickSort = (key) => {
      if (sortRules.length > 0 && sortRules[0].column === key) {
          const newDir = sortRules[0].direction === 'asc' ? 'desc' : 'asc';
          setSortRules([{ column: key, direction: newDir }]); 
      } else {
          setSortRules([{ column: key, direction: 'asc' }]);
      }
  };

  const sortedData = useMemo(() => {
      if (!sortRules || sortRules.length === 0) return activeTableRows;
      let data = [...activeTableRows];
      data.sort((a, b) => {
          for (const rule of sortRules) {
              const aVal = String(a[rule.column] || '');
              const bVal = String(b[rule.column] || '');
              let comparison = 0;
              const aNum = parseFloat(aVal);
              const bNum = parseFloat(bVal);
              if (!isNaN(aNum) && !isNaN(bNum)) { comparison = aNum - bNum; } else { comparison = aVal.localeCompare(bVal, 'vi'); }
              if (comparison !== 0) { return rule.direction === 'asc' ? comparison : -comparison; }
          }
          return 0;
      });
      return data;
  }, [activeTableRows, sortRules]);

  const currentTableData = useMemo(() => { if (itemsPerPage === 'all') return sortedData; const start = (currentPage - 1) * itemsPerPage; return sortedData.slice(start, start + itemsPerPage); }, [sortedData, currentPage, itemsPerPage]);
  const totalPages = itemsPerPage === 'all' ? 1 : Math.ceil(sortedData.length / itemsPerPage);
  const handleItemsPerPageChange = (val) => { setItemsPerPage(val === 'all' ? 'all' : Number(val)); setCurrentPage(1); };

  const handleCopy = useCallback(async () => { 
      const rg = getSelectionRange(); 
      if (!rg || !activeTableRows.length) return; 
      const pageData = itemsPerPage === 'all' ? sortedData : sortedData.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage); 
      const rows = pageData.slice(rg.minR, rg.maxR + 1); 
      const cols = resultState.visibleCols; 
      const txt = rows.map(r => { const vals = []; for (let c = rg.minC; c <= rg.maxC; c++) vals.push(formatValue(r[cols[c]])); return vals.join('\t'); }).join('\n'); 
      await secureCopy(txt);
      triggerToast('Đã copy dữ liệu chọn!');
  }, [getSelectionRange, activeTableRows, resultState.visibleCols, sortedData, currentPage, itemsPerPage, triggerToast]);

  useEffect(() => {
      const kd = (e) => {
          if ((e.ctrlKey || e.metaKey) && e.key === 'c') {
              const tag = document.activeElement?.tagName;
              const isEditingText = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || document.activeElement?.isContentEditable;
              if (isEditingText || isLibraryOpen || saveModalContext) return;
              if (selection.start.row === null || view !== 'table') return;
              e.preventDefault();
              handleCopy();
          }
      };
      window.addEventListener('keydown', kd);
      return () => window.removeEventListener('keydown', kd);
  }, [handleCopy, isLibraryOpen, saveModalContext, selection.start.row, view]);

  const activeFilterObj = queryConfig.filters.find(f => f.id === activeSuggestionFilter);
  const suggestionOptions = activeFilterObj ? getColumnOptions(activeFilterObj.column) : [];
  const suggestionInitialValue = activeFilterObj ? activeFilterObj.value : "";

  const renderSaveStatus = () => {
      if (!isConfigLoaded) return null;
      if (saveStatus === 'saving') return <span className="text-xs text-blue-600 font-medium flex items-center gap-1"><RefreshCw size={12} className="animate-spin"/> Đang lưu...</span>;
      if (saveStatus === 'unsaved') return <span className="text-xs text-slate-400 font-medium flex items-center gap-1">...</span>;
      return <span className="text-xs text-green-600 font-medium flex items-center gap-1"><CheckCircle2 size={12}/> Đã lưu</span>;
  };

  const hasQuickBar = pinnedPresets.length > 0 || Boolean(activeView);

  const headerElement = (
      <header className={`bg-white border-b border-slate-200 px-4 md:px-6 py-3 flex items-center justify-between ${isQuickBarPinned && hasQuickBar ? '' : 'sticky top-0 z-30 shadow-sm'}`}>
        <div className="flex items-center gap-3"><div className="bg-blue-900 text-white p-2 rounded hidden md:block"><LayoutTemplate size={20} /></div><div><h1 className="font-bold text-blue-900 leading-tight text-sm md:text-base">{config.name || 'PKA MANAGEMENT'}</h1><p className="text-xs text-slate-500 hidden md:block">Hệ thống Tra cứu & Phân tích dữ liệu</p></div></div>
        <div className="flex items-center gap-2 md:gap-3">
            
            <div className="bg-slate-50 border border-slate-200 rounded-full px-3 py-1 flex items-center gap-2">
                <Cloud size={14} className="text-slate-400"/>
                {renderSaveStatus()}
            </div>

            <button
                onClick={() => {
                    setLibraryInitialKind('all');
                    setIsLibraryOpen(true);
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-blue-900 bg-blue-50 hover:bg-blue-100 rounded border border-blue-200 transition-colors"
                title="Mở thư viện View & Mẫu Biểu đồ đã lưu"
            >
                <Bookmark size={14} />
                <span className="hidden sm:inline">Thư viện mẫu</span>
                {savedPresets.length > 0 && (
                    <span className="bg-blue-900 text-white text-[10px] px-1.5 py-0.2 rounded-full">
                        {savedPresets.length}
                    </span>
                )}
            </button>

            {activeView && (
                <button
                    onClick={handleOverwriteActiveView}
                    className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded transition-colors shadow-sm ${isActiveViewDirty ? 'bg-amber-600 hover:bg-amber-700 text-white' : 'bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200'}`}
                    title={`Cập nhật đè cấu hình hiện tại vào View "${activeView.name}"`}
                >
                    <Save size={14} />
                    <span className="hidden md:inline">Cập nhật View</span>
                </button>
            )}

            <button
                onClick={() => openSaveCurrentModal('create')}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-blue-900 hover:bg-blue-800 rounded transition-colors shadow-sm"
                title="Lưu View mới hoặc chọn mẫu cũ để cập nhật đè"
            >
                <BookmarkPlus size={14} />
                <span className="hidden md:inline">Lưu View</span>
            </button>

            <button onClick={onChangeSource} className="flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded border border-slate-200 transition-colors"><Database size={14} /> <span className="hidden md:inline">Đổi nguồn</span></button>
            <button onClick={() => fetchGoogleSheetData(true)} className="p-2 text-blue-700 bg-blue-50 rounded hover:bg-blue-100" title="Tải lại dữ liệu mới nhất từ Google Sheet"><RefreshCw size={18} className={loading ? 'animate-spin' : ''} /></button>
            <div className="hidden md:flex items-center gap-2 bg-slate-50 rounded p-1"><button onClick={handleUndo} disabled={history.past.length === 0} className="p-2 text-slate-600 disabled:opacity-30"><Undo size={18} /></button><button onClick={handleRedo} disabled={history.future.length === 0} className="p-2 text-slate-600 disabled:opacity-30"><Redo size={18} /></button></div>
            <div className="flex items-center gap-2">{user.imageUrl && <img src={user.imageUrl} alt="Avatar" className="w-8 h-8 rounded-full" />}<button onClick={onLogout} className="text-slate-400 hover:text-red-500 ml-2" title="Đăng xuất"><LogOut size={18} /></button></div>
        </div>
      </header>
  );

  const quickBarElement = hasQuickBar ? (
      <div className={`px-4 md:px-6 py-2 flex flex-wrap items-center justify-between gap-2 ${isQuickBarPinned ? 'bg-slate-50/95 backdrop-blur-sm border-b border-slate-200' : 'bg-white border-b border-slate-200'}`}>
          <div className="flex flex-wrap items-center gap-1.5">
              <button
                  onClick={toggleQuickBarPin}
                  className={`p-1 rounded border text-[11px] flex items-center gap-1 transition-colors mr-1 ${isQuickBarPinned ? 'bg-amber-100 text-amber-800 border-amber-300 font-semibold' : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-100'}`}
                  title={isQuickBarPinned ? 'Đang ghim thanh Truy cập nhanh khi cuộn (bấm để bỏ ghim)' : 'Ghim thanh Truy cập nhanh cố định khi cuộn trang'}
              >
                  {isQuickBarPinned ? <Pin size={12} /> : <PinOff size={12} />}
                  <span className="hidden sm:inline">Truy cập nhanh</span>
              </button>
              {pinnedPresets.map((item) => {
                  const isCur = activeViewId === item.id;
                  return (
                      <button
                          key={item.id}
                          onClick={() => handleApplyPreset(item)}
                          className={`px-2.5 py-1 rounded-full text-xs font-medium border transition-colors flex items-center gap-1.5 ${isCur ? 'bg-blue-900 text-white border-blue-900 shadow-sm' : item.kind === 'chart' ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100' : item.kind === 'filter' ? 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100' : 'bg-white text-blue-900 border-blue-200 hover:bg-blue-50'}`}
                          title={`${item.group || 'Chung'} · ${summarizePreset(item)}`}
                      >
                          <span>{item.name}</span>
                      </button>
                  );
              })}
          </div>

          {activeView && (
              <div className="flex flex-wrap items-center gap-1.5 bg-white border border-slate-200 rounded-lg px-2.5 py-1 text-xs shadow-sm">
                  <span className="text-slate-500">Đang mở:</span>
                  <span className="font-bold text-blue-900 max-w-[180px] truncate">{activeView.name}</span>
                  {isActiveViewDirty && (
                      <span className="text-[10px] font-semibold bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded">
                          Đã chỉnh sửa
                      </span>
                  )}
                  <button
                      onClick={handleOverwriteActiveView}
                      className={`px-2 py-0.5 rounded text-[11px] font-bold flex items-center gap-1 transition-colors ${isActiveViewDirty ? 'bg-amber-600 text-white hover:bg-amber-700' : 'bg-blue-900 text-white hover:bg-blue-800'}`}
                      title="Cập nhật đè cấu hình hiện tại vào View này"
                  >
                      <Save size={11} /> Cập nhật
                  </button>
                  <button
                      onClick={() => openSaveCurrentModal('save_as')}
                      className="px-2 py-0.5 bg-white text-slate-700 border border-slate-300 rounded text-[11px] font-semibold hover:bg-slate-100 flex items-center gap-1"
                      title="Lưu thành một View mới riêng biệt"
                  >
                      <CopyPlus size={11} /> Lưu mới
                  </button>
                  <button
                      onClick={() => updateActiveViewId(null)}
                      className="text-slate-400 hover:text-red-500 ml-1"
                      title="Bỏ liên kết View đang mở"
                  >
                      <X size={13} />
                  </button>
              </div>
          )}
      </div>
  ) : null;

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col font-sans text-slate-800">
      {isQuickBarPinned && hasQuickBar ? (
          <div className="sticky top-0 z-30 shadow-sm bg-white">
              {headerElement}
              {quickBarElement}
          </div>
      ) : (
          <>
              {headerElement}
              {quickBarElement}
          </>
      )}

      <main className="flex-1 p-3 md:p-6 overflow-hidden flex flex-col gap-4 md:gap-6">
        {sessionMinutesLeft <= 5 && (
            <div className={`px-4 py-2.5 rounded-xl border flex flex-wrap items-center justify-between gap-2 text-xs ${sessionMinutesLeft <= 0 ? 'bg-red-50 border-red-200 text-red-800' : 'bg-amber-50 border-amber-200 text-amber-800'}`}>
                <div className="flex items-center gap-2 font-medium">
                    <AlertCircle size={16} className="shrink-0" />
                    <span>
                        {sessionMinutesLeft <= 0
                            ? 'Phiên đăng nhập Google đã hết hạn — hãy bấm Gia hạn phiên để tiếp tục tải & đồng bộ mà không mất công việc đang mở.'
                            : `Phiên đăng nhập Google sắp hết hạn (còn khoảng ${sessionMinutesLeft} phút) — gia hạn ngay để tránh gián đoạn khi lưu.`}
                    </span>
                </div>
                <button
                    onClick={() => { setRenewingSession(true); renewSession(); }}
                    disabled={renewingSession}
                    className={`px-3 py-1.5 rounded-lg font-bold text-white flex items-center gap-1.5 transition-colors disabled:opacity-60 ${sessionMinutesLeft <= 0 ? 'bg-red-600 hover:bg-red-700' : 'bg-amber-600 hover:bg-amber-700'}`}
                >
                    <RefreshCw size={13} className={renewingSession ? 'animate-spin' : ''} />
                    {renewingSession ? 'Đang gia hạn...' : 'Gia hạn phiên Google'}
                </button>
            </div>
        )}
        {loadError && (<div className="bg-red-50 text-red-700 p-4 rounded-lg border border-red-200 flex items-center justify-between"><span>{loadError}</span><button onClick={() => setLoadError(null)}><X size={18}/></button></div>)}

        <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4 md:p-5 flex flex-col gap-4">
            <div className="flex justify-between items-center border-b border-slate-100 pb-2 cursor-pointer" onClick={() => setIsQueryBuilderOpen(!isQueryBuilderOpen)}>
                 <h2 className="text-base md:text-lg font-bold text-blue-900 flex items-center gap-2">
                    <Filter size={20} /> Advanced Query Builder 
                    <button onClick={(e) => { e.stopPropagation(); resetFilters(); }} title="Làm mới bộ lọc (Mặc định)" className="p-1 hover:bg-blue-100 rounded-full text-slate-400 hover:text-blue-900 ml-2 transition-colors"><RotateCcw size={16}/></button>
                    {!isQueryBuilderOpen && <span className="text-xs font-normal text-slate-400 ml-2">(Mở rộng)</span>}
                 </h2>
                 <div className="flex items-center gap-2"><span className="text-xs text-slate-500 hidden md:inline">{loading ? 'Đang tải...' : `Source: ${rawData.length} dòng`}</span>{isQueryBuilderOpen ? <ChevronUp size={20} className="text-slate-400"/> : <ChevronDown size={20} className="text-slate-400"/>}</div>
            </div>

            <AnimatePresence>
            {isQueryBuilderOpen && (
                <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="grid grid-cols-1 lg:grid-cols-12 gap-6 overflow-hidden">
                    <div className="lg:col-span-3 border-r border-slate-100 lg:pr-4 flex flex-col gap-2">
                        <label className="text-sm font-bold text-slate-700 flex items-center gap-2"><List size={16} /> 1. Chọn cột hiển thị</label>
                        <div className="relative">
                            <Search size={14} className="absolute left-2 top-2 text-slate-400"/>
                            <input type="text" placeholder="Tìm tên cột..." className="w-full pl-8 pr-8 py-1 text-xs border border-slate-200 rounded focus:border-blue-500 outline-none" value={colSearchTerm} onChange={(e) => setColSearchTerm(e.target.value)} />
                            {colSearchTerm && <button onClick={() => setColSearchTerm('')} className="absolute right-2 top-1.5 text-slate-400 hover:text-red-500"><X size={14}/></button>}
                        </div>
                        <div className="flex gap-2 text-xs mb-1"><button onClick={() => setQueryConfig(p => ({...p, selectedCols: allColumns}))} className="text-blue-700 hover:underline">All</button><button onClick={() => setQueryConfig(p => ({...p, selectedCols: []}))} className="text-slate-500 hover:underline">None</button></div>
                        <div className="flex-1 overflow-y-auto max-h-[40vh] md:max-h-[50vh] border border-slate-200 rounded p-2 bg-slate-50 grid grid-cols-2 gap-x-2 gap-y-1 content-start">{filteredColumns.map(col => (<label key={col} className="flex items-center gap-2 text-xs cursor-pointer hover:bg-white p-1 rounded transition-colors" title={col}><input type="checkbox" checked={queryConfig.selectedCols.includes(col)} onChange={() => setQueryConfig(p => ({...p, selectedCols: p.selectedCols.includes(col) ? p.selectedCols.filter(c => c !== col) : [...p.selectedCols, col]}))} className="rounded text-blue-900 focus:ring-blue-900 shrink-0" /><span className="truncate">{col}</span></label>))}</div>
                    </div>

                    <div className="lg:col-span-6 flex flex-col gap-4 lg:px-2">
                        <label className="text-sm font-bold text-slate-700 flex items-center gap-2"><Settings size={16} /> 2. Thiết lập điều kiện</label>
                        <div className="bg-slate-50 p-3 rounded border border-slate-200">
                            <div className="flex justify-between mb-2">
                                <span className="text-xs font-semibold uppercase text-slate-500">Lọc theo danh sách (Paste Excel)</span>
                                <div className="flex gap-2 text-xs">
                                    <label className="flex items-center gap-1 cursor-pointer"><input type="radio" name="bulkMode" checked={bulkFilterMode === 'exact'} onChange={() => setBulkFilterMode('exact')} /> Chính xác</label>
                                    <label className="flex items-center gap-1 cursor-pointer"><input type="radio" name="bulkMode" checked={bulkFilterMode === 'partial'} onChange={() => setBulkFilterMode('partial')} /> Gần đúng</label>
                                </div>
                            </div>
                            <div className="flex flex-col md:flex-row gap-2 relative">
                                <div onClick={() => openColumnModal('bulk')} className="w-full md:w-1/3 border border-slate-300 rounded px-3 py-2 text-sm bg-white cursor-pointer hover:border-blue-500 flex justify-between items-center"><span className={`truncate ${!queryConfig.bulkFilter.column ? 'text-slate-400' : 'text-slate-800'}`}>{queryConfig.bulkFilter.column || "Cột đối chiếu"}</span><ChevronDown size={14} className="text-slate-400"/></div>
                                <div className="flex-1 relative"><textarea className="w-full h-full border border-slate-300 rounded px-3 py-2 pr-8 text-sm min-h-[40px] max-h-[80px] focus:ring-2 focus:ring-blue-500 outline-none" placeholder="Paste danh sách mã SV, SĐT..." value={queryConfig.bulkFilter.values} onChange={(e) => setQueryConfig(p => ({ ...p, bulkFilter: { ...p.bulkFilter, values: e.target.value } }))} />{queryConfig.bulkFilter.values && <button onClick={() => setQueryConfig(p => ({...p, bulkFilter: {...p.bulkFilter, values: ''}}))} className="absolute right-2 top-2 text-slate-400 hover:text-red-500 bg-white rounded-full"><X size={14}/></button>}</div>
                            </div>
                        </div>
                        <div className="flex flex-col gap-2">
                            <div className="flex justify-between items-center bg-slate-100 p-2 rounded">
                                <span className="text-xs font-semibold uppercase text-slate-500">Điều kiện chi tiết</span>
                                <button onClick={addFilterCondition} className="text-xs flex items-center gap-1 bg-blue-900 text-white px-3 py-1.5 rounded hover:bg-blue-800 shadow-sm transition-transform active:scale-95">
                                    <Plus size={14} /> <span className="font-medium">Thêm điều kiện</span>
                                </button>
                            </div>
                            <div className="max-h-48 overflow-y-auto pr-1 space-y-2">
                                {queryConfig.filters.map((filter, idx) => (
                                    <div key={filter.id} className="flex flex-col md:flex-row gap-2 items-start md:items-center text-sm border-b md:border-none border-slate-100 pb-2 md:pb-0 bg-white p-2 rounded">
                                        <div className="flex items-center gap-1">{idx > 0 ? (<select className="border border-slate-300 bg-slate-100 rounded px-1 py-2 text-xs font-bold w-16" value={filter.operator} onChange={(e) => updateFilter(filter.id, 'operator', e.target.value)}><option value="AND">VÀ</option><option value="OR">HOẶC</option></select>) : <span className="text-slate-400 font-mono text-xs w-16 text-center">Bắt đầu</span>}</div>
                                        <div onClick={() => openColumnModal('filter', filter.id)} className="flex-1 border border-slate-300 rounded px-3 py-2 cursor-pointer hover:border-blue-500 bg-white flex justify-between items-center"><span className={`truncate ${!filter.column ? 'text-slate-400' : 'text-slate-800'}`}>{filter.column || "(Chọn cột)"}</span><ChevronDown size={14} className="text-slate-400"/></div>
                                        <select className="border border-slate-300 rounded px-2 py-2 w-full md:w-1/4" value={filter.condition} onChange={(e) => updateFilter(filter.id, 'condition', e.target.value)}><option value="contains">Chứa</option><option value="not_contains">Không chứa</option><option value="equals">Bằng tuyệt đối</option><option value="not_equals">Khác</option><option value="starts">Bắt đầu với</option><option value="greater">Lớn hơn/bằng (≥)</option><option value="gt">Lớn hơn (&gt;)</option><option value="less">Nhỏ hơn/bằng (≤)</option><option value="lt">Nhỏ hơn (&lt;)</option></select>
                                        <div className="flex-1 w-full relative flex gap-1">
                                            <input type="text" className="w-full border border-slate-300 rounded px-3 py-2 pr-8" placeholder="Giá trị..." value={filter.value} onChange={(e) => updateFilter(filter.id, 'value', e.target.value)} />
                                            {filter.value && <button onClick={() => updateFilter(filter.id, 'value', '')} className="absolute right-12 top-2.5 text-slate-400 hover:text-red-500"><X size={14}/></button>}
                                            {filter.column && <button onClick={() => openSuggestionModal(filter.id)} className="p-2 border border-slate-300 rounded hover:bg-slate-50 text-blue-600"><List size={16}/></button>}
                                        </div>
                                        <button onClick={() => removeFilterCondition(filter.id)} className="text-red-400 hover:text-red-600 p-1 self-end md:self-center"><Trash2 size={16} /></button>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>

                    <div className="lg:col-span-3 border-l border-slate-100 lg:pl-4 flex flex-col justify-end pb-1">
                        <button onClick={runQuery} disabled={loading} className="w-full py-3 bg-blue-900 hover:bg-blue-800 disabled:bg-slate-300 text-white rounded-lg shadow-md font-bold flex items-center justify-center gap-2 transition-transform active:scale-95">
                            {loading ? <RefreshCw className="animate-spin" /> : <Play size={20} fill="currentColor" />} {loading ? 'ĐANG TẢI...' : 'CHẠY TRUY VẤN'} <span className="text-[10px] opacity-60 ml-1 font-normal hidden md:inline">(Cmd/Ctrl + Enter)</span>
                        </button>
                    </div>
                </motion.div>
            )}
            </AnimatePresence>
        </div>

        <div className="flex-1 min-h-0 bg-white rounded-xl shadow-sm border border-slate-200 flex flex-col overflow-hidden">
            <div className="flex flex-wrap gap-2 justify-between items-center px-4 pt-2 border-b border-slate-200 bg-slate-50">
                 <div className="flex gap-2"><button onClick={() => setView('table')} className={`px-4 py-2 text-sm font-bold rounded-t-lg flex items-center gap-2 ${view === 'table' ? 'bg-white text-blue-900 border-t border-x border-slate-200 -mb-px z-10' : 'text-slate-500'}`}><TableIcon size={16} /> Kết Quả</button><button onClick={() => setView('analytics')} className={`px-4 py-2 text-sm font-bold rounded-t-lg flex items-center gap-2 ${view === 'analytics' ? 'bg-white text-blue-900 border-t border-x border-slate-200 -mb-px z-10' : 'text-slate-500'}`}><ChartIcon size={16} /> Phân tích</button></div>
                 
                 {resultState.isExecuted && view === 'table' && (
                     <div className="flex items-center gap-2 pb-1 overflow-x-auto no-scrollbar">
                        <button 
                            onClick={() => setIsMobileSelectMode(!isMobileSelectMode)} 
                            className={`flex items-center gap-1 text-xs md:text-sm font-medium whitespace-nowrap px-2 py-1 rounded transition-colors ${isMobileSelectMode ? 'bg-green-100 text-green-700 border border-green-300' : 'text-slate-600 hover:text-blue-900 bg-slate-100'}`}
                        >
                            <MousePointer2 size={16} /> {isMobileSelectMode ? 'Bật chọn' : 'Tắt chọn'}
                        </button>

                        <div className="h-4 w-px bg-slate-300"></div>
                        
                        {selection.start.row !== null && (
                            <button onClick={handleCopy} className="flex items-center gap-1 text-xs md:text-sm text-blue-700 bg-blue-50 px-2 py-1 rounded hover:bg-blue-100 font-bold whitespace-nowrap animate-pulse">
                                <Copy size={16} /> Copy vùng
                            </button>
                        )}

                        <span className="text-xs font-semibold text-blue-900 bg-blue-50 px-2 py-1 rounded whitespace-nowrap hidden md:inline">{sortedData.length.toLocaleString('vi-VN')} dòng</span>
                        <button onClick={() => setIsSortModalOpen(true)} className="flex items-center gap-1 text-xs md:text-sm text-slate-600 hover:text-blue-900 font-medium whitespace-nowrap"><ListFilter size={16} /> Sort</button>
                        <button onClick={handleCopyAll} className="flex items-center gap-1 text-xs md:text-sm text-slate-600 hover:text-blue-900 font-medium whitespace-nowrap"><Copy size={16} /> All</button>
                        <button onClick={() => exportToExcel(sortedData, resultState.visibleCols, kpiDrilldown ? `${kpiDrilldown.title}.xlsx` : 'KetQua.xlsx')} className="flex items-center gap-1 text-xs md:text-sm text-green-700 hover:text-green-800 font-medium whitespace-nowrap"><FileSpreadsheet size={16} /> Excel</button>
                     </div>
                 )}
            </div>
            {resultState.isExecuted && view === 'table' && kpiDrilldown && (
                <div className="px-4 py-2 bg-blue-50 border-b border-blue-200 flex flex-wrap items-center justify-between gap-2 text-xs text-blue-900">
                    <div className="flex items-center gap-2 font-medium">
                        <Filter size={14} className="text-blue-700" />
                        <span>
                            Đang xem danh sách từ KPI <strong>&quot;{kpiDrilldown.title}&quot;</strong> ({kpiDrilldown.data.length.toLocaleString('vi-VN')} SV)
                        </span>
                    </div>
                    <button
                        onClick={() => { setKpiDrilldown(null); setCurrentPage(1); }}
                        className="px-2.5 py-1 bg-white border border-blue-300 rounded-md font-bold text-blue-900 hover:bg-blue-100 flex items-center gap-1 transition-colors"
                    >
                        <RotateCcw size={12} /> Quay lại kết quả đầy đủ ({resultState.data.length.toLocaleString('vi-VN')})
                    </button>
                </div>
            )}
            <div className="flex-1 overflow-hidden relative flex flex-col">
                {!resultState.isExecuted ? (<div className="absolute inset-0 flex flex-col items-center justify-center text-slate-300 p-4 text-center"><Search size={64} className="mb-4 opacity-20" /><p className="text-lg font-medium">Vui lòng thiết lập điều kiện và chạy truy vấn</p></div>) : (
                    view === 'table' ? (
                        <>
                            <div className="flex-1 overflow-auto select-none" ref={tableRef}><table className="min-w-full text-left text-sm border-collapse" style={{ tableLayout: 'fixed' }}><thead className="bg-slate-100 text-slate-700 font-bold sticky top-0 z-10 shadow-sm"><tr><th className="w-10 p-2 border border-slate-300 bg-slate-200 text-center sticky left-0 z-20">#</th>{resultState.visibleCols.map((col, cIdx) => (<th key={col} onClick={() => handleQuickSort(col)} style={{ width: columnWidths[col] || 150 }} className="relative p-2 border border-slate-300 group hover:bg-blue-50 transition-colors cursor-pointer" draggable onDragStart={(e) => handleDragStart(e, cIdx)} onDragOver={(e) => e.preventDefault()} onDrop={(e) => handleDrop(e, cIdx)}><div className="flex items-center justify-between gap-1 w-full overflow-hidden"><span className="truncate" title={col}>{col}</span>{sortRules.length > 0 && sortRules[0].column === col ? (sortRules[0].direction === 'asc' ? <ArrowUp size={12} className="text-blue-600"/> : <ArrowDown size={12} className="text-blue-600"/>) : <ArrowUpDown size={12} className="text-slate-300 opacity-0 group-hover:opacity-100" />}</div><div className="absolute top-0 right-0 w-1 h-full cursor-col-resize hover:bg-blue-400 z-10" onMouseDown={(e) => startResizing(e, col)} onClick={(e) => e.stopPropagation()}/></th>))}</tr></thead><tbody>{currentTableData.map((row, rIdx) => (<tr key={rIdx} className={`hover:bg-slate-50 ${row._isBlank ? 'bg-red-50/40' : ''}`}><td className="p-2 border border-slate-300 text-center text-xs text-slate-500 bg-slate-50 sticky left-0 z-10">{row._isBlank ? 'Không có' : (itemsPerPage === 'all' ? rIdx : (currentPage - 1) * itemsPerPage + rIdx) + 1}</td>{resultState.visibleCols.map((col, cIdx) => (<td key={`${rIdx}-${col}`} 
                                onClick={() => handleCellClick(rIdx, cIdx)}
                                onMouseDown={(e) => handleMouseDown(e, rIdx, cIdx)} 
                                onMouseEnter={() => handleMouseEnter(rIdx, cIdx)} 
                                className={`p-2 border border-slate-300 whitespace-nowrap overflow-hidden cursor-cell ${isCellSelected(rIdx, cIdx) ? 'bg-blue-600 text-white' : ''}`}>{formatValue(row[col])}</td>))}</tr>))}</tbody></table></div>
                            <div className="bg-white border-t border-slate-200 p-2 flex justify-between items-center"><div className="flex items-center gap-2"><span className="text-xs text-slate-500">Hiển thị:</span><select className="text-xs border border-slate-300 rounded p-1" value={itemsPerPage} onChange={(e) => handleItemsPerPageChange(e.target.value)}><option value="50">50 dòng</option><option value="100">100 dòng</option><option value="500">500 dòng</option><option value="1000">1000 dòng</option><option value="all">Tất cả</option></select><span className="text-xs text-slate-500 ml-2">{itemsPerPage !== 'all' ? `${(currentPage - 1) * itemsPerPage + 1} - ${Math.min(currentPage * itemsPerPage, sortedData.length)} / ${sortedData.length}` : `Toàn bộ ${sortedData.length} dòng`}</span></div>{itemsPerPage !== 'all' && (<div className="flex gap-2"><button disabled={currentPage === 1} onClick={() => setCurrentPage(p => p - 1)} className="p-1 rounded hover:bg-slate-100 disabled:opacity-50"><ArrowLeft size={16}/></button><button disabled={currentPage === totalPages} onClick={() => setCurrentPage(p => p + 1)} className="p-1 rounded hover:bg-slate-100 disabled:opacity-50"><ArrowRight size={16}/></button></div>)}</div>
                        </>
                    ) : (
                        <SuperAnalytics
                            data={resultState.data}
                            charts={charts}
                            kpis={kpis}
                            setCharts={setCharts}
                            addKPI={addKPI}
                            updateKPI={updateKPI}
                            reorderKPI={reorderKPI}
                            removeKPI={removeKPI}
                            onInspectKPI={handleInspectKPI}
                            onUpdate={updateChart}
                            columns={allColumns}
                            savedChartPresets={savedChartPresets}
                            onApplySavedChart={handleApplyPreset}
                            onSaveChartRequest={openSaveChartModal}
                            onOpenLibrary={(kind = 'chart') => {
                                setLibraryInitialKind(kind);
                                setIsLibraryOpen(true);
                            }}
                        />
                    )
                )}
            </div>
        </div>
      </main>
      
      <ColumnSelectorModal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} columns={allColumns} onSelect={handleColumnSelect} />
      <MultiValueSelectModal isOpen={!!activeSuggestionFilter} onClose={() => setActiveSuggestionFilter(null)} options={suggestionOptions} initialValue={suggestionInitialValue} onSave={handleSuggestionSave} title="Chọn giá trị từ cột" />
      <AdvancedSortModal isOpen={isSortModalOpen} onClose={() => setIsSortModalOpen(false)} columns={allColumns} sortRules={sortRules} onApply={setSortRules} />
      <SavePresetModal
          isOpen={!!saveModalContext}
          onClose={() => setSaveModalContext(null)}
          onSave={handleSavePresetSubmit}
          initialData={saveModalContext}
          existingGroups={existingPresetGroups}
          summaryText={saveModalContext?.summaryText || ''}
          existingPresets={savedPresets}
          defaultTargetId={activeViewId}
      />
      <SavedLibraryModal
          isOpen={isLibraryOpen}
          onClose={() => setIsLibraryOpen(false)}
          presets={savedPresets}
          activeViewId={activeViewId}
          syncStatus={presetSyncStatus}
          syncError={presetSyncError}
          onSyncNow={() => syncSavedPresets(true)}
          onApplyPreset={handleApplyPreset}
          onOverwritePreset={handleOverwritePresetItem}
          onEditPreset={openEditPresetModal}
          onDuplicatePreset={handleDuplicatePreset}
          onTogglePin={handleTogglePinPreset}
          onDeletePreset={handleDeletePreset}
          onOpenSaveCurrent={() => openSaveCurrentModal('create')}
          initialKindFilter={libraryInitialKind}
      />
      <ToastNotification message={toastMsg} isVisible={showToast} onClose={() => setShowToast(false)} />
    </div>
  );
};

// --- CHART COMPONENTS ---
const CustomChartTooltip = ({ active, payload, label, grandTotal }) => {
    if (!active || !payload || !payload.length) return null;

    const rowPayload = payload[0]?.payload;
    const total = typeof rowPayload?._total === 'number'
        ? rowPayload._total
        : payload.reduce((sum, entry) => sum + (Number(entry.value) || 0), 0);

    const activeItems = payload.length > 1
        ? payload.filter(entry => Number(entry.value) > 0)
        : payload;
    const displayItems = activeItems.length > 0 ? activeItems : payload;

    return (
        <div className="bg-white/95 backdrop-blur-sm p-3 rounded-lg shadow-xl border border-slate-200 text-xs max-w-xs z-50">
            <div className="font-bold text-blue-900 border-b border-slate-100 pb-1.5 mb-1.5 flex justify-between items-center gap-4">
                <span className="truncate">{label || payload[0]?.name}</span>
                <span className="bg-blue-100 text-blue-900 px-1.5 py-0.5 rounded font-extrabold whitespace-nowrap">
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
                            <div className="font-bold text-slate-900 whitespace-nowrap">
                                {val.toLocaleString('vi-VN')}
                                {payload.length > 1 && (
                                    <span className="text-[10px] font-normal text-slate-400 ml-1">({pct}%)</span>
                                )}
                            </div>
                        </div>
                    );
                })}
            </div>
            {payload.length > 1 && (
                <div className="mt-2 pt-1.5 border-t border-slate-200 flex justify-between items-center font-bold text-blue-900">
                    <span>Tổng cộng (Sum):</span>
                    <span>
                        {total.toLocaleString('vi-VN')}
                        {grandTotal > 0 && (
                            <span className="text-[10px] font-normal text-slate-500 ml-1">
                                ({((total / grandTotal) * 100).toFixed(1)}%)
                            </span>
                        )}
                    </span>
                </div>
            )}
        </div>
    );
};

const ChartCard = ({ config, data, onDelete, onUpdate, onSaveChart }) => {
    const type = config.type || 'bar';
    const xAxis = config.x || '';
    const segmentBy = config.segmentBy || '';
    const showTotal = config.showTotal !== false;
    const sortBy = config.sortBy || 'name_asc';
    const limit = config.limit || 20;
    const title = config.title || '';
    const [displayMode, setDisplayMode] = useState('chart');
    
    const columns = Object.keys(data[0] || {}).filter(c => c !== '_isBlank');

    const updateConfig = (key, value) => {
        onUpdate({ [key]: value });
    };

    const processed = useMemo(() => {
        const validData = data.filter(d => !d._isBlank);
        const segments = segmentBy ? [...new Set(validData.map(r => r[segmentBy] || 'N/A'))].sort() : ['count'];
        const segmentTotals = {};
        segments.forEach(seg => segmentTotals[seg] = 0);

        const grouped = validData.reduce((acc, row) => {
            const xVal = row[xAxis] || 'N/A';
            if (!acc[xVal]) {
                acc[xVal] = { name: xVal, _total: 0 };
                segments.forEach(seg => acc[xVal][seg] = 0);
            }
            const segKey = segmentBy ? (row[segmentBy] || 'N/A') : 'count';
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
            grandTotal: validData.length
        };
    }, [data, xAxis, segmentBy, sortBy, limit]);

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
                                <td className="p-2 border-r border-slate-200 font-medium text-slate-800 sticky left-0 bg-white">
                                    {row.name}
                                </td>
                                {!segmentBy ? (
                                    <>
                                        <td className="p-2 border-r border-slate-200 text-right font-semibold text-blue-900">
                                            {(row.count || 0).toLocaleString('vi-VN')}
                                        </td>
                                        <td className="p-2 text-right text-slate-500">
                                            {processed.grandTotal > 0 ? (((row.count || 0) / processed.grandTotal) * 100).toFixed(1) : '0.0'}%
                                        </td>
                                    </>
                                ) : (
                                    <>
                                        {processed.keys.map((seg) => (
                                            <td key={seg} className="p-2 border-r border-slate-200 text-right text-slate-700">
                                                {(row[seg] || 0) > 0 ? (row[seg] || 0).toLocaleString('vi-VN') : <span className="text-slate-300">0</span>}
                                            </td>
                                        ))}
                                        <td className="p-2 text-right font-bold text-blue-900 bg-blue-50/50">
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
                                    <td className="p-2 border-r border-slate-200 text-right">
                                        {processed.grandTotal.toLocaleString('vi-VN')}
                                    </td>
                                    <td className="p-2 text-right">100%</td>
                                </>
                            ) : (
                                <>
                                    {processed.keys.map((seg) => (
                                        <td key={seg} className="p-2 border-r border-slate-200 text-right">
                                            {(processed.segmentTotals[seg] || 0).toLocaleString('vi-VN')}
                                        </td>
                                    ))}
                                    <td className="p-2 text-right bg-blue-100">
                                        {processed.grandTotal.toLocaleString('vi-VN')}
                                    </td>
                                </>
                            )}
                        </tr>
                    </tfoot>
                </table>
            </div>
            {processed.totalGroupsCount > processed.data.length && (
                <div className="px-3 py-1 bg-amber-50 border-t border-amber-200 text-[11px] text-amber-800 flex justify-between items-center">
                    <span>Đang hiển thị {processed.data.length}/{processed.totalGroupsCount} nhóm</span>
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
        
        if (type === 'pie') {
             return (
                <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                        <Pie data={processed.data} dataKey={processed.keys[0]} nameKey="name" cx="50%" cy="50%" outerRadius={80} label>{processed.data.map((e,i)=> <Cell key={i} fill={COLORS[i%COLORS.length]}/>)}</Pie>
                        <RechartsTooltip content={<CustomChartTooltip grandTotal={processed.grandTotal} />} /><Legend wrapperStyle={{ maxHeight: 72, overflowY: 'auto', fontSize: 11 }} />
                    </PieChart>
                </ResponsiveContainer>
             );
        }

        if (type === 'bar_horizontal') {
            return (
                <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={processed.data} layout="vertical" margin={{ top: 8, right: 44, left: 6, bottom: 5 }}>
                        <CartesianGrid strokeDasharray="3 3" />
                        <XAxis type="number" />
                        <YAxis
                            type="category"
                            dataKey="name"
                            width={130}
                            tick={{ fontSize: 10 }}
                            interval={0}
                            tickFormatter={(val) => {
                                const s = String(val || '');
                                return s.length > 20 ? `${s.slice(0, 19)}…` : s;
                            }}
                        />
                        <RechartsTooltip content={<CustomChartTooltip grandTotal={processed.grandTotal} />} />
                        <Legend
                            wrapperStyle={{ maxHeight: 68, overflowY: 'auto', fontSize: 11, paddingTop: 4 }}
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
                                >
                                    {totalLabel}
                                </Bar>
                            );
                        })}
                    </BarChart>
                </ResponsiveContainer>
            );
        }

        return (
            <ResponsiveContainer width="100%" height="100%">
                <Cmp data={processed.data} margin={{ top: 26, right: 10, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis
                        dataKey="name"
                        height={68}
                        tick={{ fontSize: 10 }}
                        interval={0}
                        angle={-30}
                        textAnchor="end"
                        tickFormatter={(val) => {
                            const s = String(val || '');
                            return s.length > 18 ? `${s.slice(0, 17)}…` : s;
                        }}
                    />
                    <YAxis />
                    <RechartsTooltip content={<CustomChartTooltip grandTotal={processed.grandTotal} />} />
                    <Legend
                        wrapperStyle={{ maxHeight: 72, overflowY: 'auto', fontSize: 11, paddingTop: 4 }}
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

                        if (type === 'bar') return <Bar {...props}>{totalLabel}</Bar>;
                        if (type === 'line') return <Line type="monotone" {...props} strokeWidth={2}>{!segmentBy && totalLabel}</Line>;
                        if (type === 'area') return <Area type="monotone" {...props}>{totalLabel}</Area>;
                        return <Bar {...props}>{totalLabel}</Bar>;
                    })}
                </Cmp>
            </ResponsiveContainer>
        );
    };

    return (
        <motion.div initial={{opacity:0, scale:0.95}} animate={{opacity:1, scale:1}} className="bg-white p-4 rounded-xl shadow-sm border border-slate-200 h-[435px] flex flex-col">
            <div className="flex items-center justify-between gap-2 mb-2">
                <input
                    type="text"
                    value={title}
                    onChange={(e) => updateConfig('title', e.target.value)}
                    placeholder={`Biểu đồ: ${xAxis || 'Chưa chọn'}${segmentBy ? ' × ' + segmentBy : ''} (nhấn để đặt tên)`}
                    className="flex-1 text-xs font-bold text-blue-900 placeholder:text-slate-400 placeholder:font-normal bg-transparent border border-transparent hover:border-slate-200 focus:border-blue-400 focus:bg-slate-50 rounded px-2 py-1 outline-none truncate transition-colors"
                />
                <div className="flex items-center gap-1 shrink-0">
                    <span className="text-[11px] font-bold text-blue-900 bg-blue-50 px-2 py-0.5 rounded whitespace-nowrap">
                        Tổng: {processed.grandTotal.toLocaleString('vi-VN')}
                    </span>
                    <button
                        onClick={() => setDisplayMode(m => m === 'chart' ? 'table' : 'chart')}
                        className={`p-1 rounded border text-[11px] flex items-center gap-1 transition-colors ${displayMode === 'table' ? 'bg-blue-900 text-white border-blue-900' : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-100'}`}
                        title={displayMode === 'table' ? 'Chuyển về xem biểu đồ' : 'Xem bảng số liệu tổng hợp (Cross-tab)'}
                    >
                        <TableIcon size={13} />
                    </button>
                    <button
                        onClick={handleExportChartExcel}
                        className="p-1 text-green-700 hover:bg-green-50 rounded border border-transparent hover:border-green-200 transition-colors"
                        title="Xuất bảng thống kê này ra Excel"
                    >
                        <FileSpreadsheet size={15} />
                    </button>
                    {onSaveChart && (
                        <button
                            onClick={() => onSaveChart(config)}
                            className="p-1 text-slate-400 hover:text-blue-700 hover:bg-blue-50 rounded transition-colors"
                            title="Lưu mẫu biểu đồ này vào thư viện"
                        >
                            <BookmarkPlus size={15} />
                        </button>
                    )}
                    <button onClick={onDelete} className="p-1 text-slate-300 hover:text-red-500 rounded hover:bg-red-50 transition-colors" title="Xóa biểu đồ"><X size={16}/></button>
                </div>
            </div>
            <div className="flex flex-wrap justify-between items-center mb-3 border-b border-slate-100 pb-2 gap-1.5">
                <div className="flex gap-1.5 items-center flex-1 overflow-x-auto">
                    <select className="text-xs border rounded p-1 font-bold text-blue-900" value={type} onChange={e=>updateConfig('type', e.target.value)}><option value="bar">Cột</option><option value="bar_horizontal">Cột ngang</option><option value="line">Đường</option><option value="pie">Tròn</option><option value="area">Vùng</option></select>
                    <span className="text-xs text-slate-400 whitespace-nowrap">Trục X:</span>
                    <select className="text-xs border rounded p-1 max-w-[100px]" value={xAxis} onChange={e=>updateConfig('x', e.target.value)}>{columns.map(c=><option key={c} value={c}>{c}</option>)}</select>
                    
                    {type !== 'pie' && (
                        <>
                            <span className="text-xs text-slate-400 whitespace-nowrap flex items-center gap-1"><Split size={12}/> Chia theo:</span>
                            <select className="text-xs border rounded p-1 max-w-[100px]" value={segmentBy} onChange={e=>updateConfig('segmentBy', e.target.value)}>
                                <option value="">(Không)</option>
                                {columns.map(c=><option key={c} value={c}>{c}</option>)}
                            </select>
                            <select
                                className="text-[11px] border rounded p-1 text-slate-700"
                                value={sortBy}
                                onChange={e => updateConfig('sortBy', e.target.value)}
                                title="Thứ tự sắp xếp"
                            >
                                <option value="name_asc">X: Nhỏ → Lớn</option>
                                <option value="name_desc">X: Lớn → Nhỏ</option>
                                <option value="total_desc">Tổng: Cao → Thấp</option>
                                <option value="total_asc">Tổng: Thấp → Cao</option>
                            </select>
                            <select
                                className="text-[11px] border rounded p-1 text-slate-700"
                                value={String(limit)}
                                onChange={e => updateConfig('limit', e.target.value === 'all' ? 'all' : Number(e.target.value))}
                                title="Số nhóm hiển thị tối đa"
                            >
                                <option value="10">Top 10</option>
                                <option value="20">Top 20</option>
                                <option value="50">Top 50</option>
                                <option value="all">Tất cả ({processed.totalGroupsCount})</option>
                            </select>
                            <button
                                onClick={() => updateConfig('showTotal', !showTotal)}
                                className={`text-[11px] px-2 py-0.5 rounded border whitespace-nowrap transition-colors ${showTotal ? 'bg-blue-50 text-blue-800 border-blue-200 font-semibold' : 'bg-slate-50 text-slate-400 border-slate-200'}`}
                                title="Bật/tắt hiển thị số tổng trên cột"
                            >
                                ∑ Hiện tổng
                            </button>
                        </>
                    )}
                </div>
            </div>
            <div className="flex-1 min-h-0 text-xs font-medium">{renderContent()}</div>
        </motion.div>
    );
};

// --- KPI COMPONENT & HELPERS ---
const KPI_COLOR_THEMES = {
    blue: {
        label: 'Xanh dương',
        card: 'bg-blue-50 border-blue-200',
        title: 'text-blue-700',
        value: 'text-blue-900',
        sub: 'text-blue-600/80',
        swatch: 'bg-blue-600'
    },
    sky: {
        label: 'Xanh trời',
        card: 'bg-sky-50 border-sky-200',
        title: 'text-sky-700',
        value: 'text-sky-900',
        sub: 'text-sky-600/80',
        swatch: 'bg-sky-500'
    },
    cyan: {
        label: 'Xanh ngọc',
        card: 'bg-cyan-50 border-cyan-200',
        title: 'text-cyan-700',
        value: 'text-cyan-900',
        sub: 'text-cyan-600/80',
        swatch: 'bg-cyan-600'
    },
    teal: {
        label: 'Xanh két',
        card: 'bg-teal-50 border-teal-200',
        title: 'text-teal-700',
        value: 'text-teal-900',
        sub: 'text-teal-600/80',
        swatch: 'bg-teal-600'
    },
    emerald: {
        label: 'Xanh lá',
        card: 'bg-emerald-50 border-emerald-200',
        title: 'text-emerald-700',
        value: 'text-emerald-800',
        sub: 'text-emerald-600/80',
        swatch: 'bg-emerald-600'
    },
    lime: {
        label: 'Xanh cốm',
        card: 'bg-lime-50 border-lime-200',
        title: 'text-lime-700',
        value: 'text-lime-900',
        sub: 'text-lime-700/80',
        swatch: 'bg-lime-600'
    },
    amber: {
        label: 'Vàng hổ phách',
        card: 'bg-amber-50 border-amber-200',
        title: 'text-amber-700',
        value: 'text-amber-900',
        sub: 'text-amber-700/80',
        swatch: 'bg-amber-500'
    },
    orange: {
        label: 'Cam đậm',
        card: 'bg-orange-50 border-orange-200',
        title: 'text-orange-700',
        value: 'text-orange-900',
        sub: 'text-orange-600/80',
        swatch: 'bg-orange-500'
    },
    red: {
        label: 'Đỏ cảnh báo',
        card: 'bg-red-50 border-red-200',
        title: 'text-red-700',
        value: 'text-red-800',
        sub: 'text-red-600/80',
        swatch: 'bg-red-600'
    },
    rose: {
        label: 'Hồng đỏ',
        card: 'bg-rose-50 border-rose-200',
        title: 'text-rose-700',
        value: 'text-rose-900',
        sub: 'text-rose-600/80',
        swatch: 'bg-rose-500'
    },
    pink: {
        label: 'Hồng pastel',
        card: 'bg-pink-50 border-pink-200',
        title: 'text-pink-700',
        value: 'text-pink-900',
        sub: 'text-pink-600/80',
        swatch: 'bg-pink-500'
    },
    purple: {
        label: 'Tím',
        card: 'bg-purple-50 border-purple-200',
        title: 'text-purple-700',
        value: 'text-purple-900',
        sub: 'text-purple-600/80',
        swatch: 'bg-purple-600'
    },
    indigo: {
        label: 'Chàm',
        card: 'bg-indigo-50 border-indigo-200',
        title: 'text-indigo-700',
        value: 'text-indigo-900',
        sub: 'text-indigo-600/80',
        swatch: 'bg-indigo-600'
    },
    slate: {
        label: 'Xám trung tính',
        card: 'bg-slate-100 border-slate-300',
        title: 'text-slate-600',
        value: 'text-slate-800',
        sub: 'text-slate-500',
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

const matchesKPICondition = (row, cond) => {
    if (!cond?.column || !String(cond.value ?? '').trim()) return true;
    const cellRaw = row[cond.column];
    const cellStr = String(cellRaw ?? '').trim();
    const cellLower = cellStr.toLowerCase();
    const cellNum = parseFloat(cellStr.replace(',', '.'));
    const searchVals = String(cond.value).split(/[,;]+/).map(s => s.trim()).filter(Boolean);
    if (searchVals.length === 0) return true;

    if (cond.condition === 'not_contains') {
        return searchVals.every(sv => !checkSmartMatch(cellStr, sv));
    }
    if (cond.condition === 'not_equals') {
        return searchVals.every(sv => cellLower !== sv.toLowerCase());
    }

    return searchVals.some(sv => {
        const targetNum = parseFloat(sv.replace(',', '.'));
        switch (cond.condition) {
            case 'contains': return checkSmartMatch(cellStr, sv);
            case 'equals': return cellLower === sv.toLowerCase();
            case 'starts': return cellLower.startsWith(sv.toLowerCase());
            case 'lt': return !Number.isNaN(cellNum) && !Number.isNaN(targetNum) && cellNum < targetNum;
            case 'lte': return !Number.isNaN(cellNum) && !Number.isNaN(targetNum) && cellNum <= targetNum;
            case 'gt': return !Number.isNaN(cellNum) && !Number.isNaN(targetNum) && cellNum > targetNum;
            case 'gte': return !Number.isNaN(cellNum) && !Number.isNaN(targetNum) && cellNum >= targetNum;
            default: return true;
        }
    });
};

const evaluateKPIRows = (validData, kpiConfig) => {
    const activeConds = getKPIEffectiveConditions(kpiConfig).filter(
        c => c.column && String(c.value ?? '').trim() !== ''
    );
    if (activeConds.length === 0) return validData;

    return validData.filter(row => {
        let matched = true;
        activeConds.forEach((cond, idx) => {
            const isOk = matchesKPICondition(row, cond);
            if (idx === 0) matched = isOk;
            else if (cond.operator === 'AND') matched = matched && isOk;
            else matched = matched || isOk;
        });
        return matched;
    });
};

const KPI_OPERATOR_LABELS = {
    contains: 'chứa',
    not_contains: 'không chứa',
    equals: '=',
    not_equals: '≠',
    starts: 'bắt đầu',
    lt: '<',
    lte: '≤',
    gt: '>',
    gte: '≥'
};

const KPIWidget = ({
    config,
    data,
    onDelete,
    onEdit,
    onInspect,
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

    const result = useMemo(() => {
        if (!data || !data.length) return { value: '0', suffix: '', extra: '' };

        const validData = data.filter(d => !d._isBlank);
        const { column, operation } = config;
        const matchedRows = evaluateKPIRows(validData, config);

        if (operation === 'avg' || operation === 'sum') {
            const nums = matchedRows
                .map(r => parseFloat(String(r[column] ?? '').replace(',', '.')))
                .filter(n => !Number.isNaN(n));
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
    }, [data, config]);

    const summaryText = useMemo(() => {
        const activeConds = getKPIEffectiveConditions(config).filter(
            c => c.column && String(c.value ?? '').trim() !== ''
        );
        const opPrefix = config.operation === 'avg' ? `TB ${config.column}` : config.operation === 'sum' ? `Tổng ${config.column}` : '';
        if (activeConds.length === 0) {
            return opPrefix || (config.column ? `${config.column} (Tất cả)` : 'Toàn bộ dữ liệu');
        }
        const condText = activeConds
            .map((c, idx) => {
                const joiner = idx > 0 ? (c.operator === 'AND' ? ' VÀ ' : ' HOẶC ') : '';
                const opSym = KPI_OPERATOR_LABELS[c.condition] || '';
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
            className={`relative group p-4 rounded-xl border flex flex-col min-w-[160px] transition-all shadow-sm hover:shadow cursor-grab active:cursor-grabbing select-none ${isCustomColor ? '' : theme.card} ${isDragging ? 'opacity-40 scale-95' : ''} ${isDragOver ? 'ring-2 ring-blue-500 border-dashed scale-[1.02]' : ''}`}
            title={`${summaryText} (Kéo thả để sắp xếp lại vị trí)`}
        >
            <div className="flex justify-between items-start gap-1">
                <div className="flex items-center gap-1 min-w-0 flex-1">
                    <GripVertical size={13} className="text-slate-400 opacity-40 group-hover:opacity-100 shrink-0 -ml-1" />
                    <span
                        style={customStyles ? customStyles.titleStyle : undefined}
                        className={`text-xs font-bold uppercase tracking-wider truncate ${isCustomColor ? '' : theme.title}`}
                    >
                        {config.title || 'Chỉ số'}
                    </span>
                </div>
                <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                    {onInspect && (
                        <button
                            onClick={onInspect}
                            className="p-1 text-slate-400 hover:text-emerald-700 rounded hover:bg-white/70"
                            title="Xem danh sách sinh viên thuộc KPI này"
                        >
                            <TableIcon size={12} />
                        </button>
                    )}
                    {onEdit && (
                        <button
                            onClick={onEdit}
                            className="p-1 text-slate-400 hover:text-blue-700 rounded hover:bg-white/70"
                            title="Chỉnh sửa KPI"
                        >
                            <Pencil size={12} />
                        </button>
                    )}
                    <button
                        onClick={onDelete}
                        className="p-1 text-slate-400 hover:text-red-600 rounded hover:bg-white/70"
                        title="Xóa KPI"
                    >
                        <X size={13} />
                    </button>
                </div>
            </div>
            <div
                style={customStyles ? customStyles.valueStyle : undefined}
                className={`text-2xl font-bold mt-1 flex items-baseline gap-1 ${isCustomColor ? '' : theme.value}`}
            >
                <span>{result.value}</span>
                {result.suffix && (
                    <span
                        style={customStyles ? customStyles.subStyle : undefined}
                        className={`text-sm font-semibold ${isCustomColor ? '' : theme.sub}`}
                    >
                        {result.suffix}
                    </span>
                )}
                {result.extra && (
                    <span
                        style={customStyles ? customStyles.subStyle : undefined}
                        className={`text-[11px] font-medium ml-1 ${isCustomColor ? '' : theme.sub}`}
                    >
                        ({result.extra})
                    </span>
                )}
            </div>
            <div className="flex items-center justify-between gap-2 mt-1.5">
                <div
                    style={customStyles ? customStyles.subStyle : undefined}
                    className={`text-[10px] truncate ${isCustomColor ? '' : theme.sub}`}
                >
                    {summaryText}
                </div>
                {onInspect && (
                    <button
                        onClick={onInspect}
                        className="text-[10px] font-bold text-blue-700 hover:underline opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap shrink-0"
                    >
                        Xem DS →
                    </button>
                )}
            </div>
        </div>
    );
};

// --- SUPER ANALYTICS DASHBOARD ---
const SuperAnalytics = ({
    data,
    charts,
    kpis,
    setCharts,
    addKPI,
    updateKPI,
    reorderKPI,
    removeKPI,
    onInspectKPI,
    onUpdate,
    columns,
    savedChartPresets = [],
    onApplySavedChart,
    onSaveChartRequest,
    onOpenLibrary
}) => {
    const hasData = Boolean(data && data.length > 0);
    const cols = useMemo(() => {
        if (!hasData) return (columns || []).filter(c => c !== '_isBlank');
        return (columns || Object.keys(data[0] || {})).filter(c => c !== '_isBlank');
    }, [hasData, columns, data]);

    const createDefaultKPIForm = useCallback((defaultCol) => ({
        title: '',
        column: defaultCol || '',
        operation: 'count_match',
        color: 'blue',
        customColor: '#0f766e',
        conditions: [{ id: Date.now(), column: defaultCol || '', condition: 'contains', value: '', operator: 'OR' }]
    }), []);

    // KPI Modal & Drag State
    const [isKPIModalOpen, setIsKPIModalOpen] = useState(false);
    const [editingKPIId, setEditingKPIId] = useState(null);
    const [kpiForm, setKpiForm] = useState(() => createDefaultKPIForm(cols[0]));
    const [kpiSuggestionCondId, setKpiSuggestionCondId] = useState(null);
    const [draggingKpiId, setDraggingKpiId] = useState(null);
    const [dragOverKpiId, setDragOverKpiId] = useState(null);

    useEffect(() => {
        if (cols.length > 0 && !kpiForm.column) {
            setKpiForm(prev => ({
                ...prev,
                column: cols[0],
                conditions: prev.conditions.map(c => c.column ? c : { ...c, column: cols[0] })
            }));
        }
    }, [cols, kpiForm.column]);

    useEffect(() => {
        if (!isKPIModalOpen) return;
        const onKey = (e) => {
            if (e.key === 'Escape' && !kpiSuggestionCondId) {
                setIsKPIModalOpen(false);
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [isKPIModalOpen, kpiSuggestionCondId]);

    const templates = useMemo(() => {
        const find = k => cols.find(c => c.toLowerCase().includes(k));
        return [
            { label: 'Trạng thái', x: find('trạng thái') || find('status') },
            { label: 'Giới tính', x: find('giới tính') || find('phái'), type: 'pie' },
            { label: 'Ngành học', x: find('ngành') || find('chương trình') },
            { label: 'Lớp', x: find('lớp') },
            { label: 'Khu vực', x: find('khu vực') },
        ].filter(t => t.x);
    }, [cols]);

    const quickSavedCharts = useMemo(() => {
        return [...savedChartPresets]
            .sort((a, b) => (Boolean(b.pinned) - Boolean(a.pinned)))
            .slice(0, 8);
    }, [savedChartPresets]);

    const activeKPISuggestionCond = useMemo(
        () => (kpiForm.conditions || []).find(c => c.id === kpiSuggestionCondId) || null,
        [kpiForm.conditions, kpiSuggestionCondId]
    );

    const kpiSuggestionOptions = useMemo(() => {
        if (!activeKPISuggestionCond?.column || !data?.length) return [];
        return [...new Set(data.filter(r => !r._isBlank).map(r => r[activeKPISuggestionCond.column]))]
            .filter(v => v !== undefined && v !== '')
            .sort((a, b) => String(a).localeCompare(String(b), 'vi', { numeric: true }));
    }, [activeKPISuggestionCond?.column, data]);

    if (!hasData) return <div className="p-10 text-center text-slate-400">Chưa có dữ liệu. Vui lòng chạy truy vấn.</div>;

    const openCreateKPIModal = () => {
        setEditingKPIId(null);
        setKpiForm(createDefaultKPIForm(cols[0] || ''));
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
            conditions: normalizedConds.length > 0
                ? normalizedConds.map((c, idx) => ({ ...c, id: c.id || Date.now() + idx }))
                : [{ id: Date.now(), column: kpi.column || cols[0] || '', condition: 'contains', value: '', operator: 'OR' }]
        });
        setIsKPIModalOpen(true);
    };

    const addKPICondition = () => {
        setKpiForm(prev => ({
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
        setKpiForm(prev => ({
            ...prev,
            conditions: prev.conditions.map(c => c.id === condId ? { ...c, [field]: value } : c)
        }));
    };

    const removeKPICondition = (condId) => {
        setKpiForm(prev => ({
            ...prev,
            conditions: prev.conditions.filter(c => c.id !== condId)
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

    const addChart = (config) => setCharts(p => [...p, { id: Date.now(), ...config }]);
    const removeChart = (id) => setCharts(p => p.filter(c => c.id !== id));

    return (
        <div className="h-full flex flex-col bg-slate-50 overflow-y-auto">
            
            {/* KPI SECTION */}
            <div className="p-4 pb-2">
                {kpis.length > 1 && (
                    <div className="text-[11px] text-slate-400 mb-2 flex items-center gap-1">
                        <GripVertical size={12} /> Kéo thả các thẻ KPI để sắp xếp lại vị trí theo ý muốn
                    </div>
                )}
                <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4">
                    {kpis.map(kpi => (
                        <KPIWidget
                            key={kpi.id}
                            config={kpi}
                            data={data}
                            onInspect={onInspectKPI ? () => onInspectKPI(kpi) : undefined}
                            onEdit={() => openEditKPIModal(kpi)}
                            onDelete={() => removeKPI(kpi.id)}
                            isDragging={draggingKpiId === kpi.id}
                            isDragOver={dragOverKpiId === kpi.id && draggingKpiId !== kpi.id}
                            onDragStart={(e) => {
                                e.dataTransfer.effectAllowed = 'move';
                                e.dataTransfer.setData('text/plain', String(kpi.id));
                                setDraggingKpiId(kpi.id);
                            }}
                            onDragOver={(e) => {
                                e.preventDefault();
                                e.dataTransfer.dropEffect = 'move';
                                if (dragOverKpiId !== kpi.id) setDragOverKpiId(kpi.id);
                            }}
                            onDragLeave={() => {
                                if (dragOverKpiId === kpi.id) setDragOverKpiId(null);
                            }}
                            onDrop={(e) => {
                                e.preventDefault();
                                const rawSrc = e.dataTransfer.getData('text/plain');
                                const srcId = draggingKpiId || (rawSrc ? Number(rawSrc) : null);
                                if (srcId && reorderKPI) reorderKPI(srcId, kpi.id);
                                setDraggingKpiId(null);
                                setDragOverKpiId(null);
                            }}
                            onDragEnd={() => {
                                setDraggingKpiId(null);
                                setDragOverKpiId(null);
                            }}
                        />
                    ))}
                    <button onClick={openCreateKPIModal} className="p-4 rounded-xl border-2 border-dashed border-slate-300 flex flex-col items-center justify-center text-slate-400 hover:border-blue-400 hover:text-blue-500 transition-colors min-h-[100px]">
                        <Plus size={24} />
                        <span className="text-xs font-bold mt-1">Thêm KPI</span>
                    </button>
                </div>
            </div>

            <div className="px-4 pb-4 border-b border-slate-200 space-y-2.5">
                <div className="flex flex-wrap gap-2 items-center">
                    <span className="text-xs font-bold text-slate-400 uppercase mr-2">Biểu đồ mẫu:</span>
                    {templates.map(t => (
                        <button key={t.label} onClick={() => addChart({ x: t.x, y: ['count'], type: t.type || 'bar' })} className="px-3 py-1.5 rounded-full bg-white text-blue-800 text-xs font-medium hover:bg-blue-50 border border-slate-200 transition-colors">+ {t.label}</button>
                    ))}
                    <div className="h-6 w-px bg-slate-200 mx-2"></div>
                    <button onClick={() => addChart({ x: cols[0], y: 'count', type: 'bar' })} className="px-3 py-1.5 rounded-full bg-slate-800 text-white text-xs font-medium hover:bg-black transition-colors flex items-center gap-1"><Plus size={12}/> Tùy chỉnh</button>
                    {charts.length > 0 && <button onClick={() => setCharts([])} className="ml-auto text-red-500 hover:bg-red-50 p-2 rounded-full" title="Xóa tất cả biểu đồ"><Trash2 size={16}/></button>}
                </div>

                <div className="flex flex-wrap gap-2 items-center">
                    <span className="text-xs font-bold text-emerald-700 uppercase mr-1 flex items-center gap-1">
                        <Bookmark size={12} /> Mẫu đã lưu:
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
                                    {item.pinned && <Pin size={10} className="text-amber-600" />}
                                    <span>+ {item.name}</span>
                                </button>
                            ))}
                            {onOpenLibrary && (
                                <button
                                    onClick={() => onOpenLibrary('chart')}
                                    className="px-2.5 py-1 rounded-full bg-white text-slate-600 text-xs font-medium hover:bg-slate-100 border border-slate-200"
                                >
                                    Thư viện ({savedChartPresets.length})
                                </button>
                            )}
                        </>
                    ) : (
                        <span className="text-xs text-slate-400">
                            Chưa có — bấm biểu tượng <BookmarkPlus size={12} className="inline mx-0.5 text-blue-600" /> ở góc mỗi biểu đồ để lưu mẫu dùng lại
                        </span>
                    )}
                </div>
            </div>
            
            <div className="flex-1 p-6">
                {charts.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-slate-300 min-h-[200px]">
                        <BarChart3 size={48} className="mb-2 opacity-50"/>
                        <p>Chọn mẫu biểu đồ ở trên để bắt đầu phân tích</p>
                    </div>
                ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pb-20">
                        {charts.map(chart => (
                            <ChartCard 
                                key={chart.id} 
                                config={chart} 
                                data={data} 
                                onDelete={() => removeChart(chart.id)} 
                                onUpdate={(newData) => onUpdate(chart.id, newData)}
                                onSaveChart={onSaveChartRequest}
                            />
                        ))}
                    </div>
                )}
            </div>

            {/* KPI MODAL */}
            {isKPIModalOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm" onClick={() => setIsKPIModalOpen(false)}>
                    <div className="bg-white w-full max-w-xl rounded-xl shadow-2xl border border-slate-200 overflow-hidden max-h-[90vh] flex flex-col" onClick={e => e.stopPropagation()}>
                        <div className="px-5 py-4 border-b border-slate-100 bg-slate-50 flex justify-between items-center">
                            <h3 className="font-bold text-base text-blue-900">
                                {editingKPIId ? 'Chỉnh sửa chỉ số KPI' : 'Tạo chỉ số KPI mới'}
                            </h3>
                            <button onClick={() => setIsKPIModalOpen(false)} className="p-1 hover:bg-slate-200 rounded-full text-slate-500">
                                <X size={18} />
                            </button>
                        </div>

                        <form onSubmit={handleSaveKPI} className="p-5 space-y-4 overflow-y-auto text-sm">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                    <label className="text-xs font-bold text-slate-600 block mb-1">Tên chỉ số</label>
                                    <input
                                        type="text"
                                        className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                                        placeholder="VD: SV thôi học & bảo lưu"
                                        value={kpiForm.title}
                                        onChange={e => setKpiForm({ ...kpiForm, title: e.target.value })}
                                    />
                                </div>
                                <div>
                                    <label className="text-xs font-bold text-slate-600 block mb-1">Phép tính</label>
                                    <select
                                        className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white focus:ring-2 focus:ring-blue-500 outline-none"
                                        value={kpiForm.operation}
                                        onChange={e => setKpiForm({ ...kpiForm, operation: e.target.value })}
                                    >
                                        <option value="count_match">Đếm số lượng (thỏa tiêu chí)</option>
                                        <option value="percent_match">Tính tỷ lệ % (thỏa tiêu chí)</option>
                                        <option value="avg">Tính trung bình cộng</option>
                                        <option value="sum">Tính tổng cộng (Sum)</option>
                                    </select>
                                </div>
                            </div>

                            {(kpiForm.operation === 'avg' || kpiForm.operation === 'sum') && (
                                <div>
                                    <label className="text-xs font-bold text-slate-600 block mb-1">
                                        Cột cần tính {kpiForm.operation === 'avg' ? 'trung bình' : 'tổng'}
                                    </label>
                                    <select
                                        className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white"
                                        value={kpiForm.column}
                                        onChange={e => setKpiForm({ ...kpiForm, column: e.target.value })}
                                    >
                                        {cols.map(c => <option key={c} value={c}>{c}</option>)}
                                    </select>
                                </div>
                            )}

                            <div>
                                <div className="flex items-center justify-between mb-1.5">
                                    <label className="text-xs font-bold text-slate-600">Màu sắc thẻ KPI</label>
                                    <span className="text-[11px] font-medium text-slate-500">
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
                                                onClick={() => setKpiForm({ ...kpiForm, color: colorKey })}
                                                title={theme.label}
                                                className={`w-7 h-7 rounded-full flex items-center justify-center transition-transform ${theme.swatch} ${selected ? 'ring-2 ring-offset-2 ring-slate-800 scale-110 shadow-sm' : 'opacity-85 hover:opacity-100 hover:scale-105'}`}
                                            >
                                                {selected && <Check size={13} className="text-white" strokeWidth={3} />}
                                            </button>
                                        );
                                    })}
                                    <label
                                        className={`h-7 px-2.5 rounded-full border text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-all bg-white ${kpiForm.color === 'custom' ? 'ring-2 ring-offset-1 ring-slate-800 border-slate-400 text-slate-800' : 'border-slate-300 text-slate-600 hover:bg-slate-100'}`}
                                        title="Chọn màu tùy thích bất kỳ"
                                    >
                                        <input
                                            type="color"
                                            value={normalizeHexColor(kpiForm.customColor)}
                                            onChange={(e) => setKpiForm({ ...kpiForm, color: 'custom', customColor: e.target.value })}
                                            className="w-4 h-4 p-0 border-0 bg-transparent cursor-pointer rounded-full"
                                        />
                                        <span>Tùy chọn</span>
                                    </label>
                                </div>
                            </div>

                            <div className="space-y-2 pt-1">
                                <div className="flex justify-between items-center">
                                    <div>
                                        <label className="text-xs font-bold text-slate-600">
                                            Tiêu chí / Giá trị mục tiêu
                                        </label>
                                        <p className="text-[11px] text-slate-400">
                                            Chọn nhiều giá trị bằng dấu phẩy hoặc bấm nút danh sách <List size={11} className="inline text-blue-600" /> ; thêm nhiều dòng bằng nút &quot;+ Thêm tiêu chí&quot;. Để trống giá trị nếu muốn đếm tất cả.
                                        </p>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={addKPICondition}
                                        className="px-2.5 py-1.5 bg-blue-50 text-blue-800 border border-blue-200 rounded-lg text-xs font-bold hover:bg-blue-100 flex items-center gap-1 shrink-0"
                                    >
                                        <Plus size={13} /> Thêm tiêu chí
                                    </button>
                                </div>

                                <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                                    {kpiForm.conditions.length === 0 ? (
                                        <div className="p-3 text-center text-xs text-slate-400 bg-slate-50 rounded-lg border border-dashed border-slate-200">
                                            Không có tiêu chí lọc — KPI sẽ tính trên toàn bộ dữ liệu hiện tại.
                                        </div>
                                    ) : (
                                        kpiForm.conditions.map((cond, idx) => (
                                            <div key={cond.id} className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
                                                <div className="w-16 shrink-0">
                                                    {idx > 0 ? (
                                                        <select
                                                            value={cond.operator || 'OR'}
                                                            onChange={e => updateKPICondition(cond.id, 'operator', e.target.value)}
                                                            className="w-full border border-slate-300 bg-white rounded px-1.5 py-1.5 text-xs font-bold text-blue-900"
                                                        >
                                                            <option value="OR">HOẶC</option>
                                                            <option value="AND">VÀ</option>
                                                        </select>
                                                    ) : (
                                                        <span className="block text-center text-[11px] font-mono text-slate-400">Nếu</span>
                                                    )}
                                                </div>

                                                <select
                                                    className="sm:w-36 border border-slate-300 rounded px-2 py-1.5 text-xs bg-white"
                                                    value={cond.column}
                                                    onChange={e => updateKPICondition(cond.id, 'column', e.target.value)}
                                                >
                                                    {cols.map(c => <option key={c} value={c}>{c}</option>)}
                                                </select>

                                                <select
                                                    className="sm:w-32 border border-slate-300 rounded px-2 py-1.5 text-xs bg-white"
                                                    value={cond.condition}
                                                    onChange={e => updateKPICondition(cond.id, 'condition', e.target.value)}
                                                >
                                                    <option value="contains">Chứa</option>
                                                    <option value="equals">Bằng tuyệt đối</option>
                                                    <option value="not_contains">Không chứa</option>
                                                    <option value="not_equals">Khác</option>
                                                    <option value="starts">Bắt đầu với</option>
                                                    <option value="lt">Nhỏ hơn (&lt;)</option>
                                                    <option value="lte">Nhỏ hơn/bằng (≤)</option>
                                                    <option value="gt">Lớn hơn (&gt;)</option>
                                                    <option value="gte">Lớn hơn/bằng (≥)</option>
                                                </select>

                                                <div className="flex-1 flex gap-1 min-w-0">
                                                    <input
                                                        type="text"
                                                        className="flex-1 min-w-0 border border-slate-300 rounded px-2.5 py-1.5 text-xs bg-white focus:ring-2 focus:ring-blue-500 outline-none"
                                                        placeholder="VD: Buộc thôi học, Bảo lưu"
                                                        value={cond.value}
                                                        onChange={e => updateKPICondition(cond.id, 'value', e.target.value)}
                                                    />
                                                    <button
                                                        type="button"
                                                        onClick={() => setKpiSuggestionCondId(cond.id)}
                                                        className="p-1.5 border border-slate-300 rounded bg-white hover:bg-blue-50 text-blue-700 shrink-0"
                                                        title="Chọn nhiều giá trị có sẵn từ cột"
                                                    >
                                                        <List size={14} />
                                                    </button>
                                                </div>

                                                <button
                                                    type="button"
                                                    onClick={() => removeKPICondition(cond.id)}
                                                    className="p-1.5 text-slate-400 hover:text-red-600 self-end sm:self-center shrink-0"
                                                    title="Xóa tiêu chí này"
                                                >
                                                    <Trash2 size={14} />
                                                </button>
                                            </div>
                                        ))
                                    )}
                                </div>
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
                                    <Check size={15} /> {editingKPIId ? 'Lưu thay đổi' : 'Thêm KPI'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            <MultiValueSelectModal
                isOpen={!!kpiSuggestionCondId}
                onClose={() => setKpiSuggestionCondId(null)}
                options={kpiSuggestionOptions}
                initialValue={activeKPISuggestionCond?.value || ''}
                onSave={(valStr) => {
                    if (kpiSuggestionCondId) {
                        updateKPICondition(kpiSuggestionCondId, 'value', valStr);
                        setKpiSuggestionCondId(null);
                    }
                }}
                title={`Chọn giá trị: ${activeKPISuggestionCond?.column || ''}`}
                zIndexClass="z-[60]"
            />
        </div>
    );
};

export default function App() {
  const [user, setUser] = useState(null);
  const [sheetConfig, setSheetConfig] = useState(null);

  useEffect(() => {
      try {
          const savedUser = localStorage.getItem('pka_user_session');
          if (savedUser) {
              const parsed = JSON.parse(savedUser);
              if (parsed?.expiresAt && Date.now() > parsed.expiresAt) {
                  localStorage.removeItem('pka_user_session');
              } else {
                  setUser(parsed);
              }
          }
      } catch {
          localStorage.removeItem('pka_user_session');
      }
  }, []);

  const handleLoginSuccess = (u) => setUser(u);
  const handleRenewSession = (u) => {
      setUser(u);
      localStorage.setItem('pka_user_session', JSON.stringify(u));
  };
  const handleConfig = (id, range, name) => setSheetConfig({ id, range, name });
  const handleLogout = () => { setUser(null); setSheetConfig(null); localStorage.removeItem('pka_user_session'); };
  const handleChangeSource = () => setSheetConfig(null);

  if (!user) return <LoginScreen onLoginSuccess={handleLoginSuccess} />;
  if (!sheetConfig) return <SetupScreen user={user} onConfig={handleConfig} onLogout={handleLogout} />;
  return <Dashboard key={sheetConfig.id} user={user} config={sheetConfig} onLogout={handleLogout} onChangeSource={handleChangeSource} onRenewUser={handleRenewSession} />;
}