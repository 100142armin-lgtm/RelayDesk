import React, { useState } from 'react';
import {
  X,
  Cpu,
  Download,
  CheckCircle2,
  Zap,
  ShieldCheck,
  HardDrive,
  AlertTriangle,
} from 'lucide-react';

export interface ModelItem {
  id: string;
  name: string;
  quant: string;
  sizeGB: number;
  minVramGB: number;
  tier: '6GB' | '8GB' | '12GB+';
  speedText: string;
  languages: string;
  desc: string;
  downloaded: boolean;
}

const MODELS_CATALOG: ModelItem[] = [
  {
    id: 'qwen2.5-3b',
    name: 'Qwen2.5-3B-Instruct',
    quant: 'Q4_K_M',
    sizeGB: 2.1,
    minVramGB: 4,
    tier: '6GB',
    speedText: '85 字/秒 · 约 0.8 秒出完',
    languages: '全球通用 (英/法/西/中/东南亚)',
    desc: '6G 显存极速档，100% 锁在显存内运行，绝不掉回 CPU 卡顿。',
    downloaded: true,
  },
  {
    id: 'qwen2.5-7b',
    name: 'Qwen2.5-7B-Instruct',
    quant: 'Q4_K_M',
    sizeGB: 4.7,
    minVramGB: 7,
    tier: '8GB',
    speedText: '55 字/秒 · 约 1.4 秒出完',
    languages: '全球全语系主力 (欧美/阿语/亚太)',
    desc: '8G 显存黄金主力！智商与速度完美平衡，严格遵循独立账号规则。',
    downloaded: true,
  },
  {
    id: 'gemma-2-9b',
    name: 'Gemma-2-9B-Instruct',
    quant: 'Q4_K_M',
    sizeGB: 5.8,
    minVramGB: 8,
    tier: '8GB',
    speedText: '42 字/秒 · 约 1.7 秒出完',
    languages: '英语 / 西语 / 法语 / 葡语',
    desc: 'Google 出品，欧美客户对话语气极其自然，毫无机器生硬感。',
    downloaded: false,
  },
  {
    id: 'mistral-nemo-12b',
    name: 'Mistral-Nemo-12B-Instruct',
    quant: 'Q4_K_M',
    sizeGB: 7.5,
    minVramGB: 10,
    tier: '12GB+',
    speedText: '36 字/秒 · 约 2.1 秒出完',
    languages: '欧洲语系天花板 (法/德/西/意/葡/英)',
    desc: '12G 显存首选！法国 Mistral 团队原生打造，欧洲本土俚语和商务敬语极地道。',
    downloaded: false,
  },
  {
    id: 'qwen2.5-14b',
    name: 'Qwen2.5-14B-Instruct',
    quant: 'Q4_K_M',
    sizeGB: 9.0,
    minVramGB: 11,
    tier: '12GB+',
    speedText: '30 字/秒 · 约 2.4 秒出完',
    languages: '全球多语系高智商旗舰',
    desc: '12G 显存全能旗舰，擅长复杂 B2B 阶梯报价谈判与多轮异议安抚。',
    downloaded: false,
  },
];

interface ModelHubModalProps {
  activeModelId: string;
  detectedVramGB: number;
  onChangeVramSimulation: (vram: number) => void;
  onSelectModel: (modelId: string, modelName: string) => void;
  onClose: () => void;
}

export const ModelHubModal: React.FC<ModelHubModalProps> = ({
  activeModelId,
  detectedVramGB,
  onChangeVramSimulation,
  onSelectModel,
  onClose,
}) => {
  const [models, setModels] = useState<ModelItem[]>(MODELS_CATALOG);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [progress, setProgress] = useState<number>(0);

  const handleOneClickDownload = (model: ModelItem) => {
    setDownloadingId(model.id);
    setProgress(12);
    const timer = setInterval(() => {
      setProgress((prev) => {
        if (prev >= 100) {
          clearInterval(timer);
          setDownloadingId(null);
          setModels((list) =>
            list.map((m) =>
              m.id === model.id ? { ...m, downloaded: true } : m
            )
          );
          onSelectModel(model.id, model.name);
          return 100;
        }
        return prev + 22;
      });
    }, 350);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
      <div className="bg-navy-900 border border-slate-700 rounded-2xl w-full max-w-4xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
        {/* 头部 */}
        <div className="bg-navy-800/90 border-b border-slate-700 px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-mint-400/15 border border-mint-400/40 flex items-center justify-center text-mint-400">
              <Cpu className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                本地 AI 引擎与一键模型中心
                <span className="text-xs px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-normal">
                  100% 本地隐私闭环 · 零数据上传
                </span>
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                内置 CUDA 加速 llama-server · 模型全量常驻显存 + KV Cache 前缀复用，彻底告别 30 秒卡顿
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 硬件体检与显存档位切换演示 */}
        <div className="bg-navy-950/80 border-b border-slate-800 px-6 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <HardDrive className="w-5 h-5 text-mint-400" />
            <div className="text-xs">
              <div className="text-slate-200 font-semibold">
                当前检测到显卡：NVIDIA GeForce RTX ({detectedVramGB} GB 独立显存)
              </div>
              <div className="text-slate-400 mt-0.5">
                系统已自动为您过滤并锁定 <strong className="text-mint-400">{detectedVramGB}GB 显存</strong> 能 100% 塞进显存极速运行的模型
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-400">切换模拟客户电脑显存：</span>
            {[6, 8, 12].map((vram) => (
              <button
                key={vram}
                onClick={() => onChangeVramSimulation(vram)}
                className={`px-3 py-1 rounded-lg border font-medium transition ${
                  detectedVramGB === vram
                    ? 'bg-mint-400 text-navy-950 border-mint-400'
                    : 'bg-navy-900 text-slate-300 border-slate-700 hover:border-slate-500'
                }`}
              >
                {vram} GB 显存
              </button>
            ))}
          </div>
        </div>

        {/* 模型卡片列表 */}
        <div className="p-6 overflow-y-auto space-y-3.5 flex-1">
          {models.map((m) => {
            const isActive = activeModelId === m.id;
            const isOverVram = m.minVramGB > detectedVramGB;
            const isDownloading = downloadingId === m.id;

            return (
              <div
                key={m.id}
                className={`p-4 rounded-xl border transition flex items-center justify-between gap-4 ${
                  isActive
                    ? 'bg-mint-400/10 border-mint-400 shadow-lg shadow-mint-400/5'
                    : isOverVram
                    ? 'bg-navy-950/40 border-slate-800/80 opacity-65'
                    : 'bg-navy-950/80 border-slate-800 hover:border-slate-700'
                }`}
              >
                <div className="space-y-1.5 flex-1">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <span className="font-bold text-base text-white">
                      {m.name}
                    </span>
                    <span className="text-xs px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-mono">
                      {m.quant} · {m.sizeGB} GB
                    </span>
                    <span className="text-xs px-2.5 py-0.5 rounded-full bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 flex items-center gap-1">
                      <Zap className="w-3 h-3" />
                      {m.speedText}
                    </span>
                    <span className="text-xs px-2.5 py-0.5 rounded-full bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                      擅长：{m.languages}
                    </span>
                  </div>

                  <p className="text-xs text-slate-300 leading-relaxed">
                    {m.desc}
                  </p>

                  {isOverVram && (
                    <div className="text-xs text-amber-400 flex items-center gap-1.5 pt-0.5">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      防慢保护提示：该模型需至少 {m.minVramGB}GB 显存。当前 {detectedVramGB}GB 显存强行运行会溢出到 CPU 导致回复变慢（20秒+），已为您自动劝退。
                    </div>
                  )}
                </div>

                <div className="shrink-0 flex flex-col items-end gap-2">
                  {isDownloading ? (
                    <div className="w-40 bg-navy-900 border border-mint-400/40 rounded-lg p-2 text-center">
                      <div className="text-xs text-mint-400 font-medium mb-1">
                        HuggingFace 直连下载中 {progress}%
                      </div>
                      <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-mint-400 transition-all duration-300"
                          style={{ width: `${progress}%` }}
                        />
                      </div>
                    </div>
                  ) : m.downloaded ? (
                    isActive ? (
                      <span className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-mint-400 text-navy-950 font-semibold text-xs">
                        <CheckCircle2 className="w-4 h-4" />
                        已常驻显存运行中
                      </span>
                    ) : (
                      <button
                        disabled={isOverVram}
                        onClick={() => onSelectModel(m.id, m.name)}
                        className={`px-4 py-2 rounded-lg text-xs font-semibold border transition ${
                          isOverVram
                            ? 'border-slate-700 text-slate-500 cursor-not-allowed'
                            : 'border-mint-400/50 text-mint-400 hover:bg-mint-400/15'
                        }`}
                      >
                        一键加载到显存
                      </button>
                    )
                  ) : (
                    <button
                      disabled={isOverVram}
                      onClick={() => handleOneClickDownload(m)}
                      className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold transition ${
                        isOverVram
                          ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                          : 'bg-gradient-to-r from-mint-400 to-cyan-400 text-navy-950 hover:opacity-95 shadow-md shadow-mint-400/10'
                      }`}
                    >
                      <Download className="w-3.5 h-3.5" />
                      一键下载 ({m.sizeGB}G)
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* 底部加速引擎状态说明 */}
        <div className="bg-navy-800/90 border-t border-slate-700 px-6 py-3.5 flex items-center justify-between text-xs text-slate-300">
          <div className="flex items-center gap-4">
            <span className="flex items-center gap-1.5 text-emerald-300">
              <ShieldCheck className="w-4 h-4" />
              GPU Offload: 100% (99/99 Layers)
            </span>
            <span>Flash Attention: 已开启</span>
            <span>KV Cache 前缀复用: 已开启 (首字响应 0.28s)</span>
          </div>
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white transition"
          >
            完成
          </button>
        </div>
      </div>
    </div>
  );
};
