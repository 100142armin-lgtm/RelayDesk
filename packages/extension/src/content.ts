import type { PlatformType, WsEvent } from '@relaydesk/shared';

interface PlatformAdapter {
  platform: PlatformType;
  detectAccountInfo(): { accountId: string; displayName: string };
  getMessageContainer(): HTMLElement | null;
  extractLatestIncomingMessage(): {
    customerId: string;
    customerName: string;
    text: string;
    hasMedia: boolean;
  } | null;
  sendReply(text: string): Promise<boolean>;
}

/** 1. WhatsApp Web (web.whatsapp.com) 实时 DOM 适配器 */
const whatsappAdapter: PlatformAdapter = {
  platform: 'whatsapp',
  detectAccountInfo() {
    const title = document.title || 'WhatsApp Web';
    return {
      accountId: 'wa_active_session',
      displayName: `WhatsApp (${title})`,
    };
  },
  getMessageContainer() {
    return document.querySelector('#main') as HTMLElement | null;
  },
  extractLatestIncomingMessage() {
    const incomingNodes = document.querySelectorAll('div.message-in');
    if (incomingNodes.length === 0) return null;
    const latest = incomingNodes[incomingNodes.length - 1] as HTMLElement;
    const textEl = latest.querySelector('span.selectable-text');
    const hasMedia = Boolean(
      latest.querySelector('img, video, audio, [data-icon="audio-play"]')
    );
    const headerTitle =
      document.querySelector('#main header span[dir="auto"]')?.textContent ||
      'WhatsApp Customer';

    return {
      customerId: headerTitle,
      customerName: headerTitle,
      text: textEl?.textContent?.trim() || (hasMedia ? '[Media Attachment]' : ''),
      hasMedia,
    };
  },
  async sendReply(text: string) {
    const inputBox = document.querySelector(
      '#main footer div[contenteditable="true"]'
    ) as HTMLElement | null;
    if (!inputBox) return false;
    inputBox.focus();
    document.execCommand('insertText', false, text);
    inputBox.dispatchEvent(new InputEvent('input', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 250));
    const sendBtn = document.querySelector(
      '#main footer button[aria-label="Send"], #main footer span[data-icon="send"]'
    ) as HTMLElement | null;
    sendBtn?.click();
    return true;
  },
};

/** 2. Facebook 个人账户 (messenger.com / facebook.com/messages) 适配器 */
const fbPersonalAdapter: PlatformAdapter = {
  platform: 'fb_personal',
  detectAccountInfo() {
    return {
      accountId: 'fb_personal_session',
      displayName: 'FB Messenger 个人号',
    };
  },
  getMessageContainer() {
    return document.querySelector('div[role="main"]') as HTMLElement | null;
  },
  extractLatestIncomingMessage() {
    const rows = document.querySelectorAll('div[role="main"] div[dir="auto"]');
    if (rows.length === 0) return null;
    const latest = rows[rows.length - 1] as HTMLElement;
    const headerName =
      document.querySelector('div[role="main"] h2')?.textContent ||
      'Messenger Friend';
    return {
      customerId: headerName,
      customerName: headerName,
      text: latest.textContent?.trim() || '',
      hasMedia: false,
    };
  },
  async sendReply(text: string) {
    const editor = document.querySelector(
      'div[role="main"] div[contenteditable="true"][role="textbox"]'
    ) as HTMLElement | null;
    if (!editor) return false;
    editor.focus();
    document.execCommand('insertText', false, text);
    editor.dispatchEvent(new InputEvent('input', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 250));
    editor.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true })
    );
    return true;
  },
};

/** 3. Facebook 公共主页 (business.facebook.com Meta Business Suite) 适配器 */
const fbPageBusinessAdapter: PlatformAdapter = {
  platform: 'fb_page',
  detectAccountInfo() {
    return {
      accountId: 'fb_page_business_suite',
      displayName: 'FB 公共主页 (Business Suite)',
    };
  },
  getMessageContainer() {
    return document.body;
  },
  extractLatestIncomingMessage() {
    const msgNodes = document.querySelectorAll('[data-testid="message-container"] div[dir="auto"]');
    if (msgNodes.length === 0) return null;
    const latest = msgNodes[msgNodes.length - 1] as HTMLElement;
    return {
      customerId: 'FB Page Visitor',
      customerName: 'FB Page Visitor',
      text: latest.textContent?.trim() || '',
      hasMedia: false,
    };
  },
  async sendReply(text: string) {
    const textarea = document.querySelector(
      'textarea, div[contenteditable="true"][role="textbox"]'
    ) as HTMLElement | null;
    if (!textarea) return false;
    textarea.focus();
    document.execCommand('insertText', false, text);
    textarea.dispatchEvent(new InputEvent('input', { bubbles: true }));
    return true;
  },
};

function selectAdapterForHost(): PlatformAdapter {
  const host = window.location.hostname;
  if (host.includes('whatsapp.com')) return whatsappAdapter;
  if (host.includes('business.facebook.com')) return fbPageBusinessAdapter;
  return fbPersonalAdapter;
}

async function bootstrapConnector() {
  const adapter = selectAdapterForHost();
  const resp = await chrome.runtime.sendMessage({ type: 'GET_BROWSER_ID' });
  const browserId: string = resp?.browserId || 'browser-default';
  const accountInfo = adapter.detectAccountInfo();
  const routeKey = `${browserId}:${adapter.platform}:${accountInfo.accountId}`;

  // 1. 向 RelayDesk 主软件自动报到
  const registerEvent: WsEvent = {
    type: 'REGISTER_ACCOUNT',
    payload: {
      routeKey,
      browserId,
      platform: adapter.platform,
      accountId: accountInfo.accountId,
      displayName: accountInfo.displayName,
    },
  };
  void chrome.runtime.sendMessage({ type: 'CONTENT_WS_EVENT', event: registerEvent });

  // 2. 启动 MutationObserver (10ms 级实时监听新消息，0 轮询、0 OCR)
  let lastSeenSignature = '';
  const observer = new MutationObserver(() => {
    const latest = adapter.extractLatestIncomingMessage();
    if (!latest || (!latest.text && !latest.hasMedia)) return;
    const signature = `${latest.customerId}::${latest.text}`;
    if (signature === lastSeenSignature) return;
    lastSeenSignature = signature;

    const incomingEvent: WsEvent = {
      type: 'INCOMING_MESSAGE',
      payload: {
        routeKey,
        customerId: latest.customerId,
        customerName: latest.customerName,
        text: latest.text,
        hasMedia: latest.hasMedia,
        timestamp: Date.now(),
      },
    };
    void chrome.runtime.sendMessage({ type: 'CONTENT_WS_EVENT', event: incomingEvent });
  });

  observer.observe(document.body, { childList: true, subtree: true });

  // 3. 接收主软件发回的回复指令，执行拟人延迟并发送
  chrome.runtime.onMessage.addListener((msg: WsEvent) => {
    if (msg?.type === 'SEND_MESSAGE_COMMAND' && msg.payload.routeKey === routeKey) {
      setTimeout(() => {
        void adapter.sendReply(msg.payload.text);
      }, msg.payload.delayMs || 1500);
    }
  });
}

void bootstrapConnector();
