# PromptForge

**100% Free, Open-Source (MIT), System-Wide AI Prompt Enhancer for Windows** — built specifically for AI coding workflows (**Claude Code**, **Antigravity**, **Cursor**, **VS Code**, terminals) and everyday writing.

No subscription. No account required. No paywall. Free forever.

## Features

- **System-Wide Hotkeys**
  - `Ctrl + Shift + U` — Open the floating **Quick Enhance Panel** over any app
  - `Ctrl + Shift + E` — **Enhance Selected Text** in place with a word-level **Diff Popover** (`Enter` to replace directly in your editor/terminal, `Esc` to dismiss)
- **Built for AI Coding (Claude Code & Antigravity)**
  - Auto-detects the active window and switches to the **Claude Code** profile in terminals, **Antigravity** in Antigravity, and **Code (General)** in VS Code / Cursor
  - Includes 11 built-in profiles (**Claude Code**, **Antigravity**, **Code (General)**, **Bug Fix / Debug**, **Plan / Architect**, **Grammar**, **Concise**, **Professional**, **Email**, **Summarize**, **Explain**) plus unlimited custom profiles
- **100% Free Forever AI Backends**
  - **Ollama (Local & Offline)** — Auto-detects installed local models (`http://127.0.0.1:11434`), zero API key needed
  - **Google Gemini (Free Tier)** — `gemini-2.5-flash` via Google AI Studio
  - **Groq (Free Tier)** — Ultra-fast `openai/gpt-oss-120b` (just paste your free API key, auto-discovers fallback models if Groq updates its catalog)
  - **OpenRouter (Free Models)** — `:free` models at `$0`
  - **Custom OpenAI-Compatible** — LM Studio, vLLM, DeepSeek, etc.
  - **Instant Offline Formatter** — Works out of the box with zero setup before you configure an AI provider
- **Modern UI + System Tray**
  - Dark obsidian glassmorphism + Light mode toggle
  - Clicking the desktop/Start Menu icon or system tray icon always opens the window cleanly
  - Local-only history & API key storage (`%APPDATA%\PromptForge`)

## Download (Windows Installer)

Download the latest **`PromptForge-Setup-1.0.11.exe`** from the [GitHub Releases](https://github.com/hreyner7-collab/PromptForge/releases) page and run it. Future updates can be installed directly from **Settings → Check for Updates**.

## Build from Source

```bash
npm install
npm test
npm run dist:win
```

The Windows `.exe` installer will be generated in `release/PromptForge-Setup-1.0.0.exe`.

## License

[MIT](./LICENSE) — free forever.
