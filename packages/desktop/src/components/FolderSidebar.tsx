import React, { useState, useMemo, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  ConnectedAccount,
  AccountRuleConfig,
  ConversationThread,
  CustomerFolder,
  FolderCategory,
} from '@relaydesk/shared';
import {
  ChevronDown,
  ChevronRight,
  MoreHorizontal,
  Plus,
  Settings,
  Trash2,
  FolderInput,
  Copy,
  Upload,
  Download,
  Layers,
  User,
  CheckSquare,
  X,
  GripVertical,
} from 'lucide-react';

const PRESET_COLORS = [
  { label: '亮黄（新客醒目）', value: '#eab308' },
  { label: '翠绿（AI接待）', value: '#10b981' },
  { label: '冰蓝（清爽分类）', value: '#38bdf8' },
  { label: '浅蓝（默认归档）', value: '#60a5fa' },
  { label: '紫罗兰（重点跟进）', value: '#a855f7' },
  { label: '玫红（退回/警示）', value: '#f43f5e' },
  { label: '琥珀橙（待办转交）', value: '#f97316' },
  { label: '青碧（高意向）', value: '#14b8a6' },
  { label: '冷灰（静默忽略）', value: '#64748b' },
];

const PRESET_ICONS = ['👀', '🤖', '❄️', '📁', '⭐', '🔥', '💬', '🎯', '📌', '🚫'];

interface AnchorBox {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

function calcFloatingStyle(
  anchor: AnchorBox,
  menuWidth: number,
  estimatedHeight: number
): React.CSSProperties {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const left = Math.max(8, Math.min(vw - menuWidth - 8, anchor.right - menuWidth));
  const spaceBelow = vh - anchor.bottom - 12;
  const spaceAbove = anchor.top - 12;

  if (spaceBelow >= Math.min(estimatedHeight, 260) || spaceBelow >= spaceAbove) {
    return {
      position: 'fixed',
      left,
      top: anchor.bottom + 6,
      width: menuWidth,
      maxHeight: Math.max(180, spaceBelow),
      overflowY: 'auto',
    };
  }
  return {
    position: 'fixed',
    left,
    bottom: vh - anchor.top + 6,
    width: menuWidth,
    maxHeight: Math.max(180, spaceAbove),
    overflowY: 'auto',
  };
}

interface Props {
  accounts: ConnectedAccount[];
  accountRules: Record<string, AccountRuleConfig>;
  folders: CustomerFolder[];
  threads: ConversationThread[];
  selectedThreadId: string;
  accountFilter: string;
  onSelectAccountFilter: (rk: string) => void;
  onSelectThread: (conversationId: string) => void;
  onEditAccountRule: (routeKey: string) => void;
  onRemoveAccount: (routeKey: string) => void;
  sendAction: (type: string, payload?: unknown) => boolean;
  showToast: (msg: string) => void;
}

export const FolderSidebar: React.FC<Props> = ({
  accounts,
  accountRules,
  folders,
  threads,
  selectedThreadId,
  accountFilter,
  onSelectAccountFilter,
  onSelectThread,
  onEditAccountRule,
  onRemoveAccount,
  sendAction,
  showToast,
}) => {
  const [accountsExpanded, setAccountsExpanded] = useState<boolean>(true);
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({
    'folder-new-leads': true,
    'folder-ai-default': true,
  });
  const [checkedConvIds, setCheckedConvIds] = useState<Set<string>>(new Set());
  const [failedAvatars, setFailedAvatars] = useState<Set<string>>(new Set());
  const [draggedFolderId, setDraggedFolderId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{
    id: string;
    position: 'before' | 'after';
  } | null>(null);
  const [optimisticFolderIds, setOptimisticFolderIds] = useState<string[] | null>(null);
  const folderCardRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const didDragFolderRef = useRef<boolean>(false);

  // 后端广播新顺序后清除本地乐观排序，保持与服务端一致
  useEffect(() => {
    setOptimisticFolderIds(null);
  }, [folders]);

  const renderedFolders = useMemo(() => {
    if (!optimisticFolderIds || optimisticFolderIds.length === 0) return folders;
    const byId = new Map(folders.map((f) => [f.id, f]));
    const out: CustomerFolder[] = [];
    for (const id of optimisticFolderIds) {
      const f = byId.get(id);
      if (f) {
        out.push(f);
        byId.delete(id);
      }
    }
    for (const rest of byId.values()) out.push(rest);
    return out;
  }, [folders, optimisticFolderIds]);

  const handleFolderMouseDown = (
    e: React.MouseEvent<HTMLDivElement>,
    folderId: string
  ) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement)?.closest('button')) return;

    const startY = e.clientY;
    const snapshotIds = renderedFolders.map((f) => f.id);
    let dragging = false;
    let latestTarget: { id: string; position: 'before' | 'after' } | null = null;
    didDragFolderRef.current = false;

    const computeTarget = (clientY: number) => {
      const rects: { id: string; top: number; bottom: number; midY: number }[] = [];
      for (const id of snapshotIds) {
        const el = folderCardRefs.current[id];
        if (!el) continue;
        const r = el.getBoundingClientRect();
        rects.push({ id, top: r.top, bottom: r.bottom, midY: r.top + r.height / 2 });
      }
      if (rects.length === 0) return null;
      if (clientY <= rects[0].midY) {
        return { id: rects[0].id, position: 'before' as const };
      }
      for (const item of rects) {
        if (clientY <= item.bottom) {
          return {
            id: item.id,
            position: clientY < item.midY ? ('before' as const) : ('after' as const),
          };
        }
      }
      return { id: rects[rects.length - 1].id, position: 'after' as const };
    };

    const onMouseMove = (ev: MouseEvent) => {
      if (!dragging) {
        if (Math.abs(ev.clientY - startY) < 6) return;
        dragging = true;
        didDragFolderRef.current = true;
        setDraggedFolderId(folderId);
        document.body.style.userSelect = 'none';
        document.body.style.cursor = 'grabbing';
      }
      const hit = computeTarget(ev.clientY);
      latestTarget = hit;
      setDropTarget(hit);
    };

    const onMouseUp = () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      document.body.style.userSelect = '';
      document.body.style.cursor = '';

      if (dragging && latestTarget && latestTarget.id !== folderId) {
        const nextIds = snapshotIds.filter((id) => id !== folderId);
        const targetIdx = nextIds.indexOf(latestTarget.id);
        if (targetIdx >= 0) {
          const insertIdx =
            latestTarget.position === 'after' ? targetIdx + 1 : targetIdx;
          nextIds.splice(insertIdx, 0, folderId);
          const changed = nextIds.some((id, idx) => id !== snapshotIds[idx]);
          if (changed) {
            setOptimisticFolderIds(nextIds);
            sendAction('REORDER_FOLDERS', { orderedIds: nextIds });
          }
        }
      }

      setDraggedFolderId(null);
      setDropTarget(null);
      if (dragging) {
        setTimeout(() => {
          didDragFolderRef.current = false;
        }, 50);
      }
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  // 顶层 Portal 悬浮菜单锚点状态（彻底脱离卡片 overflow 裁切与层级遮挡）
  const [folderMenuState, setFolderMenuState] = useState<{
    folderId: string;
    anchor: AnchorBox;
  } | null>(null);
  const [threadMenuState, setThreadMenuState] = useState<{
    threadId: string;
    folderId: string;
    anchor: AnchorBox;
  } | null>(null);
  const [ioMenuAnchor, setIoMenuAnchor] = useState<AnchorBox | null>(null);
  const [batchMoveAnchor, setBatchMoveAnchor] = useState<AnchorBox | null>(null);

  // 弹窗状态
  const [folderDialog, setFolderDialog] = useState<{
    mode: 'create' | 'edit';
    folderId?: string;
    name: string;
    category: FolderCategory;
    color: string;
    icon: string;
    customSystemPrompt: string;
  } | null>(null);

  const [colorPickerFolder, setColorPickerFolder] = useState<CustomerFolder | null>(null);
  const [batchCreateOpen, setBatchCreateOpen] = useState<boolean>(false);
  const [batchNamesText, setBatchNamesText] = useState<string>('');
  const [batchCategory, setBatchCategory] = useState<'normal' | 'ai_reception'>('normal');
  const [addMembersFolder, setAddMembersFolder] = useState<CustomerFolder | null>(null);
  const [addMembersText, setAddMembersText] = useState<string>('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const closeAllMenus = () => {
    setFolderMenuState(null);
    setThreadMenuState(null);
    setIoMenuAnchor(null);
    setBatchMoveAnchor(null);
  };

  const getAnchorFromEl = (el: HTMLElement): AnchorBox => {
    const r = el.getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
  };

  const waAccounts = useMemo(
    () => accounts.filter((a) => a.platform === 'whatsapp' || accounts.length <= 2),
    [accounts]
  );

  const hasNewLeadsFolder = useMemo(
    () => folders.some((f) => f.category === 'new_leads'),
    [folders]
  );

  const visibleThreads = useMemo(() => {
    return threads.filter((t) => {
      if (accountFilter !== 'all' && t.routeKey !== accountFilter) return false;
      return true;
    });
  }, [threads, accountFilter]);

  const threadsByFolder = useMemo(() => {
    const map: Record<string, ConversationThread[]> = {};
    for (const f of folders) map[f.id] = [];
    for (const t of visibleThreads) {
      const fid = t.folderId && map[t.folderId] ? t.folderId : 'folder-default';
      if (!map[fid]) map[fid] = [];
      map[fid].push(t);
    }
    for (const fid of Object.keys(map)) {
      map[fid].sort((a, b) => (b.lastMessageAt || 0) - (a.lastMessageAt || 0));
    }
    return map;
  }, [folders, visibleThreads]);

  const formatShortTime = (ts?: number) => {
    if (!ts) return '';
    const d = new Date(ts);
    const now = new Date();
    const sameDay =
      d.getFullYear() === now.getFullYear() &&
      d.getMonth() === now.getMonth() &&
      d.getDate() === now.getDate();
    if (sameDay) {
      const h = d.getHours();
      const m = String(d.getMinutes()).padStart(2, '0');
      return `${h < 12 ? '上午' : '下午'}${h % 12 || 12}:${m}`;
    }
    return `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()}`;
  };

  const getCleanPhone = (t: ConversationThread) => {
    if (t.customerPhone) return t.customerPhone;
    const wid = String(t.chatWid || '');
    if (wid && !wid.endsWith('@lid')) {
      const digits = wid.split('@')[0].replace(/\D/g, '');
      if (digits.length >= 7) return `+${digits}`;
    }
    const nameDigits = String(t.customerName || '').replace(/\D/g, '');
    if (nameDigits.length >= 7) return `+${nameDigits}`;
    return t.customerName;
  };

  const getRawId = (t: ConversationThread) => {
    if (t.chatWid) return t.chatWid;
    const digits = getCleanPhone(t).replace(/\D/g, '');
    return digits ? `${digits}@c.us` : t.customerName;
  };

  const toggleCheckThread = (convId: string) => {
    setCheckedConvIds((prev) => {
      const next = new Set(prev);
      if (next.has(convId)) next.delete(convId);
      else next.add(convId);
      return next;
    });
  };

  const copyItemsForFolder = (folderId: string, mode: 'phone' | 'id') => {
    const list = threadsByFolder[folderId] || [];
    const checkedInFolder = list.filter((t) => checkedConvIds.has(t.conversationId));
    const targetList = checkedInFolder.length > 0 ? checkedInFolder : list;
    if (targetList.length === 0) {
      showToast('⚠️ 当前分类夹暂无可复制的客户');
      return;
    }
    const lines = Array.from(
      new Set(
        targetList
          .map((t) => (mode === 'phone' ? getCleanPhone(t) : getRawId(t)))
          .filter(Boolean)
      )
    );
    navigator.clipboard.writeText(lines.join('\n'));
    showToast(
      `📋 已复制 ${lines.length} 位客户的${mode === 'phone' ? '电话号码' : 'ID'}${
        checkedInFolder.length > 0 ? '（仅勾选成员）' : '（本夹全部成员）'
      }`
    );
  };

  const copyCheckedGlobal = (mode: 'phone' | 'id') => {
    const picked = threads.filter((t) => checkedConvIds.has(t.conversationId));
    if (picked.length === 0) return;
    const lines = Array.from(
      new Set(picked.map((t) => (mode === 'phone' ? getCleanPhone(t) : getRawId(t))))
    );
    navigator.clipboard.writeText(lines.join('\n'));
    showToast(`📋 已批量复制 ${lines.length} 位已选客户的${mode === 'phone' ? '号码' : 'ID'}`);
  };

  const exportSingleFolderCsv = (folder: CustomerFolder) => {
    const list = threadsByFolder[folder.id] || [];
    if (list.length === 0) {
      showToast('⚠️ 该分类夹为空，暂无客户可导出');
      return;
    }
    const esc = (v: string) => `"${String(v || '').replace(/"/g, '""')}"`;
    const rows = [
      ['客户号码', '客户昵称', 'WhatsApp_ID', '所属账号', '最新消息时间', '最新消息内容'].join(','),
      ...list.map((t) => {
        const lastMsg = t.messages[t.messages.length - 1];
        return [
          esc(getCleanPhone(t)),
          esc(t.customerName),
          esc(getRawId(t)),
          esc(t.accountDisplayName),
          esc(formatShortTime(t.lastMessageAt)),
          esc(lastMsg?.text || ''),
        ].join(',');
      }),
    ];
    const blob = new Blob(['\uFEFF' + rows.join('\r\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `RelayDesk-${folder.name}-${list.length}人.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`📤 已导出分类【${folder.name}】共 ${list.length} 位客户 (.csv)`);
  };

  const handleDownloadFoldersBundle = async (includeCustomers: boolean) => {
    try {
      const res = await fetch(
        `/api/system/export-folders?includeCustomers=${includeCustomers ? '1' : '0'}`
      );
      if (!res.ok) throw new Error('export failed');
      const text = await res.text();
      const blob = new Blob([text], { type: 'application/json;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = includeCustomers
        ? `RelayDesk-完整分类与客户备份-${new Date().toISOString().slice(0, 10)}.json`
        : `RelayDesk-分类夹结构模板-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast(
        includeCustomers
          ? '📦 已导出完整分类夹与客户归属备份文件'
          : '📤 已导出纯分类夹结构模板（可直接发给团队成员导入）'
      );
    } catch {
      showToast('⚠️ 导出分类方案失败，请确认本地后台已连接');
    }
  };

  const handleImportFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const raw = await file.text();
      const parsed = JSON.parse(raw);
      sendAction('IMPORT_FOLDERS_BUNDLE', parsed);
    } catch {
      showToast('⚠️ 导入失败：请选择有效的 RelayDesk .json 分类备份文件');
    }
  };

  const activeMenuFolder = folderMenuState
    ? folders.find((f) => f.id === folderMenuState.folderId) || null
    : null;
  const activeMenuFolderThreads = activeMenuFolder
    ? threadsByFolder[activeMenuFolder.id] || []
    : [];
  const activeMenuFolderUnread = activeMenuFolderThreads.filter(
    (t) => (t.unreadCount || 0) > 0
  );

  const activeMenuThread = threadMenuState
    ? threads.find((t) => t.conversationId === threadMenuState.threadId) || null
    : null;

  const anyFloatingOpen = Boolean(
    folderMenuState || threadMenuState || ioMenuAnchor || batchMoveAnchor
  );

  return (
    <aside className="w-[360px] xl:w-[395px] bg-navy-900/80 border-r border-slate-800 flex flex-col shrink-0 select-none">
      {/* 1. 顶部精简 WhatsApp 在线账号区 */}
      <div className="px-3 py-2.5 border-b border-slate-800 bg-navy-900/95">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setAccountsExpanded(!accountsExpanded)}
            className="flex items-center gap-1.5 text-xs font-bold text-slate-200 hover:text-white"
          >
            {accountsExpanded ? (
              <ChevronDown className="w-3.5 h-3.5 text-mint-400" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 text-mint-400" />
            )}
            <Layers className="w-3.5 h-3.5 text-mint-400" />
            <span>已接入 WhatsApp 账号 ({waAccounts.length})</span>
          </button>
          {waAccounts.length > 0 && (
            <button
              type="button"
              onClick={() => onSelectAccountFilter('all')}
              className={`text-[11px] px-2 py-0.5 rounded transition ${
                accountFilter === 'all'
                  ? 'bg-mint-400/20 text-mint-300 border border-mint-400/30'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              全部账号
            </button>
          )}
        </div>

        {accountsExpanded && (
          <div className="mt-2">
            {waAccounts.length === 0 ? (
              <div className="p-2.5 rounded-xl bg-navy-950/80 border border-dashed border-slate-700 text-[11px] text-slate-400">
                请在装有插件的浏览器打开 <strong className="text-emerald-300">web.whatsapp.com</strong>，自动接入并扫描待回复客户。
              </div>
            ) : (
              <div className="space-y-1 max-h-32 overflow-y-auto pr-0.5">
                {waAccounts.map((acc) => {
                  const accRule = accountRules[acc.routeKey];
                  const isFiltered = accountFilter === acc.routeKey;
                  return (
                    <div
                      key={acc.routeKey}
                      className={`px-2.5 py-1.5 rounded-lg border text-xs flex items-center justify-between gap-2 transition ${
                        isFiltered
                          ? 'bg-mint-400/10 border-mint-400/60'
                          : 'bg-navy-950/70 border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          onSelectAccountFilter(isFiltered ? 'all' : acc.routeKey)
                        }
                        className="flex items-center gap-2 text-left truncate flex-1"
                      >
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            acc.online ? 'bg-emerald-400' : 'bg-slate-600'
                          }`}
                        />
                        {acc.avatarUrl && (
                          <img
                            src={acc.avatarUrl}
                            alt=""
                            className="w-6 h-6 rounded-full object-cover border border-mint-400/40 shrink-0"
                          />
                        )}
                        <div className="truncate">
                          <div className="font-semibold text-slate-100 truncate">
                            {acc.displayName}
                          </div>
                          <div className="text-[10px] text-slate-400 font-mono truncate">
                            {acc.browserId} · {accRule?.mode === 'auto' ? 'AI就绪' : '仅人工/草稿'}
                          </div>
                        </div>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onEditAccountRule(acc.routeKey)}
                          className="px-2 py-1 rounded bg-slate-800 hover:bg-mint-400 hover:text-navy-950 text-slate-200 text-[11px] flex items-center gap-1 transition"
                        >
                          <Settings className="w-3 h-3" />
                          规则
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveAccount(acc.routeKey)}
                          className="p-1 rounded text-slate-500 hover:text-rose-400 hover:bg-slate-800"
                          title="移除此账号记录"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 2. 分类文件夹工具栏 */}
      <div className="px-3 py-2 border-b border-slate-800 bg-navy-950/60 flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
          <span>客户分类文件夹 ({folders.length})</span>
          <span className="text-[10px] font-normal text-slate-400">· 可拖动排序</span>
        </span>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() =>
              setFolderDialog({
                mode: 'create',
                name: '',
                category: 'ai_reception',
                color: '#10b981',
                icon: '🤖',
                customSystemPrompt: '',
              })
            }
            className="px-2.5 py-1 rounded-lg bg-mint-400 text-navy-950 font-bold text-[11px] flex items-center gap-1 hover:opacity-95 transition"
          >
            <Plus className="w-3.5 h-3.5" />
            新建分类
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (ioMenuAnchor) setIoMenuAnchor(null);
              else {
                closeAllMenus();
                setIoMenuAnchor(getAnchorFromEl(e.currentTarget));
              }
            }}
            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-[11px] font-medium flex items-center gap-1 transition"
            title="导入或导出分类方案"
          >
            <Download className="w-3 h-3 text-mint-400" />
            导入/导出
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportFileSelected}
            className="hidden"
          />
        </div>
      </div>

      {/* 3. 多选客户浮动批量操作条 */}
      {checkedConvIds.size > 0 && (
        <div className="px-3 py-2 bg-mint-400/15 border-b border-mint-400/40 flex items-center justify-between gap-1.5 text-xs">
          <span className="font-bold text-mint-300">
            已勾选 {checkedConvIds.size} 人
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (batchMoveAnchor) setBatchMoveAnchor(null);
                else {
                  closeAllMenus();
                  setBatchMoveAnchor(getAnchorFromEl(e.currentTarget));
                }
              }}
              className="px-2 py-1 rounded bg-mint-400 text-navy-950 font-bold text-[11px] flex items-center gap-1"
            >
              <FolderInput className="w-3 h-3" />
              移至夹子 ▾
            </button>
            <button
              type="button"
              onClick={() => copyCheckedGlobal('phone')}
              className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-100 text-[11px]"
              title="批量复制所选客户电话号码"
            >
              复制号码
            </button>
            <button
              type="button"
              onClick={() => copyCheckedGlobal('id')}
              className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-100 text-[11px]"
              title="批量复制所选客户 ID"
            >
              复制ID
            </button>
            <button
              type="button"
              onClick={() => setCheckedConvIds(new Set())}
              className="p-1 text-slate-400 hover:text-white"
              title="取消勾选"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* 4. 文件夹列表（折叠态与展开态） */}
      <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
        {renderedFolders.map((folder) => {
          const list = threadsByFolder[folder.id] || [];
          const isExpanded = Boolean(expandedFolders[folder.id]);
          const unreadMembers = list.filter((t) => (t.unreadCount || 0) > 0);
          const checkedInThisFolder = list.filter((t) =>
            checkedConvIds.has(t.conversationId)
          );
          const latestThread = list[0];
          const latestMsg = latestThread?.messages[latestThread.messages.length - 1];

          const isDraggingThis = draggedFolderId === folder.id;
          const isDropBefore =
            draggedFolderId !== null &&
            draggedFolderId !== folder.id &&
            dropTarget?.id === folder.id &&
            dropTarget.position === 'before';
          const isDropAfter =
            draggedFolderId !== null &&
            draggedFolderId !== folder.id &&
            dropTarget?.id === folder.id &&
            dropTarget.position === 'after';

          return (
            <div
              key={folder.id}
              ref={(el) => {
                folderCardRefs.current[folder.id] = el;
              }}
              className={`relative rounded-xl overflow-hidden border bg-navy-950/70 shadow-sm transition ${
                isDropBefore
                  ? 'border-slate-800/90 border-t-2 border-t-mint-400 shadow-[0_-3px_12px_rgba(45,212,191,0.45)]'
                  : isDropAfter
                  ? 'border-slate-800/90 border-b-2 border-b-mint-400 shadow-[0_3px_12px_rgba(45,212,191,0.45)]'
                  : 'border-slate-800/90'
              } ${isDraggingThis ? 'opacity-55 scale-[0.99] ring-1 ring-mint-400/70' : ''}`}
            >
              {/* 文件夹头部条（鼠标按住直接上下拖动排序，绝不依赖原生 HTML5 拖拽防回弹；菜单通过 Portal 挂载到顶层 body） */}
              <div
                onMouseDown={(e) => handleFolderMouseDown(e, folder.id)}
                onClick={() => {
                  if (didDragFolderRef.current) return;
                  setExpandedFolders((prev) => ({
                    ...prev,
                    [folder.id]: !prev[folder.id],
                  }));
                }}
                style={{
                  backgroundColor: `${folder.color}22`,
                  borderLeft: `4px solid ${folder.color}`,
                }}
                title="点击展开/收起；按住鼠标左键上下拖动即可自由调整分类夹顺序"
                className="px-2.5 py-2.5 select-none cursor-grab active:cursor-grabbing hover:bg-white/[0.04] transition-colors flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <GripVertical className="w-3.5 h-3.5 text-slate-500/80 shrink-0" />
                  <div className="relative w-9 h-9 rounded-xl bg-navy-950/80 border border-white/10 flex items-center justify-center text-lg shrink-0">
                    <span>{folder.icon || '📁'}</span>
                    {unreadMembers.length > 0 && (
                      <span className="absolute -top-1.5 -left-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-extrabold flex items-center justify-center shadow">
                        {unreadMembers.length}
                      </span>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      {isExpanded ? (
                        <ChevronDown className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                      )}
                      <span className="font-bold text-sm text-white truncate">
                        {folder.name}
                      </span>
                      {folder.category === 'ai_reception' && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-500/25 text-emerald-300 border border-emerald-400/40 shrink-0">
                          AI接待
                        </span>
                      )}
                      {folder.category === 'new_leads' && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-500/25 text-amber-200 border border-amber-400/40 shrink-0">
                          新客户
                        </span>
                      )}
                      {folder.category === 'default' && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] bg-sky-500/20 text-sky-300 shrink-0">
                          默认
                        </span>
                      )}
                    </div>

                    <div className="text-[11px] text-slate-300/85 truncate mt-0.5">
                      {latestThread && latestMsg
                        ? `${latestThread.customerName}: ${latestMsg.text}`
                        : folder.category === 'ai_reception'
                        ? '客户来信将由 AI 自动秒级接待'
                        : '点击展开或通过右侧菜单管理成员'}
                    </div>
                  </div>
                </div>

                {/* 右侧：成员数 + 勾选/未读角标 + ... 按钮 */}
                <div
                  className="flex items-center gap-1.5 shrink-0"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="text-right mr-0.5">
                    <div className="text-[11px] font-semibold text-slate-200">
                      {list.length}成员
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {latestThread ? formatShortTime(latestThread.lastMessageAt) : ''}
                    </div>
                  </div>

                  <div className="flex flex-col gap-1 items-end">
                    <span
                      onClick={() => {
                        setCheckedConvIds((prev) => {
                          const next = new Set(prev);
                          const allChecked =
                            list.length > 0 &&
                            list.every((t) => next.has(t.conversationId));
                          if (allChecked) {
                            list.forEach((t) => next.delete(t.conversationId));
                          } else {
                            list.forEach((t) => next.add(t.conversationId));
                          }
                          return next;
                        });
                      }}
                      title="点击全选/取消全选本分类夹客户"
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                        checkedInThisFolder.length > 0
                          ? 'bg-amber-400 text-navy-950'
                          : 'bg-amber-400/20 text-amber-200'
                      }`}
                    >
                      ✓ {checkedInThisFolder.length}
                    </span>
                    <span
                      className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-sky-500 text-white"
                      title="本分类夹内未读待查看客户数"
                    >
                      ➤ {unreadMembers.length}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (folderMenuState?.folderId === folder.id) {
                        setFolderMenuState(null);
                      } else {
                        closeAllMenus();
                        setFolderMenuState({
                          folderId: folder.id,
                          anchor: getAnchorFromEl(e.currentTarget),
                        });
                      }
                    }}
                    className={`w-7 h-7 rounded-full border flex items-center justify-center shadow transition ${
                      folderMenuState?.folderId === folder.id
                        ? 'bg-mint-400 text-navy-950 border-mint-300'
                        : 'bg-navy-950/90 hover:bg-slate-800 border-slate-700 text-slate-200'
                    }`}
                    title="文件夹操作菜单"
                  >
                    <MoreHorizontal className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* 展开态：客户行 */}
              {isExpanded && (
                <div className="divide-y divide-slate-800/60 bg-navy-950/90">
                  {list.length === 0 ? (
                    <div className="py-4 px-3 text-center text-[11px] text-slate-500">
                      此分类夹暂无客户（可通过扫描、移入成员或添加成员放入）
                    </div>
                  ) : (
                    list.map((thread) => {
                      const isSelected = thread.conversationId === selectedThreadId;
                      const isChecked = checkedConvIds.has(thread.conversationId);
                      const lastMsg = thread.messages[thread.messages.length - 1];
                      const displayPhone = getCleanPhone(thread);
                      const showSubtitleName =
                        thread.customerName && thread.customerName !== displayPhone;
                      const showAvatar =
                        thread.customerAvatar &&
                        !failedAvatars.has(thread.conversationId);

                      return (
                        <div
                          key={thread.conversationId}
                          onClick={() => {
                            onSelectThread(thread.conversationId);
                            if (thread.unreadCount > 0) {
                              sendAction('MARK_THREAD_READ', {
                                conversationId: thread.conversationId,
                              });
                            }
                          }}
                          className={`px-3 py-2.5 flex items-center justify-between gap-2.5 cursor-pointer transition-colors ${
                            isSelected
                              ? 'bg-mint-400/15 border-l-2 border-mint-400'
                              : 'hover:bg-slate-900/90'
                          }`}
                        >
                          <div className="w-10 h-10 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center overflow-hidden shrink-0">
                            {showAvatar ? (
                              <img
                                src={thread.customerAvatar}
                                alt=""
                                onError={() =>
                                  setFailedAvatars((prev) =>
                                    new Set(prev).add(thread.conversationId)
                                  )
                                }
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <User className="w-5 h-5 text-sky-400" />
                            )}
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1">
                              <span className="font-bold text-xs text-white truncate font-mono">
                                {displayPhone}
                              </span>
                              <span className="text-[10px] text-slate-400 shrink-0">
                                {formatShortTime(thread.lastMessageAt)}
                              </span>
                            </div>

                            <div className="flex items-center justify-between gap-1 mt-0.5">
                              <span className="text-[11px] text-slate-400 truncate">
                                {showSubtitleName
                                  ? `${thread.customerName} · ${lastMsg?.text || ''}`
                                  : lastMsg?.text || `@${thread.accountDisplayName}`}
                              </span>
                              {thread.unreadCount > 0 && (
                                <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-emerald-500 text-navy-950 font-extrabold text-[10px] flex items-center justify-center shrink-0">
                                  {thread.unreadCount}
                                </span>
                              )}
                            </div>
                          </div>

                          <div
                            className="flex items-center gap-1 shrink-0"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => toggleCheckThread(thread.conversationId)}
                              className="w-4 h-4 rounded accent-mint-400 cursor-pointer"
                              title="勾选客户进行批量移动或批量复制"
                            />
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (threadMenuState?.threadId === thread.conversationId) {
                                  setThreadMenuState(null);
                                } else {
                                  closeAllMenus();
                                  setThreadMenuState({
                                    threadId: thread.conversationId,
                                    folderId: folder.id,
                                    anchor: getAnchorFromEl(e.currentTarget),
                                  });
                                }
                              }}
                              className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white"
                              title="客户快捷菜单"
                            >
                              <ChevronDown className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* ==================== 全局顶层 Portal 浮层菜单（永不遮挡、100% 一点即灵） ==================== */}
      {anyFloatingOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <>
            {/* 独立透明点击外部关闭层 */}
            <div
              className="fixed inset-0 z-[9990]"
              onClick={closeAllMenus}
            />

            {/* 1) 文件夹 ... 13 项完整菜单 */}
            {folderMenuState && activeMenuFolder && (
              <div
                style={calcFloatingStyle(folderMenuState.anchor, 184, 420)}
                className="z-[9999] rounded-xl bg-white text-slate-800 shadow-2xl border border-slate-200 py-1.5 text-xs font-medium select-none"
              >
                <button
                  type="button"
                  onClick={() => {
                    const f = activeMenuFolder;
                    closeAllMenus();
                    setFolderDialog({
                      mode: 'edit',
                      folderId: f.id,
                      name: f.name,
                      category: f.category,
                      color: f.color,
                      icon: f.icon,
                      customSystemPrompt: f.customSystemPrompt || '',
                    });
                  }}
                  className="w-full px-3.5 py-2 text-left hover:bg-slate-100 cursor-pointer"
                >
                  编辑名字
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const f = activeMenuFolder;
                    closeAllMenus();
                    setColorPickerFolder(f);
                  }}
                  className="w-full px-3.5 py-2 text-left hover:bg-slate-100 cursor-pointer"
                >
                  更改颜色
                </button>

                <div className="my-1 border-t border-slate-200" />

                <button
                  type="button"
                  onClick={() => {
                    const f = activeMenuFolder;
                    closeAllMenus();
                    setAddMembersFolder(f);
                    setAddMembersText('');
                  }}
                  className="w-full px-3.5 py-2 text-left hover:bg-slate-100 cursor-pointer"
                >
                  添加成员
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const f = activeMenuFolder;
                    const unreadList = activeMenuFolderUnread;
                    closeAllMenus();
                    if (unreadList.length === 0) {
                      showToast('当前分类夹没有未读客户');
                      return;
                    }
                    setCheckedConvIds((prev) => {
                      const next = new Set(prev);
                      unreadList.forEach((t) => next.add(t.conversationId));
                      return next;
                    });
                    setExpandedFolders((prev) => ({
                      ...prev,
                      [f.id]: true,
                    }));
                    showToast(`已勾选本夹 ${unreadList.length} 位未读客户`);
                  }}
                  className="w-full px-3.5 py-2 text-left hover:bg-slate-100 cursor-pointer"
                >
                  选择未读成员
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const f = activeMenuFolder;
                    closeAllMenus();
                    if (checkedConvIds.size === 0) {
                      showToast('请先在其他文件夹勾选需要移入的客户，再点此【移入成员】');
                      return;
                    }
                    sendAction('MOVE_THREADS_TO_FOLDER', {
                      conversationIds: Array.from(checkedConvIds),
                      targetFolderId: f.id,
                    });
                    setCheckedConvIds(new Set());
                  }}
                  className="w-full px-3.5 py-2 text-left hover:bg-slate-100 flex items-center justify-between cursor-pointer"
                >
                  <span>移入成员</span>
                  {checkedConvIds.size > 0 && (
                    <span className="px-1.5 rounded bg-emerald-100 text-emerald-700 text-[10px] font-bold">
                      {checkedConvIds.size}人
                    </span>
                  )}
                </button>

                <div className="my-1 border-t border-slate-200" />

                <button
                  type="button"
                  onClick={() => {
                    closeAllMenus();
                    setFolderDialog({
                      mode: 'create',
                      name: '',
                      category: 'normal',
                      color: '#60a5fa',
                      icon: '❄️',
                      customSystemPrompt: '',
                    });
                  }}
                  className="w-full px-3.5 py-2 text-left hover:bg-slate-100 cursor-pointer"
                >
                  添加分类
                </button>
                <button
                  type="button"
                  onClick={() => {
                    closeAllMenus();
                    setBatchNamesText('');
                    setBatchCreateOpen(true);
                  }}
                  className="w-full px-3.5 py-2 text-left hover:bg-slate-100 cursor-pointer"
                >
                  批量创建分类
                </button>
                <button
                  type="button"
                  disabled={activeMenuFolder.category === 'default'}
                  onClick={() => {
                    const f = activeMenuFolder;
                    closeAllMenus();
                    sendAction('CLEAR_FOLDER', { id: f.id });
                  }}
                  className="w-full px-3.5 py-2 text-left hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                >
                  清空分类
                </button>
                <button
                  type="button"
                  onClick={() => {
                    closeAllMenus();
                    sendAction('DELETE_EMPTY_FOLDERS');
                  }}
                  className="w-full px-3.5 py-2 text-left hover:bg-slate-100 cursor-pointer"
                >
                  删除空的分类
                </button>
                <button
                  type="button"
                  disabled={
                    activeMenuFolder.category === 'default' ||
                    activeMenuFolder.builtIn
                  }
                  onClick={() => {
                    const f = activeMenuFolder;
                    closeAllMenus();
                    sendAction('DELETE_FOLDER', { id: f.id });
                  }}
                  className="w-full px-3.5 py-2 text-left text-rose-600 hover:bg-rose-50 disabled:opacity-40 cursor-pointer"
                >
                  删除分类
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const f = activeMenuFolder;
                    closeAllMenus();
                    exportSingleFolderCsv(f);
                  }}
                  className="w-full px-3.5 py-2 text-left hover:bg-slate-100 cursor-pointer"
                >
                  导出分类
                </button>

                <div className="my-1 border-t border-slate-200" />

                <button
                  type="button"
                  onClick={() => {
                    const fid = activeMenuFolder.id;
                    closeAllMenus();
                    copyItemsForFolder(fid, 'phone');
                  }}
                  className="w-full px-3.5 py-2 text-left hover:bg-slate-100 cursor-pointer"
                >
                  复制客户号码
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const fid = activeMenuFolder.id;
                    closeAllMenus();
                    copyItemsForFolder(fid, 'id');
                  }}
                  className="w-full px-3.5 py-2 text-left hover:bg-slate-100 cursor-pointer"
                >
                  复制ID
                </button>
              </div>
            )}

            {/* 2) 单个客户右侧快捷菜单 */}
            {threadMenuState && activeMenuThread && (
              <div
                style={calcFloatingStyle(threadMenuState.anchor, 184, 280)}
                className="z-[9999] rounded-xl bg-white text-slate-800 shadow-2xl border border-slate-200 py-1.5 text-xs font-medium select-none"
              >
                <button
                  type="button"
                  onClick={() => {
                    const ph = getCleanPhone(activeMenuThread);
                    closeAllMenus();
                    navigator.clipboard.writeText(ph);
                    showToast(`📋 已复制客户号码：${ph}`);
                  }}
                  className="w-full px-3.5 py-2 text-left hover:bg-slate-100 flex items-center gap-1.5 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  复制客户号码
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const rawId = getRawId(activeMenuThread);
                    closeAllMenus();
                    navigator.clipboard.writeText(rawId);
                    showToast(`📋 已复制 ID：${rawId}`);
                  }}
                  className="w-full px-3.5 py-2 text-left hover:bg-slate-100 flex items-center gap-1.5 cursor-pointer"
                >
                  <CheckSquare className="w-3.5 h-3.5" />
                  复制ID
                </button>
                <div className="my-1 border-t border-slate-200" />
                <div className="px-3.5 py-1 text-[10px] text-slate-400 font-bold">
                  移动到其他分类：
                </div>
                {folders
                  .filter((f) => f.id !== threadMenuState.folderId)
                  .map((tf) => (
                    <button
                      key={tf.id}
                      type="button"
                      onClick={() => {
                        const cid = activeMenuThread.conversationId;
                        closeAllMenus();
                        sendAction('MOVE_THREADS_TO_FOLDER', {
                          conversationIds: [cid],
                          targetFolderId: tf.id,
                        });
                      }}
                      className="w-full px-3.5 py-1.5 text-left hover:bg-slate-100 flex items-center gap-1.5 truncate cursor-pointer"
                    >
                      <span>{tf.icon}</span>
                      <span className="truncate">{tf.name}</span>
                    </button>
                  ))}
              </div>
            )}

            {/* 3) 导入/导出菜单 */}
            {ioMenuAnchor && (
              <div
                style={calcFloatingStyle(ioMenuAnchor, 224, 190)}
                className="z-[9999] rounded-xl bg-navy-900 border border-slate-700 shadow-2xl py-1.5 text-xs text-slate-200 select-none"
              >
                <button
                  type="button"
                  onClick={() => {
                    closeAllMenus();
                    void handleDownloadFoldersBundle(false);
                  }}
                  className="w-full px-3.5 py-2 text-left hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-mint-400 shrink-0" />
                  <div>
                    <div className="font-semibold text-white">导出分类结构模板</div>
                    <div className="text-[10px] text-slate-400">不含客户隐私，适合发给同事复用</div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    closeAllMenus();
                    void handleDownloadFoldersBundle(true);
                  }}
                  className="w-full px-3.5 py-2 text-left hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <div>
                    <div className="font-semibold text-white">导出完整备份（含客户）</div>
                    <div className="text-[10px] text-slate-400">含分类结构、客户归属与历史记录</div>
                  </div>
                </button>
                <div className="my-1 border-t border-slate-800" />
                <button
                  type="button"
                  onClick={() => {
                    closeAllMenus();
                    fileInputRef.current?.click();
                  }}
                  className="w-full px-3.5 py-2 text-left hover:bg-slate-800 flex items-center gap-2 text-mint-300 font-semibold cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  导入分类方案 (.json)...
                </button>
              </div>
            )}

            {/* 4) 批量移至文件夹菜单 */}
            {batchMoveAnchor && (
              <div
                style={calcFloatingStyle(batchMoveAnchor, 196, 260)}
                className="z-[9999] rounded-xl bg-navy-900 border border-slate-700 shadow-2xl py-1.5 text-xs text-slate-100 select-none"
              >
                {folders.map((tf) => (
                  <button
                    key={tf.id}
                    type="button"
                    onClick={() => {
                      const ids = Array.from(checkedConvIds);
                      closeAllMenus();
                      sendAction('MOVE_THREADS_TO_FOLDER', {
                        conversationIds: ids,
                        targetFolderId: tf.id,
                      });
                      setCheckedConvIds(new Set());
                    }}
                    className="w-full px-3.5 py-2 text-left hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
                  >
                    <span>{tf.icon}</span>
                    <span className="truncate flex-1">{tf.name}</span>
                    {tf.category === 'ai_reception' && (
                      <span className="text-[9px] px-1 rounded bg-emerald-500/20 text-emerald-300">
                        AI
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}
          </>,
          document.body
        )}

      {/* ==================== 全局顶层 Portal 模态框 ==================== */}
      {folderDialog &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[10000] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-navy-900 border border-slate-700 rounded-2xl w-full max-w-lg p-5 space-y-4 shadow-2xl text-slate-100">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-white">
                  {folderDialog.mode === 'create' ? '新建客户分类文件夹' : '编辑分类文件夹'}
                </h3>
                <button
                  type="button"
                  onClick={() => setFolderDialog(null)}
                  className="text-slate-400 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">
                    文件夹名称
                  </label>
                  <input
                    type="text"
                    value={folderDialog.name}
                    onChange={(e) =>
                      setFolderDialog({ ...folderDialog, name: e.target.value })
                    }
                    placeholder={
                      folderDialog.category === 'ai_reception'
                        ? '例如：AI接待 / AI接待-高意向组'
                        : '例如：已成交客户 / 退回 / 转交'
                    }
                    className="w-full bg-navy-950 border border-slate-700 rounded-xl px-3.5 py-2 text-white focus:outline-none focus:border-mint-400"
                  />
                </div>

                {folderDialog.category !== 'default' && (
                  <div>
                    <label className="block text-slate-300 font-semibold mb-1">
                      文件夹职责类型
                    </label>
                    <div className="grid grid-cols-1 gap-2">
                      <label
                        className={`p-2.5 rounded-xl border cursor-pointer flex items-center gap-2 ${
                          folderDialog.category === 'ai_reception'
                            ? 'bg-emerald-500/15 border-emerald-400 text-white'
                            : 'bg-navy-950 border-slate-800 text-slate-300'
                        }`}
                      >
                        <input
                          type="radio"
                          checked={folderDialog.category === 'ai_reception'}
                          onChange={() =>
                            setFolderDialog({
                              ...folderDialog,
                              category: 'ai_reception',
                              icon: folderDialog.icon === '📁' ? '🤖' : folderDialog.icon,
                              color: '#10b981',
                              name: folderDialog.name || 'AI接待',
                            })
                          }
                        />
                        <div>
                          <div className="font-bold">🤖 AI 接待夹（可创建多个）</div>
                          <div className="text-[11px] text-slate-400">
                            此夹内客户主动发来消息时，AI 自动秒级接待回复
                          </div>
                        </div>
                      </label>

                      <label
                        className={`p-2.5 rounded-xl border cursor-pointer flex items-center gap-2 ${
                          folderDialog.category === 'normal'
                            ? 'bg-sky-500/15 border-sky-400 text-white'
                            : 'bg-navy-950 border-slate-800 text-slate-300'
                        }`}
                      >
                        <input
                          type="radio"
                          checked={folderDialog.category === 'normal'}
                          onChange={() =>
                            setFolderDialog({
                              ...folderDialog,
                              category: 'normal',
                              icon: folderDialog.icon === '🤖' ? '❄️' : folderDialog.icon,
                              color: '#60a5fa',
                            })
                          }
                        />
                        <div>
                          <div className="font-bold">📁 普通分类夹（可创建多个）</div>
                          <div className="text-[11px] text-slate-400">
                            AI 不参与自动回复，由人工自行接待或归档管理
                          </div>
                        </div>
                      </label>

                      {(!hasNewLeadsFolder || folderDialog.category === 'new_leads') && (
                        <label
                          className={`p-2.5 rounded-xl border cursor-pointer flex items-center gap-2 ${
                            folderDialog.category === 'new_leads'
                              ? 'bg-amber-500/15 border-amber-400 text-white'
                              : 'bg-navy-950 border-slate-800 text-slate-300'
                          }`}
                        >
                          <input
                            type="radio"
                            checked={folderDialog.category === 'new_leads'}
                            onChange={() =>
                              setFolderDialog({
                                ...folderDialog,
                                category: 'new_leads',
                                icon: '👀',
                                color: '#eab308',
                                name: folderDialog.name || '自动收集新客户',
                              })
                            }
                          />
                          <div>
                            <div className="font-bold">👀 新客户收集夹（全软件限建 1 个）</div>
                            <div className="text-[11px] text-slate-400">
                              扫描发现的新陌生客户自动归入此夹，AI 不参与
                            </div>
                          </div>
                        </label>
                      )}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-300 font-semibold mb-1">
                      选择图标
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {PRESET_ICONS.map((ic) => (
                        <button
                          key={ic}
                          type="button"
                          onClick={() => setFolderDialog({ ...folderDialog, icon: ic })}
                          className={`w-8 h-8 rounded-lg border text-base flex items-center justify-center ${
                            folderDialog.icon === ic
                              ? 'bg-mint-400/20 border-mint-400'
                              : 'bg-navy-950 border-slate-800'
                          }`}
                        >
                          {ic}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-slate-300 font-semibold mb-1">
                      选择颜色
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {PRESET_COLORS.map((c) => (
                        <button
                          key={c.value}
                          type="button"
                          onClick={() =>
                            setFolderDialog({ ...folderDialog, color: c.value })
                          }
                          title={c.label}
                          style={{ backgroundColor: c.value }}
                          className={`w-6 h-6 rounded-full border-2 ${
                            folderDialog.color === c.value
                              ? 'border-white scale-110'
                              : 'border-transparent opacity-80'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                </div>

                {folderDialog.category === 'ai_reception' && (
                  <div>
                    <label className="block text-slate-300 font-semibold mb-1">
                      本 AI 接待夹专属话术规则（选填，留空则自动使用账号默认规则）
                    </label>
                    <textarea
                      rows={3}
                      value={folderDialog.customSystemPrompt}
                      onChange={(e) =>
                        setFolderDialog({
                          ...folderDialog,
                          customSystemPrompt: e.target.value,
                        })
                      }
                      placeholder="可针对此 AI 接待夹单独设定邀请/回复规则；留空则沿用左侧对应 WhatsApp 账号的默认规则..."
                      className="w-full bg-navy-950 border border-slate-700 rounded-xl p-2.5 text-white focus:outline-none focus:border-mint-400 resize-none"
                    />
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setFolderDialog(null)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-xs text-slate-200"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const finalName =
                      folderDialog.name.trim() ||
                      (folderDialog.category === 'ai_reception'
                        ? 'AI接待'
                        : folderDialog.category === 'new_leads'
                        ? '自动收集新客户'
                        : '新建分类');
                    if (folderDialog.mode === 'create') {
                      sendAction('CREATE_FOLDER', {
                        name: finalName,
                        category: folderDialog.category,
                        color: folderDialog.color,
                        icon: folderDialog.icon,
                        customSystemPrompt: folderDialog.customSystemPrompt,
                      });
                    } else if (folderDialog.folderId) {
                      sendAction('UPDATE_FOLDER', {
                        id: folderDialog.folderId,
                        name: finalName,
                        category: folderDialog.category,
                        color: folderDialog.color,
                        icon: folderDialog.icon,
                        customSystemPrompt: folderDialog.customSystemPrompt,
                      });
                    }
                    setFolderDialog(null);
                  }}
                  className="px-5 py-2 rounded-xl bg-mint-400 text-navy-950 font-bold text-xs"
                >
                  保存生效
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {colorPickerFolder &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[10000] bg-black/70 flex items-center justify-center p-4">
            <div className="bg-navy-900 border border-slate-700 rounded-2xl w-full max-w-sm p-5 space-y-4 shadow-2xl text-slate-100">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-white">
                  更改【{colorPickerFolder.name}】颜色
                </h3>
                <button
                  type="button"
                  onClick={() => setColorPickerFolder(null)}
                  className="text-slate-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {PRESET_COLORS.map((c) => (
                  <button
                    key={c.value}
                    type="button"
                    onClick={() => {
                      sendAction('UPDATE_FOLDER', {
                        id: colorPickerFolder.id,
                        color: c.value,
                      });
                      setColorPickerFolder(null);
                    }}
                    className="p-2 rounded-xl bg-navy-950 border border-slate-800 hover:border-white flex items-center gap-2 text-xs text-white cursor-pointer"
                  >
                    <span
                      style={{ backgroundColor: c.value }}
                      className="w-4 h-4 rounded-full shrink-0"
                    />
                    <span className="truncate">{c.label.split('（')[0]}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>,
          document.body
        )}

      {batchCreateOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[10000] bg-black/75 flex items-center justify-center p-4">
            <div className="bg-navy-900 border border-slate-700 rounded-2xl w-full max-w-md p-5 space-y-4 shadow-2xl text-slate-100">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-white">批量创建客户分类夹</h3>
                <button
                  type="button"
                  onClick={() => setBatchCreateOpen(false)}
                  className="text-slate-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex items-center gap-3 text-xs text-slate-200">
                <span>分类性质：</span>
                <label className="flex items-center gap-1 cursor-pointer">
                  <input
                    type="radio"
                    checked={batchCategory === 'normal'}
                    onChange={() => setBatchCategory('normal')}
                  />
                  普通分类夹
                </label>
                <label className="flex items-center gap-1 cursor-pointer">
                  <input
                    type="radio"
                    checked={batchCategory === 'ai_reception'}
                    onChange={() => setBatchCategory('ai_reception')}
                  />
                  🤖 AI接待夹
                </label>
              </div>
              <textarea
                rows={6}
                value={batchNamesText}
                onChange={(e) => setBatchNamesText(e.target.value)}
                placeholder={'每行输入一个分类名称，例如：\n我的分类\n已成交\n退回\n转交'}
                className="w-full bg-navy-950 border border-slate-700 rounded-xl p-3 text-xs text-white focus:outline-none focus:border-mint-400"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setBatchCreateOpen(false)}
                  className="px-4 py-1.5 rounded-xl bg-slate-800 text-xs text-slate-200"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const names = batchNamesText
                      .split(/\r?\n/)
                      .map((s) => s.trim())
                      .filter(Boolean);
                    if (names.length > 0) {
                      sendAction('BATCH_CREATE_FOLDERS', {
                        names,
                        category: batchCategory,
                        color: batchCategory === 'ai_reception' ? '#10b981' : '#60a5fa',
                        icon: batchCategory === 'ai_reception' ? '🤖' : '❄️',
                      });
                    }
                    setBatchCreateOpen(false);
                  }}
                  className="px-4 py-1.5 rounded-xl bg-mint-400 text-navy-950 font-bold text-xs"
                >
                  立即批量创建
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {addMembersFolder &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[10000] bg-black/75 flex items-center justify-center p-4">
            <div className="bg-navy-900 border border-slate-700 rounded-2xl w-full max-w-lg p-5 space-y-4 shadow-2xl text-slate-100">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-white">
                  添加客户成员至【{addMembersFolder.name}】
                </h3>
                <button
                  type="button"
                  onClick={() => setAddMembersFolder(null)}
                  className="text-slate-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                可直接从 Excel 表格或网页版复制客户电话号码 / WhatsApp ID 粘贴到下方（每行一个）。
                系统会自动匹配该客户属于哪个在线 WhatsApp 账号并加载头像与聊天记录；<strong className="text-amber-300">从未对话过的陌生号码将自动跳过，AI 不会主动群发消息</strong>。
              </p>
              <textarea
                rows={8}
                value={addMembersText}
                onChange={(e) => setAddMembersText(e.target.value)}
                placeholder={'示例（每行一个号码或 ID）：\n+55 11 99888-7766\n5521987654321@c.us'}
                className="w-full bg-navy-950 border border-slate-700 rounded-xl p-3 text-xs text-white font-mono focus:outline-none focus:border-mint-400"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAddMembersFolder(null)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-xs text-slate-200"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const items = addMembersText
                      .split(/\r?\n|,|;|\t/)
                      .map((s) => s.trim())
                      .filter(Boolean);
                    if (items.length > 0) {
                      sendAction('ADD_MEMBERS_BY_IDS', {
                        folderId: addMembersFolder.id,
                        rawItems: items,
                      });
                      setExpandedFolders((prev) => ({
                        ...prev,
                        [addMembersFolder.id]: true,
                      }));
                    }
                    setAddMembersFolder(null);
                  }}
                  className="px-5 py-2 rounded-xl bg-mint-400 text-navy-950 font-bold text-xs"
                >
                  智能识别并加入分类
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </aside>
  );
};
