<div align="center">

<img src="docs/logo.svg" width="96" height="96" alt="0 - Halo logo" />

<h1>0 - Halo</h1>

<p><strong>A lightweight Figma-style desktop canvas where multiple AIs collaborate together, wired and local-first.</strong></p>

<p>
  <img src="https://img.shields.io/badge/Tauri-v2-24C8DB?style=flat-square&logo=tauri&logoColor=white" alt="Tauri v2" />
  <img src="https://img.shields.io/badge/Rust-native-DEA584?style=flat-square&logo=rust&logoColor=111827" alt="Rust" />
  <img src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=111827" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-5.8-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/SQLite-bundled-003B57?style=flat-square&logo=sqlite&logoColor=white" alt="SQLite" />
  <img src="https://img.shields.io/badge/Platform-Windows%20x64-0078D6?style=flat-square&logo=windows&logoColor=white" alt="Windows x64" />
  <img src="https://img.shields.io/badge/RAM-~21%20MB-10B981?style=flat-square" alt="~21 MB RAM" />
  <img src="https://img.shields.io/badge/Installer-3.8%20MB-6366F1?style=flat-square" alt="3.8 MB Installer" />
</p>

<p>
  <a href="#highlights">Highlights</a> ·
  <a href="#screenshots">Screenshots</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#supported-ais">Supported AIs</a> ·
  <a href="#quick-start">Quick Start</a> ·
  <a href="#shortcuts">Shortcuts</a>
</p>

<br />

<img src="docs/preview-home.png" alt="0 - Halo welcome screen with animated WebGL frosted orb and glowing prompt composer" width="920" />

</div>

---

## Highlights

Instead of juggling five browser tabs and terminal windows, **0 - Halo** puts every AI you use on one fast, native Windows canvas. Connect them with live wires, let a Lead AI split up the work, or run side-by-side chats in the same space.

| Feature | What it gives you |
| :--- | :--- |
| **Lightweight Native Footprint** | Built with **Tauri v2 + Rust + WebView2**. Uses around **21 MB of RAM** at idle with a **3.8 MB** Windows installer. |
| **Dynamic Resizable Windows** | Starts clean with one Lead AI window. Resize any window from any corner, switch its AI from the header dropdown, and set **Effort** (`Low` / `Med` / `High` / `Max`) per window. |
| **Together & Separate Modes** | Open as many manual windows as you want from the bottom dock (even multiple windows of the same AI). Toggle each window between **Together** (wired to the team & shared Output) and **Separate** (independent side chat with a dashed border). |
| **Auto Wire & Manual Wire** | In **Auto** mode, the Lead AI reuses open **Together** windows or automatically spawns new worker windows when delegating subtasks. In **Manual** mode, drag wires between any 4 ports yourself. |
| **Fiber-Optic Gradient Wires** | Curved source-to-target color gradients, soft under-glow, moving light pulses (faster while running), directional target arrows, and clean hover pills (`Team` / `Output` with quick remove). |
| **Built-In Output Viewer** | Formatted Markdown answers with code block **Copy** buttons, sandboxed **Play Preview** iframe for HTML/UI/SVG demos, real **Git Changes** tab, and step-by-step **Handoff Trace**. |
| **Aion Memory Bridge** | Pulls matching context from your local **Aion Memory** vault when **Aion** is toggled on, and saves finished team outputs back with one click via **Save to Aion**. |
| **Smooth Motion & Themes** | Two-pass WebGL frosted-glass 3-ring hero orb, orbiting warm/cool prompt glow, sliding sidebar drawer, spring pop-ins, **System / Dark / Light** themes, and a full **Reduce motion** switch. |

---

## Screenshots

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/preview-canvas.png" alt="0 - Halo canvas with Lead Claude and Codex wired Together via gradient fiber-optic wire" />
      <br />
      <sub><strong>Together Mode & Gradient Wires</strong> — Lead Claude wired directly to Codex with live glow, Effort bars, bottom dock, and collapsible MiniMap.</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/preview-separate.png" alt="0 - Halo canvas showing wired Together pair alongside an unwired Separate Gemini window" />
      <br />
      <sub><strong>Together + Separate Side-by-Side</strong> — Run a wired team pair alongside an independent dashed <em>Separate</em> chat on the same canvas.</sub>
    </td>
  </tr>
  <tr>
    <td colspan="2" align="center">
      <img src="docs/preview-settings.png" alt="0 - Halo Appearance settings screen with System, Dark, and Light preview cards" width="760" />
      <br />
      <sub><strong>Organized Settings</strong> — System, Dark, and Light theme previews, grid styles, MiniMap, Reduce motion, Models & Effort, auto-detected Plugins, MCP servers, and Skills.</sub>
    </td>
  </tr>
</table>

---

## Architecture

```mermaid
flowchart LR
  UI["React 19 + React Flow Canvas\n(Windows · Wires · MiniMap · WebGL Orb)"]
  Store["Zustand Store\n(Together/Separate · Auto/Manual Routing)"]
  Core["Tauri v2 Rust Core\n(runner.rs · storage.rs · extensions.rs · aion.rs)"]
  CLI["Local AI CLIs\n(claude · codex · gemini · agy · ollama)"]
  API["Direct APIs\n(OpenAI · Anthropic · Gemini · OpenAI-Compat)"]
  App["App / Web Handoff\n(ChatGPT · Claude · Gemini Apps)"]
  Aion["Aion Memory Vault\n(Shared Markdown Notes)"]
  DB[("Bundled SQLite\n%LOCALAPPDATA%\\0 - Halo\\ohalo.db")]
  Out["Output Viewer\n(Markdown · Play Preview · Git Changes · Trace)"]

  UI <--> Store
  Store <-->|"IPC + 50ms stream batches"| Core
  Core --> CLI
  Core --> API
  Core --> App
  Core <--> Aion
  Core <--> DB
  CLI --> Out
  API --> Out
  App --> Out
```

- **Streaming & Cancellation**: CLI runs emit batched `50ms` `"ai-stream"` events, run with `CREATE_NO_WINDOW` on Windows, and support instant cancellation per window.
- **Parallel project drafts** run up to two independent workers in separate copies. The lead reviews the results in order. Turn this off in Settings to queue project work. Shared Antigravity quotas still apply.
- **Secret-Safe Discovery**: Local extension scanning discovers skills, plugins, and MCP server **names** without reading or exposing API keys or secrets.

---

## Supported AIs

| AI / Integration | Mode | Notes |
| :--- | :--- | :--- |
| **Claude Code** | Local CLI / API | Runs `claude` locally or uses your Anthropic API key. |
| **Codex** | Local CLI / API | Runs `codex` locally (non-interactive workspace mode) or uses OpenAI API. |
| **Antigravity (`agy`)** | Local CLI | Runs `agy.exe --print` directly on Windows. |
| **Gemini** | API / App / CLI | Use a Gemini API key in **Settings**, Gemini App handoff, or local CLI where supported. |
| **ChatGPT / Claude / Gemini Apps** | App / Web Handoff | Copies your prompt, opens the app or site, and lets you paste the reply right back into the wire. |
| **Ollama & Custom AIs** | CLI / OpenAI-Compat API / Web | Add any local model, endpoint, CLI tool, or web app from the **`+`** button in the bottom dock. |
| **Aion Memory** | Local Python Bridge | Queries and saves shared Obsidian Markdown memories when **Aion** is enabled. |

---

## Quick Start

### Prerequisites

- **Windows 10/11 (x64)** with **WebView2** (built into modern Windows)
- **Node.js 20+** and `npm`
- **Rust** (`rustup`) + **Visual Studio Build Tools** (Desktop development with C++)

### Clone & Run

```powershell
git clone https://github.com/miccyyxxmhrga01/0-halo.git
cd 0-halo
npm install
npm run tauri dev
```

### Run Checks & Tests

```powershell
npm run typecheck
npm test
npm run build
cd src-tauri; cargo test
```

### Build the Windows Installer

```powershell
npm run tauri build
```

Build outputs:
- Portable executable: `src-tauri/target/release/o_halo.exe`
- NSIS Windows installer: `src-tauri/target/release/bundle/nsis/0 - Halo_1.0.0_x64-setup.exe`

---

## Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Ctrl+B` | Slide sidebar open or closed |
| `Ctrl+N` | Start a new chat |
| `Ctrl+,` | Open or close Settings |
| `Esc` | Close Settings |
| `Enter` / `Ctrl+Enter` | Send prompt (configurable in **Settings -> General**) |

---

## Work on a local project

1. Select **Project** on the canvas or **Projects → +** in the sidebar. Browse or enter an existing path, or choose **New folder** and give it a parent and a name. Git is optional.
2. Inspect the file list before choosing **Allow copy access this session**. Use a trusted folder. A different project opens a separate room. Reopen a conversation in the sidebar to resume its history. Access must be granted again after restart.
3. Ask a built-in CLI to inspect the project, propose a change and run a specific local test. For example, ask it to fix a calculation and run `node --test`. Only installed tools and the copied files are available for the project workflow. API-only connections cannot run the local test suite.
4. Review the proposed text changes. **Apply file** writes that file only. **Discard** leaves it untouched. An externally changed file requires a fresh proposal. Review before quitting because pending patches are held in memory. There is no automatic commit, push or deletion.

The copy is limited to 3,000 UTF-8 files, 512 KiB each and 24 MiB total. Hidden files, ignore rules, links, common credential patterns, dependency trees and generated folders are filtered. Choose a smaller subfolder for large repositories. Test scripts can execute code. Filtering is best effort and private copies do not provide OS-level isolation. Provider-specific sandbox behavior varies. Avoid sensitive projects and review provider permissions. CLI prompts, copied source and test output may reach the configured model service. Automatic Aion lookup is disabled for project prompts.

Independent team workers submit proposals for the lead. Large worker diffs can be abbreviated. The lead reconciles the edits in its own copy. Only the final proposal can be applied. Use **Skip** to omit a worker. If a lead fails after all workers reply, keep the original request intact and select **Retry review** with the same or another lead.

## Project Structure

```text
0-halo/
├── docs/                           # README logo SVG & interface screenshots
├── src/
│   ├── App.tsx                     # Root workspace, shortcuts & stream wiring
│   ├── index.css                   # Theme tokens, glow & GPU animation system
│   ├── components/
│   │   ├── AILogo.tsx              # Crisp SVG brand icons for each AI
│   │   ├── AddAIModal.tsx          # Add any CLI, API/Ollama, or Web/App AI
│   │   ├── GlowField.tsx           # Orbiting warm/cool prompt border glow
│   │   ├── HaloOrb.tsx             # Hero WebGL orb + lightweight SVG emblem
│   │   ├── haloOrbShader.ts        # Two-pass WebGL1 frosted-glass 3-ring shader
│   │   ├── HomeWelcome.tsx         # Staggered greeting & quick-start composer
│   │   ├── OutputModal.tsx         # Answer, Play Preview, Git Changes & Trace
│   │   ├── SettingsModal.tsx       # Grouped full-window Settings
│   │   ├── Sidebar.tsx             # Sliding Projects & Recents drawer
│   │   └── canvas/
│   │       ├── AINode.tsx          # Resizable AI window (Together/Separate + Effort)
│   │       ├── CanvasAIDock.tsx    # Bottom dock (New window, mode toggle, AI icons)
│   │       ├── CanvasMiniMap.tsx   # Zoom controls & collapsible MiniMap
│   │       ├── CanvasWorkspace.tsx # React Flow canvas & top floating HUD
│   │       ├── OutputNode.tsx      # Inline Output & playable preview card
│   │       └── WireEdge.tsx        # Gradient fiber-optic wire & hover pill
│   ├── lib/
│   │   ├── markdownBlocks.ts       # Markdown block parser for Output copy blocks
│   │   ├── orchestratorUtils.ts    # Delegation parser & Aion context formatter
│   │   └── tauriBridge.ts          # Typed IPC bridge to Rust commands
│   ├── store/
│   │   └── useHaloStore.ts         # Zustand state, multi-window & wire engine
│   └── types/
│       └── halo.ts                 # Shared TypeScript interfaces
└── src-tauri/
    └── src/
        ├── aion.rs                 # Local Aion Memory vault query/capture bridge
        ├── extensions.rs           # Secret-safe skill, plugin & MCP discovery
        ├── lib.rs                  # Tauri app setup & command registration
        ├── main.rs                 # Desktop binary entrypoint
        ├── runner.rs               # Streaming CLI, HTTP API & Git status runner
        └── storage.rs              # Bundled SQLite persistence layer
```

---

## Local-First & Privacy

- **Zero telemetry** — 0 - Halo runs completely on your machine.
- **Local persistence** — Conversations, window layouts, sizes, wires, and outputs are stored in `%LOCALAPPDATA%\0 - Halo\ohalo.db` (SQLite with WAL mode).
- **Direct connections** — Prompts go only to the CLIs, API endpoints, or apps you choose to use.

---

<div align="center">

Built by **Mic Dahryl A. Caybin** · <a href="https://github.com/miccyyxxmhrga01/0-halo">github.com/miccyyxxmhrga01/0-halo</a>

</div>
