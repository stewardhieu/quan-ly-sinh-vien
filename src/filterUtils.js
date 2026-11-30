export const NO_VALUE_CONDITIONS = new Set(['is_empty', 'is_not_empty']);
export const NUMERIC_COMPARE_CONDITIONS = new Set(['lt', 'lte', 'gt', 'gte', 'greater', 'less']);

export const isConditionActive = (rule) =>
    Boolean(rule?.column) &&
    (NO_VALUE_CONDITIONS.has(rule.condition) || String(rule.value ?? '').trim() !== '');

export const stripInvisibleChars = (str) =>
    String(str ?? '').replace(/[\u200B-\u200D\uFEFF]/g, '');

const OLD_TO_NEW_TONE_MAP = {
    'oà': 'òa', 'oá': 'óa', 'oả': 'ỏa', 'oã': 'õa', 'oạ': 'ọa',
    'oè': 'òe', 'oé': 'óe', 'oẻ': 'ỏe', 'oẽ': 'õe', 'oẹ': 'ọe',
    'uỳ': 'ùy', 'uý': 'úy', 'uỷ': 'ủy', 'uỹ': 'ũy', 'uỵ': 'ụy'
};

const normalizeVietnameseTonePlacement = (lowerNfcStr) =>
    lowerNfcStr.replace(
        /([a-zà-ỹđ]?)([ou][àáảãạèéẻẽẹỳýỷỹỵ])(?=$|[^a-zà-ỹđ])/g,
        (full, prev, pair) => {
            if (prev === 'q' && pair.startsWith('u')) return full;
            const mapped = OLD_TO_NEW_TONE_MAP[pair];
            return mapped ? `${prev}${mapped}` : full;
        }
    );

export const removeVietnameseTones = (str) => {
    if (str === null || str === undefined) return '';
    return stripInvisibleChars(str)
        .normalize('NFC')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/g, 'd')
        .replace(/Đ/g, 'D');
};

export const normalizeTextKey = (str) => {
    const cleaned = stripInvisibleChars(str)
        .normalize('NFC')
        .trim()
        .replace(/\s+/g, ' ')
        .toLowerCase();
    if (!cleaned) return '';
    return normalizeVietnameseTonePlacement(cleaned);
};

export const hasVietnameseDiacritics = (str) =>
    /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i.test(
        stripInvisibleChars(str).normalize('NFC')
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

export const checkSmartStartsWith = (target, search) => {
    const searchNorm = normalizeTextKey(search);
    if (!searchNorm) return true;
    const targetNorm = normalizeTextKey(target);
    if (!targetNorm) return false;

    if (hasVietnameseDiacritics(searchNorm)) {
        return targetNorm.startsWith(searchNorm);
    }
    return removeVietnameseTones(targetNorm).startsWith(removeVietnameseTones(searchNorm));
};

export const parseStrictNumber = (val) => {
    let raw = stripInvisibleChars(val).trim();
    if (!raw) return NaN;
    if (raw.endsWith('%')) {
        raw = raw.slice(0, -1).trim();
    }
    if (!raw) return NaN;

    let clean = raw;
    if (/^-?\d{1,3}(?:\.\d{3}){2,}(?:,\d+)?$/.test(raw)) {
        // Vietnamese thousands with 2+ dot groups: 15.000.000 or 15.000.000,5
        clean = raw.replace(/\./g, '').replace(',', '.');
    } else if (/^-?\d{1,3}(?:,\d{3}){2,}(?:\.\d+)?$/.test(raw)) {
        // English thousands with 2+ comma groups: 15,000,000 or 15,000,000.5
        clean = raw.replace(/,/g, '');
    } else if (/^-?\d{1,3}(?:\.\d{3})+,\d+$/.test(raw)) {
        // Mixed VN thousands + decimal comma: 1.500,25
        clean = raw.replace(/\./g, '').replace(',', '.');
    } else if (/^-?\d{1,3}(?:,\d{3})+\.\d+$/.test(raw)) {
        // Mixed EN thousands + decimal dot: 1,500.25
        clean = raw.replace(/,/g, '');
    } else {
        clean = raw.replace(',', '.');
    }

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

/**
 * Deduplicates column values by normalizeTextKey (so trailing spaces / double
 * spaces / invisible chars do not produce visually duplicate checkboxes) and
 * counts occurrences per canonical value.
 */
export const buildColumnOptionsWithCounts = (rows, colName) => {
    if (!colName || !Array.isArray(rows) || rows.length === 0) {
        return { options: [], counts: {} };
    }
    const buckets = new Map();
    for (const row of rows) {
        if (!row || row._isBlank) continue;
        const display = stripInvisibleChars(row[colName]).normalize('NFC').trim().replace(/\s+/g, ' ');
        if (!display) continue;
        const key = normalizeTextKey(display);
        let entry = buckets.get(key);
        if (!entry) {
            entry = { total: 0, variants: new Map() };
            buckets.set(key, entry);
        }
        entry.total += 1;
        entry.variants.set(display, (entry.variants.get(display) || 0) + 1);
    }

    const items = [];
    for (const entry of buckets.values()) {
        let bestLabel = '';
        let bestCount = -1;
        for (const [label, count] of entry.variants.entries()) {
            if (count > bestCount) {
                bestCount = count;
                bestLabel = label;
            }
        }
        items.push({ label: bestLabel, count: entry.total });
    }

    items.sort((a, b) => a.label.localeCompare(b.label, 'vi', { numeric: true }));
    const options = [];
    const counts = {};
    for (const item of items) {
        options.push(item.label);
        counts[item.label] = item.count;
    }
    return { options, counts };
};

export const splitFilterSearchValues = (rawValue, columnValuesSet = null, condition = 'contains') => {
    if (NO_VALUE_CONDITIONS.has(condition)) return [];
    const rawStr = stripInvisibleChars(rawValue).trim();
    if (!rawStr) return [];
    if (NUMERIC_COMPARE_CONDITIONS.has(condition)) {
        return [rawStr];
    }
    if (columnValuesSet && columnValuesSet.has(normalizeTextKey(rawStr))) {
        return [rawStr];
    }
    if (rawStr.includes('|')) {
        return rawStr.split('|').map((s) => s.trim()).filter(Boolean);
    }
    if (rawStr.includes(';')) {
        return rawStr.split(';').map((s) => s.trim()).filter(Boolean);
    }
    return rawStr.split(',').map((s) => s.trim()).filter(Boolean);
};

export const formatMultiSelectValues = (values) => {
    const list = Array.from(values || [])
        .map((v) => stripInvisibleChars(v).trim())
        .filter(Boolean);
    if (list.length <= 1) return list[0] || '';
    const hasCommaInside = list.some((v) => v.includes(','));
    const hasSemiInside = list.some((v) => v.includes(';'));
    if (!hasCommaInside && !hasSemiInside) return list.join(', ');
    if (!hasSemiInside) return list.join('; ');
    return list.join(' | ');
};

export const parseMultiSelectInitialValues = (initialValue, options = []) => {
    const raw = stripInvisibleChars(initialValue).trim();
    if (!raw) return [];
    const optByNorm = new Map();
    for (const opt of options || []) {
        const norm = normalizeTextKey(opt);
        if (norm && !optByNorm.has(norm)) optByNorm.set(norm, opt);
    }
    const wholeMatch = optByNorm.get(normalizeTextKey(raw));
    if (wholeMatch !== undefined) return [wholeMatch];

    const delimiter = raw.includes('|') ? '|' : raw.includes(';') ? ';' : ',';
    const parts = raw.split(delimiter).map((s) => s.trim()).filter(Boolean);

    return parts.map((p) => optByNorm.get(normalizeTextKey(p)) ?? p);
};

export const matchesConditionRule = (row, rule, columnValuesSet = null) => {
    if (!isConditionActive(rule)) return true;
    const cond = rule.condition || 'contains';
    const cellStr = stripInvisibleChars(row?.[rule.column] ?? '').trim();

    if (cond === 'is_empty') {
        return cellStr === '';
    }
    if (cond === 'is_not_empty') {
        return cellStr !== '';
    }

    const cellKey = normalizeTextKey(cellStr);
    const cellNum = parseStrictNumber(cellStr);
    const searchVals = splitFilterSearchValues(rule.value, columnValuesSet, cond);
    if (searchVals.length === 0) return true;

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
                return checkSmartStartsWith(cellStr, sv);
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
    const activeRules = (rules || []).filter(isConditionActive);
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

const addGroupCount = (buckets, rawDisplay) => {
    const clean = stripInvisibleChars(rawDisplay).normalize('NFC').trim().replace(/\s+/g, ' ');
    const display = clean || '(Trống)';
    const key = clean ? normalizeTextKey(clean) : '__empty__';
    let entry = buckets.get(key);
    if (!entry) {
        entry = { key, total: 0, variants: new Map() };
        buckets.set(key, entry);
    }
    entry.total += 1;
    entry.variants.set(display, (entry.variants.get(display) || 0) + 1);
};

const finalizeBuckets = (buckets, searchKeys) =>
    Array.from(buckets.values())
        .map((entry) => {
            let bestLabel = '';
            let bestCount = -1;
            for (const [label, count] of entry.variants.entries()) {
                if (count > bestCount) {
                    bestCount = count;
                    bestLabel = label;
                }
            }
            return {
                label: bestLabel,
                count: entry.total,
                isExactTerm: entry.key !== '__empty__' && searchKeys.has(entry.key)
            };
        })
        .sort((a, b) => b.count - a.count);

export const inspectConditionMatchGroups = (rows, rule) => {
    if (!Array.isArray(rows) || !isConditionActive(rule)) {
        return null;
    }
    const cond = rule.condition || 'contains';
    const validRows = rows.filter((r) => r && !r._isBlank);
    const colMap = buildColumnValuesMap(validRows, [rule]);
    const colSet = colMap.get(rule.column) || null;
    const searchVals = splitFilterSearchValues(rule.value, colSet, cond);

    if (!NO_VALUE_CONDITIONS.has(cond) && searchVals.length === 0) return null;

    const invalidNumber =
        NUMERIC_COMPARE_CONDITIONS.has(cond) &&
        Number.isNaN(parseStrictNumber(searchVals[0]));

    const searchKeys = new Set(searchVals.map((sv) => normalizeTextKey(sv)).filter(Boolean));
    const matchedBuckets = new Map();
    const excludedBuckets = new Map();
    let matchedTotal = 0;
    let excludedTotal = 0;

    for (const row of validRows) {
        if (matchesConditionRule(row, rule, colSet)) {
            matchedTotal += 1;
            addGroupCount(matchedBuckets, row[rule.column]);
        } else if (cond === 'not_contains') {
            excludedTotal += 1;
            addGroupCount(excludedBuckets, row[rule.column]);
        }
    }

    const groups = finalizeBuckets(matchedBuckets, searchKeys);
    const excludedGroups = cond === 'not_contains' ? finalizeBuckets(excludedBuckets, searchKeys) : [];

    const hasExactValueInColumn = colSet
        ? searchVals.some((sv) => colSet.has(normalizeTextKey(sv)))
        : false;
    const extraGroups = cond === 'contains' ? groups.filter((g) => !g.isExactTerm) : [];
    const extraExcludedGroups = cond === 'not_contains' ? excludedGroups.filter((g) => !g.isExactTerm) : [];

    const suggestExactForContains = cond === 'contains' && hasExactValueInColumn && extraGroups.length > 0;
    const suggestExactForNotContains = cond === 'not_contains' && hasExactValueInColumn && extraExcludedGroups.length > 0;

    return {
        matchedTotal,
        groups,
        excludedTotal,
        excludedGroups,
        hasExactValueInColumn,
        extraGroups,
        extraExcludedGroups,
        invalidNumber,
        suggestExactSwitch: suggestExactForContains || suggestExactForNotContains,
        suggestedCondition: suggestExactForContains
            ? 'equals'
            : suggestExactForNotContains
                ? 'not_equals'
                : null
    };
};

const checkAndChainConflict = (chainRules) => {
    const byCol = new Map();
    for (const r of chainRules) {
        if (!byCol.has(r.column)) byCol.set(r.column, []);
        byCol.get(r.column).push(r);
    }

    for (const [col, colRules] of byCol.entries()) {
        if (colRules.length < 2) continue;

        let mustBeEmpty = false;
        let mustBeNonEmpty = false;
        let exactAllowedSet = null;
        const forbiddenExact = new Set();
        let minBound = null; // { value, inclusive }
        let maxBound = null; // { value, inclusive }

        for (const r of colRules) {
            const cond = r.condition || 'contains';
            if (cond === 'is_empty') {
                mustBeEmpty = true;
            } else if (cond === 'is_not_empty') {
                mustBeNonEmpty = true;
            } else if (cond === 'equals') {
                mustBeNonEmpty = true;
                const keys = new Set(splitFilterSearchValues(r.value, null, cond).map(normalizeTextKey).filter(Boolean));
                if (exactAllowedSet === null) {
                    exactAllowedSet = keys;
                } else {
                    const intersection = new Set([...exactAllowedSet].filter((k) => keys.has(k)));
                    exactAllowedSet = intersection;
                    if (exactAllowedSet.size === 0) return col;
                }
            } else if (cond === 'not_equals') {
                for (const sv of splitFilterSearchValues(r.value, null, cond)) {
                    const k = normalizeTextKey(sv);
                    if (k) forbiddenExact.add(k);
                }
            } else if (cond === 'contains' || cond === 'starts') {
                mustBeNonEmpty = true;
            } else if (NUMERIC_COMPARE_CONDITIONS.has(cond)) {
                mustBeNonEmpty = true;
                const num = parseStrictNumber(r.value);
                if (!Number.isNaN(num)) {
                    if (cond === 'gt' || cond === 'gte' || cond === 'greater') {
                        const inclusive = cond !== 'gt';
                        if (
                            !minBound ||
                            num > minBound.value ||
                            (num === minBound.value && !inclusive)
                        ) {
                            minBound = { value: num, inclusive };
                        }
                    } else {
                        const inclusive = cond !== 'lt';
                        if (
                            !maxBound ||
                            num < maxBound.value ||
                            (num === maxBound.value && !inclusive)
                        ) {
                            maxBound = { value: num, inclusive };
                        }
                    }
                }
            }
        }

        if (mustBeEmpty && mustBeNonEmpty) return col;
        if (exactAllowedSet && [...exactAllowedSet].every((k) => forbiddenExact.has(k))) {
            return col;
        }
        if (minBound && maxBound) {
            if (
                minBound.value > maxBound.value ||
                (minBound.value === maxBound.value && (!minBound.inclusive || !maxBound.inclusive))
            ) {
                return col;
            }
        }
    }
    return null;
};

export const formatConditionLogicSummary = (rules = [], operatorLabels = {}) => {
    const active = (rules || []).filter(isConditionActive);
    if (active.length < 2) return null;
    const ops = new Set(active.slice(1).map((r) => (r.operator === 'AND' ? 'AND' : 'OR')));

    let expr = '';
    let sameColumnAndConflict = null;
    let currentAndChain = [];

    active.forEach((r, idx) => {
        const opSym = operatorLabels[r.condition] || '=';
        const label = NO_VALUE_CONDITIONS.has(r.condition)
            ? `[${r.column} ${opSym}]`
            : `[${r.column} ${opSym} "${r.value}"]`;

        if (idx === 0) {
            expr = label;
            currentAndChain = [r];
        } else {
            const isAnd = r.operator === 'AND';
            const joinWord = isAnd ? 'VÀ' : 'HOẶC';
            if (isAnd) {
                currentAndChain.push(r);
                if (!sameColumnAndConflict) {
                    sameColumnAndConflict = checkAndChainConflict(currentAndChain);
                }
            } else {
                currentAndChain = [];
            }
            expr = idx > 1 && ops.size > 1 ? `(${expr}) ${joinWord} ${label}` : `${expr} ${joinWord} ${label}`;
        }
    });

    return { expr, hasMixedOperators: ops.size > 1, sameColumnAndConflict };
};
