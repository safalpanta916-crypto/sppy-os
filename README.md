# SPPY-OS — Personal Command Environment

**SPPY-OS — Designed and developed by Safal Panta. Founder of SPPyntex.**

SPPY-OS is a personal cyberdeck command environment uniting voice-controlled operations (JARVIS), configurable server-side command interpretation, real system telemetry, personal operational modes, cybersecurity diagnostics, and a localhost-only macOS Local Companion for approved application launching and browser workflows.

---

## Architecture Overview

1. **SPPY-OS Web Interface (`src/`)**
   - Built with React, TypeScript, Vite, Tailwind CSS, and Lucide icons.
   - Communicates exclusively with `/api/*` on the backend server (never embeds private API keys in browser bundles).
   - Uses Web Speech API (`SpeechRecognition` + `speechSynthesis`) and Web Audio API (`AnalyserNode`) for voice control and live waveform rendering.
2. **SPPY-OS Backend (`server.ts`, `server/`)**
   - Express server on port `3000` with strict CORS, security headers, sliding-window rate limiting, SSRF-safe DNS/TLS/IP diagnostics, and configurable Intelligence Core provider abstraction (`server/intelligence.ts`).
3. **macOS Local Companion (`companion/server.mjs`)**
   - Separate lightweight Node.js service bound strictly to `127.0.0.1:4848`.
   - Authenticates requests with a Bearer pairing token kept strictly in session memory.
   - Uses `execFile` against a strict macOS application allowlist (`Visual Studio Code`, `Terminal`, `Finder`, `Safari`, `Google Chrome`, `Arc`, `Notes`) and optional Playwright browser automation for YouTube search & playback.
   - Never exposes an unrestricted shell execution endpoint.

---

## Environment Variables

Copy `.env.example` to `.env` (never commit `.env`):

| Variable | Purpose |
| :--- | :--- |
| `GEMINI_API_KEY` | Primary server-side Intelligence Core key |
| `AI_PROVIDER` | Configurable provider identifier (default: `gemini`) |
| `AI_API_KEY` | Optional override key for configured provider |
| `AI_MODEL` | Model identifier (default: `gemini-4-hydrogen`) |
| `APP_URL` | Hosted production URL for strict CORS allowlisting |
| `PORT` | HTTP server port (default: `3000`) |
| `LOCAL_AGENT_SECRET` | Optional fixed Bearer secret for the Local Companion |

---

## Local Development

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

### Starting the macOS Local Companion

Make sure your local SPPY-OS directory (for example `~/Projects/SPPY`) includes the `companion/` folder from this repository, then run in a separate Mac Terminal:

```bash
cd companion && npm install && npm start
```

Optional extras:
- Set `LOCAL_AGENT_SECRET` (at least 16 characters) in `.env` or `companion/.env` to use a fixed Bearer pairing secret instead of the auto-generated `companion/.companion-token`.
- Run `cd companion && npx playwright install chromium` to enable automated YouTube video playback in Playwright.

Copy the **Pairing Token** printed in the companion terminal and paste it inside **SPPY-OS → Local Companion**.

---

## Production Build & Deployment

Build the production frontend bundle:

```bash
npm run build
npm start
```

### Deployment Notes (Vercel & Cloud Hosts)

- **Vercel Deployment**: SPPY-OS includes `vercel.json` and a unified serverless API handler (`api/index.ts` → `server/app.ts`) so `/api/*` routes (including `/api/command/interpret`, `/api/health`, `/api/system/metrics`, `/api/config/api-names`, and `/api/security/*`) execute alongside the static `dist/` Vite bundle.
- In Vercel Project Settings:
  - **Root Directory**: `.` (repository root)
  - **Framework Preset**: `Vite`
  - **Build Command**: `npm run build`
  - **Output Directory**: `dist`
  - **Environment Variables**: set `GEMINI_API_KEY` (required for Intelligence Core reasoning), and optionally `AI_PROVIDER` (`gemini`), `AI_MODEL` (`gemini-4-hydrogen`), and `APP_URL` (`https://<your-domain>`). Do **not** set `LOCAL_AGENT_SECRET` on Vercel—that secret belongs exclusively on your Mac for the local companion.
- Hosting the website does **not** automatically grant remote control over your MacBook. To use macOS app launching and local browser automation, run `companion/server.mjs` locally on your MacBook and authorize the required macOS permissions in **System Settings → Privacy & Security** (`Automation`, `Accessibility`, `Microphone`, `Files and Folders`).

---

## Official SPPyntex Ecosystem

- SPPyntex Official Website: https://sppyntex.vercel.app/
- SPPyntex Security: https://sppyntexsecurity.netlify.app/
- Cyber Attack Simulator: https://sppyntex.netlify.app/
- SPPyntex Lab Platform: https://sppy.lovable.app/
- GitHub (Safal Panta): https://github.com/safalpanta916-crypto
- LinkedIn (Safal Panta): https://www.linkedin.com/in/safal-panta-a69958415/
