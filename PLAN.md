# Crawler Studio Execution Plan

## Goal

Deliver workflow editing and execution capabilities in three phases:

1. full node/edge add-remove-edit on canvas
2. download task node
3. if/else branching node

## Phase 1: Editable Workflow Canvas

- Replace read-only graph rendering with editable React Flow state (`nodes`, `edges`).
- Support adding nodes from a node palette, deleting selected nodes, connecting and disconnecting edges, and dragging node positions.
- Keep workflow JSON as compatible persistence format (`WorkflowDefinition`), with bidirectional sync:
  - canvas change -> workflow model
  - advanced JSON edit -> canvas refresh
- Move JSON editor to advanced mode (collapsed by default).
- Keep validator and compiler results live-updated after each edit.
- Enforce graph safety rules:
  - Start has no incoming edge
  - End has no outgoing edge
  - only LoopPagination can have self-loop
  - no isolated nodes

## Phase 2: Download Node

- Add `Download` node type to workflow model, validator, compiler, sidecar protocol, and runtime.
- First version behavior:
  - trigger browser download via Playwright
  - save to system `Downloads` folder
  - auto-rename when file name conflicts
- Add node data shape checks and runtime error messages.
- Add runtime logs for download success/failure and output path.

## Phase 3: If/Else Node

- Add `If` node type for field comparison conditions.
- Condition model (v1):
  - `leftField`
  - `operator` (`eq`, `ne`, `contains`, `gt`, `gte`, `lt`, `lte`)
  - `rightValue`
- Add branch-aware edges with `branch` label (`true` / `false`).
- Compiler upgrades from linear list to graph execution plan.
- Sidecar runtime executes by graph traversal and picks branch by condition evaluation against latest extracted record/context.

## Compatibility

- Existing workflows must still load and run without migration.
- New optional fields (for edge branch labels) must not break old JSON.

## Verification

- Unit tests for validator/compiler with:
  - editable graph constraints
  - download node
  - if/else branching
- Runtime tests for sidecar protocol behavior with new step types.
- Full regression: `npm test`, `npm run build`, `npm run sidecar:build`.
