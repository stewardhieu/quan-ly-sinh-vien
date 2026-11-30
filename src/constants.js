import * as XLSX from 'xlsx';

export const API_KEY = import.meta.env.VITE_GOOGLE_API_KEY;
export const CONFIG_SHEET_NAME = '_PKA_CONFIG';
export const GLOBAL_HISTORY_FILE_NAME = '_PKA_GLOBAL_HISTORY_V1';
export const AUTO_SAVE_DELAY = 5000;

export const formatValue = (value) => {
    if (value === null || value === undefined) return '';
    if (typeof value === 'object') return JSON.stringify(value);
    return String(value);
};

export const secureCopy = async (text) => {
    if (navigator.clipboard && window.isSecureContext) {
        try { await navigator.clipboard.writeText(text); return true; } catch (err) { console.error(err); }
    }
    const textArea = document.createElement('textarea');
    textArea.value = text;
    textArea.style.position = 'fixed';
    textArea.style.left = '-9999px';
    textArea.style.top = '0';
    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();
    try { document.execCommand('copy'); document.body.removeChild(textArea); return true; }
    catch { document.body.removeChild(textArea); return false; }
};

export const exportToExcel = (data, columns, filename) => {
    if (!data || data.length === 0) {
        alert('Không có dữ liệu để xuất!');
        return;
    }
    const exportData = data.map((row) => {
        const newRow = {};
        columns.forEach((col) => {
            newRow[col] = row[col];
        });
        return newRow;
    });
    const ws = XLSX.utils.json_to_sheet(exportData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'DanhSach');
    XLSX.writeFile(wb, filename);
};
