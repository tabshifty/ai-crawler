# Crawler Studio

Desktop-first crawler with visual workflow editing and local export.

## User Guide

If you want to use the software (not develop it), read:

- [USER_GUIDE.md](./USER_GUIDE.md)

It includes:

- How to start the desktop app
- How to configure workflow nodes
- How to run/stop crawler jobs
- How to export CSV/JSON
- Troubleshooting for common runtime errors

## Usage

### Prerequisites

- Node.js 22+
- Rust toolchain (for Tauri)
- WebView2 Runtime (Windows)

### Initialize Repository

```bash
git init
```

### Setup

```bash
npm install
npm --prefix sidecar install
```

### Run

```bash
npm run dev
```

For desktop mode:

```bash
npm run tauri:dev
```

### Verify

```bash
npm test
npm run build
```

## Note

`README.md` keeps quick project info.  
Detailed end-user operation instructions are maintained in `USER_GUIDE.md`.

## Stack

- Tauri + React + TypeScript
- React Flow for workflow canvas
- Playwright sidecar process for local crawling

## Local Development

1. Install root dependencies:
   - `npm install`
2. Install sidecar dependencies:
   - `npm --prefix sidecar install`
3. Start web UI:
   - `npm run dev`
4. Start desktop app:
   - `npm run tauri:dev`
5. Run tests:
   - `npm test`

## Current Scope

- Workflow definition model + validator
- Workflow compiler (v1 chain + `LoopPagination`)
- Visual canvas skeleton
- Sidecar JSON-RPC runtime (`run.start`, `run.stop`, `run.status`, `run.logs`, `run.resultChunk`)
- Sidecar executes `OpenPage/Click/Wait/Extract/LoopPagination` from compiled plan
- Runtime panel supports `Run/Stop` with status + live logs (Tauri mode uses real sidecar stdio RPC)
- Browser-only `npm run dev` mode does not spawn sidecar process
- CSV/JSON export from runtime records (with field mapping)
- In Tauri mode, export files are saved to the user's `Downloads` directory via native command
- Field mapping input is validated (format + duplicate target fields) before export
- Sidecar RPC lifecycle is covered by tests (`run.start/status/logs/resultChunk/stop`)
