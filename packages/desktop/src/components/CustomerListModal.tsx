import React, { useState } from 'react';
import { CustomerListsConfig } from '@relaydesk/shared';
import {
  X,
  Star,
  Ban,
  Save,
  ClipboardPaste,
  Trash2,
  Users,
} from 'lucide-react';

interface Props {
  customerLists: CustomerListsConfig;
  onSave: (lists: CustomerListsConfig) => void;
  onClose: () => void;
}

export const CustomerListModal: React.FC<Props> = ({
  customerLists,
  onSave,
  onClose,
}) => {
  const [closedText, setClosedText] = useState<string>(
    (customerLists?.closed || []).join('\n')
  );
  const [blockedText, setBlockedText] = useState<string>(
    (customerLists?.blocked || []).join('\n')
  );
  const [tip, setTip] = useState<string>('');

  const parseLines = (raw: string) =>
    Array.from(
      new Set(
        raw
          .split(/\r?\n|,|;/)
          .map((s) => s.trim())
          .filter(Boolean)
      )
    );

  const closedCount = parseLines(closedText).length;
  const blockedCount = parseLines(blockedText).length;

  const handlePasteAppend = async (target: 'closed' | 'blocked') => {
    try {
      const clip = await navigator.clipboard.readText();
      if (!clip || !clip.trim()) {
        setTip('⚠️ 剪贴板为空，请先复制号码或名单');
        return;
      }
      if (target === 'closed') {
        setClosedText((prev) => (prev.trim() ? `${prev.trim()}\n${clip.trim()}` : clip.trim()));
        setTip('✅ 已从剪贴板追加到【已成交客户】名单');
      } else {
        setBlockedText((prev) => (prev.trim() ? `${prev.trim()}\n${clip.trim()}` : clip.trim()));
        setTip('✅ 已从剪贴板追加到【不接待 / 黑名单】');
      }
    } catch {
      setTip('⚠️ 无法自动读取剪贴板，请在输入框内按 Ctrl+V 粘贴');
    }
  };

  const handleSave = () => {
    onSave({
      closed: parseLines(closedText),
      blocked: parseLines(blockedText),
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-navy-900 border border-slate-700 rounded-2xl w-full max-w-4xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
        {/* 顶栏 */}
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between bg-navy-950/70">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-mint-400/15 border border-mint-400/30 flex items-center justify-center">
              <Users className="w-5 h-5 text-mint-400" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">
                客户分流名单管理（已成交老客户 / 不接待黑名单）
              </h2>
              <p className="text-xs text-slate-400">
                支持填写客户 WhatsApp 号码（自动忽略空格、加号、横杠）或客户昵称，每行一个，立即对所有在线账号生效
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

        {/* 双栏主体 */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* 左框：已成交 / 老客户 */}
            <div className="bg-navy-950 border border-amber-500/30 rounded-xl p-4 flex flex-col space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Star className="w-4 h-4 text-amber-400 fill-amber-400" />
                  <span className="text-sm font-bold text-amber-300">
                    已成交 / 老客户名单
                  </span>
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-mono">
                    {closedCount} 人
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handlePasteAppend('closed')}
                    className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-200 flex items-center gap-1"
                  >
                    <ClipboardPaste className="w-3 h-3" />
                    粘贴追加
                  </button>
                  <button
                    type="button"
                    onClick={() => setClosedText('')}
                    className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-rose-500/20 hover:text-rose-300 text-[11px] text-slate-400 flex items-center gap-1"
                  >
                    <Trash2 className="w-3 h-3" />
                    清空
                  </button>
                </div>
              </div>

              <p className="text-xs text-slate-400 leading-relaxed">
                此名单内的客户发来消息时：<strong className="text-amber-300">AI 不会自动回复打扰</strong>，但会在工作台保留中文翻译并标为【⭐ 已成交客户】供人工查看跟进。
              </p>

              <textarea
                rows={11}
                value={closedText}
                onChange={(e) => setClosedText(e.target.value)}
                placeholder={'每行输入一个电话号码或客户名称，例如：\n+55 11 99888-7766\n5521987654321\nMaria Silva'}
                className="w-full flex-1 bg-navy-900 border border-slate-800 focus:border-amber-400 rounded-xl p-3 text-xs text-white font-mono leading-relaxed focus:outline-none resize-none"
              />
            </div>

            {/* 右框：不接待 / 骂人 / 凑热闹 */}
            <div className="bg-navy-950 border border-rose-500/30 rounded-xl p-4 flex flex-col space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Ban className="w-4 h-4 text-rose-400" />
                  <span className="text-sm font-bold text-rose-300">
                    不接待名单（骂人 · 凑热闹 · 不符规则）
                  </span>
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 font-mono">
                    {blockedCount} 人
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handlePasteAppend('blocked')}
                    className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-200 flex items-center gap-1"
                  >
                    <ClipboardPaste className="w-3 h-3" />
                    粘贴追加
                  </button>
                  <button
                    type="button"
                    onClick={() => setBlockedText('')}
                    className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-rose-500/20 hover:text-rose-300 text-[11px] text-slate-400 flex items-center gap-1"
                  >
                    <Trash2 className="w-3 h-3" />
                    清空
                  </button>
                </div>
              </div>

              <p className="text-xs text-slate-400 leading-relaxed">
                此名单内的人员发来任何消息：<strong className="text-rose-300">系统直接静默忽略</strong>，不回复、不进队列、不消耗本机显卡推理资源。
              </p>

              <textarea
                rows={11}
                value={blockedText}
                onChange={(e) => setBlockedText(e.target.value)}
                placeholder={'每行输入一个电话号码或客户名称，例如：\n+55 11 91234-5678\nJoão Teste'}
                className="w-full flex-1 bg-navy-900 border border-slate-800 focus:border-rose-400 rounded-xl p-3 text-xs text-white font-mono leading-relaxed focus:outline-none resize-none"
              />
            </div>
          </div>

          {tip && (
            <div className="text-xs px-3 py-2 rounded-lg bg-mint-400/15 border border-mint-400/30 text-mint-300">
              {tip}
            </div>
          )}
        </div>

        {/* 底栏 */}
        <div className="px-6 py-3.5 border-t border-slate-800 bg-navy-950/70 flex items-center justify-between">
          <span className="text-xs text-slate-400">
            小技巧：在聊天窗口顶部也可直接点【⭐ 设为已成交】或【🚫 设为不接待】一键加入此处
          </span>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs text-slate-200"
            >
              取消
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="px-5 py-2 rounded-xl bg-mint-400 text-navy-950 font-bold text-xs flex items-center gap-1.5 hover:opacity-95 transition"
            >
              <Save className="w-3.5 h-3.5" />
              保存名单并立即生效
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
