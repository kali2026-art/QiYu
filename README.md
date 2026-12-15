<div align="center">

# 栖语 · Qiyu

**温润通透、有记忆与温度的本地优先 Windows AI 伴侣桌面客户端**

[![Build and upload](https://github.com/kali2026-art/Qiyu/actions/workflows/build.yml/badge.svg)](https://github.com/kali2026-art/Qiyu/actions/workflows/build.yml)
[![Latest Release](https://img.shields.io/github/v/release/kali2026-art/Qiyu?label=Release&color=c2603e)](https://github.com/kali2026-art/Qiyu/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-4b6b50.svg)](./LICENSE)
[![Platform](https://img.shields.io/badge/Platform-Windows%2010%2F11%20x64-3a6ea5.svg)](https://github.com/kali2026-art/Qiyu/releases)
[![Electron](https://img.shields.io/badge/Electron-33-2b2e3b.svg)](https://www.electronjs.org/)

</div>

---

**栖语（Qiyu）** 是一款基于 **Electron + React + TypeScript** 打造的本地优先桌面 AI 对话与陪伴应用。不依赖任何中转云服务——支持本地多账号独立隔离存储，只需接入任意 OpenAI 兼容接口（云端大模型或本地 Ollama / LM Studio），即可拥有集 **流式多模态对话、多维人格、双层长期记忆、璀璨星海 3D 记忆图谱、人格专属日记、对话内生图、情感语音朗读（TTS）、AI 表情包互动、全屏透景变色龙壁纸** 与 **QQ（OneBot v11）通道** 于一体的沉浸式体验。所有账号凭据、会话、记忆与加密密钥均 100% 存储在你的本机。

---

## 🖼️ 界面预览

| 人格星团 3D 棱体视图（1,400+ 节点） | 力导向星云视图 |
| :---: | :---: |
| ![记忆星海图谱 · 人格星团](./.screenshots/graph-polished-cluster.png) | ![记忆星海图谱 · 力导向](./.screenshots/graph-polished-force.png) |

---

## ✨ 核心特性

### 1. 全屏透景毛玻璃与「变色龙」动态主题
- **无界透景舞台**：采用无边框原生圆角窗口与透明悬浮胶囊窗口控制键，开启壁纸后主对话舞台与晶透侧栏直接透出完整画境，告别传统厚重面板遮挡。
- **8 款东方意境多层壁纸 + 自定义壁纸**：内置 *破晓云霞、暮色微醺、远山泼墨、极光星夜、樱吹雪、苔庭晨雨、江南烟雨、琥珀拿铁* 8 款矢量光影壁纸，并支持导入任意本地高清图片，可按全局或单个会话独立配置。
- **智能取色与明暗极性切换**：自动采样自定义壁纸的平均亮度与主色相，实时联动全局按钮渐变、消息气泡、浮层菜单及 **浅色素瓷 / 深色星夜毛玻璃** 模式。

### 2. 双层长期记忆与「璀璨星海」3D 记忆图谱
- **会话 × 人格双键隔离**：每轮对话结束后后台异步提炼「核心记忆（Core）」与「细节记忆（Detail）」，支持冲突检测、时间衰减评分、敏感话题回避（`不主动提`）、手动增删改及 Markdown 记忆档案导出与重建。
- **星海观星台 3D 图谱**：基于 `d3-force` 与自研 Canvas 3D 二十面体透视投影引擎，将 *人格、领域、子类、核心/细节记忆、情节时间线、实体* 映射于深空星盘之上；支持 **1000+ 节点** 丝滑拖拽旋转、惯性缩放、多维检索筛选与 **时间推演舱（+365 天记忆衰减模拟）**。

### 3. 人格系统、专属日记与情感语音（TTS）
- **多维人格切换**：内置 5 款预设人格并支持自由创建、复制与定制 System Prompt。
- **人格专属日记**：根据每日真实对话自动为不同人格沉淀第一人称心情日记，支持历史补写、二次生成与手动编辑润色。
- **听得见的人格温度**：接入 MiMo TTS（支持 `mimo-v2.5-tts` 预置音色与 `mimo-v2.5-tts-voicedesign` 自然语言音色设计），音色与语气提示词绑定人格，切换人格即刻换声。

### 4. 多模态对话、原生生图与 AI 表情包
- **OpenAI 兼容全生态**：支持多套模型配置（Base URL、模型 ID、温度、最大 Tokens、视觉开关）一键切换；支持最多 4 张图片的多模态视觉理解、Markdown（GFM）渲染与 Shiki 按需代码高亮。
- **对话内直接生图**：输入框一键切换「对话 / 生图」模式或使用 `/image` 命令，原生适配 **OpenAI Images API、Stable Diffusion WebUI、ComfyUI**。
- **双向表情包互动**：支持批量导入本地表情包文件夹、调用视觉模型自动生成表情语义标签（Sticker Caption），AI 可在回复中通过 `[sticker:名称]` 自然穿插表情包。

### 5. QQ 机器人无缝桥接（OneBot v11）
- 内置 OneBot v11 协议接入服务，可将桌面端配置好的人格、长期记忆、表情包与语音回复能力直接延伸至 QQ 私聊与群聊。

### 6. 本地多账号与完全数据隔离
- **多账号独立空间**：支持本地注册、登录、记住登录状态、修改密码、账号切换与密码校验注销；每个账号拥有独立 UUID 目录，会话、记忆、日记、角色、壁纸、表情包及 API 配置完全隔离。
- **密码与会话安全**：采用 `scrypt` 随机盐值哈希与 `timingSafeEqual` 校验密码，支持连续输错锁定；记住登录令牌经系统级 `safeStorage`（Windows DPAPI）加密存储。
- **零隐私登录页**：登录与注册界面不展示已有账号列表、不自动填写历史用户名，首次启动即引导创建个人本地账号。

---

## 📦 下载与安装

### 方式一：GitHub Releases（推荐）

前往 [**Releases 页面**](https://github.com/kali2026-art/Qiyu/releases) 下载最新版本：

| 文件名 | 说明 |
| --- | --- |
| `Qiyu-<version>-x64-setup.exe` | **Windows x64 安装包**（支持自定义安装目录与自动创建桌面快捷方式） |
| `Qiyu-<version>-x64.zip` | **Windows x64 免安装便携包**（完整解压后双击 `AI Chat.exe` 即可运行） |
| `SHA256SUMS.txt` | 发布产物 SHA-256 完整性校验清单 |

> **提示**：当前安装包未配置商业 Windows 代码签名证书，首次启动若遇到 SmartScreen 提示「Windows 已保护你的电脑」，点击 **更多信息 → 仍要运行** 即可。

### 方式二：GitHub Packages

本项目同步发布构建包至 [GitHub Packages](https://github.com/kali2026-art/Qiyu/packages)（`@kali2026-art/qiyu`）：

```bash
npm install @kali2026-art/qiyu --registry=https://npm.pkg.github.com
```

---

## 🚀 本地开发与构建

### 环境要求
- **操作系统**：Windows 10 / 11（x64）
- **Node.js**：v20 或 v22 LTS

### 常用命令

```powershell
# 1. 安装依赖
npm ci

# 2. 启动开发模式（支持主进程/预加载/渲染进程热重载）
npm run dev

# 3. 运行 TypeScript 双工程类型检查
npm run typecheck

# 4. 运行单元与组件测试（Vitest + Testing Library）
npm test

# 5. 运行 Electron 端到端测试（Playwright）
npm run build
npx playwright test

# 6. 构建 Windows 安装包与便携压缩包（输出至 dist/）
npm run build:win

# 7. 整理标准发布目录与生成 SHA256 校验清单（输出至 dist/release/）
npm run release:prepare
```

详细的 CI 构建与标签发布流程可参阅 [`docs/build-and-upload.md`](./docs/build-and-upload.md)。

---

## 🛡️ 架构与隐私安全

栖语采用严格的三层进程隔离架构（`src/main` / `src/preload` / `src/renderer`）：

```text
Renderer (React 18 + Zustand + Tailwind CSS + Canvas 3D Graph)
   ↕  contextBridge 类型化白名单 IPC（nodeIntegration: false, sandbox: true）
Preload (零文件系统/网络直连暴露)
   ↕
Main Process (Electron 33 + Node)
   ├── AuthStore / SessionManager 本地 scrypt 认证、多账号隔离与运行时会话切换
   ├── ChatService / TurnService    SSE 流式请求、每会话独立并发控制与中断
   ├── MemoryStore / Extractor      双层长期记忆读写、抽取合并、3D 图谱聚合与 Markdown 归档
   ├── DiaryService                 按人格自动沉淀与补写每日日记
   ├── ImageService                 OpenAI / SD WebUI / ComfyUI 生图适配与本地落盘
   ├── VoiceService                 MiMo TTS 语音合成与 LRU 音频缓存清理
   ├── StickerService / Captioner   本地表情包管理与视觉模型自动打标
   ├── WallpaperService             内置意境壁纸与自定义高清壁纸转码管理
   ├── QqService                    OneBot v11 协议鉴权（timingSafeEqual）与会话并发限流
   └── ConfigStore                  基于系统级 safeStorage (DPAPI) 加密存储所有 API Key
```

- **密钥零明文落盘**：所有 API Key 均通过操作系统级 `safeStorage` 加密后存入本地 `config.json`，渲染进程仅接收脱敏掩码视图。
- **渲染端零外网直连**：生产环境 CSP 严格限制 `connect-src 'none'`，所有模型与生图请求统一由主进程发起，彻底规避密钥泄露与跨域限制。
- **安全媒体协议**：本地图片、壁纸、表情包与语音通过只读自定义协议 `media://` 映射，内置严格路径归一化校验，拒绝任何目录穿越访问。

---

## 📄 开源协议

本项目基于 [MIT License](./LICENSE) 开源。Copyright © 2026 [kali2026-art](https://github.com/kali2026-art).
