# Crawler Studio User Guide

This guide is for end users. It explains how to run the app, configure a crawler workflow, execute jobs, and export data.

## 1. What this app does

Crawler Studio is a desktop crawler tool with a visual workflow.

You can:

- define a crawl flow (open page, click, wait, extract, paginate)
- add/remove nodes and edges on canvas
- run download tasks during crawling
- branch logic with if/else conditions
- run and stop crawler jobs
- check runtime logs and record count
- export results as CSV or JSON

## 2. Start the app

Use desktop mode. Browser-only mode cannot run the crawler engine.

### If you already have a packaged app

Run the installed executable.

### If you run from source

From project root:

```bash
npm install
npm --prefix sidecar install
npm run tauri:dev
```

Important:

- Use `npm run tauri:dev` for real crawling.
- Do not use only `npm run dev` for crawler execution.

## 3. Screen layout

- Top bar:
  - `Run`: start crawler
  - `Stop`: stop current run
- Left side:
  - workflow graph preview
- Right panel:
  - `Workflow Validation`: whether current workflow is valid
  - `Compiled Plan`: executable step count
  - `Canvas Editor`: add/delete nodes and edges
  - `Node Editor`: edit one node data (recommended)
  - `Advanced JSON`: edit full workflow JSON (advanced, hidden by default)
  - `Runtime Logs`: status and logs
  - `Export`: export format, file name, field mapping
  - `Auth Context`: optional login context (cookie/token/localStorage)

## 4. Recommended operating flow

1. In `Canvas Editor`, add required nodes (for example `OpenPage`, `Extract`, `End`).
2. Connect nodes on canvas by drag-connecting handles.
3. (Optional) For `If` node edges, set branch label to `true` or `false`.
4. In `Node Editor`, pick a node and edit `Node Data (JSON)`.
5. Click `Apply Node Data`.
6. Confirm `Workflow Validation` is `valid`.
7. Click `Run`.
8. Watch `Runtime Logs` and `Records`.
9. After completion, export in `Export`.
10. If target site requires login, open `Auth Context` and fill cookie/token settings before run.

## 5. Node data examples

### OpenPage

```json
{
  "url": "https://example.com"
}
```

### Click

```json
{
  "selector": "button.load-more"
}
```

### Wait

```json
{
  "ms": 1000
}
```

### Extract

```json
{
  "selector": ".item-title",
  "field": "title"
}
```

### LoopPagination

```json
{
  "nextSelector": "a.next",
  "extractSelector": ".item-title",
  "field": "title",
  "maxPages": 5,
  "waitMs": 800
}
```

### Download

```json
{
  "selector": "a.download"
}
```

### If

```json
{
  "leftField": "title",
  "operator": "contains",
  "rightValue": "news"
}
```

Notes:

- `selector` must be a valid CSS selector on target page.
- `ms` and `waitMs` are milliseconds.
- Start with small `maxPages` (for example 1 to 2) for first validation.
- `If.operator` supports: `eq`, `ne`, `contains`, `gt`, `gte`, `lt`, `lte`.
- `Download` saves files to system `Downloads` folder.

## 6. Run and stop jobs

### Run

Click `Run`:

- status becomes `running`
- logs update continuously
- record count increases when extraction succeeds

### Stop

Click `Stop` to cancel active run. Status changes to `stopped`.

## 7. Login context (Cookie / Token / localStorage)

Use this when target pages require authentication.

1. Expand `Auth Context`.
2. Optional: paste cookie header in `Cookie Header`.
   - Example: `sid=abc; theme=dark`
3. Optional: set token fields:
   - `Token Value`
   - `Token Header Name` (default `Authorization`)
   - `Token Prefix` (default `Bearer`)
   - `Token localStorage Key` (default `auth_token`)
4. Optional: add localStorage key/value rows.
5. Check `Preview` section (`Enabled: yes`) and run.

Notes:

- Auth data is session-only in current version (not persisted to disk).
- `Cookie Domain` and `Cookie Path` can be left empty to use inferred values from first `OpenPage` URL.
- Token is injected to both HTTP header and localStorage when configured.

## 8. Export results

After run is `completed`:

1. Choose format: `CSV` or `JSON`
2. Set file name (without extension)
3. Optional: set field mapping
4. Click `Export`

### Field mapping format

One mapping per line:

```text
sourceField:targetField
```

Example:

```text
title:name
url:link
```

Meaning:

- export `title` as `name`
- export `url` as `link`

## 9. Common issues

### Error: `Run requires Tauri runtime`

You started browser mode. Use:

```bash
npm run tauri:dev
```

### Workflow always invalid

Check:

- edge rules for `If` node: one `true` and one `false` edge
- `Start` must have exactly one outgoing edge
- `End` cannot have outgoing edges
- JSON syntax in `Advanced JSON` editor
- required node params (for example `OpenPage.url`)
- graph rules (must have valid start/end chain)

### Run has logs but zero records

Usually selectors are wrong or page timing is not enough.

Try:

- verify CSS selectors in browser devtools
- add `Wait` or increase `waitMs`
- test small page count first

### Cannot export

Check:

- run status is `completed`
- `Records` is greater than 0
- field mapping has valid format and no duplicate target fields

### Login still not effective

Check:

- target domain matches cookie domain/path
- token header name/prefix matches site expectation
- localStorage key name is correct for the site
- workflow includes an `OpenPage` step before actions that require auth

## 10. Practical tips

- Change one node at a time, then run.
- Prefer `Node Editor` over full JSON edits.
- Validate with small scope first, then scale up.
