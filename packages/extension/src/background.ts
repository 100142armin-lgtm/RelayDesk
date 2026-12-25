import type { WsEvent } from '@relaydesk/shared';

const WS_ENDPOINT = 'ws://127.0.0.1:23333';
let socket: WebSocket | null = null;
let browserId = '';

/** 维护 routeKey -> tabId 映射，保证 30+ 浏览器多标签页绝不串号 */
const routeTabMap = new Map<string, number>();

async function getOrCreateBrowserId(): Promise<string> {
  if (browserId) return browserId;
  const stored = await chrome.storage.local.get(['relaydesk_browser_id']);
  if (stored.relaydesk_browser_id) {
    browserId = stored.relaydesk_browser_id as string;
    return browserId;
  }
  const newId = `browser-${Math.random().toString(36).substring(2, 8)}`;
  await chrome.storage.local.set({ relaydesk_browser_id: newId });
  browserId = newId;
  return newId;
}

async function connectGateway() {
  await getOrCreateBrowserId();
  if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) {
    return;
  }

  try {
    socket = new WebSocket(WS_ENDPOINT);

    socket.onopen = () => {
      console.log('[RelayDesk Extension] Connected to local AI hub:', browserId);
    };

    socket.onmessage = (event) => {
      try {
        const msg = JSON.parse(String(event.data)) as WsEvent;
        if (msg.type === 'SEND_MESSAGE_COMMAND') {
          const targetTabId = routeTabMap.get(msg.payload.routeKey);
          if (targetTabId !== undefined) {
            chrome.tabs.sendMessage(targetTabId, msg);
          }
        }
      } catch (err) {
        console.error('[RelayDesk Extension] Failed to parse hub command:', err);
      }
    };

    socket.onclose = () => {
      socket = null;
      setTimeout(connectGateway, 4000);
    };
  } catch {
    setTimeout(connectGateway, 4000);
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!sender || sender.id !== chrome.runtime.id) {
    return false;
  }
  void (async () => {
    const bId = await getOrCreateBrowserId();
    if (message?.type === 'GET_BROWSER_ID') {
      sendResponse({ browserId: bId, connected: socket?.readyState === WebSocket.OPEN });
      return;
    }

    if (message?.type === 'CONTENT_WS_EVENT') {
      const wsEvent = message.event as WsEvent;
      if (
        (wsEvent.type === 'REGISTER_ACCOUNT' || wsEvent.type === 'INCOMING_MESSAGE') &&
        sender.tab?.id !== undefined
      ) {
        routeTabMap.set(wsEvent.payload.routeKey, sender.tab.id);
      }
      if (socket && socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify(wsEvent));
      }
      sendResponse({ ok: true });
    }
  })();
  return true;
});

void connectGateway();
