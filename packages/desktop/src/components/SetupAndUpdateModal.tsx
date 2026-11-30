import React, { useEffect, useState } from 'react';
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
} from 'lucide-react';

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
    releaseNotes: string;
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
  onCheckUpdates: () => Promise<void>;
  onClose: () => void;
}

const MODEL_CHOICES = [
  {
    id: 'qwen2.5:7b',
    label: 'Qwen2.5-7B (主力旗舰 · 4.7 GB)',
    hint: '适合 8GB+ 独立显卡 / 16GB+ 苹果 M 芯片，效果最稳',
  },
  {
    id: 'qwen2.5:3b',
    label: 'Qwen2.5-3B (轻薄独显 · 1.9 GB)',
    hint: '适合 4~6GB 入门独显，兼顾速度与流程精准度',
  },
  {
    id: 'qwen2.5:1.5b',
    label: 'Qwen2.5-1.5B (极速轻量 · 1.0 GB)',
    hint: '适合无独显普通办公本，纯 CPU 也能跑得动',
  },
];

export const SetupAndUpdateModal: React.FC<Props> = ({
  envInfo,
  updateInfo,
  onRefreshEnv,
  onCheckUpdates,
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
  const [offlineDirInput, setOfflineDirInput] = useState<string>(
    envInfo?.ollama?.offlineModelsDir || ''
  );
  const [manifestUrlInput, setManifestUrlInput] = useState<string>(
    envInfo?.updateManifestUrl || ''
  );
  const [actionMsg, setActionMsg] = useState<string>('');
  const [checkingUpdate, setCheckingUpdate] = useState<boolean>(false);

  useEffect(() => {
    if (envInfo?.hardware?.recommendedModel && !envInfo.activeInstalled) {
      setSelectedModel(envInfo.hardware.recommendedModel);
    } else if (envInfo?.activeModel?.id) {
      setSelectedModel(envInfo.activeModel.id);
    }
    if (envInfo?.ollama?.offlineModelsDir) {
      setOfflineDirInput(envInfo.ollama.offlineModelsDir);
    }
    if (envInfo?.updateManifestUrl !== undefined) {
      setManifestUrlInput(envInfo.updateManifestUrl);
    }
  }, [envInfo]);

  const isBusy =
    setupState.status !== 'idle' &&
    setupState.status !== 'done' &&
    setupState.status !== 'error';

  useEffect(() => {
    const timer = setInterval(async () => {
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
    setActionMsg('');
    if (!envInfo?.ollama?.installed || !envInfo?.ollama?.running) {
      await fetch('/api/system/install-ollama', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ autoPullModel: selectedModel }),
      });
    } else {
      await fetch('/api/system/pull-model', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ modelId: selectedModel }),
      });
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

  const handleBindOfflineDir = async () => {
    setActionMsg('');
    const res = await fetch('/api/system/set-offline-dir', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dir: offlineDirInput }),
    });
    const d = await res.json();
    if (d.ok) {
      setActionMsg(`✅ 已加载离线模型包：${d.offlineModelsDir}`);
      await onRefreshEnv();
    } else {
      setActionMsg(`⚠️ ${d.error || '离线目录无效'}`);
    }
  };

  const handleSaveUpdateUrl = async () => {
    await fetch('/api/system/set-update-url', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: manifestUrlInput }),
    });
    setCheckingUpdate(true);
    await onCheckUpdates();
    setCheckingUpdate(false);
    setActionMsg('✅ 已保存更新源并完成一次新版检测');
  };

  const handleSelfUpdateApp = async () => {
    if (!updateInfo?.app?.downloadUrl) return;
    await fetch('/api/system/self-update', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ downloadUrl: updateInfo.app.downloadUrl }),
    });
  };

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
                本地隐私 AI 引擎体检 · 一键安装与自动更新中心
              </h2>
              <p className="text-xs text-slate-400">
                100% 本地运行不出设备 · 当前软件版本 v{envInfo?.appVersion || '0.6.2'}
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
          {/* 1. 硬件体检结果 */}
          {envInfo && (
            <div className="bg-navy-950 border border-slate-800 rounded-xl p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-mint-400 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4" />
                  本机硬件体检：{envInfo.hardware.tierLabel}
                </span>
                <span className="text-[11px] text-slate-400">
                  内存 {envInfo.hardware.ramGB} GB · {envInfo.hardware.cpuCores} 核 CPU
                </span>
              </div>
              <div className="text-xs text-slate-200">
                显卡：<strong className="text-white">{envInfo.hardware.gpuName}</strong>
                {envInfo.hardware.vramGB > 0 && (
                  <span className="ml-2 px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                    {envInfo.hardware.vramGB} GB 显存
                  </span>
                )}
              </div>
              <div className="text-xs text-slate-400">{envInfo.hardware.recommendReason}</div>
            </div>
          )}

          {/* 2. 一键安装与进度条 */}
          <div className="bg-navy-950 border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-white flex items-center gap-2">
                <Download className="w-4 h-4 text-mint-400" />
                一键部署本地 AI 引擎与模型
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
              {MODEL_CHOICES.map((m) => {
                const isInstalled = envInfo?.ollama?.installedModels?.some(
                  (im) => im.name === m.id || im.name.startsWith(`${m.id}:`)
                );
                const isActive = envInfo?.activeModel?.id === m.id;
                const isRec = envInfo?.hardware?.recommendedModel === m.id;
                return (
                  <label
                    key={m.id}
                    onClick={() => !isBusy && setSelectedModel(m.id)}
                    className={`flex items-center justify-between p-3 rounded-xl border cursor-pointer transition ${
                      selectedModel === m.id
                        ? 'bg-mint-400/10 border-mint-400/60'
                        : 'bg-navy-900 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2 text-xs font-semibold text-white">
                        <input
                          type="radio"
                          checked={selectedModel === m.id}
                          onChange={() => setSelectedModel(m.id)}
                          disabled={isBusy}
                        />
                        <span>{m.label}</span>
                        {isRec && (
                          <span className="px-1.5 py-0.5 text-[10px] rounded bg-mint-400/20 text-mint-300 border border-mint-400/40">
                            硬件推荐
                          </span>
                        )}
                        {isActive && (
                          <span className="px-1.5 py-0.5 text-[10px] rounded bg-emerald-500/20 text-emerald-300">
                            当前使用中
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400 pl-5">{m.hint}</div>
                    </div>
                    {isInstalled && !isActive && (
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
              <div className="bg-navy-900 border border-slate-700 rounded-xl p-3 space-y-2">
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
              </div>
            )}

            <button
              type="button"
              disabled={isBusy}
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

          {/* 3. 离线模型包自动识别 */}
          <div className="bg-navy-950 border border-slate-800 rounded-xl p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                <HardDrive className="w-4 h-4 text-indigo-400" />
                离线模型包自动识别（免下载直接用）
              </span>
              {envInfo?.ollama?.offlineModelsDir ? (
                <span className="text-[11px] text-emerald-400">
                  已识别：{envInfo.ollama.offlineModelsDir}
                </span>
              ) : (
                <span className="text-[11px] text-slate-500">
                  把离线 models 文件夹放到软件同目录即可自动识别
                </span>
              )}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={offlineDirInput}
                onChange={(e) => setOfflineDirInput(e.target.value)}
                placeholder="或手动粘贴离线模型包目录路径（内含 manifests 文件夹）"
                className="flex-1 px-3 py-1.5 rounded-lg bg-navy-900 border border-slate-700 text-xs text-slate-200 focus:outline-none focus:border-mint-400"
              />
              <button
                type="button"
                onClick={handleBindOfflineDir}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-white flex items-center gap-1"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                加载目录
              </button>
            </div>
          </div>

          {/* 4. 官方引擎安全补丁 & 软件自动更新 */}
          <div className="bg-navy-950 border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                安全组件与软件自动更新检测
              </span>
              <button
                type="button"
                onClick={async () => {
                  setCheckingUpdate(true);
                  await onCheckUpdates();
                  setCheckingUpdate(false);
                }}
                className="text-xs text-mint-400 hover:underline flex items-center gap-1"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${checkingUpdate ? 'animate-spin' : ''}`} />
                立即检测官方新版
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-lg bg-navy-900 border border-slate-800 space-y-1.5">
                <div className="text-slate-400">Ollama 底层 AI 引擎（防官方漏洞/BUG）</div>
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
                <div className="text-slate-400">RelayDesk 工作台软件版本</div>
                <div className="text-white font-semibold">
                  当前：v{envInfo?.appVersion || '0.6.2'}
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
                    🚀 发现新版 v{updateInfo.app.latestVersion}，一键下载更新
                  </button>
                ) : (
                  <div className="text-[11px] text-slate-400">
                    {updateInfo?.app?.manifestUrl
                      ? '✓ 当前已是最新版本'
                      : '可填写团队在线更新清单地址（version.json）'}
                  </div>
                )}
              </div>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={manifestUrlInput}
                onChange={(e) => setManifestUrlInput(e.target.value)}
                placeholder="团队在线更新地址 (例如 https://你的地址/version.json)"
                className="flex-1 px-3 py-1.5 rounded-lg bg-navy-900 border border-slate-700 text-xs text-slate-200 focus:outline-none focus:border-mint-400"
              />
              <button
                type="button"
                onClick={handleSaveUpdateUrl}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-white"
              >
                保存更新源
              </button>
            </div>
          </div>

          {actionMsg && (
            <div className="text-xs px-3 py-2 rounded-lg bg-mint-400/15 border border-mint-400/30 text-mint-300">
              {actionMsg}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
