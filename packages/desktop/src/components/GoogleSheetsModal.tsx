import React, { useState, useRef, useEffect } from 'react';
import {
  X,
  Upload,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  ExternalLink,
  LogOut,
  FileSpreadsheet,
  KeyRound,
  Save,
  Copy,
} from 'lucide-react';

export interface GoogleSheetsSyncState {
  enabled: boolean;
  spreadsheetUrl: string;
  spreadsheetId: string;
  goodSheetName: string;
  badSheetName: string;
  hasCredentials: boolean;
  clientIdPreview: string;
  authorized: boolean;
  authorizedEmail: string;
  lastSyncAt: number;
  lastSyncError: string;
  syncedCount: number;
  syncing: boolean;
}

interface Props {
  syncState: GoogleSheetsSyncState;
  onClose: () => void;
  showToast: (msg: string) => void;
}

export const GoogleSheetsModal: React.FC<Props> = ({
  syncState,
  onClose,
  showToast,
}) => {
  const [enabled, setEnabled] = useState<boolean>(Boolean(syncState.enabled));
  const [spreadsheetUrl, setSpreadsheetUrl] = useState<string>(
    syncState.spreadsheetUrl || ''
  );
  const [goodSheetName, setGoodSheetName] = useState<string>(
    syncState.goodSheetName || '优质与邀约成功客户'
  );
  const [badSheetName, setBadSheetName] = useState<string>(
    syncState.badSheetName || '流失与暂不跟进客户'
  );
  const [pendingCredJson, setPendingCredJson] = useState<string>('');
  const [credFileName, setCredFileName] = useState<string>('');
  const [saving, setSaving] = useState<boolean>(false);
  const [testing, setTesting] = useState<boolean>(false);
  const [syncingAll, setSyncingAll] = useState<boolean>(false);
  const [localError, setLocalError] = useState<string>('');
  const [step1Error, setStep1Error] = useState<string>('');
  const [step2Notice, setStep2Notice] = useState<string>('');
  const [copiedJustNow, setCopiedJustNow] = useState<boolean>(false);
  const [testSuccessMsg, setTestSuccessMsg] = useState<string>('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setEnabled(Boolean(syncState.enabled));
  }, [syncState.enabled]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const content = String(reader.result || '').trim();
      try {
        const parsed = JSON.parse(content);
        const block = parsed.installed || parsed.web || parsed;
        if (!block?.client_id || !block?.client_secret) {
          const msg =
            parsed?.type === 'service_account'
              ? '您导入的是「服务账号密钥 (service_account)」，请改为导入 Google Cloud 的「OAuth 桌面端客户端 credentials.json」（含 client_id 和 client_secret）'
              : '文件缺少 client_id 或 client_secret，请导入正确的 Google OAuth credentials.json';
          setStep1Error(msg);
          setLocalError(msg);
          return;
        }
        setStep1Error('');
        setLocalError('');
        setPendingCredJson(content);
        setCredFileName(file.name);
        // 选完授权文件自动立即保存，无需再手动往下滚点“保存配置”即可直接点亮第 2 步授权按钮
        await handleSaveConfig(undefined, content);
      } catch {
        const msg = '所选文件不是有效的 JSON 格式，请选择 Google Cloud 下载的 credentials.json';
        setStep1Error(msg);
        setLocalError(msg);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleSaveConfig = async (
    overrideEnabled?: boolean,
    overrideCredentialsJson?: string
  ) => {
    setSaving(true);
    setLocalError('');
    setTestSuccessMsg('');
    try {
      const targetEnabled = overrideEnabled !== undefined ? overrideEnabled : enabled;
      const credPayload =
        overrideCredentialsJson !== undefined
          ? overrideCredentialsJson
          : pendingCredJson || undefined;
      const res = await fetch('/api/gsheets/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          enabled: targetEnabled,
          spreadsheetUrl: spreadsheetUrl.trim(),
          goodSheetName: goodSheetName.trim() || '优质与邀约成功客户',
          badSheetName: badSheetName.trim() || '流失与暂不跟进客户',
          credentialsJson: credPayload,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || '保存失败');
      }
      setPendingCredJson('');
      setCredFileName('');
      setStep1Error('');
      showToast('✅ Google 表格同步配置已保存');
      return true;
    } catch (err: any) {
      setLocalError(String(err?.message || err));
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleStartOAuth = async (copyOnly = false) => {
    setLocalError('');
    if (pendingCredJson) {
      const ok = await handleSaveConfig();
      if (!ok) return;
    }
    if (!syncState.hasCredentials && !pendingCredJson) {
      setLocalError('请先导入 Google OAuth 授权文件 (credentials.json)');
      return;
    }
    try {
      const res = await fetch('/api/gsheets/oauth/open', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ openBrowser: !copyOnly }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok || !data.authUrl) {
        throw new Error(data.error || '生成授权链接失败');
      }
      if (copyOnly) {
        await navigator.clipboard.writeText(data.authUrl);
        setCopiedJustNow(true);
        setStep2Notice('✅ 已成功复制授权链接！请切换到您已登录 Google 账号的浏览器，在地址栏粘贴回车即可选号授权。');
        showToast('📋 已复制授权链接！请直接粘贴到您已登录谷歌账号的浏览器地址栏回车即可');
        setTimeout(() => setCopiedJustNow(false), 3500);
      } else {
        setStep2Notice('🌐 已向 Windows 系统发送指令，正在您的默认浏览器中打开 Google 授权页（若未自动弹出，请点右侧「复制授权链接」手动贴到浏览器）。');
        showToast('🌐 已在您的系统默认浏览器中打开 Google 授权页，直接选择已登录账号点击允许即可');
      }
    } catch (err: any) {
      setLocalError(String(err?.message || err));
    }
  };

  const handleDisconnect = async () => {
    setLocalError('');
    try {
      const res = await fetch('/api/gsheets/disconnect', { method: 'POST' });
      const data = await res.json();
      if (res.ok && data.ok) {
        setEnabled(false);
        showToast('🔓 已断开 Google 账号授权');
      }
    } catch (err: any) {
      setLocalError(String(err?.message || err));
    }
  };

  const handleTestConnection = async () => {
    setTesting(true);
    setLocalError('');
    setTestSuccessMsg('');
    try {
      const saved = await handleSaveConfig();
      if (!saved) return;
      const res = await fetch('/api/gsheets/test', { method: 'POST' });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || '连接测试失败');
      }
      setTestSuccessMsg(
        `✅ 连接成功！表格《${data.spreadsheetTitle}》已自动就绪双工作表与冻结表头`
      );
      showToast(`✅ 表格《${data.spreadsheetTitle}》连接成功并已初始化双表头`);
    } catch (err: any) {
      setLocalError(String(err?.message || err));
    } finally {
      setTesting(false);
    }
  };

  const handleSyncAll = async () => {
    setSyncingAll(true);
    setLocalError('');
    setTestSuccessMsg('');
    try {
      const saved = await handleSaveConfig();
      if (!saved) return;
      const res = await fetch('/api/gsheets/sync-all', { method: 'POST' });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || '批量同步失败');
      }
      setTestSuccessMsg(
        `✅ 全量同步完成：成功写入/更新 ${data.success} 位客户${
          data.failed > 0 ? `，失败 ${data.failed} 位` : ''
        }（最新记录已置顶第 2 行）`
      );
      showToast(`📊 已同步 ${data.success} 位客户进度到 Google 表格`);
    } catch (err: any) {
      setLocalError(String(err?.message || err));
    } finally {
      setSyncingAll(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
      <div className="bg-navy-900 border border-slate-700/80 rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
        {/* 头部 */}
        <div className="bg-navy-800/90 border-b border-slate-700/70 px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-400/40 flex items-center justify-center text-emerald-300">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                Google 表格实时进度同步
                <span
                  className={`text-[11px] px-2 py-0.5 rounded-full border ${
                    enabled && syncState.authorized
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                      : 'bg-slate-800 text-slate-400 border-slate-700'
                  }`}
                >
                  {enabled && syncState.authorized
                    ? '实时同步中'
                    : enabled
                    ? '待完成授权'
                    : '默认未启用'}
                </span>
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                按客户号码去重、归属最新 WhatsApp 账号，自动分双 Sheet 置顶写入第 2 行
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 主体 */}
        <div className="p-6 overflow-y-auto space-y-5 flex-1 text-sm">
          {/* 总开关（默认关闭，用户主动勾选开启） */}
          <div className="bg-navy-950/80 border border-slate-800 rounded-xl p-4 flex items-center justify-between gap-4">
            <div>
              <div className="font-semibold text-white">
                启用 Google 表格实时进度同步
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                默认关闭。勾选启用并完成下方授权后，每次对话推进（同意参加 / 发链接 / 没流量 / 拒绝 / 孩子生病关怀 / 拉黑）自动实时写入表格
              </p>
            </div>
            <label className="inline-flex items-center gap-2 cursor-pointer shrink-0 select-none">
              <input
                type="checkbox"
                checked={enabled}
                onChange={(e) => {
                  const next = e.target.checked;
                  setEnabled(next);
                  void handleSaveConfig(next);
                }}
                className="w-4 h-4 accent-emerald-400 rounded cursor-pointer"
              />
              <span
                className={`text-xs font-bold ${
                  enabled ? 'text-emerald-300' : 'text-slate-400'
                }`}
              >
                {enabled ? '已启用' : '未启用'}
              </span>
            </label>
          </div>

          {/* 步骤 1：导入 Google 授权文件 */}
          <div className="bg-navy-950/70 border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-semibold text-slate-200 text-xs uppercase tracking-wider">
                <KeyRound className="w-4 h-4 text-mint-400" />
                第 1 步：导入 Google OAuth 授权文件 (credentials.json)
              </div>
              {syncState.hasCredentials && (
                <span className="text-[11px] text-emerald-300 flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  已导入 ({syncState.clientIdPreview})
                </span>
              )}
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-semibold text-white flex items-center gap-2 transition"
              >
                <Upload className="w-3.5 h-3.5 text-mint-400" />
                {syncState.hasCredentials ? '重新导入 credentials.json' : '选择本地 credentials.json'}
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleFileChange}
                className="hidden"
              />
              {credFileName && (
                <span className="text-xs text-amber-300">
                  正在保存：{credFileName}
                </span>
              )}
            </div>
            {step1Error && (
              <div className="rounded-lg bg-rose-500/15 border border-rose-500/40 px-3 py-2 text-xs text-rose-200 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                <span>{step1Error}</span>
              </div>
            )}
          </div>

          {/* 步骤 2：跳转系统常用浏览器授权 Google 账号 */}
          <div className="bg-navy-950/70 border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="font-semibold text-slate-200 text-xs uppercase tracking-wider">
                第 2 步：在您已登录谷歌账号的浏览器中授权
              </div>
              {syncState.authorized ? (
                <span className="text-xs text-emerald-300 font-semibold flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  已授权：{syncState.authorizedEmail || 'Google 账号'}
                </span>
              ) : (
                <span className="text-xs text-slate-500">尚未授权</span>
              )}
            </div>

            <div className="flex items-center gap-2.5 flex-wrap">
              <button
                type="button"
                onClick={() => void handleStartOAuth(false)}
                disabled={!syncState.hasCredentials && !pendingCredJson}
                className="px-4 py-2 rounded-lg bg-gradient-to-r from-mint-400 to-emerald-400 text-navy-950 font-bold text-xs flex items-center gap-1.5 hover:opacity-95 disabled:opacity-45 transition"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                {syncState.authorized ? '重新切换/授权 Google 账号' : '🔐 在系统默认浏览器中授权'}
              </button>

              <button
                type="button"
                onClick={() => void handleStartOAuth(true)}
                disabled={!syncState.hasCredentials && !pendingCredJson}
                className={`px-3.5 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 disabled:opacity-45 transition ${
                  copiedJustNow
                    ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                    : 'bg-slate-800 hover:bg-slate-700 border-slate-600 text-slate-100'
                }`}
                title="如果您的谷歌账号登录在另一个指定/多开浏览器里，点此复制链接直接粘贴过去打开即可"
              >
                {copiedJustNow ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-mint-400" />
                )}
                {copiedJustNow ? '✅ 已复制授权链接！' : '复制授权链接（贴到指定浏览器）'}
              </button>

              {syncState.authorized && (
                <button
                  type="button"
                  onClick={handleDisconnect}
                  className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-rose-500/20 border border-slate-700 hover:border-rose-500/40 text-xs text-slate-300 hover:text-rose-200 flex items-center gap-1.5 transition"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  断开授权
                </button>
              )}
            </div>
            {step2Notice && (
              <div className="rounded-lg bg-emerald-500/15 border border-emerald-500/40 px-3 py-2 text-xs text-emerald-200">
                {step2Notice}
              </div>
            )}
            <p className="text-[11px] text-slate-400 leading-relaxed">
              💡 提示：主按钮会直接调起您的<strong>Windows 系统默认浏览器</strong>（保留您已登录的 Google 账号，点一下即可选号授权）；如果谷歌账号登录在另一个多开浏览器中，点右侧<strong>「复制授权链接」</strong>贴到那个浏览器打开即可。
            </p>
          </div>

          {/* 步骤 3：配置目标 Google 表格与双 Sheet 名称 */}
          <div className="bg-navy-950/70 border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="font-semibold text-slate-200 text-xs uppercase tracking-wider">
              第 3 步：填写目标 Google 表格链接与分表名称
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1">
                Google 表格链接（或直接粘贴表格 ID）
              </label>
              <input
                type="text"
                value={spreadsheetUrl}
                onChange={(e) => setSpreadsheetUrl(e.target.value)}
                placeholder="https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit"
                className="w-full bg-navy-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-mint-400"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-emerald-300 mb-1">
                  Sheet 1：优质与邀约成功客户（置顶第 2 行）
                </label>
                <input
                  type="text"
                  value={goodSheetName}
                  onChange={(e) => setGoodSheetName(e.target.value)}
                  className="w-full bg-navy-900 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-emerald-400"
                />
              </div>
              <div>
                <label className="block text-xs text-rose-300 mb-1">
                  Sheet 2：流失与暂不跟进客户（置顶第 2 行）
                </label>
                <input
                  type="text"
                  value={badSheetName}
                  onChange={(e) => setBadSheetName(e.target.value)}
                  className="w-full bg-navy-900 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-rose-400"
                />
              </div>
            </div>

            <div className="flex items-center gap-2.5 pt-1 flex-wrap">
              <button
                type="button"
                onClick={() => void handleSaveConfig()}
                disabled={saving}
                className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-semibold text-white flex items-center gap-1.5 transition"
              >
                <Save className="w-3.5 h-3.5 text-mint-400" />
                {saving ? '保存中...' : '保存配置'}
              </button>

              <button
                type="button"
                onClick={handleTestConnection}
                disabled={testing || !syncState.authorized}
                className="px-3.5 py-2 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-400/40 text-xs font-semibold text-indigo-200 flex items-center gap-1.5 disabled:opacity-45 transition"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {testing ? '测试中...' : '🧪 测试连接并自动建双表头'}
              </button>

              <button
                type="button"
                onClick={handleSyncAll}
                disabled={syncingAll || syncState.syncing || !syncState.authorized}
                className="px-3.5 py-2 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-xs font-semibold text-emerald-200 flex items-center gap-1.5 disabled:opacity-45 transition"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${
                    syncingAll || syncState.syncing ? 'animate-spin' : ''
                  }`}
                />
                {syncingAll || syncState.syncing ? '批量同步中...' : '🔄 立即全量同步现有客户'}
              </button>
            </div>
          </div>

          {/* 状态与错误提示 */}
          {testSuccessMsg && (
            <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/40 px-4 py-2.5 text-xs text-emerald-200">
              {testSuccessMsg}
            </div>
          )}
          {(localError || syncState.lastSyncError) && (
            <div className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-4 py-2.5 text-xs text-rose-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
              <span>{localError || syncState.lastSyncError}</span>
            </div>
          )}

          {syncState.lastSyncAt > 0 && (
            <div className="text-[11px] text-slate-400 flex items-center justify-between px-1">
              <span>累计同步次数：{syncState.syncedCount} 次</span>
              <span>
                最近成功同步：{new Date(syncState.lastSyncAt).toLocaleString()}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
