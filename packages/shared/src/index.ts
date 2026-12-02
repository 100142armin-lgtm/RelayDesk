/** 支持接入的平台类型（v0.8.0 界面聚焦 WhatsApp，底层保留 FB 扩展能力） */
export type PlatformType = 'whatsapp' | 'fb_personal' | 'fb_page';

/** 账号/会话的 AI 运行模式 */
export type AutomationMode = 'auto' | 'copilot' | 'paused';

/** 会话队列优先级状态 */
export type ConversationStatus = 'handoff' | 'draft_ready' | 'auto_active' | 'idle';

/** 文件夹功能类别：
 * - new_leads: 自动收集新客户（全软件限建 1 个，AI 不自动回复）
 * - ai_reception: AI 接待夹（可建多个，仅此类别内客户来信触发 AI 自动接待）
 * - default: 默认分类（系统内置唯一兜底夹，不可删除、不可新建，承接被删/清空夹子的客户，AI 不参与）
 * - normal: 普通自定义分类夹（可建多个，AI 不参与）
 */
export type FolderCategory = 'new_leads' | 'ai_reception' | 'default' | 'normal';

/** 左侧客户分类文件夹定义 */
export interface CustomerFolder {
  id: string;
  name: string;
  category: FolderCategory;
  color: string;
  icon: string;
  order: number;
  builtIn?: boolean;
  /** 可选：该 AI 接待夹专属的附加/覆盖话术规则（为空则沿用账号默认规则） */
  customSystemPrompt?: string;
}

/** 多浏览器错峰扫描实时进度 */
export interface ScanProgressState {
  active: boolean;
  totalBrowsers: number;
  completedBrowsers: number;
  newCustomersCount: number;
  aiPendingCount: number;
  otherUnreadCount: number;
  startedAt?: number;
  finishedAt?: number;
}

/** 唯一路由键：[browserId]:[platform]:[accountId] */
export type AccountRouteKey = string;

/** 浏览器插件向主软件报到时的账号信息 */
export interface ConnectedAccount {
  routeKey: AccountRouteKey;
  browserId: string;
  platform: PlatformType;
  accountId: string;
  displayName: string;
  avatarUrl?: string;
  groupTag?: string;
  online: boolean;
  lastHeartbeat: number;
}

/** 单账号独立聊天规则配置（v0.8.6 标准四栏架构：身份设定 + 红线规则常驻缓存，任务流程按阶段投喂，知识库按需检索） */
export interface AccountRuleConfig {
  routeKey: AccountRouteKey;
  mode: AutomationMode;
  personaName: string;
  /** 板块一：身份设定（固定常驻 Ollama 前缀缓存，修改保存后自动刷新缓存） */
  identityPrompt?: string;
  /** 板块二：红线与对话规则（固定常驻 Ollama 前缀缓存，修改保存后自动刷新缓存） */
  redlinePrompt?: string;
  /** 板块三：任务目标与邀约流程（主线常驻 + 各步骤模板按阶段精准投喂；兼容旧版核心规则） */
  systemPrompt: string;
  /** 板块四：专属知识库（按需检索 RAG，支持海量话术与见证素材） */
  knowledgeBaseText: string;
  /** 拟人化随机回复延迟区间（秒） */
  replyDelayMinSec: number;
  replyDelayMaxSec: number;
  /** 每小时最大自动回复上限 */
  hourlyReplyLimit: number;
  /** 触发转人工的红线关键词 */
  handoffKeywords: string[];
  /** 遇到图片/语音等非文本消息时自动转人工 */
  handoffOnMedia: boolean;
  /** 是否在工作台显示操作员母语翻译 */
  operatorTranslationLang: string;
  /** 跨天上下文记忆扫描天数（0 表示不限天数，例如 1 / 2 / 3 / 7 天） */
  contextScanDays?: number;
  /** 单次扫描与记忆提取的最大历史对话条数（例如 30 / 50 / 80 / 150 条） */
  contextMaxMessages?: number;
  /** 是否开启沉默客户超时换话术自动跟进（默认开启） */
  followUpEnabled?: boolean;
  /** 首次超时跟进等待时间（分钟，默认 15 分钟） */
  followUpFirstMinutes?: number;
  /** 后续再次跟进间隔时间（分钟，默认 120 分钟 = 2 小时） */
  followUpNextMinutes?: number;
  /** 同一轮沉默最多跟进次数（1~3 次，默认 2 次，最多 3 次防骚扰封号） */
  followUpMaxCount?: number;
}

/** 标准化聊天消息 */
export interface ChatMessage {
  id: string;
  conversationId: string;
  routeKey: AccountRouteKey;
  sender: 'customer' | 'agent' | 'ai';
  text: string;
  translatedText?: string;
  detectedLang?: string;
  hasMedia?: boolean;
  timestamp: number;
}

/** AI 生成的草稿选项 */
export interface ReplyDraft {
  id: string;
  styleLabel: string;
  text: string;
  translatedText?: string;
  targetLang: string;
}

/** 客户分类名单（兼容旧版配置迁移） */
export interface CustomerListsConfig {
  closed: string[];
  blocked: string[];
}

/** 统一工作台中的会话摘要 */
export interface ConversationThread {
  conversationId: string;
  routeKey: AccountRouteKey;
  platform: PlatformType;
  accountDisplayName: string;
  customerName: string;
  /** 真实提取的带区号手机号，例如 +5511998887766 */
  customerPhone?: string;
  chatWid?: string;
  customerAvatar?: string;
  /** 所属文件夹 ID */
  folderId?: string;
  status: ConversationStatus;
  modeOverride?: AutomationMode;
  handoffReason?: string;
  detectedLang: string;
  unreadCount: number;
  lastMessageAt: number;
  messages: ChatMessage[];
  drafts: ReplyDraft[];
}

/** 插件与主软件通信事件 */
export type WsEvent =
  | {
      type: 'REGISTER_ACCOUNT';
      payload: Omit<ConnectedAccount, 'online' | 'lastHeartbeat'>;
    }
  | {
      type: 'INCOMING_MESSAGE';
      payload: {
        routeKey: AccountRouteKey;
        customerId: string;
        customerName: string;
        customerPhone?: string;
        customerAvatar?: string;
        chatWid?: string;
        text: string;
        hasMedia?: boolean;
        timestamp: number;
      };
    }
  | {
      type: 'SEND_MESSAGE_COMMAND';
      payload: {
        routeKey: AccountRouteKey;
        customerId: string;
        text: string;
        delayMs: number;
      };
    }
  | {
      type: 'HEARTBEAT';
      payload: { browserId: string; routeKeys: AccountRouteKey[] };
    };
