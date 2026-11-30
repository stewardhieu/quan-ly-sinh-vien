export const removeVietnameseTones = (str) => {
    if (str === null || str === undefined) return '';
    return String(str)
        .normalize('NFC')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/g, 'd')
        .replace(/Đ/g, 'D');
};

export const normalizeTextKey = (str) =>
    String(str ?? '').normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();

export const hasVietnameseDiacritics = (str) =>
    /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i.test(
        String(str ?? '').normalize('NFC')
    );

/**
 * Matches contiguous normalized phrase. Preserves Vietnamese diacritics when
 * the search term contains diacritics, and falls back to accent-folded phrase
 * matching only when the user searches without accents.
 */
export const checkSmartMatch = (target, search) => {
    const searchNorm = normalizeTextKey(search);
    if (!searchNorm) return true;
    const targetNorm = normalizeTextKey(target);
    if (!targetNorm) return false;

    if (hasVietnameseDiacritics(searchNorm)) {
        return targetNorm.includes(searchNorm);
    }
    return removeVietnameseTones(targetNorm).includes(removeVietnameseTones(searchNorm));
};

export const parseStrictNumber = (val) => {
    const clean = String(val ?? '').trim().replace(',', '.');
    if (!/^-?\d+(?:\.\d+)?$/.test(clean)) return NaN;
    const num = Number(clean);
    return Number.isFinite(num) ? num : NaN;
};

export const buildColumnValuesMap = (rows, rules = []) => {
    const map = new Map();
    if (!Array.isArray(rows) || !Array.isArray(rules)) return map;
    const cols = [...new Set(rules.map((r) => r?.column).filter(Boolean))];
    for (const col of cols) {
        const set = new Set();
        for (const row of rows) {
            if (!row || row._isBlank) continue;
            const key = normalizeTextKey(row[col]);
            if (key) set.add(key);
        }
        map.set(col, set);
    }
    return map;
};

export const splitFilterSearchValues = (rawValue, columnValuesSet = null) => {
    const rawStr = String(rawValue ?? '').trim();
    if (!rawStr) return [];
    if (columnValuesSet && columnValuesSet.has(normalizeTextKey(rawStr))) {
        return [rawStr];
    }
    if (rawStr.includes(';')) {
        return rawStr.split(';').map((s) => s.trim()).filter(Boolean);
    }
    return rawStr.split(',').map((s) => s.trim()).filter(Boolean);
};

export const formatMultiSelectValues = (values) => {
    const list = Array.from(values || []).map((v) => String(v ?? '').trim()).filter(Boolean);
    if (list.length <= 1) return list[0] || '';
    const hasCommaInside = list.some((v) => v.includes(','));
    return list.join(hasCommaInside ? '; ' : ', ');
};

export const parseMultiSelectInitialValues = (initialValue, options = []) => {
    const raw = String(initialValue ?? '').trim();
    if (!raw) return [];
    const optByNorm = new Map();
    for (const opt of options || []) {
        const norm = normalizeTextKey(opt);
        if (norm && !optByNorm.has(norm)) optByNorm.set(norm, opt);
    }
    const wholeMatch = optByNorm.get(normalizeTextKey(raw));
    if (wholeMatch !== undefined) return [wholeMatch];

    const parts = raw.includes(';')
        ? raw.split(';').map((s) => s.trim()).filter(Boolean)
        : raw.split(',').map((s) => s.trim()).filter(Boolean);

    return parts.map((p) => optByNorm.get(normalizeTextKey(p)) ?? p);
};

export const matchesConditionRule = (row, rule, columnValuesSet = null) => {
    if (!rule?.column || !String(rule.value ?? '').trim()) return true;
    const cellStr = String(row?.[rule.column] ?? '').trim();
    const cellKey = normalizeTextKey(cellStr);
    const cellNum = parseStrictNumber(cellStr);
    const searchVals = splitFilterSearchValues(rule.value, columnValuesSet);
    if (searchVals.length === 0) return true;

    const cond = rule.condition || 'contains';
    if (cond === 'not_contains') {
        return searchVals.every((sv) => !checkSmartMatch(cellStr, sv));
    }
    if (cond === 'not_equals') {
        return searchVals.every((sv) => cellKey !== normalizeTextKey(sv));
    }

    return searchVals.some((sv) => {
        const targetNum = parseStrictNumber(sv);
        switch (cond) {
            case 'contains':
                return checkSmartMatch(cellStr, sv);
            case 'equals':
                return cellKey === normalizeTextKey(sv);
            case 'starts':
                return cellKey.startsWith(normalizeTextKey(sv));
            case 'greater':
            case 'gte':
                return !Number.isNaN(cellNum) && !Number.isNaN(targetNum) && cellNum >= targetNum;
            case 'gt':
                return !Number.isNaN(cellNum) && !Number.isNaN(targetNum) && cellNum > targetNum;
            case 'less':
            case 'lte':
                return !Number.isNaN(cellNum) && !Number.isNaN(targetNum) && cellNum <= targetNum;
            case 'lt':
                return !Number.isNaN(cellNum) && !Number.isNaN(targetNum) && cellNum < targetNum;
            default:
                return true;
        }
    });
};

export const filterRowsByConditions = (rows, rules = []) => {
    const activeRules = (rules || []).filter(
        (r) => r?.column && String(r.value ?? '').trim() !== ''
    );
    if (activeRules.length === 0) return rows;

    const colMap = buildColumnValuesMap(rows, activeRules);
    return rows.filter((row) => {
        if (row?._isBlank) return true;
        let matched = true;
        activeRules.forEach((rule, idx) => {
            const ok = matchesConditionRule(row, rule, colMap.get(rule.column) || null);
            if (idx === 0) matched = ok;
            else if (rule.operator === 'AND') matched = matched && ok;
            else matched = matched || ok;
        });
        return matched;
    });
};

export const formatConditionLogicSummary = (rules = [], operatorLabels = {}) => {
    const active = (rules || []).filter((r) => r?.column && String(r.value ?? '').trim() !== '');
    if (active.length < 2) return null;
    const ops = new Set(active.slice(1).map((r) => (r.operator === 'AND' ? 'AND' : 'OR')));
    let expr = '';
    active.forEach((r, idx) => {
        const opSym = operatorLabels[r.condition] || '=';
        const label = `[${r.column} ${opSym} "${r.value}"]`;
        if (idx === 0) {
            expr = label;
        } else {
            const joinWord = r.operator === 'AND' ? 'VÀ' : 'HOẶC';
            expr = idx > 1 && ops.size > 1 ? `(${expr}) ${joinWord} ${label}` : `${expr} ${joinWord} ${label}`;
        }
    });
    return { expr, hasMixedOperators: ops.size > 1 };
};
