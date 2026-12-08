# SPPY-OS Local Companion for macOS

Designed and developed by **Safal Panta** (Founder of **SPPyntex**).

The SPPY-OS Local Companion runs strictly on `127.0.0.1:4848` on your MacBook so the SPPY-OS web interface can perform authorized local workflows without exposing your computer to the public internet.

## Setup on macOS

1. Navigate to the `companion` folder:
   ```bash
   cd companion
   ```
2. Optional (for full YouTube video search + playback automation):
   ```bash
   npm install playwright
   npx playwright install chromium
   ```
3. Start the Local Companion:
   ```bash
   npm start
   ```
4. Copy the generated **Pairing Token** printed in your Mac terminal and paste it into **SPPY-OS -> Local Companion -> Pair Local Companion**.

## Required macOS Permissions

On macOS, open **System Settings -> Privacy & Security** and approve only what you use:
- **Automation**: Allow Terminal / Node (or your browser runner) to send launch events to apps like Visual Studio Code, Safari, and Finder.
- **Accessibility**: Required only if you enable UI automation workflows.
- **Microphone**: Granted inside your browser when using the JARVIS voice interface.
- **Files and Folders**: Required when opening approved project directories (e.g. `~/Projects`).

## Approved Project Folders

Create `companion/approved-projects.json` (optional) to customize your workspace folders:
```json
[
  {
    "id": "sppyntex_workspace",
    "label": "SPPyntex Workspace",
    "path": "/Users/your-username/Projects/sppyntex"
  }
]
```
