<div align="center">

# Harmony Studio

**A dedicated tool for harmonic analysis video production — exporting top-tier, platform-ready videos directly.**

Import audio and PDF sheet music, arrange chords, keys, score cues, and multi-row commentary on a DAW-grade timeline — then render 1080p / 4K 60fps publication-ready harmony analysis videos in one click. *(Currently supports macOS; Apple Silicon recommended.)*

**English** · [简体中文](README.zh-CN.md)

[![macOS Apple Silicon](https://img.shields.io/badge/macOS-Apple%20Silicon-111111?logo=apple&logoColor=white)](https://github.com)
[![Tauri 2](https://img.shields.io/badge/Tauri-2.0-24C8D8?logo=tauri&logoColor=white)](https://v2.tauri.app)
[![React 18](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)](https://react.dev)
[![Remotion](https://img.shields.io/badge/Remotion-Video%20Engine-0B84F3)](https://www.remotion.dev)

<br />

![Harmony Studio Demo](docs/demo.gif)

*Exported directly from Harmony Studio in **Board · Paginated** style — vector grand staff, functional harmony cards, synced multi-line commentary, and real-time audio spectrum.*

</div>

---

## Why Harmony Studio?

Producing a high-quality harmonic analysis video (the kind popular on YouTube and Bilibili) is traditionally grueling: transcribing in a DAW, slicing score images by hand, and manually keyframing hundreds of chord labels and captions in Premiere, After Effects, or PowerPoint — **often 6 to 10 hours for a single 3-minute track**.

**Harmony Studio collapses that entire pipeline into one purpose-built workstation:**

- **DAW-Grade Multi-Lane Timeline**: Bar ruler, key regions, song sections, audio waveform, chord cards, Roman numerals, score-row cues, and independent auto-stacking commentary lanes — all pixel-aligned to the beat grid.
- **Fast Keyboard & Mouse Workflow**: Global `Space` play/pause (Logic Pro–style focus), `1–7` diatonic chord entry, `⌘ + drag` local beat stretching, `⌥ + drag` snap-free fine-tuning, and built-in Salamander Grand Piano auditioning.
- **Publication-Ready Video Engine**: Ships with **Board · Paginated** (default) and **Glass · Scrolling** themes, lossless vector PDF score rendering, automatic Roman numeral & functional color coding, collision-free annotation layout, and near real-time 1080p / 4K 60fps MP4 export accelerated by Apple Silicon VideoToolbox.

---

## Key Features

| Module | Highlights |
| :--- | :--- |
| **Smart Beat Grid** | Powered by [Beat This](https://github.com/CPJKU/beat_this) (with Apple Silicon MPS acceleration) for automatic beat & downbeat detection; supports local stretch / ripple / shift for rubato tracks and mid-song meter changes |
| **Music Theory Engine** | Automatic major/minor Roman numerals, harmonic function colors (Tonic / Subdominant / Dominant / Secondary / Borrowed / Chromatic), figured & slash bass inversions, plus rich modern chord parsing (`maj7sus2`, `add2/4/6/9/11/13`, `(no3)`/`(no5)`, `m(maj7)`, `dim(maj7)`, `m6/9`) |
| **Vector PDF Score Sync** | Automatically extracts score systems from PDF sheets with globally locked scale and brace alignment; pure vector white-paper knockout for dark themes so 4K exports stay razor-sharp |
| **Independent Commentary Lanes** | Decoupled from chords — double-click or drag to create, drag edges to span multiple bars, automatic multi-row stacking on overlap, `Enter` to confirm & `Shift + Enter` for newlines |
| **Hardware-Accelerated Export** | Native macOS Save dialog exporting H.264 High + AAC 320kbps MP4; supports clip range export, 1080p / 4K, 30 / 60 fps, reaching near 1:1 real-time render speed on Apple M3 Pro |

---

## Quick Start

### Prerequisites
- **macOS (Apple Silicon recommended)**
- Node.js 22+ & `pnpm`
- Python 3.11+ (`uv`) & `ffmpeg`
- Rust (`rustup`) & Xcode Command Line Tools

### Install & Run

```bash
# 1. Clone the repository
git clone https://github.com/natsunoshion/harmony-studio.git
cd harmony-studio

# 2. Install Node & workspace dependencies
pnpm install

# 3. Install Python analyzer dependencies
uv sync --project services/analyzer --python 3.11

# 4. Launch the desktop app (starts Vite, FastAPI analyzer, Remotion renderer, and Tauri window)
pnpm dev
```

> For browser-only UI development: run `pnpm dev:web` and open `http://127.0.0.1:1420`.

---

## Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Space` | Global Play / Pause (works seamlessly across Edit & Video modes) |
| `1–7` / `⌥ + 1–7` / `⇧ + 1–7` | Insert diatonic triad / 7th chord / secondary dominant in current key |
| `A` | Audition selected chord on piano (or start entering an A chord when none selected) |
| `⌘ + Drag` | Drag the nearest bar / beat line to align the grid with audio |
| `⌥ + Drag` | Bypass snap for fine-grained score cue, section, or commentary timing |
| `Double-click empty lane` | Create a new section, chord, or standalone commentary clip |
| `⌘Z` / `⌘⇧Z` | Undo / Redo |
| `?` | Open full shortcut reference |

---

## Architecture

```text
harmony-studio/
├── apps/desktop/        # Tauri 2 + React 18 + Tailwind + HeroUI desktop workstation
├── packages/core/       # Pure TypeScript harmony analysis, chord parser, beat editing & Zod schemas
├── packages/ui/         # Shared UI primitives (ChordSymbol, RomanNumeral, PianoKeys, vector ScoreRow)
├── packages/video/      # Remotion video compositions (Board paginated / Glass scrolling / spectrum)
├── services/analyzer/   # Python FastAPI service for beat tracking, spectrum analysis & PDF score slicing
└── services/renderer/   # Local Remotion + Apple VideoToolbox hardware-accelerated MP4 render service
```

---

## Verification

```bash
pnpm typecheck    # Workspace-wide TypeScript check
pnpm test         # Run 48 core music-theory & video-layout unit tests (Vitest)
pnpm build        # Production desktop build
```

---

## Acknowledgments

[Tauri 2](https://v2.tauri.app) · [Remotion](https://www.remotion.dev) · [Tonal](https://github.com/tonaljs/tonal) · [Beat This](https://github.com/CPJKU/beat_this) · [Salamander Grand Piano](apps/desktop/public/samples/salamander/LICENSE.txt)
