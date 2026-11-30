import React, { useState, useEffect, useCallback } from 'react';
import { useGoogleLogin } from '@react-oauth/google';
import axios from 'axios';
import { motion } from 'framer-motion';
import {
    LayoutTemplate, RefreshCw, Settings, LogOut, Check, History,
    AlertCircle, ArrowRight, CloudCog, Pencil, Trash2
} from 'lucide-react';
import { API_KEY, GLOBAL_HISTORY_FILE_NAME } from '../constants';

export const LoginScreen = ({ onLoginSuccess }) => {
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
                    expiresAt
                };
                localStorage.setItem('pka_user_session', JSON.stringify(userData));
                onLoginSuccess(userData);
            } catch (error) {
                console.error('Lỗi lấy thông tin user:', error);
                alert('Đăng nhập thành công nhưng không lấy được thông tin.');
            }
            setLoading(false);
        },
        onError: (error) => { console.error('Login Failed:', error); alert('Đăng nhập thất bại.'); },
        scope: 'https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/drive.file',
    });

    return (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="min-h-screen flex flex-col items-center justify-center bg-slate-50 text-slate-800 font-sans px-4">
            <div className="w-full max-w-md p-8 bg-white rounded-xl shadow-lg border border-slate-200">
                <div className="text-center mb-8">
                    <div className="mx-auto w-16 h-16 bg-blue-900 rounded-lg flex items-center justify-center mb-4">
                        <LayoutTemplate className="text-white w-8 h-8" aria-hidden="true" />
                    </div>
                    <h1 className="text-2xl font-bold text-blue-900 uppercase tracking-wide">PKA Management</h1>
                    <p className="text-slate-600 text-sm mt-2">Trường Kỹ thuật Phenikaa</p>
                </div>

                <button onClick={() => login()} disabled={loading} className="w-full flex items-center justify-center gap-3 px-4 py-3 border border-slate-300 rounded-lg hover:bg-slate-50 transition-all group">
                    {loading ? <RefreshCw className="animate-spin w-5 h-5 text-blue-900" /> : (
                        <svg className="w-5 h-5" viewBox="0 0 24 24" aria-hidden="true">
                            <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
                            <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
                            <path d="M5.84 14.11c-.22-.66-.35-1.36-.35-2.11s.13-1.45.35-2.11V7.05H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.95l3.66-2.84z" fill="#FBBC05" />
                            <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.05l3.66 2.84c.87-2.6 3.3-4.51 6.16-4.51z" fill="#EA4335" />
                        </svg>
                    )}
                    <span className="font-medium text-slate-700 group-hover:text-blue-900">{loading ? 'Đang kết nối...' : 'Đăng nhập bằng Google'}</span>
                </button>
            </div>
        </motion.div>
    );
};

const extractSpreadsheetId = (input) => {
    const trimmed = (input || '').trim();
    const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
    return match ? match[1] : trimmed;
};

const formatHistoryA1Range = (sheetTitle) => {
    const title = (sheetTitle || 'Sheet1').replace(/'/g, "''");
    return encodeURIComponent(`'${title}'!A1:A1`);
};

export const SetupScreen = ({ user, onConfig, onLogout }) => {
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
            let sheetTitle = 'Sheet1';
            let cloudHistory = [];

            if (searchRes.data.files && searchRes.data.files.length > 0) {
                fileId = searchRes.data.files[0].id;
                try {
                    const metaRes = await axios.get(`https://sheets.googleapis.com/v4/spreadsheets/${fileId}?fields=sheets(properties(title))&key=${API_KEY}`, {
                        headers: { Authorization: `Bearer ${user.accessToken}` }
                    });
                    sheetTitle = metaRes.data?.sheets?.[0]?.properties?.title || 'Sheet1';
                } catch (metaErr) {
                    console.warn('Không đọc được tên tab history, dùng Sheet1 mặc định', metaErr);
                }
                const readUrl = `https://sheets.googleapis.com/v4/spreadsheets/${fileId}/values/${formatHistoryA1Range(sheetTitle)}?key=${API_KEY}`;
                const readRes = await axios.get(readUrl, { headers: { Authorization: `Bearer ${user.accessToken}` } });
                if (readRes.data.values && readRes.data.values[0]) {
                    try {
                        cloudHistory = JSON.parse(readRes.data.values[0][0]);
                    } catch (e) { console.error('Lỗi parse history từ cloud', e); }
                }
            } else {
                const createRes = await axios.post('https://sheets.googleapis.com/v4/spreadsheets', {
                    properties: { title: GLOBAL_HISTORY_FILE_NAME }
                }, { headers: { Authorization: `Bearer ${user.accessToken}` } });
                fileId = createRes.data.spreadsheetId;
                sheetTitle = createRes.data?.sheets?.[0]?.properties?.title || 'Sheet1';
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
                localStorage.setItem('pka_global_history_sheet', sheetTitle);
                const updateUrl = `https://sheets.googleapis.com/v4/spreadsheets/${fileId}/values/${formatHistoryA1Range(sheetTitle)}?valueInputOption=RAW`;
                await axios.put(updateUrl, { values: [[JSON.stringify(finalHistory)]] }, { headers: { Authorization: `Bearer ${user.accessToken}` } });
                localStorage.setItem('pka_global_history_id', fileId);
            }
        } catch (error) {
            console.error('Lỗi đồng bộ lịch sử Drive:', error);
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
        const sheetTitle = localStorage.getItem('pka_global_history_sheet') || 'Sheet1';
        if (fileId) {
            try {
                const updateUrl = `https://sheets.googleapis.com/v4/spreadsheets/${fileId}/values/${formatHistoryA1Range(sheetTitle)}?valueInputOption=RAW`;
                await axios.put(updateUrl, { values: [[JSON.stringify(newHistory)]] }, { headers: { Authorization: `Bearer ${user.accessToken}` } });
            } catch (e) { console.error('Lỗi cập nhật cloud history', e); }
        }
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setChecking(true);
        const cleanId = extractSpreadsheetId(sheetId);
        if (cleanId !== sheetId.trim()) setSheetId(cleanId);
        const cleanRange = range.trim();
        const cleanName = name.trim();

        try {
            const metadataUrl = `https://sheets.googleapis.com/v4/spreadsheets/${cleanId}?key=${API_KEY}`;
            await axios.get(metadataUrl, { headers: { Authorization: `Bearer ${user.accessToken}` } });
        } catch (error) {
            setChecking(false);
            if (error.response && (error.response.status === 401 || error.response.status === 403)) {
                alert('Phiên đăng nhập đã hết hạn hoặc bạn không có quyền truy cập Sheet này. Vui lòng đăng nhập lại.');
                onLogout();
                return;
            }
            alert('Không thể tìm thấy ID Sheet này. Vui lòng kiểm tra lại.');
            return;
        }

        const uniqueKey = `${cleanId}-${cleanRange}`;
        const newItem = {
            key: uniqueKey,
            id: cleanId,
            range: cleanRange,
            name: cleanName || `${cleanRange} (${cleanId.slice(0, 6)}...)`,
            date: new Date().toLocaleDateString('vi-VN')
        };

        const newHistory = [newItem, ...history.filter((h) => h.key !== uniqueKey)].slice(0, 20);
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
        const newHistory = history.filter((h) => h.key !== keyToDelete);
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
                <div className="font-bold text-blue-900 flex items-center gap-2"><Settings size={18} aria-hidden="true" /> THIẾT LẬP DỮ LIỆU</div>
                <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-slate-700 hidden md:block">{user.name}</span>
                    {user.imageUrl && <img src={user.imageUrl} alt={user.name || 'Ảnh đại diện'} className="w-8 h-8 rounded-full border border-slate-200" />}
                    <button onClick={onLogout} aria-label="Đăng xuất" className="p-2 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-full transition-colors" title="Đăng xuất"><LogOut size={18} aria-hidden="true" /></button>
                </div>
            </div>

            <div className="flex-1 flex flex-col items-center justify-center px-4 py-8">
                <div className="w-full max-w-lg p-8 bg-white rounded-xl shadow-lg border border-slate-200">
                    <form onSubmit={handleSubmit} className="space-y-4">
                        <div>
                            <label htmlFor="setup-sheet-name" className="block text-sm font-medium text-slate-700 mb-1">Tên dữ liệu (Gợi nhớ)</label>
                            <input id="setup-sheet-name" type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="VD: K19 - CNTT (Tuỳ chọn)" className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-900 outline-none" />
                        </div>
                        <div>
                            <label htmlFor="setup-sheet-id" className="block text-sm font-medium text-slate-700 mb-1">Link hoặc Spreadsheet ID</label>
                            <input id="setup-sheet-id" type="text" required value={sheetId} onChange={(e) => setSheetId(e.target.value)} placeholder="Dán link Google Sheet hoặc ID..." className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-900 outline-none font-mono text-sm" />
                        </div>
                        <div>
                            <label htmlFor="setup-sheet-range" className="block text-sm font-medium text-slate-700 mb-1">Data Range (Tab)</label>
                            <input id="setup-sheet-range" type="text" required value={range} onChange={(e) => setRange(e.target.value)} placeholder="Ví dụ: Sheet1!A:Z hoặc Trang tính1!A:Z" className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-900 outline-none font-mono text-sm" />
                        </div>

                        <button type="submit" disabled={checking} className="w-full bg-blue-900 text-white py-2.5 rounded-lg hover:bg-blue-800 transition-colors font-medium flex justify-center items-center gap-2 mt-4 disabled:opacity-70">
                            {checking ? <RefreshCw className="animate-spin w-4 h-4" /> : <Check className="w-4 h-4" />} {checking ? 'Đang kiểm tra...' : (editingId ? 'Cập nhật Dữ liệu' : 'Kết nối Dữ liệu')}
                        </button>
                    </form>

                    <div className="mt-6 pt-4 border-t border-slate-100">
                        <div className="flex justify-between items-center mb-3">
                            <p className="text-xs font-bold text-slate-500 uppercase flex items-center gap-1"><History size={12} aria-hidden="true" /> Lịch sử truy cập</p>
                            {syncingHistory && <span className="text-xs text-blue-600 flex items-center gap-1"><RefreshCw size={10} className="animate-spin" /> Đang đồng bộ...</span>}
                        </div>

                        {drivePermissionError && (
                            <div className="mb-3 p-4 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800 flex flex-col items-center text-center gap-2">
                                <div className="flex items-center gap-2 font-bold"><AlertCircle size={18} /> Phiên làm việc hết hạn</div>
                                <p className="text-xs">Để đảm bảo bảo mật, Google yêu cầu xác thực lại sau mỗi giờ.</p>
                                <button onClick={onLogout} className="mt-1 px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 font-bold flex items-center gap-2 transition-colors">
                                    <ArrowRight size={16} /> Đăng nhập lại ngay
                                </button>
                            </div>
                        )}

                        {!drivePermissionError && history.length > 0 && (
                            <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                                {history.map((h) => (
                                    <div key={h.key} onClick={() => useHistoryItem(h)} className={`group relative p-3 bg-slate-50 hover:bg-blue-50 rounded-lg cursor-pointer border transition-all ${sheetId === h.id && range === h.range ? 'border-blue-500 ring-1 ring-blue-500 bg-blue-50' : 'border-slate-200 hover:border-blue-300'}`}>
                                        <div className="flex justify-between items-start gap-2 pr-14">
                                            <div className="font-bold text-blue-900 text-sm truncate flex items-center gap-1">
                                                {h.name}
                                                <CloudCog size={12} className="text-blue-500 shrink-0" title="Đã đồng bộ Cloud" />
                                            </div>
                                            <div className="text-[11px] text-slate-500 whitespace-nowrap tabular-nums">{h.date}</div>
                                        </div>
                                        <div className="text-xs text-slate-600 mt-1 font-mono truncate" title={h.id}>ID: {h.id.slice(0, 8)}...</div>
                                        <div className="text-xs text-slate-600 font-mono truncate">Tab: {h.range}</div>

                                        <div className="absolute top-2 right-2 flex gap-1 opacity-100 md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100 transition-opacity bg-white/90 rounded backdrop-blur-sm p-0.5">
                                            <button type="button" onClick={(e) => startEditing(e, h)} aria-label={`Sửa ${h.name}`} className="p-1.5 text-slate-600 hover:text-blue-700 rounded hover:bg-blue-100" title="Sửa tên"><Pencil size={14} /></button>
                                            <button type="button" onClick={(e) => deleteHistoryItem(e, h.key)} aria-label={`Xóa ${h.name}`} className="p-1.5 text-slate-600 hover:text-red-600 rounded hover:bg-red-100" title="Xóa"><Trash2 size={14} /></button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}

                        {!drivePermissionError && history.length === 0 && (
                            <div className="text-center text-slate-500 text-xs py-4">Chưa có dữ liệu nào.</div>
                        )}
                    </div>
                </div>
            </div>
        </motion.div>
    );
};
