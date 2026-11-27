# 任务：实现 Mac 桌面应用「Harmony Studio」——歌曲和声分析 + 自动生成和声分析视频

你是一名资深全栈工程师。请严格按照本文档实现一个可在 macOS（Apple Silicon）上运行的桌面应用。本文档中的**视觉与交互规范是硬性要求**，请不要自行发挥添加装饰（不要加渐变背景、玻璃拟态、emoji、多余阴影、彩色图标）。如有规范未覆盖的细节，选择最克制、最接近 Logic Pro / Linear 风格的做法。

代码注释使用英文，只在关键或难以理解的地方写一句。

---

## 0. 产品概述

用户导入一首歌 → 程序自动生成「节拍网格 + 和弦草稿 + 调性」→ 用户在编辑器中高效修正和弦 → 程序自动推导功能和声（级数、副属、借用）→ 实时预览并导出带原曲音频的和声分析视频（16:9 / 9:16 / 1:1）。

核心理念：**自动识别只是草稿，编辑器的手动修正体验才是产品核心。**

---

## 1. 技术栈（固定，不要替换）

| 部分 | 技术 |
|---|---|
| 桌面壳 | Tauri 2（macOS，`titleBarStyle: "Overlay"`，隐藏标题，红绿灯按钮内嵌） |
| 前端 | React 18 + TypeScript + Vite + Tailwind CSS + Radix UI primitives（可用 shadcn/ui 但必须改成本文的 design tokens） |
| 状态 | zustand（+ immer），撤销/重做用 zundo 或自研 command stack |
| 乐理 | `tonal`（@tonaljs）：和弦解析、组成音、级数。**所有乐理推导放在前端 TS 中**，编辑后即时更新，不经过后端 |
| 音频播放 | Web Audio API；变速不变调优先用 `HTMLAudioElement.preservesPitch`（需在 WKWebView 中验证），不可用时回退到 Tone.js `GrainPlayer` |
| 和弦试听 | Tone.js `Sampler` + 本地打包的 Salamander 钢琴采样（离线可用） |
| 分析后端 | Python 3.11 + FastAPI，作为本地服务（开发阶段手动/脚本启动，后续做 Tauri sidecar）。用 `uv` 管理环境 |
| 分轨 | Demucs（htdemucs），在 Apple Silicon 上用 `mps` 设备，失败回退 cpu |
| 节拍 | `beat_this`（首选）或 madmom，输出 beats + downbeats |
| 和弦识别 | 定义 `ChordRecognizer` 接口，首个实现用 Chordino（`chord-extractor` 包），预留 BTC 模型实现 |
| 调性 | essentia `KeyExtractor` 或 librosa + Krumhansl 模板 |
| 视频 | Remotion：视频组件放在独立 package，**编辑器里的 `@remotion/player` 预览和最终导出共用同一套组件**；导出由本地 Node 进程调用 `@remotion/renderer` |
| 字体 | 全部本地打包：Inter（UI）、Source Serif 4（级数/和弦符号展示）、JetBrains Mono（时间码、数字） |

目录结构（monorepo，pnpm workspaces）：

```
harmony-studio/
  apps/desktop/          # Tauri + React editor
  packages/core/         # types, music theory (tonal), project schema, zod validation
  packages/video/        # Remotion compositions, shared with editor preview
  packages/ui/           # design tokens, ChordSymbol, RomanNumeral, PianoKeys, etc.
  services/analyzer/     # Python FastAPI
  services/renderer/     # Node script wrapping @remotion/renderer
```

现阶段面向个人使用，允许依赖本机安装的 Node 和 Python（通过 `pnpm dev` 一键启动全部服务）。打包分发放到最后。

---

## 2. 数据模型（packages/core）

项目存储在 `~/Music/HarmonyStudio/<project-id>/`：

```
project.json      # 唯一真相来源
audio/original.*  # 原始音频（复制进来）
stems/*.wav       # Demucs 输出
cache/peaks.json  # 多分辨率波形峰值
cache/chroma.json # 12 x N chroma，用于辅助显示
cache/energy.json # 每帧（60fps）的低频与整体能量包络，0–1 归一化，驱动视频中的呼吸动效
```

```ts
type Project = {
  id: string;
  version: 1;
  meta: { title: string; artist?: string; durationSec: number; audioFile: string };
  grid: {
    beats: number[];            // seconds
    downbeats: number[];        // seconds, subset of beats
    beatsPerBar: number;        // default 4
    bpm: number;                // display only
  };
  keyRegions: KeyRegion[];      // supports modulation; at least one
  sections: Section[];
  chords: ChordEvent[];         // sorted, non-overlapping
  annotations: Annotation[];    // auto-generated then user-editable, rendered in video
  videoSettings: VideoSettings; // all options in section 4.7
};

type Annotation = {
  id: string;
  kind: "secondary" | "borrowed" | "cadence" | "modulation" | "progression" | "special" | "custom";
  start: number; end: number;
  text: string;                 // supports inline roman numerals like "{V7/V}"
  targetChordId?: string;       // arrow target for secondary dominants
  chordIds?: string[];          // bracket span for named progressions
  source: "auto" | "manual";
  hidden?: boolean;             // user can hide auto annotations without deleting
};

type KeyRegion = { id: string; start: number; tonic: string; mode: "major" | "minor" };
type Section = { id: string; start: number; end: number; label: string }; // "Intro" | "Verse" | "Pre-Chorus" | "Chorus" | "Bridge" | "Outro" | custom
type ChordEvent = {
  id: string;
  start: number; end: number;   // seconds, always snapped to beat grid unless user disables snap
  symbol: string;               // canonical, e.g. "Am7", "G/B", "Bb7(#11)", "N" for no chord
  source: "auto" | "manual";
  confidence?: number;          // only for auto
  analysisOverride?: Partial<HarmonicAnalysis>; // manual override always wins
};
type HarmonicAnalysis = {
  roman: string;                // "vi7", "V7/V", "♭VII", "iv"
  func: "T" | "S" | "D" | "secondary" | "borrowed" | "chromatic" | "none";
  notes: string[];              // chord tones, pitch classes
};
```

所有 JSON 读写都用 zod 校验。每次编辑自动保存（防抖 500ms），保留撤销历史（内存中即可）。

---

## 3. 功能和声推导规则（packages/core/analysis.ts）

纯函数：`analyze(chord, keyRegion) => HarmonicAnalysis`。按顺序匹配：

1. `N` → `func: "none"`。
2. 调内和弦（根音和性质都属于该调式；小调同时接受和声小调的 V、V7、vii°）→ 级数 + 功能：
   - 大调：I/iii/vi → T，ii/IV → S，V/vii° → D
   - 小调：i/♭III/♭VI → T（♭VI 可视为 S，取 S），iv/ii° → S，V/♭VII/vii° → D
3. 副属和弦：大三或属七和弦，根音在某个调内和弦（不含 vii°，大调中不含 I）根音上方纯五度，且自身不是调内和弦 → `V/x` 或 `V7/x`，`func: "secondary"`。同理识别 `vii°/x`、`vii°7/x`。
4. 借用和弦（大调中借自同主音小调：♭III、iv、♭VI、♭VII、ii°、iiø7、v；小调中借自大调：IV、I（皮卡第）等）→ `func: "borrowed"`。
5. 其他：`♭II`（拿波里）、三全音替代 `subV/x` 尽力识别，否则给出相对于主音的级数，`func: "chromatic"`。

级数书写：大写 = 大三，小写 = 小三，`°` = 减，`ø` = 半减，`+` = 增；七和弦等数字作上标；转位用 figured bass（`⁶`、`⁶₄`、`⁶₅`、`⁴₃`、`⁴₂`）或斜线写法，在设置里切换，默认用 figured bass。升降号用真正的 Unicode `♭` `♯`，不要用 `b` `#` 展示。

必须写单元测试（vitest），至少覆盖：C 大调 I–vi–IV–V、`D7` 在 C 大调 → `V7/V`、`Fm` 在 C 大调 → `iv borrowed`、`Bb` 在 C 大调 → `♭VII borrowed`、A 小调中的 `E7` → `V7`、转位 `G/B` → `V⁶`。

---

## 4. 视觉设计规范（最重要）

### 4.1 风格基调

专业音频工具的深色界面：安静、精确、信息密度高但不拥挤。参考 Logic Pro 的时间线 + Linear 的克制排版。**颜色只用于传达信息（和声功能、播放头、选中态）**，界面框架本身几乎是无彩色的。

### 4.2 Design Tokens（写成 CSS variables + Tailwind theme）

```css
--bg-0: #0B0C0E;      /* app background */
--bg-1: #121317;      /* panels */
--bg-2: #1A1C21;      /* raised: inputs, hovered rows, lane backgrounds */
--bg-3: #23262D;      /* pressed / active controls */
--border: #262830;    /* 1px hairlines only */
--border-strong: #343741;
--text-1: #E8E9ED;    /* primary */
--text-2: #9A9CA5;    /* secondary */
--text-3: #5E616B;    /* tertiary, disabled, grid labels */
--accent: #8EA2FF;    /* focus ring, selection outline, primary button */
--playhead: #F5F5F7;

/* harmonic function colors — the ONLY saturated colors in the UI */
--fn-T: #4FC1B0;          /* tonic: teal */
--fn-S: #E6B450;          /* subdominant: amber */
--fn-D: #F07A5F;          /* dominant: coral */
--fn-secondary: #E27AC9;  /* secondary dominant: pink */
--fn-borrowed: #9B8CFF;   /* borrowed: violet */
--fn-chromatic: #8A8F98;  /* other: gray */
```

功能色的使用方式：和弦块用该色 **14% 不透明度填充 + 左侧 2px 实色竖条 + 文字用 `--text-1`**；选中时边框变为 1px `--accent`。不要整块用实色填充。

圆角：控件 6px，面板 10px，和弦块 4px。间距基于 4px 网格。阴影：只有浮层（菜单、popover、对话框）使用 `0 8px 24px rgba(0,0,0,.45)` 加 1px `--border-strong`。

字号：UI 正文 13px / 行高 18px；次要 12px；面板标题 11px 大写 + 0.06em 字间距 + `--text-3`；时间码与 BPM 用 JetBrains Mono 12px，并开启 `font-variant-numeric: tabular-nums`。

动效：交互反馈 120ms `ease-out`；面板展开 200ms；**播放头和时间线滚动绝不使用缓动，必须与音频时钟严格同步**。

### 4.3 和弦符号排版组件 `<ChordSymbol symbol="Bbmaj7/D" size="md|lg|xl" />`

这是整个产品的视觉标志，在编辑器和视频中都要用，必须做好：
- 根音：正常大小，字重 600。
- 根音的升降号：字号 70%，上移 0.35em，紧贴根音（负字间距）。
- 性质 `m` / `dim` / `aug` / `sus`：与根音同一基线，字号 85%，字重 500。
- 延伸音和变化音（`maj7` `7` `9` `(♯11)` `add9`）：上标，字号 58%，上移 0.55em，字重 500。`maj7` 可显示为 `△7`，在设置中切换，默认 `maj7`。
- 斜线低音：`/` 用 `--text-2`，低音字号 75%。
- 编辑器中用 Inter，视频中用 Source Serif 4 或 Inter（由视频主题决定）。

`<RomanNumeral value="V7/V" />`：用 Source Serif 4，figured bass 数字上下堆叠（上标 + 下标），副属的 `/V` 字号 80%。

### 4.4 窗口布局（编辑器主界面）

```
┌──────────────────────────────────────────────────────────────────────┐
│ ●●●  TopBar (52px, draggable)                                        │
│      [← Library]  Song Title · Artist      ⏮ ▶ ⏭  00:45.20  92 BPM  │
│                                            Key: C major  ×1.0  🔁   │
├───────────────────────────────────────────────────────┬──────────────┤
│ Overview minimap (28px): whole song, chord colors, viewport box     │
├───────────────────────────────────────────────────────┤  Inspector   │
│ Ruler (24px): bar numbers, beat ticks                  │  (300px)     │
│ Sections lane (24px): Verse | Chorus ...               │              │
│ Waveform (96px)                                        │  selected    │
│ Chord lane (48px)  [Am7][  D7  ][ G ][ C ] ...         │  chord edit  │
│ Roman lane (28px)   vi7   V7/V    V    I               │  + piano     │
│ Chroma lane (72px, collapsible, off by default)        │  + analysis  │
├───────────────────────────────────────────────────────┴──────────────┤
│ StatusBar (24px): snap: Beat · zoom · auto-saved · analysis status   │
└──────────────────────────────────────────────────────────────────────┘
```

右上角用分段控件在 **Edit / Video** 两个模式间切换。Video 模式下，时间线区域缩成一行 overview，主区域换成视频预览（见 4.7）。

细节：
- TopBar 左侧要给红绿灯按钮留出 78px 空白；整条可拖动窗口（`data-tauri-drag-region`），按钮除外。
- 传输控件居中；时间码用等宽字体；变速显示为 `×0.75` 这种格式，点击后弹出 0.5 / 0.75 / 1.0 选项。
- 各轨道左侧有 72px 的轨道头（Lane header），显示轨道名（11px 大写 `--text-3`）；Chord 轨道头里有一个「试听叠加」开关图标。
- 小节线：`--border-strong` 1px 贯穿所有轨道；拍线：`--border` 1px，只在 ruler 和 chord lane 中显示；缩小到拍线间距 < 6px 时隐藏拍线。
- 播放头：1px `--playhead`，顶部 ruler 中有 7px 宽的倒三角；贯穿所有轨道。
- 波形：使用 `--text-3` 单色，播放头左侧已播放部分用 `--text-2`。可在轨道头切换显示「原曲 / 伴奏（去人声）/ 贝斯」。
- 低置信度（< 0.5）的 auto 和弦：块边框用 1px 虚线，右上角显示一个小圆点，引导用户检查。
- Overview minimap：整首歌的和弦色块条带 + 半透明白色视口框，可拖动。

### 4.5 Inspector（右侧面板，选中和弦时显示）

从上到下：
1. 大号 `<ChordSymbol size="xl">` 居中，下方是 `<RomanNumeral>` + 功能色小标签（如 `Secondary dominant`）。
2. 和弦输入框：文本输入，带自动补全（输入 `am7` 会规范化为 `Am7`）；非法输入框变红并给出提示。
3. 结构化选择器（与文本输入双向同步）：Root（12 个按钮，3×4 网格）、Quality（maj, m, 7, maj7, m7, dim, ø7, dim7, aug, sus2, sus4）、Extensions（多选 chip：9, 11, 13, ♭9, ♯9, ♯11, ♭13, add9）、Bass（下拉，默认「同根音」）。
4. 迷你钢琴（2 个八度，按组成音高亮，用功能色；低音键颜色更深）；点击可试听。
5. 分析区：自动推导的结果，带一个「手动覆盖」开关，打开后可编辑 roman / func。
6. 时间信息：开始/结束（小节.拍 格式，如 `17.3`），来源（Auto 92% / Manual）。

没有选中时显示当前调性区域和段落信息，以及快捷键速查卡片。

### 4.6 交互与快捷键（必须全部实现）

| 按键 | 行为 |
|---|---|
| Space | 播放/暂停 |
| ← / → | 选中上/下一个和弦；无选中时播放头按拍移动 |
| Shift + ← / → | 按小节移动 |
| Enter | 编辑选中的和弦（聚焦 Inspector 输入框）；在空白处则在播放头位置新建 |
| 直接在时间线上输入字母 A–G | 在播放头/选区位置弹出内联输入框，预填该字母（最快的录入方式） |
| 1–7 | 在当前位置插入当前调的第 N 级调内三和弦 |
| Option + 1–7 | 插入调内七和弦 |
| Shift + 1–7 | 插入该级的副属和弦（Shift+5 = V/V） |
| Tab | 确认当前输入并移到下一拍/下一小节（根据 snap 设置）继续输入 |
| Delete | 删除和弦（相邻和弦不自动填充） |
| ⌘C / ⌘V | 复制/粘贴和弦序列，粘贴时以播放头所在的拍为起点，保持相对的拍位置 |
| ⌘D | 将选中的序列复制到其后紧邻的位置 |
| L | 将选区设为循环区间并开关循环 |
| [ / ] | 变速 0.5 / 0.75 / 1.0 循环切换 |
| A | 试听选中的和弦（钢琴） |
| Shift + A | 开关「试听叠加」：播放时在每个和弦起点自动弹奏该和弦，与原曲叠加 |
| S | 切换 snap：Bar / Beat / ½ Beat / Off |
| ⌘ + 滚轮 / 触控板捏合 | 以鼠标位置为锚点缩放 |
| ⌘Z / ⌘⇧Z | 撤销 / 重做 |
| ? | 快捷键面板 |

鼠标：
- 单击选中和弦，Shift 加选，在空白处拖动框选。
- 拖动和弦块左右边缘调整边界，吸附到网格；相邻两块共享边界时同时调整（类似剪辑软件的 roll edit）。
- 在 ruler 上拖动设置循环区间；双击 ruler 跳转播放头。
- 在 sections lane 上拖动创建段落，双击重命名，标签提供下拉预设。
- 右键菜单：编辑、删除、在此处拆分、合并到下一个、标记为已确认（`source` 改为 manual）、在此处设置转调。

跟随模式：播放时默认翻页式跟随（播放头到达视口 85% 位置时翻页），可切换为居中跟随。用户手动滚动后暂停跟随，再按播放时恢复。

### 4.7 Video 模式（编辑器内）

布局：左边是大预览（`@remotion/player`，保持比例，外框为 `--bg-0`），右边 320px 设置面板，分组如下：
- **画幅**：16:9（1920×1080，B 站主推）/ 9:16（1080×1920，竖屏）/ 1:1。
- **主题**：`Midnight`（默认）/ `Paper`，详见 4.8.2。
- **结构**：片头（开关 + 时长 3–6s + 模式：「叠加在前奏上」或「前置静音片头」）、片尾（开关 + 时长）、段落转场卡（开关）。
- **讲解层**：自动注释（开关 + 密度：少 / 标准 / 多）、进行命名（开关）、标签语言（中文 / English / 双语）。
- **显示元素**：级数、钢琴、五度圈、声部连接线、拍点、进度条、水印。
- **创作者信息**：UP 主名称、水印位置、片尾文案。
- **技术参数**：帧率（60 默认 / 30）、分辨率（1080p / 4K）、视觉提前量（-2 到 +2 帧，默认 -1 帧，即画面比声音早 1 帧，主观感受上最同步）、预览质量（草稿 / 完整；草稿模式关闭颗粒、模糊和光场，保证预览流畅）。
- **导出**：视频、B 站封面、简介文本（见 4.8.9），可勾选一起导出；进度条 + 剩余时间 → 「在 Finder 中显示」。

编辑器的 Edit 模式中新增一条 **Annotations 轨道**（位于 Roman lane 下方，24px）：显示自动生成的注释与进行命名标记，可删除、编辑文字、拖动位置、手动新建。视频只渲染这条轨道上的内容，用户对讲解内容拥有完全控制权。

### 4.8 视频画面设计（packages/video）

目标：**达到可以直接投稿 B 站音乐知识区的成片质量**。质感来源于排版、节奏与克制的动效，而不是特效堆叠。参考气质：Apple 发布会的信息图动效、优秀乐理讲解频道的画面、电影片头字幕。

#### 4.8.1 动效总原则（硬性）

1. **一切动效服务于音乐节奏**：主要动效发生在和弦切换、小节线、段落切换这三类时刻；其他时间画面处于「呼吸」状态，而不是完全静止。
2. **同一时刻最多 3 个元素在做显著运动**（时间线的持续滚动不计入）。
3. 禁止：故障风（glitch）、彩虹色、粒子、镜头光晕、3D 翻转、超过 4% 的弹跳过冲、闪白、预设转场（擦除、百叶窗等）、emoji。
4. 所有动画只依赖 `frame` 和项目数据，用纯函数计算（禁止用 `useState` 累积状态），保证任意一帧单独渲染都得到相同结果。
5. 缓动 token 写在 `packages/video/motion.ts`，全局统一使用：
   - `easeOutExpo = cubic-bezier(0.16, 1, 0.3, 1)`：入场
   - `easeInCubic = cubic-bezier(0.32, 0, 0.67, 0)`：出场
   - `easeInOutQuart = cubic-bezier(0.76, 0, 0.24, 1)`：位移、镜头
   - `springSoft = { damping: 26, stiffness: 180, mass: 1 }`：数值跟随（五度圈指针、颜色）
   - 下文所有时长都按 **60fps 的帧数** 表示，30fps 时自动减半。

#### 4.8.2 视觉主题

**Midnight**（电影感深色，默认）
- 底色 `#08090C`。
- **氛围光场**：2 个超大的模糊色块（直径为画面宽度的 70%，`blur(160px)`，不透明度 10–14%），颜色分别取当前和弦与下一个和弦的功能色；位置用 simplex noise 以 20 秒为周期缓慢漂移；功能变化时颜色用 60 帧交叉过渡。这是画面中唯一的渐变，要极其克制：第一眼几乎察觉不到，但关掉之后画面会明显变得廉价。
- **胶片颗粒**：预渲染 8 张 512×512 的噪点 PNG，平铺并每 2 帧轮换一张，`mix-blend-mode: overlay`，不透明度 4%。
- **暗角**：径向渐变，边缘压暗 28%。
- 主文字 `#EDEEF2`，次要文字 `rgba(237,238,242,0.55)`，细线 `rgba(255,255,255,0.08)`。

**Paper**（杂志 / 乐理教材风格的浅色）
- 底色 `#F3EFE6`，叠加纸纹（预渲染纹理，multiply，不透明度 35%）；不使用光场，颗粒不透明度降为 2%。
- 墨色 `#1B1A17`；功能色改为低饱和的墨水色：T `#2E8C80`，S `#B5862A`，D `#C4553D`，secondary `#B34E98`，borrowed `#6A5BD1`。
- 全部文字使用衬线字体，细线用 `rgba(27,26,23,0.15)`。

#### 4.8.3 字体

全部打包在 `packages/video/fonts`，通过 `@remotion/fonts` 加载，渲染前等待加载完成。
- 和弦符号：Midnight 用 **Inter Display SemiBold**（字间距 -0.03em）；Paper 用 **Source Serif 4 Display Semibold**。
- 级数：Source Serif 4（两种主题都用，带 figured bass 上下标）。
- 中文：标题与段落名用 **思源宋体 Source Han Serif SC**（Medium / Bold），说明文字用 **MiSans**（Regular / Medium）。
- 数字与时间：JetBrains Mono，等宽数字。
- 中文与英文、数字混排时自动加 1/4 em 间距。

#### 4.8.4 16:9 主画面布局（以 1920×1080 为基准，其他尺寸等比缩放）

安全区：四周留 96px 边距。B 站播放器的进度条和控件会遮挡画面底部约 8%，所以底部 90px 内只放整曲进度细线，不放信息。

```
┌──────────────────────────────────────────────────────────────────┐
│  晴天 · 周杰伦                                  副歌  ·  G 大调  │  ← 顶栏 28px，次要色
│                                                                  │
│                 Em⁷                ┌──────────────┐              │  ← 当前和弦 260px
│                 vi⁷                │ 五度圈 300px │              │     级数 84px，功能色
│              ─────────  时值条      └──────────────┘              │
│              主功能 · Tonic                                       │  ← 功能名 26px
│                                                                  │
│          [ 钢琴 C3–B4 两个八度，宽 1100px，高 150px ]            │
│                                                                  │
│   ░░ │ Em7  │ C    │ D7/F# │ G    │ Em7 ...                 ░░   │  ← 时间线 132px，左右边缘淡出
│   ░░ │ vi7  │ IV   │ V⁶₅   │ I    │ vi7                     ░░   │     播放头固定在 32% 宽度处
│              └──── 王道进行 IV–V–iii–vi ────┘                    │  ← 进行命名括号
│ ──────────────────────────────────────────────────── 整曲进度 2px │
└──────────────────────────────────────────────────────────────────┘
```

当前和弦区与五度圈作为一组在水平方向居中，两者之间留 160px。

#### 4.8.5 核心元素与动效细节

**A. 当前和弦（画面主角）**
- 入场（共 18 帧）：和弦符号放在 `overflow: hidden` 的遮罩容器里，从下方 45% 处上移到位，同时 `blur(10px)→0`、`opacity 0→1`，使用 `easeOutExpo`。根音、性质、上标、斜线低音四个部分依次错开 2 帧。
- 旧和弦出场（10 帧）：上移 30%、blur 0→8px、淡出，使用 `easeInCubic`，和新和弦的入场重叠进行。
- 如果下一个和弦与当前和弦完全相同，不播放切换动画，只让时值条重新开始。
- 级数比和弦晚 4 帧入场，动画相同但位移更小（20%）；颜色以 `springSoft` 过渡到新的功能色。
- **时值条**：级数下方一条 2px 细线，在当前和弦的时长内从左到右线性填满，颜色为功能色 70%，底轨为白色 8%。观众能直接看到这个和弦还剩多久。
- 功能名（如「主功能 · Tonic」）：12 帧淡入，文字跟随语言设置。
- 呼吸：和弦持续期间，整组元素随低频能量包络做 `scale 1.000–1.012` 的微动（数据来自第 6 节的 `energy.json`），幅度不得超过这个范围。

**B. 钢琴**
- 造型：白键 `#E9E9EC`（Paper 中为 `#FBF8F1`），从上到下带 3% 明度的竖向渐变，键与键之间留 2px 缝隙，底部圆角 4px；黑键 `#15161A`，顶部带 1px 高光；整个键盘下方有一道柔和投影（`0 30px 60px rgba(0,0,0,.35)`）。
- 按下的键：填充功能色（白键 85% 不透明度，黑键 100%），下移 2px，顶部加一道同色柔光（`box-shadow: 0 0 24px`，功能色 50%）。低音键颜色再加深 15%，下方显示小字 `Bass`。
- 可选在键的底部显示音程标签（R、3、♭3、5、♭7…），18px。
- **声部连接（重点亮点）**：和弦切换时，计算从上一个和弦到下一个和弦的最近声部连接（各声部移动距离之和最小的匹配）：
  - 共同音：键保持按下、不重新触发，只把颜色过渡到新的功能色。
  - 移动的声部：在旧键和新键之间画一条弧线（SVG，1.5px，功能色 60%），用 `stroke-dashoffset` 在 14 帧内画出，再用 20 帧淡出；旧键在 8 帧内弹起，新键在第 6 帧按下。
  - 观众能直接「看见」声部如何平滑进行，这是它和普通和弦视频拉开差距的关键。

**C. 五度圈**
- 12 个调名排成一圈：外圈是大调（24px），内圈是关系小调（18px，次要色）；圆环为 1px 细线。
- 当前调的调内区域（以主音为中心、向两侧各延伸一格的 3 个扇形，含内圈的关系小调）用功能色 T 的 8% 填充。
- 当前和弦根音处有一个 14px 实心圆点（功能色），外加一圈 28px、20% 不透明度的光晕；切换时圆点沿圆周最短弧线移动（`springSoft`），后面拖一条 8 帧长、逐渐淡出的弧形拖尾。
- 副属和弦：额外从圆点画一支细箭头，指向它在五度圈上的解决目标，12 帧画出。
- **转调时刻（高光时刻）**：整个五度圈用 90 帧 `easeInOutQuart` 旋转，让新主音转到正上方，调内区域扇形随之移动；同时弹出注释「转调 → D 大调」。

**D. 滚动时间线**
- 和弦块：高 84px，圆角 8px，块之间留 4px；块宽严格按时值比例；上排是和弦符号（34px），下排是级数（26px）。
- 状态：已播放的块不透明度 30%；当前块用功能色 18% 填充、1px 功能色 60% 描边、顶部一条 2px 功能色实线；未播放的块不透明度 65%，无填充。
- 小节刻度：块上方 6px 处画细刻度，每 4 小节标一个小节号（JetBrains Mono 14px，次要色）。
- 段落起点：时间线上方显示小标签（如「副歌」），并从这里向下画一条竖向细线。
- 左右两侧各 160px 做透明度渐变遮罩。
- 播放头：2px 竖线（主文字色 80%），上下两端各一个 6px 圆点。

**E. 拍点与进度**
- 当前和弦区下方（或顶栏右侧）显示 `beatsPerBar` 个小圆点；当前拍的圆点变亮，并做 `scale 1→1.25→1` 的脉冲（共 12 帧）；每小节第一拍的脉冲更强。
- 画面最底部是一条 2px 的整曲进度线，按段落分段，段与段之间留 4px 间隙。

**F. 镜头**
- 整个画面（颗粒层和暗角除外）在每个段落内做极慢的推近：`scale 1.000→1.025`，线性，持续整个段落；进入新段落时用 40 帧 `easeInOutQuart` 回到 1.000。这会带来电影摄影机的质感，但观众不会意识到镜头在动。

#### 4.8.6 叙事结构：片头、段落转场、注释、片尾

**片头**（默认 4 秒）
1. 0–20 帧：从黑场开始，颗粒和光场逐渐出现。
2. 歌名（思源宋体 Bold 120px）逐字入场：每个字从 `blur(12px)`、`translateY(24px)`、`opacity 0` 到位，字与字之间错开 3 帧，使用 `easeOutExpo`。
3. 歌名入场 10 帧后，艺人名（36px，次要色）淡入。
4. 接着是一行元信息 `G 大调 · 76 BPM · 4/4`，各项依次错开 4 帧淡入。
5. 如果歌曲有一个出现次数最多的核心进行，再显示一行「核心进行」：4 个功能色小块，块内是级数，依次入场（每块错开 5 帧）。
6. 最后 30 帧：标题区上移并淡出；调性标签以共享元素过渡（插值位置和字号）飞到主画面顶栏右侧；主画面元素按「时间线 → 钢琴 → 和弦区」的顺序错开 6 帧入场。
- 「叠加在前奏上」模式：片头与歌曲前奏同时进行，前奏比片头短时自动截短片头。「前置静音片头」模式：音频在片头结束后才开始。

**段落转场卡**（每次进入新段落时触发，持续 72 帧）
- 主画面元素在 20 帧内降到 35% 亮度。
- 画面左侧三分之一处，段落中文名（思源宋体 96px）与英文名（Inter 22px，字间距从 0.4em 收紧到 0.12em）入场；一条 1px 横线从左向右划过（24 帧，`easeInOutQuart`）。
- 如果这一段是前面某个段落的重复（如第二次副歌）：和弦进行完全相同时，副标题写「与第一次副歌相同」；有差异时写「与第一次副歌相比：第 4 小节有变化」。
- 转场卡与新段落第一个和弦的入场同时发生、位置互不重叠（转场卡在和弦区左侧），不能遮挡和弦。
- 相邻两个段落间隔小于 6 秒时跳过转场卡，只更新顶栏。

**自动注释**（讲解层，内容价值的核心）

根据和声分析结果自动生成以下注释（逻辑写在 `packages/core/annotations.ts`，用户可在 Annotations 轨道中编辑）：

| 类型 | 触发条件 | 显示示例 |
|---|---|---|
| 副属和弦 | `func === "secondary"` | 「副属和弦 V⁷/V → 解决到 V」，并画一支从当前和弦指向时间线上目标和弦的箭头 |
| 借用和弦 | `func === "borrowed"` | 「借用和弦 ♭VII · 借自 G 小调」 |
| 终止式 | 段落结尾出现 V–I、IV–I、V–vi 等 | 「正格终止」「变格终止」「阻碍终止」 |
| 转调 | 进入新的 keyRegion | 「转调 → D 大调（上行大二度）」 |
| 进行命名 | 识别到下方列出的进行 | 时间线下方的括号 + 名称 |
| 特殊和弦 | 拿波里、三全音替代、减七和弦等 | 「三全音替代 subV⁷/I」 |

需要识别的命名进行（按级数序列匹配，允许循环起点不同，允许带七和弦等扩展音）：
- 王道进行（4536）IV–V–iii–vi
- 卡农进行 I–V–vi–iii–IV–I–IV–V
- 小室进行 vi–IV–V–I
- 1645 进行 I–vi–IV–V
- 2516 进行 ii–V–I–vi，以及爵士的 ii–V–I
- Just the Two of Us 进行 IVmaj7–III7–vi7–v7–I7（尽力识别）

注释卡样式：圆角 10px，背景为底色叠加白色 4%，1px 边框（功能色 40%），左侧 3px 功能色竖条；正文用 MiSans Medium 28px，其中的级数用 `<RomanNumeral>` 组件渲染。位置在当前和弦区右下方或时间线上方，不遮挡和弦与钢琴。入场为 `translateY(16px)` + 淡入（16 帧），至少显示 2.5 秒。同一时间最多 1 张，两张之间至少间隔 4 秒；冲突时按优先级保留：转调 > 副属 > 借用 > 终止式 > 特殊和弦。密度为「少」时只显示转调、副属和进行命名。

进行命名括号：在时间线下方用 1px 线画一个圆角括号，覆盖该进行的所有和弦块，从中间向两侧用 `stroke-dashoffset` 展开（20 帧），中间写名称（MiSans 22px）；括号随时间线一起滚动。

**片尾**（默认 6 秒，音频在最后 2 秒淡出）
1. 主画面元素依次淡出。
2. 显示「和声地图」：整首歌按段落分行，每行是该段落的和弦块（只有功能色块，块内是级数，块宽与时值成比例），逐行绘入（每行错开 8 帧）。这是一张适合截图传播的图。
3. 下方显示统计，例如 `共 14 种和弦 · 3 次副属和弦 · 2 次借用 · 1 次转调`。
4. 最后是创作者署名与自定义片尾文案（例如「喜欢的话请一键三连」），文字简洁，不加图标动画。

#### 4.8.7 9:16 与 1:1

- **9:16**：顶部 12% 只放歌名（竖屏平台的顶部 UI 会遮挡这一块）；当前和弦区居中偏上（和弦 300px）；钢琴横跨全宽（960px）；五度圈缩小到 240px，放在钢琴下方；底部用竖向列表代替横向时间线，显示当前和弦和接下来的 3 个，当前和弦在最上方，随时间向上滚动；注释卡放在和弦区与钢琴之间。
- **1:1**：和弦区居中，下方是钢琴和横向时间线，不显示五度圈；注释卡放在时间线上方。
- 片头、片尾、转场卡在每种画幅中都要单独排版，不能直接缩放。

#### 4.8.8 渲染与输出

- 默认 1920×1080 @ 60fps；可选 3840×2160（上传 4K 后，B 站给 1080p 观众的播放画质也会更好）。
- 编码：H.264 High Profile，`yuv420p`，CRF 16，`-movflags +faststart`；音频 AAC 320kbps / 48kHz。
- 帧对齐：和弦显示的起始帧 = `round((start + offset) * fps)`，其中 offset 就是「视觉提前量」；时间线的位置用精确的浮点时间计算，不按帧取整。
- 性能：模糊和光场放在单独的背景层；颗粒用预渲染贴图；不要在每帧都变化的元素上长期挂 `filter: blur`，入场动画结束后要移除 blur。可以用 Remotion 的 `concurrency` 参数多线程渲染。

#### 4.8.9 投稿配套物料（随视频一键导出）

- **B 站封面**：1920×1200（16:10），另外导出一张 4:3 的裁切版本。排版：左侧是歌名（思源宋体 Bold）和艺人名；右侧是 3–4 个核心进行的功能色块，块内为大号级数；背景用 Midnight 主题的光场；右下角是小号的「和声分析」字样。所有元素都要落在 4:3 裁切的安全区之内。
- **简介文本**（`.txt`）：章节时间戳（如 `00:00 片头`、`00:04 前奏`、`00:36 主歌`，可直接粘贴到 B 站简介中生成章节）、调性与 BPM、出现的命名进行列表，以及所有注释的时间点汇总。

---

## 5. 其他界面

### 5.1 Library（首页）

- 顶部：标题「Harmony Studio」（20px，600）+ 右侧「导入音频」按钮。
- 空状态：页面中央一个虚线边框的拖放区（480×240，圆角 12px，`--border-strong` 虚线），文字「拖入音频文件开始分析」以及支持的格式 `mp3 · wav · flac · m4a`；拖入时边框变为 `--accent`，背景变为 accent 4% 透明度。
- 有项目时：列表视图（不要卡片墙），每行 56px：缩略和弦色带（整首歌的功能色条，200×6px，这是唯一的视觉装饰）、标题/艺人、调性、时长、修改时间。悬停时行背景变为 `--bg-2`。

### 5.2 分析进度

导入后进入编辑器，波形先出现；时间线上方显示一个紧凑的步骤条：`分轨 → 节拍 → 和弦 → 调性`，当前步骤显示 spinner 和百分比，完成的步骤打勾。每一步完成后对应的数据立即出现在时间线上（渐进式呈现），用户可以随时开始编辑。后端通过 SSE 或 WebSocket 推送进度。

如果用户选择「跳过自动分析」，只跑节拍检测，和弦全部手动录入。

---

## 6. Python 分析服务（services/analyzer）

接口：
- `POST /projects/{id}/analyze` body `{ steps: ["separate","beats","chords","key"] }` → 启动任务
- `GET /projects/{id}/events`（SSE）→ `{ step, progress, status, partialResult? }`
- `POST /projects/{id}/peaks` → 生成多分辨率波形峰值（原曲和各 stem）
- `POST /projects/{id}/chroma`
- `POST /projects/{id}/energy` → 计算低频（< 150Hz）和全频段的 RMS 包络，重采样到 60fps，做平滑（attack 10ms / release 250ms）并归一化到 0–1

要点：
- 和弦识别优先使用「伴奏（去人声）」音轨；识别结果按拍子对齐：在每拍内对帧级标签做多数投票，再合并相邻的相同和弦，最短时长 1 拍。
- 输出的 symbol 统一规范化为 tonal 能解析的格式；无法映射的标为 `N`。
- 每一步的结果缓存到 `cache/`，已完成的步骤不重复计算。
- 写一个 `scripts/eval.py`，可用带标注的数据（如 Isophonics Beatles `.lab` 文件）计算 majmin 与 sevenths 准确率，便于以后替换模型时比较效果。

---

## 7. 性能要求

- 时间线用分层 Canvas 绘制（静态层：网格、波形；内容层：和弦块；顶层：播放头），播放头通过 `requestAnimationFrame` 读取 `AudioContext.currentTime` 更新，**不触发 React 重渲染**。
- 5 分钟的歌曲在最大缩放下滚动保持 60fps。
- 波形峰值按缩放级别选择分辨率。
- 编辑后功能分析在 16ms 内完成（纯 TS 计算，按 key region 做 memo）。

---

## 8. 里程碑与验收标准（按顺序完成，每个里程碑结束时停下来汇报，并附上截图）

**M1 — 基础骨架与纯手动流程**
- Tauri 窗口、design tokens、字体、Library、导入音频、波形、播放、变速、循环。
- 节拍检测（仅这一项后端分析）+ 网格显示。
- 和弦录入：字母直接输入、1–7 快捷插入、Tab 连续录入、拖动边界、复制粘贴、撤销。
- `<ChordSymbol>` 与 `<RomanNumeral>` 组件 + 功能推导 + 单元测试。
- 验收：不使用鼠标，只用键盘，能在 5 分钟内录完一首 4 和弦流行歌的副歌。

**M2a — 视频主画面**
- 先只做 16:9 Midnight 主题：当前和弦、钢琴（含声部连接）、五度圈、时间线、拍点、光场、颗粒、暗角、镜头推近。Player 实时预览，导出 1080p60 MP4。
- 实现 `energy` 接口；`energy.json` 不存在时关闭呼吸动效，不报错。
- 先用 Remotion Studio 单独调动效，每个元素做一个独立的 composition，方便逐个打磨。
- 验收：和弦变化与音频的偏差 ≤ 1 帧（用节拍器音频加标注测试）；提交 5 张关键帧截图（和弦切换中间帧、副属和弦、转调、段落开始、普通播放状态），以及一段 20 秒的导出片段。

**M2b — 叙事层与全部画幅**
- 片头、段落转场卡、自动注释与 Annotations 轨道、进行命名括号、片尾和声地图。
- Paper 主题、9:16、1:1，各自独立排版。
- B 站封面与简介文本导出。
- 验收：用一首完整的流行歌导出成片，对照 9.2 的视频自检清单逐项确认。

**M3 — 自动分析**
- Demucs、和弦识别、调性、渐进式呈现、低置信度标记、试听叠加、chroma 轨道。

**M4 — 打磨与打包**
- 转调区域编辑、段落编辑完善、Python/Node 打包为 sidecar、`.dmg` 打包、性能优化。

---

## 9. 自检清单（每个里程碑都要过一遍）

### 9.1 编辑器 UI

- [ ] 界面除功能色、accent、播放头外没有其他彩色。
- [ ] 所有分隔线都是 1px，没有双重边框（相邻面板只保留一条）。
- [ ] 数字都用等宽数字，播放时时间码不抖动。
- [ ] 升降号显示为 ♭ ♯，上标位置正确，`Bbmaj7/D` 渲染美观。
- [ ] 所有可交互元素都有 hover、active、focus-visible 状态（focus 使用 2px `--accent` 外环，偏移 1px）。
- [ ] 空状态、加载状态、错误状态都有设计，不出现空白区域。
- [ ] 窗口缩到 1100×700 时布局不崩：Inspector 可折叠，时间线优先保留空间。
- [ ] 没有使用浏览器默认滚动条（使用细滚动条，6px，`--border-strong`，悬停时变亮）。
- [ ] 文字不使用纯白 `#FFF`，背景不使用纯黑 `#000`。

### 9.2 视频成片

- [ ] 把任意一帧截图单独拿出来看，都像一张排版完成的海报：对齐、留白、层级都清楚，没有元素贴边或挤在一起。
- [ ] 静音观看时，仅凭画面就能看出每个和弦的出现时刻和节拍。
- [ ] 和弦切换的那一帧没有闪烁、跳动，也没有新旧两个和弦同时完全可见的情况。
- [ ] 中文字体没有回退成系统默认字体（检查片头、转场卡、注释卡）。
- [ ] 注释卡不遮挡和弦、钢琴和时间线当前块；画面底部 90px 内除进度线外没有信息。
- [ ] 关闭光场与颗粒时画面依然成立；开启后几乎察觉不到，但质感明显提升。
- [ ] 同一时刻显著运动的元素不超过 3 个。
- [ ] 长时间持续的和弦（超过 2 小节）期间，画面仍在「呼吸」，没有完全冻结的感觉。
- [ ] Paper 主题下所有功能色与底色的对比度 ≥ 3:1，文字对比度 ≥ 4.5:1。
- [ ] 1080p 导出后在 B 站网页播放器的全屏和小窗下，和弦符号的上标依然清晰可读。
