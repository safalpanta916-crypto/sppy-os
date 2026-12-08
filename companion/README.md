# SPPY-OS Local Companion for macOS

Designed and developed by **Safal Panta** (Founder of **SPPyntex**).

The SPPY-OS Local Companion is a modular Node.js automation bridge bound strictly to `127.0.0.1:4848` on your MacBook. It connects your SPPY-OS web deployment (on Vercel or localhost) to explicit, allowlisted macOS application launching, browser workflows, controlled home-directory file operations, and live Mac hardware telemetry—with zero arbitrary shell execution.

---

## Architecture (`companion/`)

- `server.mjs` — Local HTTP server (`127.0.0.1:4848`) & action dispatcher
- `lib/config.mjs` — Scoped `.env` loading, `LOCAL_AGENT_SECRET` / `.companion-token` management, `$HOME`-confined approved roots
- `lib/security.mjs` — Localhost Host validation, strict CORS + Private Network Access (`Access-Control-Allow-Private-Network`), `timingSafeEqual` Bearer auth, and explicit `ACTION_REGISTRY`
- `lib/permissions.mjs` — macOS platform checks, automation gate, and permission overview
- `lib/apps.mjs` — Built-in allowlist (`Safari`, `Google Chrome`, `Finder`, `Terminal`, `Visual Studio Code`, `System Settings`, `Calendar`, `Notes`, `Arc`, `SPPyntex Project`) + custom user-added macOS apps (`custom-apps.json`)
- `lib/browser.mjs` — Validated URL opening, Google search, and YouTube search/Playwright playback
- `lib/files.mjs` — Controlled file & folder operations strictly confined to approved directories (`~/Projects`, `~/Downloads`, `~/Desktop`, `~/Documents`, or `approved-projects.json`)
- `lib/metrics.mjs` — Real Mac CPU, RAM, storage (`df -k /`), battery (`pmset -g batt`), and network interface status
- `lib/audit.mjs` — Bounded action audit log & last successful command tracker

---

## Setup & Startup on macOS

1. From your local SPPY-OS project root (`/Users/safalpanta/Projects/SPPY`):
   ```bash
   cd companion && npm install && npm start
   ```
2. *(Optional)* Use a fixed shared secret by setting `LOCAL_AGENT_SECRET` (minimum 16 characters) in your root `.env` or `companion/.env`:
   ```bash
   LOCAL_AGENT_SECRET="your-random-secret-at-least-16-chars"
   ```
   Do **not** commit `.env` or `.companion-token`, and do **not** put `LOCAL_AGENT_SECRET` in Vercel environment variables.
3. *(Optional)* Enable automated YouTube video playback via Playwright Chromium:
   ```bash
   npx playwright install chromium
   ```
4. Open your deployed **SPPY-OS** site on Vercel (or `http://localhost:3000`) → **Local Companion** (or **Settings**), paste the **Pairing Token** printed in your Mac terminal, click **Pair Local Companion**, and click **Enable Control**.

---

## Endpoints (`http://127.0.0.1:4848`)

- `GET /status` — Unauthenticated reachability ping (`service`, `version`, `platform`, `hostname`, `automationEnabled`, `playwrightAvailable`).
- `GET /capabilities` *(Bearer token)* — Allowlisted apps, custom apps, approved projects & directories, permissions overview, action registry, and last successful command.
- `GET /metrics` *(Bearer token)* — Real CPU load, RAM, disk space, macOS battery (`pmset`), and active IPv4 network interfaces.
- `GET /audit` *(Bearer token)* — Recent companion audit log and last successful command.
- `POST /automation/toggle` *(Bearer token)* — Locks or unlocks local macOS automation.
- `POST /launch` *(Bearer token + automation enabled)* — Launches allowlisted apps or custom apps.
- `POST /apps/custom` & `DELETE /apps/custom` *(Bearer token)* — Add or remove custom macOS applications in the allowlist.
- `POST /projects/open` *(Bearer token + automation enabled)* — Opens an approved project folder in VS Code, Finder, or Terminal.
- `POST /browser/workflow` *(Bearer token + automation enabled)* — Opens validated URLs, Google searches, or YouTube search/playback.
- `POST /files/operation` *(Bearer token + automation enabled)* — Performs confined `open_folder`, `open_file`, `locate_files`, `create_folder`, `create_text_file`, or `read_file` (with explicit authorization) inside approved directories.

---

## Required macOS Permissions

Approve only what you use in **System Settings → Privacy & Security**:
- **Automation** — Required to send `open -a` launch requests to macOS apps.
- **Files and Folders** — Required to open, search, create, or read inside `Downloads`, `Desktop`, `Documents`, or `Projects`.
- **Microphone** — Granted in your browser for Jarvis voice commands.
- **Accessibility** *(optional)* — Only needed if you later extend UI scripting workflows.
