import { useEffect, useMemo, useRef, useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import ReactFlow, {
  addEdge,
  Background,
  Controls,
  MiniMap,
  useEdgesState,
  useNodesState,
  type Connection,
  type Edge,
  type Node
} from "reactflow";
import "reactflow/dist/style.css";
import { parseMappingText } from "./export/mapping";
import { buildExportRows, serializeToCsv, serializeToJson } from "./export/serializer";
import type { ExportFormat } from "./export/types";
import {
  buildAuthPayload,
  type AuthFormState,
  type AuthStorageRow
} from "./runtime/authContext";
import { saveExportToDownloads } from "./runtime/exportNative";
import { SidecarClient } from "./runtime/sidecarClient";
import { compileWorkflow } from "./workflow/compiler";
import { buildFlowGraph, buildWorkflowFromFlow, parseWorkflowText } from "./workflow/editor";
import { getNodeById, updateNodeData } from "./workflow/nodeEditor";
import { validateWorkflow } from "./workflow/validator";
import type { WorkflowBranchLabel, WorkflowDefinition, WorkflowNodeType } from "./workflow/types";

const initialWorkflow: WorkflowDefinition = {
  id: "wf-demo",
  name: "Demo Crawl",
  entryNode: "start-1",
  nodes: [
    { id: "start-1", type: "Start", data: {}, position: { x: 80, y: 120 } },
    {
      id: "open-1",
      type: "OpenPage",
      data: { url: "https://example.com" },
      position: { x: 340, y: 120 }
    },
    {
      id: "loop-1",
      type: "LoopPagination",
      data: {
        nextSelector: "a.next",
        extractSelector: "p",
        field: "text",
        maxPages: 1
      },
      position: { x: 620, y: 120 }
    },
    { id: "end-1", type: "End", data: {}, position: { x: 920, y: 120 } }
  ],
  edges: [
    { id: "e1", source: "start-1", target: "open-1" },
    { id: "e2", source: "open-1", target: "loop-1" },
    { id: "e3", source: "loop-1", target: "end-1" },
    { id: "e4", source: "loop-1", target: "loop-1" }
  ]
};

const nodeTypeOptions: WorkflowNodeType[] = [
  "OpenPage",
  "Click",
  "Wait",
  "Extract",
  "LoopPagination",
  "Download",
  "If",
  "Export"
];

const defaultNodeData: Record<WorkflowNodeType, Record<string, unknown>> = {
  Start: {},
  OpenPage: { url: "https://example.com" },
  Click: { selector: ".btn" },
  Wait: { ms: 1000 },
  Extract: { selector: ".item", field: "text" },
  LoopPagination: {
    nextSelector: ".next",
    extractSelector: ".item",
    field: "text",
    maxPages: 3
  },
  Download: { selector: "a.download" },
  If: { leftField: "text", operator: "contains", rightValue: "ok" },
  Transform: {},
  Export: { format: "csv", fileName: "result" },
  End: {}
};

const edgeId = () => `e-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
const nodeId = (type: WorkflowNodeType) =>
  `${type.toLowerCase()}-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`;

const getNodeTypeFromFlowNode = (node: Node | undefined): WorkflowNodeType | undefined => {
  if (!node) {
    return undefined;
  }
  const value = (node.data as { nodeType?: unknown } | undefined)?.nodeType;
  return typeof value === "string" ? (value as WorkflowNodeType) : undefined;
};

const inferCookieDomainAndPath = (workflow: WorkflowDefinition): { domain: string; path: string } => {
  const openPageNode = workflow.nodes.find((node) => node.type === "OpenPage");
  const rawUrl = openPageNode?.data?.url;
  if (typeof rawUrl !== "string" || rawUrl.trim().length === 0) {
    return { domain: "", path: "/" };
  }

  try {
    const parsed = new URL(rawUrl);
    return { domain: parsed.hostname, path: parsed.pathname || "/" };
  } catch {
    return { domain: "", path: "/" };
  }
};

export const App = () => {
  const sidecarRef = useRef<SidecarClient | null>(null);
  const isApplyingFromJson = useRef(false);
  const initialGraph = useMemo(() => buildFlowGraph(initialWorkflow), []);
  const [flowNodes, setFlowNodes, onNodesChange] = useNodesState(initialGraph.nodes);
  const [flowEdges, setFlowEdges, onEdgesChange] = useEdgesState(initialGraph.edges);
  const [workflow, setWorkflow] = useState<WorkflowDefinition>(initialWorkflow);
  const [advancedMode, setAdvancedMode] = useState(false);
  const [workflowText, setWorkflowText] = useState(() => JSON.stringify(initialWorkflow, null, 2));
  const [workflowTextError, setWorkflowTextError] = useState<string | null>(null);
  const [newNodeType, setNewNodeType] = useState<WorkflowNodeType>("Extract");
  const [selectedNodeId, setSelectedNodeId] = useState(initialWorkflow.nodes[0]?.id ?? "");
  const [selectedEdgeId, setSelectedEdgeId] = useState<string>("");
  const [nodeDataText, setNodeDataText] = useState("{}");
  const [nodeDataError, setNodeDataError] = useState<string | null>(null);
  const [runtimeStatus, setRuntimeStatus] = useState<
    "idle" | "running" | "completed" | "stopped" | "failed"
  >("idle");
  const [runtimeLogs, setRuntimeLogs] = useState<string[]>(["[info] Configure nodes and click Run."]);
  const [runtimeRecords, setRuntimeRecords] = useState<Record<string, string>[]>([]);
  const [recordCount, setRecordCount] = useState(0);
  const [exportFormat, setExportFormat] = useState<ExportFormat>("csv");
  const [exportFileName, setExportFileName] = useState("result");
  const [mappingText, setMappingText] = useState("");
  const [authExpanded, setAuthExpanded] = useState(false);
  const [authRows, setAuthRows] = useState<AuthStorageRow[]>([]);
  const inferredCookieScope = useMemo(() => inferCookieDomainAndPath(workflow), [workflow]);
  const [authForm, setAuthForm] = useState<AuthFormState>({
    cookieHeaderText: "",
    cookieDomain: "",
    cookiePath: "/",
    tokenValue: "",
    tokenHeaderName: "Authorization",
    tokenPrefix: "Bearer",
    tokenStorageKey: "auth_token",
    localStorageRows: []
  });
  const runIdRef = useRef<string | null>(null);

  const appendLog = (message: string) => {
    setRuntimeLogs((current) => [...current, message]);
  };

  const validation = useMemo(() => validateWorkflow(workflow), [workflow]);
  const compilation = useMemo(() => {
    try {
      return {
        ok: true as const,
        plan: compileWorkflow(workflow)
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown compile error";
      return {
        ok: false as const,
        error: message
      };
    }
  }, [workflow]);
  const mappingResult = useMemo(() => parseMappingText(mappingText), [mappingText]);
  const authPayload = useMemo(() => {
    const effective: AuthFormState = {
      ...authForm,
      cookieDomain: authForm.cookieDomain.trim() || inferredCookieScope.domain,
      cookiePath: authForm.cookiePath.trim() || inferredCookieScope.path,
      localStorageRows: authRows
    };
    return buildAuthPayload(effective);
  }, [authForm, authRows, inferredCookieScope.domain, inferredCookieScope.path]);

  useEffect(() => {
    if (isApplyingFromJson.current) {
      isApplyingFromJson.current = false;
      return;
    }
    setWorkflow((current) => buildWorkflowFromFlow(current, flowNodes, flowEdges));
  }, [flowEdges, flowNodes]);

  useEffect(() => {
    setWorkflowText(JSON.stringify(workflow, null, 2));
  }, [workflow]);

  useEffect(() => {
    const selected = getNodeById(workflow, selectedNodeId);
    if (!selected) {
      const fallback = workflow.nodes[0];
      if (!fallback) {
        setNodeDataText("{}");
        return;
      }
      setSelectedNodeId(fallback.id);
      setNodeDataText(JSON.stringify(fallback.data ?? {}, null, 2));
      return;
    }

    setNodeDataText(JSON.stringify(selected.data ?? {}, null, 2));
  }, [selectedNodeId, workflow]);

  useEffect(() => {
    if (!selectedEdgeId || !flowEdges.some((edge) => edge.id === selectedEdgeId)) {
      setSelectedEdgeId(flowEdges[0]?.id ?? "");
    }
  }, [flowEdges, selectedEdgeId]);

  useEffect(() => {
    if (!isTauri()) {
      appendLog("[info] Browser mode: sidecar runtime is unavailable.");
      return;
    }
    sidecarRef.current = new SidecarClient();
    appendLog("[info] Tauri mode: sidecar runtime enabled.");

    return () => {
      const sidecar = sidecarRef.current;
      sidecarRef.current = null;
      if (!sidecar) {
        return;
      }
      void sidecar.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onConnect = (connection: Connection) => {
    if (!connection.source || !connection.target) {
      return;
    }

    const sourceNode = flowNodes.find((node) => node.id === connection.source);
    const sourceType = getNodeTypeFromFlowNode(sourceNode);
    let branch: WorkflowBranchLabel | undefined;

    if (sourceType === "If") {
      const existing = flowEdges.filter((edge) => edge.source === connection.source);
      const hasTrue = existing.some((edge) => edge.label === "true");
      branch = hasTrue ? "false" : "true";
    }

    setFlowEdges((current) =>
      addEdge(
        {
          ...connection,
          id: edgeId(),
          label: branch
        },
        current
      )
    );
  };

  const addNode = () => {
    const id = nodeId(newNodeType);
    const nextNode: Node = {
      id,
      position: { x: 280 + flowNodes.length * 30, y: 280 + flowNodes.length * 20 },
      type: undefined,
      data: { label: newNodeType, nodeType: newNodeType }
    };

    if (newNodeType === "Start") {
      nextNode.type = "input";
    }
    if (newNodeType === "End") {
      nextNode.type = "output";
    }

    setFlowNodes((current) => [...current, nextNode]);
    setWorkflow((current) => ({
      ...current,
      nodes: [
        ...current.nodes,
        {
          id,
          type: newNodeType,
          data: structuredClone(defaultNodeData[newNodeType]),
          position: nextNode.position
        }
      ]
    }));
    setSelectedNodeId(id);
  };

  const removeSelectedNode = () => {
    const selected = getNodeById(workflow, selectedNodeId);
    if (!selected) {
      return;
    }
    if (selected.type === "Start" || selected.type === "End") {
      appendLog("[error] Start/End node cannot be deleted.");
      return;
    }

    setFlowNodes((current) => current.filter((node) => node.id !== selectedNodeId));
    setFlowEdges((current) =>
      current.filter((edge) => edge.source !== selectedNodeId && edge.target !== selectedNodeId)
    );
    setWorkflow((current) => ({
      ...current,
      nodes: current.nodes.filter((node) => node.id !== selectedNodeId),
      edges: current.edges.filter(
        (edge) => edge.source !== selectedNodeId && edge.target !== selectedNodeId
      )
    }));
    setSelectedNodeId("");
  };

  const removeSelectedEdge = () => {
    if (!selectedEdgeId) {
      return;
    }
    setFlowEdges((current) => current.filter((edge) => edge.id !== selectedEdgeId));
    setWorkflow((current) => ({
      ...current,
      edges: current.edges.filter((edge) => edge.id !== selectedEdgeId)
    }));
    setSelectedEdgeId("");
  };

  const updateSelectedEdgeBranch = (branch: "" | WorkflowBranchLabel) => {
    if (!selectedEdgeId) {
      return;
    }
    setFlowEdges((current) =>
      current.map((edge) =>
        edge.id === selectedEdgeId ? { ...edge, label: branch || undefined } : edge
      )
    );
  };

  const applyWorkflowJson = () => {
    const parsed = parseWorkflowText(workflowText);
    if (!parsed.workflow) {
      setWorkflowTextError(parsed.error ?? "Invalid workflow JSON.");
      return;
    }

    const nextGraph = buildFlowGraph(parsed.workflow);
    isApplyingFromJson.current = true;
    setFlowNodes(nextGraph.nodes);
    setFlowEdges(nextGraph.edges);
    setWorkflow(parsed.workflow);
    setWorkflowTextError(null);
    appendLog("[info] applied workflow JSON.");
  };

  const handleApplyNodeData = () => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(nodeDataText);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Invalid JSON";
      setNodeDataError(`Node data JSON is invalid: ${message}`);
      return;
    }

    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      setNodeDataError("Node data must be a JSON object.");
      return;
    }

    setWorkflow((current) =>
      updateNodeData(current, selectedNodeId, parsed as Record<string, unknown>)
    );
    setNodeDataError(null);
    appendLog(`[info] updated node ${selectedNodeId} data`);
  };

  const triggerDownload = (fileName: string, content: string, contentType: string) => {
    const blob = new Blob([content], { type: contentType });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = fileName;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  };

  const handleRun = async () => {
    if (!compilation.ok || runtimeStatus === "running") {
      if (!compilation.ok) {
        appendLog(`[error] ${compilation.error}`);
      }
      return;
    }

    if (!isTauri()) {
      setRuntimeLogs((current) => [...current, "[error] Run requires Tauri runtime."]);
      return;
    }

    const sidecar = sidecarRef.current;
    if (!sidecar) {
      setRuntimeLogs((current) => [...current, "[error] Sidecar is not initialized."]);
      return;
    }

    const runId = `run-${Date.now()}`;
    runIdRef.current = runId;
    setRuntimeLogs([]);
    setRecordCount(0);
    setRuntimeRecords([]);
    setRuntimeStatus("running");
    appendLog("[info] run started");

    try {
      await sidecar.startRun(runId, compilation.plan, authPayload);
      const finalStatus = await sidecar.streamRun(runId, ({ status, logs, records }) => {
        setRuntimeStatus(status.status);
        setRecordCount(records.length);
        setRuntimeRecords(records);
        setRuntimeLogs(logs.map((entry) => `[${entry.level}] ${entry.message}`));
      });
      if (finalStatus.status === "completed") {
        appendLog(`[info] run completed with ${finalStatus.records} records`);
      } else if (finalStatus.status === "stopped") {
        appendLog("[info] run stopped by user");
      } else if (finalStatus.status === "failed") {
        appendLog(`[error] ${finalStatus.error ?? "run failed"}`);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "unknown error";
      setRuntimeStatus("failed");
      appendLog(`[error] ${message}`);
    } finally {
      runIdRef.current = null;
    }
  };

  const addAuthRow = () => {
    setAuthRows((current) => [...current, { key: "", value: "" }]);
  };

  const updateAuthRow = (index: number, patch: Partial<AuthStorageRow>) => {
    setAuthRows((current) =>
      current.map((row, rowIndex) => (rowIndex === index ? { ...row, ...patch } : row))
    );
  };

  const removeAuthRow = (index: number) => {
    setAuthRows((current) => current.filter((_, rowIndex) => rowIndex !== index));
  };

  const handleStop = () => {
    const sidecar = sidecarRef.current;
    const runId = runIdRef.current;
    if (!sidecar || !runId || runtimeStatus !== "running") {
      return;
    }
    void sidecar.stopRun(runId);
  };

  const handleExport = async () => {
    try {
      if (runtimeRecords.length === 0) {
        appendLog("[error] no records to export");
        return;
      }

      if (!mappingResult.valid) {
        appendLog("[error] export mapping is invalid");
        return;
      }

      const rows = buildExportRows(runtimeRecords, mappingResult.mappings);
      const baseName = exportFileName.trim().length > 0 ? exportFileName.trim() : "result";
      const extension = exportFormat === "csv" ? "csv" : "json";
      const finalFileName = `${baseName}.${extension}`;

      if (exportFormat === "csv") {
        const csv = serializeToCsv(rows);
        if (isTauri()) {
          const savedPath = await saveExportToDownloads(finalFileName, csv);
          appendLog(`[info] exported ${rows.length} records to ${savedPath}`);
        } else {
          triggerDownload(finalFileName, csv, "text/csv;charset=utf-8");
          appendLog(`[info] exported ${rows.length} records to ${finalFileName}`);
        }
        return;
      }

      const json = serializeToJson(rows);
      if (isTauri()) {
        const savedPath = await saveExportToDownloads(finalFileName, json);
        appendLog(`[info] exported ${rows.length} records to ${savedPath}`);
      } else {
        triggerDownload(finalFileName, json, "application/json;charset=utf-8");
        appendLog(`[info] exported ${rows.length} records to ${finalFileName}`);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "export failed";
      appendLog(`[error] ${message}`);
    }
  };

  const selectedEdge = flowEdges.find((edge) => edge.id === selectedEdgeId);
  const selectedEdgeSourceType = selectedEdge
    ? getNodeTypeFromFlowNode(flowNodes.find((node) => node.id === selectedEdge.source))
    : undefined;

  return (
    <div className="app-layout">
      <header className="top-bar">
        <h1>Crawler Studio</h1>
        <div>
          <button
            type="button"
            onClick={() => void handleRun()}
            disabled={!compilation.ok || runtimeStatus === "running"}
          >
            Run
          </button>
          <button
            type="button"
            className="btn-stop"
            onClick={handleStop}
            disabled={runtimeStatus !== "running"}
          >
            Stop
          </button>
        </div>
      </header>
      <main className="content">
        <section className="canvas-wrap">
          <ReactFlow
            nodes={flowNodes}
            edges={flowEdges}
            fitView
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onNodeClick={(_, node) => setSelectedNodeId(node.id)}
            onEdgeClick={(_, edge) => setSelectedEdgeId(edge.id)}
          >
            <MiniMap />
            <Controls />
            <Background />
          </ReactFlow>
        </section>
        <aside className="panel">
          <h2>Canvas Editor</h2>
          <div className="canvas-toolbar">
            <label>
              Add Node
              <select
                value={newNodeType}
                onChange={(event) => setNewNodeType(event.target.value as WorkflowNodeType)}
              >
                {nodeTypeOptions.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
            </label>
            <button type="button" onClick={addNode}>
              Add
            </button>
            <button type="button" onClick={removeSelectedNode} disabled={!selectedNodeId}>
              Delete Node
            </button>
            <button type="button" onClick={removeSelectedEdge} disabled={!selectedEdgeId}>
              Delete Edge
            </button>
          </div>
          <label>
            Selected Edge
            <select
              value={selectedEdgeId}
              onChange={(event) => setSelectedEdgeId(event.target.value)}
              disabled={flowEdges.length === 0}
            >
              {flowEdges.map((edge) => (
                <option key={edge.id} value={edge.id}>
                  {edge.id}: {edge.source} -&gt; {edge.target}
                </option>
              ))}
            </select>
          </label>
          {selectedEdge && selectedEdgeSourceType === "If" ? (
            <label>
              Branch Label
              <select
                value={(selectedEdge.label as string | undefined) ?? ""}
                onChange={(event) =>
                  updateSelectedEdgeBranch(event.target.value as "" | WorkflowBranchLabel)
                }
              >
                <option value="">(none)</option>
                <option value="true">true</option>
                <option value="false">false</option>
              </select>
            </label>
          ) : null}

          <h2>Workflow Validation</h2>
          <p>Status: {validation.valid ? "valid" : "invalid"}</p>
          {validation.errors.length > 0 ? (
            <ul>
              {validation.errors.map((error) => (
                <li key={error}>{error}</li>
              ))}
            </ul>
          ) : (
            <p>No validation errors.</p>
          )}

          <h2>Compiled Plan</h2>
          {compilation.ok ? (
            <p>{compilation.plan.steps.length} executable steps generated.</p>
          ) : (
            <p>{compilation.error}</p>
          )}

          <h2>Node Editor</h2>
          <div className="node-editor">
            <label>
              Node
              <select
                value={selectedNodeId}
                onChange={(event) => {
                  setSelectedNodeId(event.target.value);
                  setNodeDataError(null);
                }}
              >
                {workflow.nodes.map((node) => (
                  <option key={node.id} value={node.id}>
                    {node.id} ({node.type})
                  </option>
                ))}
              </select>
            </label>
            <label>
              Node Data (JSON)
              <textarea
                className="node-data-editor"
                value={nodeDataText}
                onChange={(event) => setNodeDataText(event.target.value)}
                spellCheck={false}
              />
            </label>
            {nodeDataError ? <p className="node-editor-error">{nodeDataError}</p> : null}
            <button type="button" onClick={handleApplyNodeData} disabled={!selectedNodeId}>
              Apply Node Data
            </button>
          </div>

          <h2>Advanced JSON</h2>
          <button type="button" onClick={() => setAdvancedMode((current) => !current)}>
            {advancedMode ? "Hide JSON Editor" : "Show JSON Editor"}
          </button>
          {advancedMode ? (
            <div className="advanced-editor">
              <textarea
                className="workflow-editor"
                value={workflowText}
                onChange={(event) => setWorkflowText(event.target.value)}
                spellCheck={false}
              />
              {workflowTextError ? <p className="node-editor-error">{workflowTextError}</p> : null}
              <button type="button" onClick={applyWorkflowJson}>
                Apply Workflow JSON
              </button>
            </div>
          ) : null}

          <h2>Runtime Logs</h2>
          <h2>Auth Context</h2>
          <button type="button" onClick={() => setAuthExpanded((current) => !current)}>
            {authExpanded ? "Hide Auth Context" : "Show Auth Context"}
          </button>
          {authExpanded ? (
            <div className="auth-editor">
              <label>
                Cookie Header
                <textarea
                  value={authForm.cookieHeaderText}
                  onChange={(event) =>
                    setAuthForm((current) => ({
                      ...current,
                      cookieHeaderText: event.target.value
                    }))
                  }
                  placeholder="sid=abc; theme=dark"
                />
              </label>
              <label>
                Cookie Domain (auto if empty)
                <input
                  value={authForm.cookieDomain}
                  onChange={(event) =>
                    setAuthForm((current) => ({ ...current, cookieDomain: event.target.value }))
                  }
                  placeholder={inferredCookieScope.domain || "example.com"}
                />
              </label>
              <label>
                Cookie Path (auto if empty)
                <input
                  value={authForm.cookiePath}
                  onChange={(event) =>
                    setAuthForm((current) => ({ ...current, cookiePath: event.target.value }))
                  }
                  placeholder={inferredCookieScope.path || "/"}
                />
              </label>
              <label>
                Token Value
                <input
                  value={authForm.tokenValue}
                  onChange={(event) =>
                    setAuthForm((current) => ({ ...current, tokenValue: event.target.value }))
                  }
                  placeholder="token..."
                />
              </label>
              <label>
                Token Header Name
                <input
                  value={authForm.tokenHeaderName}
                  onChange={(event) =>
                    setAuthForm((current) => ({
                      ...current,
                      tokenHeaderName: event.target.value
                    }))
                  }
                  placeholder="Authorization"
                />
              </label>
              <label>
                Token Prefix
                <input
                  value={authForm.tokenPrefix}
                  onChange={(event) =>
                    setAuthForm((current) => ({ ...current, tokenPrefix: event.target.value }))
                  }
                  placeholder="Bearer"
                />
              </label>
              <label>
                Token localStorage Key
                <input
                  value={authForm.tokenStorageKey}
                  onChange={(event) =>
                    setAuthForm((current) => ({
                      ...current,
                      tokenStorageKey: event.target.value
                    }))
                  }
                  placeholder="auth_token"
                />
              </label>
              <div className="auth-storage">
                <p>localStorage Rows</p>
                {authRows.map((row, index) => (
                  <div key={`auth-row-${index}`} className="auth-storage-row">
                    <input
                      value={row.key}
                      onChange={(event) => updateAuthRow(index, { key: event.target.value })}
                      placeholder="key"
                    />
                    <input
                      value={row.value}
                      onChange={(event) => updateAuthRow(index, { value: event.target.value })}
                      placeholder="value"
                    />
                    <button type="button" onClick={() => removeAuthRow(index)}>
                      Remove
                    </button>
                  </div>
                ))}
                <button type="button" onClick={addAuthRow}>
                  Add localStorage Row
                </button>
              </div>
              <div className="auth-preview">
                <p>Preview</p>
                <p>Enabled: {authPayload ? "yes" : "no"}</p>
                <p>Headers: {Object.keys(authPayload?.headers ?? {}).join(", ") || "(none)"}</p>
                <p>Cookies: {(authPayload?.cookies ?? []).length}</p>
                <p>localStorage keys: {Object.keys(authPayload?.localStorage ?? {}).length}</p>
              </div>
            </div>
          ) : null}
          <p>Status: {runtimeStatus}</p>
          <p>Records: {recordCount}</p>
          <h2>Export</h2>
          <div className="export-form">
            <label>
              Format
              <select
                value={exportFormat}
                onChange={(event) => setExportFormat(event.target.value as ExportFormat)}
              >
                <option value="csv">CSV</option>
                <option value="json">JSON</option>
              </select>
            </label>
            <label>
              File Name
              <input
                value={exportFileName}
                onChange={(event) => setExportFileName(event.target.value)}
                placeholder="result"
              />
            </label>
            <label>
              Field Mapping
              <textarea
                value={mappingText}
                onChange={(event) => setMappingText(event.target.value)}
                placeholder={"title:name\nurl:link"}
              />
            </label>
            {mappingResult.errors.length > 0 ? (
              <ul className="mapping-errors">
                {mappingResult.errors.map((error) => (
                  <li key={error}>{error}</li>
                ))}
              </ul>
            ) : null}
            <button
              type="button"
              onClick={() => void handleExport()}
              disabled={runtimeStatus !== "completed" || runtimeRecords.length === 0 || !mappingResult.valid}
            >
              Export
            </button>
          </div>
          <div className="logs">
            {runtimeLogs.map((line, index) => (
              <p key={`${line}-${index}`}>{line}</p>
            ))}
          </div>
        </aside>
      </main>
    </div>
  );
};
