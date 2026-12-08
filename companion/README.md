# SPPY-OS Local Companion for macOS

Designed and developed by **Safal Panta** (Founder of **SPPyntex**).

The SPPY-OS Local Companion is a standalone Node.js bridge bound strictly to `127.0.0.1:4848` on your MacBook. It gives the SPPY-OS web interface authenticated, allowlisted macOS automation and live Mac telemetry without exposing your computer to external networks or unrestricted shell commands.

---

## Requirements

- **Node.js 20+** installed on your Mac (`node -v` to verify)
- The complete SPPY-OS repository synced/downloaded locally (verify the `companion/` folder exists inside your project folder, e.g. `~/Projects/SPPY/companion`)

---

## Setup & Startup on macOS

1. From your local SPPY-OS project root (e.g. `~/Projects/SPPY`), install and start the companion:
   ```bash
   cd companion && npm install && npm start
   ```
2. *(Optional)* To use a fixed shared secret instead of the auto-generated `.companion-token`, set `LOCAL_AGENT_SECRET` (minimum 16 characters) in your root `.env` or `companion/.env`:
   ```bash
   LOCAL_AGENT_SECRET="your-random-secret-at-least-16-chars"
   ```
3. *(Optional)* To enable automated YouTube video click-to-play via Playwright Chromium:
   ```bash
   npx playwright install chromium
   ```
4. Copy the **Pairing Token** printed in the companion terminal, open **SPPY-OS → Local Companion**, paste the token, and click **Pair Local Companion**.
5. Click **Enable Control** to unlock desktop app launching and browser workflows (locked by default on every startup unless `SPPY_AUTO_ENABLE=true`).

---

## Implemented Endpoints (`http://127.0.0.1:4848`)

- `GET /status` — Unauthenticated health/reachability ping (`service`, `version`, `platform`, `hostname`, `automationEnabled`, `playwrightAvailable`).
- `GET /capabilities` *(Bearer token required)* — Returns allowlisted app IDs and configured project folders.
- `GET /metrics` *(Bearer token required)* — Live CPU load, RAM, root `/` disk usage (`df -k /`), uptime, and macOS battery status (`pmset -g batt`).
- `GET /audit` *(Bearer token required)* — Recent companion action audit events.
- `POST /automation/toggle` *(Bearer token required)* — Enables or locks automation execution (`{ "enabled": true | false }`).
- `POST /launch` *(Bearer token required + automation enabled)* — Launches allowlisted macOS apps (`vscode`, `terminal`, `finder`, `safari`, `chrome`, `arc`, `notes`) or configured project directories (`sppyntex_workspace`) via `execFile('open', ...)`.
- `POST /projects/open` *(Bearer token required + automation enabled)* — Opens a configured project folder inside `$HOME` in VS Code, Finder, or Terminal.
- `POST /browser/workflow` *(Bearer token required + automation enabled)* — Opens validated `http:`/`https:` URLs, web searches, or YouTube search/playback.

---

## Required macOS Permissions

On macOS, open **System Settings → Privacy & Security** and approve only what you use:
- **Automation**: Required so Terminal / Node can send `open -a` launch requests to apps like Visual Studio Code, Safari, Finder, and Terminal.
- **Files and Folders**: Required when opening configured project directories inside your home folder (e.g. `~/Projects/SPPY`).
- **Microphone**: Granted inside your browser for JARVIS voice commands.
- **Accessibility** *(optional)*: Only needed if you extend workflows with UI-level scripting.

---

## Approved Project Folders

By default, the companion checks `~/Projects/SPPY` (or `~/Projects` if `SPPY` is not found). To configure custom workspace directories inside your home folder, create `companion/approved-projects.json`:

```json
[
  {
    "id": "sppyntex_workspace",
    "label": "SPPY Workspace",
    "path": "~/Projects/SPPY"
  }
]
```

Paths resolving outside `$HOME` (including via symlinks) are rejected automatically.
