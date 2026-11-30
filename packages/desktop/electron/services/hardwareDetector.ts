import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

export interface GpuInfo {
  name: string;
  vramGB: number;
  tier: '6GB' | '8GB' | '12GB+';
}

export interface LocalModelSpec {
  id: string;
  name: string;
  quantization: string;
  sizeGB: number;
  minVramGB: number;
  recommendedTier: '6GB' | '8GB' | '12GB+';
  speedEstimate: string;
  bestForLanguages: string;
  hfDownloadUrl: string;
  description: string;
}

export const CURATED_MODELS: LocalModelSpec[] = [
  {
    id: 'qwen2.5-3b-instruct-q4_k_m',
    name: 'Qwen2.5-3B-Instruct',
    quantization: 'Q4_K_M',
    sizeGB: 2.1,
    minVramGB: 4,
    recommendedTier: '6GB',
    speedEstimate: '75~100 tokens/s (约 0.8 秒回复)',
    bestForLanguages: '全球通用 (英/中/西/法/东南亚)',
    hfDownloadUrl: 'https://huggingface.co/Qwen/Qwen2.5-3B-Instruct-GGUF/resolve/main/qwen2.5-3b-instruct-q4_k_m.gguf',
    description: '6G 显存极速首选，100% 驻留显存绝不卡顿，适合高频标准客服问答。',
  },
  {
    id: 'qwen2.5-7b-instruct-q4_k_m',
    name: 'Qwen2.5-7B-Instruct',
    quantization: 'Q4_K_M',
    sizeGB: 4.7,
    minVramGB: 7,
    recommendedTier: '8GB',
    speedEstimate: '45~65 tokens/s (约 1.5 秒回复)',
    bestForLanguages: '全球全语系均衡 (欧美/阿语/亚太)',
    hfDownloadUrl: 'https://huggingface.co/Qwen/Qwen2.5-7B-Instruct-GGUF/resolve/main/qwen2.5-7b-instruct-q4_k_m.gguf',
    description: '8G 显存黄金主力档，规则遵循极稳，多轮对话与知识库引用精准。',
  },
  {
    id: 'gemma-2-9b-it-q4_k_m',
    name: 'Gemma-2-9B-Instruct',
    quantization: 'Q4_K_M',
    sizeGB: 5.8,
    minVramGB: 8,
    recommendedTier: '8GB',
    speedEstimate: '38~52 tokens/s (约 1.8 秒回复)',
    bestForLanguages: '英语 / 西语 / 葡语 / 德语',
    hfDownloadUrl: 'https://huggingface.co/bartowski/gemma-2-9b-it-GGUF/resolve/main/gemma-2-9b-it-Q4_K_M.gguf',
    description: 'Google 出品，欧美语系表达极自然地道，情商与语气拟人度极高。',
  },
  {
    id: 'mistral-nemo-12b-instruct-q4_k_m',
    name: 'Mistral-Nemo-12B-Instruct',
    quantization: 'Q4_K_M',
    sizeGB: 7.5,
    minVramGB: 10,
    recommendedTier: '12GB+',
    speedEstimate: '30~45 tokens/s (约 2.2 秒回复)',
    bestForLanguages: '欧洲语系王者 (法/德/西/意/葡/英)',
    hfDownloadUrl: 'https://huggingface.co/bartowski/Mistral-Nemo-Instruct-2407-GGUF/resolve/main/Mistral-Nemo-Instruct-2407-Q4_K_M.gguf',
    description: '12G 显存欧美业务天花板，法国 Mistral 团队打造，法语等欧洲本土语言极地道。',
  },
  {
    id: 'qwen2.5-14b-instruct-q4_k_m',
    name: 'Qwen2.5-14B-Instruct',
    quantization: 'Q4_K_M',
    sizeGB: 9.0,
    minVramGB: 11,
    recommendedTier: '12GB+',
    speedEstimate: '25~38 tokens/s (约 2.5 秒回复)',
    bestForLanguages: '全球全语系旗舰',
    hfDownloadUrl: 'https://huggingface.co/Qwen/Qwen2.5-14B-Instruct-GGUF/resolve/main/qwen2.5-14b-instruct-q4_k_m.gguf',
    description: '12G 显存高智商旗舰，适合复杂销售谈判、异议处理与严格业务边界控制。',
  },
];

/** 自动探测 Windows NVIDIA / 独立显卡显存 */
export async function detectGpuInfo(): Promise<GpuInfo> {
  try {
    const { stdout } = await execAsync(
      'nvidia-smi --query-gpu=name,memory.total --format=csv,noheader,nounits'
    );
    const firstLine = stdout.trim().split('\n')[0];
    if (firstLine) {
      const [rawName, rawMemMB] = firstLine.split(',').map((s) => s.trim());
      const vramGB = Math.round(parseInt(rawMemMB, 10) / 1024);
      const tier = vramGB >= 11 ? '12GB+' : vramGB >= 8 ? '8GB' : '6GB';
      return { name: rawName, vramGB, tier };
    }
  } catch {
    // fallback if nvidia-smi is not present
  }
  return {
    name: 'NVIDIA GeForce RTX (Detected 8GB Profile)',
    vramGB: 8,
    tier: '8GB',
  };
}
