import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useGoogleLogin } from '@react-oauth/google';
import axios from 'axios';
import { motion, AnimatePresence, MotionConfig } from 'framer-motion';
import {
  Search, RefreshCw, Undo, Redo, LayoutTemplate, Table as TableIcon, PieChart as ChartIcon,
  Settings, LogOut, FileSpreadsheet, Filter, List, Copy, Play, X, Plus, Trash2, ChevronDown,
  ChevronUp, Database, ArrowLeft, ArrowRight, ListFilter, RotateCcw,
  CheckCircle2, Cloud, Save, AlertCircle, ClipboardCheck, MousePointer2,
  Bookmark, BookmarkPlus, Pin, PinOff, CopyPlus, Maximize2, Minimize2, AlertTriangle
} from 'lucide-react';
import {
  API_KEY,
  CONFIG_SHEET_NAME,
  AUTO_SAVE_DELAY,
  formatValue,
  secureCopy,
  exportToExcel
} from './constants';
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
import {
  normalizeTextKey,
  checkSmartMatch,
  filterRowsByConditions,
  formatConditionLogicSummary,
  inspectConditionMatchGroups,
  buildColumnOptionsWithCounts,
  parseStrictNumber,
  isConditionActive,
  NO_VALUE_CONDITIONS
} from './filterUtils';
import { LoginScreen, SetupScreen } from './components/AuthScreens';
import { ColumnSelectorModal, MultiValueSelectModal, AdvancedSortModal } from './components/QueryModals';
import { VirtualizedResultTable, LoadingTableSkeleton } from './components/VirtualizedResultTable';
import {
  SuperAnalytics,
  normalizeKpiLayout,
  normalizeChartLayout,
  evaluateKPIRows,
  KPI_OPERATOR_LABELS
} from './components/AnalyticsSection';

const ToastNotification = ({ message, isVisible }) => {
    return (
        <AnimatePresence>
            {isVisible && (
                <motion.div
                    role="status"
                    aria-live="polite"
                    aria-atomic="true"
                    initial={{ opacity: 0, y: 50, scale: 0.9 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 20, scale: 0.9 }}
                    className="fixed bottom-6 left-1/2 transform -translate-x-1/2 bg-slate-800 text-white px-4 py-3 rounded-lg shadow-xl flex items-center gap-3 z-50 max-w-[92vw] sm:max-w-lg"
                >
                    <ClipboardCheck className="text-green-400 shrink-0" size={20} aria-hidden="true" />
                    <span className="text-sm font-medium break-words">{message}</span>
                </motion.div>
            )}
        </AnimatePresence>
    );
};

const buildSheetConfigSignature = (charts, queryConfig, kpis, kpiLayout, chartLayout) =>
    JSON.stringify({ charts, queryConfig, kpis, kpiLayout, chartLayout });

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
  const kpiLayoutStorageKey = `pka_dashboard_kpi_layout_${config.id}`;
  const chartLayoutStorageKey = `pka_dashboard_chart_layout_${config.id}`;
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

  const [kpiLayout, setKpiLayout] = useState(() => {
      try {
          const saved = localStorage.getItem(kpiLayoutStorageKey);
          return saved ? normalizeKpiLayout(JSON.parse(saved)) : normalizeKpiLayout();
      } catch {
          return normalizeKpiLayout();
      }
  });
  useEffect(() => localStorage.setItem(kpiLayoutStorageKey, JSON.stringify(kpiLayout)), [kpiLayout, kpiLayoutStorageKey]);

  const [chartLayout, setChartLayout] = useState(() => {
      try {
          const saved = localStorage.getItem(chartLayoutStorageKey);
          return saved ? normalizeChartLayout(JSON.parse(saved)) : normalizeChartLayout();
      } catch {
          return normalizeChartLayout();
      }
  });
  useEffect(() => localStorage.setItem(chartLayoutStorageKey, JSON.stringify(chartLayout)), [chartLayout, chartLayoutStorageKey]);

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
  const [isTableFullscreen, setIsTableFullscreen] = useState(false);
  const [columnWidths, setColumnWidths] = useState({});
  const [resizingCol, setResizingCol] = useState(null);
  const [hasCustomColWidths, setHasCustomColWidths] = useState(false);
  const tableRef = useRef(null);
  const resizingRef = useRef(null);
  const justResizedRef = useRef(false);
  const measureCanvasRef = useRef(null);
  const toastTimerRef = useRef(null);
  const hasLoadedSheetConfigRef = useRef(false);
  const lastSavedConfigSigRef = useRef('');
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
      lastSavedConfigSigRef.current = '';
  }, [config.id]);

  useEffect(() => {
      if (!isTableFullscreen) return;
      const handleEsc = (e) => {
          if (e.key === 'Escape') setIsTableFullscreen(false);
      };
      window.addEventListener('keydown', handleEsc);
      return () => window.removeEventListener('keydown', handleEsc);
  }, [isTableFullscreen]);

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
      setKpis(prev => [...prev, { id: Date.now() + Math.floor(Math.random() * 1000), ...kpiConfig }]);
  };

  const updateKPI = (id, updatedConfig) => {
      setKpis(prev => prev.map(k => String(k.id) === String(id) ? { ...k, ...updatedConfig, id: k.id } : k));
  };

  const duplicateKPI = (kpi) => {
      if (!kpi) return;
      const copy = JSON.parse(JSON.stringify(kpi));
      const newId = Date.now() + Math.floor(Math.random() * 1000);
      const baseTitle = (copy.title || 'Chỉ số').replace(/\s*\(Bản sao(?:\s+\d+)?\)$/i, '').trim();
      const newKpi = {
          ...copy,
          id: newId,
          title: `${baseTitle} (Bản sao)`
      };
      setKpis(prev => {
          const idx = prev.findIndex(k => String(k.id) === String(kpi.id));
          if (idx === -1) return [...prev, newKpi];
          const next = [...prev];
          next.splice(idx + 1, 0, newKpi);
          return next;
      });
      triggerToast(`Đã nhân bản KPI "${baseTitle}".`);
  };

  const reorderKPI = (sourceId, targetId, targetSection) => {
      if (!sourceId) return;
      setKpis(prev => {
          const fromIdx = prev.findIndex(k => String(k.id) === String(sourceId));
          if (fromIdx === -1) return prev;
          if (!targetId) {
              if (targetSection === undefined) return prev;
              const next = [...prev];
              const [moved] = next.splice(fromIdx, 1);
              next.push({ ...moved, section: targetSection });
              return next;
          }
          if (String(sourceId) === String(targetId)) {
              if (targetSection !== undefined && prev[fromIdx].section !== targetSection) {
                  return prev.map(k => String(k.id) === String(sourceId) ? { ...k, section: targetSection } : k);
              }
              return prev;
          }
          const toIdx = prev.findIndex(k => String(k.id) === String(targetId));
          if (toIdx === -1) return prev;
          const next = [...prev];
          const [moved] = next.splice(fromIdx, 1);
          const resolvedSection = targetSection !== undefined ? targetSection : prev[toIdx]?.section;
          const updatedMoved = resolvedSection !== undefined ? { ...moved, section: resolvedSection } : moved;
          next.splice(toIdx, 0, updatedMoved);
          return next;
      });
  };
  
  const removeKPI = (id) => {
      setKpis(prev => prev.filter(k => String(k.id) !== String(id)));
  };

  const duplicateChart = (chart) => {
      if (!chart) return;
      const copy = JSON.parse(JSON.stringify(chart));
      const newId = Date.now() + Math.floor(Math.random() * 1000);
      const baseTitle = (copy.title || '').trim();
      const newChart = {
          ...copy,
          id: newId,
          title: baseTitle ? `${baseTitle.replace(/\s*\(Bản sao(?:\s+\d+)?\)$/i, '').trim()} (Bản sao)` : ''
      };
      setCharts(prev => {
          const idx = prev.findIndex(c => String(c.id) === String(chart.id));
          if (idx === -1) return [...prev, newChart];
          const next = [...prev];
          next.splice(idx + 1, 0, newChart);
          return next;
      });
      triggerToast('Đã nhân bản biểu đồ.');
  };

  const reorderChart = (sourceId, targetId, targetSection) => {
      if (!sourceId) return;
      setCharts(prev => {
          const fromIdx = prev.findIndex(c => String(c.id) === String(sourceId));
          if (fromIdx === -1) return prev;
          if (!targetId) {
              if (targetSection === undefined) return prev;
              const next = [...prev];
              const [moved] = next.splice(fromIdx, 1);
              next.push({ ...moved, section: targetSection });
              return next;
          }
          if (String(sourceId) === String(targetId)) {
              if (targetSection !== undefined && prev[fromIdx].section !== targetSection) {
                  return prev.map(c => String(c.id) === String(sourceId) ? { ...c, section: targetSection } : c);
              }
              return prev;
          }
          const toIdx = prev.findIndex(c => String(c.id) === String(targetId));
          if (toIdx === -1) return prev;
          const next = [...prev];
          const [moved] = next.splice(fromIdx, 1);
          const resolvedSection = targetSection !== undefined ? targetSection : prev[toIdx]?.section;
          const updatedMoved = resolvedSection !== undefined ? { ...moved, section: resolvedSection } : moved;
          next.splice(toIdx, 0, updatedMoved);
          return next;
      });
  };

  const performSave = useCallback(async (currentCharts, currentQuery, currentKpis, currentKpiLayout, currentChartLayout) => {
      setSaveStatus('saving');
      try {
          const normalizedKpiLayout = normalizeKpiLayout(currentKpiLayout, currentKpis);
          const normalizedChartLayout = normalizeChartLayout(currentChartLayout, currentCharts);
          const configData = {
              charts: currentCharts,
              kpis: currentKpis, 
              queryConfig: currentQuery,
              kpiLayout: normalizedKpiLayout,
              chartLayout: normalizedChartLayout,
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

          lastSavedConfigSigRef.current = buildSheetConfigSignature(
              currentCharts,
              currentQuery,
              currentKpis,
              normalizedKpiLayout,
              normalizedChartLayout
          );
          setSaveStatus('saved');
      } catch (error) {
          console.error("Lỗi lưu cấu hình:", error);
          setSaveStatus('unsaved'); 
      }
  }, [config.id, config.name, user.accessToken]);

  useEffect(() => {
      if (!isConfigLoaded) return;
      const currentSig = buildSheetConfigSignature(
          charts,
          queryConfig,
          kpis,
          normalizeKpiLayout(kpiLayout, kpis),
          normalizeChartLayout(chartLayout, charts)
      );
      if (currentSig === lastSavedConfigSigRef.current) {
          setSaveStatus('saved');
          return;
      }
      setSaveStatus('unsaved'); 
      const timer = setTimeout(() => {
          performSave(charts, queryConfig, kpis, kpiLayout, chartLayout);
      }, AUTO_SAVE_DELAY); 

      return () => clearTimeout(timer); 
  }, [charts, queryConfig, kpis, kpiLayout, chartLayout, isConfigLoaded, performSave]);

  const loadConfigFromSheet = async () => {
      try {
          const url = `https://sheets.googleapis.com/v4/spreadsheets/${config.id}/values/${CONFIG_SHEET_NAME}!A1:A1?key=${API_KEY}`;
          const response = await axios.get(url, { headers: { Authorization: `Bearer ${user.accessToken}` } });
          const rows = response.data.values;
          
          if (rows && rows.length > 0 && rows[0][0]) {
              const savedConfig = JSON.parse(rows[0][0]);
              const nextCharts = savedConfig.charts ?? charts;
              const nextKpis = savedConfig.kpis ?? kpis;
              const nextQuery = savedConfig.queryConfig ?? queryConfig;
              const nextKpiLayout = normalizeKpiLayout(savedConfig.kpiLayout, nextKpis);
              const nextChartLayout = normalizeChartLayout(savedConfig.chartLayout, nextCharts);
              if (savedConfig.charts) setCharts(savedConfig.charts);
              if (savedConfig.kpis) setKpis(savedConfig.kpis); 
              if (savedConfig.queryConfig) setQueryConfig(savedConfig.queryConfig);
              if (savedConfig.kpiLayout || savedConfig.kpis) setKpiLayout(nextKpiLayout);
              if (savedConfig.chartLayout || savedConfig.charts) setChartLayout(nextChartLayout);
              lastSavedConfigSigRef.current = buildSheetConfigSignature(
                  nextCharts,
                  nextQuery,
                  nextKpis,
                  nextKpiLayout,
                  nextChartLayout
              );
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
        
        const rawHeaders = rows[0] || [];
        const headerEntries = [];
        const seenHeaders = new Set();
        rawHeaders.forEach((h, i) => {
            const name = String(h ?? '').replace(/[\u200B-\u200D\uFEFF]/g, '');
            if (name.trim() !== '' && !seenHeaders.has(name)) {
                seenHeaders.add(name);
                headerEntries.push({ name, index: i });
            }
        });
        const headers = headerEntries.map((h) => h.name);
        const dataRows = rows.slice(1).filter((row) =>
            Array.isArray(row) &&
            headerEntries.some(({ index }) => row[index] !== undefined && row[index] !== null && String(row[index]).trim() !== '')
        );
        const formattedData = dataRows.map((row, index) => {
            const rowObject = { 'STT': index + 1 };
            headerEntries.forEach(({ name, index: colIdx }) => {
                const cell = row[colIdx];
                rowObject[name] = cell !== undefined && cell !== null ? String(cell) : "";
            });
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
          if (isLibraryOpen || saveModalContext || isModalOpen || activeSuggestionFilter || isSortModalOpen || document.querySelector('[role="dialog"]')) return;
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

  const captureRenderedColumnWidths = useCallback((targetCol) => {
    const headerCells = tableRef.current?.querySelectorAll('thead th[data-col]') || [];
    const snapshotWidths = {};
    let targetWidth = columnWidths[targetCol] || 150;
    headerCells.forEach((thEl) => {
        const cName = thEl.getAttribute('data-col');
        if (cName) {
            const w = Math.max(60, Math.round(thEl.getBoundingClientRect().width));
            snapshotWidths[cName] = w;
            if (cName === targetCol) targetWidth = w;
        }
    });
    return { snapshotWidths, targetWidth };
  }, [columnWidths]);

  useEffect(() => {
    const handlePointerMove = (e) => {
        if (!resizingRef.current) return;
        const { col, startX, startWidth } = resizingRef.current;
        const nextWidth = Math.max(60, Math.round(startWidth + (e.clientX - startX)));
        setColumnWidths(prev => ({ ...prev, [col]: nextWidth }));
    };
    const handlePointerUp = () => {
        if (!resizingRef.current) return;
        resizingRef.current = null;
        setResizingCol(null);
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
        justResizedRef.current = true;
        setTimeout(() => { justResizedRef.current = false; }, 120);
    };
    document.addEventListener('pointermove', handlePointerMove);
    document.addEventListener('pointerup', handlePointerUp);
    document.addEventListener('pointercancel', handlePointerUp);
    return () => {
        document.removeEventListener('pointermove', handlePointerMove);
        document.removeEventListener('pointerup', handlePointerUp);
        document.removeEventListener('pointercancel', handlePointerUp);
    };
  }, []);

  const startResizing = (e, col) => {
      e.preventDefault();
      e.stopPropagation();
      const { snapshotWidths, targetWidth } = captureRenderedColumnWidths(col);
      if (Object.keys(snapshotWidths).length > 0) {
          setColumnWidths(prev => ({ ...snapshotWidths, ...prev }));
          setHasCustomColWidths(true);
      }
      resizingRef.current = { col, startX: e.clientX, startWidth: targetWidth };
      setResizingCol(col);
      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';
  };

  const autoFitColumnWidth = (col) => {
      const { snapshotWidths } = captureRenderedColumnWidths(col);
      const canvas = measureCanvasRef.current || (measureCanvasRef.current = document.createElement('canvas'));
      const ctx = canvas.getContext('2d');
      let maxWidth = 90;
      if (ctx) {
          ctx.font = 'bold 14px sans-serif';
          maxWidth = Math.max(maxWidth, Math.ceil(ctx.measureText(String(col || '')).width) + 48);
          ctx.font = '14px sans-serif';
          const sampleRows = (sortedData || []).slice(0, 120);
          for (const row of sampleRows) {
              const text = formatValue(row?.[col]);
              if (text) {
                  maxWidth = Math.max(maxWidth, Math.ceil(ctx.measureText(text).width) + 28);
              }
          }
      }
      const clampedWidth = Math.max(80, Math.min(460, maxWidth));
      setColumnWidths(prev => ({ ...snapshotWidths, ...prev, [col]: clampedWidth }));
      setHasCustomColWidths(true);
      justResizedRef.current = true;
      setTimeout(() => { justResizedRef.current = false; }, 120);
  };

  const resetColumnWidths = () => {
      setColumnWidths({});
      setHasCustomColWidths(false);
  };

  const handleDragStart = (e, ci, col) => {
      if (resizingRef.current || resizingCol === col) {
          e.preventDefault();
          return;
      }
      e.dataTransfer.setData("colIndex", String(ci));
  };

  const handleDrop = (e, ti) => {
      if (resizingRef.current) return;
      const rawIdx = e.dataTransfer.getData("colIndex");
      if (!rawIdx) return;
      const si = parseInt(rawIdx, 10);
      if (Number.isNaN(si) || si === ti || si < 0 || si >= resultState.visibleCols.length) return;
      const nc = [...resultState.visibleCols];
      const [mc] = nc.splice(si, 1);
      nc.splice(ti, 0, mc);
      setResultState(p => ({ ...p, visibleCols: nc }));
      setQueryConfig(p => ({ ...p, selectedCols: nc }));
  };

  const addFilterCondition = () => setQueryConfig(prev => ({ ...prev, filters: [...prev.filters, { id: Date.now(), column: '', condition: 'contains', value: '', operator: 'AND' }] }));
  const removeFilterCondition = (id) => setQueryConfig(prev => ({ ...prev, filters: prev.filters.filter(f => f.id !== id) }));
  const updateFilter = (id, field, value) => setQueryConfig(prev => ({
      ...prev,
      filters: prev.filters.map((f, idx) => {
          if (f.id !== id) return f;
          const updated = { ...f, [field]: value };
          const hasEarlierEqualsSameCol = idx > 0 && updated.column && prev.filters
              .slice(0, idx)
              .some(other => other.column === updated.column && other.condition === 'equals');
          if (
              hasEarlierEqualsSameCol &&
              updated.operator === 'AND' &&
              ((field === 'condition' && value === 'equals') || (field === 'column' && updated.condition === 'equals'))
          ) {
              updated.operator = 'OR';
          }
          return updated;
      })
  }));

  const queryFilterDiagnostics = useMemo(() => {
      if (!isQueryBuilderOpen || !rawData?.length) return {};
      const out = {};
      for (const f of queryConfig.filters) {
          if (isConditionActive(f)) {
              out[f.id] = inspectConditionMatchGroups(rawData, f);
          }
      }
      return out;
  }, [isQueryBuilderOpen, rawData, queryConfig.filters]);
  
  const openSuggestionModal = (filterId) => { setActiveSuggestionFilter(filterId); };
  const handleSuggestionSave = (value, suggestedCond = null) => {
      if (activeSuggestionFilter) {
          const nextCondition = typeof suggestedCond === 'string'
              ? suggestedCond
              : suggestedCond
                  ? 'equals'
                  : null;
          setQueryConfig(prev => ({
              ...prev,
              filters: prev.filters.map((f, idx) => {
                  if (f.id !== activeSuggestionFilter) return f;
                  const updated = {
                      ...f,
                      value,
                      ...(nextCondition ? { condition: nextCondition } : {})
                  };
                  const hasEarlierEqualsSameCol = idx > 0 && updated.column && prev.filters
                      .slice(0, idx)
                      .some(other => other.column === updated.column && other.condition === 'equals');
                  if (hasEarlierEqualsSameCol && updated.operator === 'AND' && updated.condition === 'equals') {
                      updated.operator = 'OR';
                  }
                  return updated;
              })
          }));
          setActiveSuggestionFilter(null);
      }
  };

  const computeFilteredData = useCallback((sourceData, columnsList, cfg, filterMode) => {
    const detailedFiltered = filterRowsByConditions(sourceData, cfg?.filters || []);

    // LỌC THEO PASTE EXCEL (Chèn dòng trắng nếu không tìm thấy để giữ căn hàng 1-1 với Excel)
    if (cfg?.bulkFilter?.values?.trim() && cfg?.bulkFilter?.column) {
      const targetCol = cfg.bulkFilter.column;
      const rawValues = cfg.bulkFilter.values.split(/[\n\r]+/).map(s => s.trim()).filter(s => s !== ''); 
      
      if (rawValues.length > 0) {
          const orderedData = [];
          let exactIndex = null;
          if (filterMode === 'exact') {
              exactIndex = new Map();
              for (const row of detailedFiltered) {
                  const key = normalizeTextKey(row[targetCol]);
                  if (!exactIndex.has(key)) exactIndex.set(key, []);
                  exactIndex.get(key).push(row);
              }
          }

          rawValues.forEach(val => {
              let matches = [];
              if (filterMode === 'exact') {
                  matches = exactIndex.get(normalizeTextKey(val)) || [];
              } else {
                  matches = detailedFiltered.filter(row => checkSmartMatch(String(row[targetCol] || ''), val));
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
          return orderedData;
      }
    }

    return detailedFiltered;
  }, []);

  computeFilteredDataRef.current = computeFilteredData;

  const queryPreviewSummary = useMemo(() => {
      if (!isQueryBuilderOpen || !rawData?.length) return null;
      const hasBulk = Boolean(queryConfig?.bulkFilter?.values?.trim() && queryConfig?.bulkFilter?.column);
      const hasDetailed = (queryConfig?.filters || []).some(isConditionActive);
      if (!hasBulk && !hasDetailed) {
          return { matchedCount: rawData.length, blankCount: 0, totalCount: rawData.length, isFiltered: false };
      }
      if (hasBulk && bulkFilterMode !== 'exact') {
          const bulkLines = queryConfig.bulkFilter.values.split(/[\n\r]+/).filter((s) => s.trim()).length;
          if (bulkLines > 200) return null;
      }
      const previewRows = computeFilteredData(rawData, allColumns, queryConfig, bulkFilterMode);
      const blankCount = previewRows.filter((r) => r._isBlank).length;
      return {
          matchedCount: previewRows.length - blankCount,
          blankCount,
          totalCount: rawData.length,
          isFiltered: true
      };
  }, [isQueryBuilderOpen, rawData, allColumns, queryConfig, bulkFilterMode, computeFilteredData]);

  const runQuery = useCallback(() => {
    setHistory(prev => ({
        past: [...prev.past, { config: JSON.parse(JSON.stringify(queryConfig)), bulkFilterMode, result: { ...resultState } }],
        future: []
    }));
    const validCols = (queryConfig.selectedCols || []).filter(c => allColumns.includes(c));
    const finalCols = validCols.length > 0 ? validCols : allColumns.slice(0, 5);
    const filtered = computeFilteredData(rawData, allColumns, queryConfig, bulkFilterMode);
    setResultState({ data: filtered, visibleCols: finalCols, isExecuted: true });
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
      const currentSig = createViewSignature({ queryConfig, bulkFilterMode, sortRules, kpis, charts, kpiLayout, chartLayout });
      const baseSig = createViewSignature(activeView.payload);
      return currentSig !== baseSig;
  }, [activeView, queryConfig, bulkFilterMode, sortRules, kpis, charts, kpiLayout, chartLayout]);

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
      kpiLayout: JSON.parse(JSON.stringify(kpiLayout)),
      chartLayout: JSON.parse(JSON.stringify(chartLayout)),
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
          past: [...prev.past, { config: JSON.parse(JSON.stringify(queryConfig)), bulkFilterMode, result: { ...resultState } }],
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
          const nextKpis = Array.isArray(p.kpis) ? p.kpis : [];
          const nextCharts = Array.isArray(p.charts) ? p.charts : [];
          setKpis(nextKpis);
          setCharts(nextCharts);
          setKpiLayout(normalizeKpiLayout(p.kpiLayout, nextKpis));
          setChartLayout(normalizeChartLayout(p.chartLayout, nextCharts));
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

  const handleUndo = () => {
      if (history.past.length === 0) return;
      const prev = history.past[history.past.length - 1];
      setHistory({
          past: history.past.slice(0, -1),
          future: [{ config: JSON.parse(JSON.stringify(queryConfig)), bulkFilterMode, result: { ...resultState } }, ...history.future]
      });
      setQueryConfig(prev.config);
      if (prev.bulkFilterMode) setBulkFilterMode(prev.bulkFilterMode);
      setResultState(prev.result);
      setKpiDrilldown(null);
      setCurrentPage(1);
  };
  const handleRedo = () => {
      if (history.future.length === 0) return;
      const next = history.future[0];
      setHistory({
          past: [...history.past, { config: JSON.parse(JSON.stringify(queryConfig)), bulkFilterMode, result: { ...resultState } }],
          future: history.future.slice(1)
      });
      setQueryConfig(next.config);
      if (next.bulkFilterMode) setBulkFilterMode(next.bulkFilterMode);
      setResultState(next.result);
      setKpiDrilldown(null);
      setCurrentPage(1);
  };
  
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
      setKpiDrilldown({ title: kpiConfig.title || 'Chỉ số', data: matchedRows, source: 'kpi' });
      setCurrentPage(1);
      setSelection({ start: { row: null, col: null }, end: { row: null, col: null }, isDragging: false });
      setView('table');
      triggerToast(`Đang xem ${matchedRows.length.toLocaleString('vi-VN')} SV từ KPI "${kpiConfig.title || 'Chỉ số'}"`);
  };

  const handleDrilldownRows = (title, rows, chosenCols = []) => {
      if (!Array.isArray(rows) || rows.length === 0) {
          triggerToast(`Không có sinh viên nào trong "${title || 'nhóm đã chọn'}"`);
          return;
      }
      const validChosen = (chosenCols || []).filter(c => allColumns.includes(c));
      if (validChosen.length > 0) {
          setResultState(prev => ({ ...prev, visibleCols: validChosen }));
      }
      setKpiDrilldown({ title: title || 'Bốc nhanh dữ liệu', data: rows, source: 'extract' });
      setCurrentPage(1);
      setSelection({ start: { row: null, col: null }, end: { row: null, col: null }, isDragging: false });
      setView('table');
      triggerToast(`Đang xem ${rows.length.toLocaleString('vi-VN')} SV từ "${title || 'Bốc nhanh'}"`);
  };

  const handleApplyExtractToQuery = (newRules, label) => {
      if (!Array.isArray(newRules) || newRules.length === 0) return;
      const existingActive = (queryConfig.filters || []).filter(isConditionActive);
      const stampedNew = newRules.map((r, i) => ({
          ...r,
          id: Date.now() + i + Math.floor(Math.random() * 1000),
          operator: existingActive.length === 0 && i === 0 ? 'AND' : (r.operator || 'AND')
      }));
      const nextFilters = [...existingActive, ...stampedNew];
      const nextQuery = { ...queryConfig, filters: nextFilters };

      setHistory(prev => ({
          past: [...prev.past, { config: JSON.parse(JSON.stringify(queryConfig)), bulkFilterMode, result: { ...resultState } }],
          future: []
      }));
      setQueryConfig(nextQuery);
      const validCols = (nextQuery.selectedCols || []).filter(c => allColumns.includes(c));
      const finalCols = validCols.length > 0 ? validCols : allColumns.slice(0, 5);
      const filtered = computeFilteredData(rawData, allColumns, nextQuery, bulkFilterMode);
      setResultState({ data: filtered, visibleCols: finalCols, isExecuted: true });
      setKpiDrilldown(null);
      setCurrentPage(1);
      setIsQueryBuilderOpen(true);
      setView('table');
      triggerToast(`Đã đưa điều kiện "${label}" vào Bộ lọc truy vấn (${filtered.filter(r => !r._isBlank).length.toLocaleString('vi-VN')} SV)!`, 3500);
  };

  const getSelectionRange = useCallback(() => { const { start, end } = selection; if (start.row === null) return null; return { minR: Math.min(start.row, end.row), maxR: Math.max(start.row, end.row), minC: Math.min(start.col, end.col), maxC: Math.max(start.col, end.col) }; }, [selection]);
  const handleCopyAll = () => { if (!activeTableRows.length) return; const headers = resultState.visibleCols.join('\t'); const body = activeTableRows.map(row => resultState.visibleCols.map(col => formatValue(row[col])).join('\t')).join('\n'); secureCopy(`${headers}\n${body}`).then(() => triggerToast(`Đã copy toàn bộ ${activeTableRows.length} dòng!`)); };
  
  const isCellSelected = (r, c) => { const rg = getSelectionRange(); return rg && r >= rg.minR && r <= rg.maxR && c >= rg.minC && c <= rg.maxC; };
  const filteredColumns = allColumns.filter(c => checkSmartMatch(c, colSearchTerm));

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
              const aTrim = String(a[rule.column] ?? '').trim();
              const bTrim = String(b[rule.column] ?? '').trim();
              let comparison = 0;
              const aHasLeadingZeroId = /^0\d/.test(aTrim);
              const bHasLeadingZeroId = /^0\d/.test(bTrim);
              const aNum = aHasLeadingZeroId ? NaN : parseStrictNumber(aTrim);
              const bNum = bHasLeadingZeroId ? NaN : parseStrictNumber(bTrim);
              if (!Number.isNaN(aNum) && !Number.isNaN(bNum)) {
                  comparison = aNum - bNum;
              } else {
                  comparison = aTrim.localeCompare(bTrim, 'vi', { numeric: true, sensitivity: 'base' });
              }
              if (comparison !== 0) { return rule.direction === 'asc' ? comparison : -comparison; }
          }
          return 0;
      });
      return data;
  }, [activeTableRows, sortRules]);

  const currentTableData = useMemo(() => { if (itemsPerPage === 'all') return sortedData; const start = (currentPage - 1) * itemsPerPage; return sortedData.slice(start, start + itemsPerPage); }, [sortedData, currentPage, itemsPerPage]);
  const totalPages = itemsPerPage === 'all' ? 1 : Math.max(1, Math.ceil(sortedData.length / itemsPerPage));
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
  const suggestionData = useMemo(
      () => buildColumnOptionsWithCounts(rawData, activeFilterObj?.column),
      [rawData, activeFilterObj?.column]
  );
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

            <button onClick={onChangeSource} className="flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded border border-slate-200 transition-colors"><Database size={14} aria-hidden="true" /> <span className="hidden md:inline">Đổi nguồn</span></button>
            <button onClick={() => fetchGoogleSheetData(true)} aria-label="Tải lại dữ liệu từ Google Sheet" className="p-2 text-blue-700 bg-blue-50 rounded hover:bg-blue-100" title="Tải lại dữ liệu mới nhất từ Google Sheet"><RefreshCw size={18} className={loading ? 'animate-spin' : ''} aria-hidden="true" /></button>
            <div className="hidden md:flex items-center gap-2 bg-slate-50 rounded p-1"><button onClick={handleUndo} disabled={history.past.length === 0} aria-label="Hoàn tác truy vấn" title="Hoàn tác" className="p-2 text-slate-600 disabled:opacity-30"><Undo size={18} aria-hidden="true" /></button><button onClick={handleRedo} disabled={history.future.length === 0} aria-label="Làm lại truy vấn" title="Làm lại" className="p-2 text-slate-600 disabled:opacity-30"><Redo size={18} aria-hidden="true" /></button></div>
            <div className="flex items-center gap-2">{user.imageUrl && <img src={user.imageUrl} alt={user.name || "Ảnh đại diện"} className="w-8 h-8 rounded-full" />}<button onClick={onLogout} aria-label="Đăng xuất" className="p-1.5 text-slate-500 hover:text-red-600 ml-1 rounded hover:bg-red-50 transition-colors" title="Đăng xuất"><LogOut size={18} aria-hidden="true" /></button></div>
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
                      aria-label="Bỏ liên kết View đang mở"
                      className="text-slate-500 hover:text-red-600 ml-1 p-0.5 rounded"
                      title="Bỏ liên kết View đang mở"
                  >
                      <X size={13} aria-hidden="true" />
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

      <main className="flex-1 p-3 md:p-6 min-w-0 flex flex-col gap-4 md:gap-6">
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
                    <Filter size={20} aria-hidden="true" /> Advanced Query Builder 
                    <button onClick={(e) => { e.stopPropagation(); resetFilters(); }} aria-label="Làm mới bộ lọc mặc định" title="Làm mới bộ lọc (Mặc định)" className="p-1.5 hover:bg-blue-100 rounded-full text-slate-500 hover:text-blue-900 ml-2 transition-colors"><RotateCcw size={16} aria-hidden="true"/></button>
                    {!isQueryBuilderOpen && <span className="text-xs font-normal text-slate-500 ml-2">(Mở rộng)</span>}
                 </h2>
                 <div className="flex items-center gap-2"><span className="text-xs text-slate-600 hidden md:inline tabular-nums">{loading ? 'Đang tải...' : `Source: ${rawData.length.toLocaleString('vi-VN')} dòng`}</span><button type="button" onClick={(e) => { e.stopPropagation(); setIsQueryBuilderOpen(!isQueryBuilderOpen); }} aria-label={isQueryBuilderOpen ? 'Thu gọn bộ lọc' : 'Mở rộng bộ lọc'} className="p-1 text-slate-500 hover:text-blue-900 rounded">{isQueryBuilderOpen ? <ChevronUp size={20}/> : <ChevronDown size={20}/>}</button></div>
            </div>

            <AnimatePresence>
            {isQueryBuilderOpen && (
                <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="grid grid-cols-1 lg:grid-cols-12 gap-6 overflow-hidden p-0.5">
                    <div className="lg:col-span-3 border-r border-slate-100 lg:pr-4 flex flex-col gap-2">
                        <label htmlFor="qb-col-search" className="text-sm font-bold text-slate-700 flex items-center gap-2"><List size={16} aria-hidden="true" /> 1. Chọn cột hiển thị</label>
                        <div className="relative">
                            <Search size={14} className="absolute left-2 top-2 text-slate-500" aria-hidden="true"/>
                            <input id="qb-col-search" type="text" placeholder="Tìm tên cột..." className="w-full pl-8 pr-8 py-1 text-xs border border-slate-200 rounded focus:border-blue-500 outline-none" value={colSearchTerm} onChange={(e) => setColSearchTerm(e.target.value)} />
                            {colSearchTerm && <button type="button" aria-label="Xóa từ khóa tìm cột" onClick={() => setColSearchTerm('')} className="absolute right-2 top-1.5 text-slate-500 hover:text-red-600"><X size={14}/></button>}
                        </div>
                        <div className="flex gap-2 text-xs mb-1"><button onClick={() => setQueryConfig(p => ({...p, selectedCols: allColumns}))} className="text-blue-700 hover:underline">All</button><button onClick={() => setQueryConfig(p => ({...p, selectedCols: []}))} className="text-slate-600 hover:underline">None</button></div>
                        <div className="flex-1 overflow-y-auto max-h-[40vh] md:max-h-[50vh] border border-slate-200 rounded p-2 bg-slate-50 grid grid-cols-2 gap-x-2 gap-y-1 content-start">{filteredColumns.map(col => (<label key={col} className="flex items-center gap-2 text-xs cursor-pointer hover:bg-white p-1 rounded transition-colors" title={col}><input type="checkbox" checked={queryConfig.selectedCols.includes(col)} onChange={() => setQueryConfig(p => ({...p, selectedCols: p.selectedCols.includes(col) ? p.selectedCols.filter(c => c !== col) : [...p.selectedCols, col]}))} className="rounded text-blue-900 focus:ring-blue-900 shrink-0" /><span className="truncate">{col}</span></label>))}</div>
                    </div>

                    <div className="lg:col-span-6 flex flex-col gap-4 lg:px-2">
                        <label className="text-sm font-bold text-slate-700 flex items-center gap-2"><Settings size={16} aria-hidden="true" /> 2. Thiết lập điều kiện</label>
                        <div className="bg-slate-50 p-3 rounded border border-slate-200">
                            <div className="flex justify-between mb-2">
                                <span className="text-xs font-semibold uppercase text-slate-600">Lọc theo danh sách (Paste Excel)</span>
                                <div className="flex gap-2 text-xs">
                                    <label className="flex items-center gap-1 cursor-pointer"><input type="radio" name="bulkMode" checked={bulkFilterMode === 'exact'} onChange={() => setBulkFilterMode('exact')} /> Chính xác</label>
                                    <label className="flex items-center gap-1 cursor-pointer"><input type="radio" name="bulkMode" checked={bulkFilterMode === 'partial'} onChange={() => setBulkFilterMode('partial')} /> Gần đúng</label>
                                </div>
                            </div>
                            <div className="flex flex-col md:flex-row gap-2 relative">
                                <button type="button" onClick={() => openColumnModal('bulk')} className="w-full md:w-1/3 border border-slate-300 rounded px-3 py-2 text-sm bg-white cursor-pointer hover:border-blue-500 flex justify-between items-center text-left"><span className={`truncate ${!queryConfig.bulkFilter.column ? 'text-slate-500' : 'text-slate-800'}`}>{queryConfig.bulkFilter.column || "Cột đối chiếu"}</span><ChevronDown size={14} className="text-slate-500 shrink-0" aria-hidden="true"/></button>
                                <div className="flex-1 relative"><textarea aria-label="Danh sách giá trị lọc nhanh" className="w-full h-full border border-slate-300 rounded px-3 py-2 pr-8 text-sm min-h-[40px] max-h-[80px] focus:ring-2 focus:ring-blue-500 outline-none" placeholder="Paste danh sách mã SV, SĐT..." value={queryConfig.bulkFilter.values} onChange={(e) => setQueryConfig(p => ({ ...p, bulkFilter: { ...p.bulkFilter, values: e.target.value } }))} />{queryConfig.bulkFilter.values && <button type="button" aria-label="Xóa danh sách paste" onClick={() => setQueryConfig(p => ({...p, bulkFilter: {...p.bulkFilter, values: ''}}))} className="absolute right-2 top-2 text-slate-500 hover:text-red-600 bg-white rounded-full p-0.5"><X size={14}/></button>}</div>
                            </div>
                        </div>
                        <div className="flex flex-col gap-2">
                            <div className="flex justify-between items-center bg-slate-100 p-2 rounded">
                                <span className="text-xs font-semibold uppercase text-slate-600">Điều kiện chi tiết</span>
                                <button onClick={addFilterCondition} className="text-xs flex items-center gap-1 bg-blue-900 text-white px-3 py-1.5 rounded hover:bg-blue-800 shadow-sm transition-transform active:scale-95">
                                    <Plus size={14} aria-hidden="true" /> <span className="font-medium">Thêm điều kiện</span>
                                </button>
                            </div>
                            <div className="max-h-72 overflow-y-auto pr-1 space-y-2">
                                {queryConfig.filters.map((filter, idx) => {
                                    const matchInfo = queryFilterDiagnostics[filter.id] || null;
                                    const isNoValueCond = NO_VALUE_CONDITIONS.has(filter.condition);
                                    const isMissingCol = Boolean(filter.column) && allColumns.length > 0 && !allColumns.includes(filter.column);
                                    return (
                                        <div key={filter.id} className="space-y-1">
                                            <div className="flex flex-col md:flex-row gap-2 items-start md:items-center text-sm border-b md:border-none border-slate-100 pb-2 md:pb-0 bg-white p-2 rounded">
                                                <div className="flex items-center gap-1">{idx > 0 ? (<select aria-label="Toán tử kết hợp" className="border border-slate-300 bg-slate-100 rounded px-1.5 py-2 text-xs font-bold w-20" value={filter.operator} onChange={(e) => updateFilter(filter.id, 'operator', e.target.value)}><option value="AND">VÀ</option><option value="OR">HOẶC</option></select>) : <span className="text-slate-500 font-mono text-xs w-20 text-center">Bắt đầu</span>}</div>
                                                <button type="button" onClick={() => openColumnModal('filter', filter.id)} className={`flex-1 w-full md:w-auto border rounded px-3 py-2 cursor-pointer hover:border-blue-500 bg-white flex justify-between items-center text-left ${isMissingCol ? 'border-red-400' : 'border-slate-300'}`} title={isMissingCol ? 'Cột này không có trong Sheet hiện tại' : (filter.column || 'Chọn cột')}>
                                                    <span className={`truncate ${!filter.column ? 'text-slate-500' : isMissingCol ? 'text-red-700 font-medium' : 'text-slate-800'}`}>{filter.column ? (isMissingCol ? `${filter.column} (thiếu cột)` : filter.column) : "(Chọn cột)"}</span>
                                                    <ChevronDown size={14} className="text-slate-500 shrink-0" aria-hidden="true"/>
                                                </button>
                                                <select aria-label="Kiểu lọc" className="border border-slate-300 rounded px-2 py-2 w-full md:w-1/4" value={filter.condition} onChange={(e) => updateFilter(filter.id, 'condition', e.target.value)}><option value="contains">Chứa từ khóa</option><option value="not_contains">Không chứa</option><option value="equals">Bằng tuyệt đối (=)</option><option value="not_equals">Khác (≠)</option><option value="starts">Bắt đầu với</option><option value="is_empty">Trống (rỗng)</option><option value="is_not_empty">Không trống</option><option value="greater">Lớn hơn/bằng (≥)</option><option value="gt">Lớn hơn (&gt;)</option><option value="less">Nhỏ hơn/bằng (≤)</option><option value="lt">Nhỏ hơn (&lt;)</option></select>
                                                <div className="flex-1 w-full flex gap-1 min-w-0">
                                                    {isNoValueCond ? (
                                                        <div className="w-full border border-dashed border-slate-300 bg-slate-100 rounded px-3 py-2 text-xs text-slate-500 italic">
                                                            Không cần nhập giá trị
                                                        </div>
                                                    ) : (
                                                        <>
                                                            <div className="relative flex-1 min-w-0">
                                                                <input type="text" aria-label="Giá trị lọc" className="w-full border border-slate-300 rounded px-3 py-2 pr-8" placeholder="Giá trị..." value={filter.value} onChange={(e) => updateFilter(filter.id, 'value', e.target.value)} />
                                                                {filter.value && <button type="button" aria-label="Xóa giá trị lọc" onClick={() => updateFilter(filter.id, 'value', '')} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-red-600"><X size={14}/></button>}
                                                            </div>
                                                            {filter.column && !isMissingCol && <button type="button" aria-label="Chọn giá trị từ danh sách cột" onClick={() => openSuggestionModal(filter.id)} className="p-2 border border-slate-300 rounded hover:bg-slate-50 text-blue-600 shrink-0" title="Chọn giá trị có sẵn từ cột"><List size={16}/></button>}
                                                        </>
                                                    )}
                                                </div>
                                                <button type="button" aria-label="Xóa điều kiện lọc" onClick={() => removeFilterCondition(filter.id)} className="text-red-500 hover:text-red-700 p-1.5 self-end md:self-center rounded hover:bg-red-50"><Trash2 size={16} /></button>
                                            </div>
                                            {matchInfo && (
                                                matchInfo.invalidNumber ? (
                                                    <div className="px-2.5 py-1.5 rounded bg-amber-50 border border-amber-200 text-[11px] text-amber-900 flex items-center gap-1.5">
                                                        <AlertTriangle size={13} className="text-amber-600 shrink-0" aria-hidden="true" />
                                                        <span>Giá trị &quot;{filter.value}&quot; không phải số hợp lệ để so sánh (VD: 2.5 hoặc 2,5).</span>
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
                                                            onClick={() => updateFilter(filter.id, 'condition', matchInfo.suggestedCondition || 'equals')}
                                                            className="shrink-0 px-2 py-0.5 bg-amber-600 hover:bg-amber-700 text-white rounded text-[11px] font-semibold transition-colors"
                                                        >
                                                            {matchInfo.suggestedCondition === 'not_equals' ? 'Chỉ loại đúng giá trị (≠)' : 'Chỉ lấy đúng giá trị (=)'}
                                                        </button>
                                                    </div>
                                                ) : (
                                                    <div className="px-2.5 py-1 rounded bg-slate-50 border border-slate-200 text-[11px] text-slate-600">
                                                        {matchInfo.matchedTotal === 0 ? (
                                                            <span>Khớp <strong>0</strong> SV trong dữ liệu gốc — kiểm tra lại giá trị hoặc bấm nút danh sách.</span>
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
                                })}
                            </div>
                            {(() => {
                                const queryLogicSummary = formatConditionLogicSummary(queryConfig.filters, KPI_OPERATOR_LABELS);
                                if (!queryLogicSummary) return null;
                                const showWarn = queryLogicSummary.hasMixedOperators || queryLogicSummary.sameColumnAndConflict;
                                return (
                                    <div className={`px-2.5 py-1.5 rounded border text-[11px] ${showWarn ? 'bg-amber-50 border-amber-200 text-amber-800' : 'bg-slate-50 border-slate-200 text-slate-600'}`}>
                                        <div><strong>Thứ tự gộp:</strong> {queryLogicSummary.expr}</div>
                                        {queryLogicSummary.sameColumnAndConflict && (
                                            <div className="text-[10px] text-amber-800 font-medium mt-0.5">
                                                Cảnh báo: Nhiều dòng cùng cột &quot;{queryLogicSummary.sameColumnAndConflict}&quot; đang nối bằng VÀ có điều kiện mâu thuẫn (ra 0 SV). Hãy đổi thành HOẶC hoặc chỉnh lại tiêu chí.
                                            </div>
                                        )}
                                        {queryLogicSummary.hasMixedOperators && (
                                            <div className="text-[10px] text-amber-700 mt-0.5">
                                                Lưu ý: khi dùng chung VÀ và HOẶC, điều kiện được gộp lần lượt từ trên xuống. Để chọn nhiều giá trị cùng một cột, nên gộp trong 1 dòng bằng dấu phẩy hoặc nút danh sách.
                                            </div>
                                        )}
                                    </div>
                                );
                            })()}
                        </div>
                    </div>

                    <div className="lg:col-span-3 border-l border-slate-100 lg:pl-4 flex flex-col justify-end gap-2 pb-1">
                        {queryPreviewSummary && (
                            <div className={`px-3 py-2 rounded-lg border text-xs flex items-center justify-between gap-2 ${queryPreviewSummary.isFiltered && queryPreviewSummary.matchedCount === 0 ? 'bg-amber-50 border-amber-200 text-amber-900' : 'bg-slate-50 border-slate-200 text-slate-700'}`}>
                                <span className="font-medium">Dự kiến kết quả:</span>
                                <span className="font-bold text-blue-900 tabular-nums">
                                    {queryPreviewSummary.matchedCount.toLocaleString('vi-VN')} / {queryPreviewSummary.totalCount.toLocaleString('vi-VN')} SV
                                    {queryPreviewSummary.blankCount > 0 ? ` (+${queryPreviewSummary.blankCount} không khớp)` : ''}
                                </span>
                            </div>
                        )}
                        <button onClick={runQuery} disabled={loading} className="w-full py-3 bg-blue-900 hover:bg-blue-800 disabled:bg-slate-300 text-white rounded-lg shadow-md font-bold flex items-center justify-center gap-2 transition-transform active:scale-95">
                            {loading ? <RefreshCw className="animate-spin" /> : <Play size={20} fill="currentColor" />} {loading ? 'ĐANG TẢI...' : 'CHẠY TRUY VẤN'} <span className="text-[10px] opacity-60 ml-1 font-normal hidden md:inline">(Cmd/Ctrl + Enter)</span>
                        </button>
                    </div>
                </motion.div>
            )}
            </AnimatePresence>
        </div>

        <div className={
            isTableFullscreen
                ? "fixed inset-0 z-40 bg-white flex flex-col overflow-hidden"
                : view === 'analytics'
                    ? "bg-white rounded-xl shadow-sm border border-slate-200 flex flex-col"
                    : "flex-1 h-[calc(100vh-210px)] min-h-[520px] bg-white rounded-xl shadow-sm border border-slate-200 flex flex-col overflow-hidden"
        }>
            <div className="flex flex-wrap gap-2 justify-between items-center px-4 pt-2 border-b border-slate-200 bg-slate-50 rounded-t-xl">
                 <div className="flex gap-2" role="tablist" aria-label="Chế độ xem dữ liệu"><button role="tab" aria-selected={view === 'table'} onClick={() => setView('table')} className={`px-4 py-2 text-sm font-bold rounded-t-lg flex items-center gap-2 ${view === 'table' ? 'bg-white text-blue-900 border-t border-x border-slate-200 -mb-px z-10' : 'text-slate-600 hover:text-blue-900'}`}><TableIcon size={16} aria-hidden="true" /> Kết Quả</button><button role="tab" aria-selected={view === 'analytics'} onClick={() => { setIsTableFullscreen(false); setView('analytics'); }} className={`px-4 py-2 text-sm font-bold rounded-t-lg flex items-center gap-2 ${view === 'analytics' ? 'bg-white text-blue-900 border-t border-x border-slate-200 -mb-px z-10' : 'text-slate-600 hover:text-blue-900'}`}><ChartIcon size={16} aria-hidden="true" /> Phân tích</button></div>
                 
                 {resultState.isExecuted && view === 'table' && (
                     <div className="flex flex-wrap items-center gap-2 pb-1">
                        <button 
                            onClick={() => setIsMobileSelectMode(!isMobileSelectMode)} 
                            className={`flex items-center gap-1 text-xs md:text-sm font-medium whitespace-nowrap px-2 py-1 rounded transition-colors ${isMobileSelectMode ? 'bg-green-100 text-green-700 border border-green-300' : 'text-slate-600 hover:text-blue-900 bg-slate-100'}`}
                        >
                            <MousePointer2 size={16} aria-hidden="true" /> {isMobileSelectMode ? 'Bật chọn' : 'Tắt chọn'}
                        </button>

                        <div className="h-4 w-px bg-slate-300"></div>
                        
                        {selection.start.row !== null && (
                            <button onClick={handleCopy} className="flex items-center gap-1 text-xs md:text-sm text-blue-700 bg-blue-50 px-2 py-1 rounded hover:bg-blue-100 font-bold whitespace-nowrap animate-pulse">
                                <Copy size={16} aria-hidden="true" /> Copy vùng
                            </button>
                        )}

                        <span className="text-xs font-semibold text-blue-900 bg-blue-50 px-2 py-1 rounded whitespace-nowrap hidden md:inline tabular-nums">{sortedData.length.toLocaleString('vi-VN')} dòng</span>
                        {hasCustomColWidths && (
                            <button
                                onClick={resetColumnWidths}
                                title="Khôi phục độ rộng mặc định cho các cột"
                                className="flex items-center gap-1 text-xs text-slate-600 hover:text-blue-900 bg-slate-100 hover:bg-slate-200 px-2 py-1 rounded font-medium whitespace-nowrap transition-colors"
                            >
                                <RotateCcw size={13} aria-hidden="true" /> Mặc định cột
                            </button>
                        )}
                        <button onClick={() => setIsSortModalOpen(true)} className="flex items-center gap-1 text-xs md:text-sm text-slate-600 hover:text-blue-900 font-medium whitespace-nowrap"><ListFilter size={16} aria-hidden="true" /> Sort</button>
                        <button onClick={handleCopyAll} className="flex items-center gap-1 text-xs md:text-sm text-slate-600 hover:text-blue-900 font-medium whitespace-nowrap"><Copy size={16} aria-hidden="true" /> All</button>
                        <button onClick={() => exportToExcel(sortedData, resultState.visibleCols, kpiDrilldown ? `${kpiDrilldown.title}.xlsx` : 'KetQua.xlsx')} className="flex items-center gap-1 text-xs md:text-sm text-green-700 hover:text-green-800 font-medium whitespace-nowrap"><FileSpreadsheet size={16} aria-hidden="true" /> Excel</button>
                        <button
                            onClick={() => setIsTableFullscreen(v => !v)}
                            aria-label={isTableFullscreen ? "Thu nhỏ bảng kết quả" : "Xem bảng toàn màn hình"}
                            title={isTableFullscreen ? "Thu nhỏ (Esc)" : "Xem bảng toàn màn hình"}
                            className={`flex items-center gap-1 text-xs md:text-sm font-medium whitespace-nowrap px-2 py-1 rounded transition-colors ${isTableFullscreen ? 'bg-blue-900 text-white hover:bg-blue-800' : 'text-slate-600 hover:text-blue-900 bg-slate-100 hover:bg-slate-200'}`}
                        >
                            {isTableFullscreen ? <Minimize2 size={15} aria-hidden="true" /> : <Maximize2 size={15} aria-hidden="true" />}
                            <span className="hidden sm:inline">{isTableFullscreen ? 'Thu nhỏ' : 'Toàn màn hình'}</span>
                        </button>
                     </div>
                 )}
            </div>
            {resultState.isExecuted && view === 'table' && kpiDrilldown && (
                <div className="px-4 py-2 bg-blue-50 border-b border-blue-200 flex flex-wrap items-center justify-between gap-2 text-xs text-blue-900">
                    <div className="flex items-center gap-2 font-medium">
                        <Filter size={14} className="text-blue-700" aria-hidden="true" />
                        <span>
                            {kpiDrilldown.source === 'extract' ? 'Đang xem danh sách bốc nhanh' : 'Đang xem danh sách từ KPI'} <strong>&quot;{kpiDrilldown.title}&quot;</strong> (<span className="tabular-nums">{kpiDrilldown.data.length.toLocaleString('vi-VN')}</span> SV)
                        </span>
                    </div>
                    <button
                        onClick={() => { setKpiDrilldown(null); setCurrentPage(1); }}
                        className="px-2.5 py-1 bg-white border border-blue-300 rounded-md font-bold text-blue-900 hover:bg-blue-100 flex items-center gap-1 transition-colors"
                    >
                        <RotateCcw size={12} aria-hidden="true" /> Quay lại kết quả đầy đủ (<span className="tabular-nums">{resultState.data.length.toLocaleString('vi-VN')}</span>)
                    </button>
                </div>
            )}
            <div className={view === 'analytics' ? "relative flex flex-col" : "flex-1 min-h-0 overflow-hidden relative flex flex-col"}>
                {!resultState.isExecuted ? (
                    loading ? (
                        <LoadingTableSkeleton />
                    ) : (
                        <div className="flex-1 flex flex-col items-center justify-center text-slate-500 p-4 text-center">
                            <Search size={64} className="mb-4 opacity-25" aria-hidden="true" />
                            <p className="text-lg font-medium">Vui lòng thiết lập điều kiện và chạy truy vấn</p>
                        </div>
                    )
                ) : (
                    view === 'table' ? (
                        <>
                            <VirtualizedResultTable
                                tableRef={tableRef}
                                rows={currentTableData}
                                visibleCols={resultState.visibleCols}
                                columnWidths={columnWidths}
                                hasCustomColWidths={hasCustomColWidths}
                                resizingCol={resizingCol}
                                resizingRef={resizingRef}
                                justResizedRef={justResizedRef}
                                sortRules={sortRules}
                                onQuickSort={handleQuickSort}
                                onStartResizing={startResizing}
                                onAutoFitColumn={autoFitColumnWidth}
                                onSetResizingCol={setResizingCol}
                                onDragStart={handleDragStart}
                                onDrop={handleDrop}
                                itemsPerPage={itemsPerPage}
                                currentPage={currentPage}
                                selection={selection}
                                setSelection={setSelection}
                                isCellSelected={isCellSelected}
                                onCellClick={handleCellClick}
                                onCellMouseDown={handleMouseDown}
                                onCellMouseEnter={handleMouseEnter}
                            />
                            <div className="bg-white border-t border-slate-200 p-2 flex flex-wrap gap-2 justify-between items-center">
                                <div className="flex items-center gap-2">
                                    <label htmlFor="table-items-per-page" className="text-xs text-slate-600">Hiển thị:</label>
                                    <select id="table-items-per-page" className="text-xs border border-slate-300 rounded p-1" value={itemsPerPage} onChange={(e) => handleItemsPerPageChange(e.target.value)}>
                                        <option value="50">50 dòng</option>
                                        <option value="100">100 dòng</option>
                                        <option value="500">500 dòng</option>
                                        <option value="1000">1000 dòng</option>
                                        <option value="all">Tất cả</option>
                                    </select>
                                    <span className="text-xs text-slate-600 ml-2 tabular-nums">
                                        {sortedData.length === 0
                                            ? '0 dòng'
                                            : itemsPerPage !== 'all'
                                                ? `${((currentPage - 1) * itemsPerPage + 1).toLocaleString('vi-VN')} - ${Math.min(currentPage * itemsPerPage, sortedData.length).toLocaleString('vi-VN')} / ${sortedData.length.toLocaleString('vi-VN')}`
                                                : `Toàn bộ ${sortedData.length.toLocaleString('vi-VN')} dòng`}
                                    </span>
                                </div>
                                {itemsPerPage !== 'all' && (
                                    <div className="flex gap-1.5">
                                        <button aria-label="Trang trước" disabled={currentPage <= 1} onClick={() => setCurrentPage(p => Math.max(1, p - 1))} className="p-1.5 rounded hover:bg-slate-100 disabled:opacity-50"><ArrowLeft size={16}/></button>
                                        <button aria-label="Trang tiếp theo" disabled={currentPage >= totalPages} onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))} className="p-1.5 rounded hover:bg-slate-100 disabled:opacity-50"><ArrowRight size={16}/></button>
                                    </div>
                                )}
                            </div>
                        </>
                    ) : (
                        <SuperAnalytics
                            data={resultState.data}
                            charts={charts}
                            kpis={kpis}
                            setCharts={setCharts}
                            kpiLayout={kpiLayout}
                            setKpiLayout={setKpiLayout}
                            chartLayout={chartLayout}
                            setChartLayout={setChartLayout}
                            addKPI={addKPI}
                            updateKPI={updateKPI}
                            duplicateKPI={duplicateKPI}
                            reorderKPI={reorderKPI}
                            removeKPI={removeKPI}
                            onInspectKPI={handleInspectKPI}
                            onDrilldownRows={handleDrilldownRows}
                            onApplyExtractToQuery={handleApplyExtractToQuery}
                            onNotify={triggerToast}
                            visibleCols={resultState.visibleCols}
                            onUpdate={updateChart}
                            duplicateChart={duplicateChart}
                            reorderChart={reorderChart}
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
      <MultiValueSelectModal isOpen={!!activeSuggestionFilter} onClose={() => setActiveSuggestionFilter(null)} options={suggestionData.options} optionCounts={suggestionData.counts} initialValue={suggestionInitialValue} currentCondition={activeFilterObj?.condition} onSave={handleSuggestionSave} title="Chọn giá trị từ cột" />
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

  if (!user) return <MotionConfig reducedMotion="user"><LoginScreen onLoginSuccess={handleLoginSuccess} /></MotionConfig>;
  if (!sheetConfig) return <MotionConfig reducedMotion="user"><SetupScreen user={user} onConfig={handleConfig} onLogout={handleLogout} /></MotionConfig>;
  return <MotionConfig reducedMotion="user"><Dashboard key={sheetConfig.id} user={user} config={sheetConfig} onLogout={handleLogout} onChangeSource={handleChangeSource} onRenewUser={handleRenewSession} /></MotionConfig>;
}