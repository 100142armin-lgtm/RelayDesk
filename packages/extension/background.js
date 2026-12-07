const HTTP_SYNC_URL = 'http://127.0.0.1:23333/api/ext-sync';
const EXT_VERSION = (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getManifest ? chrome.runtime.getManifest().version : '0.9.2');

let browserId = '';
let lastConnectedOk = false;
let pollInFlight = false;
const uploadedAvatarKeys = new Set();
const routeTabMap = new Map();
const executedCmdIds = new Set();
const reportedMsgMap = new Map(); // routeKey::customerId -> histSig
const customerWidMap = new Map(); // routeKey::customerId -> wid
const routePlatformMap = new Map(); // routeKey -> platform
const tabSendQueueMap = new Map(); // tabId -> Promise (单号内串行发送队列)

function updateBadge(connected) {
  lastConnectedOk = connected;
  try {
    chrome.action.setBadgeText({ text: connected ? 'ON' : 'OFF' });
    chrome.action.setBadgeBackgroundColor({
      color: connected ? '#10B981' : '#EF4444',
    });
  } catch {}
}

async function getOrCreateBrowserId() {
  if (browserId) return browserId;
  try {
    const stored = await chrome.storage.local.get(['relaydesk_browser_id']);
    if (stored && stored.relaydesk_browser_id) {
      browserId = stored.relaydesk_browser_id;
      return browserId;
    }
    const newId =
      'browser-' + Math.random().toString(36).substring(2, 8).toLowerCase();
    await chrome.storage.local.set({ relaydesk_browser_id: newId });
    browserId = newId;
    return newId;
  } catch {
    browserId = 'browser-main';
    return browserId;
  }
}

function cleanPageTitleName(rawTitle, fallback) {
  if (!rawTitle) return fallback;
  const cleaned = rawTitle
    .replace(/^\(\d+\+?\)\s*/, '')
    .replace(
      /\s*[|\-–—]\s*(Facebook|Messenger|WhatsApp|Meta Business Suite).*$/i,
      ''
    )
    .trim();
  if (
    !cleaned ||
    /^(Facebook|Messenger|WhatsApp|Meta Business Suite|Chats|聊天室|收件箱)$/i.test(
      cleaned
    )
  ) {
    return fallback;
  }
  return cleaned.slice(0, 32);
}

function detectPlatformFromTab(tab) {
  const url = tab?.url || '';
  const title = tab?.title || '';
  if (!url) return null;
  let host = '';
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    host = parsed.hostname.toLowerCase();
  } catch {
    return null;
  }
  if (host === 'web.whatsapp.com') {
    return {
      platform: 'whatsapp',
      accountId: 'WhatsApp_Web',
      displayName: cleanPageTitleName(title, 'WhatsApp 网页端账号'),
    };
  }
  if (host === 'business.facebook.com') {
    return {
      platform: 'fb_page',
      accountId: 'FB_Business_Page',
      displayName: cleanPageTitleName(title, 'FB 公共主页 (Business Suite)'),
    };
  }
  if (host === 'messenger.com' || host === 'www.messenger.com') {
    return {
      platform: 'fb_personal',
      accountId: 'FB_Messenger',
      displayName: cleanPageTitleName(title, 'FB Messenger 账号'),
    };
  }
  if (host === 'facebook.com' || host === 'www.facebook.com') {
    return {
      platform: 'fb_page',
      accountId: 'Facebook_Web',
      displayName: cleanPageTitleName(title, 'Facebook 主页账号'),
    };
  }
  return null;
}

/**
 * 直接在目标网页 (WhatsApp / Facebook) 内部执行的 DOM 提取函数
 * 每次由 background.js 通过 chrome.scripting.executeScript 直接调用并拿回返回值，
 * 100% 免刷新网页、永不发生 Extension context invalidated 断联！
 */
async function inPageDomExtractor(forceOpenUnread, scanMaxDays = 3, scanMaxMessages = 80) {
  try {
    const maxMsgsLimit = Math.max(10, Math.min(250, Number(scanMaxMessages) || 80));
    const maxDaysNum = scanMaxDays !== undefined ? Number(scanMaxDays) : 3;
    const minMsgEpochSec = maxDaysNum > 0 ? Math.floor((Date.now() - maxDaysNum * 86400 * 1000) / 1000) : 0;
    // 终止未刷新页面内残留的旧版 content.js 定时器，防止争抢 23333 指令队列
    window.__RELAYDESK_ACTIVE_GEN__ = 999999999;

    const oldPill = document.getElementById('relaydesk-floating-pill');
    if (oldPill) oldPill.remove();

    const outgoingSet = window.__RD_SENT_SET__ || new Set();
    window.__RD_SENT_SET__ = outgoingSet;

    function cleanTextVal(s) {
      return String(s || '')
        .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
        .replace(/\u00a0/g, ' ')
        .trim();
    }

    function isExcludedChatName(name) {
  const n = cleanTextVal(name);
  if (!n || n.length < 2) return true;
  if (/^WhatsApp$/i.test(n)) return true; // exclude official system account
  return (
    /^\(\d+\)$/.test(n) ||
    /^[\(\)\d\s←]+$/.test(n) ||
    /^Meta AI$/i.test(n) ||
    n.includes('活跃账号群') ||
    n.includes('工作群') ||
    n.includes('自动收集新线索') ||
    /^\d+\s*(成员|成員|members)/i.test(n)
  );
}

    function isToolbarElement(el) {
      if (!el) return true;
      const txt = cleanTextVal(el.innerText || el.textContent || '');
      if (!txt) return false;
      const compact = txt.replace(/\s+/g, '');
      if (/^\(\d+\)(\(\d+\))*$/.test(compact)) return true;
      if (txt.startsWith('(0)') && txt.length < 40) return true;
      return false;
    }

    function extractWaSelfAvatar() {
      if (window.__RD_WA_AVATAR__) return window.__RD_WA_AVATAR__;
      try {
        let img = document.querySelector(
          '[aria-label*="个人资料"] img, [aria-label*="個人資料"] img, [aria-label*="Profile" i] img, [aria-label*="Perfil" i] img, [data-testid="menu-bar-profile"] img'
        );
        if (!img) {
          const imgs = Array.from(document.querySelectorAll('img')).filter((im) => {
            if (im.closest('#pane-side') || im.closest('#main')) return false;
            const ariaWrap = im.closest('[aria-label], [title]');
            const labelTxt = cleanTextVal(
              ariaWrap?.getAttribute('aria-label') ||
                ariaWrap?.getAttribute('title') ||
                im.getAttribute('alt') ||
                ''
            );
            if (/Meta AI/i.test(labelTxt)) return false;
            const rect = im.getBoundingClientRect();
            return (
              rect.left >= 0 &&
              rect.left < 95 &&
              rect.width >= 18 &&
              rect.width <= 64 &&
              rect.height >= 18 &&
              rect.height <= 64
            );
          });
          imgs.sort((a, b) => b.getBoundingClientRect().top - a.getBoundingClientRect().top);
          img = imgs[0] || null;
        }
        if (!img) return '';
        const src = img.getAttribute('src') || '';
        if (src.startsWith('data:image')) {
          window.__RD_WA_AVATAR__ = src;
          return src;
        }
        if (img.complete && img.naturalWidth > 0) {
          try {
            const canvas = document.createElement('canvas');
            canvas.width = 64;
            canvas.height = 64;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, 64, 64);
            const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
            window.__RD_WA_AVATAR__ = dataUrl;
            return dataUrl;
          } catch {
            return src;
          }
        }
        return src;
      } catch {
        return '';
      }
    }

    function extractWaSelfPhone(storeRef) {
      if (window.__RD_WA_SELF_PHONE__) {
        return { phone: window.__RD_WA_SELF_PHONE__, source: window.__RD_WA_SELF_PHONE_SRC__ || 'cache' };
      }
      const lidFn =
        storeRef?.LidUtils?.getPhoneNumber ||
        storeRef?.LidUtils?.default?.getPhoneNumber ||
        null;
      const pickPhone = (raw, allowLidMap = true) => {
        if (!raw) return '';
        if (allowLidMap && typeof lidFn === 'function' && typeof raw === 'object') {
          const ser = String(raw._serialized || raw.id?._serialized || '');
          if (ser.endsWith('@lid')) {
            try {
              const mapped = lidFn(raw.id || raw);
              const mp = pickPhone(mapped, false);
              if (mp) return mp;
            } catch {}
          }
        }
        let s = '';
        if (typeof raw === 'object') {
          s = String(
            raw.user ||
              raw._serialized ||
              raw.phoneNumber?.user ||
              raw.phoneNumber?._serialized ||
              raw.id?.user ||
              raw.id?._serialized ||
              ''
          );
        } else {
          s = String(raw);
        }
        s = s.replace(/^["'\s]+|["'\s]+$/g, '');
        if (!s || s.includes('@lid') || s.includes('@g.us')) return '';
        const head = s.split('@')[0].split(':')[0];
        const digits = head.replace(/\D/g, '');
        if (digits.length >= 7 && digits.length <= 16) return `+${digits}`;
        return '';
      };

      const saveHit = (phone, source) => {
        window.__RD_WA_SELF_PHONE__ = phone;
        window.__RD_WA_SELF_PHONE_SRC__ = source;
        return { phone, source };
      };

      try {
        // 1. localStorage 中的 last-wid-md / last-wid / 含 @c.us 的本机 wid
        for (const k of ['last-wid-md', 'last-wid']) {
          const val = window.localStorage?.getItem(k);
          const p = pickPhone(val, false);
          if (p) return saveHit(p, `ls:${k}`);
        }
        if (window.localStorage) {
          for (let i = 0; i < window.localStorage.length; i++) {
            const k = window.localStorage.key(i);
            if (!k || !/(wid|me|phone|user)/i.test(k)) continue;
            const val = window.localStorage.getItem(k);
            if (val && /@(c\.us|s\.whatsapp\.net)/i.test(val)) {
              const p = pickPhone(val, false);
              if (p) return saveHit(p, `ls:${k}`);
            }
          }
        }
      } catch {}

      try {
        // 2. 新版 WhatsApp Meta module loader (window.require)
        if (typeof window.require === 'function') {
          const tryReq = (name) => {
            try { return window.require(name); } catch { return null; }
          };
          const meMod = tryReq('WAWebUserPrefsMeUser');
          const connMod = tryReq('WAWebConnModel');
          const contactMod = tryReq('WAWebContactCollection');
          const meContact =
            contactMod?.ContactCollection?.getMeContact?.() ||
            contactMod?.default?.getMeContact?.() ||
            null;
          const meCand = [
            ['mePnUser', meMod?.getMaybeMePnUser?.()],
            ['mePNandLID', meMod?.getMePNandLIDWids?.()?.phoneNumber],
            ['meUser', meMod?.getMeUser?.()],
            ['meMaybeUser', meMod?.getMaybeMeUser?.()],
            ['meLidUser', meMod?.getMaybeMeLidUser?.()],
            ['connWid', connMod?.Conn?.wid],
            ['connMe', connMod?.Conn?.me],
            ['meContactPn', meContact?.phoneNumber],
            ['meContactId', meContact?.id],
          ];
          for (const [label, c] of meCand) {
            const p = pickPhone(c, true);
            if (p) return saveHit(p, `req:${label}`);
          }
        }
      } catch {}

      try {
        // 3. 全局 Store / ChatCollection（含本人会话 + 本人发出的消息 + LID 反查）
        const storeCand = [
          ['storeMePn', window.Store?.User?.getMaybeMePnUser?.()],
          ['storeConnWid', window.Store?.Conn?.wid],
        ];
        for (const [label, c] of storeCand) {
          const p = pickPhone(c, true);
          if (p) return saveHit(p, label);
        }
        const chats = storeRef?.ChatCollection?.getModelsArray?.() || [];
        for (const chat of chats) {
          if (chat?.contact?.isMe) {
            const p =
              pickPhone(chat.contact.phoneNumber, true) ||
              pickPhone(chat.id, true) ||
              pickPhone(chat.contact.id, true);
            if (p) return saveHit(p, 'chat:isMe');
          }
        }
        for (const chat of chats.slice(0, 40)) {
          const msgs = chat?.msgs?.getModelsArray?.() || [];
          for (let i = msgs.length - 1; i >= Math.max(0, msgs.length - 12); i--) {
            const m = msgs[i];
            if (m?.id?.fromMe || m?.fromMe) {
              const p = pickPhone(m.from, true) || pickPhone(m.author, true);
              if (p) return saveHit(p, 'msg:fromMe');
            }
          }
        }
      } catch {}

      return { phone: '', source: 'none' };
    }

    function findPaneRows(paneSide) {
      if (!paneSide) return [];
      // 第1层：标准语义行选择器（过滤第三方 (0) 工具条）
      let rows = Array.from(
        paneSide.querySelectorAll(
          '[role="listitem"], [role="row"], [data-testid="cell-frame-container"]'
        )
      ).filter((el) => !isToolbarElement(el));
      if (rows.length > 0) return rows;

      // 第2层：扫描所有虚拟列表容器，选取包含最多真实聊天行（高度 54-150px 且非工具条）的容器
      const divs = Array.from(paneSide.querySelectorAll('div'));
      let bestChildren = [];
      for (const container of divs) {
        const ch = Array.from(container.children).filter((child) => {
          if (child.tagName !== 'DIV' || isToolbarElement(child)) return false;
          const st = child.getAttribute('style') || '';
          const hasRowStyle =
            st.includes('translate') ||
            st.includes('transform') ||
            st.includes('top:') ||
            st.includes('height:');
          const h = child.offsetHeight || child.getBoundingClientRect().height;
          return hasRowStyle && h >= 54 && h <= 150;
        });
        if (ch.length > bestChildren.length) {
          bestChildren = ch;
        }
      }
      if (bestChildren.length > 0) return bestChildren;

      // 第3层：从有效文本 span 向上回溯至外层单行容器 (52-150px 高, >=180px 宽)
      const spans = Array.from(
        paneSide.querySelectorAll('span[title], span[dir="auto"], span[dir="ltr"]')
      );
      const walkedRows = [];
      for (const sp of spans) {
        const sTxt = cleanTextVal(sp.getAttribute('title') || sp.textContent);
        if (!sTxt || /^\(\d+\)$/.test(sTxt) || isBanner(sTxt)) continue;

        let cur = sp.parentElement;
        let bestRowEl = null;
        while (cur && cur !== paneSide) {
          const rect = cur.getBoundingClientRect();
          const h = cur.offsetHeight || rect.height;
          const w = cur.offsetWidth || rect.width;
          if (h > 150) break;
          if (h >= 52 && h <= 150 && w >= 180 && !isToolbarElement(cur)) {
            bestRowEl = cur;
          }
          cur = cur.parentElement;
        }
        if (bestRowEl) {
          const dupIdx = walkedRows.findIndex(
            (ex) =>
              ex === bestRowEl ||
              ex.contains(bestRowEl) ||
              bestRowEl.contains(ex)
          );
          if (dupIdx === -1) {
            walkedRows.push(bestRowEl);
          } else if (bestRowEl.contains(walkedRows[dupIdx])) {
            walkedRows[dupIdx] = bestRowEl;
          }
        }
      }
      if (walkedRows.length > 0) return walkedRows;

      // 第4层：tabindex 兜底（过滤第三方 (0) 工具条）
      return Array.from(
        paneSide.querySelectorAll('div[tabindex="-1"], div[tabindex="0"]')
      ).filter((el) => !isToolbarElement(el));
    }

    function triggerRealMouseClick(el) {
      if (!el) return;
      const opts = { bubbles: true, cancelable: true, view: window, buttons: 1 };
      const cell = el.closest?.('[role="gridcell"]') || el;
      const targets = cell && cell !== el ? [el, cell] : [el];
      for (const t of targets) {
        try {
          t.dispatchEvent(new PointerEvent('pointerdown', opts));
          t.dispatchEvent(new MouseEvent('mousedown', opts));
          t.dispatchEvent(new PointerEvent('pointerup', opts));
          t.dispatchEvent(new MouseEvent('mouseup', opts));
          t.click();
        } catch {}
      }
    }

    function isEcho(txt) {
      const c = cleanTextVal(txt);
      if (!c) return true;
      if (outgoingSet.has(c)) return true;
      if (c.length > 10 && outgoingSet.has(c.slice(0, 18))) return true;
      if (
        c.includes('您好！我是专属顾问。已收到您的消息') ||
        c.includes('Clique no meu link e entre em contato comigo pelo WhatsApp') ||
        c.includes('https://wa.me/')
      ) {
        return true;
      }
      return false;
    }

    function isBanner(txt) {
      const t = cleanTextVal(txt);
      if (!t) return true;
      const list = [
        'Meta AI 產品服務',
        'Meta AI 产品服务',
        '端到端加密',
        '端對端加密',
        '訊息和通話已受',
        '消息和通话已受',
        '只有此對話中的使用者可以讀取',
        '只有此对话中的用户可以读取',
        'end-to-end encrypted',
        'mensagens e chamadas são protegidas',
        '點擊了解更多',
        '点击了解更多',
        '未知主題',
        '未知主题',
        '使用 WhatsApp Windows 版',
        '撥打電話',
        '搜尋或開始新對話',
        '搜索或开始新聊天',
      ];
      for (const p of list) {
        if (t.includes(p)) return true;
      }
      if (
        /^(今天|昨天|Today|Yesterday|Hoje|Ontem|星期.|週.|\d{1,2}:\d{2}(\s*[AP]M)?|\d{1,2}\/\d{1,2}\/\d{2,4})$/i.test(
          t
        )
      ) {
        return true;
      }
      return false;
    }

    const host = window.location.hostname;

    // ==================== A. WhatsApp Web 提取逻辑 ====================
    if (host.includes('whatsapp.com')) {
      function parseMainChat(mainNode) {
        if (!mainNode) return { hasMain: false };

        const headerSpans = mainNode.querySelectorAll(
          'header span[dir="auto"], header span[title]'
        );
        let customerName = '';
        for (const sp of headerSpans) {
          const t = cleanTextVal(sp.getAttribute('title') || sp.textContent);
          if (
            t &&
            t.length > 0 &&
            t.length < 45 &&
            !isBanner(t) &&
            !t.includes('online') &&
            !t.includes('在线') &&
            !t.includes('在線') &&
            !t.includes('click here') &&
            !t.includes('點擊此處') &&
            !t.includes('点击此处')
          ) {
            customerName = t;
            break;
          }
        }

        if (isExcludedChatName(customerName)) {
          return { hasMain: true, skippedGroup: customerName };
        }

        const mainRect = mainNode.getBoundingClientRect();
        const mainCenterX = mainRect.left + mainRect.width / 2;

        let msgContainers = Array.from(
          mainNode.querySelectorAll(
            'div.message-in, div.message-out, [data-id^="false_"], [data-id^="true_"], div.copyable-text[data-pre-plain-text]'
          )
        );
        if (msgContainers.length === 0) {
          msgContainers = Array.from(mainNode.querySelectorAll('[role="row"]'));
        }

        const rawTurns = [];
        const seenRowEls = [];

        for (const node of msgContainers) {
          if (node.closest('footer') || node.closest('header')) continue;
          if (
            node.closest('[data-testid="quoted-message"]') ||
            node.closest('._aju3')
          ) {
            continue;
          }

          const rowRoot =
            node.closest('[data-id^="false_"], [data-id^="true_"]') ||
            node.closest('div.message-in, div.message-out') ||
            node.closest('[role="row"]') ||
            node;

          if (
            seenRowEls.some(
              (seen) =>
                seen === rowRoot ||
                seen.contains(rowRoot) ||
                rowRoot.contains(seen)
            )
          ) {
            continue;
          }
          seenRowEls.push(rowRoot);

          const candSelectors = [
            'span.selectable-text span',
            'span.selectable-text',
            'div.copyable-text span[dir]',
            'span[dir="ltr"]',
            'span[dir="auto"]',
          ];
          let selectable = null;
          for (const sel of candSelectors) {
            const matches = Array.from(rowRoot.querySelectorAll(sel));
            const valid = matches.find(
              (el) =>
                !el.closest('[data-testid="quoted-message"], ._aju3') &&
                cleanTextVal(el.textContent).length > 0
            );
            if (valid) {
              selectable = valid;
              break;
            }
          }

          if (!selectable) continue;
          const txt = cleanTextVal(selectable.textContent);
          if (!txt || isBanner(txt)) continue;

          const dataId =
            rowRoot.getAttribute?.('data-id') ||
            rowRoot.querySelector?.('[data-id]')?.getAttribute('data-id') ||
            '';
          const copyableEl = rowRoot.getAttribute?.('data-pre-plain-text')
            ? rowRoot
            : rowRoot.querySelector?.('[data-pre-plain-text]');
          const prePlain =
            copyableEl?.getAttribute?.('data-pre-plain-text') || '';

          const isMsgIn =
            dataId.startsWith('false_') ||
            rowRoot.classList?.contains('message-in') ||
            Boolean(rowRoot.querySelector?.('.message-in'));

          const isMsgOut =
            dataId.startsWith('true_') ||
            rowRoot.classList?.contains('message-out') ||
            Boolean(rowRoot.querySelector?.('.message-out'));

          const hasMyCheck = Boolean(
            rowRoot.querySelector?.(
              '[data-icon="msg-dblcheck"], [data-icon="msg-check"], [data-icon="msg-time"], [data-icon*="dblcheck"], [data-icon*="status-check"]'
            )
          );

          let isFromMeByPre = false;
          let isCustByPre = false;
          if (prePlain && customerName) {
            const m = prePlain.match(/\]\s*(.+?):\s*$/);
            if (m && m[1]) {
              const author = cleanTextVal(m[1]);
              if (
                author === customerName ||
                customerName.includes(author) ||
                author.includes(customerName)
              ) {
                isCustByPre = true;
              } else {
                isFromMeByPre = true;
              }
            }
          }

          const sRect = selectable.getBoundingClientRect();
          const leftGap = Math.max(0, sRect.left - mainRect.left);
          const rightGap = Math.max(0, mainRect.right - sRect.right);
          const isCloserToRight =
            sRect.width > 0 &&
            rightGap + 20 < leftGap &&
            sRect.left > mainCenterX - 30;

          let isFromMe = false;
          if (isMsgIn) {
            isFromMe = false;
          } else if (
            isMsgOut ||
            hasMyCheck ||
            isFromMeByPre ||
            isEcho(txt)
          ) {
            isFromMe = true;
          } else if (isCustByPre) {
            isFromMe = false;
          } else if (isCloserToRight) {
            isFromMe = true;
          }

          rawTurns.push({
            sender: isFromMe ? 'agent' : 'customer',
            text: txt,
          });
        }

        if (rawTurns.length === 0) {
          return { hasMain: true, customerName, turnsCount: 0, openChat: null };
        }

        const lastTurn = rawTurns[rawTurns.length - 1];
        const lastSenderIsCustomer = lastTurn.sender === 'customer';

        const latestCustomerBatch = [];
        if (lastSenderIsCustomer) {
          for (let i = rawTurns.length - 1; i >= 0; i--) {
            if (rawTurns[i].sender === 'customer') {
              latestCustomerBatch.unshift(rawTurns[i].text);
            } else {
              break;
            }
          }
        }

        return {
          hasMain: true,
          customerName,
          turnsCount: rawTurns.length,
          lastTurn,
          openChat: {
            customerId: customerName,
            customerName,
            text: lastSenderIsCustomer ? lastTurn.text : '',
            recentCustomerBatch: latestCustomerBatch.slice(-5),
            chatHistory: rawTurns.slice(-maxMsgsLimit),
            lastSenderIsCustomer,
          },
        };
      }

      // 0. 无感内存直连：直接从 WhatsApp 主环境 (world: MAIN) 读取内部 ChatCollection 与消息模型
      // 完全不点击左侧 #pane-side、不切换用户的任何分类文件夹！
      function resolveWaMainStore() {
        const cached = window.__RD_WA_STORE__;
        if (cached && cached.ChatCollection?.getModelsArray) {
          return cached;
        }
        const found = {
          ChatCollection: null,
          SendMsgAction: null,
          Cmd: null,
          LidUtils: null,
          LoadMessages: null,
          source: 'none',
        };

        // 途径 A：新版 WhatsApp Meta module loader (window.require)
        if (typeof window.require === 'function') {
          const tryReq = (name) => {
            try {
              return window.require(name);
            } catch {
              return null;
            }
          };
          const mChat =
            tryReq('WAWebChatCollection') || tryReq('WAWebCollections');
          if (mChat?.ChatCollection?.getModelsArray) {
            found.ChatCollection = mChat.ChatCollection;
          } else if (mChat?.default?.getModelsArray) {
            found.ChatCollection = mChat.default;
          }
          const mSend = tryReq('WAWebSendMsgChatAction');
          if (
            mSend &&
            (typeof mSend.sendTextMsgToChat === 'function' ||
              typeof mSend.addAndSendMsgToChat === 'function')
          ) {
            found.SendMsgAction = mSend;
          }
          const mCmd = tryReq('WAWebCmd');
          if (mCmd?.Cmd) {
            found.Cmd = mCmd.Cmd;
          } else if (mCmd?.default?.openChatBottom || mCmd?.openChatBottom) {
            found.Cmd = mCmd.default || mCmd;
          }
          found.LidUtils =
            tryReq('WAWebLidMigrationUtils') ||
            tryReq('WAWebWidToLid') ||
            null;
          found.LoadMessages =
            tryReq('WAWebChatLoadMessages') || null;
          if (found.ChatCollection) {
            found.source = 'window.require';
          }
        }

        // 途径 B：全局 Store / WPP
        if (!found.ChatCollection && window.Store?.Chat?.getModelsArray) {
          found.ChatCollection = window.Store.Chat;
          found.SendMsgAction = found.SendMsgAction || window.Store;
          found.Cmd = found.Cmd || window.Store.Cmd;
          found.source = 'window.Store';
        }

        // 途径 C：Webpack Chunk 探测兜底
        if (
          !found.ChatCollection &&
          Array.isArray(window.webpackChunkwhatsapp_web_client)
        ) {
          try {
            let wpReq = null;
            const cid = '__rd_probe_' + Date.now();
            window.webpackChunkwhatsapp_web_client.push([
              [cid],
              {},
              (req) => {
                wpReq = req;
              },
            ]);
            const modules = wpReq?.c ? Object.values(wpReq.c) : [];
            for (const m of modules) {
              const exp = m?.exports;
              if (!exp || typeof exp !== 'object') continue;
              try {
                if (!found.ChatCollection) {
                  const cand =
                    exp.ChatCollection ||
                    exp.default?.ChatCollection ||
                    (typeof exp.getModelsArray === 'function' && exp.find ? exp : null);
                  if (cand && typeof cand.getModelsArray === 'function') {
                    const arr = cand.getModelsArray();
                    if (
                      Array.isArray(arr) &&
                      (arr.length === 0 || arr[0]?.msgs !== undefined)
                    ) {
                      found.ChatCollection = cand;
                    }
                  }
                }
                if (
                  !found.SendMsgAction &&
                  (typeof exp.sendTextMsgToChat === 'function' ||
                    typeof exp.addAndSendMsgToChat === 'function')
                ) {
                  found.SendMsgAction = exp;
                }
                if (
                  !found.Cmd &&
                  (exp.Cmd?.openChatBottom || typeof exp.openChatBottom === 'function')
                ) {
                  found.Cmd = exp.Cmd || exp;
                }
              } catch {}
            }
            if (found.ChatCollection && found.source === 'none') {
              found.source = 'webpackChunk';
            }
          } catch {}
        }

        if (found.ChatCollection) {
          window.__RD_WA_STORE__ = found;
        }
        return found;
      }

      function extractRealCustomerPhone(chat, wid, storeRef) {
        try {
          if (wid && (wid.endsWith('@c.us') || wid.endsWith('@s.whatsapp.net'))) {
            const u = wid.split('@')[0].replace(/\D/g, '');
            if (u.length >= 7 && u.length <= 16) return `+${u}`;
          }
          const pnObj = chat?.contact?.phoneNumber;
          if (pnObj) {
            const pu = String(pnObj.user || pnObj._serialized || pnObj || '')
              .split('@')[0]
              .replace(/\D/g, '');
            if (pu.length >= 7 && pu.length <= 16) return `+${pu}`;
          }
          const lidFn =
            storeRef?.LidUtils?.getPhoneNumber ||
            storeRef?.LidUtils?.default?.getPhoneNumber;
          if (typeof lidFn === 'function' && chat?.id) {
            const mapped = lidFn(chat.id);
            const mu = String(mapped?.user || mapped?._serialized || '')
              .split('@')[0]
              .replace(/\D/g, '');
            if (mu.length >= 7 && mu.length <= 16) return `+${mu}`;
          }
          for (const f of [chat?.contact?.formattedName, chat?.formattedTitle]) {
            const s = cleanTextVal(f);
            const d = s.replace(/\D/g, '');
            if (s.startsWith('+') && d.length >= 7 && d.length <= 16) return `+${d}`;
          }
        } catch {}
        return '';
      }

      function extractCustomerAvatarUrl(chat) {
        try {
          const pic = chat?.contact?.profilePicThumbObj;
          const url = pic?.eurl || pic?.img || pic?.imgFull || '';
          if (typeof url === 'string' && (url.startsWith('http') || url.startsWith('data:image/'))) {
            return url;
          }
        } catch {}
        return '';
      }

      const mainEl = document.querySelector('#main');
      const parsedMain = parseMainChat(mainEl);
      const store = resolveWaMainStore();
      const memoryUnreadChats = [];
      const memorySampleNames = [];
      let totalChatsInMemory = 0;

      if (store?.ChatCollection?.getModelsArray) {
        try {
          const allChats = store.ChatCollection.getModelsArray() || [];
          totalChatsInMemory = allChats.length;

          // 分层扫描：平时后台扫前 120 个最活跃会话，手动深度扫描扩至 220 个会话并自动补齐冷未读消息
          const sortedChats = [...allChats].sort(
            (a, b) => Number(b?.t || 0) - Number(a?.t || 0)
          );
          const recentActiveCutoff = Math.floor((Date.now() - 48 * 3600 * 1000) / 1000);
          const scanCap = forceOpenUnread ? 220 : 120;
          let validPrivateIdx = 0;
          let hydratedColdCount = 0;

          for (const chat of sortedChats.slice(0, scanCap)) {
            if (!chat) continue;
            const wid = String(chat.id?._serialized || chat.id || '');
            if (!wid) continue;
            if (
              chat.isGroup ||
              chat.isPSA ||
              wid === '0@c.us' ||
              wid.endsWith('@g.us') ||
              wid.endsWith('@broadcast') ||
              wid.includes('@newsletter') ||
              wid.includes('status') ||
              wid.startsWith('1313555')
            ) {
              continue;
            }

            const realPhone = extractRealCustomerPhone(chat, wid, store);
            const customerName = cleanTextVal(
              chat.formattedTitle ||
                chat.name ||
                chat.contact?.name ||
                chat.contact?.pushname ||
                realPhone ||
                chat.id?.user ||
                wid.split('@')[0]
            );
            if (isExcludedChatName(customerName)) continue;
            validPrivateIdx += 1;

            const unreadNum = Number(chat.unreadCount || 0);
            let msgModels = chat.msgs?.getModelsArray?.() || [];

            // 历史消息深度补齐：WhatsApp 内存里未点开的会话经常只有 0~1 条预览消息；
            // 只要该会话是未读或最后一句来自客户且当前加载不足 15 条，无论后台轮询还是手动扫描都自动拉全历史，彻底杜绝 AI 失忆重问
            const lastKeyFromCustomer = chat.lastReceivedKey?.fromMe === false;
            const lastLoadedFromMe =
              msgModels.length > 0
                ? Boolean(msgModels[msgModels.length - 1]?.id?.fromMe ?? msgModels[msgModels.length - 1]?.fromMe)
                : false;
            const looksCustomerWaiting =
              unreadNum > 0 ||
              unreadNum === -1 ||
              lastKeyFromCustomer ||
              (msgModels.length > 0 && !lastLoadedFromMe);
            const hydrateCache = (window.__RD_HYDRATED_AT__ = window.__RD_HYDRATED_AT__ || new Map());
            const lastHydratedAt = Number(hydrateCache.get(wid) || 0);
            const hydrateCooldownMs = forceOpenUnread ? 30000 : 300000;
            const maxHydratePerScan = forceOpenUnread ? 16 : 6;
            const isRecentForHydrate =
              Number(chat.t || 0) >= recentActiveCutoff || unreadNum > 0 || unreadNum === -1;

            if (
              looksCustomerWaiting &&
              isRecentForHydrate &&
              msgModels.length < 15 &&
              Date.now() - lastHydratedAt > hydrateCooldownMs &&
              hydratedColdCount < maxHydratePerScan &&
              typeof store?.LoadMessages?.loadEarlierMsgs === 'function'
            ) {
              hydratedColdCount += 1;
              hydrateCache.set(wid, Date.now());
              try {
                for (let pass = 0; pass < 2; pass++) {
                  const beforeLen = msgModels.length;
                  await Promise.race([
                    store.LoadMessages.loadEarlierMsgs(chat),
                    new Promise((r) => setTimeout(r, 900)),
                  ]);
                  msgModels = chat.msgs?.getModelsArray?.() || [];
                  if (msgModels.length >= 15 || msgModels.length <= beforeLen) break;
                }
              } catch {}
            }

            const rawTurns = [];
            for (const m of msgModels.slice(-Math.max(120, maxMsgsLimit * 2))) {
              if (!m) continue;
              if (minMsgEpochSec > 0 && Number(m.t || 0) > 0 && Number(m.t) < minMsgEpochSec) {
                continue;
              }
              if (
                m.type === 'e2e_notification' ||
                m.type === 'notification_template' ||
                m.type === 'gp2' ||
                m.type === 'protocol'
              ) {
                continue;
              }
              const txt = cleanTextVal(m.body || m.caption || m.text || '');
              if (!txt || isBanner(txt)) continue;
              const isFromMe = Boolean(m.id?.fromMe ?? m.fromMe) || isEcho(txt);
              rawTurns.push({
                sender: isFromMe ? 'agent' : 'customer',
                text: txt,
              });
            }

            // 兜底：若冷未读会话依然只有预览文本，用预览文本补齐，绝不漏掉真实未读客户
            if (rawTurns.length === 0 && (unreadNum > 0 || unreadNum === -1) && lastKeyFromCustomer) {
              const prevTxt = cleanTextVal(
                chat.__x_previewMessage?.body || chat.previewMessage?.body || ''
              );
              if (prevTxt && !isBanner(prevTxt)) {
                rawTurns.push({ sender: 'customer', text: prevTxt });
              }
            }

            if (memorySampleNames.length < 5) {
              memorySampleNames.push({
                name: customerName,
                phone: realPhone,
                unread: unreadNum,
                turns: rawTurns.length,
                lastSender: rawTurns[rawTurns.length - 1]?.sender || '',
              });
            }

            if (rawTurns.length === 0) continue;
            const lastTurn = rawTurns[rawTurns.length - 1];
            const lastSenderIsCustomer = lastTurn.sender === 'customer';

            const isRecentActive = Number(chat.t || 0) >= recentActiveCutoff;
            const isEligible =
              ((unreadNum > 0 || unreadNum === -1) && lastSenderIsCustomer) ||
              (lastSenderIsCustomer && validPrivateIdx <= 50 && isRecentActive) ||
              (forceOpenUnread && lastSenderIsCustomer && validPrivateIdx <= 100);

            if (!isEligible) continue;

            const latestCustomerBatch = [];
            for (let i = rawTurns.length - 1; i >= 0; i--) {
              if (rawTurns[i].sender === 'customer') {
                latestCustomerBatch.unshift(rawTurns[i].text);
              } else {
                break;
              }
            }

            memoryUnreadChats.push({
              customerId: customerName,
              customerName,
              customerPhone: realPhone || undefined,
              customerAvatar: extractCustomerAvatarUrl(chat) || undefined,
              chatWid: wid,
              unreadCount: unreadNum,
              t: Number(chat.t || 0),
              text: lastTurn.text,
              recentCustomerBatch: latestCustomerBatch.slice(-5),
              chatHistory: rawTurns.slice(-maxMsgsLimit),
              lastSenderIsCustomer: true,
            });
          }
        } catch {}
      }

      memoryUnreadChats.sort(
        (a, b) =>
          Number(b.unreadCount > 0) - Number(a.unreadCount > 0) ||
          Number(b.t || 0) - Number(a.t || 0)
      );

      const selfAvatarUrl = extractWaSelfAvatar();
      const selfPhoneInfo = extractWaSelfPhone(store);

      return {
        platform: 'whatsapp',
        avatarUrl: selfAvatarUrl || undefined,
        accountPhone: selfPhoneInfo?.phone || undefined,
        openChat: parsedMain.openChat || null,
        memoryUnreadChats: memoryUnreadChats.slice(0, 100),
        sidebarUnreplied: [],
        debug: {
          extVersion: '0.9.2',
          selfPhone: selfPhoneInfo?.phone || '',
          selfPhoneSource: selfPhoneInfo?.source || 'none',
          memoryStoreOk: Boolean(store?.ChatCollection),
          storeSource: store?.source || 'none',
          totalChatsInMemory,
          memoryUnreadCount: memoryUnreadChats.length,
          memorySampleNames,
          hasMain: Boolean(mainEl),
          customerName: parsedMain.customerName || '',
          skippedGroup: parsedMain.skippedGroup || '',
          turnsCount: parsedMain.turnsCount || 0,
          lastTurn: parsedMain.lastTurn || null,
        },
      };
    }

    // ==================== B. Facebook 提取逻辑 ====================
    let realName = '';
    const navProfileSpan = document.querySelector(
      'div[role="navigation"] ul li:first-child a span[dir="auto"]'
    );
    if (navProfileSpan && navProfileSpan.textContent.trim().length > 1) {
      realName = navProfileSpan.textContent.trim();
    }
    if (!realName) {
      const h1List = Array.from(document.querySelectorAll('h1'));
      for (const h of h1List) {
        const t = (h.textContent || '').trim();
        if (
          t &&
          t.length > 1 &&
          t.length < 40 &&
          !/^(Facebook|Messenger|Chats|聊天室|通知|Notifications|首頁|首页|Home)$/i.test(
            t
          )
        ) {
          realName = t;
          break;
        }
      }
    }

    const editor =
      document.querySelector(
        'div[role="dialog"] div[contenteditable="true"][role="textbox"]'
      ) ||
      document.querySelector(
        'div[role="main"] div[contenteditable="true"][role="textbox"]'
      ) ||
      document.querySelector('div[contenteditable="true"][role="textbox"]') ||
      document.querySelector('textarea');

    if (!editor) {
      return {
        platform: 'fb_page',
        accountName: realName,
        openChat: null,
        sidebarUnreplied: [],
      };
    }

    const container =
      editor.closest('div[role="dialog"]') ||
      editor.closest('div[role="main"]') ||
      editor.closest('div[role="region"]') ||
      document.body;

    const cRect = container.getBoundingClientRect();
    const editorRect = editor.getBoundingClientRect();

    const headerEl =
      container.querySelector('h1 span[dir="auto"], h1') ||
      container.querySelector('h2 span[dir="auto"], h2') ||
      container.querySelector('h3 span[dir="auto"], h3') ||
      container.querySelector('a[role="link"] span[dir="auto"]');
    let customerName = (headerEl?.textContent || '').trim();
    if (!customerName || isBanner(customerName)) {
      customerName = 'Facebook 客户';
    }

    const dirNodes = Array.from(container.querySelectorAll('div[dir="auto"]'));
    const rawTurns = [];

    for (const el of dirNodes) {
      if (el.closest('[contenteditable="true"], textarea')) continue;
      if (el.closest('header, nav, h1, h2, h3')) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      if (rect.top < cRect.top + 30 || rect.bottom > editorRect.top + 5) {
        continue;
      }

      const txt = (el.textContent || '').trim();
      if (
        !txt ||
        txt === customerName ||
        txt.length > 1500 ||
        isBanner(txt)
      ) {
        continue;
      }

      const rowWrapper = el.closest('div[role="row"]') || el.parentElement;
      const rowAriaText = rowWrapper?.textContent || '';
      const hasYouSentLabel =
        /^(You sent|你发送了|你傳送了|Vous avez envoyé)/i.test(
          rowAriaText.trim()
        );

      const leftGap = Math.max(0, rect.left - cRect.left);
      const rightGap = Math.max(0, cRect.right - rect.right);
      const isCloserToRight = rightGap + 15 < leftGap;

      const isFromMe =
        hasYouSentLabel || isCloserToRight || isEcho(txt);

      rawTurns.push({
        sender: isFromMe ? 'agent' : 'customer',
        text: txt,
      });
    }

    if (rawTurns.length === 0) {
      return {
        platform: 'fb_page',
        accountName: realName,
        openChat: null,
        sidebarUnreplied: [],
      };
    }

    const lastTurn = rawTurns[rawTurns.length - 1];
    const lastSenderIsCustomer = lastTurn.sender === 'customer';
    const latestCustomerBatch = [];
    if (lastSenderIsCustomer) {
      for (let i = rawTurns.length - 1; i >= 0; i--) {
        if (rawTurns[i].sender === 'customer') {
          latestCustomerBatch.unshift(rawTurns[i].text);
        } else {
          break;
        }
      }
    }

    return {
      platform: 'fb_page',
      accountName: realName,
      openChat: {
        customerId: customerName,
        customerName,
        text: lastSenderIsCustomer ? lastTurn.text : '',
        recentCustomerBatch: latestCustomerBatch.slice(-5),
        chatHistory: rawTurns.slice(-maxMsgsLimit),
        lastSenderIsCustomer,
      },
      sidebarUnreplied: [],
    };
  } catch (err) {
    return { error: String(err) };
  }
}

/**
 * 黄金折中版发送引擎（v0.6.2）：
 * 1) 优先用多签名 WAWebCmd 打开目标会话 + 真实输入框 focus/insertText/Send；
 * 2) 若 Cmd 未切开右侧窗口，降级在 #pane-side 严格精确姓名匹配(>=4字符，绝不碰(0)与文件夹)点击；
 * 3) 若 UI 仍未就绪，兜底内存 SendMsgAction / WPP 发送，避免静默丢消息并返回诊断信息。
 */
async function inPageSendReply(replyText, targetCustomerName, targetWid) {
  function cleanTextVal(s) {
    return String(s || '')
      .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
      .replace(/\u00a0/g, ' ')
      .trim();
  }

  const cleanText = cleanTextVal(replyText);
  if (!cleanText) return { ok: false, method: 'none', reason: 'empty_text' };

  if (
    window.__RD_LAST_SENT_TXT__ === cleanText &&
    Date.now() - (window.__RD_LAST_SENT_TIME__ || 0) < 8000
  ) {
    return { ok: false, method: 'none', reason: 'dedup_8s' };
  }

  const host = window.location.hostname;
  let inputEl = null;
  let sendBtn = null;
  let openMethod = 'already_open';

  if (host.includes('whatsapp.com')) {
    const store = window.__RD_WA_STORE__ || {};
    const targetClean = cleanTextVal(targetCustomerName);
    let targetChat = null;

    if (store?.ChatCollection?.getModelsArray) {
      const chats = store.ChatCollection.getModelsArray() || [];
      if (targetWid) {
        targetChat = chats.find(
          (c) => String(c?.id?._serialized || c?.id || '') === targetWid
        );
      }
      if (!targetChat && targetClean && targetClean.length >= 3) {
        targetChat = chats.find((c) => {
          if (!c || c.isGroup) return false;
          const cname = cleanTextVal(
            c.formattedTitle || c.name || c.contact?.name || c.id?.user || ''
          );
          return (
            cname === targetClean ||
            (cname.length >= 3 && targetClean.includes(cname)) ||
            (targetClean.length >= 3 && cname.includes(targetClean))
          );
        });
      }
    }

    const getWaInput = () =>
      document.querySelector(
        '#main footer div[contenteditable="true"][role="textbox"]'
      ) ||
      document.querySelector('#main footer div[contenteditable="true"]') ||
      document.querySelector('footer div[contenteditable="true"]');

    const getHeaderTexts = () =>
      Array.from(
        document.querySelectorAll(
          '#main header span[title], #main header span[dir="auto"]'
        )
      )
        .map((sp) => cleanTextVal(sp.getAttribute('title') || sp.textContent))
        .filter((t) => t && t.length > 0 && t.length < 45 && !/^Meta AI$/i.test(t));

    const getHeaderMatches = () => {
      if (!targetClean) return true;
      const hts = getHeaderTexts();
      return hts.some(
        (ht) =>
          ht === targetClean ||
          (targetClean.length >= 3 && ht.includes(targetClean)) ||
          (ht.length >= 3 && targetClean.includes(ht))
      );
    };

    inputEl = getWaInput();
    if ((!inputEl || !getHeaderMatches()) && targetChat && store?.Cmd) {
      const cmdAttempts = [];
      if (typeof store.Cmd.openChatBottom === 'function') {
        cmdAttempts.push(['Cmd.openChatBottom({chat})', () => store.Cmd.openChatBottom({ chat: targetChat })]);
        cmdAttempts.push(['Cmd.openChatBottom(chat)', () => store.Cmd.openChatBottom(targetChat)]);
      }
      if (typeof store.Cmd.openChatFromUnread === 'function') {
        cmdAttempts.push(['Cmd.openChatFromUnread(chat)', () => store.Cmd.openChatFromUnread(targetChat)]);
        cmdAttempts.push(['Cmd.openChatFromUnread({chat})', () => store.Cmd.openChatFromUnread({ chat: targetChat })]);
      }
      if (typeof store.Cmd.openChatAt === 'function') {
        cmdAttempts.push(['Cmd.openChatAt({chat})', () => store.Cmd.openChatAt({ chat: targetChat })]);
        cmdAttempts.push(['Cmd.openChatAt(chat)', () => store.Cmd.openChatAt(targetChat)]);
      }
      for (const [label, fn] of cmdAttempts) {
        try {
          await fn();
          await new Promise((res) => setTimeout(res, 550));
          inputEl = getWaInput();
          if (inputEl && getHeaderMatches()) {
            openMethod = label;
            break;
          }
        } catch {}
      }
    }

    // 兜底 B：若 Cmd 未切换右侧对话框，在 #pane-side 精确匹配客户姓名点击（长度>=4，绝不误点(0)或分类夹子）
    if ((!getWaInput() || !getHeaderMatches()) && targetClean && targetClean.length >= 4) {
      try {
        const spans = Array.from(
          document.querySelectorAll('#pane-side span[title], #pane-side span[dir="auto"]')
        );
        const exactSpan = spans.find((sp) => {
          const txt = cleanTextVal(sp.getAttribute('title') || sp.textContent);
          return txt && txt === targetClean;
        });
        if (exactSpan) {
          const row =
            exactSpan.closest('div[role="listitem"], div[role="row"], div[tabindex="-1"]') ||
            exactSpan;
          row.click();
          await new Promise((res) => setTimeout(res, 600));
          inputEl = getWaInput();
          if (inputEl && getHeaderMatches()) {
            openMethod = 'pane_side_exact_click';
          }
        }
      } catch {}
    }

    inputEl = getWaInput();
    const matchedNow = getHeaderMatches();

    // 兜底 C：UI 打开失败时尝试内存 SendMsgAction / WPP 直接发送，避免静默丢单
    if (!inputEl || !matchedNow) {
      let memSentMethod = '';
      if (targetChat && typeof store?.SendMsgAction?.sendTextMsgToChat === 'function') {
        try {
          await store.SendMsgAction.sendTextMsgToChat(targetChat, cleanText);
          memSentMethod = 'SendMsgAction.sendTextMsgToChat';
        } catch {}
      }
      if (!memSentMethod && typeof window.WPP?.chat?.sendTextMessage === 'function') {
        const jid = targetWid || String(targetChat?.id?._serialized || '');
        if (jid) {
          try {
            await window.WPP.chat.sendTextMessage(jid, cleanText);
            memSentMethod = 'WPP.chat.sendTextMessage';
          } catch {}
        }
      }
      if (memSentMethod) {
        window.__RD_LAST_SENT_TXT__ = cleanText;
        window.__RD_LAST_SENT_TIME__ = Date.now();
        const outgoingSet = window.__RD_SENT_SET__ || new Set();
        window.__RD_SENT_SET__ = outgoingSet;
        outgoingSet.add(cleanText);
        if (cleanText.length > 10) outgoingSet.add(cleanText.slice(0, 18));
        return { ok: true, method: memSentMethod, reason: 'ui_open_failed_used_memory_send' };
      }
      return {
        ok: false,
        method: 'none',
        reason: inputEl ? 'header_mismatch' : 'no_input_el',
        hasTargetChat: !!targetChat,
        headerTexts: getHeaderTexts(),
      };
    }
  } else {
    inputEl =
      document.querySelector(
        'div[role="dialog"] div[contenteditable="true"][role="textbox"]'
      ) ||
      document.querySelector(
        'div[role="main"] div[contenteditable="true"][role="textbox"]'
      ) ||
      document.querySelector('div[contenteditable="true"][role="textbox"]') ||
      document.querySelector('textarea');
  }

  if (!inputEl) {
    return { ok: false, method: 'none', reason: 'no_input_el' };
  }

  window.__RD_LAST_SENT_TXT__ = cleanText;
  window.__RD_LAST_SENT_TIME__ = Date.now();

  const outgoingSet = window.__RD_SENT_SET__ || new Set();
  window.__RD_SENT_SET__ = outgoingSet;
  outgoingSet.add(cleanText);
  if (cleanText.length > 10) outgoingSet.add(cleanText.slice(0, 18));

  inputEl.focus();
  await new Promise((res) => setTimeout(res, 120));
  document.execCommand('insertText', false, cleanText);
  inputEl.dispatchEvent(new InputEvent('input', { bubbles: true }));
  await new Promise((res) => setTimeout(res, 350));

  if (host.includes('whatsapp.com')) {
    const icon = document.querySelector(
      '#main footer span[data-icon="send"], #main footer span[data-icon="wds-ic-send-filled"], footer span[data-icon="send"]'
    );
    sendBtn = icon
      ? icon.closest('button') || icon
      : document.querySelector(
          '#main footer button[aria-label*="Send"], #main footer button[aria-label*="发送"], #main footer button[aria-label*="傳送"]'
        );
  } else {
    sendBtn = document.querySelector(
      'div[aria-label="Press enter to send"], div[aria-label="Send"], button[aria-label="Send"], [aria-label*="发送"], [aria-label*="傳送"]'
    );
  }

  if (sendBtn) {
    sendBtn.click();
  } else {
    inputEl.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Enter',
        code: 'Enter',
        keyCode: 13,
        which: 13,
        bubbles: true,
        cancelable: true,
      })
    );
  }

  return { ok: true, method: openMethod, reason: sendBtn ? 'clicked_send_btn' : 'pressed_enter' };
}

const sendDebugLogs = [];
const pendingSendCooldownMap = new Map();
const routeScanConfigMap = new Map();
function pushSendDebugLog(entry) {
  sendDebugLogs.push({ ts: Date.now(), ...entry });
  if (sendDebugLogs.length > 10) sendDebugLogs.shift();
}

/**
 * 在 WhatsApp 网页内存中批量检索粘贴的客户号码/ID：
 * 仅返回确实存在对话记录（非陌生空会话）的客户及其真实归属、头像和历史消息。
 */
async function inPageLookupCustomers(queries, maxMsgsLimit = 80) {
  try {
    const store = window.__RD_WA_STORE__;
    if (!store?.ChatCollection?.getModelsArray) return [];
    const allChats = store.ChatCollection.getModelsArray() || [];
    const cleanTextVal = (s) =>
      String(s || '')
        .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
        .replace(/\u00a0/g, ' ')
        .trim();
    const normDigits = (s) => {
      const d = String(s || '').replace(/\D/g, '');
      return d.length >= 7 ? d : '';
    };
    const qList = (Array.isArray(queries) ? queries : [])
      .map((q) => {
        const raw = cleanTextVal(q);
        return {
          raw,
          lower: raw.toLowerCase(),
          digits: normDigits(raw.split('@')[0]),
        };
      })
      .filter((q) => q.raw);

    if (qList.length === 0) return [];
    const results = [];

    for (const chat of allChats) {
      if (!chat || chat.isGroup || chat.isPSA) continue;
      const wid = String(chat.id?._serialized || chat.id || '');
      if (!wid || wid === '0@c.us' || wid.endsWith('@g.us') || wid.endsWith('@broadcast')) continue;

      let realPhone = '';
      if (wid.endsWith('@c.us') || wid.endsWith('@s.whatsapp.net')) {
        const u = wid.split('@')[0].replace(/\D/g, '');
        if (u.length >= 7 && u.length <= 16) realPhone = `+${u}`;
      }
      if (!realPhone && chat.contact?.phoneNumber) {
        const pu = String(chat.contact.phoneNumber.user || chat.contact.phoneNumber._serialized || '')
          .split('@')[0]
          .replace(/\D/g, '');
        if (pu.length >= 7 && pu.length <= 16) realPhone = `+${pu}`;
      }
      if (!realPhone && typeof store?.LidUtils?.getPhoneNumber === 'function' && chat.id) {
        try {
          const mapped = store.LidUtils.getPhoneNumber(chat.id);
          const mu = String(mapped?.user || '').replace(/\D/g, '');
          if (mu.length >= 7 && mu.length <= 16) realPhone = `+${mu}`;
        } catch {}
      }

      const customerName = cleanTextVal(
        chat.formattedTitle ||
          chat.name ||
          chat.contact?.name ||
          chat.contact?.pushname ||
          realPhone ||
          wid.split('@')[0]
      );
      const chatDigits = normDigits(realPhone) || normDigits(wid.split('@')[0]) || normDigits(customerName);
      const widLower = wid.toLowerCase();
      const nameLower = customerName.toLowerCase();

      const matchedQuery = qList.some((q) => {
        if (q.digits && chatDigits) {
          return chatDigits === q.digits || chatDigits.endsWith(q.digits) || q.digits.endsWith(chatDigits);
        }
        return widLower === q.lower || nameLower === q.lower;
      });
      if (!matchedQuery) continue;

      let msgModels = chat.msgs?.getModelsArray?.() || [];
      if (msgModels.length < 20 && typeof store?.LoadMessages?.loadEarlierMsgs === 'function') {
        try {
          for (let pass = 0; pass < 2; pass++) {
            const beforeLen = msgModels.length;
            await Promise.race([
              store.LoadMessages.loadEarlierMsgs(chat),
              new Promise((r) => setTimeout(r, 1000)),
            ]);
            msgModels = chat.msgs?.getModelsArray?.() || [];
            if (msgModels.length >= 20 || msgModels.length <= beforeLen) break;
          }
        } catch {}
      }

      const rawTurns = [];
      for (const m of msgModels.slice(-maxMsgsLimit)) {
        if (!m) continue;
        if (['e2e_notification', 'notification_template', 'gp2', 'protocol'].includes(m.type)) continue;
        const txt = cleanTextVal(m.body || m.caption || m.text || '');
        if (!txt) continue;
        const isFromMe = Boolean(m.id?.fromMe ?? m.fromMe);
        rawTurns.push({ sender: isFromMe ? 'agent' : 'customer', text: txt });
      }
      if (rawTurns.length === 0) continue; // 无真实聊天记录的纯陌生号跳过

      const pic = chat?.contact?.profilePicThumbObj;
      const avatar = pic?.eurl || pic?.img || pic?.imgFull || '';

      results.push({
        customerId: customerName,
        customerName,
        customerPhone: realPhone || undefined,
        customerAvatar: typeof avatar === 'string' && avatar ? avatar : undefined,
        chatWid: wid,
        unreadCount: Number(chat.unreadCount || 0),
        chatHistory: rawTurns,
      });
    }
    return results;
  } catch {
    return [];
  }
}

function executeCommandOnTab(cmd) {
  if (!cmd) return;
  if (cmd.id && executedCmdIds.has(cmd.id)) return;
  if (cmd.id) {
    executedCmdIds.add(cmd.id);
    setTimeout(() => executedCmdIds.delete(cmd.id), 30000);
  }

  if (cmd.type === 'RESET_PLUGIN_CACHE_COMMAND') {
    reportedMsgMap.clear();
    uploadedAvatarKeys.clear();
    executedCmdIds.clear();
    return;
  }

  if (cmd.type === 'LOOKUP_CUSTOMERS_COMMAND' && cmd.payload) {
    const { targetFolderId, queries = [] } = cmd.payload;
    void (async () => {
      const bId = await getOrCreateBrowserId();
      const matches = [];
      for (const [rKey, tabId] of routeTabMap.entries()) {
        if (routePlatformMap.get(rKey) !== 'whatsapp') continue;
        try {
          const maxMsgs = (routeScanConfigMap.get(rKey) && routeScanConfigMap.get(rKey).maxMessages) || 80;
          const res = await chrome.scripting.executeScript({
            target: { tabId },
            world: 'MAIN',
            func: inPageLookupCustomers,
            args: [queries, maxMsgs],
          });
          const found = res?.[0]?.result;
          if (Array.isArray(found)) {
            for (const item of found) {
              if (item?.chatWid) {
                customerWidMap.set(`${rKey}::${item.customerId}`, item.chatWid);
              }
              matches.push({ ...item, routeKey: rKey });
            }
          }
        } catch {}
      }
      if (matches.length > 0) {
        try {
          await fetch(HTTP_SYNC_URL, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-RelayDesk-Ext-Id': chrome.runtime?.id || '',
            },
            body: JSON.stringify({
              browserId: bId,
              extVersion: EXT_VERSION,
              events: [
                {
                  type: 'LOOKUP_MATCHED_CUSTOMERS',
                  payload: { targetFolderId, matches },
                },
              ],
            }),
          });
        } catch {}
      }
    })();
    return;
  }

  if (cmd.type === 'SCAN_UNREPLIED_COMMAND') {
    void pollAllBackgroundChatTabs(true);
    return;
  }

  if (cmd.type === 'SEND_MESSAGE_COMMAND' && cmd.payload) {
    const rKey = cmd.payload.routeKey;
    const targetTabId = routeTabMap.get(rKey);
    const delayMs = cmd.payload.delayMs || 500;
    const textToSend = cmd.payload.text;
    const targetCustomerName =
      cmd.payload.customerName || cmd.payload.customerId || '';
    const targetWid = customerWidMap.get(`${rKey}::${targetCustomerName}`) || '';
    const execWorld =
      routePlatformMap.get(rKey) === 'whatsapp' ? 'MAIN' : 'ISOLATED';

    if (targetTabId !== undefined) {
      pendingSendCooldownMap.set(
        `${rKey}::${targetCustomerName}`,
        Date.now() + delayMs + 12000
      );
      const prev = tabSendQueueMap.get(targetTabId) || Promise.resolve();
      const next = prev
        .catch(() => {})
        .then(async () => {
          await new Promise((r) => setTimeout(r, delayMs));
          try {
            const execRes = await chrome.scripting.executeScript({
              target: { tabId: targetTabId },
              world: execWorld,
              func: inPageSendReply,
              args: [textToSend, targetCustomerName, targetWid],
            });
            const sendResult = Array.isArray(execRes) && execRes[0] ? execRes[0].result : null;
            pushSendDebugLog({
              rKey,
              targetCustomerName,
              targetWid,
              execWorld,
              sendResult,
            });
            if (!sendResult || !sendResult.ok) {
              console.warn('[RelayDesk Send Fail]', targetCustomerName, sendResult);
            }
          } catch (err) {
            pushSendDebugLog({
              rKey,
              targetCustomerName,
              targetWid,
              execWorld,
              error: String(err?.message || err),
            });
            console.warn('[RelayDesk Send Exception]', targetCustomerName, err);
          }
          await new Promise((r) => setTimeout(r, 1500));
        });
      tabSendQueueMap.set(targetTabId, next);
    }
  }
}

async function pollAllBackgroundChatTabs(isManualForceScan = false) {
  if (pollInFlight && !isManualForceScan) {
    return {
      ok: lastConnectedOk,
      connected: lastConnectedOk,
      chatTabCount: routeTabMap.size,
      activeRouteKeys: Array.from(routeTabMap.keys()),
    };
  }
  pollInFlight = true;
  try {
  const bId = await getOrCreateBrowserId();
  let allTabs = [];
  try {
    allTabs = await chrome.tabs.query({});
  } catch {
    return { ok: false, connected: false, chatTabCount: 0, activeRouteKeys: [] };
  }

  const activeRouteKeys = [];
  const eventsToSend = [];
  const pendingAckMap = new Map();
  const debugLogs = [];

  for (const tab of allTabs) {
    if (!tab.id || !tab.url) continue;
    const info = detectPlatformFromTab(tab);
    if (!info) continue;

    const rKey = `${bId}:${info.platform}:${info.accountId}`;
    routeTabMap.set(rKey, tab.id);
    routePlatformMap.set(rKey, info.platform);
    activeRouteKeys.push(rKey);

    const execWorld = info.platform === 'whatsapp' ? 'MAIN' : 'ISOLATED';

    const scanCfg = routeScanConfigMap.get(rKey) || { maxDays: 3, maxMessages: 80 };
    let extracted = null;
    try {
      const results = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        world: execWorld,
        func: inPageDomExtractor,
        args: [isManualForceScan, scanCfg.maxDays, scanCfg.maxMessages],
      });
      extracted = results?.[0]?.result || null;
    } catch (e) {
      debugLogs.push({ tabId: tab.id, err: String(e) });
    }

    if (extracted?.debug) {
      debugLogs.push({ rKey, debug: extracted.debug });
    }

    const finalDisplayName =
      extracted?.accountName && extracted.accountName.length > 1
        ? extracted.accountName
        : info.displayName;

    eventsToSend.push({
      type: 'REGISTER_ACCOUNT',
      payload: {
        routeKey: rKey,
        browserId: bId,
        platform: info.platform,
        accountId: info.accountId,
        displayName: finalDisplayName,
        accountPhone: extracted?.accountPhone || undefined,
        avatarUrl: extracted?.avatarUrl || undefined,
      },
    });

    const emittedCustomers = new Set();

    // 1. 优先处理 WhatsApp 内存级无感捕获的未读/待回复会话（跨所有分类文件夹、绝不碰侧栏）
    if (Array.isArray(extracted?.memoryUnreadChats)) {
      for (const item of extracted.memoryUnreadChats) {
        if (!item?.customerId || !item?.text) continue;
        emittedCustomers.add(item.customerId);
        if (item.chatWid) {
          customerWidMap.set(`${rKey}::${item.customerId}`, item.chatWid);
        }
        const sigKey = `${rKey}::${item.customerId}`;
        if ((pendingSendCooldownMap.get(sigKey) || 0) > Date.now()) {
          continue;
        }
        const histSig = Array.isArray(item.chatHistory)
          ? item.chatHistory
              .slice(-3)
              .map((m) => `${m.sender === 'customer' ? 'c' : 'a'}:${m.text}`)
              .join('|')
          : item.text;
        const prevSig = reportedMsgMap.get(sigKey);
        if (isManualForceScan || prevSig !== histSig) {
          pendingAckMap.set(sigKey, histSig);
          let avatarToSend = undefined;
          if (item.customerAvatar && (isManualForceScan || !uploadedAvatarKeys.has(sigKey))) {
            avatarToSend = item.customerAvatar;
            uploadedAvatarKeys.add(sigKey);
          }
          eventsToSend.push({
            type: 'INCOMING_MESSAGE',
            payload: {
              routeKey: rKey,
              customerId: item.customerId,
              customerName: item.customerName,
              customerPhone: item.customerPhone || undefined,
              customerAvatar: avatarToSend,
              chatWid: item.chatWid || undefined,
              text: item.text,
              recentCustomerBatch: item.recentCustomerBatch || [item.text],
              chatHistory: item.chatHistory,
              hasMedia: false,
              forceRescan: isManualForceScan,
              timestamp: Date.now(),
            },
          });
        }
      }
    }

    // 2. 处理当前右侧已打开的聊天窗口消息（FB 与 WhatsApp 兜底共用）
    const openChat = extracted?.openChat;
    if (
      openChat &&
      openChat.customerId &&
      !emittedCustomers.has(openChat.customerId)
    ) {
      const knownWid = customerWidMap.get(`${rKey}::${openChat.customerId}`) || undefined;
      if (openChat.lastSenderIsCustomer && openChat.text) {
        const sigKey = `${rKey}::${openChat.customerId}`;
        if ((pendingSendCooldownMap.get(sigKey) || 0) > Date.now()) {
          continue;
        }
        const histSig = Array.isArray(openChat.chatHistory)
          ? openChat.chatHistory
              .slice(-3)
              .map((m) => `${m.sender === 'customer' ? 'c' : 'a'}:${m.text}`)
              .join('|')
          : openChat.text;
        const prevSig = reportedMsgMap.get(sigKey);
        if (isManualForceScan || prevSig !== histSig) {
          pendingAckMap.set(sigKey, histSig);
          eventsToSend.push({
            type: 'INCOMING_MESSAGE',
            payload: {
              routeKey: rKey,
              customerId: openChat.customerId,
              customerName: openChat.customerName,
              chatWid: knownWid,
              text: openChat.text,
              recentCustomerBatch: openChat.recentCustomerBatch || [openChat.text],
              chatHistory: openChat.chatHistory,
              hasMedia: false,
              forceRescan: isManualForceScan,
              timestamp: Date.now(),
            },
          });
        }
      } else if (
        isManualForceScan &&
        Array.isArray(openChat.chatHistory) &&
        openChat.chatHistory.length > 0
      ) {
        eventsToSend.push({
          type: 'SYNC_HISTORY_ONLY',
          payload: {
            routeKey: rKey,
            customerId: openChat.customerId,
            customerName: openChat.customerName,
            chatWid: knownWid,
            chatHistory: openChat.chatHistory,
            timestamp: Date.now(),
          },
        });
      }
    }
  }

  if (sendDebugLogs.length > 0) {
    debugLogs.push({ sendLogs: sendDebugLogs.splice(0, sendDebugLogs.length) });
  }

  try {
    const res = await fetch(HTTP_SYNC_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-RelayDesk-Ext-Id': chrome.runtime?.id || '',
      },
      body: JSON.stringify({
        browserId: bId,
        extVersion: EXT_VERSION,
        scanCompleted: Boolean(isManualForceScan),
        activeRouteKeys,
        events: eventsToSend,
        debugInfo: debugLogs.length > 0 ? debugLogs : undefined,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      if (data && data.ok !== false) {
        for (const [k, v] of pendingAckMap.entries()) {
          reportedMsgMap.set(k, v);
        }
      }
      updateBadge(true);
      if (data.routeScanConfigs && typeof data.routeScanConfigs === 'object') {
        for (const [rk, cfg] of Object.entries(data.routeScanConfigs)) {
          routeScanConfigMap.set(rk, cfg);
        }
      }
      if (Array.isArray(data.commands)) {
        for (const cmd of data.commands) {
          executeCommandOnTab(cmd);
        }
      }
      return {
        ok: true,
        connected: true,
        chatTabCount: activeRouteKeys.length,
        activeRouteKeys,
      };
    }
  } catch {}

  updateBadge(false);
  return {
    ok: false,
    connected: false,
    chatTabCount: activeRouteKeys.length,
    activeRouteKeys,
  };
  } finally {
    pollInFlight = false;
  }
}

// 自适应随机抖动轮询（2.2s ~ 3.0s 错峰请求，保证 30+ 浏览器同时连接时流量平滑不撞车）
function scheduleNextBackgroundPoll() {
  const jitterMs = 2200 + Math.floor(Math.random() * 800);
  setTimeout(async () => {
    try {
      await pollAllBackgroundChatTabs(false);
    } finally {
      scheduleNextBackgroundPoll();
    }
  }, jitterMs);
}
scheduleNextBackgroundPoll();

try {
  chrome.alarms.create('relaydesk_keepalive', { periodInMinutes: 0.4 });
  chrome.alarms.onAlarm.addListener(() => {
    void pollAllBackgroundChatTabs(false);
  });
} catch {}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!sender || sender.id !== chrome.runtime.id) {
    return false;
  }
  void (async () => {
    const bId = await getOrCreateBrowserId();

    if (message?.type === 'GET_BROWSER_ID' || message?.type === 'GET_STATUS') {
      const pollRes = await pollAllBackgroundChatTabs(false);
      sendResponse({
        browserId: bId,
        connected: pollRes.connected,
        chatTabCount: pollRes.chatTabCount,
        activeRouteKeys: pollRes.activeRouteKeys,
      });
      return;
    }

    if (message?.type === 'RECONNECT_GATEWAY') {
      reportedMsgMap.clear();
      const pollRes = await pollAllBackgroundChatTabs(true);
      sendResponse({
        browserId: bId,
        connected: pollRes.connected,
        chatTabCount: pollRes.chatTabCount,
      });
      return;
    }

    if (message?.type === 'CONTENT_WS_EVENT') {
      sendResponse({
        ok: true,
        connected: lastConnectedOk,
        browserId: bId,
      });
      return;
    }
  })();
  return true;
});

void pollAllBackgroundChatTabs(true);
