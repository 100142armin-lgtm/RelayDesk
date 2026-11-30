import { AccountRuleConfig, ChatMessage } from '@relaydesk/shared';

export interface LanguageMatch {
  code: string;
  name: string;
  nativeLabel: string;
}

/** 毫秒级零显存本地语种识别器（覆盖海外主流语系） */
export function detectMessageLanguage(text: string): LanguageMatch {
  const sample = text.trim();
  if (/[\u0600-\u06FF]/.test(sample)) {
    return { code: 'ar', name: 'Arabic', nativeLabel: '阿拉伯语 (العربية)' };
  }
  if (/[\u3040-\u30ff]/.test(sample)) {
    return { code: 'ja', name: 'Japanese', nativeLabel: '日语 (日本語)' };
  }
  if (/[\uAC00-\uD7AF]/.test(sample)) {
    return { code: 'ko', name: 'Korean', nativeLabel: '韩语 (한국어)' };
  }
  if (/[\u0400-\u04FF]/.test(sample)) {
    return { code: 'ru', name: 'Russian', nativeLabel: '俄语 (Русский)' };
  }
  if (/[\u0E00-\u0E7F]/.test(sample)) {
    return { code: 'th', name: 'Thai', nativeLabel: '泰语 (ไทย)' };
  }
  if (/[\u4E00-\u9FFF]/.test(sample)) {
    return { code: 'zh', name: 'Chinese', nativeLabel: '中文' };
  }

  const lower = ` ${sample.toLowerCase()} `;
  if (/\b(bonjour|merci|combien|livraison|commande|salut|vous|c'est|être|avec|pour)\b|[éèêàùçœ]/.test(lower)) {
    return { code: 'fr', name: 'French', nativeLabel: '法语 (Français)' };
  }
  if (/\b(hola|gracias|cuánto|precio|envío|pedido|buenos|días|usted|para|con)\b|[ñ¿¡]/.test(lower)) {
    return { code: 'es', name: 'Spanish', nativeLabel: '西班牙语 (Español)' };
  }
  if (/\b(olá|obrigado|obrigada|preço|entrega|você|não|bom dia|como)\b|[ãõ]/.test(lower)) {
    return { code: 'pt', name: 'Portuguese', nativeLabel: '葡萄牙语 (Português)' };
  }
  if (/\b(hallo|danke|preis|lieferung|bestellung|guten|bitte|nicht|ich|sie)\b|[äöüß]/.test(lower)) {
    return { code: 'de', name: 'German', nativeLabel: '德语 (Deutsch)' };
  }

  return { code: 'en', name: 'English', nativeLabel: '英语 (English)' };
}

/** 构造防串语种、带前缀缓存友好结构的 Prompt */
export function buildLockedMessages(
  rule: AccountRuleConfig,
  history: ChatMessage[],
  latestCustomerText: string
) {
  const detected = detectMessageLanguage(latestCustomerText);

  // 固定前缀（利于 llama-server KV Cache 复用，0.3秒首字响应）
  const staticSystemPrefix = [
    `You are "${rule.personaName}".`,
    `Business Rules & Persona:\n${rule.systemPrompt}`,
    rule.knowledgeBaseText
      ? `Reference Knowledge Base:\n${rule.knowledgeBaseText}`
      : '',
    `Safety & Handoff Rule: If the customer asks for something outside the knowledge base, asks for a refund/complaint, or you are unsure, start your response with "[NEED_HUMAN]" followed by a brief reason.`,
  ]
    .filter(Boolean)
    .join('\n\n');

  const recentTurns = history.slice(-6).map((m) => ({
    role: m.sender === 'customer' ? ('user' as const) : ('assistant' as const),
    content: m.text,
  }));

  // 动态语种强锁定后缀
  const languageLockInstruction = `[CRITICAL LANGUAGE LOCK]: The customer's latest message is in ${detected.name} (${detected.code}). Regardless of the language used in the Business Rules above, you MUST write your reply strictly in natural, idiomatic ${detected.name}. Keep it concise (under 3 sentences).`;

  return {
    detected,
    messages: [
      { role: 'system' as const, content: staticSystemPrefix },
      ...recentTurns,
      {
        role: 'user' as const,
        content: `${latestCustomerText}\n\n${languageLockInstruction}`,
      },
    ],
  };
}

interface QueuedTask {
  id: string;
  priority: 'high' | 'normal';
  execute: () => Promise<void>;
}

/**
 * 本地显卡优先级队列（保护 6-12G 显卡在 30 个浏览器并发时不爆显存）
 * - 半自动草稿请求 = high 优先级（插队秒出）
 * - 全自动后台消息 = normal 优先级（顺序执行 + 天然错峰防封）
 */
export class LocalInferenceQueue {
  private queue: QueuedTask[] = [];
  private running = false;

  public enqueue(task: QueuedTask) {
    if (task.priority === 'high') {
      const firstNormalIdx = this.queue.findIndex((t) => t.priority === 'normal');
      if (firstNormalIdx === -1) {
        this.queue.push(task);
      } else {
        this.queue.splice(firstNormalIdx, 0, task);
      }
    } else {
      this.queue.push(task);
    }
    void this.processNext();
  }

  public getQueueLength(): number {
    return this.queue.length + (this.running ? 1 : 0);
  }

  private async processNext() {
    if (this.running || this.queue.length === 0) return;
    this.running = true;
    const nextTask = this.queue.shift()!;
    try {
      await nextTask.execute();
    } finally {
      this.running = false;
      void this.processNext();
    }
  }
}
