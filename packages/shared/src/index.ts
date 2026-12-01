/** 支持接入的平台类型 */
export type PlatformType = 'whatsapp' | 'fb_personal' | 'fb_page';

/** 账号/会话的 AI 运行模式 */
export type AutomationMode = 'auto' | 'copilot' | 'paused';

/** 会话队列优先级状态 */
export type ConversationStatus = 'handoff' | 'draft_ready' | 'auto_active' | 'idle';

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

/** 单账号独立聊天规则配置 */
export interface AccountRuleConfig {
  routeKey: AccountRouteKey;
  mode: AutomationMode;
  personaName: string;
  systemPrompt: string;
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

/** 客户分类名单（已成交老客户 / 不接待黑名单） */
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
  chatWid?: string;
  customerAvatar?: string;
  status: ConversationStatus;
  modeOverride?: AutomationMode;
  handoffReason?: string;
  detectedLang: string;
  unreadCount: number;
  lastMessageAt: number;
  messages: ChatMessage[];
  drafts: ReplyDraft[];
}

/** 插件与主软件 WebSocket 通信事件 */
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
