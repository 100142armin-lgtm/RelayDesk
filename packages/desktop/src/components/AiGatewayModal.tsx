import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Network,
  Copy,
  Check,
  Eye,
  EyeOff,
  RefreshCw,
  Plus,
  Trash2,
  Edit3,
  Zap,
  ShieldCheck,
  ExternalLink,
  Download,
  Upload,
  Play,
  Sliders,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Cpu,
  Globe,
  Activity,
  Search,
  KeyRound,
  HeartPulse,
  AlertTriangle,
  Layers,
  BookOpen,
} from 'lucide-react';

export type AiRoutingMode = 'gateway_first';
export type CostMode = 'free_only' | 'free_first' | 'paid_first';

interface GatewayRuntime {
  listening: boolean;
  bindHost: string;
  activePort: number;
  portShifted: boolean;
  lastError: string;
  baseUrl: string;
  lanUrls: string[];
}

interface GatewaySettings {
  enabled: boolean;
  port: number;
  allowLan: boolean;
  requireApiKey: boolean;
  gatewayApiKey: string;
  aiRoutingMode: AiRoutingMode;
  costMode?: CostMode;
  externalOutputLang?: string;
  defaultProxy: string;
  requestTimeout: number;
  fastFailoverSeconds?: number;
  maxHistoryMessages: number;
  cooldown429Seconds: number;
  cooldownAuthSeconds: number;
  cooldownErrorSeconds: number;
  maxRetriesPerRequest: number;
  activeLocalModel: string;
}

interface LiveQuotaInfo {
  provider?: string;
  label?: string;
  usageTotal?: number;
  usageDaily?: number;
  limitCredits?: number | null;
  remainingCredits?: number | null;
  isFreeTier?: boolean;
  remainingRequests?: string;
  limitRequests?: string;
  remainingTokens?: string;
  resetRequests?: string;
  fetchedAt?: number;
}

interface KeyMismatchInfo {
  detectedFamily: string;
  detectedName: string;
  currentFamily: string;
  currentName: string;
}

interface ProviderBundle {
  family: string;
  name: string;
  prefixHint: string;
  baseUrl: string;
  useProxy: boolean;
  defaultBillingTier?: 'free' | 'paid';
  models: { name: string; model: string; priority: number; daily_limit: number; rpm_limit: number }[];
  paidModels?: { name: string; model: string; priority: number; daily_limit: number; rpm_limit: number }[];
}

interface GatewayChannel {
  id: string;
  group_id: string;
  provider_family: string;
  billing_tier?: 'free' | 'paid';
  key_mismatch?: KeyMismatchInfo | null;
  name: string;
  provider: string;
  base_url: string;
  model: string;
  priority: number;
  daily_limit: number;
  rpm_limit: number;
  enabled: boolean;
  use_proxy: boolean;
  proxy_url: string;
  has_api_key: boolean;
  api_key_masked: string;
  key_fingerprint: string;
  is_local: boolean;
  configured: boolean;
  today_requests: number;
  today_success: number;
  today_failed: number;
  today_tokens: number;
  rpm_used: number;
  cooldown_left_sec: number;
  last_status: number;
  last_error: string;
  last_latency_ms: number;
  ewma_latency_ms?: number;
  slow_demoted?: boolean;
  health_state: string;
  health_detail: string;
  auth_invalid: boolean;
  model_unavailable?: boolean;
  daily_exhausted: boolean;
  last_verified_at: number;
  live_quota: LiveQuotaInfo | null;
}

interface AccountGroup {
  groupId: string;
  title: string;
  providerFamily: string;
  billingTier?: 'free' | 'paid';
  apiKeyMasked: string;
  keyFingerprint: string;
  isLocal: boolean;
  enabled: boolean;
  healthState: string;
  healthDetail: string;
  keyMismatch?: KeyMismatchInfo | null;
  todayRequests: number;
  dailyLimit: number;
  unlimitedCount: number;
  channelCount: number;
  enabledCount: number;
  readyCount: number;
  avgLatencyMs?: number;
  slowDemoted?: boolean;
  lastVerifiedAt: number;
  liveQuota: LiveQuotaInfo | null;
  channels: GatewayChannel[];
}

interface AmmoDashboard {
  cloudDailyLimitTotal: number;
  cloudDailyUsedTotal: number;
  cloudDailyRemaining: number;
  unlimitedCloudCount: number;
  totalCloudAccounts: number;
  freeAccounts?: number;
  paidAccounts?: number;
  paidLockedByMode?: number;
  healthyAccounts: number;
  exhaustedOrCoolingAccounts: number;
  invalidAccounts: number;
  proxyOfflineAccounts: number;
  proxyOfflineWarning: boolean;
  proxyOfflineMessage: string;
  p1ConfiguredCount?: number;
  p1ReadyCount?: number;
  p1ExhaustedWarning?: boolean;
  slowDegradedWarning?: boolean;
  degradedReason?: string;
  recentAvgLatencyMs?: number;
  recentAvgPromptTokens?: number;
  recentMaxPromptTokens?: number;
  groqSkipCountToday?: number;
  smartProviderAdvice?: string;
}

interface PortalGuide {
  privacyNote: string;
  steps: string[];
  caution: string;
}

interface GatewayPortal {
  id: string;
  name: string;
  region: string;
  threshold?: string;
  badge: string;
  summary: string;
  keyUrl: string;
  keyLabel: string;
  quotaUrl: string;
  quotaLabel: string;
  docsUrl: string;
  docsLabel: string;
  importMode?: 'smart' | 'manual_cf';
  guide?: PortalGuide;
}

interface ChannelPreset {
  provider: string;
  portalId: string;
  label: string;
  baseUrl: string;
  model: string;
  priority: number;
  dailyLimit: number;
  rpmLimit: number;
  useProxy: boolean;
}

interface GatewayLogItem {
  id: string;
  timestamp: number;
  source: 'external_api' | 'relaydesk_ai' | 'health_test' | 'health_check' | 'lang_rewrite';
  channelId: string;
  channelName: string;
  model: string;
  status: number;
  latencyMs: number;
  ok: boolean;
  detail: string;
}

interface OutputLanguageOption {
  code: string;
  label: string;
  promptName: string;
  group: 'mode' | 'priority' | 'global';
}

interface GatewayStatePayload {
  runtime: GatewayRuntime;
  settings: GatewaySettings;
  summary: {
    date: string;
    totalRequests: number;
    totalSuccess: number;
    totalFailed: number;
    languageRewrites?: number;
    readyChannels: number;
    totalChannels: number;
  };
  ammoDashboard: AmmoDashboard;
  accountGroups: AccountGroup[];
  channels: GatewayChannel[];
  logs: GatewayLogItem[];
  portals: GatewayPortal[];
  presets: ChannelPreset[];
  providerBundles?: Record<string, ProviderBundle>;
  outputLanguageOptions?: OutputLanguageOption[];
  catalog?: {
    version: string;
    updatedAt: string;
    source: string;
    lastSyncAt: number;
    lastError?: string;
  };
}

interface Props {
  localInstalled?: boolean;
  localRunning?: boolean;
  recommendedLocalModel?: string;
  hardwareTierLabel?: string;
  onOpenLocalSetup?: () => void;
  onClose: () => void;
  onStateChanged: () => void;
  showToast: (msg: string) => void;
}

interface ChannelFormState {
  id: string;
  name: string;
  provider: string;
  base_url: string;
  api_key: string;
  model: string;
  priority: number;
  daily_limit: number;
  rpm_limit: number;
  enabled: boolean;
  use_proxy: boolean;
  proxy_url: string;
  cfAccountId: string;
}

const EMPTY_FORM: ChannelFormState = {
  id: '',
  name: '',
  provider: 'custom',
  base_url: '',
  api_key: '',
  model: '',
  priority: 1,
  daily_limit: 500,
  rpm_limit: 15,
  enabled: true,
  use_proxy: true,
  proxy_url: '',
  cfAccountId: '',
};

function parseVertexSaJsonClient(raw: string): { project_id: string; client_email: string } | null {
  const s = String(raw || '').trim();
  if (!s.startsWith('{') || !s.endsWith('}')) return null;
  try {
    const obj = JSON.parse(s);
    if (
      obj &&
      obj.type === 'service_account' &&
      typeof obj.project_id === 'string' &&
      obj.project_id.trim().length >= 3 &&
      typeof obj.client_email === 'string' &&
      obj.client_email.includes('@') &&
      typeof obj.private_key === 'string' &&
      obj.private_key.includes('PRIVATE KEY')
    ) {
      return { project_id: obj.project_id.trim(), client_email: obj.client_email.trim() };
    }
  } catch {}
  return null;
}

const INHERENTLY_PAID_FAMILIES_CLIENT = new Set(['openai', 'xai']);

function detectKeyProviderClient(apiKey: string): {
  family: string;
  name: string;
  defaultBillingTier?: 'free' | 'paid';
  saInfo?: { project_id: string; client_email: string };
} | null {
  const s = String(apiKey || '').trim();
  if (!s) return null;
  const sa = parseVertexSaJsonClient(s);
  if (sa) {
    return {
      family: 'google_vertex',
      name: 'Google Cloud Vertex AI (服务账号 JSON)',
      defaultBillingTier: 'paid',
      saInfo: sa,
    };
  }
  if (/^AQ\.[0-9A-Za-z._-]{16,}/.test(s)) {
    return { family: 'google_ai_studio', name: 'Google AI Studio', defaultBillingTier: 'free' };
  }
  if (/^AIza[0-9A-Za-z_-]{16,}/.test(s)) return { family: 'google_ai_studio', name: 'Google AI Studio', defaultBillingTier: 'free' };
  if (/^nvapi-[0-9A-Za-z_-]{12,}/.test(s)) return { family: 'nvidia_nim', name: 'NVIDIA NIM (英伟达)', defaultBillingTier: 'free' };
  if (/^sk-or-(?:v1-)?[0-9A-Za-z_-]{12,}/.test(s)) return { family: 'openrouter', name: 'OpenRouter', defaultBillingTier: 'free' };
  if (/^gsk_[0-9A-Za-z_-]{12,}/.test(s)) return { family: 'groq', name: 'Groq Cloud', defaultBillingTier: 'free' };
  if (/^(?:cfut_|cfat_)[0-9A-Za-z_-]{16,}/.test(s)) return { family: 'cloudflare', name: 'Cloudflare Workers AI', defaultBillingTier: 'free' };
  if (/^xai-[0-9A-Za-z_-]{16,}/.test(s)) return { family: 'xai', name: 'xAI Grok', defaultBillingTier: 'paid' };
  if (/^sk-proj-[0-9A-Za-z_-]{16,}/.test(s) || (/^sk-[0-9A-Za-z_-]{24,}/.test(s) && !/^sk-(?:or|ant)-/.test(s))) {
    return { family: 'openai', name: 'OpenAI 官方', defaultBillingTier: 'paid' };
  }
  return null;
}

function extractCfAccountIdClient(raw: string): string {
  const m = String(raw || '').trim().match(/([a-f0-9]{32})/i);
  return m ? m[1].toLowerCase() : '';
}

async function computeSha256Fingerprint12Client(secret: string): Promise<string> {
  const s = String(secret || '').trim();
  if (!s || typeof crypto === 'undefined' || !crypto.subtle) return '';
  try {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
      .slice(0, 12);
  } catch {
    return '';
  }
}

function extractTagFromTitleOrNameClient(text: string): string {
  const m = String(text || '').match(/\[([^\]]{1,24})\]\s*$/);
  return m ? m[1].trim() : '';
}

function computeNextAvailableTagClient(groups: AccountGroup[], family: string): string {
  const used = new Set<string>();
  for (const g of groups || []) {
    if (g.isLocal) continue;
    if (family && family !== 'auto' && g.providerFamily !== family) continue;
    const t = extractTagFromTitleOrNameClient(g.title);
    if (t) used.add(t);
    for (const ch of g.channels || []) {
      const ct = extractTagFromTitleOrNameClient(ch.name);
      if (ct) used.add(ct);
    }
  }
  for (let n = 1; n <= 999; n++) {
    const cand = `号${n}`;
    if (!used.has(cand)) return cand;
  }
  return '号1';
}

function getFamilyFromBaseUrlClient(baseUrl: string): string {
  const u = String(baseUrl || '').toLowerCase();
  if (u.includes('aiplatform.googleapis.com')) return 'google_vertex';
  if (u.includes('generativelanguage.googleapis.com')) return 'google_ai_studio';
  if (u.includes('api.openai.com')) return 'openai';
  if (u.includes('api.x.ai')) return 'xai';
  if (u.includes('integrate.api.nvidia.com')) return 'nvidia_nim';
  if (u.includes('openrouter.ai')) return 'openrouter';
  if (u.includes('api.groq.com')) return 'groq';
  if (u.includes('api.sambanova.ai')) return 'sambanova';
  if (u.includes('api.mistral.ai')) return 'mistral';
  if (u.includes('api.cohere.ai') || u.includes('api.cohere.com')) return 'cohere';
  if (u.includes('models.inference.ai.azure.com') || u.includes('models.github.ai')) return 'github_models';
  if (u.includes('api.cloudflare.com')) return 'cloudflare';
  return 'custom';
}

function renderHealthBadge(state: string) {
  switch (state) {
    case 'healthy':
      return (
        <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 font-semibold">
          🟢 有效可用
        </span>
      );
    case 'partial_exhausted':
      return (
        <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/35 font-semibold">
          🟡 部分模型已满
        </span>
      );
    case 'daily_exhausted':
      return (
        <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-200 border border-amber-400/40 font-semibold">
          🟡 今日已满(次日恢复)
        </span>
      );
    case 'cooling_rpm':
      return (
        <span className="text-[10px] px-2 py-0.5 rounded-full bg-orange-500/15 text-orange-300 border border-orange-500/35 font-semibold">
          🟠 限速冷却中
        </span>
      );
    case 'auth_invalid':
      return (
        <span className="text-[10px] px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/45 font-bold">
          🔴 Key 失效 / 受限
        </span>
      );
    case 'model_not_found':
      return (
        <span className="text-[10px] px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-300 border border-rose-400/40 font-semibold">
          🚫 模型已下架(404/410)
        </span>
      );
    case 'proxy_offline':
      return (
        <span className="text-[10px] px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-300 border border-sky-500/35 font-semibold">
          🔌 代理离线(未拉黑)
        </span>
      );
    case 'disabled':
      return (
        <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-400 border border-slate-700">
          已停用
        </span>
      );
    case 'error':
      return (
        <span className="text-[10px] px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-300 border border-rose-500/35">
          ⚠️ 连接异常
        </span>
      );
    default:
      return (
        <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-800/80 text-slate-300 border border-slate-700">
          ⚪ 待验活
        </span>
      );
  }
}

export const AiGatewayModal: React.FC<Props> = ({
  localInstalled = false,
  localRunning = false,
  recommendedLocalModel = '',
  hardwareTierLabel = '',
  onOpenLocalSetup,
  onClose,
  onStateChanged,
  showToast,
}) => {
  const [gw, setGw] = useState<GatewayStatePayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [copiedKey, setCopiedKey] = useState<string>('');
  const [showGwKey, setShowGwKey] = useState<boolean>(false);
  const [showPortals, setShowPortals] = useState<boolean>(false);
  const [expandedGuideId, setExpandedGuideId] = useState<string>('');
  const [showAdvancedSettings, setShowAdvancedSettings] = useState<boolean>(false);
  const [testingId, setTestingId] = useState<string>('');
  const [batchTestGroupId, setBatchTestGroupId] = useState<string>('');
  const [batchTestProgress, setBatchTestProgress] = useState<{ done: number; total: number }>({ done: 0, total: 0 });
  const batchTestCancelRef = useRef<boolean>(false);
  const [verifyingTarget, setVerifyingTarget] = useState<string>(''); // '__ALL__' or groupId
  const [savingSettings, setSavingSettings] = useState<boolean>(false);
  const [viewMode, setViewMode] = useState<'grouped' | 'flat'>('grouped');
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});

  // Settings draft
  const [portDraft, setPortDraft] = useState<number>(18178);
  const [proxyDraft, setProxyDraft] = useState<string>('');
  const [maxHistDraft, setMaxHistDraft] = useState<number>(0);
  const [timeoutDraft, setTimeoutDraft] = useState<number>(90);
  const [fastFailoverDraft, setFastFailoverDraft] = useState<number>(25);
  const [cd429Draft, setCd429Draft] = useState<number>(65);
  const [cdAuthDraft, setCdAuthDraft] = useState<number>(1800);
  const [cdErrDraft, setCdErrDraft] = useState<number>(45);
  const [retriesDraft, setRetriesDraft] = useState<number>(8);
  const [autoSaveState, setAutoSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [syncingCatalog, setSyncingCatalog] = useState<boolean>(false);
  const [copyingDiag, setCopyingDiag] = useState<boolean>(false);
  const settingsInitializedRef = useRef<boolean>(false);

  // Sub-modals
  const [showChannelModal, setShowChannelModal] = useState<boolean>(false);
  const [channelForm, setChannelForm] = useState<ChannelFormState>(EMPTY_FORM);
  const [channelError, setChannelError] = useState<string>('');
  const [fetchedModels, setFetchedModels] = useState<string[]>([]);
  const [modelFilter, setModelFilter] = useState<string>('');
  const [fetchingModels, setFetchingModels] = useState<boolean>(false);

  const [showGoogleModal, setShowGoogleModal] = useState<boolean>(false);
  const [googleTag, setGoogleTag] = useState<string>('号1');
  const [googleTagManuallyEdited, setGoogleTagManuallyEdited] = useState<boolean>(false);
  const [smartKeyFp, setSmartKeyFp] = useState<string>('');
  const [googleKey, setGoogleKey] = useState<string>('');
  const [smartManualFamily, setSmartManualFamily] = useState<string>('auto');
  const [smartBillingPaid, setSmartBillingPaid] = useState<boolean>(false);
  const [smartCfAccountInput, setSmartCfAccountInput] = useState<string>('');
  const [googleError, setGoogleError] = useState<string>('');
  const [importingGoogle, setImportingGoogle] = useState<boolean>(false);
  const [fixingGroupId, setFixingGroupId] = useState<string>('');
  const vertexJsonInputRef = useRef<HTMLInputElement | null>(null);

  const [rotateTarget, setRotateTarget] = useState<AccountGroup | null>(null);
  const [rotateNewKey, setRotateNewKey] = useState<string>('');
  const [rotateError, setRotateError] = useState<string>('');
  const [rotatingKey, setRotatingKey] = useState<boolean>(false);
  const [revealedGroupKeys, setRevealedGroupKeys] = useState<Record<string, string>>({});
  const [revealingGroupId, setRevealingGroupId] = useState<string>('');
  const [showSmartKeyPlain, setShowSmartKeyPlain] = useState<boolean>(false);
  const [showRotateKeyPlain, setShowRotateKeyPlain] = useState<boolean>(true);
  const [loadingRotateKey, setLoadingRotateKey] = useState<boolean>(false);
  const [showChannelKeyPlain, setShowChannelKeyPlain] = useState<boolean>(false);
  const [loadingChannelKey, setLoadingChannelKey] = useState<boolean>(false);

  const [showBackupModal, setShowBackupModal] = useState<boolean>(false);
  const [exportIncludeSecrets, setExportIncludeSecrets] = useState<boolean>(false);
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [importJsonText, setImportJsonText] = useState<string>('');
  const [importFileName, setImportFileName] = useState<string>('');
  const [importFileError, setImportFileError] = useState<string>('');
  const [importFilePreview, setImportFilePreview] = useState<{
    channelCount: number;
    hasSecrets: boolean;
    exportedAt: string;
  } | null>(null);
  const [importDragOver, setImportDragOver] = useState<boolean>(false);
  const [showManualJsonPaste, setShowManualJsonPaste] = useState<boolean>(false);
  const importFileInputRef = useRef<HTMLInputElement | null>(null);

  const syncDraftsFromState = (data: GatewayStatePayload) => {
    setPortDraft(data.settings.port);
    setProxyDraft(data.settings.defaultProxy || '');
    setMaxHistDraft(data.settings.maxHistoryMessages);
    setTimeoutDraft(data.settings.requestTimeout);
    setFastFailoverDraft(data.settings.fastFailoverSeconds ?? 25);
    setCd429Draft(data.settings.cooldown429Seconds);
    setCdAuthDraft(data.settings.cooldownAuthSeconds);
    setCdErrDraft(data.settings.cooldownErrorSeconds);
    setRetriesDraft(data.settings.maxRetriesPerRequest);
    settingsInitializedRef.current = true;
  };

  const fetchState = async (syncDrafts = false) => {
    try {
      const res = await fetch('/api/gateway/state');
      if (res.ok) {
        const data = await res.json();
        if (data.ok) {
          setGw(data);
          if (syncDrafts) {
            syncDraftsFromState(data);
            if ((data.channels || []).length === 0) setShowPortals(true);
          }
        }
      }
    } catch {
      // ignore transient network errors
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchState(true);
    const timer = setInterval(() => {
      void fetchState(false);
    }, 3500);
    return () => clearInterval(timer);
  }, []);

  // v0.9.6 实时计算刚粘贴 Key 的 SHA-256 指纹（本地毫秒级完成，用于粘贴瞬间秒级排重）
  useEffect(() => {
    let cancelled = false;
    const trimmed = googleKey.trim();
    if (!showGoogleModal || trimmed.length < 10) {
      setSmartKeyFp('');
      return;
    }
    void computeSha256Fingerprint12Client(trimmed).then((fp) => {
      if (!cancelled) setSmartKeyFp(fp);
    });
    return () => {
      cancelled = true;
    };
  }, [googleKey, showGoogleModal]);

  // v0.9.6 识别出厂商后自动顺延备注标签（如已有 号1 自动填 号2，已有 号1/号2 自动填 号3，彻底杜绝忘改标签覆盖旧号）
  useEffect(() => {
    if (!showGoogleModal || !gw || googleTagManuallyEdited) return;
    const detected = detectKeyProviderClient(googleKey);
    const resolvedFam =
      detected && !(detected.family === 'google_ai_studio' && smartManualFamily === 'google_vertex')
        ? detected.family
        : smartManualFamily !== 'auto'
        ? smartManualFamily
        : '';
    if (!resolvedFam) return;
    setGoogleTag(computeNextAvailableTagClient(gw.accountGroups || [], resolvedFam));
  }, [showGoogleModal, googleKey, smartManualFamily, googleTagManuallyEdited, gw?.accountGroups.length]);

  const flushAdvancedSettingsNow = async () => {
    if (!gw || !settingsInitializedRef.current) return;
    const s = gw.settings;
    const dirty =
      proxyDraft !== (s.defaultProxy || '') ||
      maxHistDraft !== s.maxHistoryMessages ||
      timeoutDraft !== s.requestTimeout ||
      fastFailoverDraft !== (s.fastFailoverSeconds ?? 25) ||
      cd429Draft !== s.cooldown429Seconds ||
      cdAuthDraft !== s.cooldownAuthSeconds ||
      cdErrDraft !== s.cooldownErrorSeconds ||
      retriesDraft !== s.maxRetriesPerRequest;
    if (!dirty) return;
    setAutoSaveState('saving');
    try {
      const res = await fetch('/api/gateway/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          defaultProxy: proxyDraft,
          maxHistoryMessages: Math.max(0, Math.min(200, Number(maxHistDraft) || 0)),
          requestTimeout: Math.max(10, Math.min(300, Number(timeoutDraft) || 90)),
          fastFailoverSeconds: fastFailoverDraft === 0 ? 0 : Math.max(10, Math.min(90, Number(fastFailoverDraft) || 25)),
          cooldown429Seconds: Math.max(5, Math.min(3600, Number(cd429Draft) || 65)),
          cooldownAuthSeconds: Math.max(30, Math.min(86400, Number(cdAuthDraft) || 1800)),
          cooldownErrorSeconds: Math.max(5, Math.min(3600, Number(cdErrDraft) || 45)),
          maxRetriesPerRequest: Math.max(1, Math.min(20, Number(retriesDraft) || 8)),
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok) {
        setGw(data);
        onStateChanged();
        setAutoSaveState('saved');
      } else {
        setAutoSaveState('idle');
      }
    } catch {
      setAutoSaveState('idle');
    }
  };

  // v0.9.6+ 高级参数修改后 700ms 防抖自动落盘（杜绝改完上下文=0/快切超时却忘点「保存参数设置」；端口改完不中途重启，仅失焦或点保存）
  useEffect(() => {
    if (!gw || !settingsInitializedRef.current) return;
    const s = gw.settings;
    const dirty =
      proxyDraft !== (s.defaultProxy || '') ||
      maxHistDraft !== s.maxHistoryMessages ||
      timeoutDraft !== s.requestTimeout ||
      fastFailoverDraft !== (s.fastFailoverSeconds ?? 25) ||
      cd429Draft !== s.cooldown429Seconds ||
      cdAuthDraft !== s.cooldownAuthSeconds ||
      cdErrDraft !== s.cooldownErrorSeconds ||
      retriesDraft !== s.maxRetriesPerRequest;
    if (!dirty) return;
    setAutoSaveState('saving');
    const t = setTimeout(() => {
      void flushAdvancedSettingsNow();
    }, 700);
    return () => clearTimeout(t);
  }, [proxyDraft, maxHistDraft, timeoutDraft, fastFailoverDraft, cd429Draft, cdAuthDraft, cdErrDraft, retriesDraft]);

  const handleCopyDiagnostics = async () => {
    setCopyingDiag(true);
    try {
      const res = await fetch('/api/gateway/diagnostics');
      const data = await res.json();
      if (!res.ok || !data?.ok || !data?.text) {
        showToast('⚠️ 生成诊断摘要失败');
        return;
      }
      await copyText('脱敏诊断摘要（零密钥，可直接发群排错）', String(data.text));
    } catch {
      showToast('⚠️ 无法连接后台服务');
    } finally {
      setCopyingDiag(false);
    }
  };

  const handleSyncCloudCatalog = async () => {
    setSyncingCatalog(true);
    try {
      const res = await fetch('/api/gateway/catalog/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ force: true }),
      });
      const data = await res.json();
      if (data && data.channels) setGw(data);
      if (res.ok && data.ok) {
        showToast(`☁️ 云端模型清单已同步最新（${data.catalog?.version || 'latest'}，更新 ${data.updatedFamilies || 0} 家厂商）`);
      } else {
        showToast(`⚠️ 暂未连上云端清单，当前继续使用本地清单（${data?.error || '网络离线'}）`);
      }
    } catch {
      showToast('⚠️ 无法连接后台服务');
    } finally {
      setSyncingCatalog(false);
    }
  };

  const copyText = async (label: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(label);
      showToast(`已复制 ${label}`);
      setTimeout(() => setCopiedKey(''), 1500);
    } catch {
      showToast('复制失败，请手动选中复制');
    }
  };

  const patchSettings = async (patch: Record<string, unknown>, okMsg?: string) => {
    setSavingSettings(true);
    try {
      const res = await fetch('/api/gateway/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        showToast(`⚠️ ${data.error || '保存设置失败'}`);
        return;
      }
      setGw(data);
      syncDraftsFromState(data);
      onStateChanged();
      if (okMsg) showToast(okMsg);
    } catch {
      showToast('⚠️ 无法连接后台服务');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleVerifyZeroCost = async (groupId = '') => {
    setVerifyingTarget(groupId || '__ALL__');
    try {
      const res = await fetch('/api/gateway/verify-all', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(groupId ? { groupId } : {}),
      });
      const data = await res.json();
      if (data.state) setGw(data.state);
      if (data.ok) {
        if (data.verifiedGroups === 0) {
          showToast('当前没有已启用的算力账号需要体检');
        } else {
          const deadTip =
            data.unavailableModels > 0 ? ` · 🚫 检出 ${data.unavailableModels} 个下架模型已自动跳过` : '';
          showToast(
            `✅ 无损体检完成：共检 ${data.verifiedGroups} 组（🟢 有效 ${data.healthy} · 🔴 失效 ${data.invalid} · 🔌 代理离线 ${data.proxyOffline}${deadTip}）`
          );
        }
      } else {
        showToast(`⚠️ 验活异常：${data.error || '请稍后重试'}`);
      }
    } finally {
      setVerifyingTarget('');
    }
  };

  const handleRegenKey = async () => {
    const res = await fetch('/api/gateway/regen-key', { method: 'POST', body: '{}' });
    const data = await res.json();
    if (res.ok && data.ok) {
      setGw(data);
      showToast('🔑 已重新生成本地接入密钥，旧密钥已失效');
    }
  };

  const handleResetCooldowns = async () => {
    const res = await fetch('/api/gateway/reset-cooldowns', { method: 'POST', body: '{}' });
    const data = await res.json();
    if (res.ok && data.ok) {
      setGw(data);
      showToast('♻️ 已重置全部渠道冷却与休眠状态');
    }
  };

  const handleResetUsage = async () => {
    const res = await fetch('/api/gateway/reset-usage', { method: 'POST', body: '{}' });
    const data = await res.json();
    if (res.ok && data.ok) {
      setGw(data);
      showToast('🧹 已清零今日统计计数');
    }
  };

  const openAddChannel = (preset?: ChannelPreset) => {
    setFetchedModels([]);
    setModelFilter('');
    setChannelError('');
    setShowChannelKeyPlain(false);
    if (preset) {
      setChannelForm({
        ...EMPTY_FORM,
        name: preset.label.split(' (')[0],
        provider: preset.provider,
        base_url: preset.baseUrl,
        model: preset.model,
        priority: preset.priority,
        daily_limit: preset.dailyLimit,
        rpm_limit: preset.rpmLimit,
        use_proxy: preset.useProxy,
      });
    } else {
      setChannelForm({ ...EMPTY_FORM });
    }
    setShowChannelModal(true);
  };

  const openEditChannel = (ch: GatewayChannel) => {
    setFetchedModels([]);
    setModelFilter('');
    setChannelError('');
    setShowChannelKeyPlain(false);
    const cfMatch = ch.base_url.match(/\/accounts\/([^/]+)\/ai\/v1/i);
    setChannelForm({
      id: ch.id,
      name: ch.name,
      provider: ch.provider,
      base_url: ch.base_url,
      api_key: '',
      model: ch.model,
      priority: ch.priority,
      daily_limit: ch.daily_limit,
      rpm_limit: ch.rpm_limit,
      enabled: ch.enabled,
      use_proxy: ch.use_proxy,
      proxy_url: ch.proxy_url,
      cfAccountId: cfMatch && cfMatch[1] !== 'YOUR_ACCOUNT_ID' ? cfMatch[1] : '',
    });
    setShowChannelModal(true);
  };

  const handleSaveChannel = async () => {
    setChannelError('');
    if (!channelForm.base_url.trim() || !channelForm.model.trim()) {
      setChannelError('请填写接口地址 (Base URL) 与模型 ID');
      return;
    }
    const res = await fetch('/api/gateway/channels', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(channelForm),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      setChannelError(data.error || '保存渠道失败');
      showToast(`⚠️ ${data.error || '保存渠道失败'}`);
      return;
    }
    setGw(data);
    setRevealedGroupKeys({});
    setShowChannelModal(false);
    onStateChanged();
    showToast(`✅ 已保存渠道【${channelForm.name || channelForm.model}】`);
  };

  const handleToggleChannel = async (ch: GatewayChannel) => {
    const res = await fetch('/api/gateway/channels/toggle', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: ch.id, enabled: !ch.enabled }),
    });
    const data = await res.json();
    if (res.ok && data.ok) {
      setGw(data);
      onStateChanged();
    }
  };

  const handleDeleteChannel = async (ch: GatewayChannel) => {
    const res = await fetch('/api/gateway/channels/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: ch.id }),
    });
    const data = await res.json();
    if (res.ok && data.ok) {
      setGw(data);
      onStateChanged();
      showToast(`🗑️ 已删除渠道【${ch.name}】`);
    }
  };

  const handleToggleGroup = async (grp: AccountGroup) => {
    const res = await fetch('/api/gateway/accounts/toggle', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ groupId: grp.groupId, enabled: !grp.enabled }),
    });
    const data = await res.json();
    if (res.ok && data.ok) {
      setGw(data);
      onStateChanged();
      showToast(`${!grp.enabled ? '✅ 已恢复账号' : '⏸️ 已暂停账号'}【${grp.title}】(${grp.channelCount} 个模型)`);
    }
  };

  const handleDeleteGroup = async (grp: AccountGroup) => {
    const res = await fetch('/api/gateway/accounts/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ groupId: grp.groupId }),
    });
    const data = await res.json();
    if (res.ok && data.ok) {
      setGw(data);
      setRevealedGroupKeys((prev) => {
        const next = { ...prev };
        delete next[grp.groupId];
        return next;
      });
      onStateChanged();
      showToast(`🗑️ 已整号删除【${grp.title}】（共移除 ${data.deletedCount} 个模型）`);
    }
  };

  const handleRotateGroupKey = async () => {
    if (!rotateTarget) return;
    setRotateError('');
    if (!rotateNewKey.trim() || rotateNewKey.trim().length < 8) {
      setRotateError('请粘贴有效的新 API Key（至少 8 位）');
      return;
    }
    setRotatingKey(true);
    try {
      const res = await fetch('/api/gateway/accounts/rotate-key', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ groupId: rotateTarget.groupId, newApiKey: rotateNewKey.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setRotateError(data.error || '更换 Key 失败');
        return;
      }
      setGw(data);
      const count = data.updatedCount;
      const title = rotateTarget.title;
      const oldGroupId = rotateTarget.groupId;
      setRevealedGroupKeys((prev) => {
        const next = { ...prev };
        delete next[oldGroupId];
        return next;
      });
      setRotateTarget(null);
      setRotateNewKey('');
      onStateChanged();
      showToast(`🔑 已一键替换【${title}】名下 ${count} 个模型的 API Key 并清除失效标记`);
    } finally {
      setRotatingKey(false);
    }
  };

  const handleBatchTestGroup = async (grp: AccountGroup) => {
    if (batchTestGroupId === grp.groupId) {
      batchTestCancelRef.current = true;
      showToast('⏹ 正在当前模型完成后停止批量测延迟...');
      return;
    }
    const queue = grp.channels.filter(
      (c) => c.enabled && c.configured && !c.auth_invalid && !c.model_unavailable && !c.daily_exhausted
    );
    if (queue.length === 0) {
      showToast(`【${grp.title}】当前没有可测延迟的模型（已自动跳过停用 / 404 下架 / 今日满额模型）`);
      return;
    }
    // 自动展开卡片，让用户实时看到每一行延迟跳出
    setExpandedGroups((prev) => ({ ...prev, [grp.groupId]: true }));
    batchTestCancelRef.current = false;
    setBatchTestGroupId(grp.groupId);
    setBatchTestProgress({ done: 0, total: queue.length });

    let passed = 0;
    let failed = 0;
    let fastestName = '';
    let fastestMs = Infinity;

    try {
      for (let i = 0; i < queue.length; i++) {
        if (batchTestCancelRef.current) break;
        const ch = queue[i];
        setTestingId(ch.id);
        try {
          const res = await fetch('/api/gateway/channels/test', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: ch.id }),
          });
          const data = await res.json();
          if (data.state) setGw(data.state);
          if (data.ok) {
            passed++;
            if (typeof data.latencyMs === 'number' && data.latencyMs < fastestMs) {
              fastestMs = data.latencyMs;
              fastestName = ch.model;
            }
          } else {
            failed++;
          }
        } catch {
          failed++;
        }
        setBatchTestProgress({ done: i + 1, total: queue.length });
        // 温柔错峰 650ms，避免瞬间并发打爆 5 RPM 免费账号
        if (i < queue.length - 1 && !batchTestCancelRef.current) {
          await new Promise((r) => setTimeout(r, 650));
        }
      }
      const fastTip = fastestName ? ` · 最快 ${fastestName} (${fastestMs}ms)` : '';
      const stopTip = batchTestCancelRef.current ? '（已手动中止）' : '';
      showToast(`⚡ 【${grp.title}】批量测延迟完成${stopTip}：${passed} 通 ${failed} 挂${fastTip}`);
    } finally {
      setTestingId('');
      setBatchTestGroupId('');
      setBatchTestProgress({ done: 0, total: 0 });
      batchTestCancelRef.current = false;
    }
  };

  const handleTestChannel = async (ch: GatewayChannel) => {
    setTestingId(ch.id);
    try {
      const res = await fetch('/api/gateway/channels/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: ch.id }),
      });
      const data = await res.json();
      if (data.state) setGw(data.state);
      if (data.ok) {
        const rlTip = data.rateLimit?.remainingRequests ? ` · 官方余量 ${data.rateLimit.remainingRequests}` : '';
        showToast(`✅ 【${ch.name}】深度测试通过 (${data.latencyMs}ms${rlTip}): ${data.preview || 'OK'}`);
      } else {
        showToast(`❌ 【${ch.name}】测试失败: ${data.error || '未知错误'}`);
      }
    } finally {
      setTestingId('');
    }
  };

  const handleFetchModels = async () => {
    if (!channelForm.base_url.trim()) {
      setChannelError('请先填写接口地址 (Base URL)');
      return;
    }
    setFetchingModels(true);
    try {
      const res = await fetch('/api/gateway/channels/fetch-models', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channelId: channelForm.id || undefined,
          base_url: channelForm.base_url,
          api_key: channelForm.api_key,
          use_proxy: channelForm.use_proxy,
          proxy_url: channelForm.proxy_url,
        }),
      });
      const data = await res.json();
      if (data.ok && Array.isArray(data.models)) {
        setFetchedModels(data.models);
        showToast(data.note || `🔍 已拉取 ${data.models.length} 个可用模型`);
      } else {
        showToast(`⚠️ 拉取模型失败: ${data.error || '请检查地址、Key 或代理'}`);
      }
    } finally {
      setFetchingModels(false);
    }
  };

  const handleFixGroupProvider = async (grp: AccountGroup) => {
    setFixingGroupId(grp.groupId);
    try {
      const res = await fetch('/api/gateway/accounts/fix-provider', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ groupId: grp.groupId }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        showToast(`⚠️ ${data.error || '纠正厂商失败'}`);
        return;
      }
      setGw(data);
      setRevealedGroupKeys((prev) => {
        const next = { ...prev };
        delete next[grp.groupId];
        return next;
      });
      onStateChanged();
      showToast(`✨ 已自动将该 Key 纠正为【${data.fixedToName}】（已生成 ${data.added} 个匹配模型）`);
    } finally {
      setFixingGroupId('');
    }
  };

  const handleRevealGroupKey = async (grp: AccountGroup, e: React.MouseEvent) => {
    e.stopPropagation();
    if (revealedGroupKeys[grp.groupId]) {
      setRevealedGroupKeys((prev) => {
        const next = { ...prev };
        delete next[grp.groupId];
        return next;
      });
      return;
    }
    setRevealingGroupId(grp.groupId);
    try {
      const res = await fetch('/api/gateway/accounts/reveal-key', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ groupId: grp.groupId }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        setRevealedGroupKeys((prev) => ({ ...prev, [grp.groupId]: data.apiKey || '' }));
      } else {
        showToast(`⚠️ ${data.error || '读取密钥失败'}`);
      }
    } finally {
      setRevealingGroupId('');
    }
  };

  const openRotateKeyModal = async (grp: AccountGroup) => {
    setRotateTarget(grp);
    setRotateNewKey('');
    setRotateError('');
    setShowRotateKeyPlain(true);
    setLoadingRotateKey(true);
    try {
      const res = await fetch('/api/gateway/accounts/reveal-key', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ groupId: grp.groupId }),
      });
      const data = await res.json();
      if (res.ok && data.ok && typeof data.apiKey === 'string') {
        setRotateNewKey(data.apiKey);
      }
    } catch {}
    setLoadingRotateKey(false);
  };

  const handleLoadChannelKey = async () => {
    if (!channelForm.id) return;
    setLoadingChannelKey(true);
    try {
      const res = await fetch('/api/gateway/accounts/reveal-key', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ channelId: channelForm.id }),
      });
      const data = await res.json();
      if (res.ok && data.ok && typeof data.apiKey === 'string') {
        setChannelForm((p) => ({ ...p, api_key: data.apiKey }));
        setShowChannelKeyPlain(true);
      } else {
        showToast(`⚠️ ${data.error || '读取原 Key 失败'}`);
      }
    } finally {
      setLoadingChannelKey(false);
    }
  };

  const handleToggleGroupBillingTier = async (grp: AccountGroup) => {
    const nextTier = grp.billingTier === 'paid' ? 'free' : 'paid';
    const res = await fetch('/api/gateway/accounts/billing-tier', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ groupId: grp.groupId, billingTier: nextTier }),
    });
    const data = await res.json();
    if (res.ok && data.ok) {
      setGw(data);
      onStateChanged();
      showToast(
        nextTier === 'paid'
          ? `💎 已将【${grp.title}】划入付费商业池（不限每日次数）`
          : `🟢 已将【${grp.title}】切回免费池`
      );
    } else {
      showToast(`⚠️ ${data.error || '切换池类型失败'}`);
    }
  };

  const handleUploadVertexJsonFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 512 * 1024) {
      setGoogleError('JSON 文件体积过大，请确认选择的是 Google Cloud 服务账号私钥 .json 文件');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const txt = String(reader.result || '').trim();
      const sa = parseVertexSaJsonClient(txt);
      if (!sa) {
        setGoogleError('未识别为有效的 Google Cloud 服务账号 JSON（需包含 type="service_account"、project_id、client_email 与 private_key）');
        return;
      }
      setGoogleKey(txt);
      setSmartManualFamily('google_vertex');
      setSmartBillingPaid(true);
      setGoogleError('');
      showToast(`✅ 已读取 Vertex 服务账号 JSON：${sa.project_id}`);
    };
    reader.readAsText(file, 'utf-8');
  };

  const handleImportGoogle7 = async () => {
    setGoogleError('');
    if (!googleKey.trim()) {
      setGoogleError('请粘贴 API Key 或点击上方导入 Google Cloud Vertex .json 文件');
      return;
    }
    const detected = detectKeyProviderClient(googleKey);
    const chosenFamily =
      detected && !(detected.family === 'google_ai_studio' && smartManualFamily === 'google_vertex')
        ? detected.family
        : smartManualFamily;
    if (!detected && (!chosenFamily || chosenFamily === 'auto')) {
      setGoogleError('这把 Key 没有唯一厂商前缀（如 Mistral / Cohere / SambaNova），请在下方点选所属公司后再导入。');
      return;
    }
    const effectiveBillingTier =
      INHERENTLY_PAID_FAMILIES_CLIENT.has(chosenFamily) || smartBillingPaid ? 'paid' : 'free';
    setImportingGoogle(true);
    try {
      const res = await fetch('/api/gateway/channels/smart-import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          apiKey: googleKey.trim(),
          tag: googleTag.trim(),
          providerFamily: chosenFamily,
          billingTier: effectiveBillingTier,
          cfAccountId: chosenFamily === 'cloudflare' ? extractCfAccountIdClient(smartCfAccountInput) || smartCfAccountInput.trim() : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setGoogleError(data.error || '导入失败');
        return;
      }
      setGw(data);
      setShowGoogleModal(false);
      setGoogleKey('');
      setSmartKeyFp('');
      setGoogleTagManuallyEdited(false);
      setSmartManualFamily('auto');
      setSmartBillingPaid(false);
      setSmartCfAccountInput('');
      onStateChanged();
      const tierTag = data.billingTier === 'paid' ? '💎 付费商业池' : '🟢 免费池';
      const autoVtxHint = data.autoSwitchedToVertex ? '（已自动识别为 Google Cloud Vertex Key）' : '';
      const renameHint = data.autoRenamedFrom
        ? `（原标签 ${data.autoRenamedFrom} 已有其他密钥，已自动顺延新建为【${data.assignedTag}】避免覆盖）`
        : '';
      showToast(
        `⚡ 已导入【${data.providerName}${data.assignedTag ? ` · ${data.assignedTag}` : ''}】→ ${tierTag}${autoVtxHint}${renameHint}（新增 ${data.added} 个模型）`
      );
    } finally {
      setImportingGoogle(false);
    }
  };

  const handleExportConfig = async () => {
    const res = await fetch('/api/gateway/config/export', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ includeSecrets: exportIncludeSecrets }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      showToast('⚠️ 导出配置失败');
      return;
    }
    const blob = new Blob([JSON.stringify(data.bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `relaydesk-ai-gateway-${exportIncludeSecrets ? 'with-keys' : 'safe-template'}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(exportIncludeSecrets ? '⬇️ 已导出个人完整备份（含明文 Key，切勿发给他人）' : '⬇️ 已导出团队安全模板 JSON（不含任何 Key）');
  };

  const parseBackupPreview = (text: string) => {
    const parsed = JSON.parse(text);
    const channels = Array.isArray(parsed?.channels) ? parsed.channels : [];
    const hasSecrets =
      Boolean(parsed?.includeSecrets) ||
      Boolean(parsed?.settings?.gatewayApiKey) ||
      channels.some((c: Record<string, unknown>) => Boolean(c?.api_key));
    return {
      parsed,
      preview: {
        channelCount: channels.length,
        hasSecrets,
        exportedAt: typeof parsed?.exportedAt === 'string' ? parsed.exportedAt.slice(0, 10) : '',
      },
    };
  };

  const handleLoadBackupFile = async (file: File | null | undefined) => {
    if (!file) return;
    setImportFileError('');
    try {
      const text = await file.text();
      const { preview } = parseBackupPreview(text);
      setImportJsonText(text);
      setImportFileName(file.name);
      setImportFilePreview(preview);
    } catch {
      setImportFileError(`文件【${file.name}】不是合法的 JSON 配置文件，请确认选择的是从本软件导出的 .json 文件`);
      setImportFileName('');
      setImportFilePreview(null);
      setImportJsonText('');
    } finally {
      if (importFileInputRef.current) importFileInputRef.current.value = '';
    }
  };

  const handleImportConfig = async () => {
    setImportFileError('');
    let parsed;
    try {
      parsed = JSON.parse(importJsonText);
    } catch {
      setImportFileError('JSON 格式有误，请重新选择合法的 .json 备份文件');
      return;
    }
    const res = await fetch('/api/gateway/config/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: importMode, bundle: parsed }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      setImportFileError(data.error || '导入失败');
      showToast(`⚠️ ${data.error || '导入失败'}`);
      return;
    }
    setGw(data);
    syncDraftsFromState(data);
    setShowBackupModal(false);
    setImportJsonText('');
    setImportFileName('');
    setImportFilePreview(null);
    setShowManualJsonPaste(false);
    onStateChanged();
    showToast(`✅ 配置导入成功（共处理 ${data.importedCount} 个渠道，原配置已自动备份为 .bak）`);
  };

  const filteredModels = useMemo(() => {
    const kw = modelFilter.trim().toLowerCase();
    if (!kw) return fetchedModels.slice(0, 40);
    return fetchedModels.filter((m) => m.toLowerCase().includes(kw)).slice(0, 40);
  }, [fetchedModels, modelFilter]);

  const ammo = gw?.ammoDashboard;
  const ammoRemainPct =
    ammo && ammo.cloudDailyLimitTotal > 0
      ? Math.min(100, Math.round((ammo.cloudDailyRemaining / ammo.cloudDailyLimitTotal) * 100))
      : 0;

  const renderChannelRow = (ch: GatewayChannel) => {
    const pct =
      ch.daily_limit > 0
        ? Math.min(100, Math.round((ch.today_requests / ch.daily_limit) * 100))
        : 0;
    return (
      <div
        key={ch.id}
        className={`p-2.5 rounded-xl border transition flex flex-wrap items-center justify-between gap-2.5 ${
          !ch.enabled
            ? 'bg-navy-950/50 border-slate-800/60 opacity-60'
            : ch.health_state === 'auth_invalid'
            ? 'bg-rose-500/5 border-rose-500/40'
            : ch.daily_exhausted || ch.cooldown_left_sec > 0
            ? 'bg-amber-500/5 border-amber-500/35'
            : 'bg-navy-950 border-slate-800'
        }`}
      >
        <div className="space-y-1 min-w-[240px] flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30">
              P{ch.priority}
            </span>
            <span className="text-xs font-semibold text-white">{ch.name}</span>
            <code className="text-[11px] text-mint-300 bg-navy-900 px-1.5 py-0.5 rounded border border-slate-800">
              {ch.model}
            </code>
            {renderHealthBadge(ch.health_state)}
            {ch.cooldown_left_sec > 0 && !ch.daily_exhausted && !ch.auth_invalid && (
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-orange-500/20 text-orange-300 font-semibold">
                {ch.cooldown_left_sec}s
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
            <span>
              今日 RPD: <strong className="text-slate-200">{ch.today_requests}</strong>
              {ch.daily_limit > 0 ? ` / ${ch.daily_limit}` : ' / 不限'}
            </span>
            <span>
              RPM: <strong className="text-slate-200">{ch.rpm_used}</strong>
              {ch.rpm_limit > 0 ? ` / ${ch.rpm_limit}` : ' / 不限'}
            </span>
            {ch.live_quota?.remainingRequests && (
              <span className="text-mint-300">
                官方余量: <strong>{ch.live_quota.remainingRequests}</strong>
                {ch.live_quota.limitRequests ? `/${ch.live_quota.limitRequests}` : ''}
              </span>
            )}
            {ch.last_latency_ms > 0 && <span>{ch.last_latency_ms}ms</span>}
            {ch.health_detail && (
              <span
                className={`truncate max-w-[320px] ${
                  ch.health_state === 'auth_invalid' || ch.health_state === 'error'
                    ? 'text-rose-300'
                    : ch.health_state === 'daily_exhausted'
                    ? 'text-amber-300'
                    : 'text-slate-400'
                }`}
                title={ch.health_detail}
              >
                {ch.health_detail}
              </span>
            )}
          </div>

          {ch.daily_limit > 0 && (
            <div className="w-48 h-1.5 bg-slate-800 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all ${
                  pct >= 95 ? 'bg-rose-400' : pct >= 70 ? 'bg-amber-400' : 'bg-mint-400'
                }`}
                style={{ width: `${pct}%` }}
              />
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={() => void copyText(`锁定模型名 ch:${ch.name}`, `ch:${ch.name}`)}
            className="px-2 py-1 rounded-lg text-[11px] bg-navy-900 border border-slate-700 hover:border-slate-500 text-slate-300"
            title="复制此渠道专属锁定模型名，在外部软件填写可强制固定走此模型不切换"
          >
            锁定模型名
          </button>
          <button
            disabled={testingId === ch.id || batchTestGroupId !== ''}
            onClick={() => void handleTestChannel(ch)}
            className="px-2 py-1 rounded-lg text-[11px] bg-sky-500/15 border border-sky-500/40 text-sky-300 hover:bg-sky-500 hover:text-white transition flex items-center gap-1 disabled:opacity-50"
            title="单测此模型真实出字与响应延迟（消耗 1 次额度）"
          >
            {testingId === ch.id ? <RefreshCw className="w-3 h-3 animate-spin" /> : <Play className="w-3 h-3" />}
            测延迟
          </button>
          <button
            onClick={() => void handleToggleChannel(ch)}
            className={`px-2 py-1 rounded-lg text-[11px] border transition ${
              ch.enabled
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                : 'bg-slate-800 border-slate-700 text-slate-400'
            }`}
          >
            {ch.enabled ? '启用' : '停用'}
          </button>
          <button
            onClick={() => openEditChannel(ch)}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
            title="编辑"
          >
            <Edit3 className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => void handleDeleteChannel(ch)}
            className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/25 text-rose-400"
            title="删除"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-navy-900 border border-slate-700 rounded-2xl w-full max-w-5xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        {/* 顶栏 */}
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between bg-navy-950/70">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-mint-400/15 border border-mint-400/35 flex items-center justify-center">
              <Network className="w-5 h-5 text-mint-400" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-white">
                  AI 算力中心 · 多源免费池与本地 OpenAI 接口共享
                </h2>
                {gw?.runtime?.listening ? (
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-semibold">
                    ● 运行中 :{gw.runtime.activePort}
                  </span>
                ) : (
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-400 border border-slate-700">
                    已暂停监听
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400">
                云端免费 API 优先 → 本机模型自动静默兜底 · 所有 Key 经 Windows DPAPI 硬件用户级加密存储
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={copyingDiag}
              onClick={() => void handleCopyDiagnostics()}
              className="px-2.5 py-1.5 rounded-lg text-xs bg-navy-950 border border-slate-700 text-sky-200 hover:border-sky-400/60 transition flex items-center gap-1 disabled:opacity-50"
              title="一键复制 100% 不含任何密钥的脱敏运行体检摘要，发群即可 3 秒排错"
            >
              <Copy className="w-3.5 h-3.5 text-sky-400" /> {copyingDiag ? '生成中...' : '复制诊断'}
            </button>
            <button
              onClick={() => setShowBackupModal(true)}
              className="px-2.5 py-1.5 rounded-lg text-xs bg-navy-950 border border-slate-700 text-slate-200 hover:border-mint-400/60 transition flex items-center gap-1"
            >
              <Download className="w-3.5 h-3.5 text-mint-400" /> 导入 / 导出配置
            </button>
            <button
              onClick={handleResetCooldowns}
              className="px-2.5 py-1.5 rounded-lg text-xs bg-navy-950 border border-slate-700 text-slate-200 hover:border-amber-400/60 transition flex items-center gap-1"
              title="立即清除全部渠道的冷却与当日休眠标记"
            >
              <RotateCcw className="w-3.5 h-3.5 text-amber-400" /> 重置冷却
            </button>
            <button
              onClick={handleResetUsage}
              className="px-2.5 py-1.5 rounded-lg text-xs bg-navy-950 border border-slate-700 text-slate-200 hover:border-slate-500 transition"
            >
              清零今日计数
            </button>
            <button
              onClick={() => void fetchState(false)}
              className="p-1.5 rounded-lg bg-navy-950 border border-slate-700 text-slate-300 hover:text-white transition"
              title="立即刷新状态"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* 主体滚动区 */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {loading || !gw || !ammo ? (
            <div className="py-16 text-center text-sm text-slate-400">正在加载 AI 算力中心状态...</div>
          ) : (
            <>
              {/* 0. 新手 30 秒激活引导（0 渠道时） OR 今日云端总弹药库仪表盘（已有渠道时） */}
              {gw.channels.length === 0 ? (
                <div className="bg-gradient-to-r from-emerald-500/15 via-navy-950 to-sky-500/15 border border-emerald-400/45 rounded-xl p-5 space-y-3.5">
                  <div className="space-y-1">
                    <div className="text-base font-bold text-white flex items-center gap-2">
                      <Zap className="w-5 h-5 text-emerald-400" />
                      欢迎使用 RelayDesk · 30 秒激活免费云端 AI 引擎
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      无需等待下载几个 GB 的本地大模型！直接粘贴任意免费平台 Key（Google / Groq / Cloudflare / 英伟达 / OpenRouter），系统自动识别厂商并立即启用；如需断网或额度耗尽时自动无感接管，也可一键检测电脑配置安装本地模型兜底。
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      onClick={() => {
                        setGoogleError('');
                        setGoogleKey('');
                        setSmartKeyFp('');
                        setGoogleTagManuallyEdited(false);
                        setGoogleTag(computeNextAvailableTagClient(gw.accountGroups || [], ''));
                        setSmartCfAccountInput('');
                        setSmartManualFamily('auto');
                        setSmartBillingPaid(false);
                        setShowSmartKeyPlain(false);
                        setShowGoogleModal(true);
                      }}
                      className="px-4 py-2 rounded-xl text-xs font-bold bg-emerald-400 hover:bg-emerald-300 text-navy-950 transition flex items-center gap-1.5 shadow-md"
                    >
                      <Zap className="w-4 h-4" />
                      极速接入 Key（自动识厂商）
                    </button>
                    <button
                      onClick={() => setShowPortals(true)}
                      className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-navy-900 border border-slate-700 hover:border-amber-400/60 text-amber-200 transition"
                    >
                      还没有 Key？查看免费平台目录 ↓
                    </button>
                    {onOpenLocalSetup && !localInstalled && (
                      <button
                        onClick={onOpenLocalSetup}
                        className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-sky-500/15 border border-sky-400/45 hover:bg-sky-500/25 text-sky-200 transition flex items-center gap-1.5"
                        title="先检测本机显卡与内存，再按硬件推荐最合适的本地兜底模型"
                      >
                        <ShieldCheck className="w-4 h-4 text-sky-300" />
                        检测电脑配置 · 一键安装本地模型兜底
                      </button>
                    )}
                    {localInstalled && (
                      <span className="px-3 py-1.5 rounded-xl text-xs bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 flex items-center gap-1.5">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        本机兜底已就绪（{gw.settings.activeLocalModel}）
                      </span>
                    )}
                  </div>
                </div>
              ) : (
                <div className="bg-gradient-to-r from-emerald-500/10 via-navy-950 to-sky-500/10 border border-emerald-500/35 rounded-xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-white flex items-center gap-2">
                          <Cpu className="w-4 h-4 text-mint-400" />
                          今日云端算力总览（云端优先 → 本机自动兜底）
                        </span>
                        {localInstalled ? (
                          <button
                            onClick={onOpenLocalSetup}
                            className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 hover:bg-emerald-500/25 transition inline-flex items-center gap-1"
                            title="点击查看本机硬件体检或切换本地兜底模型"
                          >
                            <ShieldCheck className="w-3 h-3" />
                            本机兜底{localRunning ? '就绪' : '已装'} ({gw.settings.activeLocalModel})
                          </button>
                        ) : (
                          onOpenLocalSetup && (
                            <button
                              onClick={onOpenLocalSetup}
                              className="text-[11px] px-2.5 py-0.5 rounded-full bg-sky-500/15 text-sky-200 border border-sky-400/45 hover:bg-sky-500/25 transition inline-flex items-center gap-1 font-medium"
                              title="先检测本机 CPU/内存/显卡并推荐型号，避免云端额度耗尽或断网时中断"
                            >
                              <ShieldCheck className="w-3 h-3 text-sky-300" />
                              未装本机兜底 · 检测配置一键安装
                              {recommendedLocalModel ? ` (推荐 ${recommendedLocalModel})` : ''}
                            </button>
                          )
                        )}
                      </div>
                      <p className="text-[11px] text-slate-400">
                        无损体检仅调用各平台模型清单或余额接口，0 对话额度消耗并自动排查下架模型；若本机代理断线，自动保护 Key 不被误杀并静默切本机兜底。
                        {!localInstalled && hardwareTierLabel ? ` 当前本机体检档位：${hardwareTierLabel}。` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={syncingCatalog}
                        onClick={() => void handleSyncCloudCatalog()}
                        className="px-2.5 py-2 rounded-xl text-[11px] font-semibold bg-navy-900 border border-slate-700 hover:border-sky-400/60 text-sky-200 transition flex items-center gap-1 disabled:opacity-50"
                        title={`当前模型清单版本：${gw.catalog?.version || '内置'}（${gw.catalog?.source === 'cloud' ? '云端最新' : gw.catalog?.source === 'cache' ? '本地缓存' : '内置基线'}），点击立即拉取云端最新模型列表`}
                      >
                        <RefreshCw className={`w-3 h-3 ${syncingCatalog ? 'animate-spin' : ''}`} />
                        {syncingCatalog ? '同步清单中...' : `同步云端清单${gw.catalog?.updatedAt ? ` (${gw.catalog.updatedAt.slice(5)})` : ''}`}
                      </button>
                      <button
                        disabled={verifyingTarget !== ''}
                        onClick={() => void handleVerifyZeroCost('')}
                        className="px-3.5 py-2 rounded-xl text-xs font-bold bg-mint-400 hover:bg-mint-300 text-navy-950 transition flex items-center gap-1.5 shadow-md disabled:opacity-60 shrink-0"
                      >
                        {verifyingTarget === '__ALL__' ? (
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <HeartPulse className="w-3.5 h-3.5" />
                        )}
                        {verifyingTarget === '__ALL__' ? '正在批量无损体检...' : '一键全量无损体检'}
                      </button>
                    </div>
                  </div>

                  {ammo.proxyOfflineWarning && (
                    <div className="px-3 py-2 rounded-lg bg-sky-500/15 border border-sky-400/40 text-xs text-sky-200 flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 text-sky-300 shrink-0" />
                      <span>{ammo.proxyOfflineMessage}</span>
                    </div>
                  )}

                  {(ammo.p1ExhaustedWarning || ammo.slowDegradedWarning) && ammo.degradedReason && (
                    <div className="px-3 py-2 rounded-lg bg-amber-500/15 border border-amber-400/50 text-xs text-amber-100 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0" />
                        <span className="leading-relaxed">{ammo.degradedReason}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setGoogleError('');
                          setGoogleKey('');
                          setSmartKeyFp('');
                          setGoogleTagManuallyEdited(false);
                          setGoogleTag(computeNextAvailableTagClient(gw.accountGroups || [], 'google_ai_studio'));
                          setSmartCfAccountInput('');
                          setSmartManualFamily('google_ai_studio');
                          setSmartBillingPaid(false);
                          setShowSmartKeyPlain(false);
                          setShowGoogleModal(true);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-navy-950 font-bold text-[11px] shrink-0 transition"
                      >
                        ⚡ 补 1 把免费 Google Key
                      </button>
                    </div>
                  )}

                  {ammo.smartProviderAdvice && (
                    <div className="px-3 py-1.5 rounded-lg bg-navy-900/90 border border-slate-700/80 text-[11px] text-slate-300 flex items-center gap-2">
                      <span className="shrink-0">💡</span>
                      <span className="leading-relaxed">{ammo.smartProviderAdvice}</span>
                    </div>
                  )}

                  {/* 免费 / 付费三档傻瓜调度策略（顺序：免费模式[默认] → 省钱模式 → 效果模式） */}
                  {(() => {
                    const currentCostMode: CostMode = gw.settings.costMode || 'free_only';
                    const modes: { id: CostMode; title: string; badge?: string; desc: string; activeCls: string }[] = [
                      {
                        id: 'free_only',
                        title: '🛡️ 免费模式',
                        badge: '默认推荐',
                        desc: '仅使用免费池，彻底锁定不花一分钱',
                        activeCls: 'bg-emerald-500/15 border-emerald-400/70 text-emerald-200 ring-1 ring-emerald-400/35',
                      },
                      {
                        id: 'free_first',
                        title: '💰 省钱模式',
                        desc: '免费优先，免费池耗尽自动切付费保底',
                        activeCls: 'bg-amber-500/15 border-amber-400/70 text-amber-200 ring-1 ring-amber-400/35',
                      },
                      {
                        id: 'paid_first',
                        title: '🚀 效果模式',
                        desc: '付费旗舰优先，免费备用',
                        activeCls: 'bg-sky-500/15 border-sky-400/70 text-sky-200 ring-1 ring-sky-400/35',
                      },
                    ];
                    return (
                      <div className="space-y-2">
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                          {modes.map((m) => {
                            const active = currentCostMode === m.id;
                            return (
                              <button
                                key={m.id}
                                type="button"
                                disabled={savingSettings}
                                onClick={() => {
                                  if (!active) {
                                    void patchSettings(
                                      { costMode: m.id },
                                      `✅ 已切换为【${m.title}】：${m.desc}`
                                    );
                                  }
                                }}
                                className={`text-left px-3 py-2.5 rounded-xl border transition ${
                                  active
                                    ? m.activeCls
                                    : 'bg-navy-900/70 border-slate-800 text-slate-300 hover:border-slate-600'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-1.5">
                                  <span className="text-xs font-bold">{m.title}</span>
                                  {m.badge && (
                                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-400/20 text-emerald-300 font-semibold">
                                      {m.badge}
                                    </span>
                                  )}
                                  {active && !m.badge && (
                                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/10 font-semibold">
                                      当前生效
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] opacity-85 mt-1 leading-snug">{m.desc}</div>
                              </button>
                            );
                          })}
                        </div>
                        {(ammo.paidLockedByMode || 0) > 0 && (
                          <div className="px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-[11px] text-emerald-300 flex items-center justify-between gap-2">
                            <span>
                              🔒 当前处于「🛡️ 免费模式」，已为您安全锁定 <strong>{ammo.paidLockedByMode}</strong> 组付费商业账号（0 扣费）；需要保底或旗舰效果时，点上方「💰 省钱模式」或「🚀 效果模式」即可立即启用。
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                    <div className="md:col-span-5 bg-navy-900/90 border border-slate-800 rounded-xl p-3 space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-400">今日估算剩余云端次数</span>
                        <span className="font-mono font-bold text-mint-300">
                          {ammo.cloudDailyLimitTotal > 0
                            ? `${ammo.cloudDailyRemaining} / ${ammo.cloudDailyLimitTotal} 次`
                            : ammo.unlimitedCloudCount > 0
                            ? '不限日额渠道就绪'
                            : '尚未配置云端 Key'}
                        </span>
                      </div>
                      <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className={`h-full transition-all ${
                            ammoRemainPct <= 15 && ammo.cloudDailyLimitTotal > 0
                              ? 'bg-rose-400'
                              : ammoRemainPct <= 35 && ammo.cloudDailyLimitTotal > 0
                              ? 'bg-amber-400'
                              : 'bg-gradient-to-r from-emerald-400 to-mint-400'
                          }`}
                          style={{ width: `${ammo.cloudDailyLimitTotal > 0 ? ammoRemainPct : ammo.unlimitedCloudCount > 0 ? 100 : 0}%` }}
                        />
                      </div>
                      {ammo.unlimitedCloudCount > 0 && ammo.cloudDailyLimitTotal > 0 && (
                        <div className="text-[10px] text-emerald-300">
                          + 另有 {ammo.unlimitedCloudCount} 条不限日额云端通道（如 NVIDIA NIM）随时可用
                        </div>
                      )}
                    </div>

                    <div className="md:col-span-7 grid grid-cols-4 gap-2 text-center">
                      <div className="bg-navy-900/90 border border-slate-800 rounded-xl py-2 px-2">
                        <div className="text-[11px] text-slate-400">🟢 可用 Key 组</div>
                        <div className="text-base font-extrabold text-emerald-400 mt-0.5">{ammo.healthyAccounts}</div>
                      </div>
                      <div className="bg-navy-900/90 border border-slate-800 rounded-xl py-2 px-2">
                        <div className="text-[11px] text-slate-400">🟡 满额/冷却</div>
                        <div className="text-base font-extrabold text-amber-300 mt-0.5">{ammo.exhaustedOrCoolingAccounts}</div>
                      </div>
                      <div className="bg-navy-900/90 border border-slate-800 rounded-xl py-2 px-2">
                        <div className="text-[11px] text-slate-400">🔴 失效需换</div>
                        <div className="text-base font-extrabold text-rose-400 mt-0.5">{ammo.invalidAccounts}</div>
                      </div>
                      <div className="bg-navy-900/90 border border-slate-800 rounded-xl py-2 px-2">
                        <div className="text-[11px] text-slate-400">今日成功调度</div>
                        <div className="text-base font-extrabold text-white mt-0.5">
                          {gw.summary.totalSuccess}
                          <span className="text-[10px] text-slate-500 font-normal">/{gw.summary.totalRequests}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* 1. 对外统一接入信息（OpenAI 兼容接口分享） */}
              <div className="bg-navy-950 border border-slate-800 rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                      <Globe className="w-4 h-4 text-sky-400" />
                      1. 本地 OpenAI 标准接口共享
                    </h3>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      将下方三项填入任意支持 OpenAI 接口的外部工具（100% 透传外部软件自身规则）；模型填 <code className="text-emerald-300">auto</code> 即可自动“云端优先 + 本机 Ollama 兜底”。
                    </p>
                  </div>
                  <div className="flex items-center gap-3 text-xs">
                    <label className="flex items-center gap-1.5 cursor-pointer text-slate-200">
                      <input
                        type="checkbox"
                        checked={gw.settings.enabled}
                        onChange={(e) =>
                          void patchSettings(
                            { enabled: e.target.checked },
                            e.target.checked ? '✅ 已开启对外模型接口网关' : '⏸️ 已关闭对外模型接口监听'
                          )
                        }
                        className="accent-mint-400"
                      />
                      启用对外接口
                    </label>
                    <label
                      className="flex items-center gap-1.5 cursor-pointer text-slate-200"
                      title="默认仅本机 127.0.0.1 安全零弹窗；开启后允许同一局域网其他电脑通过内网 IP 调用并强制校验 API Key"
                    >
                      <input
                        type="checkbox"
                        checked={gw.settings.allowLan}
                        onChange={(e) =>
                          void patchSettings(
                            { allowLan: e.target.checked, requireApiKey: e.target.checked ? true : gw.settings.requireApiKey },
                            e.target.checked
                              ? '🌐 已开启局域网共享（已自动强制开启 API Key 鉴权）'
                              : '🔒 已切回仅本机 127.0.0.1 监听'
                          )
                        }
                        className="accent-sky-400"
                      />
                      允许局域网共享
                    </label>
                  </div>
                </div>

                {gw.runtime.lastError && (
                  <div className="px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-300">
                    ⚠️ {gw.runtime.lastError}
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div className="bg-navy-900 border border-slate-800 rounded-xl p-3 space-y-1.5">
                    <div className="text-[11px] text-slate-400 font-medium">接口地址 (Base URL)</div>
                    <div className="flex items-center gap-1.5">
                      <code className="flex-1 text-xs font-mono text-mint-300 bg-navy-950 px-2.5 py-1.5 rounded-lg border border-slate-800 truncate">
                        {gw.runtime.baseUrl}
                      </code>
                      <button
                        onClick={() => void copyText('Base URL', gw.runtime.baseUrl)}
                        className="px-2.5 py-1.5 rounded-lg text-xs bg-slate-800 hover:bg-slate-700 text-white transition shrink-0 flex items-center gap-1"
                      >
                        {copiedKey === 'Base URL' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                        复制
                      </button>
                    </div>
                  </div>

                  <div className="bg-navy-900 border border-slate-800 rounded-xl p-3 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] text-slate-400 font-medium">本地接入密钥</span>
                      <button onClick={handleRegenKey} className="text-[10px] text-amber-300 hover:text-amber-200 underline">
                        重置密钥
                      </button>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <code className="flex-1 text-xs font-mono text-slate-200 bg-navy-950 px-2.5 py-1.5 rounded-lg border border-slate-800 truncate">
                        {showGwKey
                          ? gw.settings.gatewayApiKey
                          : `${gw.settings.gatewayApiKey.slice(0, 7)}••••••••••••${gw.settings.gatewayApiKey.slice(-4)}`}
                      </code>
                      <button
                        onClick={() => setShowGwKey((v) => !v)}
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
                        title={showGwKey ? '隐藏' : '显示'}
                      >
                        {showGwKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        onClick={() => void copyText('API Key', gw.settings.gatewayApiKey)}
                        className="px-2.5 py-1.5 rounded-lg text-xs bg-slate-800 hover:bg-slate-700 text-white transition shrink-0 flex items-center gap-1"
                      >
                        {copiedKey === 'API Key' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                        复制
                      </button>
                    </div>
                  </div>

                  <div className="bg-navy-900 border border-slate-800 rounded-xl p-3 space-y-1.5">
                    <div className="text-[11px] text-slate-400 font-medium">推荐模型名（云端优先 + 本机兜底）</div>
                    <div className="flex items-center gap-1.5">
                      <code className="flex-1 text-xs font-mono text-emerald-300 bg-navy-950 px-2.5 py-1.5 rounded-lg border border-slate-800">
                        auto
                      </code>
                      <button
                        onClick={() => void copyText('模型名', 'auto')}
                        className="px-2.5 py-1.5 rounded-lg text-xs bg-slate-800 hover:bg-slate-700 text-white transition shrink-0 flex items-center gap-1"
                      >
                        {copiedKey === '模型名' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                        复制
                      </button>
                    </div>
                  </div>
                </div>

                {/* 外部对接回复语言锁（防弱模型被中文规则带偏回中文） */}
                {(() => {
                  const langOpts = gw.outputLanguageOptions || [];
                  const curLang = gw.settings.externalOutputLang || 'off';
                  const curOpt = langOpts.find((o) => o.code === curLang);
                  const modeOpts = langOpts.filter((o) => o.group === 'mode');
                  const prioOpts = langOpts.filter((o) => o.group === 'priority');
                  const globalOpts = langOpts.filter((o) => o.group === 'global');
                  const isLocked = curLang !== 'off';
                  return (
                    <div
                      className={`rounded-xl border p-3 flex flex-wrap items-center justify-between gap-3 transition ${
                        isLocked
                          ? 'bg-emerald-500/10 border-emerald-400/50'
                          : 'bg-navy-900 border-slate-800'
                      }`}
                    >
                      <div className="space-y-0.5 flex-1 min-w-[240px]">
                        <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-white">
                          <span>🔒 外部对接回复语言锁（防回中文防火墙）</span>
                          {isLocked ? (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/45 font-semibold">
                              {curLang === 'auto' ? '🤖 智能跟随外语生效中' : `已锁定：${curOpt?.label || curLang}`}
                            </span>
                          ) : (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-400 border border-slate-700 font-medium">
                              已关闭 · 原样透传
                            </span>
                          )}
                          {(gw.summary.languageRewrites || 0) > 0 && (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-200 border border-amber-400/45 font-semibold">
                              🛡️ 今日已拦截改写 {gw.summary.languageRewrites} 次中文
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-400 leading-relaxed">
                          外部软件的中文规则无需改动：选择目标外语后仅锁定给客户看的正文（自动放行 JSON、tool_calls 与 tag / &lt;停止聊天&gt; 等流程指令，不卡流程）；若正文漏汉字自动静默重译。
                        </p>
                      </div>
                      <div className="shrink-0 flex items-center gap-2">
                        <select
                          disabled={savingSettings}
                          value={curLang}
                          onChange={(e) => {
                            const nextVal = e.target.value;
                            const nextLabel = langOpts.find((o) => o.code === nextVal)?.label || nextVal;
                            void patchSettings(
                              { externalOutputLang: nextVal },
                              nextVal === 'off'
                                ? '🔓 已关闭外部回复语言锁（恢复 100% 原样透传）'
                                : nextVal === 'auto'
                                ? '🤖 已开启智能跟随客户语种 + 中文防火墙'
                                : `🔒 已强制锁定外部回复语言为【${nextLabel}】（防回中文已生效）`
                            );
                          }}
                          className="px-3 py-2 rounded-xl bg-navy-950 border border-slate-700 focus:border-emerald-400 text-xs font-semibold text-white outline-none min-w-[240px]"
                        >
                          <optgroup label="基础模式">
                            {modeOpts.map((o) => (
                              <option key={o.code} value={o.code}>
                                {o.label}
                              </option>
                            ))}
                          </optgroup>
                          <optgroup label="⭐ 优先常用外语（强制锁定）">
                            {prioOpts.map((o) => (
                              <option key={o.code} value={o.code}>
                                🔒 锁定：{o.label}
                              </option>
                            ))}
                          </optgroup>
                          <optgroup label="🌍 全球大语种（强制锁定）">
                            {globalOpts.map((o) => (
                              <option key={o.code} value={o.code}>
                                🔒 锁定：{o.label}
                              </option>
                            ))}
                          </optgroup>
                        </select>
                      </div>
                    </div>
                  );
                })()}

                {gw.settings.allowLan && gw.runtime.lanUrls.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                    <span className="text-sky-300 font-semibold flex items-center gap-1">
                      <ShieldCheck className="w-3.5 h-3.5" /> 局域网同事可填地址（强制校验 API Key）：
                    </span>
                    {gw.runtime.lanUrls.map((u) => (
                      <button
                        key={u}
                        onClick={() => void copyText(u, u)}
                        className="px-2 py-1 rounded-lg bg-sky-500/15 border border-sky-500/35 text-sky-200 font-mono text-[11px] hover:bg-sky-500/25 transition"
                      >
                        {u} (点击复制)
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* 2. 免费 AI 申请传送门 + 一键导入 Google 7 模型 */}
              <div className="bg-navy-950 border border-slate-800 rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                      <Zap className="w-4 h-4 text-amber-400" />
                      2. 免费 / 付费算力平台目录
                    </h3>
                    <div className="flex items-center gap-2">
                      {gw.channels.length > 0 && (
                        <button
                          onClick={() => {
                            setGoogleError('');
                            setGoogleKey('');
                            setSmartKeyFp('');
                            setGoogleTagManuallyEdited(false);
                            setGoogleTag(computeNextAvailableTagClient(gw.accountGroups || [], ''));
                            setSmartCfAccountInput('');
                            setSmartManualFamily('auto');
                            setSmartBillingPaid(false);
                            setShowSmartKeyPlain(false);
                            setShowGoogleModal(true);
                          }}
                          className="px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-500 hover:bg-emerald-400 text-navy-950 transition flex items-center gap-1.5 shadow"
                        >
                          <Zap className="w-3.5 h-3.5" />
                          极速接入 Key（自动识厂商）
                        </button>
                      )}
                      <button
                        onClick={() => setShowPortals((v) => !v)}
                        className="px-2.5 py-1.5 rounded-lg text-xs bg-navy-900 border border-slate-700 text-slate-300 hover:text-white flex items-center gap-1"
                      >
                        {showPortals ? (
                          <>
                            收起目录 <ChevronUp className="w-3.5 h-3.5" />
                          </>
                        ) : (
                          <>
                            查看平台目录 <ChevronDown className="w-3.5 h-3.5" />
                          </>
                        )}
                      </button>
                    </div>
                </div>

                {showPortals && (
                  <div className="space-y-2.5">
                    <div className="text-[11px] text-slate-400 flex flex-wrap items-center justify-between gap-2 px-0.5">
                      <span>
                        已严选 <strong className="text-emerald-300">{gw.portals.length} 家纯海外免绑卡知名厂商</strong>（已剔除强制绑卡与中国系默认模型），点击任意卡片内的{' '}
                        <strong className="text-sky-300">「📖 注册手册」</strong> 可展开保姆级领 Key 步骤。
                      </span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 items-start">
                      {gw.portals.map((p) => {
                        const guideOpen = expandedGuideId === p.id;
                        return (
                          <div
                            key={p.id}
                            className={`bg-navy-900 border rounded-xl p-3 flex flex-col justify-between gap-2 transition ${
                              guideOpen ? 'border-sky-400/60 shadow-lg shadow-sky-950/30' : 'border-slate-800'
                            }`}
                          >
                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between gap-1.5">
                                <span className="text-xs font-bold text-white truncate">{p.name}</span>
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-mint-400/15 text-mint-300 border border-mint-400/30 shrink-0">
                                  {p.region}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-[11px] text-amber-300 font-medium">{p.badge}</span>
                                {p.threshold && (
                                  <span
                                    className={`text-[10px] px-1.5 py-0.5 rounded border shrink-0 ${
                                      p.threshold.includes('需手机短信')
                                        ? 'bg-amber-500/10 text-amber-200 border-amber-500/30'
                                        : 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                                    }`}
                                  >
                                    {p.threshold}
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-slate-400 leading-relaxed">{p.summary}</p>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 pt-1">
                              <a
                                href={p.keyUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="px-2 py-1 rounded-md text-[11px] bg-slate-800 hover:bg-mint-400 hover:text-navy-950 text-slate-200 font-medium transition inline-flex items-center gap-1"
                              >
                                {p.keyLabel} <ExternalLink className="w-3 h-3" />
                              </a>
                              {p.guide && (
                                <button
                                  type="button"
                                  onClick={() => setExpandedGuideId((cur) => (cur === p.id ? '' : p.id))}
                                  className={`px-2 py-1 rounded-md text-[11px] border transition inline-flex items-center gap-1 font-medium ${
                                    guideOpen
                                      ? 'bg-sky-500/20 border-sky-400/60 text-sky-200'
                                      : 'bg-navy-950 border-sky-500/35 text-sky-300 hover:bg-sky-500/15'
                                  }`}
                                >
                                  <BookOpen className="w-3 h-3" />
                                  {guideOpen ? '收起手册' : '注册手册'}
                                </button>
                              )}
                              {p.quotaUrl && (
                                <a
                                  href={p.quotaUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="px-2 py-1 rounded-md text-[11px] bg-navy-950 border border-slate-700 hover:border-slate-500 text-slate-300 inline-flex items-center gap-1"
                                >
                                  {p.quotaLabel} <ExternalLink className="w-3 h-3" />
                                </a>
                              )}
                            </div>

                            {/* 嵌入式小白保姆级注册手册 */}
                            {guideOpen && p.guide && (
                              <div className="mt-1 pt-2.5 border-t border-slate-800 space-y-2 text-[11px]">
                                <div className="text-emerald-300/90 leading-relaxed">
                                  🛡️ {p.guide.privacyNote}
                                </div>
                                <ol className="space-y-1.5 text-slate-200 list-decimal list-inside leading-relaxed">
                                  {p.guide.steps.map((step, idx) => (
                                    <li key={idx} className="pl-0.5">
                                      {step}
                                    </li>
                                  ))}
                                </ol>
                                <div className="p-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-200/95 leading-relaxed">
                                  ⚠️ <strong>避坑：</strong>
                                  {p.guide.caution}
                                </div>
                                <div className="flex items-center justify-between gap-2 pt-0.5">
                                  {p.docsUrl && (
                                    <a
                                      href={p.docsUrl}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="text-[10px] text-slate-400 hover:text-slate-200 underline underline-offset-2"
                                    >
                                      {p.docsLabel} ↗
                                    </a>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (p.importMode === 'manual_cf') {
                                        openAddChannel(gw.presets.find((x) => x.portalId === 'cloudflare'));
                                      } else {
                                        setGoogleError('');
                                        setGoogleKey('');
                                        setSmartKeyFp('');
                                        setGoogleTagManuallyEdited(false);
                                        setGoogleTag(computeNextAvailableTagClient(gw.accountGroups || [], p.id));
                                        setSmartCfAccountInput('');
                                        setSmartManualFamily(p.id);
                                        setSmartBillingPaid(INHERENTLY_PAID_FAMILIES_CLIENT.has(p.id) || p.id === 'google_vertex');
                                        setShowSmartKeyPlain(false);
                                        setShowGoogleModal(true);
                                      }
                                    }}
                                    className="px-2.5 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-navy-950 font-bold text-[11px] inline-flex items-center gap-1 transition ml-auto"
                                  >
                                    <Zap className="w-3 h-3" />
                                    已拿到 Key，直接接入 →
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* 3. 按 Key 账户分组管理 & 实时额度监控 */}
              <div className="bg-navy-950 border border-slate-800 rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                      <Activity className="w-4 h-4 text-emerald-400" />
                      3. 已接入算力账号（{gw.accountGroups.length} 组账号 · {gw.channels.length} 个模型）
                    </h3>
                    <div className="flex items-center rounded-lg bg-navy-900 border border-slate-800 p-0.5 text-[11px]">
                      <button
                        onClick={() => setViewMode('grouped')}
                        className={`px-2 py-0.5 rounded-md transition flex items-center gap-1 ${
                          viewMode === 'grouped' ? 'bg-mint-400/20 text-mint-300 font-semibold' : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        <Layers className="w-3 h-3" /> 按 Key 分组
                      </button>
                      <button
                        onClick={() => setViewMode('flat')}
                        className={`px-2 py-0.5 rounded-md transition ${
                          viewMode === 'flat' ? 'bg-mint-400/20 text-mint-300 font-semibold' : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        全部平铺
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={() => openAddChannel()}
                      className="px-3 py-1.5 rounded-lg text-xs font-bold bg-mint-400 hover:bg-mint-300 text-navy-950 transition flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" /> 手动添加渠道
                    </button>
                  </div>
                </div>

                {gw.channels.length === 0 ? (
                  <div className="py-6 text-center rounded-xl border border-dashed border-slate-800 text-xs text-slate-400">
                    暂无云端算力账号。点击上方 <strong className="text-emerald-300">「⚡ 极速接入 Key（自动识厂商）」</strong> 或右侧{' '}
                    <strong className="text-mint-300">「+ 手动添加渠道」</strong> 后即可直接生效。
                  </div>
                ) : viewMode === 'flat' ? (
                  <div className="space-y-2">{gw.channels.map(renderChannelRow)}</div>
                ) : (
                  <div className="space-y-2.5">
                    {gw.accountGroups.map((grp) => {
                      const isExpanded = Boolean(expandedGroups[grp.groupId]);
                      const grpPct =
                        grp.dailyLimit > 0
                          ? Math.min(100, Math.round((grp.todayRequests / grp.dailyLimit) * 100))
                          : 0;
                      return (
                        <div
                          key={grp.groupId}
                          className={`rounded-xl border transition overflow-hidden ${
                            !grp.enabled
                              ? 'bg-navy-900/50 border-slate-800/60 opacity-65'
                              : grp.healthState === 'auth_invalid'
                              ? 'bg-rose-500/5 border-rose-500/45'
                              : grp.healthState === 'daily_exhausted'
                              ? 'bg-amber-500/5 border-amber-500/40'
                              : 'bg-navy-900 border-slate-800'
                          }`}
                        >
                          {/* Key 账户汇总头 */}
                          <div className="p-3.5 flex flex-wrap items-center justify-between gap-3">
                            <div
                              onClick={() =>
                                setExpandedGroups((prev) => ({ ...prev, [grp.groupId]: !prev[grp.groupId] }))
                              }
                              className="flex-1 min-w-[260px] cursor-pointer space-y-1.5"
                            >
                              <div className="flex flex-wrap items-center gap-2">
                                {isExpanded ? (
                                  <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
                                ) : (
                                  <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                                )}
                                <span className="text-xs font-bold text-white">{grp.title}</span>
                                {!grp.isLocal &&
                                  (grp.billingTier === 'paid' ? (
                                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-200 border border-amber-400/50 font-bold">
                                      💎 付费商业池
                                    </span>
                                  ) : (
                                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 font-semibold">
                                      🟢 免费池
                                    </span>
                                  ))}
                                {!grp.isLocal &&
                                  grp.billingTier === 'paid' &&
                                  (gw.settings.costMode || 'free_only') === 'free_only' && (
                                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700">
                                      🔒 免费模式已锁定
                                    </span>
                                  )}
                                {renderHealthBadge(grp.healthState)}
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                                  {grp.readyCount}/{grp.channelCount} 模型可用
                                </span>
                                {grp.isLocal ? (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300">
                                    本机免 Key
                                  </span>
                                ) : grp.apiKeyMasked ? (
                                  <span className="inline-flex items-center gap-1.5 text-[10px] font-mono text-slate-400">
                                    <span>Key: {grp.apiKeyMasked}</span>
                                    <button
                                      type="button"
                                      disabled={revealingGroupId === grp.groupId}
                                      onClick={(e) => void handleRevealGroupKey(grp, e)}
                                      className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 inline-flex items-center gap-1 font-sans transition"
                                      title={revealedGroupKeys[grp.groupId] ? '隐藏明文密钥' : '查看或复制完整密钥'}
                                    >
                                      {revealedGroupKeys[grp.groupId] ? (
                                        <>
                                          <EyeOff className="w-3 h-3" /> 隐藏
                                        </>
                                      ) : (
                                        <>
                                          <Eye className="w-3 h-3" /> 查看
                                        </>
                                      )}
                                    </button>
                                  </span>
                                ) : (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-300">
                                    缺少 Key
                                  </span>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400 pl-6">
                                <span>
                                  今日总消耗: <strong className="text-slate-200">{grp.todayRequests}</strong>
                                  {grp.dailyLimit > 0 ? ` / ${grp.dailyLimit}` : ' / 不限日额'}
                                </span>
                                {(grp.avgLatencyMs || 0) > 0 && (
                                  <span
                                    className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-semibold ${
                                      grp.slowDemoted || (grp.avgLatencyMs || 0) >= 15000
                                        ? 'bg-amber-500/20 text-amber-200 border border-amber-400/40'
                                        : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                                    }`}
                                    title={
                                      grp.slowDemoted
                                        ? '该通道近期响应偏慢，同优先级内已自动降权让位给更快渠道'
                                        : '近期实测平均响应耗时'
                                    }
                                  >
                                    {grp.slowDemoted
                                      ? `🐢 均 ${((grp.avgLatencyMs || 0) / 1000).toFixed(1)}s · 已降权`
                                      : `⚡ 均 ${((grp.avgLatencyMs || 0) / 1000).toFixed(1)}s`}
                                  </span>
                                )}
                                {grp.liveQuota?.provider === 'openrouter' && (
                                  <span className="text-emerald-300 font-semibold">
                                    OpenRouter 真实余额:{' '}
                                    {grp.liveQuota.remainingCredits !== null && grp.liveQuota.remainingCredits !== undefined
                                      ? `$${grp.liveQuota.remainingCredits.toFixed(4)}`
                                      : grp.liveQuota.isFreeTier
                                      ? '免费档正常'
                                      : '正常'}
                                  </span>
                                )}
                                {grp.liveQuota?.remainingRequests && (
                                  <span className="text-mint-300">
                                    官方余量: <strong>{grp.liveQuota.remainingRequests}</strong>
                                    {grp.liveQuota.limitRequests ? `/${grp.liveQuota.limitRequests}` : ''}
                                  </span>
                                )}
                                <span
                                  className={
                                    grp.healthState === 'auth_invalid'
                                      ? 'text-rose-300 font-medium'
                                      : grp.healthState === 'proxy_offline'
                                      ? 'text-sky-300'
                                      : 'text-slate-400'
                                  }
                                >
                                  {grp.healthDetail}
                                </span>
                              </div>

                              {grp.dailyLimit > 0 && (
                                <div className="pl-6">
                                  <div className="w-64 h-1.5 bg-slate-800 rounded-full overflow-hidden">
                                    <div
                                      className={`h-full transition-all ${
                                        grpPct >= 95 ? 'bg-rose-400' : grpPct >= 70 ? 'bg-amber-400' : 'bg-mint-400'
                                      }`}
                                      style={{ width: `${grpPct}%` }}
                                    />
                                  </div>
                                </div>
                              )}

                              {revealedGroupKeys[grp.groupId] && (
                                <div
                                  onClick={(e) => e.stopPropagation()}
                                  className="mt-1.5 ml-6 p-2 rounded-lg bg-navy-950 border border-slate-700 flex items-center justify-between gap-2"
                                >
                                  <code className="text-[11px] font-mono text-mint-300 break-all max-h-20 overflow-y-auto flex-1 select-all">
                                    {revealedGroupKeys[grp.groupId]}
                                  </code>
                                  <div className="flex items-center gap-1 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => void copyText(`${grp.title} 密钥`, revealedGroupKeys[grp.groupId])}
                                      className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-200 inline-flex items-center gap-1"
                                    >
                                      <Copy className="w-3 h-3" /> 复制
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => void openRotateKeyModal(grp)}
                                      className="px-2 py-1 rounded bg-amber-500/20 hover:bg-amber-500/35 text-[11px] text-amber-200 inline-flex items-center gap-1"
                                    >
                                      <Edit3 className="w-3 h-3" /> 编辑
                                    </button>
                                  </div>
                                </div>
                              )}

                              {grp.keyMismatch && (
                                <div
                                  onClick={(e) => e.stopPropagation()}
                                  className="mt-1.5 ml-6 px-3 py-2 rounded-lg bg-amber-500/15 border border-amber-400/50 text-[11px] text-amber-200 flex flex-wrap items-center justify-between gap-2"
                                >
                                  <div className="flex items-start gap-1.5 flex-1 min-w-[220px] leading-relaxed">
                                    <AlertTriangle className="w-3.5 h-3.5 text-amber-300 shrink-0 mt-0.5" />
                                    <span>
                                      识别到这把 Key 属于 <strong className="text-white">{grp.keyMismatch.detectedName}</strong>，但当前误导进了 {grp.keyMismatch.currentName} 分组（调用会 401）
                                    </span>
                                  </div>
                                  <button
                                    disabled={fixingGroupId === grp.groupId}
                                    onClick={() => void handleFixGroupProvider(grp)}
                                    className="px-2.5 py-1 rounded-md bg-amber-400 hover:bg-amber-300 text-navy-950 font-bold text-[11px] transition disabled:opacity-50 shrink-0"
                                  >
                                    {fixingGroupId === grp.groupId
                                      ? '纠正中...'
                                      : `✨ 一键纠正为 ${grp.keyMismatch.detectedName}`}
                                  </button>
                                </div>
                              )}
                            </div>

                            {/* 账户级一键操作按钮 */}
                            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                              <button
                                disabled={verifyingTarget !== '' || batchTestGroupId !== ''}
                                onClick={() => void handleVerifyZeroCost(grp.groupId)}
                                className="px-2.5 py-1 rounded-lg text-xs bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 hover:bg-emerald-500 hover:text-navy-950 transition flex items-center gap-1 disabled:opacity-50"
                                title="0 对话额度消耗，校验密钥有效性并自动排查 404 已下架模型"
                              >
                                {verifyingTarget === grp.groupId ? (
                                  <RefreshCw className="w-3 h-3 animate-spin" />
                                ) : (
                                  <HeartPulse className="w-3 h-3" />
                                )}
                                无损体检
                              </button>
                              <button
                                disabled={
                                  verifyingTarget !== '' ||
                                  (batchTestGroupId !== '' && batchTestGroupId !== grp.groupId)
                                }
                                onClick={() => void handleBatchTestGroup(grp)}
                                className={`px-2.5 py-1 rounded-lg text-xs border transition flex items-center gap-1 disabled:opacity-50 ${
                                  batchTestGroupId === grp.groupId
                                    ? 'bg-rose-500/20 border-rose-400/60 text-rose-200 hover:bg-rose-500/35'
                                    : 'bg-sky-500/15 border-sky-500/40 text-sky-300 hover:bg-sky-500 hover:text-white'
                                }`}
                                title={
                                  batchTestGroupId === grp.groupId
                                    ? '点击停止当前批量测延迟'
                                    : '温柔错峰串行检测该账号下全部可用模型延迟（跳过下架/满额模型，每模型消耗 1 次额度）'
                                }
                              >
                                {batchTestGroupId === grp.groupId ? (
                                  <>
                                    <RefreshCw className="w-3 h-3 animate-spin" />
                                    测延迟 {batchTestProgress.done}/{batchTestProgress.total} (点停)
                                  </>
                                ) : (
                                  <>
                                    <Play className="w-3 h-3" /> 批量测延迟
                                  </>
                                )}
                              </button>
                              {!grp.isLocal && (
                                <button
                                  onClick={() => void handleToggleGroupBillingTier(grp)}
                                  className="px-2.5 py-1 rounded-lg text-xs bg-slate-800/80 border border-slate-700 text-slate-200 hover:border-amber-400/60 hover:text-amber-200 transition"
                                  title={
                                    grp.billingTier === 'paid'
                                      ? '切回免费池（受免费模式优先调度）'
                                      : '划入付费商业池（不限每日次数，按省钱/效果模式调度）'
                                  }
                                >
                                  {grp.billingTier === 'paid' ? '切免费池' : '切付费池'}
                                </button>
                              )}
                              {!grp.isLocal && (
                                <button
                                  onClick={() => void openRotateKeyModal(grp)}
                                  className="px-2.5 py-1 rounded-lg text-xs bg-amber-500/15 border border-amber-500/40 text-amber-300 hover:bg-amber-500 hover:text-navy-950 transition flex items-center gap-1"
                                  title="查看、编辑或一键替换该账号下全部模型的 API Key"
                                >
                                  <KeyRound className="w-3 h-3" /> 查看/编辑密钥
                                </button>
                              )}
                              <button
                                onClick={() => void handleToggleGroup(grp)}
                                className={`px-2.5 py-1 rounded-lg text-xs border transition ${
                                  grp.enabled
                                    ? 'bg-slate-800 border-slate-600 text-slate-200 hover:border-slate-500'
                                    : 'bg-slate-900 border-slate-700 text-slate-400'
                                }`}
                              >
                                {grp.enabled ? '暂停账号' : '恢复账号'}
                              </button>
                              <button
                                onClick={() => void handleDeleteGroup(grp)}
                                className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/25 text-rose-400"
                                title="删除整组 Key 及其下全部模型"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {/* 展开查看该 Key 下属各模型细分额度 */}
                          {isExpanded && (
                            <div className="px-3.5 pb-3.5 pt-2 border-t border-slate-800/80 bg-navy-950/50 space-y-2">
                              {grp.channels.map(renderChannelRow)}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* 4. 高级调度与网络参数（默认折叠收起，保持主界面清爽） */}
              <div className="bg-navy-950 border border-slate-800 rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div
                    onClick={() => setShowAdvancedSettings((v) => !v)}
                    className="flex items-center gap-2 cursor-pointer select-none"
                  >
                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                      <Sliders className="w-4 h-4 text-purple-400" />
                      4. 高级调度与网络参数
                    </h3>
                    <span className="text-[11px] text-slate-400">
                      端口 :{portDraft} · {maxHistDraft === 0 ? '历史完整保留 (0=不裁剪)' : `历史保留 ${maxHistDraft} 条`} · 快切 {fastFailoverDraft === 0 ? '关' : `${fastFailoverDraft}s`} · 超时 {timeoutDraft}s
                      {proxyDraft ? ` · 代理 ${proxyDraft}` : ''}
                    </span>
                    {autoSaveState === 'saving' && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-400/35">
                        ⏳ 自动保存中...
                      </span>
                    )}
                    {autoSaveState === 'saved' && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-400/35">
                        ✅ 已自动保存生效
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {showAdvancedSettings && (
                      <button
                        disabled={savingSettings}
                        onClick={() =>
                          void patchSettings(
                            {
                              port: portDraft,
                              defaultProxy: proxyDraft,
                              maxHistoryMessages: maxHistDraft,
                              requestTimeout: timeoutDraft,
                              fastFailoverSeconds: fastFailoverDraft,
                              cooldown429Seconds: cd429Draft,
                              cooldownAuthSeconds: cdAuthDraft,
                              cooldownErrorSeconds: cdErrDraft,
                              maxRetriesPerRequest: retriesDraft,
                            },
                            '✅ 高级调度与网络参数已保存生效'
                          )
                        }
                        className="px-3.5 py-1.5 rounded-lg text-xs font-bold bg-mint-400 hover:bg-mint-300 text-navy-950 transition disabled:opacity-50"
                      >
                        保存参数设置
                      </button>
                    )}
                    <button
                      onClick={() => setShowAdvancedSettings((v) => !v)}
                      className="px-2.5 py-1.5 rounded-lg text-xs bg-navy-900 border border-slate-700 text-slate-300 hover:text-white flex items-center gap-1"
                    >
                      {showAdvancedSettings ? (
                        <>
                          收起参数 <ChevronUp className="w-3.5 h-3.5" />
                        </>
                      ) : (
                        <>
                          展开配置 <ChevronDown className="w-3.5 h-3.5" />
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {showAdvancedSettings && (
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs pt-1">
                    <div className="col-span-2 space-y-1">
                      <label className="text-[11px] text-slate-400">全局默认 HTTP 代理（访问海外免费渠道时可填，留空跟随系统）</label>
                      <input
                        type="text"
                        value={proxyDraft}
                        onChange={(e) => setProxyDraft(e.target.value)}
                        placeholder="例如 http://127.0.0.1:7890"
                        className="w-full px-3 py-1.5 rounded-lg bg-navy-900 border border-slate-700 text-white font-mono text-xs focus:border-mint-400 outline-none"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] text-slate-400">接口监听端口（默认 18178）</label>
                      <input
                        type="number"
                        min={1024}
                        max={65535}
                        value={portDraft}
                        onChange={(e) => setPortDraft(Number(e.target.value))}
                        className="w-full px-3 py-1.5 rounded-lg bg-navy-900 border border-slate-700 text-white font-mono text-xs focus:border-mint-400 outline-none"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] text-slate-400">上下文保留条数（默认 0=完整保留不裁剪，修改后自动保存）</label>
                      <input
                        type="number"
                        min={0}
                        max={200}
                        value={maxHistDraft}
                        onChange={(e) => setMaxHistDraft(Math.max(0, Math.min(200, Number(e.target.value) || 0)))}
                        onBlur={() => void flushAdvancedSettingsNow()}
                        className="w-full px-3 py-1.5 rounded-lg bg-navy-900 border border-slate-700 text-white font-mono text-xs focus:border-mint-400 outline-none"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] text-slate-400">429 分钟限流冷却（秒）</label>
                      <input
                        type="number"
                        min={5}
                        max={3600}
                        value={cd429Draft}
                        onChange={(e) => setCd429Draft(Number(e.target.value))}
                        className="w-full px-3 py-1.5 rounded-lg bg-navy-900 border border-slate-700 text-white font-mono text-xs focus:border-mint-400 outline-none"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] text-slate-400">鉴权错误熔断冷却（秒）</label>
                      <input
                        type="number"
                        min={30}
                        max={86400}
                        value={cdAuthDraft}
                        onChange={(e) => setCdAuthDraft(Number(e.target.value))}
                        className="w-full px-3 py-1.5 rounded-lg bg-navy-900 border border-slate-700 text-white font-mono text-xs focus:border-mint-400 outline-none"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] text-slate-400">慢通道快切超时（秒，默认 25s；有备用渠道时超时即秒切，0=关闭）</label>
                      <input
                        type="number"
                        min={0}
                        max={90}
                        value={fastFailoverDraft}
                        onChange={(e) => setFastFailoverDraft(Math.max(0, Math.min(90, Number(e.target.value) || 0)))}
                        onBlur={() => void flushAdvancedSettingsNow()}
                        className="w-full px-3 py-1.5 rounded-lg bg-navy-900 border border-slate-700 text-white font-mono text-xs focus:border-mint-400 outline-none"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] text-slate-400">请求总超时（秒）</label>
                      <input
                        type="number"
                        min={10}
                        max={300}
                        value={timeoutDraft}
                        onChange={(e) => setTimeoutDraft(Number(e.target.value))}
                        className="w-full px-3 py-1.5 rounded-lg bg-navy-900 border border-slate-700 text-white font-mono text-xs focus:border-mint-400 outline-none"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] text-slate-400">单次故障最大切换重试数</label>
                      <input
                        type="number"
                        min={1}
                        max={20}
                        value={retriesDraft}
                        onChange={(e) => setRetriesDraft(Number(e.target.value))}
                        className="w-full px-3 py-1.5 rounded-lg bg-navy-900 border border-slate-700 text-white font-mono text-xs focus:border-mint-400 outline-none"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* 5. 调用审计记录 */}
              <div className="bg-navy-950 border border-slate-800 rounded-xl p-4 space-y-2.5">
                <h3 className="text-sm font-bold text-white">5. 调用审计记录（最近 {gw.logs.length} 条）</h3>
                {gw.logs.length === 0 ? (
                  <div className="text-xs text-slate-500 py-3">暂无调用记录。外部工具、RelayDesk 客服或测延迟请求将在此实时留痕。</div>
                ) : (
                  <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
                    {gw.logs.map((log) => {
                      const isSoftSkip =
                        !log.ok &&
                        (log.status === 503 ||
                          log.status === 529 ||
                          log.status === 413 ||
                          (log.detail || '').includes('已 0 冷却') ||
                          (log.detail || '').includes('高峰拥堵'));
                      return (
                        <div
                          key={log.id}
                          className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-navy-900 border border-slate-800/80 text-[11px]"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-slate-500 font-mono">
                              {new Date(log.timestamp).toLocaleTimeString()}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded font-semibold ${
                                log.source === 'external_api'
                                  ? 'bg-sky-500/15 text-sky-300'
                                  : log.source === 'health_test'
                                  ? 'bg-purple-500/15 text-purple-300'
                                  : log.source === 'lang_rewrite'
                                  ? 'bg-amber-500/15 text-amber-300'
                                  : 'bg-mint-400/15 text-mint-300'
                              }`}
                            >
                              {log.source === 'external_api'
                                ? '外部API'
                                : log.source === 'health_test'
                                ? '测速'
                                : log.source === 'lang_rewrite'
                                ? '语言洗稿'
                                : 'RelayDesk客服'}
                            </span>
                            <span
                              className={
                                log.ok
                                  ? 'text-emerald-400 font-bold'
                                  : isSoftSkip
                                  ? 'text-amber-400 font-bold'
                                  : 'text-rose-400 font-bold'
                              }
                            >
                              {log.status}
                            </span>
                            <span className="text-white font-medium truncate">{log.channelName}</span>
                            <span className="text-slate-400 font-mono truncate">{log.model}</span>
                          </div>
                          <div className="flex items-center gap-2 text-slate-400">
                            <span>{log.latencyMs}ms</span>
                            <span
                              className={
                                log.ok
                                  ? 'text-slate-300'
                                  : isSoftSkip
                                  ? 'text-amber-300'
                                  : 'text-rose-300'
                              }
                            >
                              {log.detail}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* 子弹窗 A：添加 / 编辑渠道 */}
      {showChannelModal && gw && (
        <div className="fixed inset-0 z-[60] bg-black/75 flex items-center justify-center p-4">
          <div className="bg-navy-900 border border-slate-700 rounded-2xl w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between bg-navy-950/60">
              <h3 className="text-sm font-bold text-white">
                {channelForm.id ? '编辑免费 / 本地渠道' : '添加免费 / 本地渠道'}
              </h3>
              <button onClick={() => setShowChannelModal(false)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5 space-y-3.5 text-xs">
              {channelError && (
                <div className="p-2.5 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs">
                  ⚠️ {channelError}
                </div>
              )}

              {!channelForm.id && (
                <div className="space-y-1.5">
                  <div className="text-[11px] text-slate-400">快捷预设模板（点击一键填入）：</div>
                  <div className="flex flex-wrap gap-1.5">
                    {gw.presets.map((p) => (
                      <button
                        key={p.provider}
                        type="button"
                        onClick={() =>
                          setChannelForm((prev) => ({
                            ...prev,
                            name: p.label.split(' (')[0],
                            provider: p.provider,
                            base_url: p.baseUrl,
                            model: p.model,
                            priority: p.priority,
                            daily_limit: p.dailyLimit,
                            rpm_limit: p.rpmLimit,
                            use_proxy: p.useProxy,
                          }))
                        }
                        className="px-2 py-1 rounded-lg bg-navy-950 border border-slate-700 hover:border-mint-400/70 text-slate-200 text-[11px]"
                      >
                        {p.label.split(' (')[0]}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {(channelForm.provider.includes('cloudflare') || channelForm.base_url.includes('api.cloudflare.com')) && (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-1.5">
                  <label className="text-[11px] text-amber-200 font-semibold">
                    Cloudflare Account ID（支持直接粘贴整段 Cloudflare 后台网址，自动提取并拼装下方 Base URL）
                  </label>
                  <input
                    type="text"
                    value={channelForm.cfAccountId}
                    onChange={(e) => {
                      const rawVal = e.target.value.trim();
                      const cleanId = extractCfAccountIdClient(rawVal) || rawVal;
                      setChannelForm((prev) => ({
                        ...prev,
                        cfAccountId: cleanId,
                        base_url: `https://api.cloudflare.com/client/v4/accounts/${cleanId || 'YOUR_ACCOUNT_ID'}/ai/v1`,
                      }));
                    }}
                    placeholder="粘贴 32 位 Account ID 或 https://dash.cloudflare.com/xxx/ai/models"
                    className="w-full px-3 py-1.5 rounded-lg bg-navy-950 border border-slate-700 text-white font-mono text-xs"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] text-slate-400">渠道名称</label>
                  <input
                    type="text"
                    value={channelForm.name}
                    onChange={(e) => setChannelForm((p) => ({ ...p, name: e.target.value }))}
                    placeholder="例如 Google - Gemini 3.5 Flash Lite"
                    className="w-full px-3 py-1.5 rounded-lg bg-navy-950 border border-slate-700 text-white"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] text-slate-400">模型 ID</label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={channelForm.model}
                      onChange={(e) => setChannelForm((p) => ({ ...p, model: e.target.value }))}
                      placeholder="例如 gemini-3.5-flash-lite"
                      className="flex-1 px-3 py-1.5 rounded-lg bg-navy-950 border border-slate-700 text-white font-mono"
                    />
                    <button
                      type="button"
                      disabled={fetchingModels}
                      onClick={() => void handleFetchModels()}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-mint-300 shrink-0 flex items-center gap-1"
                    >
                      <Search className="w-3.5 h-3.5" /> {fetchingModels ? '拉取中' : '拉取模型'}
                    </button>
                  </div>
                </div>
              </div>

              {fetchedModels.length > 0 && (
                <div className="p-2.5 rounded-xl bg-navy-950 border border-slate-800 space-y-2">
                  <input
                    type="text"
                    value={modelFilter}
                    onChange={(e) => setModelFilter(e.target.value)}
                    placeholder="输入关键词筛选（如 flash / lite / llama / free）"
                    className="w-full px-2.5 py-1 rounded bg-navy-900 border border-slate-700 text-white text-xs"
                  />
                  <div className="max-h-28 overflow-y-auto flex flex-wrap gap-1">
                    {filteredModels.map((mid) => (
                      <button
                        key={mid}
                        type="button"
                        onClick={() => setChannelForm((p) => ({ ...p, model: mid }))}
                        className={`px-2 py-0.5 rounded text-[11px] font-mono border ${
                          channelForm.model === mid
                            ? 'bg-mint-400/20 border-mint-400 text-mint-300'
                            : 'bg-navy-900 border-slate-800 text-slate-300 hover:border-slate-600'
                        }`}
                      >
                        {mid}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-1">
                <label className="text-[11px] text-slate-400">接口 Base URL（远程必须 https://，本机 Ollama 允许 http://127.0.0.1:11434/v1）</label>
                <input
                  type="text"
                  value={channelForm.base_url}
                  onChange={(e) => setChannelForm((p) => ({ ...p, base_url: e.target.value }))}
                  placeholder="https://generativelanguage.googleapis.com/v1beta/openai"
                  className="w-full px-3 py-1.5 rounded-lg bg-navy-950 border border-slate-700 text-white font-mono"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11px] text-slate-400">
                    API Key（{channelForm.id ? '留空表示保留原加密 Key 不修改' : '保存后自动 DPAPI 加密 + 自动防重复 Key 检测'}）
                  </label>
                  <div className="flex items-center gap-1.5">
                    {channelForm.id && (
                      <button
                        type="button"
                        disabled={loadingChannelKey}
                        onClick={() => void handleLoadChannelKey()}
                        className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[11px] text-mint-300 inline-flex items-center gap-1"
                      >
                        <Eye className="w-3 h-3" /> {loadingChannelKey ? '读取中...' : '载入原 Key 编辑'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowChannelKeyPlain((v) => !v)}
                      className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-300 inline-flex items-center gap-1"
                    >
                      {showChannelKeyPlain ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                      {showChannelKeyPlain ? '隐藏' : '明文'}
                    </button>
                  </div>
                </div>
                <input
                  type={showChannelKeyPlain ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={channelForm.api_key}
                  onChange={(e) => setChannelForm((p) => ({ ...p, api_key: e.target.value }))}
                  placeholder="粘贴您的平台 API Key（自动识别 Google / Groq / Cloudflare / 英伟达 / OpenRouter / OpenAI）"
                  className="w-full px-3 py-1.5 rounded-lg bg-navy-950 border border-slate-700 text-white font-mono"
                />
                {(() => {
                  const det = detectKeyProviderClient(channelForm.api_key);
                  const curFam = getFamilyFromBaseUrlClient(channelForm.base_url);
                  const bundle = det && gw.providerBundles ? gw.providerBundles[det.family] : null;
                  if (!det || !bundle || det.family === curFam) return null;
                  if (curFam === 'google_vertex' && det.family === 'google_ai_studio') return null;
                  const firstM = bundle.models[0];
                  return (
                    <div className="mt-1.5 p-2.5 rounded-lg bg-amber-500/15 border border-amber-400/50 text-amber-200 flex flex-wrap items-center justify-between gap-2">
                      <span>
                        ✨ 识别到这把 Key 属于 <strong className="text-white">{det.name}</strong>，与当前接口地址不匹配
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setChannelForm((prev) => ({
                            ...prev,
                            name: firstM ? firstM.name : det.name,
                            provider: det.family,
                            base_url: bundle.baseUrl,
                            model: firstM ? firstM.model : prev.model,
                            priority: firstM ? firstM.priority : prev.priority,
                            daily_limit: firstM ? firstM.daily_limit : prev.daily_limit,
                            rpm_limit: firstM ? firstM.rpm_limit : prev.rpm_limit,
                            use_proxy: bundle.useProxy,
                          }))
                        }
                        className="px-2.5 py-1 rounded-md bg-amber-400 hover:bg-amber-300 text-navy-950 font-bold text-[11px]"
                      >
                        一键切换为 {det.name} 配置
                      </button>
                    </div>
                  );
                })()}
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] text-slate-400">优先级（数字越小越优先）</label>
                  <input
                    type="number"
                    min={1}
                    max={99}
                    value={channelForm.priority}
                    onChange={(e) => setChannelForm((p) => ({ ...p, priority: Number(e.target.value) }))}
                    className="w-full px-3 py-1.5 rounded-lg bg-navy-950 border border-slate-700 text-white font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] text-slate-400">每日限额 RPD（0=不限）</label>
                  <input
                    type="number"
                    min={0}
                    value={channelForm.daily_limit}
                    onChange={(e) => setChannelForm((p) => ({ ...p, daily_limit: Number(e.target.value) }))}
                    className="w-full px-3 py-1.5 rounded-lg bg-navy-950 border border-slate-700 text-white font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] text-slate-400">每分钟限速 RPM（0=不限）</label>
                  <input
                    type="number"
                    min={0}
                    value={channelForm.rpm_limit}
                    onChange={(e) => setChannelForm((p) => ({ ...p, rpm_limit: Number(e.target.value) }))}
                    className="w-full px-3 py-1.5 rounded-lg bg-navy-950 border border-slate-700 text-white font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 items-end">
                <div className="space-y-1">
                  <label className="text-[11px] text-slate-400">单渠道独立代理（留空则使用全局默认代理）</label>
                  <input
                    type="text"
                    value={channelForm.proxy_url}
                    onChange={(e) => setChannelForm((p) => ({ ...p, proxy_url: e.target.value }))}
                    placeholder="例如 http://127.0.0.1:7890"
                    className="w-full px-3 py-1.5 rounded-lg bg-navy-950 border border-slate-700 text-white font-mono"
                  />
                </div>
                <label className="flex items-center gap-2 text-slate-200 pb-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={channelForm.use_proxy}
                    onChange={(e) => setChannelForm((p) => ({ ...p, use_proxy: e.target.checked }))}
                    className="accent-mint-400"
                  />
                  启用代理访问此渠道
                </label>
              </div>
            </div>
            <div className="px-5 py-3 border-t border-slate-800 flex justify-end gap-2 bg-navy-950/60">
              <button
                onClick={() => setShowChannelModal(false)}
                className="px-4 py-1.5 rounded-lg text-xs bg-slate-800 text-slate-300 hover:text-white"
              >
                取消
              </button>
              <button
                onClick={() => void handleSaveChannel()}
                className="px-4 py-1.5 rounded-lg text-xs font-bold bg-mint-400 hover:bg-mint-300 text-navy-950"
              >
                保存渠道
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 子弹窗 B：粘贴 Key 或导入 Vertex JSON，自动识别免费 / 付费厂商并一键导入 */}
      {showGoogleModal && gw && (() => {
        const smartDetected = detectKeyProviderClient(googleKey);
        const bundles = gw.providerBundles || {};
        const activeFamily =
          smartDetected && !(smartDetected.family === 'google_ai_studio' && smartManualFamily === 'google_vertex')
            ? smartDetected.family
            : smartManualFamily !== 'auto'
            ? smartManualFamily
            : '';
        const activeBundle = activeFamily ? bundles[activeFamily] : null;
        const isInherentlyPaid = Boolean(activeFamily && INHERENTLY_PAID_FAMILIES_CLIENT.has(activeFamily));
        const effectivePaid = isInherentlyPaid || smartBillingPaid;
        const activeModels =
          activeBundle && effectivePaid && activeBundle.paidModels && activeBundle.paidModels.length > 0
            ? activeBundle.paidModels
            : activeBundle?.models || [];
        // v0.9.6 粘贴瞬间按 SHA-256 指纹排重：无论用户下面填 号1 还是 号3，只要这把 Key 已存在立刻标红拦截！
        const duplicateGroupMatch = smartKeyFp
          ? (gw.accountGroups || []).find(
              (g) =>
                !g.isLocal &&
                g.keyFingerprint === smartKeyFp &&
                (!activeFamily || g.providerFamily === activeFamily)
            ) || null
          : null;
        const nextSuggestedTag = computeNextAvailableTagClient(gw.accountGroups || [], activeFamily);
        const trimmedTag = googleTag.trim() || '号1';
        const tagCollidesWithDifferentKey =
          !duplicateGroupMatch &&
          Boolean(activeFamily) &&
          (gw.accountGroups || []).some(
            (g) =>
              !g.isLocal &&
              g.providerFamily === activeFamily &&
              extractTagFromTitleOrNameClient(g.title) === trimmedTag
          );
        return (
          <div className="fixed inset-0 z-[60] bg-black/75 flex items-center justify-center p-4">
            <div className="bg-navy-900 border border-slate-700 rounded-2xl w-full max-w-lg overflow-hidden shadow-2xl">
              <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between bg-navy-950/60">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Zap className="w-4 h-4 text-emerald-400" />
                  极速接入 Key（自动识别免费 / 付费厂商）
                </h3>
                <button onClick={() => setShowGoogleModal(false)} className="text-slate-400 hover:text-white">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-5 space-y-3.5 text-xs">
                {googleError && (
                  <div className="p-2.5 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-200 leading-relaxed">
                    ⚠️ {googleError}
                  </div>
                )}
                <p className="text-slate-300 leading-relaxed">
                  直接粘贴任意纯海外免费或付费 API Key，系统自动识别所属公司与池类型（Google <code className="text-slate-200">AIza...</code> / Google Cloud Vertex <code className="text-slate-200">AQ...</code> 或 <code className="text-slate-200">.json</code> / Groq <code className="text-slate-200">gsk_...</code> / Cloudflare <code className="text-slate-200">cfut_...</code> / OpenAI <code className="text-slate-200">sk-proj-...</code> / xAI <code className="text-slate-200">xai-...</code>）。
                </p>

                {!smartDetected && smartManualFamily !== 'auto' && activeBundle && (
                  <div className="p-2.5 rounded-xl bg-sky-500/10 border border-sky-400/40 flex items-center justify-between gap-2">
                    <span className="text-sky-200 font-semibold">
                      🎯 已预选厂商：{activeBundle.name}（将导入 {activeModels.length} 个模型）
                    </span>
                    <button
                      type="button"
                      onClick={() => setSmartManualFamily('auto')}
                      className="text-[10px] text-slate-300 hover:text-white underline"
                    >
                      改回自动识别
                    </button>
                  </div>
                )}

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[11px] text-slate-400">
                      粘贴 API Key（或导入 Vertex 服务账号 .json，二选一即可）
                    </label>
                    <input
                      ref={vertexJsonInputRef}
                      type="file"
                      accept=".json,application/json"
                      className="hidden"
                      onChange={handleUploadVertexJsonFile}
                    />
                    <button
                      type="button"
                      onClick={() => vertexJsonInputRef.current?.click()}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-amber-500/15 border border-amber-400/45 text-amber-200 hover:bg-amber-500/25 transition inline-flex items-center gap-1 shrink-0"
                      title="仅需选择 GCP 下载的 .json 服务账号文件，无需再填文本 Key"
                    >
                      <Upload className="w-3 h-3" /> 导入 Vertex .json 文件
                    </button>
                  </div>
                  {smartDetected?.saInfo ? (
                    <div className="px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-400/45 flex items-center justify-between gap-2">
                      <div className="text-[11px] text-amber-100 truncate font-mono">
                        🔐 已载入服务账号：{smartDetected.saInfo.client_email}（项目：{smartDetected.saInfo.project_id}）
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setGoogleKey('');
                          setSmartManualFamily('auto');
                          setSmartBillingPaid(false);
                        }}
                        className="text-[11px] text-slate-300 hover:text-white underline shrink-0"
                      >
                        清除
                      </button>
                    </div>
                  ) : (
                    <div className="relative">
                      <input
                        type={showSmartKeyPlain ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={googleKey}
                        onChange={(e) => {
                          setGoogleKey(e.target.value);
                          setGoogleError('');
                        }}
                        placeholder="粘贴 AIza... / AQ... / gsk_... / cfut_... / sk-proj-... / 或整段 Vertex JSON"
                        className="w-full pl-3 pr-9 py-2 rounded-lg bg-navy-950 border border-slate-700 focus:border-mint-400 text-white font-mono outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowSmartKeyPlain((v) => !v)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white"
                        title={showSmartKeyPlain ? '隐藏密钥' : '明文核对刚粘贴的密钥'}
                      >
                        {showSmartKeyPlain ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  )}
                </div>

                {/* 实时识别结果卡片 + 自动分池提示 */}
                {activeBundle && (smartDetected || smartManualFamily !== 'auto') ? (
                  <div
                    className={`p-3 rounded-xl border space-y-2 ${
                      effectivePaid
                        ? 'bg-amber-500/10 border-amber-400/45'
                        : 'bg-emerald-500/10 border-emerald-500/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className={`font-bold ${effectivePaid ? 'text-amber-200' : 'text-emerald-300'}`}>
                        ✅ 已识别：{activeBundle.name}
                      </span>
                      <span
                        className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                          effectivePaid
                            ? 'bg-amber-400/25 text-amber-200'
                            : 'bg-emerald-500/20 text-emerald-200'
                        }`}
                      >
                        {effectivePaid ? '💎 付费商业池 · 不限次' : '🟢 免费池'} ({activeModels.length} 模型)
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-300 leading-relaxed">
                      包含模型：{activeModels.map((m) => m.name.replace(/^[^-]+-\s*/, '')).join(' · ')}
                    </div>

                    {!isInherentlyPaid && (
                      <label className="flex items-center gap-2 pt-1.5 border-t border-slate-700/60 cursor-pointer text-[11px] text-slate-200">
                        <input
                          type="checkbox"
                          checked={smartBillingPaid}
                          onChange={(e) => setSmartBillingPaid(e.target.checked)}
                          className="rounded accent-amber-400"
                        />
                        <span>
                          这把 Key 绑过卡（归入 <strong className="text-amber-300">💎 付费商业池</strong>，解除每日次数封顶）
                        </span>
                      </label>
                    )}

                    {smartDetected?.family === 'google_ai_studio' && (
                      <div className="flex items-center justify-between gap-2 pt-1 text-[11px] text-slate-400">
                        <span>若这是 Google Cloud 控制台生成的 Vertex 文本 Key：</span>
                        <button
                          type="button"
                          onClick={() => {
                            if (smartManualFamily === 'google_vertex') {
                              setSmartManualFamily('auto');
                            } else {
                              setSmartManualFamily('google_vertex');
                              setSmartBillingPaid(true);
                            }
                          }}
                          className="text-amber-300 hover:text-amber-200 underline font-semibold shrink-0"
                        >
                          {smartManualFamily === 'google_vertex' ? '改回 Google AI Studio' : '按 Vertex AI 接入'}
                        </button>
                      </div>
                    )}
                  </div>
                ) : googleKey.trim().length >= 8 ? (
                  <div className="p-3 rounded-xl bg-navy-950 border border-slate-700 space-y-2">
                    <div className="text-[11px] text-amber-300 font-medium">
                      该 Key 格式无唯一厂商前缀，请点击选择所属公司：
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {Object.values(bundles).map((b) => (
                        <button
                          key={b.family}
                          type="button"
                          onClick={() => {
                            setSmartManualFamily(b.family);
                            if (INHERENTLY_PAID_FAMILIES_CLIENT.has(b.family)) setSmartBillingPaid(true);
                            setGoogleError('');
                          }}
                          className={`px-2.5 py-1 rounded-lg text-[11px] border transition ${
                            smartManualFamily === b.family
                              ? 'bg-mint-400/20 border-mint-400 text-mint-300 font-bold'
                              : 'bg-navy-900 border-slate-700 text-slate-300 hover:border-slate-500'
                          }`}
                        >
                          {b.name} ({b.models.length}模型)
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}

                {activeFamily === 'cloudflare' && (() => {
                  const extractedCfId = extractCfAccountIdClient(smartCfAccountInput);
                  return (
                    <div className="p-3 rounded-xl bg-sky-500/10 border border-sky-400/35 space-y-1.5">
                      <label className="text-[11px] text-sky-200 font-semibold block">
                        Cloudflare 32 位 Account ID（可直接粘贴整段 Cloudflare 后台网址，系统自动提取；留空将尝试自动查询）
                      </label>
                      <input
                        type="text"
                        value={smartCfAccountInput}
                        onChange={(e) => {
                          setSmartCfAccountInput(e.target.value);
                          setGoogleError('');
                        }}
                        placeholder="粘贴 https://dash.cloudflare.com/xxx/ai/models 或 32 位 Account ID"
                        className="w-full px-3 py-1.5 rounded-lg bg-navy-950 border border-slate-700 focus:border-sky-400 text-white font-mono text-[11px] outline-none"
                      />
                      {extractedCfId && (
                        <div className="text-[11px] text-emerald-300 font-mono">
                          ✅ 已自动提取 32 位 Account ID：{extractedCfId}
                        </div>
                      )}
                    </div>
                  );
                })()}

                {duplicateGroupMatch && (
                  <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/50 text-rose-100 leading-relaxed space-y-1">
                    <div className="font-bold text-rose-200">
                      🚫 已按 Key 唯一指纹排重拦截：这把密钥已经添加过了！
                    </div>
                    <div className="text-[11px] text-rose-200/90">
                      当前已在 <strong className="text-white">【{duplicateGroupMatch.title}】</strong> 中生效（即使修改下方备注标签也无法重复导入，避免同 Key 并发翻倍触发 429）。如需查看或更换，请使用该账号卡片上的「查看/编辑密钥」。
                    </div>
                  </div>
                )}

                <div className="space-y-1">
                  <label className="text-[11px] text-slate-400">
                    账号备注标签（已按厂商自动顺延编号，新 Key 绝不覆盖旧号）
                  </label>
                  <input
                    type="text"
                    value={googleTag}
                    onChange={(e) => {
                      setGoogleTag(e.target.value);
                      setGoogleTagManuallyEdited(true);
                    }}
                    placeholder={`例如 ${nextSuggestedTag}`}
                    className="w-full px-3 py-1.5 rounded-lg bg-navy-950 border border-slate-700 text-white"
                  />
                  {tagCollidesWithDifferentKey && (
                    <div className="text-[11px] text-sky-300">
                      ℹ️ 该厂商已存在【{trimmedTag}】，导入时系统会自动顺延新建为 <strong>【{nextSuggestedTag}】</strong>，绝不覆盖正在使用的旧 Key。
                    </div>
                  )}
                </div>
              </div>
              <div className="px-5 py-3 border-t border-slate-800 flex justify-end gap-2 bg-navy-950/60">
                <button
                  onClick={() => setShowGoogleModal(false)}
                  className="px-4 py-1.5 rounded-lg text-xs bg-slate-800 text-slate-300"
                >
                  取消
                </button>
                <button
                  disabled={importingGoogle || Boolean(duplicateGroupMatch)}
                  onClick={() => void handleImportGoogle7()}
                  className={`px-4 py-1.5 rounded-lg text-xs font-bold disabled:opacity-50 ${
                    duplicateGroupMatch
                      ? 'bg-rose-500/30 text-rose-200 cursor-not-allowed'
                      : effectivePaid
                      ? 'bg-amber-400 hover:bg-amber-300 text-navy-950'
                      : 'bg-emerald-500 hover:bg-emerald-400 text-navy-950'
                  }`}
                >
                  {duplicateGroupMatch
                    ? '该 Key 已存在（无需重复导入）'
                    : importingGoogle
                    ? '导入中...'
                    : activeBundle
                    ? `立即导入 ${activeBundle.name} (${activeModels.length} 模型)`
                    : '智能识别并导入'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* 子弹窗 C：查看 / 编辑 / 整号一键换 Key */}
      {rotateTarget && (
        <div className="fixed inset-0 z-[60] bg-black/75 flex items-center justify-center p-4">
          <div className="bg-navy-900 border border-slate-700 rounded-2xl w-full max-w-lg overflow-hidden shadow-2xl">
            <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between bg-navy-950/60">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-amber-400" />
                查看 / 编辑账号密钥 — {rotateTarget.title}
              </h3>
              <button onClick={() => setRotateTarget(null)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              {rotateError && (
                <div className="p-2.5 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-200">
                  ⚠️ {rotateError}
                </div>
              )}
              <p className="text-slate-300">
                可直接核对、复制或修改当前密钥；保存后将同步更新该账户名下全部 <strong className="text-mint-300">{rotateTarget.channelCount} 个模型</strong> 并自动重置熔断状态。
              </p>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11px] text-slate-400">
                    当前密钥（{loadingRotateKey ? '正在解密载入...' : rotateTarget.apiKeyMasked || '未设置'}）
                  </label>
                  <div className="flex items-center gap-1.5">
                    {rotateNewKey && (
                      <button
                        type="button"
                        onClick={() => void copyText(`${rotateTarget.title} 密钥`, rotateNewKey)}
                        className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-200 inline-flex items-center gap-1"
                      >
                        <Copy className="w-3 h-3" /> 复制
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowRotateKeyPlain((v) => !v)}
                      className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-200 inline-flex items-center gap-1"
                    >
                      {showRotateKeyPlain ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                      {showRotateKeyPlain ? '隐藏' : '明文'}
                    </button>
                  </div>
                </div>
                {showRotateKeyPlain ? (
                  <textarea
                    rows={rotateNewKey.trim().startsWith('{') ? 5 : 2}
                    value={rotateNewKey}
                    onChange={(e) => setRotateNewKey(e.target.value)}
                    placeholder="粘贴新的有效 API Key 或 Vertex 服务账号 JSON"
                    className="w-full px-3 py-2 rounded-lg bg-navy-950 border border-slate-700 focus:border-amber-400 text-mint-200 font-mono text-[11px] outline-none break-all"
                  />
                ) : (
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={rotateNewKey}
                    onChange={(e) => setRotateNewKey(e.target.value)}
                    placeholder="粘贴新的有效 API Key"
                    className="w-full px-3 py-2 rounded-lg bg-navy-950 border border-slate-700 focus:border-amber-400 text-white font-mono outline-none"
                  />
                )}
              </div>
            </div>
            <div className="px-5 py-3 border-t border-slate-800 flex justify-end gap-2 bg-navy-950/60">
              <button
                onClick={() => setRotateTarget(null)}
                className="px-4 py-1.5 rounded-lg text-xs bg-slate-800 text-slate-300"
              >
                关闭
              </button>
              <button
                disabled={rotatingKey || loadingRotateKey}
                onClick={() => void handleRotateGroupKey()}
                className="px-4 py-1.5 rounded-lg text-xs font-bold bg-amber-400 hover:bg-amber-300 text-navy-950 disabled:opacity-50"
              >
                {rotatingKey ? '保存中...' : '保存修改并同步全部模型'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 子弹窗 D：团队模板导出 / 备份导入 */}
      {showBackupModal && (
        <div className="fixed inset-0 z-[60] bg-black/75 flex items-center justify-center p-4">
          <div className="bg-navy-900 border border-slate-700 rounded-2xl w-full max-w-xl overflow-hidden shadow-2xl">
            <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between bg-navy-950/60">
              <h3 className="text-sm font-bold text-white">导入 / 导出算力中心配置</h3>
              <button onClick={() => setShowBackupModal(false)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <div className="p-3.5 rounded-xl bg-navy-950 border border-slate-800 space-y-2.5">
                <div className="font-bold text-white">导出配置 JSON</div>
                <p className="text-[11px] text-slate-400">
                  默认导出<strong className="text-slate-200">完全不含任何密钥的团队安全模板</strong>，同事导入后只需填入各自免费 Key 即可直接起飞，杜绝多人共用一把 Key 触发连坐封控。
                </p>
                <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={exportIncludeSecrets}
                    onChange={(e) => setExportIncludeSecrets(e.target.checked)}
                    className="accent-amber-400"
                  />
                  包含明文 API Key（仅限本人换机备份，切勿分享给他人）
                </label>
                <button
                  onClick={() => void handleExportConfig()}
                  className="px-3.5 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-navy-950 font-bold inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" /> 导出并下载配置 JSON
                </button>
              </div>

              <div className="p-3.5 rounded-xl bg-navy-950 border border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-white">导入配置 JSON（导入前自动生成 .bak 备份）</span>
                  <div className="flex items-center gap-3">
                    <label className="flex items-center gap-1 cursor-pointer text-slate-300">
                      <input type="radio" checked={importMode === 'merge'} onChange={() => setImportMode('merge')} />
                      合并导入
                    </label>
                    <label className="flex items-center gap-1 cursor-pointer text-amber-300">
                      <input type="radio" checked={importMode === 'replace'} onChange={() => setImportMode('replace')} />
                      覆盖导入
                    </label>
                  </div>
                </div>

                {importFileError && (
                  <div className="p-2.5 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-200 text-[11px]">
                    ⚠️ {importFileError}
                  </div>
                )}

                <input
                  ref={importFileInputRef}
                  type="file"
                  accept=".json,application/json"
                  className="hidden"
                  onChange={(e) => void handleLoadBackupFile(e.target.files?.[0])}
                />

                {/* 直观文件选择 + 拖拽导入区 */}
                {importFileName && importFilePreview ? (
                  <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/40 flex items-center justify-between gap-3">
                    <div className="space-y-0.5 min-w-0">
                      <div className="text-xs font-bold text-emerald-300 truncate">
                        📄 已载入：{importFileName}
                      </div>
                      <div className="text-[11px] text-slate-300 flex flex-wrap items-center gap-2">
                        <span>包含 <strong className="text-white">{importFilePreview.channelCount}</strong> 个渠道</span>
                        <span>·</span>
                        <span className={importFilePreview.hasSecrets ? 'text-amber-300' : 'text-emerald-300'}>
                          {importFilePreview.hasSecrets ? '含明文 API Key（个人完整备份）' : '不含密钥（团队安全模板）'}
                        </span>
                        {importFilePreview.exportedAt && <span>· {importFilePreview.exportedAt}</span>}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => importFileInputRef.current?.click()}
                        className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px]"
                      >
                        重选文件
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setImportFileName('');
                          setImportFilePreview(null);
                          setImportJsonText('');
                          setImportFileError('');
                        }}
                        className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
                        title="清除已选文件"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <div
                    onClick={() => importFileInputRef.current?.click()}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setImportDragOver(true);
                    }}
                    onDragLeave={() => setImportDragOver(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setImportDragOver(false);
                      void handleLoadBackupFile(e.dataTransfer.files?.[0]);
                    }}
                    className={`p-5 rounded-xl border-2 border-dashed cursor-pointer transition text-center space-y-1.5 ${
                      importDragOver
                        ? 'border-mint-400 bg-mint-400/10'
                        : 'border-slate-700 hover:border-mint-400/70 bg-navy-900/70'
                    }`}
                  >
                    <Upload className="w-6 h-6 text-mint-400 mx-auto" />
                    <div className="text-xs font-semibold text-white">
                      点击选择本地 <code className="text-mint-300">.json</code> 备份文件，或直接拖放到此处
                    </div>
                    <div className="text-[11px] text-slate-400">
                      支持本软件导出的团队模板与个人完整备份，无需手动打开复制
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-between pt-0.5">
                  <button
                    type="button"
                    onClick={() => setShowManualJsonPaste((v) => !v)}
                    className="text-[11px] text-slate-400 hover:text-slate-200 underline underline-offset-2"
                  >
                    {showManualJsonPaste ? '收起手动粘贴文本框' : '或者手动粘贴 JSON 文本（高级）'}
                  </button>
                  <button
                    disabled={!importJsonText.trim()}
                    onClick={() => void handleImportConfig()}
                    className="px-4 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-navy-950 font-bold inline-flex items-center gap-1.5 disabled:opacity-40"
                  >
                    <Upload className="w-3.5 h-3.5" /> 确认导入配置
                  </button>
                </div>

                {showManualJsonPaste && (
                  <textarea
                    rows={5}
                    value={importJsonText}
                    onChange={(e) => {
                      setImportJsonText(e.target.value);
                      setImportFileName('');
                      setImportFilePreview(null);
                      setImportFileError('');
                    }}
                    placeholder="粘贴导出的网关配置或团队模板 JSON 内容..."
                    className="w-full p-2.5 rounded-lg bg-navy-900 border border-slate-700 text-slate-200 font-mono text-[11px]"
                  />
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
