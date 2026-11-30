import axios from 'axios';

export const GLOBAL_PRESETS_FILE_NAME = '_PKA_SAVED_VIEWS_V1';
const LOCAL_PRESETS_KEY = 'pka_saved_presets_v1';
const LOCAL_DELETED_PRESETS_KEY = 'pka_deleted_presets_v1';
const LOCAL_PRESETS_FILE_ID_KEY = 'pka_presets_file_id_v1';
const CELL_CHUNK_SIZE = 45000;
const PRESETS_SHEET_DEFAULT_TITLE = 'Presets';

export const DEFAULT_PRESET_GROUPS = [
    'Học vụ',
    'Tuyển sinh',
    'Khảo thí',
    'Công tác SV',
    'Báo cáo định kỳ',
    'Chung'
];

export const formatDateTimeVN = (isoStr) => {
    if (!isoStr) return '—';
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleString('vi-VN', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    });
};

export const loadLocalPresets = () => {
    try {
        const raw = localStorage.getItem(LOCAL_PRESETS_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed : [];
    } catch (err) {
        console.error('Lỗi đọc preset từ localStorage:', err);
        return [];
    }
};

export const saveLocalPresets = (presets) => {
    try {
        localStorage.setItem(LOCAL_PRESETS_KEY, JSON.stringify(presets));
    } catch (err) {
        console.error('Lỗi lưu preset vào localStorage:', err);
    }
};

export const loadDeletedPresetMap = () => {
    try {
        const raw = localStorage.getItem(LOCAL_DELETED_PRESETS_KEY);
        const parsed = raw ? JSON.parse(raw) : {};
        return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
        return {};
    }
};

export const recordDeletedPreset = (id) => {
    const map = loadDeletedPresetMap();
    const now = Date.now();
    const cutoff = now - 30 * 24 * 60 * 60 * 1000;
    const cleaned = {};
    Object.entries(map).forEach(([k, ts]) => {
        if (typeof ts === 'number' && ts > cutoff) cleaned[k] = ts;
    });
    cleaned[id] = now;
    try {
        localStorage.setItem(LOCAL_DELETED_PRESETS_KEY, JSON.stringify(cleaned));
    } catch (err) {
        console.error('Lỗi lưu lịch sử xóa preset:', err);
    }
};

export const clearDeletedPreset = (id) => {
    const map = loadDeletedPresetMap();
    if (map[id]) {
        delete map[id];
        try {
            localStorage.setItem(LOCAL_DELETED_PRESETS_KEY, JSON.stringify(map));
        } catch (err) {
            console.error('Lỗi xóa dấu vết deleted preset:', err);
        }
    }
};

const chunkString = (str, size = CELL_CHUNK_SIZE) => {
    const chunks = [];
    for (let i = 0; i < str.length; i += size) {
        chunks.push(str.slice(i, i + size));
    }
    return chunks.length > 0 ? chunks : [''];
};

const mergePresetsByRecency = (localList, cloudList, deletedMap) => {
    const byId = new Map();

    const applyItem = (item) => {
        if (!item || !item.id) return;
        const deletedAt = deletedMap[item.id];
        const updatedMs = new Date(item.updatedAt || item.createdAt || 0).getTime() || 0;
        if (deletedAt && deletedAt >= updatedMs) return;

        const existing = byId.get(item.id);
        if (!existing) {
            byId.set(item.id, item);
            return;
        }
        const existingMs = new Date(existing.updatedAt || existing.createdAt || 0).getTime() || 0;
        if (updatedMs >= existingMs) {
            byId.set(item.id, item);
        }
    };

    localList.forEach(applyItem);
    cloudList.forEach(applyItem);

    return Array.from(byId.values()).sort((a, b) => {
        const tA = new Date(a.updatedAt || a.createdAt || 0).getTime() || 0;
        const tB = new Date(b.updatedAt || b.createdAt || 0).getTime() || 0;
        return tB - tA;
    });
};

const ensurePresetsSpreadsheet = async (accessToken, apiKey) => {
    const searchUrl = `https://www.googleapis.com/drive/v3/files?q=name='${GLOBAL_PRESETS_FILE_NAME}' and trashed=false&fields=files(id,name)`;
    const searchRes = await axios.get(searchUrl, {
        headers: { Authorization: `Bearer ${accessToken}` }
    });

    let fileId = null;
    let sheetTitle = PRESETS_SHEET_DEFAULT_TITLE;

    if (searchRes.data.files && searchRes.data.files.length > 0) {
        fileId = searchRes.data.files[0].id;
        const metaUrl = `https://sheets.googleapis.com/v4/spreadsheets/${fileId}?fields=sheets.properties.title&key=${apiKey}`;
        const metaRes = await axios.get(metaUrl, {
            headers: { Authorization: `Bearer ${accessToken}` }
        });
        const sheets = metaRes.data.sheets || [];
        if (sheets.length > 0 && sheets[0].properties?.title) {
            sheetTitle = sheets[0].properties.title;
        }
    } else {
        const createRes = await axios.post(
            'https://sheets.googleapis.com/v4/spreadsheets',
            {
                properties: { title: GLOBAL_PRESETS_FILE_NAME },
                sheets: [{ properties: { title: PRESETS_SHEET_DEFAULT_TITLE } }]
            },
            { headers: { Authorization: `Bearer ${accessToken}` } }
        );
        fileId = createRes.data.spreadsheetId;
        sheetTitle = createRes.data.sheets?.[0]?.properties?.title || PRESETS_SHEET_DEFAULT_TITLE;
    }

    localStorage.setItem(LOCAL_PRESETS_FILE_ID_KEY, JSON.stringify({ fileId, sheetTitle }));
    return { fileId, sheetTitle };
};

export const writePresetsToDrive = async (presets, accessToken, apiKey, retried = false) => {
    let cached = null;
    try {
        cached = JSON.parse(localStorage.getItem(LOCAL_PRESETS_FILE_ID_KEY) || 'null');
    } catch {
        cached = null;
    }

    const { fileId, sheetTitle } = cached?.fileId && cached?.sheetTitle
        ? cached
        : await ensurePresetsSpreadsheet(accessToken, apiKey);

    const encodedSheet = encodeURIComponent(sheetTitle);
    try {
        await axios.post(
            `https://sheets.googleapis.com/v4/spreadsheets/${fileId}/values/${encodedSheet}!A:Z:clear`,
            {},
            { headers: { Authorization: `Bearer ${accessToken}` } }
        );

        if (presets.length > 0) {
            const rows = presets.map((preset) => {
                const jsonChunks = chunkString(JSON.stringify(preset));
                return [preset.id, preset.updatedAt || preset.createdAt || '', ...jsonChunks];
            });
            const maxCols = Math.max(...rows.map((r) => r.length));
            const endColLetter = String.fromCharCode(64 + Math.min(26, maxCols));
            const range = `${encodedSheet}!A1:${endColLetter}${rows.length}`;
            await axios.put(
                `https://sheets.googleapis.com/v4/spreadsheets/${fileId}/values/${range}?valueInputOption=RAW`,
                { values: rows },
                { headers: { Authorization: `Bearer ${accessToken}` } }
            );
        }
        return { fileId, sheetTitle };
    } catch (err) {
        if (!retried && err.response && err.response.status === 404) {
            localStorage.removeItem(LOCAL_PRESETS_FILE_ID_KEY);
            await ensurePresetsSpreadsheet(accessToken, apiKey);
            return writePresetsToDrive(presets, accessToken, apiKey, true);
        }
        throw err;
    }
};

export const syncPresetsWithDrive = async (accessToken, apiKey) => {
    const localList = loadLocalPresets();
    const deletedMap = loadDeletedPresetMap();

    const { fileId, sheetTitle } = await ensurePresetsSpreadsheet(accessToken, apiKey);
    const encodedSheet = encodeURIComponent(sheetTitle);
    const readUrl = `https://sheets.googleapis.com/v4/spreadsheets/${fileId}/values/${encodedSheet}!A:Z?key=${apiKey}`;
    const readRes = await axios.get(readUrl, {
        headers: { Authorization: `Bearer ${accessToken}` }
    });

    const rows = readRes.data.values || [];
    const cloudList = [];
    rows.forEach((row) => {
        if (!row || row.length < 3) return;
        const jsonStr = row.slice(2).join('');
        if (!jsonStr) return;
        try {
            const parsed = JSON.parse(jsonStr);
            if (parsed && parsed.id) cloudList.push(parsed);
        } catch (err) {
            console.warn('Bỏ qua dòng preset lỗi định dạng trên Drive:', err);
        }
    });

    const merged = mergePresetsByRecency(localList, cloudList, deletedMap);
    saveLocalPresets(merged);

    if (JSON.stringify(merged) !== JSON.stringify(cloudList)) {
        await writePresetsToDrive(merged, accessToken, apiKey);
    }

    return merged;
};

export const DEFAULT_KPI_LAYOUT = {
    columns: 6,
    density: 'normal',
    sections: ['Tổng quan'],
    collapsed: {}
};

export const DEFAULT_CHART_LAYOUT = {
    columns: 2,
    height: 'normal',
    sections: ['Phân tích chung'],
    collapsed: {}
};

export const createViewSignature = ({
    queryConfig,
    bulkFilterMode,
    sortRules,
    kpis,
    charts,
    kpiLayout,
    chartLayout
}) => {
    const normKpiLayout = {
        columns: kpiLayout?.columns || DEFAULT_KPI_LAYOUT.columns,
        density: kpiLayout?.density || DEFAULT_KPI_LAYOUT.density,
        sections: Array.isArray(kpiLayout?.sections) && kpiLayout.sections.length > 0
            ? kpiLayout.sections
            : DEFAULT_KPI_LAYOUT.sections
    };
    const normChartLayout = {
        columns: chartLayout?.columns || DEFAULT_CHART_LAYOUT.columns,
        height: chartLayout?.height || DEFAULT_CHART_LAYOUT.height,
        sections: Array.isArray(chartLayout?.sections) && chartLayout.sections.length > 0
            ? chartLayout.sections
            : DEFAULT_CHART_LAYOUT.sections
    };

    return JSON.stringify({
        queryConfig: {
            selectedCols: queryConfig?.selectedCols || [],
            bulkFilter: queryConfig?.bulkFilter || { column: '', values: '' },
            filters: (queryConfig?.filters || []).map((f) => ({
                column: f.column || '',
                condition: f.condition || 'contains',
                value: f.value || '',
                operator: f.operator || 'AND'
            }))
        },
        bulkFilterMode: bulkFilterMode || 'exact',
        sortRules: sortRules || [],
        kpiLayout: normKpiLayout,
        chartLayout: normChartLayout,
        kpis: (kpis || []).map((k) => ({
            title: k.title || '',
            column: k.column || '',
            operation: k.operation || 'count_match',
            targetValue: k.targetValue || '',
            color: k.color || 'blue',
            customColor: k.customColor || '',
            section: k.section || '',
            span: k.span || 1,
            conditions: Array.isArray(k.conditions)
                ? k.conditions.map((c) => ({
                    column: c.column || '',
                    condition: c.condition || 'contains',
                    value: c.value || '',
                    operator: c.operator || 'OR'
                }))
                : null
        })),
        charts: (charts || []).map((c) => ({
            title: c.title || '',
            type: c.type || 'bar',
            x: c.x || '',
            segmentBy: c.segmentBy || '',
            sortBy: c.sortBy || 'name_asc',
            limit: c.limit || 20,
            showTotal: c.showTotal !== false,
            section: c.section || '',
            span: c.span || 1
        }))
    });
};

export const collectMissingColumns = (preset, availableColumns) => {
    if (!availableColumns || availableColumns.length === 0) return [];
    const colSet = new Set(availableColumns);
    const missing = new Set();

    const checkCol = (col) => {
        if (col && !colSet.has(col)) missing.add(col);
    };

    const p = preset?.payload || {};
    if (preset.kind === 'chart' && p.chart) {
        checkCol(p.chart.x);
        checkCol(p.chart.segmentBy);
    } else {
        (p.queryConfig?.selectedCols || []).forEach(checkCol);
        checkCol(p.queryConfig?.bulkFilter?.column);
        (p.queryConfig?.filters || []).forEach((f) => checkCol(f.column));
        (p.sortRules || []).forEach((s) => checkCol(s.column));
        if (preset.kind === 'view') {
            (p.kpis || []).forEach((k) => {
                checkCol(k.column);
                (k.conditions || []).forEach((c) => checkCol(c.column));
            });
            (p.charts || []).forEach((c) => {
                checkCol(c.x);
                checkCol(c.segmentBy);
            });
        }
    }

    return Array.from(missing);
};
