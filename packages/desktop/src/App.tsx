import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  AccountRuleConfig,
  AutomationMode,
  ConnectedAccount,
  ConversationThread,
  CustomerFolder,
  ReplyDraft,
  ScanProgressState,
} from '@relaydesk/shared';
import { AccountRuleModal } from './components/AccountRuleModal';
import { FolderSidebar } from './components/FolderSidebar';
import {
  SetupAndUpdateModal,
  EnvCheckResult,
  UpdateCheckResult,
} from './components/SetupAndUpdateModal';
import {
  GoogleSheetsModal,
  GoogleSheetsSyncState,
} from './components/GoogleSheetsModal';
import { AiGatewayModal } from './components/AiGatewayModal';
import {
  Bot,
  Cpu,
  Network,
  Settings,
  AlertTriangle,
  Sparkles,
  Send,
  Globe,
  CheckCircle2,
  Edit3,
  MessageSquare,
  BookmarkPlus,
  Play,
  Square,
  Wifi,
  WifiOff,
  Search,
  RefreshCw,
  FolderInput,
  FileSpreadsheet,
  Sun,
  Moon,
} from 'lucide-react';

interface ConnectionStats {
  totalConnectedTabs: number;
  uniqueBrowsers: number;
  waCount: number;
  fbCount: number;
  rawPluginSockets: number;
  appVersion?: string;
  outdatedPlugins?: { browserId: string; version: string }[];
  scanProgress?: ScanProgressState;
}

const DEFAULT_INITIAL_FOLDERS: CustomerFolder[] = [
  {
    id: 'folder-new-leads',
    name: '自动收集新客户',
    category: 'new_leads',
    color: '#eab308',
    icon: '👀',
    order: 0,
  },
  {
    id: 'folder-ai-default',
    name: 'AI接待',
    category: 'ai_reception',
    color: '#10b981',
    icon: '🤖',
    order: 1,
  },
  {
    id: 'folder-default',
    name: '默认分类',
    category: 'default',
    color: '#38bdf8',
    icon: '📁',
    order: 2,
    builtIn: true,
  },
];

export const App: React.FC = () => {
  const [wsConnected, setWsConnected] = useState<boolean>(false);
  const [systemRunning, setSystemRunning] = useState<boolean>(false);
  const [accounts, setAccounts] = useState<ConnectedAccount[]>([]);
  const [accountRules, setAccountRules] = useState<
    Record<string, AccountRuleConfig>
  >({});
  const [folders, setFolders] = useState<CustomerFolder[]>(
    DEFAULT_INITIAL_FOLDERS
  );
  const [threads, setThreads] = useState<ConversationThread[]>([]);
  const [selectedThreadId, setSelectedThreadId] = useState<string>('');
  const [stats, setStats] = useState<ConnectionStats>({
    totalConnectedTabs: 0,
    uniqueBrowsers: 0,
    waCount: 0,
    fbCount: 0,
    rawPluginSockets: 0,
  });

  const wsRef = useRef<WebSocket | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const isNearBottomRef = useRef<boolean>(true);

  const [accountFilter, setAccountFilter] = useState<string>('all');
  const [editingRuleRouteKey, setEditingRuleRouteKey] = useState<string | null>(
    null
  );
  const [showModelHub, setShowModelHub] = useState<boolean>(false);
  const [showUpdatePrompt, setShowUpdatePrompt] = useState<boolean>(false);
  const [autoStartAppUpdate, setAutoStartAppUpdate] = useState<boolean>(false);
  const [showAiGatewayModal, setShowAiGatewayModal] = useState<boolean>(false);
  const [showGoogleSheetsModal, setShowGoogleSheetsModal] = useState<boolean>(false);
  const [googleSheetsSync, setGoogleSheetsSync] = useState<GoogleSheetsSyncState>({
    enabled: false,
    spreadsheetUrl: '',
    spreadsheetId: '',
    goodSheetName: '优质与邀约成功客户',
    badSheetName: '流失与暂不跟进客户',
    hasCredentials: false,
    clientIdPreview: '',
    authorized: false,
    authorizedEmail: '',
    lastSyncAt: 0,
    lastSyncError: '',
    syncedCount: 0,
    syncing: false,
  });
  const [pluginBannerDismissed, setPluginBannerDismissed] =
    useState<boolean>(false);
  const [themeMode, setThemeMode] = useState<'dark' | 'light'>(() => {
    try {
      return localStorage.getItem('relaydesk_theme') === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });
  const [fontScale, setFontScale] = useState<'normal' | 'large' | 'xlarge'>(() => {
    try {
      const v = localStorage.getItem('relaydesk_font_scale');
      return v === 'large' || v === 'xlarge' ? v : 'normal';
    } catch {
      return 'normal';
    }
  });
  const [envInfo, setEnvInfo] = useState<EnvCheckResult | null>(null);
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null);
  const [activeModel, setActiveModel] = useState<{ id: string; name: string }>({
    id: 'qwen2.5:7b',
    name: 'Qwen2.5:7B (本地主力)',
  });

  const [composerText, setComposerText] = useState<string>('');
  const [editedFromDraft, setEditedFromDraft] = useState<boolean>(false);
  const [learnCandidateText, setLearnCandidateText] = useState<string | null>(
    null
  );
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', themeMode);
    try {
      localStorage.setItem('relaydesk_theme', themeMode);
    } catch {}
  }, [themeMode]);

  useEffect(() => {
    document.documentElement.setAttribute('data-font-scale', fontScale);
    try {
      localStorage.setItem('relaydesk_font_scale', fontScale);
    } catch {}
  }, [fontScale]);

  const handleToggleTheme = () => {
    setThemeMode((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      showToast(next === 'light' ? '☀️ 已切换为「清晰日间护眼」主题' : '🌙 已切换为「高对比夜间」主题');
      return next;
    });
  };

  const handleCycleFontScale = () => {
    setFontScale((prev) => {
      const next = prev === 'normal' ? 'large' : prev === 'large' ? 'xlarge' : 'normal';
      const label = next === 'normal' ? '标准字号 (100%)' : next === 'large' ? '舒适大字 (112%)' : '特大护眼 (125%)';
      showToast(`🔤 已切换为：${label}`);
      return next;
    });
  };

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((cur) => (cur === msg ? null : cur));
    }, 4200);
  };

  const refreshEnvCheck = async (autoOpenIfNeeded = false) => {
    try {
      const res = await fetch('/api/system/env-check');
      if (res.ok) {
        const data: EnvCheckResult = await res.json();
        setEnvInfo(data);
        if (data.activeModel?.id) {
          setActiveModel(data.activeModel);
        }
        if (autoOpenIfNeeded && data.needsSetup) {
          setShowAiGatewayModal(true);
        }
      }
    } catch {}
  };

  const checkForUpdates = async (promptIfAvailable = false): Promise<UpdateCheckResult | null> => {
    try {
      const res = await fetch('/api/system/check-updates');
      if (res.ok) {
        const data: UpdateCheckResult = await res.json();
        setUpdateInfo(data);
        if (promptIfAvailable && data?.app?.hasUpdate && data?.app?.latestVersion) {
          let dismissed = '';
          try {
            dismissed = localStorage.getItem('relaydesk_dismissed_update_v1') || '';
          } catch {}
          if (dismissed !== data.app.latestVersion) {
            setShowUpdatePrompt(true);
          }
        }
        return data;
      }
    } catch {}
    return null;
  };

  useEffect(() => {
    void refreshEnvCheck(true);
    void checkForUpdates(true);
  }, []);

  const formatMessageTime = (ts?: number) => {
    if (!ts) return '';
    const d = new Date(ts);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  };

  const handleScanUnreplied = () => {
    setIsScanning(true);
    sendAction('SCAN_UNREPLIED');
    showToast('🔍 已启动多浏览器错峰深度扫描，正在检索未回复客户...');
    setTimeout(() => setIsScanning(false), 3000);
  };

  useEffect(() => {
    let reconnectTimer: ReturnType<typeof setTimeout>;
    const connectUiWs = () => {
      const host = window.location.hostname || '127.0.0.1';
      const wsUrl = `ws://${host}:5178`;
      try {
        const ws = new WebSocket(wsUrl);
        wsRef.current = ws;

        ws.onopen = () => {
          setWsConnected(true);
        };

        ws.onmessage = (evt) => {
          try {
            const msg = JSON.parse(String(evt.data));
            if (msg.type === 'STATE_SYNC' && msg.payload) {
              const p = msg.payload;
              setSystemRunning(Boolean(p.systemRunning));
              setAccounts(p.accounts || []);
              setAccountRules(p.accountRules || {});
              if (Array.isArray(p.folders) && p.folders.length > 0) {
                setFolders(p.folders);
              }
              setThreads(p.threads || []);
              if (p.stats) setStats(p.stats);
              if (p.googleSheetsSync) setGoogleSheetsSync(p.googleSheetsSync);
            } else if (msg.type === 'SERVER_TOAST' && msg.payload?.message) {
              showToast(String(msg.payload.message));
            }
          } catch (e) {
            console.error('Failed to parse WS message', e);
          }
        };

        ws.onclose = () => {
          setWsConnected(false);
          wsRef.current = null;
          reconnectTimer = setTimeout(connectUiWs, 2500);
        };
      } catch {
        reconnectTimer = setTimeout(connectUiWs, 2500);
      }
    };

    connectUiWs();
    return () => clearTimeout(reconnectTimer);
  }, []);

  const sendAction = (type: string, payload?: unknown) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type, payload }));
      return true;
    }
    showToast('⚠️ 本地后台服务 (端口 5178) 未连接，请重新打开 RelayDesk.exe');
    return false;
  };

  const selectedThread = useMemo(() => {
    if (threads.length === 0) return null;
    if (selectedThreadId) {
      const exact = threads.find((t) => t.conversationId === selectedThreadId);
      if (exact) return exact;
    }
    if (accountFilter !== 'all') {
      return threads.find((t) => t.routeKey === accountFilter) || null;
    }
    return threads[0] || null;
  }, [threads, selectedThreadId, accountFilter]);

  const selectedThreadFolder = useMemo(() => {
    if (!selectedThread) return null;
    return (
      folders.find((f) => f.id === selectedThread.folderId) ||
      folders.find((f) => f.id === 'folder-default') ||
      null
    );
  }, [folders, selectedThread]);

  const currentAccount = useMemo(() => {
    if (selectedThread) {
      return accounts.find((a) => a.routeKey === selectedThread.routeKey);
    }
    if (accountFilter !== 'all') {
      return accounts.find((a) => a.routeKey === accountFilter);
    }
    return accounts[0] || null;
  }, [accounts, selectedThread, accountFilter]);

  const currentAccountRule = useMemo(() => {
    const key = selectedThread?.routeKey || currentAccount?.routeKey;
    return key ? accountRules[key] : undefined;
  }, [accountRules, selectedThread, currentAccount]);

  const lastMessageKey = useMemo(() => {
    const msgs = selectedThread?.messages;
    if (!msgs || msgs.length === 0) return '';
    const last = msgs[msgs.length - 1];
    return `${msgs.length}:${last?.id || ''}:${last?.translatedText || ''}`;
  }, [selectedThread]);

  // 切换客户时：立刻滚到最底部，确保直接看到最新一轮对话
  useEffect(() => {
    isNearBottomRef.current = true;
    const raf = requestAnimationFrame(() => {
      const el = chatScrollRef.current;
      if (el) el.scrollTop = el.scrollHeight;
    });
    return () => cancelAnimationFrame(raf);
  }, [selectedThread?.conversationId]);

  // 来新消息 / AI 回复 / 翻译更新时：若当前在底部附近，自动平滑滚到底部展示最新气泡
  useEffect(() => {
    if (!isNearBottomRef.current) return;
    const raf = requestAnimationFrame(() => {
      const el = chatScrollRef.current;
      if (el) {
        el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [lastMessageKey]);

  const handleToggleSystemRunning = () => {
    const nextState = !systemRunning;
    setSystemRunning(nextState);
    sendAction('TOGGLE_SYSTEM_RUNNING', { running: nextState });
    showToast(
      nextState
        ? '🚀 已启动 AI 自动接待！处于【AI接待夹】内的客户发来新消息将自动秒回'
        : '⏹ 已暂停 AI 自动外发（仅扫描同步消息，不自动往网页发送）'
    );
  };

  const handleSendReply = (
    textToSend: string,
    translatedNote?: string,
    wasEdited?: boolean
  ) => {
    if (!textToSend.trim() || !selectedThread) return;

    sendAction('UI_SEND_REPLY', {
      conversationId: selectedThread.conversationId,
      routeKey: selectedThread.routeKey,
      customerName: selectedThread.customerName,
      text: textToSend.trim(),
      translatedNote,
    });

    if (wasEdited) {
      setLearnCandidateText(textToSend.trim());
    }
    setComposerText('');
    setEditedFromDraft(false);
    showToast(
      `已向【${selectedThread.accountDisplayName}】派发发送指令 → ${selectedThread.customerName}`
    );
  };

  const handleSaveToAccountKnowledge = () => {
    if (!learnCandidateText || !selectedThread) return;
    sendAction('APPEND_KNOWLEDGE', {
      routeKey: selectedThread.routeKey,
      snippet: learnCandidateText,
    });
    setLearnCandidateText(null);
    showToast(`已写入【${selectedThread.accountDisplayName}】的独立知识库！`);
  };

  const handleSwitchThreadMode = (mode: AutomationMode) => {
    const targetKey = selectedThread?.routeKey || currentAccount?.routeKey;
    if (!targetKey) return;
    sendAction('SWITCH_ACCOUNT_MODE', { routeKey: targetKey, mode });
    showToast(
      `已将该账号在 AI 接待夹内的响应方式切换为：${
        mode === 'auto'
          ? '🤖 全自动秒回'
          : mode === 'copilot'
          ? '✍️ 半自动草稿'
          : '⏸️ 暂停 AI'
      }`
    );
  };

  const scanActive = Boolean(stats.scanProgress?.active);

  return (
    <div className="w-screen h-screen overflow-hidden bg-navy-950">
      <div className="w-full h-full flex flex-col bg-navy-950 text-slate-100 overflow-hidden">
        {/* 顶部：三区呼吸感分层状态栏（小窗口自动紧凑，绝不挤压截断） */}
        <header className="min-h-[60px] py-2 bg-navy-900 border-b border-slate-800 px-4 flex items-center justify-between gap-3 shrink-0 whitespace-nowrap">
          {/* 左区：极简品牌标识 + 融合式实时连接脉搏（去冗长副标题与冗余外框） */}
          <div className="flex items-center gap-2.5 shrink-0">
            <img
              src="/icon.png"
              alt="RelayDesk Logo"
              className="w-9 h-9 rounded-xl shadow-md shadow-mint-400/20 object-cover shrink-0"
            />
            <div className="leading-tight">
              <div className="flex items-baseline gap-1.5">
                <span className="font-extrabold text-base tracking-tight text-white">
                  RelayDesk
                </span>
                <span className="text-[11px] font-mono text-slate-400">
                  v{envInfo?.appVersion || '0.9.8'}
                </span>
              </div>
              <div
                className="flex items-center gap-1.5 text-[11px] text-slate-400 mt-0.5"
                title={
                  wsConnected
                    ? `中枢网关就绪 · 已连接 ${stats.rawPluginSockets} 个浏览器插件 · ${stats.waCount} 个 WhatsApp 在线账号`
                    : '本地后台服务未连接，请检查 RelayDesk 运行状态'
                }
              >
                <span
                  className={`inline-flex items-center gap-1 font-semibold ${
                    wsConnected ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {wsConnected ? (
                    <Wifi className="w-3 h-3 shrink-0" />
                  ) : (
                    <WifiOff className="w-3 h-3 shrink-0" />
                  )}
                  <span>{wsConnected ? '网关就绪' : '未连接'}</span>
                </span>
                <span className="text-slate-600">·</span>
                <span className="inline-flex items-center gap-1">
                  <span>浏览器</span>
                  <strong
                    className={
                      stats.rawPluginSockets > 0
                        ? 'text-mint-400'
                        : 'text-slate-400'
                    }
                  >
                    {stats.rawPluginSockets}
                  </strong>
                </span>
                <span className="text-slate-600">·</span>
                <span className="inline-flex items-center gap-1">
                  <span>WA</span>
                  <strong
                    className={
                      stats.waCount > 0 ? 'text-emerald-300' : 'text-slate-400'
                    }
                  >
                    {stats.waCount}
                  </strong>
                </span>
              </div>
            </div>
          </div>

          {/* 中区：统一分段式配置工具栏（本机引擎 / 算力中心 / 表格同步三合一，减少边框视觉噪音） */}
          <div className="inline-flex items-center p-1 rounded-2xl bg-navy-950 border border-slate-800 shadow-inner min-w-0">
            <button
              type="button"
              onClick={() => {
                void refreshEnvCheck(false);
                setShowModelHub(true);
              }}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl hover:bg-slate-800/80 transition text-xs min-w-0"
              title="检测电脑配置、安装/切换本地兜底模型、热更新与恢复初始设置"
            >
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  envInfo?.activeInstalled && envInfo?.ollama?.running
                    ? 'bg-emerald-400'
                    : 'bg-slate-500'
                }`}
              />
              <Cpu className="w-3.5 h-3.5 text-mint-400 shrink-0" />
              <span className="font-semibold text-white truncate max-w-[105px] xl:max-w-[155px]">
                {envInfo?.activeInstalled
                  ? activeModel.name.split(' ')[0]
                  : '本机未装'}
              </span>
              {(updateInfo?.app?.hasUpdate || updateInfo?.ollama?.hasUpdate) && (
                <span className="px-1.5 py-0.5 rounded-md bg-amber-400 text-navy-950 font-bold text-[10px] animate-pulse shrink-0">
                  新版
                </span>
              )}
            </button>

            <span className="w-px h-4 bg-slate-800 mx-0.5 shrink-0" />

            <button
              type="button"
              onClick={() => setShowAiGatewayModal(true)}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl transition text-xs shrink-0 ${
                envInfo?.needsSetup
                  ? 'bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                  : envInfo?.gatewaySummary?.slowDegradedWarning || envInfo?.gatewaySummary?.p1ExhaustedWarning
                  ? 'bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                  : 'text-slate-200 hover:bg-slate-800/80'
              }`}
              title={
                envInfo?.gatewaySummary?.degradedReason ||
                '管理多平台免费 AI 算力账号与本地 OpenAI 标准接口共享'
              }
            >
              <Network className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span className="font-semibold">
                <span className="hidden xl:inline">算力中心</span>
                <span className="xl:hidden">算力</span>
              </span>
              {(envInfo?.gatewaySummary?.cloudReadyChannels || 0) > 0 && (
                <span className="px-1.5 py-0.5 rounded-md bg-sky-500/15 text-sky-300 font-mono text-[11px] font-bold">
                  {envInfo?.gatewaySummary?.cloudReadyChannels}
                </span>
              )}
              {(envInfo?.gatewaySummary?.slowDegradedWarning || envInfo?.gatewaySummary?.p1ExhaustedWarning) &&
                !envInfo?.needsSetup && (
                  <span className="px-1.5 py-0.5 rounded-md bg-amber-400 text-navy-950 font-bold text-[10px] shrink-0">
                    {envInfo?.gatewaySummary?.slowDegradedWarning ? '偏慢' : '补主力'}
                  </span>
                )}
              {envInfo?.needsSetup && (
                <span className="px-1.5 py-0.5 rounded-md bg-emerald-400 text-navy-950 font-bold text-[10px] animate-pulse">
                  配Key
                </span>
              )}
            </button>

            <span className="w-px h-4 bg-slate-800 mx-0.5 shrink-0" />

            <button
              type="button"
              onClick={() => setShowGoogleSheetsModal(true)}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl transition text-xs shrink-0 ${
                googleSheetsSync.enabled && googleSheetsSync.authorized
                  ? 'bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                  : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
              }`}
              title="配置 Google 表格实时进度同步（默认关闭，可按需导入授权文件启用）"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="font-semibold">
                <span className="hidden xl:inline">表格同步</span>
                <span className="xl:hidden">表格</span>
              </span>
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  googleSheetsSync.enabled && googleSheetsSync.authorized
                    ? 'bg-emerald-400 animate-pulse'
                    : 'bg-slate-600'
                }`}
              />
            </button>
          </div>

          {/* 右区：护眼快捷调节 + 次要动作 + 唯一主操作按钮（去重复图标） */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="inline-flex items-center rounded-xl bg-navy-950 border border-slate-800 p-0.5 shrink-0">
              <button
                type="button"
                onClick={handleToggleTheme}
                className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-semibold text-slate-200 hover:bg-slate-800 transition"
                title="一键切换「高对比夜间」与「清晰日间护眼」主题（本机自动记忆）"
              >
                {themeMode === 'dark' ? (
                  <>
                    <Sun className="w-3.5 h-3.5 text-amber-400" />
                    <span className="hidden 2xl:inline">日间</span>
                  </>
                ) : (
                  <>
                    <Moon className="w-3.5 h-3.5 text-indigo-400" />
                    <span className="hidden 2xl:inline">夜间</span>
                  </>
                )}
              </button>
              <span className="w-px h-3.5 bg-slate-800 mx-0.5" />
              <button
                type="button"
                onClick={handleCycleFontScale}
                className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-semibold text-slate-200 hover:bg-slate-800 transition"
                title="点击循环切换字号：标准 → 舒适大字 → 特大护眼（本机自动记忆）"
              >
                <span className="font-mono font-bold text-mint-400">Aa</span>
                <span className="hidden 2xl:inline">
                  {fontScale === 'normal'
                    ? '标准'
                    : fontScale === 'large'
                    ? '大字'
                    : '特大'}
                </span>
              </button>
            </div>

            <button
              type="button"
              onClick={handleScanUnreplied}
              disabled={isScanning || scanActive}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-navy-950 border border-slate-700 text-slate-200 hover:border-mint-400/60 hover:text-mint-300 transition disabled:opacity-60 shrink-0"
              title="错峰深度扫描所有在线 WhatsApp 浏览器中的未回复客户"
            >
              {isScanning || scanActive ? (
                <RefreshCw className="w-3.5 h-3.5 text-mint-400 animate-spin shrink-0" />
              ) : (
                <Search className="w-3.5 h-3.5 text-mint-400 shrink-0" />
              )}
              {scanActive && stats.scanProgress ? (
                <span>
                  扫描 {stats.scanProgress.completedBrowsers}/
                  {stats.scanProgress.totalBrowsers}
                </span>
              ) : isScanning ? (
                <span>调度中...</span>
              ) : (
                <>
                  <span className="hidden xl:inline">扫描未回复</span>
                  <span className="xl:hidden">扫描</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleToggleSystemRunning}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition shadow-md shrink-0 ${
                systemRunning
                  ? 'bg-rose-500 hover:bg-rose-600 text-white shadow-rose-500/20'
                  : 'bg-gradient-to-r from-emerald-400 to-mint-400 text-navy-950 hover:opacity-95 shadow-mint-400/20'
              }`}
              title={
                systemRunning
                  ? 'AI 自动接待运行中，点击立即停止'
                  : '启动多账号 WhatsApp AI 自动接待'
              }
            >
              {systemRunning ? (
                <>
                  <Square className="w-3.5 h-3.5 fill-white shrink-0" />
                  <span>停止接待</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 fill-navy-950 shrink-0" />
                  <span>启动 AI 接待</span>
                </>
              )}
            </button>
          </div>
        </header>

        {/* 插件版本过旧提示横幅 */}
        {!pluginBannerDismissed &&
          stats.outdatedPlugins &&
          stats.outdatedPlugins.length > 0 && (
            <div className="bg-amber-500/15 border-b border-amber-500/40 px-5 py-2 flex items-center justify-between gap-3 text-xs text-amber-200 shrink-0">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                <span>
                  检测到浏览器插件为旧版（v{stats.outdatedPlugins[0].version}，当前主软件为 v{envInfo?.appVersion || '0.9.8'}）。本地插件文件夹已自动更新，请在浏览器打开{' '}
                  <code className="px-1.5 py-0.5 rounded bg-navy-950 text-mint-300 font-mono">
                    chrome://extensions/
                  </code>{' '}
                  点击 RelayDesk 插件右下角的 <strong>「↻ 刷新图标」</strong> 即可完成插件升级！
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={() => {
                    navigator.clipboard.writeText('chrome://extensions/');
                    showToast(
                      '📋 已复制 chrome://extensions/ ，粘贴到浏览器地址栏回车点 ↻ 即可'
                    );
                  }}
                  className="px-2.5 py-1 rounded-lg bg-amber-400 text-navy-950 font-bold hover:opacity-95"
                >
                  复制扩展页地址
                </button>
                <button
                  onClick={() => setPluginBannerDismissed(true)}
                  className="px-2 py-1 rounded-lg text-slate-300 hover:text-white"
                >
                  知道了
                </button>
              </div>
            </div>
          )}

        {/* 顶部轻提示 Toast */}
        {toastMsg && (
          <div className="fixed top-6 left-1/2 -translate-x-1/2 z-[9999] px-4 py-2.5 rounded-xl bg-emerald-500 text-navy-950 font-bold text-xs shadow-2xl border border-emerald-300 flex items-center gap-2 max-w-2xl">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{toastMsg}</span>
          </div>
        )}

        {/* 主体三栏指挥中心 */}
        <div className="flex-1 flex overflow-hidden">
          {/* 左栏：全新自定义文件夹分类栏 */}
          <FolderSidebar
            accounts={accounts}
            accountRules={accountRules}
            folders={folders}
            threads={threads}
            selectedThreadId={selectedThread?.conversationId || ''}
            accountFilter={accountFilter}
            onSelectAccountFilter={setAccountFilter}
            onSelectThread={(convId) => setSelectedThreadId(convId)}
            onEditAccountRule={(rk) => setEditingRuleRouteKey(rk)}
            onRemoveAccount={(rk) =>
              sendAction('REMOVE_ACCOUNT', { routeKey: rk })
            }
            sendAction={sendAction}
            showToast={showToast}
          />

          {/* 中栏：客户对话流与分类快捷切换 */}
          <main className="flex-1 flex flex-col bg-navy-950 min-w-0">
            {selectedThread ? (
              <>
                <div className="px-5 py-3 bg-navy-900/90 border-b border-slate-800 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2 py-0.5 text-[11px] font-semibold rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                        WhatsApp
                      </span>
                      <span className="text-xs text-slate-300">
                        所属账号：
                        <strong className="text-mint-400">
                          {currentAccount?.displayName ||
                            selectedThread.accountDisplayName}
                        </strong>
                      </span>
                      <span className="text-xs text-slate-500 font-mono">
                        ({selectedThread.routeKey.split(':')[0]})
                      </span>
                      <button
                        onClick={() =>
                          setEditingRuleRouteKey(selectedThread.routeKey)
                        }
                        className="text-xs px-2 py-0.5 rounded-lg bg-mint-400/15 text-mint-400 hover:bg-mint-400/25 flex items-center gap-1 transition"
                      >
                        <Settings className="w-3 h-3" />
                        账号规则
                      </button>
                    </div>

                    <div className="flex items-center gap-2.5 mt-1.5 flex-wrap">
                      <h1 className="text-base font-bold text-white select-text font-mono">
                        {selectedThread.customerPhone || selectedThread.customerName}
                        {selectedThread.customerPhone &&
                          selectedThread.customerName !==
                            selectedThread.customerPhone && (
                            <span className="ml-2 text-sm font-sans font-normal text-slate-300">
                              ({selectedThread.customerName})
                            </span>
                          )}
                      </h1>

                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                        <Globe className="w-3 h-3" />
                        {selectedThread.detectedLang}
                      </span>

                      {/* 当前客户所在文件夹快速移动下拉框 */}
                      <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-navy-950 border border-slate-700 text-xs">
                        <FolderInput className="w-3 h-3 text-mint-400" />
                        <span className="text-slate-400">分类：</span>
                        <select
                          value={selectedThreadFolder?.id || 'folder-default'}
                          onChange={(e) => {
                            sendAction('MOVE_THREADS_TO_FOLDER', {
                              conversationIds: [selectedThread.conversationId],
                              targetFolderId: e.target.value,
                            });
                          }}
                          className="bg-transparent text-white font-semibold focus:outline-none cursor-pointer"
                        >
                          {folders.map((f) => (
                            <option
                              key={f.id}
                              value={f.id}
                              className="bg-navy-900 text-white"
                            >
                              {f.icon} {f.name}
                              {f.category === 'ai_reception' ? ' (AI接待)' : ''}
                            </option>
                          ))}
                        </select>
                      </div>

                      <button
                        onClick={() => {
                          const formatted = selectedThread.messages
                            .map((m) => {
                              const role =
                                m.sender === 'customer'
                                  ? `【客户 ${selectedThread.customerName}】`
                                  : m.sender === 'ai'
                                  ? `【AI (${currentAccountRule?.personaName || 'Helena'})】`
                                  : `【我方 (${currentAccount?.displayName || selectedThread.accountDisplayName})】`;
                              const timeStr = formatMessageTime(m.timestamp);
                              const tr = m.translatedText
                                ? `\n  (${m.translatedText})`
                                : '';
                              return `${role} ${timeStr}\n${m.text}${tr}`;
                            })
                            .join('\n\n');
                          navigator.clipboard.writeText(formatted);
                          showToast('📋 已复制当前客户完整对话记录到剪贴板！');
                        }}
                        className="text-xs px-2.5 py-0.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition"
                      >
                        📋 复制对话
                      </button>
                    </div>
                  </div>

                  {/* 右侧：当前夹子的 AI 接待状态指示 / 三态切换 */}
                  {selectedThreadFolder?.category === 'ai_reception' ? (
                    <div className="flex items-center bg-navy-950 p-1 rounded-xl border border-emerald-500/40 shrink-0">
                      {(
                        [
                          { id: 'auto', label: '🤖 全自动秒回' },
                          { id: 'copilot', label: '✍️ 半自动草稿' },
                          { id: 'paused', label: '⏸️ 暂停 AI' },
                        ] as { id: AutomationMode; label: string }[]
                      ).map((m) => {
                        const active = currentAccountRule?.mode === m.id;
                        return (
                          <button
                            key={m.id}
                            onClick={() => handleSwitchThreadMode(m.id)}
                            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                              active
                                ? 'bg-mint-400 text-navy-950 shadow'
                                : 'text-slate-400 hover:text-white'
                            }`}
                          >
                            {m.label}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-navy-950 border border-slate-800 text-xs text-slate-300 shrink-0">
                      <span>
                        当前位于【{selectedThreadFolder?.name || '普通分类'}】· AI 不参与
                      </span>
                      {folders.find((f) => f.category === 'ai_reception') && (
                        <button
                          onClick={() => {
                            const aiFolder = folders.find(
                              (f) => f.category === 'ai_reception'
                            );
                            if (aiFolder) {
                              sendAction('MOVE_THREADS_TO_FOLDER', {
                                conversationIds: [selectedThread.conversationId],
                                targetFolderId: aiFolder.id,
                              });
                            }
                          }}
                          className="px-2 py-0.5 rounded bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 font-semibold transition"
                        >
                          一键移入 AI 接待
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* 若该客户在 AI 接待夹，但全局未点启动，给出醒目提示 */}
                {selectedThreadFolder?.category === 'ai_reception' &&
                  !systemRunning &&
                  currentAccountRule?.mode === 'auto' && (
                    <div className="bg-amber-500/15 border-b border-amber-500/30 px-5 py-2 flex items-center justify-between text-xs text-amber-200">
                      <span>
                        ⚠️ 该客户处于【{selectedThreadFolder.name}】（AI接待夹），但右上角总开关处于待命状态。点击右侧即可启动自动接待：
                      </span>
                      <button
                        onClick={handleToggleSystemRunning}
                        className="px-3 py-1 rounded-lg bg-amber-400 text-navy-950 font-bold hover:opacity-95"
                      >
                        ▶ 立即启动自动接待
                      </button>
                    </div>
                  )}

                {/* 对话气泡流（切换客户与来信自动平滑滚至最新消息） */}
                <div
                  ref={chatScrollRef}
                  onScroll={(e) => {
                    const el = e.currentTarget;
                    isNearBottomRef.current =
                      el.scrollHeight - el.scrollTop - el.clientHeight < 140;
                  }}
                  className="flex-1 overflow-y-auto px-4 py-4 pb-6 select-text"
                >
                  <div className="max-w-2xl mx-auto w-full space-y-2">
                    {selectedThread.messages.map((msg) => {
                      const isCustomer = msg.sender === 'customer';
                      return (
                        <div
                          key={msg.id}
                          className={`flex flex-col ${
                            isCustomer ? 'items-start' : 'items-end'
                          }`}
                        >
                          <div
                            className={`group relative max-w-[78%] rounded-2xl px-3.5 py-2.5 space-y-1.5 border shadow-sm select-text cursor-text ${
                              isCustomer
                                ? 'bg-navy-900 border-slate-800 text-slate-100 rounded-tl-xs'
                                : 'bg-mint-400/15 border-mint-400/40 text-white rounded-tr-xs'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-3 text-[11px] text-slate-400">
                              <span className="font-medium text-slate-300">
                                {isCustomer
                                  ? `👤 ${selectedThread.customerName}`
                                  : msg.sender === 'ai'
                                  ? `🤖 RelayDesk AI (${
                                      currentAccountRule?.personaName || 'Helena'
                                    })`
                                  : `👩‍💻 ${
                                      currentAccount?.displayName ||
                                      selectedThread.accountDisplayName
                                    }`}
                              </span>
                              <div className="flex items-center gap-1.5">
                                <span className="text-mint-400/80 font-mono text-[10px]">
                                  {formatMessageTime(msg.timestamp)}
                                </span>
                                <button
                                  onClick={() => {
                                    const copyStr = msg.translatedText
                                      ? `${msg.text}\n${msg.translatedText}`
                                      : msg.text;
                                    navigator.clipboard.writeText(copyStr);
                                    showToast('📋 已复制该条消息');
                                  }}
                                  className="opacity-0 group-hover:opacity-100 px-1.5 py-0.5 rounded bg-slate-800/80 hover:bg-slate-700 text-[10px] text-slate-300 transition"
                                >
                                  复制
                                </button>
                              </div>
                            </div>

                            <div className="text-sm leading-relaxed font-medium whitespace-pre-wrap break-words select-text">
                              {msg.text}
                            </div>

                            {msg.translatedText && (
                              <div className="pt-1.5 border-t border-slate-700/50 text-sm text-mint-400/95 flex items-start gap-1.5 leading-relaxed select-text">
                                <Globe className="w-4 h-4 text-mint-400 shrink-0 mt-0.5" />
                                <span className="select-text">
                                  {msg.translatedText}
                                </span>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {learnCandidateText && (
                  <div className="mx-5 mb-2 px-4 py-2.5 rounded-xl bg-indigo-500/15 border border-indigo-500/40 flex items-center justify-between text-xs text-indigo-200">
                    <div className="flex items-center gap-2 truncate pr-3">
                      <BookmarkPlus className="w-4 h-4 text-mint-400 shrink-0" />
                      <span className="truncate">
                        <strong>边用边学：</strong>是否将刚才微调的话术存入【
                        {currentAccount?.displayName ||
                          selectedThread.accountDisplayName}
                        】的独立知识库？
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        onClick={handleSaveToAccountKnowledge}
                        className="px-3 py-1 rounded-lg bg-mint-400 text-navy-950 font-semibold hover:opacity-95"
                      >
                        一键存入
                      </button>
                      <button
                        onClick={() => setLearnCandidateText(null)}
                        className="text-slate-400 hover:text-white px-2"
                      >
                        忽略
                      </button>
                    </div>
                  </div>
                )}

                {/* 底部人工回复输入框 */}
                <div className="p-4 bg-navy-900/90 border-t border-slate-800">
                  <div className="flex items-center justify-between text-xs text-slate-400 mb-2 px-1">
                    <span>
                      发送通道锁定：
                      <strong className="text-mint-400">
                        {currentAccount?.displayName ||
                          selectedThread.accountDisplayName}
                      </strong>{' '}
                      →{' '}
                      <strong>
                        {selectedThread.customerPhone ||
                          selectedThread.customerName}
                      </strong>
                    </span>
                  </div>
                  <div className="flex gap-3">
                    <textarea
                      rows={2}
                      value={composerText}
                      onChange={(e) => setComposerText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          handleSendReply(
                            composerText,
                            undefined,
                            editedFromDraft
                          );
                        }
                      }}
                      placeholder={`直接输入人工回复内容（按 Enter 直接通过 WhatsApp 插件发送给 ${selectedThread.customerName}）...`}
                      className="flex-1 bg-navy-950 border border-slate-700/80 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-mint-400 resize-none"
                    />
                    <button
                      onClick={() =>
                        handleSendReply(
                          composerText,
                          undefined,
                          editedFromDraft
                        )
                      }
                      className="px-6 rounded-xl bg-gradient-to-r from-mint-400 to-cyan-400 text-navy-950 font-bold text-sm flex items-center gap-2 hover:opacity-95 transition shadow-lg shadow-mint-400/15"
                    >
                      <Send className="w-4 h-4" />
                      发送至网页
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
                <div className="max-w-md bg-navy-900/80 border border-slate-800 rounded-2xl p-6 space-y-4">
                  <Bot className="w-10 h-10 text-mint-400 mx-auto" />
                  <h2 className="text-lg font-bold text-white">
                    WhatsApp 客户分类工作台已就绪
                  </h2>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    1. 扫描到的新客户会自动进入左侧【👀 自动收集新客户】夹（AI 不自动打扰）；
                    <br />
                    2. 勾选需要 AI 接待的客户移入【🤖 AI接待】夹，当客户发来消息时 AI 即刻自动接待！
                  </p>
                  <button
                    onClick={handleScanUnreplied}
                    className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-mint-400 to-cyan-400 text-navy-950 font-bold text-xs"
                  >
                    🔍 立即扫描网页未回复客户
                  </button>
                </div>
              </div>
            )}
          </main>

          {/* 右栏：AI 参谋草稿与规则速览 */}
          <aside className="w-80 xl:w-96 bg-navy-900/70 border-l border-slate-800 flex flex-col shrink-0">
            <div className="p-4 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-mint-400" />
                <h2 className="font-bold text-sm text-white">
                  AI 参谋 · 回复草稿与规则
                </h2>
              </div>
              <span
                className={`text-[11px] px-2 py-0.5 rounded-full ${
                  systemRunning
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-slate-800 text-slate-400'
                }`}
              >
                {systemRunning ? '● AI接待已开启' : '○ 待命模式'}
              </span>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
              {selectedThread && selectedThread.drafts.length > 0 ? (
                selectedThread.drafts.map((draft: ReplyDraft) => (
                  <div
                    key={draft.id}
                    className="bg-navy-950 border border-slate-800 hover:border-mint-400/60 rounded-2xl p-4 space-y-3 transition shadow-md"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-mint-400">
                        ✦ {draft.styleLabel}
                      </span>
                      <span className="text-[10px] uppercase px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-mono">
                        语种: {draft.targetLang}
                      </span>
                    </div>

                    <div className="text-sm text-white leading-relaxed font-medium">
                      {draft.text}
                    </div>

                    {draft.translatedText && (
                      <div className="p-2.5 rounded-xl bg-navy-900/90 border border-slate-800/80 text-xs text-slate-300 leading-relaxed">
                        {draft.translatedText}
                      </div>
                    )}

                    <div className="flex items-center gap-2 pt-1">
                      <button
                        onClick={() =>
                          handleSendReply(
                            draft.text,
                            `[采纳 AI 草稿发送]`,
                            false
                          )
                        }
                        className="flex-1 py-2 rounded-xl bg-mint-400 text-navy-950 font-bold text-xs flex items-center justify-center gap-1.5 hover:opacity-95 transition"
                      >
                        <Send className="w-3.5 h-3.5" />
                        一键发送至网页
                      </button>
                      <button
                        onClick={() => {
                          setComposerText(draft.text);
                          setEditedFromDraft(true);
                        }}
                        className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs flex items-center gap-1 transition"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        微调
                      </button>
                    </div>
                  </div>
                ))
              ) : (
                <div className="text-center py-7 px-4 bg-navy-950/50 border border-slate-800/80 rounded-2xl space-y-2">
                  <MessageSquare className="w-6 h-6 text-mint-400 mx-auto opacity-80" />
                  <div className="text-xs font-semibold text-slate-200 leading-relaxed">
                    {selectedThreadFolder?.category === 'ai_reception'
                      ? systemRunning
                        ? '该客户处于【AI接待夹】，收到客户新消息将按拟人延迟秒级回复'
                        : '该客户处于【AI接待夹】，收到新消息会在此生成草稿'
                      : '该客户不在【AI接待夹】内，AI 不会介入打扰（您可随时手动聊天或移入 AI 接待夹）'}
                  </div>
                </div>
              )}

              {currentAccount && currentAccountRule && (
                <div className="mt-4 bg-navy-950/80 border border-slate-800 rounded-2xl p-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                      <Bot className="w-3.5 h-3.5 text-mint-400" />
                      当前账号默认规则摘要
                    </span>
                    <button
                      onClick={() =>
                        setEditingRuleRouteKey(currentAccount.routeKey)
                      }
                      className="text-xs text-mint-400 hover:underline flex items-center gap-1"
                    >
                      <Settings className="w-3 h-3" />
                      改名 / 编辑规则
                    </button>
                  </div>

                  <div className="text-xs text-slate-300 space-y-1.5">
                    <div>
                      <span className="text-slate-400">账号名称：</span>
                      <strong className="text-mint-400">
                        {currentAccount.displayName}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-400">AI 人设：</span>
                      <strong>{currentAccountRule.personaName}</strong>
                    </div>
                    <div>
                      <span className="text-slate-400">拟人延迟：</span>
                      {currentAccountRule.replyDelayMinSec}~
                      {currentAccountRule.replyDelayMaxSec} 秒随机思考
                    </div>
                    {selectedThreadFolder?.category === 'ai_reception' &&
                      selectedThreadFolder.customSystemPrompt && (
                        <div className="p-2 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-[11px] text-emerald-300">
                          ✦ 当前【{selectedThreadFolder.name}】已启用该夹专属话术规则
                        </div>
                      )}
                  </div>
                </div>
              )}
            </div>
          </aside>
        </div>

        {/* 弹窗 0：开机自动发现新版本提醒 */}
        {showUpdatePrompt && updateInfo?.app?.hasUpdate && !showModelHub && (
          <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-navy-900 border border-mint-400/50 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden">
              <div className="px-5 py-4 bg-navy-950/80 border-b border-slate-800 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <span className="w-8 h-8 rounded-xl bg-mint-400/15 border border-mint-400/40 flex items-center justify-center text-base">
                    🚀
                  </span>
                  <div>
                    <h3 className="text-sm font-bold text-white">
                      发现 RelayDesk 新版本 v{updateInfo.app.latestVersion}
                    </h3>
                    <div className="text-xs text-slate-400">
                      当前 v{updateInfo.app.currentVersion} → 最新 v{updateInfo.app.latestVersion}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowUpdatePrompt(false)}
                  className="text-slate-400 hover:text-white text-sm px-2 py-1 rounded-lg hover:bg-slate-800 transition"
                  title="关闭"
                >
                  ✕
                </button>
              </div>

              <div className="p-5 space-y-3.5 text-xs">
                <div className="px-3 py-2 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 font-medium">
                  ✅ 支持原地一键热更新：100% 保留聊天记录、客户档案、话术规则与所有 AI Key
                </div>

                {(() => {
                  const notes = (updateInfo.app.releaseNotes || '')
                    .split(/\r?\n/)
                    .map((line) => line.replace(/^[-*#>\s]+/, '').replace(/\*\*/g, '').trim())
                    .filter((line) => line && !line.startsWith('|') && !line.startsWith('http') && line.length <= 120)
                    .slice(0, 5);
                  return (
                    <div className="bg-navy-950 border border-slate-800 rounded-xl p-3 space-y-1.5 text-slate-200 max-h-40 overflow-y-auto">
                      <div className="text-slate-400 font-semibold">本次更新说明：</div>
                      {notes.length > 0 ? (
                        <ul className="space-y-1 list-disc list-inside leading-relaxed">
                          {notes.map((n, idx) => (
                            <li key={idx}>{n}</li>
                          ))}
                        </ul>
                      ) : (
                        <div className="leading-relaxed text-slate-300">
                          包含最新功能优化与稳定性升级，建议立即更新以获得最佳体验。
                        </div>
                      )}
                    </div>
                  );
                })()}

                <div className="flex items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setShowUpdatePrompt(false);
                      setAutoStartAppUpdate(true);
                      void refreshEnvCheck(false);
                      setShowModelHub(true);
                    }}
                    className="flex-1 py-2.5 rounded-xl bg-mint-400 text-navy-950 font-bold text-sm hover:opacity-95 transition"
                  >
                    🚀 立即一键热更新
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      try {
                        if (updateInfo?.app?.latestVersion) {
                          localStorage.setItem(
                            'relaydesk_dismissed_update_v1',
                            updateInfo.app.latestVersion
                          );
                        }
                      } catch {}
                      setShowUpdatePrompt(false);
                    }}
                    className="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold transition"
                  >
                    本版本稍后提醒
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 弹窗 1：单账号独立规则配置窗口 */}
        {editingRuleRouteKey && accountRules[editingRuleRouteKey] && (
          <AccountRuleModal
            account={
              accounts.find((a) => a.routeKey === editingRuleRouteKey) ||
              accounts[0]
            }
            allAccounts={accounts}
            rule={accountRules[editingRuleRouteKey]}
            allRules={accountRules}
            onSelectAccount={(newKey) => setEditingRuleRouteKey(newKey)}
            onSave={(updatedRule, newDisplayName, applyToAll) => {
              sendAction('SAVE_ACCOUNT_RULE', {
                rule: updatedRule,
                newDisplayName,
                applyToAll: Boolean(applyToAll),
              });
              showToast(
                applyToAll
                  ? `⚡ 已将此套规则一键同步到全部 ${Math.max(1, accounts.length)} 个账号！`
                  : `已保存【${newDisplayName}】的名称与独立聊天规则！`
              );
            }}
            onClose={() => setEditingRuleRouteKey(null)}
          />
        )}

        {/* 弹窗 2：本地 AI 体检 / 模型硬件锁 / 在线热更新 / 两档恢复初始设置 */}
        {showModelHub && (
          <SetupAndUpdateModal
            envInfo={envInfo}
            updateInfo={updateInfo}
            onRefreshEnv={() => refreshEnvCheck(false)}
            onCheckUpdates={() => checkForUpdates(false)}
            autoStartAppUpdate={autoStartAppUpdate}
            onAutoStartConsumed={() => setAutoStartAppUpdate(false)}
            onFactoryReset={(mode) => {
              sendAction('FACTORY_RESET', { mode });
              setSelectedThreadId('');
            }}
            onOpenGateway={() => {
              setShowModelHub(false);
              setShowAiGatewayModal(true);
            }}
            onClose={() => {
              setAutoStartAppUpdate(false);
              setShowModelHub(false);
            }}
          />
        )}

        {/* 弹窗 2.5：AI 模型网关 / 多免费渠道轮询池 / 对外 OpenAI 接口共享 */}
        {showAiGatewayModal && (
          <AiGatewayModal
            localInstalled={Boolean(envInfo?.activeInstalled)}
            localRunning={Boolean(envInfo?.ollama?.running)}
            recommendedLocalModel={envInfo?.hardware?.recommendedModel || ''}
            hardwareTierLabel={envInfo?.hardware?.tierLabel || ''}
            onOpenLocalSetup={() => {
              setShowAiGatewayModal(false);
              void refreshEnvCheck(false);
              setShowModelHub(true);
            }}
            onClose={() => setShowAiGatewayModal(false)}
            onStateChanged={() => void refreshEnvCheck(false)}
            showToast={showToast}
          />
        )}

        {/* 弹窗 3：Google 表格实时进度同步（导入授权文件 → 浏览器授权 → 双 Sheet 置顶写入） */}
        {showGoogleSheetsModal && (
          <GoogleSheetsModal
            syncState={googleSheetsSync}
            onClose={() => setShowGoogleSheetsModal(false)}
            showToast={showToast}
          />
        )}
      </div>
    </div>
  );
};
