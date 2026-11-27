<div align="center">

# Harmony Studio

**专为和声分析视频创作打造的工作站——一键直接导出平台级高水准分析视频。**

导入音频与 PDF 乐谱，像用 DAW 一样编排和弦、调性、乐谱翻行与独立解说轨道——一键渲染 1080p / 4K 60fps 出版级和声分析视频。*（目前仅支持 macOS，推荐 Apple Silicon。）*

[English](README.md) · **简体中文**

[![macOS Apple Silicon](https://img.shields.io/badge/macOS-Apple%20Silicon-111111?logo=apple&logoColor=white)](https://github.com)
[![Tauri 2](https://img.shields.io/badge/Tauri-2.0-24C8D8?logo=tauri&logoColor=white)](https://v2.tauri.app)
[![React 18](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)](https://react.dev)
[![Remotion](https://img.shields.io/badge/Remotion-Video%20Engine-0B84F3)](https://www.remotion.dev)

<br />

![Harmony Studio Demo](docs/demo.gif)

*由 Harmony Studio 直接导出的「板书 · 分页讲解」和声分析样片（矢量乐谱 + 功能和声色块 + 分页同步解说 + 实时频谱）*

</div>

---

## 为什么做 Harmony Studio？

做一集高质量的和声分析视频（B 站 / YouTube 常见风格），传统流程极其痛苦：
要在 DAW 里扒谱对齐拍子、在制谱软件里切谱行、再把几十张图片与上百条字幕拖进 PR / AE / PPT 里逐帧手动卡点——**一首 3 分钟的曲子动辄剪辑 6～10 小时**。

**Harmony Studio 把整套流程压缩进一个顺手的工作站：**

- **所见即所得的多轨和声时间轴**：小节标尺、调性区域、段落标记、音频波形、和弦卡片、罗马数字级数、谱行翻页、独立多行解说轨道全部像素级对齐。
- **DAW 级纯键盘与鼠标手感**：`Space` 全局播停（对齐 Logic Pro 焦点习惯）、数字键 `1–7` 秒录级数和弦、`⌘ + 拖动` 局部伸缩拍线、`⌥ + 拖动` 自由微调边界、内置 Salamander 钢琴采样实时试听。
- **出版级和声视频引擎**：内置 **板书 · 分页讲解**（默认）与 **玻璃 · 滚动轨道** 两套主题，支持无损矢量 PDF 乐谱自动去白底反色、自动功能配色与级数推导、多行防碰撞批注排版，以及基于 Apple Silicon VideoToolbox 的近实时 1080p / 4K 60fps MP4 导出。

---

## 核心特性

| 模块 | 能力亮点 |
| :--- | :--- |
| **智能拍点与网格** | 集成 [Beat This](https://github.com/CPJKU/beat_this)（优先 Apple Silicon MPS 加速）自动提取小节线与拍点；支持变速曲目局部伸缩（Stretch / Ripple / Shift）与多拍号切换 |
| **专业乐理引擎** | 自动推导大/小调罗马数字级数、功能和声色标（主 / 下属 / 属 / 副属 / 借用 / 变化）、数字低音转位（Figured Bass / Slash Bass）；完整支持 `maj7sus2`、`add2/4/6/9/11/13`、`(no3)` / `(no5)`、`m(maj7)`、`dim(maj7)`、`m6/9` 等高频现代和声记法 |
| **矢量 PDF 乐谱同步** | 导入 PDF 乐谱自动分页提取谱行，全局锁死大括号对齐比例；暗色主题下纯矢量去白底反色，4K 放大依旧锐利 |
| **独立多行解说轨道** | 与和弦解耦，支持双击新建、拖拽平移/拉边调时长、重叠自动换行分轨；`Enter` 确认、`Shift + Enter` 换行 |
| **一键硬件加速导出** | 原生 Finder 保存框直接导出 H.264 High + AAC 320kbps MP4；支持片段导出、1080p / 4K、30 / 60 fps，在 M3 Pro 上可达近 1:1 实时导出速度 |

---

## 快速开始

### 环境要求
- **macOS (Apple Silicon 推荐)**
- Node.js 22+、`pnpm`
- Python 3.11+（`uv`）、`ffmpeg`
- Rust 工具链（`rustup`）与 Xcode Command Line Tools

### 安装与运行

```bash
# 1. 克隆仓库
git clone https://github.com/natsunoshion/harmony-studio.git
cd harmony-studio

# 2. 安装前端与 Node 依赖
pnpm install

# 3. 安装 Python 音频/乐谱分析服务依赖
uv sync --project services/analyzer --python 3.11

# 4. 一键启动桌面端（同时拉起 Vite、FastAPI 分析服务、Remotion 渲染服务与 Tauri 窗口）
pnpm dev
```

> 仅在浏览器中调试前端：`pnpm dev:web` 后访问 `http://127.0.0.1:1420`。

---

## 常用快捷键

| 快捷键 | 功能 |
| :--- | :--- |
| `Space` | 全局播放 / 暂停（Edit 与 Video 模式通用） |
| `1–7` / `⌥ + 1–7` / `⇧ + 1–7` | 按当前调性快速录入三和弦 / 七和弦 / 副属和弦 |
| `A` | 试听当前选中和弦（未选中时输入 A 和弦） |
| `⌘ + 拖动` | 直接拖动最近的小节线 / 拍线对齐音频 |
| `⌥ + 拖动` | 临时取消吸附，自由微调谱行 / 段落 / 解说边界 |
| `双击轨道空白处` | 快速新建段落 / 和弦 / 独立解说 |
| `⌘Z` / `⌘⇧Z` | 撤销 / 重做 |
| `?` | 查看完整快捷键面板 |

---

## 项目结构

```text
harmony-studio/
├── apps/desktop/        # Tauri 2 + React 18 + Tailwind + HeroUI 桌面工作站
├── packages/core/       # 纯 TypeScript 乐理分析、和弦解析、网格编辑与 Zod Schema
├── packages/ui/         # 共享组件（ChordSymbol、RomanNumeral、PianoKeys、矢量 ScoreRow）
├── packages/video/      # Remotion 视频合成引擎（板书分页讲解 / 玻璃滚动轨道 / 频谱）
├── services/analyzer/   # Python FastAPI 音频节拍检测、频谱分析与 PDF 乐谱切分服务
└── services/renderer/   # 本地 Remotion + Apple VideoToolbox 高速渲染导出服务
```

---

## 验证与测试

```bash
pnpm typecheck    # 全仓库 TypeScript 类型检查
pnpm test         # 运行 48 项核心乐理与视频排版单元测试（Vitest）
pnpm build        # 构建桌面端生产包
```

---

## 致谢

[Tauri 2](https://v2.tauri.app) · [Remotion](https://www.remotion.dev) · [Tonal](https://github.com/tonaljs/tonal) · [Beat This](https://github.com/CPJKU/beat_this) · [Salamander Grand Piano](apps/desktop/public/samples/salamander/LICENSE.txt)
