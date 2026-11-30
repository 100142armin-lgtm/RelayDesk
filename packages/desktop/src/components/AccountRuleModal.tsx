import React, { useState, useEffect } from 'react';
import {
  AccountRuleConfig,
  AutomationMode,
  ConnectedAccount,
} from '@relaydesk/shared';
import {
  X,
  ShieldAlert,
  Copy,
  Check,
  Clock,
  BookOpen,
  Bot,
  Sparkles,
  Globe,
  Tag,
} from 'lucide-react';

interface AccountRuleModalProps {
  account: ConnectedAccount;
  allAccounts: ConnectedAccount[];
  rule: AccountRuleConfig;
  allRules: Record<string, AccountRuleConfig>;
  onSave: (
    updatedRule: AccountRuleConfig,
    newDisplayName: string,
    applyToAll?: boolean
  ) => void;
  onSelectAccount: (routeKey: string) => void;
  onClose: () => void;
}

export const AccountRuleModal: React.FC<AccountRuleModalProps> = ({
  account,
  allAccounts,
  rule,
  allRules,
  onSave,
  onSelectAccount,
  onClose,
}) => {
  const [formData, setFormData] = useState<AccountRuleConfig>(rule);
  const [accountDisplayName, setAccountDisplayName] = useState<string>(
    account.displayName
  );
  const [keywordInput, setKeywordInput] = useState('');
  const [copiedNotice, setCopiedNotice] = useState<string | null>(null);

  useEffect(() => {
    setFormData(rule);
    setAccountDisplayName(account.displayName);
    // 仅在切换账号时重置表单，避免后台每秒 STATE_SYNC 刷新覆盖正在输入的文字
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account.routeKey]);

  const handleImportFromAccount = (sourceRouteKey: string) => {
    if (!sourceRouteKey || !allRules[sourceRouteKey]) return;
    const sourceRule = allRules[sourceRouteKey];
    const sourceAcc = allAccounts.find((a) => a.routeKey === sourceRouteKey);
    setFormData({
      ...sourceRule,
      routeKey: account.routeKey,
    });
    setCopiedNotice(
      `已导入【${sourceAcc?.displayName || sourceRouteKey}】的规则模板，可在此基础上微调`
    );
    setTimeout(() => setCopiedNotice(null), 3500);
  };

  const addKeyword = () => {
    const trimmed = keywordInput.trim();
    if (!trimmed) return;
    if (!formData.handoffKeywords.includes(trimmed)) {
      setFormData({
        ...formData,
        handoffKeywords: [...formData.handoffKeywords, trimmed],
      });
    }
    setKeywordInput('');
  };

  const removeKeyword = (kw: string) => {
    setFormData({
      ...formData,
      handoffKeywords: formData.handoffKeywords.filter((k) => k !== kw),
    });
  };

  const platformBadge =
    account.platform === 'whatsapp'
      ? {
          label: 'WhatsApp 网页端',
          cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
        }
      : account.platform === 'fb_page'
      ? {
          label: 'FB 公共主页 (Business Suite)',
          cls: 'bg-blue-500/20 text-blue-300 border-blue-500/40',
        }
      : {
          label: 'FB 个人号 (Messenger)',
          cls: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40',
        };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
      <div className="bg-navy-900 border border-slate-700/80 rounded-2xl w-full max-w-4xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
        {/* 顶部独立账号物理隔离标识栏 */}
        <div className="bg-navy-800/90 border-b border-slate-700/70 px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-mint-400/15 border border-mint-400/40 flex items-center justify-center text-mint-400">
              <Bot className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium px-2.5 py-0.5 rounded-full border bg-amber-500/15 text-amber-300 border-amber-500/30">
                  独立账号规则仓 · 物理隔离
                </span>
                <span
                  className={`text-xs px-2.5 py-0.5 rounded-full border ${platformBadge.cls}`}
                >
                  {platformBadge.label}
                </span>
                <span className="text-xs text-slate-400 font-mono">
                  {account.browserId}
                </span>
              </div>
              <div className="flex items-center gap-3 mt-1">
                <h2 className="text-lg font-bold text-white">
                  {accountDisplayName || account.displayName}
                </h2>
                <span className="text-xs text-slate-400 font-mono">
                  ({account.accountId})
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {allAccounts.length > 1 && (
              <select
                value={account.routeKey}
                onChange={(e) => onSelectAccount(e.target.value)}
                className="bg-navy-950 border border-slate-700 text-xs text-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:border-mint-400"
              >
                {allAccounts.map((acc) => (
                  <option key={acc.routeKey} value={acc.routeKey}>
                    切换账号：{acc.displayName} ({acc.browserId})
                  </option>
                ))}
              </select>
            )}

            <button
              onClick={onClose}
              className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* 一键从其他账号复制规则模板栏 */}
        <div className="bg-navy-950/60 border-b border-slate-800 px-6 py-2.5 flex items-center justify-between text-xs">
          <div className="flex items-center gap-2 text-slate-300">
            <Globe className="w-4 h-4 text-mint-400" />
            <span>
              <strong>智能多语种铁律：</strong>
              无论用中文还是英文写规则，AI 都会自动识别客户语种并<strong>强制用客户同一种语言</strong>回复。
            </span>
          </div>
          {allAccounts.length > 1 && (
            <div className="flex items-center gap-2 shrink-0">
              <Copy className="w-3.5 h-3.5 text-slate-400" />
              <select
                defaultValue=""
                onChange={(e) => {
                  handleImportFromAccount(e.target.value);
                  e.target.value = '';
                }}
                className="bg-navy-900 border border-slate-700 text-slate-300 rounded-md px-2.5 py-1 text-xs focus:outline-none focus:border-mint-400"
              >
                <option value="" disabled>
                  📋 从其他账号一键复制规则模板...
                </option>
                {allAccounts
                  .filter((a) => a.routeKey !== account.routeKey)
                  .map((a) => (
                    <option key={a.routeKey} value={a.routeKey}>
                      复制自：{a.displayName}
                    </option>
                  ))}
              </select>
            </div>
          )}
        </div>

        {copiedNotice && (
          <div className="bg-emerald-500/15 border-b border-emerald-500/30 px-6 py-2 text-xs text-emerald-300 flex items-center gap-2">
            <Check className="w-4 h-4" />
            {copiedNotice}
          </div>
        )}

        {/* 主体表单区 */}
        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {/* 0. 账号显示名称（同步修改工作台大表头与左栏名称） */}
          <div className="bg-navy-950/90 border border-mint-400/30 rounded-xl p-4">
            <label className="block text-xs font-semibold text-mint-400 mb-1.5 flex items-center gap-1.5">
              <Tag className="w-3.5 h-3.5" />
              账号显示名称 / 备注名（修改后将实时同步到工作台大表头与左侧列表）
            </label>
            <input
              type="text"
              value={accountDisplayName}
              onChange={(e) => setAccountDisplayName(e.target.value)}
              placeholder="例如：法国美妆1号店 / 美区客服主号"
              className="w-full bg-navy-900 border border-slate-700 rounded-lg px-3.5 py-2 text-sm font-bold text-white focus:outline-none focus:border-mint-400"
            />
          </div>

          {/* 1. 该账号默认工作模式 */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
              1. 该账号的 AI 托管模式
            </label>
            <div className="grid grid-cols-3 gap-3">
              {(
                [
                  {
                    id: 'auto',
                    title: '🤖 全自动无人值守',
                    desc: '当主软件顶部处于【运行中】时，收到消息按延迟自动秒回网页',
                  },
                  {
                    id: 'copilot',
                    title: '✍️ 半自动副驾驶 (草稿)',
                    desc: '来消息自动生成同语种草稿，由你在工作台点一下发送',
                  },
                  {
                    id: 'paused',
                    title: '⏸️ 仅监听 / 暂停 AI',
                    desc: '只同步消息到工作台，完全由人工手动回复',
                  },
                ] as { id: AutomationMode; title: string; desc: string }[]
              ).map((item) => {
                const active = formData.mode === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setFormData({ ...formData, mode: item.id })}
                    className={`text-left p-3.5 rounded-xl border transition ${
                      active
                        ? 'bg-mint-400/10 border-mint-400 text-white shadow-lg shadow-mint-400/5'
                        : 'bg-navy-950/60 border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <div className="font-semibold text-sm">{item.title}</div>
                    <div className="text-xs text-slate-400 mt-1 leading-relaxed">
                      {item.desc}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. 专属人设与核心业务规则 */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-mint-400" />
                  AI 客服人设自称 (AI 回复客户时的身份)
                </label>
                <input
                  type="text"
                  value={formData.personaName}
                  onChange={(e) =>
                    setFormData({ ...formData, personaName: e.target.value })
                  }
                  placeholder="例如：Chloé / Emma / 专属顾问"
                  className="w-full bg-navy-950 border border-slate-700/80 rounded-lg px-3.5 py-2 text-sm text-white focus:outline-none focus:border-mint-400"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold text-slate-300">
                    聊天风格与核心业务指令 (System Prompt)
                  </label>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setFormData((prev) => ({ ...prev, systemPrompt: '' }))
                      }
                      className="px-2 py-0.5 rounded bg-slate-800 hover:bg-rose-500/20 text-[11px] text-slate-300 hover:text-rose-200 border border-slate-700 transition"
                    >
                      🗑️ 一键清空
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const clip = await navigator.clipboard.readText();
                          if (clip) {
                            setFormData((prev) => ({
                              ...prev,
                              systemPrompt: clip,
                            }));
                          }
                        } catch {}
                      }}
                      className="px-2 py-0.5 rounded bg-mint-400/15 hover:bg-mint-400/25 text-[11px] text-mint-300 border border-mint-400/30 transition"
                    >
                      📋 一键粘贴规则
                    </button>
                  </div>
                </div>
                <textarea
                  rows={6}
                  data-ms-editor="false"
                  spellCheck={false}
                  value={formData.systemPrompt || ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    setFormData((prev) => ({ ...prev, systemPrompt: val }));
                  }}
                  placeholder="直接用中文写清楚该账号的身份、说话语气、推销目标和禁忌（可点击右上角【一键清空】或【一键粘贴规则】）..."
                  className="w-full bg-navy-950 border border-slate-700/80 rounded-lg p-3.5 text-sm text-slate-100 focus:outline-none focus:border-mint-400 leading-relaxed select-text"
                />
              </div>
            </div>

            {/* 3. 该账号独立知识库 */}
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5 flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <BookOpen className="w-3.5 h-3.5 text-mint-400" />
                  该账号专属产品知识库 / 报价单
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const clip = await navigator.clipboard.readText();
                      if (clip) {
                        setFormData((prev) => ({
                          ...prev,
                          knowledgeBaseText: clip,
                        }));
                      }
                    } catch {}
                  }}
                  className="px-2 py-0.5 rounded bg-mint-400/15 hover:bg-mint-400/25 text-[11px] text-mint-300 border border-mint-400/30 transition font-normal"
                >
                  📋 一键粘贴知识库
                </button>
              </label>
              <textarea
                rows={8}
                data-ms-editor="false"
                spellCheck={false}
                value={formData.knowledgeBaseText || ''}
                onChange={(e) => {
                  const val = e.target.value;
                  setFormData((prev) => ({
                    ...prev,
                    knowledgeBaseText: val,
                  }));
                }}
                placeholder="粘贴该账号对应的价格表、运费时效、折扣码、常见问答..."
                className="w-full bg-navy-950 border border-slate-700/80 rounded-lg p-3.5 text-sm text-slate-100 focus:outline-none focus:border-mint-400 leading-relaxed font-mono select-text"
              />
            </div>
          </div>

          {/* 4. 拟人防封节奏 & 跨天上下文记忆深度 & 自动兜底红线 */}
          <div className="bg-navy-950/70 border border-indigo-500/30 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-indigo-200">
                <Globe className="w-4 h-4 text-indigo-400" />
                跨天上下文记忆扫描范围（自动记住聊过的国家/时间/问题，不再重复提问）
              </div>
              <span className="text-[11px] text-indigo-300/80">
                可自由按天数或对话条数设定扫描深度
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-slate-300 mb-1.5">
                  扫描时间范围（跨天记忆天数）
                </label>
                <div className="grid grid-cols-5 gap-1.5">
                  {[
                    { val: 1, label: '1天内' },
                    { val: 2, label: '2天内' },
                    { val: 3, label: '3天内' },
                    { val: 7, label: '7天内' },
                    { val: 0, label: '不限天数' },
                  ].map((opt) => {
                    const cur =
                      formData.contextScanDays !== undefined
                        ? formData.contextScanDays
                        : 3;
                    const active = cur === opt.val;
                    return (
                      <button
                        key={opt.val}
                        type="button"
                        onClick={() =>
                          setFormData((prev) => ({
                            ...prev,
                            contextScanDays: opt.val,
                          }))
                        }
                        className={`py-1.5 px-2 rounded-lg text-xs font-medium border transition ${
                          active
                            ? 'bg-mint-400 text-navy-950 border-mint-400 font-bold'
                            : 'bg-navy-900 text-slate-300 border-slate-700 hover:border-slate-500'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs text-slate-300 mb-1.5">
                  扫描历史对话条数上限
                </label>
                <div className="grid grid-cols-4 gap-1.5">
                  {[
                    { val: 30, label: '30条对话' },
                    { val: 50, label: '50条对话' },
                    { val: 80, label: '80条(推荐)' },
                    { val: 150, label: '150条对话' },
                  ].map((opt) => {
                    const cur = formData.contextMaxMessages || 80;
                    const active = cur === opt.val;
                    return (
                      <button
                        key={opt.val}
                        type="button"
                        onClick={() =>
                          setFormData((prev) => ({
                            ...prev,
                            contextMaxMessages: opt.val,
                          }))
                        }
                        className={`py-1.5 px-2 rounded-lg text-xs font-medium border transition ${
                          active
                            ? 'bg-mint-400 text-navy-950 border-mint-400 font-bold'
                            : 'bg-navy-900 text-slate-300 border-slate-700 hover:border-slate-500'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2 border-t border-slate-800">
            <div className="bg-navy-950/70 border border-slate-800 rounded-xl p-4 space-y-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <Clock className="w-4 h-4 text-mint-400" />
                拟人化防封延迟 (全自动发送前随机等待)
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">
                    最短延迟 (秒)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={formData.replyDelayMinSec}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        replyDelayMinSec: Number(e.target.value),
                      })
                    }
                    className="w-full bg-navy-900 border border-slate-700 rounded-lg px-3 py-1.5 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">
                    最长延迟 (秒)
                  </label>
                  <input
                    type="number"
                    min={2}
                    max={60}
                    value={formData.replyDelayMaxSec}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        replyDelayMaxSec: Number(e.target.value),
                      })
                    }
                    className="w-full bg-navy-900 border border-slate-700 rounded-lg px-3 py-1.5 text-sm text-white"
                  />
                </div>
              </div>
            </div>

            <div className="bg-navy-950/70 border border-rose-500/30 rounded-xl p-4 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-rose-300">
                <ShieldAlert className="w-4 h-4 text-rose-400" />
                自动兜底熔断红线词 (命中即刻暂停自动发送)
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={keywordInput}
                  onChange={(e) => setKeywordInput(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && addKeyword()}
                  placeholder="输入敏感词 (如 refund / 退款)..."
                  className="flex-1 bg-navy-900 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-rose-400"
                />
                <button
                  type="button"
                  onClick={addKeyword}
                  className="px-3 py-1.5 bg-rose-500/20 border border-rose-500/40 text-rose-200 rounded-lg text-xs hover:bg-rose-500/30 transition"
                >
                  添加
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5 pt-1">
                {formData.handoffKeywords.map((kw) => (
                  <span
                    key={kw}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs bg-rose-500/15 border border-rose-500/30 text-rose-200"
                  >
                    {kw}
                    <button
                      type="button"
                      onClick={() => removeKeyword(kw)}
                      className="hover:text-white ml-0.5"
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* 底部保存栏：支持单账号独立保存，也支持一键同步到全部已连接账号 */}
        <div className="bg-navy-800/90 border-t border-slate-700/70 px-6 py-4 flex items-center justify-between gap-3">
          <span className="text-xs text-slate-400">
            可选择仅对此账号生效，或一键同步应用到所有连接的账号
          </span>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg text-sm text-slate-300 hover:bg-slate-800 transition"
            >
              取消
            </button>
            <button
              type="button"
              onClick={() => {
                onSave(
                  formData,
                  accountDisplayName.trim() || account.displayName,
                  false
                );
                onClose();
              }}
              className="px-4 py-2 rounded-lg text-sm font-semibold bg-slate-800 hover:bg-slate-700 text-white border border-slate-600 transition"
            >
              仅保存当前账号
            </button>
            <button
              type="button"
              onClick={() => {
                onSave(
                  formData,
                  accountDisplayName.trim() || account.displayName,
                  true
                );
                onClose();
              }}
              className="px-5 py-2 rounded-lg text-sm font-semibold bg-gradient-to-r from-mint-400 to-cyan-400 text-navy-950 hover:opacity-95 transition shadow-lg shadow-mint-400/20"
            >
              ⚡ 保存并一键同步所有账号 ({Math.max(1, allAccounts.length)}个)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
