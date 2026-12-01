import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  AccountRuleConfig,
  AutomationMode,
  ConnectedAccount,
  ConversationThread,
  CustomerListsConfig,
  PlatformType,
  ReplyDraft,
} from '@relaydesk/shared';
import { AccountRuleModal } from './components/AccountRuleModal';
import { CustomerListModal } from './components/CustomerListModal';
import {
  SetupAndUpdateModal,
  EnvCheckResult,
  UpdateCheckResult,
} from './components/SetupAndUpdateModal';
import {
  Bot,
  Cpu,
  Settings,
  AlertTriangle,
  Sparkles,
  Send,
  Globe,
  CheckCircle2,
  Edit3,
  Layers,
  ShieldAlert,
  MessageSquare,
  BookmarkPlus,
  Filter,
  Play,
  Square,
  Wifi,
  WifiOff,
  Trash2,
  Search,
  RefreshCw,
  Users,
  Star,
  Ban,
} from 'lucide-react';

interface ConnectionStats {
  totalConnectedTabs: number;
  uniqueBrowsers: number;
  waCount: number;
  fbCount: number;
  rawPluginSockets: number;
  appVersion?: string;
  outdatedPlugins?: { browserId: string; version: string }[];
}

const BASE_DESIGN_WIDTH = 1420;

export const App: React.FC = () => {
  const [wsConnected, setWsConnected] = useState<boolean>(false);
  const [systemRunning, setSystemRunning] = useState<boolean>(false);
  const [accounts, setAccounts] = useState<ConnectedAccount[]>([]);
  const [accountRules, setAccountRules] = useState<
    Record<string, AccountRuleConfig>
  >({});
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

  // 筛选器与降噪开关
  const [platformFilter, setPlatformFilter] = useState<'all' | PlatformType>(
    'all'
  );
  const [accountFilter, setAccountFilter] = useState<string>('all');
  const [onlyActionNeeded, setOnlyActionNeeded] = useState<boolean>(false);

  // 独立账号规则弹窗 & 模型中心弹窗 & 客户名单弹窗
  const [editingRuleRouteKey, setEditingRuleRouteKey] = useState<string | null>(
    null
  );
  const [showModelHub, setShowModelHub] = useState<boolean>(false);
  const [showCustomerLists, setShowCustomerLists] = useState<boolean>(false);
  const [customerLists, setCustomerLists] = useState<CustomerListsConfig>({
    closed: [],
    blocked: [],
  });
  const [pluginBannerDismissed, setPluginBannerDismissed] =
    useState<boolean>(false);
  const [winWidth, setWinWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : BASE_DESIGN_WIDTH
  );
  const [envInfo, setEnvInfo] = useState<EnvCheckResult | null>(null);
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null);
  const [activeModel, setActiveModel] = useState<{ id: string; name: string }>({
    id: 'qwen2.5:7b',
    name: 'Qwen2.5:7B (本地主力)',
  });

  useEffect(() => {
    const onResize = () => setWinWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const uiScale =
    winWidth < BASE_DESIGN_WIDTH
      ? Math.max(0.45, winWidth / BASE_DESIGN_WIDTH)
      : 1;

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
          setShowModelHub(true);
        }
      }
    } catch {}
  };

  const checkForUpdates = async (): Promise<UpdateCheckResult | null> => {
    try {
      const res = await fetch('/api/system/check-updates');
      if (res.ok) {
        const data: UpdateCheckResult = await res.json();
        setUpdateInfo(data);
        return data;
      }
    } catch {}
    return null;
  };

  useEffect(() => {
    void refreshEnvCheck(true);
    void checkForUpdates();
  }, []);

  // 输入框与边用边学提示
  const [composerText, setComposerText] = useState<string>('');
  const [editedFromDraft, setEditedFromDraft] = useState<boolean>(false);
  const [learnCandidateText, setLearnCandidateText] = useState<string | null>(
    null
  );
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3500);
  };

  const formatMessageTime = (ts?: number) => {
    if (!ts) return '';
    const d = new Date(ts);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  };

  // 一键扫描网页端所有未读 / 待回复客户
  const handleScanUnreplied = () => {
    setIsScanning(true);
    sendAction('SCAN_UNREPLIED');
    showToast('🔍 正在扫描网页端所有未读消息与当前窗口待回复客户...');
    setTimeout(() => setIsScanning(false), 2500);
  };

  // ==================== 连接本地中枢 WebSocket (端口 5178) ====================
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
              setThreads(p.threads || []);
              if (p.customerLists) {
                setCustomerLists({
                  closed: p.customerLists.closed || [],
                  blocked: p.customerLists.blocked || [],
                });
              }
              if (p.stats) setStats(p.stats);
            }
          } catch (e) {
            console.error('Failed to parse STATE_SYNC', e);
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
    showToast('⚠️ 本地后台服务 (端口 5178) 未连接，请先双击运行【双击启动RelayDesk.bat】');
    return false;
  };

  const filteredThreads = useMemo(() => {
    return threads
      .filter((t) => {
        if (platformFilter !== 'all' && t.platform !== platformFilter)
          return false;
        if (accountFilter !== 'all' && t.routeKey !== accountFilter)
          return false;
        if (
          onlyActionNeeded &&
          t.status !== 'handoff' &&
          t.status !== 'draft_ready'
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const order = { handoff: 0, draft_ready: 1, auto_active: 2, idle: 3 };
        return order[a.status] - order[b.status];
      });
  }, [threads, platformFilter, accountFilter, onlyActionNeeded]);

  const selectedThread = useMemo(() => {
    if (threads.length === 0) return null;
    return (
      threads.find((t) => t.conversationId === selectedThreadId) ||
      filteredThreads[0] ||
      threads[0]
    );
  }, [threads, filteredThreads, selectedThreadId]);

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

  // 全局启动 / 停止按钮
  const handleToggleSystemRunning = () => {
    const nextState = !systemRunning;
    setSystemRunning(nextState);
    sendAction('TOGGLE_SYSTEM_RUNNING', { running: nextState });
    showToast(
      nextState
        ? '🚀 已启动 AI 自动接管！全自动模式账号收到新消息将自动回复网页'
        : '⏹ 已停止 AI 自动回复（新消息仅在工作台生成草稿，不自动外发）'
    );
  };

  // 发送消息（从草稿一键采纳，或手动编辑后发送 -> 真实通过插件发往网页！）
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

  // 边用边学：把人工微调过的话术一键存回该账号独立知识库
  const handleSaveToAccountKnowledge = () => {
    if (!learnCandidateText || !selectedThread) return;
    sendAction('APPEND_KNOWLEDGE', {
      routeKey: selectedThread.routeKey,
      snippet: learnCandidateText,
    });
    setLearnCandidateText(null);
    showToast(`已写入【${selectedThread.accountDisplayName}】的独立知识库！`);
  };

  // 切换单账号的托管模式
  const handleSwitchThreadMode = (mode: AutomationMode) => {
    const targetKey = selectedThread?.routeKey || currentAccount?.routeKey;
    if (!targetKey) return;
    sendAction('SWITCH_ACCOUNT_MODE', { routeKey: targetKey, mode });
    showToast(
      `已将该账号模式切换为：${
        mode === 'auto'
          ? '🤖 全自动托管'
          : mode === 'copilot'
          ? '✍️ 半自动草稿'
          : '⏸️ 暂停 AI'
      }`
    );
  };

  const getPlatformBadge = (platform: PlatformType) => {
    if (platform === 'whatsapp') {
      return (
        <span className="px-2 py-0.5 text-[11px] font-semibold rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 whitespace-nowrap shrink-0">
          WA 网页端
        </span>
      );
    }
    if (platform === 'fb_page') {
      return (
        <span className="px-2 py-0.5 text-[11px] font-semibold rounded bg-blue-500/20 text-blue-300 border border-blue-500/30 whitespace-nowrap shrink-0">
          FB 主页
        </span>
      );
    }
    return (
      <span className="px-2 py-0.5 text-[11px] font-semibold rounded bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 whitespace-nowrap shrink-0">
        FB 个人号
      </span>
    );
  };

  const totalListCount =
    (customerLists.closed?.length || 0) + (customerLists.blocked?.length || 0);

  const getThreadBestIdentifier = (t: ConversationThread) => {
    const widUser = (t.chatWid || '').split('@')[0].replace(/\D/g, '');
    if (widUser.length >= 7) return `+${widUser}`;
    return t.customerName;
  };

  return (
    <div className="w-screen h-screen overflow-hidden bg-navy-950">
    <div
      style={
        uiScale < 1
          ? {
              width: `${100 / uiScale}vw`,
              height: `${100 / uiScale}vh`,
              transform: `scale(${uiScale})`,
              transformOrigin: 'top left',
            }
          : { width: '100vw', height: '100vh' }
      }
      className="flex flex-col bg-navy-950 text-slate-100 overflow-hidden"
    >
      {/* 顶部：真实健康状态栏 + 全局【启动 / 停止】主按钮 */}
      <header className="h-15 py-2 bg-navy-900 border-b border-slate-800 px-4 flex items-center justify-between gap-2.5 shrink-0 whitespace-nowrap">
        <div className="flex items-center gap-3">
          <img
            src="/icon.png"
            alt="RelayDesk Logo"
            className="w-9 h-9 rounded-xl shadow-lg shadow-mint-400/20 object-cover"
          />
          <div>
            <div className="flex items-center gap-2">
              <span className="font-extrabold text-base tracking-tight text-white">
                RelayDesk
              </span>
              <span className="text-[11px] px-1.5 py-0.5 rounded bg-slate-800 text-mint-400 font-mono border border-slate-700">
                v{envInfo?.appVersion || '0.7.0'}
              </span>
              <span
                className={`text-[11px] px-2 py-0.5 rounded-full border font-medium flex items-center gap-1 ${
                  wsConnected
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                    : 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                }`}
              >
                {wsConnected ? (
                  <>
                    <Wifi className="w-3 h-3" /> 中枢网关已就绪
                  </>
                ) : (
                  <>
                    <WifiOff className="w-3 h-3" /> 后台未连接
                  </>
                )}
              </span>
            </div>
            <div className="text-[11px] text-slate-400">
              本地隐私 AI 多账号矩阵指挥中心
            </div>
          </div>
        </div>

        {/* 真实连接计数状态灯（绝不虚报） */}
        <div className="flex items-center gap-2.5">
          <button
            onClick={() => setShowModelHub(true)}
            className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-navy-950 border border-slate-800 hover:border-mint-400/60 transition text-xs"
            title="点击管理本地模型与显卡加速"
          >
            <span className="w-2 h-2 rounded-full bg-emerald-400" />
            <Cpu className="w-3.5 h-3.5 text-mint-400" />
            <span className="text-slate-300">模型：</span>
            <strong className="text-white">{activeModel.name}</strong>
            {(envInfo?.needsSetup || updateInfo?.app?.hasUpdate || updateInfo?.ollama?.hasUpdate) && (
              <span className="ml-1 px-1.5 py-0.5 rounded bg-amber-400 text-navy-950 font-bold text-[10px] animate-pulse">
                {envInfo?.needsSetup ? '需初始化' : '有新版'}
              </span>
            )}
          </button>

          <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-navy-950 border border-slate-800 text-xs">
            <span
              className={`w-2 h-2 rounded-full ${
                stats.rawPluginSockets > 0 ? 'bg-emerald-400 animate-pulse' : 'bg-slate-600'
              }`}
            />
            <span className="text-slate-300">已连插件浏览器：</span>
            <strong
              className={
                stats.rawPluginSockets > 0 ? 'text-mint-400' : 'text-slate-400'
              }
            >
              {stats.rawPluginSockets} 个
            </strong>
          </div>

          <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-navy-950 border border-slate-800 text-xs">
            <span
              className={`w-2 h-2 rounded-full ${
                stats.waCount > 0 ? 'bg-emerald-400' : 'bg-slate-600'
              }`}
            />
            <span className="text-slate-300">WhatsApp 网页：</span>
            <strong
              className={
                stats.waCount > 0 ? 'text-emerald-300' : 'text-slate-500'
              }
            >
              {stats.waCount} 个在线
            </strong>
          </div>

          <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-navy-950 border border-slate-800 text-xs">
            <span
              className={`w-2 h-2 rounded-full ${
                stats.fbCount > 0 ? 'bg-blue-400' : 'bg-slate-600'
              }`}
            />
            <span className="text-slate-300">FB 个人/主页：</span>
            <strong
              className={stats.fbCount > 0 ? 'text-blue-300' : 'text-slate-500'}
            >
              {stats.fbCount} 个在线
            </strong>
          </div>
        </div>

        {/* 右侧：名单管理 + 全局【启动 / 停止】主控按钮 + 【扫描待回复客户】按钮 */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowCustomerLists(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-navy-950 border border-slate-700 text-slate-200 hover:border-mint-400/60 hover:text-mint-300 transition"
            title="一键打开已成交客户名单与不接待黑名单管理窗口"
          >
            <Users className="w-3.5 h-3.5 text-mint-400" />
            名单管理
            {totalListCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-mint-400/20 text-mint-300 text-[10px] font-mono">
                {totalListCount}
              </span>
            )}
          </button>

          <button
            onClick={handleToggleSystemRunning}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition shadow-lg ${
              systemRunning
                ? 'bg-rose-500 hover:bg-rose-600 text-white shadow-rose-500/20'
                : 'bg-gradient-to-r from-emerald-400 to-mint-400 text-navy-950 hover:opacity-95 shadow-mint-400/20'
            }`}
          >
            {systemRunning ? (
              <>
                <Square className="w-3.5 h-3.5 fill-white" />
                ⏹ 运行中 (点击停止)
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5 fill-navy-950" />
                ▶ 启动 AI 自动回复
              </>
            )}
          </button>

          <button
            onClick={handleScanUnreplied}
            disabled={isScanning}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-mint-400/15 border border-mint-400/50 text-mint-400 hover:bg-mint-400 hover:text-navy-950 transition shadow-md"
            title="立即扫描 WhatsApp / FB 网页上软件开启前收到的未读消息与当前待回复客户"
          >
            {isScanning ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Search className="w-3.5 h-3.5" />
            )}
            {isScanning ? '正在扫描网页...' : '🔍 扫描待回复客户'}
          </button>

          {threads.length > 0 && (
            <button
              onClick={() => {
                sendAction('CLEAR_THREADS');
                showToast('已清空历史会话列表，可点击【🔍 扫描待回复客户】重新抓取');
              }}
              className="p-2 rounded-xl bg-navy-950 border border-slate-800 text-slate-400 hover:text-rose-400 hover:border-rose-500/40 transition"
              title="清空当前列表中的旧测试记录"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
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
                检测到浏览器插件仍为旧版（v{stats.outdatedPlugins[0].version}，当前主软件为 v{envInfo?.appVersion || '0.7.0'}）。本地插件文件夹已同步更新，请在浏览器打开{' '}
                <code className="px-1.5 py-0.5 rounded bg-navy-950 text-mint-300 font-mono">
                  chrome://extensions/
                </code>{' '}
                点击 RelayDesk 插件右下角的 <strong>「↻ 刷新图标」</strong> 即可一键生效！
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={() => {
                  navigator.clipboard.writeText('chrome://extensions/');
                  showToast('📋 已复制 chrome://extensions/ ，粘贴到浏览器地址栏回车点 ↻ 即可');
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
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-xl bg-emerald-500 text-navy-950 font-semibold text-xs shadow-xl flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          {toastMsg}
        </div>
      )}

      {/* 主体三栏式指挥中心 */}
      <div className="flex-1 flex overflow-hidden">
        {/* 左栏：真实连接的浏览器账号列表 + 会话队列 */}
        <aside className="w-80 xl:w-96 bg-navy-900/70 border-r border-slate-800 flex flex-col shrink-0">
          {/* 模块 1：已连接的浏览器账号矩阵 */}
          <div className="p-3.5 border-b border-slate-800 bg-navy-900/90">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-mint-400" />
                已连接账号列表 ({accounts.length})
              </span>
              {accounts.length > 0 && (
                <button
                  onClick={() => setAccountFilter('all')}
                  className={`text-[11px] px-2 py-0.5 rounded ${
                    accountFilter === 'all'
                      ? 'bg-mint-400/20 text-mint-400'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  全部显示
                </button>
              )}
            </div>

            {accounts.length === 0 ? (
              <div className="p-3.5 rounded-xl bg-navy-950/80 border border-dashed border-slate-700 text-xs text-slate-400 space-y-1.5">
                <div className="text-slate-200 font-semibold">
                  等待浏览器网页接入...
                </div>
                <p className="leading-relaxed text-[11px]">
                  请在已安装插件的浏览器中打开{' '}
                  <strong className="text-emerald-300">web.whatsapp.com</strong>{' '}
                  或 <strong className="text-blue-300">messenger.com</strong>
                  ，或点击浏览器右上角插件图标点【立即报到】。
                </p>
              </div>
            ) : (
              <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                {accounts.map((acc) => {
                  const accRule = accountRules[acc.routeKey];
                  const isFiltered = accountFilter === acc.routeKey;
                  return (
                    <div
                      key={acc.routeKey}
                      className={`px-2.5 py-2 rounded-xl border text-xs flex items-center justify-between gap-2 transition ${
                        isFiltered
                          ? 'bg-mint-400/10 border-mint-400/60'
                          : 'bg-navy-950/70 border-slate-800/90 hover:border-slate-700'
                      }`}
                    >
                      <button
                        onClick={() =>
                          setAccountFilter(isFiltered ? 'all' : acc.routeKey)
                        }
                        className="flex items-center gap-2 text-left truncate flex-1"
                      >
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            acc.online ? 'bg-emerald-400' : 'bg-slate-600'
                          }`}
                          title={acc.online ? '网页在线' : '网页已关闭/离线'}
                        />
                        {acc.avatarUrl ? (
                          <img
                            src={acc.avatarUrl}
                            alt={acc.displayName}
                            className="w-7 h-7 rounded-full object-cover border border-mint-400/50 shrink-0"
                          />
                        ) : (
                          getPlatformBadge(acc.platform)
                        )}
                        <div className="truncate">
                          <div className="font-semibold text-slate-100 truncate flex items-center gap-1.5">
                            {acc.avatarUrl && getPlatformBadge(acc.platform)}
                            <span className="truncate">{acc.displayName}</span>
                          </div>
                          <div className="text-[10px] text-slate-400 font-mono truncate">
                            {acc.browserId} ·{' '}
                            {accRule?.mode === 'auto'
                              ? '🤖全自动'
                              : accRule?.mode === 'copilot'
                              ? '✍️半自动'
                              : '⏸️暂停'}
                          </div>
                        </div>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => setEditingRuleRouteKey(acc.routeKey)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-mint-400 hover:text-navy-950 text-slate-200 font-medium transition text-[11px]"
                          title="改名及配置该账号专属的独立规则"
                        >
                          <Settings className="w-3 h-3" />
                          规则/改名
                        </button>
                        <button
                          onClick={() =>
                            sendAction('REMOVE_ACCOUNT', {
                              routeKey: acc.routeKey,
                            })
                          }
                          className="p-1 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-slate-800 transition"
                          title="移除此账号记录"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* 模块 2：智能优先级会话队列筛选栏 */}
          <div className="px-3.5 py-2.5 border-b border-slate-800 flex items-center justify-between gap-2 bg-navy-950/40">
            <div className="flex items-center gap-1">
              {(
                [
                  { id: 'all', label: '全部' },
                  { id: 'whatsapp', label: 'WA' },
                  { id: 'fb_page', label: 'FB主页' },
                  { id: 'fb_personal', label: 'FB个人' },
                ] as { id: 'all' | PlatformType; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setPlatformFilter(tab.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium transition ${
                    platformFilter === tab.id
                      ? 'bg-mint-400 text-navy-950 font-semibold'
                      : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              onClick={() => setOnlyActionNeeded(!onlyActionNeeded)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] border transition ${
                onlyActionNeeded
                  ? 'bg-amber-500/20 border-amber-500/50 text-amber-300'
                  : 'bg-navy-900 border-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              <Filter className="w-3 h-3" />
              只看需介入
            </button>
          </div>

          {/* 会话卡片队列 */}
          <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
            {filteredThreads.length === 0 ? (
              <div className="text-center py-12 px-4 text-xs text-slate-500 space-y-2">
                <MessageSquare className="w-6 h-6 mx-auto text-slate-600" />
                <div>暂无收到客户消息</div>
                <div>
                  当网页端收到新消息（或点击右上角“测试来消息”）时会自动出现在这里
                </div>
              </div>
            ) : (
              filteredThreads.map((thread) => {
                const isSelected =
                  selectedThread &&
                  thread.conversationId === selectedThread.conversationId;
                const lastMsg = thread.messages[thread.messages.length - 1];

                return (
                  <div
                    key={thread.conversationId}
                    onClick={() => setSelectedThreadId(thread.conversationId)}
                    className={`p-3 rounded-xl border cursor-pointer transition ${
                      isSelected
                        ? 'bg-navy-800 border-mint-400 shadow-lg shadow-mint-400/5'
                        : thread.status === 'handoff'
                        ? 'bg-rose-950/25 border-rose-500/40 hover:border-rose-500/70'
                        : 'bg-navy-950/70 border-slate-800/90 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <div className="flex items-center gap-1.5">
                        {thread.status === 'handoff' && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500 text-white flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3" />
                            🚨 待人工兜底
                          </span>
                        )}
                        {thread.status === 'draft_ready' && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-400 text-navy-950">
                            ✍️ 待发草稿 ({thread.drafts.length})
                          </span>
                        )}
                        {thread.status === 'auto_active' && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                            🤖 AI 托管中
                          </span>
                        )}
                        {getPlatformBadge(thread.platform)}
                      </div>
                      <span className="text-[11px] text-slate-400">
                        {thread.detectedLang.split(' ')[0]}
                      </span>
                    </div>

                    <div className="flex items-center justify-between">
                      <div className="font-bold text-sm text-white">
                        {thread.customerName}
                      </div>
                      <div className="text-[11px] text-mint-400/90 truncate max-w-[160px]">
                        @{thread.accountDisplayName}
                      </div>
                    </div>

                    {lastMsg && (
                      <div className="mt-2 text-xs space-y-1">
                        <div className="text-slate-200 line-clamp-1">
                          {lastMsg.text}
                        </div>
                        {lastMsg.translatedText && (
                          <div className="text-slate-400 text-[11px] line-clamp-1">
                            {lastMsg.translatedText}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </aside>

        {/* 中栏：大表头（实时同步改名） + 对话流 */}
        <main className="flex-1 flex flex-col bg-navy-950">
          {selectedThread ? (
            <>
              {/* 防串号高亮顶栏（大表头名称实时同步） */}
              <div className="px-6 py-3.5 bg-navy-900/90 border-b border-slate-800 flex items-center justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    {getPlatformBadge(selectedThread.platform)}
                    <span className="text-xs text-slate-300">
                      当前所属账号：
                      <strong className="text-mint-400 text-sm">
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
                      className="text-xs px-2.5 py-0.5 rounded-lg bg-mint-400/15 text-mint-400 hover:bg-mint-400/25 flex items-center gap-1 ml-1 transition"
                    >
                      <Settings className="w-3 h-3" />
                      修改账号名称与规则
                    </button>
                  </div>
                  <div className="flex items-center gap-3 mt-1.5">
                    <h1 className="text-lg font-bold text-white select-text">
                      聊天客户：{selectedThread.customerName}
                    </h1>
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                      <Globe className="w-3 h-3" />
                      识别语种：{selectedThread.detectedLang}
                    </span>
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
                            const tr = m.translatedText ? `\n  (${m.translatedText})` : '';
                            return `${role} ${timeStr}\n${m.text}${tr}`;
                          })
                          .join('\n\n');
                        navigator.clipboard.writeText(formatted);
                        setToastMsg('📋 已复制当前客户完整对话记录到剪贴板！');
                      }}
                      className="text-xs px-2.5 py-0.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition"
                      title="一键复制整个聊天记录"
                    >
                      📋 复制对话记录
                    </button>
                    <button
                      onClick={() => {
                        const identifier = getThreadBestIdentifier(selectedThread);
                        sendAction('ADD_TO_CUSTOMER_LIST', {
                          listType: 'closed',
                          identifier,
                          conversationId: selectedThread.conversationId,
                        });
                        showToast(
                          `⭐ 已将【${identifier}】加入已成交名单，AI 将不再自动回复该客户`
                        );
                      }}
                      className="text-xs px-2.5 py-0.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 flex items-center gap-1 transition"
                      title="将该客户加入【已成交/老客户】名单，暂停 AI 自动回复，改为人工跟进"
                    >
                      <Star className="w-3 h-3" />
                      设为已成交
                    </button>
                    <button
                      onClick={() => {
                        const identifier = getThreadBestIdentifier(selectedThread);
                        sendAction('ADD_TO_CUSTOMER_LIST', {
                          listType: 'blocked',
                          identifier,
                          conversationId: selectedThread.conversationId,
                        });
                        showToast(
                          `🚫 已将【${identifier}】加入不接待名单，后续来信将自动静默忽略`
                        );
                      }}
                      className="text-xs px-2.5 py-0.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 flex items-center gap-1 transition"
                      title="将该人员加入【不接待/骂人/凑热闹】黑名单，后续消息直接忽略不回复"
                    >
                      <Ban className="w-3 h-3" />
                      设为不接待
                    </button>
                  </div>
                </div>

                {/* 该账号的三态切换按钮 */}
                <div className="flex items-center bg-navy-950 p-1 rounded-xl border border-slate-800">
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
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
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
              </div>

              {/* 若全局未启动且当前账号设为全自动，提示点启动按钮 */}
              {!systemRunning && currentAccountRule?.mode === 'auto' && (
                <div className="bg-amber-500/15 border-b border-amber-500/30 px-6 py-2 flex items-center justify-between text-xs text-amber-200">
                  <span>
                    ⚠️ 当前账号已设为【全自动秒回】，但右上角全局总开关处于停止状态。点击右侧按钮即可开始自动回复网页消息：
                  </span>
                  <button
                    onClick={handleToggleSystemRunning}
                    className="px-3 py-1 rounded-lg bg-amber-400 text-navy-950 font-bold hover:opacity-95"
                  >
                    ▶ 立即启动自动回复
                  </button>
                </div>
              )}

              {/* 若触发红线熔断，顶部展示醒目告警条 */}
              {selectedThread.status === 'handoff' &&
                selectedThread.handoffReason && (
                  <div className="bg-rose-500/15 border-b border-rose-500/40 px-6 py-2.5 flex items-center justify-between text-xs text-rose-200">
                    <div className="flex items-center gap-2">
                      <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0" />
                      <span>
                        <strong>已触发自动兜底保护：</strong>
                        {selectedThread.handoffReason}
                      </span>
                    </div>
                  </div>
                )}

              {/* 消息流（真实聊天框紧凑交错布局 + 支持鼠标自由划词复制） */}
              <div className="flex-1 overflow-y-auto px-4 py-4 select-text">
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
                          {/* 气泡内紧凑头：角色 + 时间 + 单条复制 */}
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
                                  setToastMsg('📋 已复制该条消息');
                                }}
                                className="opacity-0 group-hover:opacity-100 px-1.5 py-0.5 rounded bg-slate-800/80 hover:bg-slate-700 text-[10px] text-slate-300 transition"
                                title="复制此条消息"
                              >
                                复制
                              </button>
                            </div>
                          </div>

                          {/* 原文 */}
                          <div className="text-sm leading-snug font-medium whitespace-pre-wrap break-words select-text">
                            {msg.text}
                          </div>

                          {/* 原文正下方直接跟该句话的中文翻译 */}
                          {msg.translatedText && (
                            <div className="pt-1.5 border-t border-slate-700/50 text-xs text-mint-400/95 flex items-start gap-1.5 leading-snug select-text">
                              <Globe className="w-3.5 h-3.5 text-mint-400 shrink-0 mt-0.5" />
                              <span className="select-text">{msg.translatedText}</span>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* 边用边学轻提示条 */}
              {learnCandidateText && (
                <div className="mx-6 mb-2 px-4 py-2.5 rounded-xl bg-indigo-500/15 border border-indigo-500/40 flex items-center justify-between text-xs text-indigo-200">
                  <div className="flex items-center gap-2 truncate pr-3">
                    <BookmarkPlus className="w-4 h-4 text-mint-400 shrink-0" />
                    <span className="truncate">
                      <strong>边用边学：</strong>
                      是否将刚才微调的话术存入【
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

              {/* 底部发送框 */}
              <div className="p-4 bg-navy-900/90 border-t border-slate-800">
                <div className="flex items-center justify-between text-xs text-slate-400 mb-2 px-1">
                  <span>
                    发送通道锁定：
                    <strong className="text-mint-400">
                      {currentAccount?.displayName ||
                        selectedThread.accountDisplayName}
                    </strong>{' '}
                    → <strong>{selectedThread.customerName}</strong>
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
                    placeholder={`直接输入回复内容（按 Enter 直接通过浏览器插件发送给 ${selectedThread.customerName}）...`}
                    className="flex-1 bg-navy-950 border border-slate-700/80 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-mint-400 resize-none"
                  />
                  <button
                    onClick={() =>
                      handleSendReply(composerText, undefined, editedFromDraft)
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
            /* 当还没有选中会话时，同样展示当前连接账号的大表头与规则快捷入口 */
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
              <div className="max-w-md bg-navy-900/80 border border-slate-800 rounded-2xl p-6 space-y-4">
                <Bot className="w-10 h-10 text-mint-400 mx-auto" />
                {currentAccount ? (
                  <>
                    <div className="text-xs text-mint-400 font-semibold">
                      当前在线账号已就绪
                    </div>
                    <h2 className="text-xl font-bold text-white">
                      {currentAccount.displayName}
                    </h2>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      浏览器标识：{currentAccount.browserId} · 当前模式：
                      <strong className="text-white">
                        {currentAccountRule?.mode === 'auto'
                          ? '🤖 全自动秒回'
                          : currentAccountRule?.mode === 'copilot'
                          ? '✍️ 半自动草稿'
                          : '⏸️ 暂停'}
                      </strong>
                    </p>
                    <div className="flex items-center justify-center gap-3 pt-2">
                      <button
                        onClick={() =>
                          setEditingRuleRouteKey(currentAccount.routeKey)
                        }
                        className="px-4 py-2 rounded-xl bg-mint-400 text-navy-950 font-bold text-xs flex items-center gap-1.5"
                      >
                        <Settings className="w-3.5 h-3.5" />
                        修改账号名称与聊天规则
                      </button>
                      <button
                        onClick={handleScanUnreplied}
                        className="px-4 py-2 rounded-xl bg-slate-800 text-mint-400 border border-mint-400/40 font-semibold text-xs hover:bg-slate-700"
                      >
                        🔍 扫描网页待回复客户
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <h2 className="text-lg font-bold text-white">
                      等待浏览器插件接入或扫描网页
                    </h2>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      1. 在 Chrome/Edge 安装插件后打开 WhatsApp Web 或 Facebook
                      聊天页；
                      <br />
                      2. 点击下方按钮可立即扫描软件开启前网页上已有的未回复客户消息。
                    </p>
                    <button
                      onClick={handleScanUnreplied}
                      className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-mint-400 to-cyan-400 text-navy-950 font-bold text-xs"
                    >
                      🔍 立即扫描网页待回复客户
                    </button>
                  </>
                )}
              </div>
            </div>
          )}
        </main>

        {/* 右栏：AI 参谋草稿卡片区 & 当前账号独立规则速览 */}
        <aside className="w-80 xl:w-96 bg-navy-900/70 border-l border-slate-800 flex flex-col shrink-0">
          <div className="p-4 border-b border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-mint-400" />
              <h2 className="font-bold text-sm text-white">
                AI 参谋 · 同语种草稿建议
              </h2>
            </div>
            <span
              className={`text-[11px] px-2 py-0.5 rounded-full ${
                systemRunning
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'bg-slate-800 text-slate-400'
              }`}
            >
              {systemRunning ? '● 自动引擎运行中' : '○ 待机草稿模式'}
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
              <div className="text-center py-8 px-4 bg-navy-950/50 border border-slate-800/80 rounded-2xl space-y-2">
                <MessageSquare className="w-6 h-6 text-mint-400 mx-auto opacity-80" />
                <div className="text-xs font-semibold text-slate-200">
                  {systemRunning && currentAccountRule?.mode === 'auto'
                    ? '当前账号处于【全自动运行中】，新消息将直接按延迟回复网页'
                    : '等待客户新消息生成草稿'}
                </div>
              </div>
            )}

            {/* 当前账号生效的独立规则速览卡片 */}
            {currentAccount && currentAccountRule && (
              <div className="mt-4 bg-navy-950/80 border border-slate-800 rounded-2xl p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                    <Bot className="w-3.5 h-3.5 text-mint-400" />
                    当前账号规则摘要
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
                  <div className="line-clamp-3 text-slate-400 bg-navy-900 p-2 rounded-lg font-mono text-[11px]">
                    {currentAccountRule.knowledgeBaseText}
                  </div>
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* 弹窗 1：单账号独立规则配置窗口（含改名同步大表头） */}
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

      {/* 弹窗 2：首次启动体检 / 一键安装本地 AI / 自动更新中心 */}
      {showModelHub && (
        <SetupAndUpdateModal
          envInfo={envInfo}
          updateInfo={updateInfo}
          onRefreshEnv={() => refreshEnvCheck(false)}
          onCheckUpdates={checkForUpdates}
          onClose={() => setShowModelHub(false)}
        />
      )}

      {/* 弹窗 3：一键客户分流名单（已成交老客户 / 不接待黑名单） */}
      {showCustomerLists && (
        <CustomerListModal
          customerLists={customerLists}
          onSave={(lists) => {
            sendAction('SAVE_CUSTOMER_LISTS', lists);
            showToast(
              `✅ 名单已保存：已成交 ${lists.closed.length} 人 · 不接待 ${lists.blocked.length} 人`
            );
          }}
          onClose={() => setShowCustomerLists(false)}
        />
      )}
    </div>
    </div>
  );
};
