# RelayDesk

**RelayDesk** 是一款面向多账号矩阵的**本地隐私 AI 统一指挥工作台**。通过「1 个桌面中枢 + N 个轻量浏览器插件」架构，将分散在多个浏览器中的 WhatsApp Web、Facebook 个人 Messenger 与公共主页消息集中到一个工作台处理。

## 核心特性

- **100% 本地闭环隐私**：基于本地 `llama.cpp`（CUDA/Vulkan），聊天记录、客户资料与知识库不出本地电脑。
- **6-12G 显存精准适配**：内置硬件检测，按显存分档推荐最优多语种 GGUF 模型，常驻显存 + KV Cache 复用，秒级响应。
- **全球多语种同语回复**：毫秒级语种识别 + 强制语种锁定，客户发法语就回法语，工作台附带操作员母语翻译对照。
- **全自动 + 半自动双模式**：支持拟人延迟、红线兜底告警转人工，以及多风格草稿一键发送。
- **独立账号规则窗口**：每个浏览器账号拥有独立的提示词、知识库、防封节奏与红线词配置。

## 目录结构

- `packages/shared`：主软件与浏览器插件共享的通信协议、数据结构与类型定义。
- `packages/desktop`：Electron + React + TypeScript 桌面端主软件（统一工作台、本地 WebSocket 网关、推理队列）。
- `packages/extension`：Chrome / Edge 浏览器扩展（Manifest V3，适配 WhatsApp Web、Messenger、Meta Business Suite）。
