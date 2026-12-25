import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Cpu,
  Download,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  HardDrive,
  ShieldCheck,
  Sparkles,
  FolderOpen,
  Lock,
} from 'lucide-react';

export interface ModelCatalogItem {
  id: string;
  label: string;
  sizeGB: number;
  minVramGB?: number;
  minRamGB?: number;
  hint: string;
  status: 'ok' | 'warn' | 'locked';
  reason?: string;
}

export interface EnvCheckResult {
  appVersion: string;
  hardware: {
    platform: string;
    arch: string;
    ramGB: number;
    cpuModel: string;
    cpuCores: number;
    gpuName: string;
    vramGB: number;
    gpuVendor: string;
    recommendedModel: string;
    tierLabel: string;
    recommendReason: string;
    modelCatalog?: ModelCatalogItem[];
  };
  ollama: {
    installed: boolean;
    ollamaBin: string;
    localVersion: string;
    running: boolean;
    installedModels: { name: string; sizeGB: string; modifiedAt: string }[];
    offlineModelsDir: string;
  };
  activeModel: { id: string; name: string };
  activeInstalled: boolean;
  aiRoutingMode?: 'gateway_first' | 'local_only' | 'local_first' | 'gateway_only';
  gatewaySummary?: {
    enabled: boolean;
    listening: boolean;
    activePort: number;
    portShifted: boolean;
    allowLan: boolean;
    baseUrl: string;
    readyChannels: number;
    cloudReadyChannels: number;
    totalChannels: number;
    aiRoutingMode: string;
    p1ExhaustedWarning?: boolean;
    slowDegradedWarning?: boolean;
    degradedReason?: string;
    recentAvgLatencyMs?: number;
  };
  needsSetup: boolean;
  setupState: SetupTaskState;
  updateManifestUrl: string;
}

export interface SetupTaskState {
  status: string;
  stepLabel: string;
  percent: number;
  detail: string;
  targetModel: string;
  error: string;
}

export interface UpdateCheckResult {
  checkedAt: number;
  app: {
    currentVersion: string;
    latestVersion: string;
    hasUpdate: boolean;
    downloadUrl: string;
    updateZipUrl?: string;
    releaseNotes: string;
    checkError?: string;
    manifestUrl: string;
  };
  ollama: {
    localVersion: string;
    latestVersion: string;
    hasUpdate: boolean;
    releaseUrl: string;
  };
}

interface Props {
  envInfo: EnvCheckResult | null;
  updateInfo: UpdateCheckResult | null;
  onRefreshEnv: () => Promise<void>;
  onCheckUpdates: () => Promise<UpdateCheckResult | null>;
  onFactoryReset?: (mode: 'keep_rules' | 'full_wipe') => void;
  onOpenGateway?: () => void;
  autoStartAppUpdate?: boolean;
  onAutoStartConsumed?: () => void;
  onClose: () => void;
}

const FALLBACK_MODELS: ModelCatalogItem[] = [
  {
    id: 'qwen2.5:32b',
    label: 'Qwen2.5-32B（旗舰天花板）',
    sizeGB: 19.0,
    hint: '适合 24GB+ 旗舰独显 / 32GB+ 苹果芯片，最聪明',
    status: 'locked',
    reason: '正在检测本机显存配置...',
  },
  {
    id: 'qwen2.5:14b',
    label: 'Qwen2.5-14B（高智商进阶）',
    sizeGB: 9.0,
    hint: '适合 12GB+ 独立显卡，复杂长规则理解更精准',
    status: 'locked',
    reason: '正在检测本机显存配置...',
  },
  {
    id: 'gemma2:9b',
    label: 'Gemma2-9B（葡/西/法语更地道）',
    sizeGB: 5.8,
    hint: '适合 8~12GB 独立显卡，拉丁语系表达自然',
    status: 'ok',
  },
  {
    id: 'qwen2.5:7b',
    label: 'Qwen2.5-7B（主力旗舰）',
    sizeGB: 4.7,
    hint: '适合 8GB+ 独立显卡 / 16GB+ 苹果 M 芯片，效果最稳',
    status: 'ok',
  },
  {
    id: 'qwen2.5:3b',
    label: 'Qwen2.5-3B（轻薄独显）',
    sizeGB: 1.9,
    hint: '适合 4~6GB 入门独显，兼顾速度与流程精准度',
    status: 'ok',
  },
  {
    id: 'qwen2.5:1.5b',
    label: 'Qwen2.5-1.5B（极速轻量）',
    sizeGB: 1.0,
    hint: '适合无独显普通办公本，纯 CPU 也能跑得动',
    status: 'ok',
  },
];

export const SetupAndUpdateModal: React.FC<Props> = ({
  envInfo,
  updateInfo,
  onRefreshEnv,
  onCheckUpdates,
  onFactoryReset,
  onOpenGateway,
  autoStartAppUpdate,
  onAutoStartConsumed,
  onClose,
}) => {
  const [setupState, setSetupState] = useState<SetupTaskState>(
    envInfo?.setupState || {
      status: 'idle',
      stepLabel: '',
      percent: 0,
      detail: '',
      targetModel: '',
      error: '',
    }
  );
  const [selectedModel, setSelectedModel] = useState<string>(
    envInfo?.hardware?.recommendedModel || 'qwen2.5:7b'
  );
  const [actionMsg, setActionMsg] = useState<string>('');
  const [checkingUpdate, setCheckingUpdate] = useState<boolean>(false);
  const [resetMode, setResetMode] = useState<'keep_rules' | 'full_wipe'>('keep_rules');
  const [confirmingReset, setConfirmingReset] = useState<boolean>(false);
  const [installStallNotice, setInstallStallNotice] = useState<boolean>(false);
  const installingSinceRef = useRef<number>(0);
  const autoStartTriggeredRef = useRef<boolean>(false);
  const progressBoxRef = useRef<HTMLDivElement | null>(null);

  const sortedCatalog = useMemo(() => {
    const raw =
      envInfo?.hardware?.modelCatalog && envInfo.hardware.modelCatalog.length > 0
        ? [...envInfo.hardware.modelCatalog]
        : [...FALLBACK_MODELS];
    const recId = envInfo?.hardware?.recommendedModel || '';
    const statusWeight = (m: ModelCatalogItem) => {
      if (m.id === recId && m.status !== 'locked') return 0;
      if (m.status === 'ok') return 1;
      if (m.status === 'warn') return 2;
      return 3;
    };
    return raw.sort(
      (a, b) => statusWeight(a) - statusWeight(b) || b.sizeGB - a.sizeGB
    );
  }, [envInfo]);

  useEffect(() => {
    if (envInfo?.hardware?.recommendedModel && !envInfo.activeInstalled) {
      setSelectedModel(envInfo.hardware.recommendedModel);
    } else if (envInfo?.activeModel?.id) {
      const currentEntry = sortedCatalog.find(
        (c) => c.id === envInfo.activeModel.id
      );
      if (!currentEntry || currentEntry.status !== 'locked') {
        setSelectedModel(envInfo.activeModel.id);
      } else if (envInfo.hardware?.recommendedModel) {
        setSelectedModel(envInfo.hardware.recommendedModel);
      }
    }
  }, [envInfo, sortedCatalog]);

  const isBusy =
    setupState.status !== 'idle' &&
    setupState.status !== 'done' &&
    setupState.status !== 'error';

  const selectedEntry = sortedCatalog.find((m) => m.id === selectedModel);
  const isSelectedLocked = selectedEntry?.status === 'locked';

  useEffect(() => {
    if (setupState.status === 'installing_app') {
      if (!installingSinceRef.current) installingSinceRef.current = Date.now();
    } else {
      installingSinceRef.current = 0;
      setInstallStallNotice(false);
    }
  }, [setupState.status]);

  useEffect(() => {
    const timer = setInterval(async () => {
      if (
        installingSinceRef.current > 0 &&
        Date.now() - installingSinceRef.current > 20000
      ) {
        setInstallStallNotice(true);
      }
      try {
        const res = await fetch('/api/system/setup-status');
        if (res.ok) {
          const data = await res.json();
          if (data.setupState) {
            setSetupState(data.setupState);
            if (data.setupState.status === 'done') {
              void onRefreshEnv();
            }
          }
        }
      } catch {}
    }, 800);
    return () => clearInterval(timer);
  }, [onRefreshEnv]);

  const handleOneClickSetup = async () => {
    if (isSelectedLocked) {
      setActionMsg(
        `🔒 安全保护拦截：${selectedEntry?.reason || '当前电脑配置带不动该模型，请选择上方推荐模型'}`
      );
      return;
    }
    setActionMsg('');
    const endpoint =
      !envInfo?.ollama?.installed || !envInfo?.ollama?.running
        ? '/api/system/install-ollama'
        : '/api/system/pull-model';
    const body =
      endpoint === '/api/system/install-ollama'
        ? { autoPullModel: selectedModel }
        : { modelId: selectedModel };
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (res.ok) {
      const r = await res.json();
      if (r && r.started === false && r.reason) {
        setActionMsg(`⚠️ ${r.reason}`);
      }
    }
  };

  const handleUpgradeOllama = async () => {
    setActionMsg('');
    await fetch('/api/system/install-ollama', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ autoPullModel: '' }),
    });
  };

  const handleSelectInstalled = async (modelId: string) => {
    await fetch('/api/system/select-model', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ modelId }),
    });
    await onRefreshEnv();
    setActionMsg(`✅ 已切换当前推理模型为 ${modelId}`);
  };

  const handleManualCheckUpdate = async () => {
    setCheckingUpdate(true);
    setActionMsg('🔍 正在连接 GitHub 官方源检测新版本，请稍候...');
    const fresh = await onCheckUpdates();
    setCheckingUpdate(false);
    if (!fresh) {
      setActionMsg('⚠️ 检测失败：无法连接本地服务，请确认后台运行正常');
      return;
    }
    if (fresh.app.checkError) {
      setActionMsg(`⚠️ ${fresh.app.checkError}`);
    } else if (fresh.app.hasUpdate) {
      setActionMsg(
        `🚀 发现新版本 v${fresh.app.latestVersion}！点击下方【一键热更新】即可自动覆盖升级并保留所有聊天与规则数据。`
      );
    } else {
      const nowStr = new Date().toLocaleTimeString();
      setActionMsg(
        `✅ 检测完成（${nowStr}）：当前 v${fresh.app.currentVersion} 已是最新官方版本，无需更新！`
      );
    }
  };

  const handleSelfUpdateApp = async () => {
    setActionMsg('');
    setInstallStallNotice(false);
    installingSinceRef.current = 0;
    const res = await fetch('/api/system/self-update', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    if (res.ok) {
      const r = await res.json();
      if (r && r.started === false) {
        setActionMsg(`⚠️ ${r.reason || '无法启动自动更新'}`);
      } else {
        setTimeout(() => {
          progressBoxRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 120);
      }
    }
  };

  useEffect(() => {
    if (
      autoStartAppUpdate &&
      !autoStartTriggeredRef.current &&
      updateInfo?.app?.hasUpdate &&
      !isBusy
    ) {
      autoStartTriggeredRef.current = true;
      onAutoStartConsumed?.();
      void handleSelfUpdateApp();
    }
  }, [autoStartAppUpdate, updateInfo?.app?.hasUpdate, isBusy]);

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-navy-900 border border-slate-700 rounded-2xl w-full max-w-3xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
        {/* 顶栏 */}
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between bg-navy-950/60">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-mint-400/15 border border-mint-400/30 flex items-center justify-center">
              <Cpu className="w-5 h-5 text-mint-400" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">
                本地隐私 AI 引擎体检 · 智能模型匹配与热更新中心
              </h2>
              <p className="text-xs text-slate-400">
                100% 本地运行不出设备 · 当前软件版本 v{envInfo?.appVersion || '0.9.8'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 内容区 */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {onOpenGateway && (envInfo?.gatewaySummary?.cloudReadyChannels || 0) === 0 && (
            <div className="bg-gradient-to-r from-sky-500/12 to-mint-400/12 border border-mint-400/35 rounded-xl p-3 flex items-center justify-between gap-3">
              <div className="text-xs text-slate-200 leading-relaxed">
                <strong className="text-mint-300">觉得本机显卡配置偏低或不想等下载？</strong>
                <span className="text-slate-400 ml-1.5">
                  可先回 AI 算力中心极速接入免费云端 Key 秒级启用，本地模型以后再装兜底也完全没问题。
                </span>
              </div>
              <button
                onClick={onOpenGateway}
                className="px-3 py-1.5 rounded-lg text-xs font-bold bg-mint-400 hover:bg-mint-300 text-navy-950 transition shrink-0"
              >
                ← 去算力中心接入 Key
              </button>
            </div>
          )}

          {/* 1. 硬件体检结果（安装本地兜底前必经步骤） */}
          {envInfo && (
            <div className="bg-navy-950 border border-slate-800 rounded-xl p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-mint-400 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4" />
                  第 1 步 · 本机配置自动体检：{envInfo.hardware.tierLabel}
                </span>
                <span className="text-[11px] text-slate-400">
                  系统内存 {envInfo.hardware.ramGB} GB · {envInfo.hardware.cpuCores} 核 CPU
                </span>
              </div>
              <div className="text-xs text-slate-200">
                显卡识别：<strong className="text-white">{envInfo.hardware.gpuName}</strong>
                {envInfo.hardware.vramGB > 0 && (
                  <span className="ml-2 px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                    {envInfo.hardware.vramGB} GB 显存
                  </span>
                )}
              </div>
              <div className="text-xs text-slate-400">{envInfo.hardware.recommendReason}</div>
            </div>
          )}

          {/* 2. 6 档模型列表（超配硬件自动解锁大模型，低配硬件自动上锁防卡死） */}
          <div className="bg-navy-950 border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-white flex items-center gap-2">
                <Download className="w-4 h-4 text-mint-400" />
                第 2 步 · 按本机体检推荐安装本地兜底模型（硬件锁防爆显存）
              </span>
              {envInfo?.ollama?.running ? (
                <span className="text-xs px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Ollama v{envInfo.ollama.localVersion || '运行中'}
                </span>
              ) : (
                <span className="text-xs px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  尚未就绪（可一键自动安装）
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 gap-2">
              {sortedCatalog.map((m) => {
                const isInstalled = envInfo?.ollama?.installedModels?.some(
                  (im) => im.name === m.id || im.name.startsWith(`${m.id}:`)
                );
                const isActive = envInfo?.activeModel?.id === m.id;
                const isRec = envInfo?.hardware?.recommendedModel === m.id;
                const isLocked = m.status === 'locked';
                const isWarn = m.status === 'warn';

                return (
                  <label
                    key={m.id}
                    onClick={() => {
                      if (isBusy) return;
                      if (isLocked) {
                        setActionMsg(
                          `🔒 已为您自动把关拦截：【${m.label}】${m.reason || '超出本机显卡/内存承载上限，强行安装会导致电脑严重卡死'}`
                        );
                        return;
                      }
                      setSelectedModel(m.id);
                    }}
                    className={`flex items-center justify-between p-3 rounded-xl border transition ${
                      isLocked
                        ? 'bg-navy-950/60 border-slate-800/60 opacity-60 cursor-not-allowed'
                        : selectedModel === m.id
                        ? 'bg-mint-400/10 border-mint-400/60 cursor-pointer'
                        : 'bg-navy-900 border-slate-800 hover:border-slate-700 cursor-pointer'
                    }`}
                  >
                    <div className="space-y-0.5 pr-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-white">
                        <input
                          type="radio"
                          checked={selectedModel === m.id && !isLocked}
                          onChange={() => !isLocked && setSelectedModel(m.id)}
                          disabled={isBusy || isLocked}
                        />
                        <span>
                          {m.label} · {m.sizeGB} GB
                        </span>
                        {isRec && !isLocked && (
                          <span className="px-1.5 py-0.5 text-[10px] rounded bg-mint-400/20 text-mint-300 border border-mint-400/40">
                            ★ 本机最佳推荐
                          </span>
                        )}
                        {isActive && (
                          <span className="px-1.5 py-0.5 text-[10px] rounded bg-emerald-500/20 text-emerald-300">
                            当前使用中
                          </span>
                        )}
                        {isWarn && (
                          <span className="px-1.5 py-0.5 text-[10px] rounded bg-amber-500/20 text-amber-300 border border-amber-500/30">
                            ⚠ 显存略紧
                          </span>
                        )}
                        {isLocked && (
                          <span className="px-1.5 py-0.5 text-[10px] rounded bg-rose-500/20 text-rose-300 border border-rose-500/30 inline-flex items-center gap-1">
                            <Lock className="w-2.5 h-2.5" />
                            电脑带不动（已锁定）
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400 pl-5">{m.hint}</div>
                      {m.reason && (
                        <div
                          className={`text-[11px] pl-5 ${
                            isLocked ? 'text-rose-400/90' : 'text-amber-300/90'
                          }`}
                        >
                          {isLocked ? `🔒 ${m.reason}` : `⚠️ ${m.reason}`}
                        </div>
                      )}
                    </div>
                    {isInstalled && !isActive && !isLocked && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleSelectInstalled(m.id);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 shrink-0"
                      >
                        切换启用
                      </button>
                    )}
                  </label>
                );
              })}
            </div>

            {/* 进度条区域 */}
            {(setupState.status !== 'idle' || isBusy) && (
              <div
                ref={progressBoxRef}
                className="bg-navy-900 border border-slate-700 rounded-xl p-3 space-y-2"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-mint-300">
                    {setupState.stepLabel || '处理中...'}
                  </span>
                  <span className="font-mono text-white">{setupState.percent}%</span>
                </div>
                <div className="w-full h-2.5 bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 ${
                      setupState.status === 'error' ? 'bg-rose-500' : 'bg-mint-400'
                    }`}
                    style={{ width: `${Math.max(3, setupState.percent)}%` }}
                  />
                </div>
                <div className="text-[11px] text-slate-400">
                  {setupState.error ? (
                    <span className="text-rose-400">❌ {setupState.error}</span>
                  ) : (
                    setupState.detail
                  )}
                </div>
                {installStallNotice && (
                  <div className="mt-2 p-2.5 rounded-lg bg-amber-500/15 border border-amber-400/40 text-[11px] text-amber-200 space-y-1.5">
                    <div>
                      ⚠️ 已等待超过 20 秒窗口仍未自动重启，可能被杀毒软件拦截或目录无写入权限。请先退出右下角托盘图标后重新启动，或直接下载官方安装包覆盖解压（本地数据与 AI Key 100% 保留）。
                    </div>
                    <div className="flex items-center justify-between gap-2 text-amber-300/90">
                      <span className="truncate font-mono">
                        日志：%LOCALAPPDATA%\RelayDesk\hot-update.log
                      </span>
                      <a
                        href={
                          updateInfo?.app?.downloadUrl && /^https:\/\//i.test(updateInfo.app.downloadUrl)
                            ? updateInfo.app.downloadUrl
                            : 'https://github.com/100142armin-lgtm/RelayDesk/releases/latest'
                        }
                        target="_blank"
                        rel="noreferrer"
                        className="px-2.5 py-1 rounded bg-amber-400 text-navy-950 font-bold shrink-0 hover:opacity-95"
                      >
                        打开官方下载页
                      </a>
                    </div>
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              disabled={isBusy || isSelectedLocked}
              onClick={handleOneClickSetup}
              className="w-full py-2.5 rounded-xl bg-mint-400 text-navy-950 font-bold text-sm hover:opacity-95 disabled:opacity-50 transition flex items-center justify-center gap-2"
            >
              <Download className="w-4 h-4" />
              {isBusy
                ? '正在自动部署中，请勿关闭窗口...'
                : !envInfo?.ollama?.installed
                ? `一键静默安装最新 Ollama 并下载 ${selectedModel}`
                : `一键下载 / 校验模型 ${selectedModel}`}
            </button>
          </div>

          {/* 3. 若同目录存在离线模型包 */}
          {envInfo?.ollama?.offlineModelsDir && (
            <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-xl px-4 py-2.5 flex items-center gap-2 text-xs text-emerald-300">
              <HardDrive className="w-4 h-4 shrink-0" />
              <span>已自动识别同目录离线模型包：{envInfo.ollama.offlineModelsDir}（免下载直接使用）</span>
            </div>
          )}

          {/* 4. 浏览器插件安装与升级说明 */}
          <div className="bg-indigo-500/10 border border-indigo-500/30 rounded-xl p-3.5 text-xs text-indigo-200 space-y-1">
            <div className="font-bold text-white flex items-center gap-1.5">
              <FolderOpen className="w-3.5 h-3.5 text-indigo-300" />
              浏览器插件安装与热更新说明
            </div>
            <div className="text-indigo-200/90 leading-relaxed">
              • <strong>首次安装：</strong>打开浏览器 <code className="px-1.5 py-0.5 rounded bg-navy-950 text-mint-300">chrome://extensions/</code> → 开启右上角「开发者模式」→ 将目录内的 <strong className="text-white">2-浏览器插件\RelayDesk-Chrome-Extension</strong> 文件夹拖入即可。
              <br />
              • <strong>软件更新后：</strong>主软件热更新会自动覆盖本地插件文件夹，只需在 <code className="px-1.5 py-0.5 rounded bg-navy-950 text-mint-300">chrome://extensions/</code> 点一下插件卡片上的「↻ 刷新」图标即刻升至新版，无需重装！
            </div>
          </div>

          {/* 5. 官方引擎安全补丁 & 软件一键热更新 */}
          <div className="bg-navy-950 border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                安全组件与软件一键热更新检测
              </span>
              <button
                type="button"
                disabled={checkingUpdate}
                onClick={handleManualCheckUpdate}
                className="px-3 py-1 rounded-lg bg-mint-400/15 border border-mint-400/40 text-xs text-mint-300 hover:bg-mint-400 hover:text-navy-950 font-semibold transition flex items-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${checkingUpdate ? 'animate-spin' : ''}`} />
                {checkingUpdate ? '正在检测 GitHub...' : '立即检测官方新版'}
              </button>
            </div>

            {actionMsg && (
              <div className="text-xs px-3 py-2 rounded-lg bg-mint-400/15 border border-mint-400/30 text-mint-300">
                {actionMsg}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-lg bg-navy-900 border border-slate-800 space-y-1.5">
                <div className="text-slate-400">Ollama 底层 AI 引擎</div>
                <div className="text-white font-semibold">
                  当前：v{updateInfo?.ollama?.localVersion || envInfo?.ollama?.localVersion || '未装'}
                  {updateInfo?.ollama?.latestVersion && (
                    <span className="ml-2 text-slate-400 font-normal">
                      / 官方最新：v{updateInfo.ollama.latestVersion}
                    </span>
                  )}
                </div>
                {updateInfo?.ollama?.hasUpdate ? (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={handleUpgradeOllama}
                    className="w-full py-1.5 rounded-lg bg-amber-400 text-navy-950 font-bold hover:opacity-95"
                  >
                    ⚡ 发现官方新版，一键安全升级引擎
                  </button>
                ) : (
                  <div className="text-[11px] text-emerald-400">✓ 已是官方最新安全版本</div>
                )}
              </div>

              <div className="p-3 rounded-lg bg-navy-900 border border-slate-800 space-y-1.5">
                <div className="text-slate-400">RelayDesk 工作台软件版本（免删旧包原地热更新）</div>
                <div className="text-white font-semibold">
                  当前：v{envInfo?.appVersion || '0.9.8'}
                  {updateInfo?.app?.latestVersion && (
                    <span className="ml-2 text-slate-400 font-normal">
                      / 在线最新：v{updateInfo.app.latestVersion}
                    </span>
                  )}
                </div>
                {updateInfo?.app?.hasUpdate ? (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={handleSelfUpdateApp}
                    className="w-full py-1.5 rounded-lg bg-mint-400 text-navy-950 font-bold hover:opacity-95"
                  >
                    🚀 发现新版 v{updateInfo.app.latestVersion}，一键原地热更新并重启
                  </button>
                ) : updateInfo?.app?.checkError ? (
                  <div className="text-[11px] text-amber-400">{updateInfo.app.checkError}</div>
                ) : (
                  <div className="text-[11px] text-emerald-400">✓ 当前已是最新版本</div>
                )}
              </div>
            </div>
          </div>

          {/* 6. 恢复初始设置（两档防误触安全重置） */}
          {onFactoryReset && (
            <div className="bg-rose-950/20 border border-rose-500/30 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-rose-300 flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-rose-400" />
                  恢复初始设置（清理本地缓存、分类夹与客户聊天记录）
                </span>
                {!confirmingReset && (
                  <button
                    type="button"
                    onClick={() => setConfirmingReset(true)}
                    className="px-3 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500 text-rose-200 hover:text-white border border-rose-500/40 text-xs font-semibold transition"
                  >
                    恢复初始设置...
                  </button>
                )}
              </div>

              {confirmingReset && (
                <div className="p-3.5 rounded-xl bg-navy-950 border border-rose-500/50 space-y-3 text-xs">
                  <div className="space-y-2">
                    <label className="flex items-start gap-2 cursor-pointer p-2 rounded-lg bg-navy-900 border border-slate-800">
                      <input
                        type="radio"
                        checked={resetMode === 'keep_rules'}
                        onChange={() => setResetMode('keep_rules')}
                        className="mt-0.5"
                      />
                      <div>
                        <div className="font-bold text-white">
                          模式 A（推荐）：仅清空客户缓存、分类夹与聊天记录
                        </div>
                        <div className="text-[11px] text-slate-400">
                          清空全部客户对话、头像缓存及自定义分类夹（恢复为默认 3 个初始夹），但保留您已配置好的 AI 规则与本地模型
                        </div>
                      </div>
                    </label>

                    <label className="flex items-start gap-2 cursor-pointer p-2 rounded-lg bg-navy-900 border border-slate-800">
                      <input
                        type="radio"
                        checked={resetMode === 'full_wipe'}
                        onChange={() => setResetMode('full_wipe')}
                        className="mt-0.5"
                      />
                      <div>
                        <div className="font-bold text-rose-300">
                          模式 B（彻底恢复出厂）：清空所有本地数据与规则
                        </div>
                        <div className="text-[11px] text-slate-400">
                          连同 AI 聊天规则、账号记录、分类夹、客户聊天记录全部彻底归零，恢复到刚安装软件时的初始状态
                        </div>
                      </div>
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const res = await fetch('/api/system/export-folders?includeCustomers=1');
                          if (res.ok) {
                            const txt = await res.text();
                            const blob = new Blob([txt], { type: 'application/json;charset=utf-8;' });
                            const url = URL.createObjectURL(blob);
                            const a = document.createElement('a');
                            a.href = url;
                            a.download = `RelayDesk-重置前备份-${new Date().toISOString().slice(0, 10)}.json`;
                            a.click();
                            URL.revokeObjectURL(url);
                            setActionMsg('📦 已为您自动下载重置前完整备份文件');
                          }
                        } catch {}
                      }}
                      className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-mint-300 font-semibold"
                    >
                      📤 重置前先导出一份完整备份
                    </button>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmingReset(false)}
                        className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white"
                      >
                        取消
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onFactoryReset(resetMode);
                          setConfirmingReset(false);
                          onClose();
                        }}
                        className="px-4 py-1.5 rounded-lg bg-rose-500 hover:bg-rose-600 text-white font-bold shadow"
                      >
                        ⚠️ 确认立即清空并重置
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
