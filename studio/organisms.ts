// Atomic Design Layer 3: Organisms — Interactive SVG Network DAG, Hubs Matrix,
// Rules & Policies Explorer, Workspaces Grid, and Node Inspector Drawer.

import {
  escapeHtml,
  renderBadge,
  renderButton,
  renderModeBadge,
  truncateText,
} from "./atoms.ts";
import {
  renderHubCardMolecule,
  renderPolicyTableRowMolecule,
  renderRuleTableRowMolecule,
  renderWorkspaceCardMolecule,
} from "./molecules.ts";
import type {
  DashboardSnapshot,
  DashboardUiState,
  EdgeKind,
  GraphEdge,
  GraphNode,
  HostSurfaceCapabilities,
  HubView,
  PackView,
  PolicyView,
  RuleView,
  WorkspaceView,
} from "./types.ts";

interface PositionedNode {
  readonly node: GraphNode;
  readonly col: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

const NODE_WIDTH = 216;
const NODE_HEIGHT = 50;
const COL_GAP = 104;
const ROW_GAP = 14;
const PADDING_X = 48;
const PADDING_Y = 58;

function matchesFilters(node: GraphNode, state: DashboardUiState): boolean {
  if (state.orgFilter && node.org && node.org !== state.orgFilter && node.kind !== "harness") {
    return false;
  }
  if (state.hubFilter) {
    if (node.kind === "hub" && node.id !== `hub:${state.hubFilter}`) return false;
    if ((node.kind === "pack" || node.kind === "rule" || node.kind === "policy") && node.hubName && node.hubName !== state.hubFilter) {
      return false;
    }
  }
  if (state.modeFilter && node.kind === "rule" && node.mode !== state.modeFilter) {
    return false;
  }
  if (state.lockedOnly && node.kind === "rule" && !node.locked) {
    return false;
  }
  if (state.searchQuery.trim()) {
    const q = state.searchQuery.trim().toLowerCase();
    const hay = `${node.label} ${node.sublabel} ${node.org ?? ""} ${node.hubName ?? ""}`.toLowerCase();
    if (!hay.includes(q) && node.kind !== "harness") return false;
  }
  return true;
}

function computeLineageSet(focusId: string | null, edges: readonly GraphEdge[]): {
  readonly activeNodes: ReadonlySet<string>;
  readonly activeEdges: ReadonlySet<string>;
} {
  if (!focusId) {
    return { activeNodes: new Set<string>(), activeEdges: new Set<string>() };
  }
  const nodesSet = new Set<string>([focusId]);
  const edgesSet = new Set<string>();

  // Upstream BFS
  const upQueue: string[] = [focusId];
  const seenUp = new Set<string>([focusId]);
  while (upQueue.length > 0) {
    const curr = upQueue.shift();
    if (!curr) continue;
    for (const e of edges) {
      if (e.to === curr) {
        edgesSet.add(e.id);
        nodesSet.add(e.from);
        if (!seenUp.has(e.from)) {
          seenUp.add(e.from);
          upQueue.push(e.from);
        }
      }
    }
  }

  // Downstream BFS
  const downQueue: string[] = [focusId];
  const seenDown = new Set<string>([focusId]);
  while (downQueue.length > 0) {
    const curr = downQueue.shift();
    if (!curr) continue;
    for (const e of edges) {
      if (e.from === curr) {
        edgesSet.add(e.id);
        nodesSet.add(e.to);
        if (!seenDown.has(e.to)) {
          seenDown.add(e.to);
          downQueue.push(e.to);
        }
      }
    }
  }

  return { activeNodes: nodesSet, activeEdges: edgesSet };
}

function edgeStyleForKind(kind: EdgeKind): {
  readonly stroke: string;
  readonly dash: string;
  readonly width: number;
} {
  switch (kind) {
    case "hub-extends":
    case "pack-extends":
      return { stroke: "#a78bfa", dash: "5,3", width: 1.9 };
    case "subscribes":
      return { stroke: "#10b981", dash: "", width: 1.9 };
    case "overrides":
      return { stroke: "#f59e0b", dash: "4,3", width: 1.8 };
    case "projects-to":
      return { stroke: "#38bdf8", dash: "", width: 1.4 };
    case "pack-policy":
    case "local-policy":
      return { stroke: "#ef4444", dash: "", width: 1.5 };
    default:
      return { stroke: "#64748b", dash: "", width: 1.3 };
  }
}

function nodeAccentForKind(node: GraphNode): {
  readonly stroke: string;
  readonly fill: string;
  readonly tagBg: string;
  readonly tagText: string;
  readonly tag: string;
} {
  switch (node.kind) {
    case "hub":
      return {
        stroke: "#38bdf8",
        fill: "rgba(56, 189, 248, 0.10)",
        tagBg: "rgba(56, 189, 248, 0.20)",
        tagText: "#38bdf8",
        tag: "HUB",
      };
    case "pack":
      return {
        stroke: "#a78bfa",
        fill: "rgba(167, 139, 250, 0.09)",
        tagBg: "rgba(167, 139, 250, 0.20)",
        tagText: "#c4b5fd",
        tag: "PACK",
      };
    case "policy":
      return {
        stroke: "#ef4444",
        fill: "rgba(239, 68, 68, 0.09)",
        tagBg: "rgba(239, 68, 68, 0.22)",
        tagText: "#fca5a5",
        tag: "POLICY",
      };
    case "rule":
      return {
        stroke: node.locked ? "#f59e0b" : "#64748b",
        fill: node.locked ? "rgba(245, 158, 11, 0.09)" : "rgba(30, 41, 59, 0.72)",
        tagBg: node.locked ? "rgba(245, 158, 11, 0.22)" : "rgba(100, 116, 139, 0.25)",
        tagText: node.locked ? "#fcd34d" : "#cbd5e1",
        tag: node.locked ? "LOCKED" : (node.mode || "RULE").toUpperCase(),
      };
    case "scope":
      return {
        stroke: node.isGlobal ? "#c084fc" : "#10b981",
        fill: node.isGlobal ? "rgba(192, 132, 252, 0.11)" : "rgba(16, 185, 129, 0.09)",
        tagBg: node.isGlobal ? "rgba(192, 132, 252, 0.22)" : "rgba(16, 185, 129, 0.20)",
        tagText: node.isGlobal ? "#e9d5ff" : "#6ee7b7",
        tag: node.isGlobal ? "GLOBAL" : "REPO",
      };
    case "harness":
      return {
        stroke: "#0ea5e9",
        fill: "rgba(14, 165, 233, 0.09)",
        tagBg: "rgba(14, 165, 233, 0.20)",
        tagText: "#7dd3fc",
        tag: "HARNESS",
      };
  }
}

export function renderNetworkGraphOrganism(
  snapshot: DashboardSnapshot,
  state: DashboardUiState,
): string {
  const includeRuleLayer = state.graphDetail === "full" || Boolean(state.modeFilter || state.lockedOnly);
  const filteredNodes = snapshot.graph.nodes.filter((n) => {
    if (!includeRuleLayer && n.kind === "rule") return false;
    return matchesFilters(n, state);
  });

  const visibleIds = new Set<string>(filteredNodes.map((n) => n.id));
  const visibleEdges = snapshot.graph.edges.filter((e) => visibleIds.has(e.from) && visibleIds.has(e.to));

  // Column assignment (compact when rule layer is hidden)
  const colDefs: ReadonlyArray<{ readonly layer: number; readonly title: string }> = includeRuleLayer
    ? [
        { layer: 0, title: "HUBS" },
        { layer: 1, title: "PACKS" },
        { layer: 2, title: "RULES & POLICIES" },
        { layer: 3, title: "GLOBAL & WORKSPACES" },
        { layer: 4, title: "HARNESSES" },
      ]
    : [
        { layer: 0, title: "HUBS" },
        { layer: 1, title: "PACKS" },
        { layer: 2, title: "EXEC POLICIES" },
        { layer: 3, title: "GLOBAL & WORKSPACES" },
        { layer: 4, title: "HARNESSES" },
      ].filter((col) => col.layer !== 2 || filteredNodes.some((n) => n.layer === 2));

  const layerToColIndex = new Map<number, number>();
  colDefs.forEach((c, idx) => layerToColIndex.set(c.layer, idx));

  const groupedByCol = new Map<number, GraphNode[]>();
  for (let i = 0; i < colDefs.length; i += 1) groupedByCol.set(i, []);
  for (const n of filteredNodes) {
    const colIdx = layerToColIndex.get(n.layer) ?? 0;
    const bucket = groupedByCol.get(colIdx);
    if (bucket) bucket.push(n);
  }

  let maxColHeight = 420;
  for (const list of groupedByCol.values()) {
    const h = PADDING_Y + list.length * (NODE_HEIGHT + ROW_GAP) + 40;
    if (h > maxColHeight) maxColHeight = h;
  }

  const posMap = new Map<string, PositionedNode>();
  for (const [colIdx, list] of groupedByCol.entries()) {
    const colX = PADDING_X + colIdx * (NODE_WIDTH + COL_GAP);
    const totalHeight = list.length * NODE_HEIGHT + Math.max(0, list.length - 1) * ROW_GAP;
    const startY = Math.max(PADDING_Y, Math.round((maxColHeight - totalHeight) / 2));
    list.forEach((node, rowIdx) => {
      posMap.set(node.id, {
        node,
        col: colIdx,
        x: colX,
        y: startY + rowIdx * (NODE_HEIGHT + ROW_GAP),
        width: NODE_WIDTH,
        height: NODE_HEIGHT,
      });
    });
  }

  const canvasWidth = Math.max(960, PADDING_X * 2 + colDefs.length * NODE_WIDTH + Math.max(0, colDefs.length - 1) * COL_GAP);
  const canvasHeight = Math.max(540, maxColHeight);

  const focusNodeId = state.hoveredNodeId ?? state.selectedNodeId;
  const { activeNodes, activeEdges } = computeLineageSet(focusNodeId, visibleEdges);
  const hasFocus = Boolean(focusNodeId && activeNodes.size > 0);

  const colHeadersSvg = colDefs
    .map((c, idx) => {
      const cx = PADDING_X + idx * (NODE_WIDTH + COL_GAP);
      const count = groupedByCol.get(idx)?.length ?? 0;
      return `<text x="${cx}" y="28" fill="#94a3b8" font-size="10.5" font-weight="650" letter-spacing="0.07em">${escapeHtml(c.title)} (${count})</text>`;
    })
    .join("");

  const edgesSvg = visibleEdges
    .map((edge) => {
      const src = posMap.get(edge.from);
      const dst = posMap.get(edge.to);
      if (!src || !dst) return "";
      const style = edgeStyleForKind(edge.kind);
      const isHighlighted = hasFocus && activeEdges.has(edge.id);
      const isDimmed = hasFocus && !isHighlighted;

      let d: string;
      if (src.col === dst.col) {
        // Same-column arc (e.g. hub-extends, intra-hub pack-extends, rule overrides)
        const leftArc = src.col === 0;
        const xAnchor = leftArc ? src.x : src.x + src.width;
        const y1 = src.y + src.height / 2;
        const y2 = dst.y + dst.height / 2;
        const bulge = (leftArc ? -1 : 1) * Math.min(68, 28 + Math.abs(y2 - y1) * 0.22);
        d = `M ${xAnchor} ${y1} C ${xAnchor + bulge} ${y1}, ${xAnchor + bulge} ${y2}, ${xAnchor} ${y2}`;
      } else if (src.col < dst.col) {
        const x1 = src.x + src.width;
        const y1 = src.y + src.height / 2;
        const x2 = dst.x;
        const y2 = dst.y + dst.height / 2;
        const dx = Math.max(42, (x2 - x1) * 0.48);
        d = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
      } else {
        const x1 = src.x;
        const y1 = src.y + src.height / 2;
        const x2 = dst.x + dst.width;
        const y2 = dst.y + dst.height / 2;
        const dx = Math.max(42, (x1 - x2) * 0.48);
        d = `M ${x1} ${y1} C ${x1 - dx} ${y1}, ${x2 + dx} ${y2}, ${x2} ${y2}`;
      }

      const cls = [
        "rb-edge-path",
        isHighlighted ? "is-highlighted" : "",
        isDimmed ? "is-dimmed" : "",
      ]
        .filter(Boolean)
        .join(" ");
      const dashAttr = style.dash ? ` stroke-dasharray="${style.dash}"` : "";
      return `<path class="${cls}" d="${d}" stroke="${style.stroke}" stroke-width="${style.width}"${dashAttr} marker-end="url(#rb-arrow-${edge.kind})" />`;
    })
    .join("");

  const nodesSvg = [...posMap.values()]
    .map(({ node, x, y, width, height }) => {
      const acc = nodeAccentForKind(node);
      const isSelected = state.selectedNodeId === node.id;
      const isDimmed = hasFocus && !activeNodes.has(node.id);
      const cls = ["rb-node-group", isDimmed ? "is-dimmed" : ""].filter(Boolean).join(" ");
      const strokeWidth = isSelected ? 2.4 : 1.3;
      const titleLabel = truncateText(node.label, 25);
      const subLabel = truncateText(node.sublabel, 31);

      return `
        <g
          class="${cls}"
          transform="translate(${x}, ${y})"
          data-node-id="${escapeHtml(node.id)}"
          data-action="select-node"
          data-payload="${escapeHtml(node.id)}"
        >
          <rect
            width="${width}"
            height="${height}"
            rx="8"
            fill="${acc.fill}"
            stroke="${isSelected ? "#f8fafc" : acc.stroke}"
            stroke-width="${strokeWidth}"
          />
          <rect x="8" y="8" width="52" height="15" rx="4" fill="${acc.tagBg}" />
          <text x="34" y="19" text-anchor="middle" fill="${acc.tagText}" font-size="9" font-weight="700" letter-spacing="0.05em">${escapeHtml(acc.tag)}</text>
          <text x="66" y="19.5" fill="#f1f5f9" font-size="11.5" font-weight="650">${escapeHtml(titleLabel)}</text>
          <text x="10" y="38" fill="#94a3b8" font-size="10.5">${escapeHtml(subLabel)}</text>
        </g>
      `;
    })
    .join("");

  const arrowKinds: ReadonlyArray<{ readonly kind: EdgeKind; readonly color: string }> = [
    { kind: "hub-extends", color: "#a78bfa" },
    { kind: "pack-extends", color: "#a78bfa" },
    { kind: "contains-pack", color: "#64748b" },
    { kind: "pack-rule", color: "#64748b" },
    { kind: "pack-policy", color: "#ef4444" },
    { kind: "subscribes", color: "#10b981" },
    { kind: "overrides", color: "#f59e0b" },
    { kind: "local-rule", color: "#64748b" },
    { kind: "local-policy", color: "#ef4444" },
    { kind: "projects-to", color: "#38bdf8" },
  ];

  const defsSvg = arrowKinds
    .map(
      (a) => `
        <marker id="rb-arrow-${a.kind}" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto-start-reverse">
          <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="${a.color}" />
        </marker>
      `,
    )
    .join("");

  return `
    <section class="rb-graph-panel" aria-label="Interactive Rulebook Network DAG">
      <div class="rb-graph-header">
        <div class="rb-legend">
          <span class="rb-legend-item"><span class="rb-legend-dot" style="background:#38bdf8"></span>Hub / Projection</span>
          <span class="rb-legend-item"><span class="rb-legend-dot" style="background:#a78bfa"></span>Pack / Extends</span>
          <span class="rb-legend-item"><span class="rb-legend-dot" style="background:#10b981"></span>Subscription / Repo</span>
          <span class="rb-legend-item"><span class="rb-legend-dot" style="background:#f59e0b"></span>Locked / Override</span>
          <span class="rb-legend-item"><span class="rb-legend-dot" style="background:#ef4444"></span>Exec Policy</span>
        </div>
        <div class="rb-actions-row">
          <button
            type="button"
            class="rb-btn rb-btn-sm${state.graphDetail === "macro" ? " rb-btn-primary" : ""}"
            data-action="set-graph-detail"
            data-payload="macro"
          >Architecture Flow</button>
          <button
            type="button"
            class="rb-btn rb-btn-sm${state.graphDetail === "full" ? " rb-btn-primary" : ""}"
            data-action="set-graph-detail"
            data-payload="full"
          >All Rules &amp; Policies (${snapshot.metrics.ruleCount + snapshot.metrics.policyCount})</button>
          <button type="button" class="rb-btn rb-btn-sm" data-action="zoom-in" title="Zoom In">+</button>
          <button type="button" class="rb-btn rb-btn-sm" data-action="zoom-out" title="Zoom Out">−</button>
          <button type="button" class="rb-btn rb-btn-sm" data-action="zoom-reset">Reset View</button>
        </div>
      </div>
      <div class="rb-graph-viewport" id="rb-graph-viewport">
        <svg
          class="rb-graph-svg"
          id="rb-graph-svg"
          viewBox="0 0 ${canvasWidth} ${canvasHeight}"
          preserveAspectRatio="xMidYMid meet"
        >
          <defs>${defsSvg}</defs>
          <g id="rb-graph-transform" transform="translate(${state.panX}, ${state.panY}) scale(${state.zoom})">
            ${colHeadersSvg}
            ${edgesSvg}
            ${nodesSvg}
          </g>
        </svg>
      </div>
    </section>
  `;
}

export function renderHubsOrganism(snapshot: DashboardSnapshot, state: DashboardUiState): string {
  const filtered = snapshot.hubs.filter((h) => {
    if (state.orgFilter && h.org !== state.orgFilter) return false;
    if (state.hubFilter && h.name !== state.hubFilter) return false;
    if (state.searchQuery.trim()) {
      const q = state.searchQuery.trim().toLowerCase();
      const hay = `${h.name} ${h.org} ${h.description} ${h.remote ?? ""} ${h.packs.map((p) => p.name).join(" ")}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (filtered.length === 0) {
    return `<div class="rb-card">No hubs match the active filters.</div>`;
  }
  return `<div class="rb-cards-grid">${filtered
    .map((h) => renderHubCardMolecule(h, state.expandedHubs.has(h.name)))
    .join("")}</div>`;
}

export function renderRulesAndPoliciesOrganism(
  snapshot: DashboardSnapshot,
  state: DashboardUiState,
): string {
  const q = state.searchQuery.trim().toLowerCase();
  const filteredRules = snapshot.rules.filter((r) => {
    if (state.orgFilter && r.org !== state.orgFilter) return false;
    if (state.hubFilter && r.originName !== state.hubFilter) return false;
    if (state.modeFilter && r.mode !== state.modeFilter) return false;
    if (state.lockedOnly && !r.locked) return false;
    if (q && !`${r.relPath} ${r.originName} ${r.description} ${r.body}`.toLowerCase().includes(q)) return false;
    return true;
  });

  const filteredPolicies = state.modeFilter
    ? []
    : snapshot.policies.filter((p) => {
        if (state.orgFilter && p.org !== state.orgFilter) return false;
        if (state.hubFilter && p.originName !== state.hubFilter) return false;
        if (state.lockedOnly && !p.locked) return false;
        if (q && !`${p.relPath} ${p.originName} ${p.description}`.toLowerCase().includes(q)) return false;
        return true;
      });

  const rows = [
    ...filteredPolicies.map(renderPolicyTableRowMolecule),
    ...filteredRules.map(renderRuleTableRowMolecule),
  ].join("");

  return `
    <div class="rb-table-wrap">
      <table class="rb-table">
        <thead>
          <tr>
            <th>Rule / Policy</th>
            <th>Origin Hub / Scope</th>
            <th>Mode</th>
            <th>Lock / Overrides</th>
            <th>Harnesses / Guards</th>
            <th>Budget Cost</th>
          </tr>
        </thead>
        <tbody>
          ${rows || `<tr><td colspan="6" style="color:var(--rb-text-tertiary)">No rules or policies match the active filters.</td></tr>`}
        </tbody>
      </table>
    </div>
  `;
}

export function renderWorkspacesOrganism(
  snapshot: DashboardSnapshot,
  state: DashboardUiState,
): string {
  const q = state.searchQuery.trim().toLowerCase();
  const filtered = snapshot.workspaces.filter((ws) => {
    if (state.orgFilter && ws.org !== state.orgFilter && ws.scope !== "global") return false;
    if (state.hubFilter && !ws.subscriptions.some((s) => s.name === state.hubFilter)) return false;
    if (q && !`${ws.name} ${ws.org} ${ws.path}`.toLowerCase().includes(q)) return false;
    return true;
  });

  if (filtered.length === 0) {
    return `<div class="rb-card">No workspaces match the active filters.</div>`;
  }
  return `<div class="rb-cards-grid">${filtered.map(renderWorkspaceCardMolecule).join("")}</div>`;
}

export function renderInspectorDrawerOrganism(
  snapshot: DashboardSnapshot,
  state: DashboardUiState,
  hostCaps: HostSurfaceCapabilities,
): string {
  if (!state.selectedNodeId) return "";
  const node = snapshot.graph.nodes.find((n) => n.id === state.selectedNodeId);
  if (!node) return "";

  const incoming = snapshot.graph.edges.filter((e) => e.to === node.id);
  const outgoing = snapshot.graph.edges.filter((e) => e.from === node.id);

  let detailsHtml = "";
  let filePathToOpen: string | null = null;
  let remoteUrlToOpen: string | null = null;

  if (node.kind === "rule") {
    const r = node.data as RuleView;
    if (r.sourceUri.startsWith("/")) filePathToOpen = r.sourceUri;
    detailsHtml = `
      <div class="rb-chip-wrap">
        ${renderModeBadge(r.mode)}
        ${r.locked ? renderBadge("locked: true", "warning") : ""}
        ${r.overrides ? renderBadge(`overrides ${r.overrides}`, "violet") : ""}
        ${renderBadge(`~${r.estimatedTokens} tokens (${r.bytes} B)`, "neutral")}
      </div>
      ${r.description ? `<div style="font-size:12px;color:var(--rb-text-secondary)">${escapeHtml(r.description)}</div>` : ""}
      <div class="rb-kv-list">
        <span class="rb-kv-key">Origin</span><span class="rb-kv-val">${escapeHtml(r.originName)} (${escapeHtml(r.org)})</span>
        <span class="rb-kv-key">Priority</span><span class="rb-kv-val">${r.priority}</span>
        ${r.paths.length > 0 ? `<span class="rb-kv-key">Globs</span><span class="rb-kv-val">${escapeHtml(r.paths.join(", "))}</span>` : ""}
        <span class="rb-kv-key">Harnesses</span><span class="rb-kv-val">${escapeHtml(r.harnesses ? r.harnesses.join(", ") : "all active")}</span>
        <span class="rb-kv-key">Source</span><span class="rb-kv-val">${escapeHtml(r.sourceUri)}</span>
      </div>
      ${r.body ? `<div><div style="font-size:11px;color:var(--rb-text-secondary);margin-bottom:4px;text-transform:uppercase">Markdown Body</div><pre class="rb-code-block">${escapeHtml(r.body)}</pre></div>` : ""}
    `;
  } else if (node.kind === "policy") {
    const p = node.data as PolicyView;
    if (p.sourceUri.startsWith("/")) filePathToOpen = p.sourceUri;
    detailsHtml = `
      <div class="rb-chip-wrap">
        ${renderBadge("executable policy", "danger")}
        ${p.locked ? renderBadge("locked: true", "warning") : ""}
        ${renderBadge(`${p.ruleCount} guard(s)`, "neutral")}
      </div>
      <div style="font-size:12px;color:var(--rb-text-secondary)">${escapeHtml(p.description)}</div>
      <pre class="rb-code-block">${escapeHtml(JSON.stringify(p.rules, null, 2))}</pre>
    `;
  } else if (node.kind === "hub") {
    const h = node.data as HubView;
    if (h.path) filePathToOpen = `${h.path}/rulebook-hub.json`;
    if (h.remote && h.remote.startsWith("http")) remoteUrlToOpen = h.remote.replace(/\.git$/i, "");
    detailsHtml = `
      <div class="rb-chip-wrap">
        ${renderBadge(`org: ${h.org}`, "neutral")}
        ${renderBadge(`transport: ${h.transport}`, "info")}
        ${h.isDefault ? renderBadge("defaultHub", "success") : ""}
      </div>
      ${h.description ? `<div style="font-size:12px;color:var(--rb-text-secondary)">${escapeHtml(h.description)}</div>` : ""}
      <div class="rb-kv-list">
        <span class="rb-kv-key">Remote</span><span class="rb-kv-val">${escapeHtml(h.remote || "—")}</span>
        <span class="rb-kv-key">Local Path</span><span class="rb-kv-val">${escapeHtml(h.path || "(streamed clonelessly)")}</span>
        <span class="rb-kv-key">Commit</span><span class="rb-kv-val">${escapeHtml(h.commit || "—")}</span>
        <span class="rb-kv-key">Default Packs</span><span class="rb-kv-val">${escapeHtml(h.defaultPacks.join(", "))}</span>
      </div>
    `;
  } else if (node.kind === "pack") {
    const pk = node.data as PackView;
    detailsHtml = `
      <div class="rb-chip-wrap">
        ${renderBadge(`hub: ${pk.hubName}`, "info")}
        ${pk.isDefault ? renderBadge("defaultPack", "success") : ""}
        ${pk.required ? renderBadge("requiredPack", "warning") : ""}
      </div>
      ${pk.description ? `<div style="font-size:12px;color:var(--rb-text-secondary)">${escapeHtml(pk.description)}</div>` : ""}
      ${pk.extends.length > 0 ? `<div style="font-size:12px"><strong>Extends:</strong> <code>${escapeHtml(pk.extends.join(", "))}</code></div>` : ""}
      <div>
        <div style="font-size:11px;color:var(--rb-text-secondary);margin-bottom:5px;text-transform:uppercase">Resolved Rules (${pk.resolvedRules.length})</div>
        <div class="rb-chip-wrap">
          ${pk.resolvedRules
            .map((r) => {
              const colon = r.indexOf(":");
              const target = colon > 0 ? `rule:${r.slice(0, colon)}:${r.slice(colon + 1)}` : `rule:${pk.hubName}:${r}`;
              return `<button type="button" class="rb-btn rb-btn-sm" data-action="select-node" data-payload="${escapeHtml(target)}">${escapeHtml(r)}</button>`;
            })
            .join("")}
        </div>
      </div>
    `;
  } else if (node.kind === "scope") {
    const ws = node.data as WorkspaceView;
    filePathToOpen = ws.configPath;
    detailsHtml = `
      <div class="rb-chip-wrap">
        ${renderBadge(ws.scope, "violet")}
        ${renderBadge(`${ws.effectiveRuleCount} effective rules`, "success")}
        ${renderBadge(`~${ws.agentsMdEstimatedTokens} tok`, "info")}
      </div>
      <div class="rb-kv-list">
        <span class="rb-kv-key">Path</span><span class="rb-kv-val">${escapeHtml(ws.path)}</span>
        <span class="rb-kv-key">Config</span><span class="rb-kv-val">${escapeHtml(ws.configPath)}</span>
        <span class="rb-kv-key">Harnesses</span><span class="rb-kv-val">${escapeHtml(ws.harnesses.join(", "))}</span>
      </div>
      <pre class="rb-code-block">${escapeHtml(JSON.stringify(ws.subscriptions, null, 2))}</pre>
    `;
  } else {
    detailsHtml = `<div style="font-size:12px;color:var(--rb-text-secondary)">${escapeHtml(node.sublabel)}</div>`;
  }

  const neighborButtons = (edgesList: readonly GraphEdge[], dir: "in" | "out"): string => {
    if (edgesList.length === 0) return "";
    const chips = edgesList
      .slice(0, 18)
      .map((e) => {
        const otherId = dir === "in" ? e.from : e.to;
        const otherNode = snapshot.graph.nodes.find((n) => n.id === otherId);
        const lbl = otherNode ? otherNode.label : otherId;
        return `<button type="button" class="rb-btn rb-btn-sm" data-action="select-node" data-payload="${escapeHtml(otherId)}">${escapeHtml(lbl)}</button>`;
      })
      .join("");
    return `
      <div>
        <div style="font-size:11px;color:var(--rb-text-secondary);margin-bottom:5px;text-transform:uppercase">${dir === "in" ? `Upstream Sources (${edgesList.length})` : `Downstream Consumers (${edgesList.length})`}</div>
        <div class="rb-chip-wrap">${chips}</div>
      </div>
    `;
  };

  return `
    <aside class="rb-inspector" aria-label="Selected node inspector">
      <div class="rb-inspector-head">
        <div>
          ${renderBadge(node.kind.toUpperCase(), "info")}
          <h3 class="rb-inspector-title">${escapeHtml(node.label)}</h3>
          <div style="font-size:11.5px;color:var(--rb-text-secondary)">${escapeHtml(node.sublabel)}</div>
        </div>
        ${renderButton({ label: "✕", actionAttr: "close-inspector", small: true })}
      </div>
      <div class="rb-actions-row">
        ${filePathToOpen && hostCaps.canOpenSidePaneFile
          ? renderButton({
              label: "Open File in Side Pane",
              actionAttr: "open-file",
              payloadAttr: filePathToOpen,
              small: true,
              primary: true,
            })
          : ""}
        ${remoteUrlToOpen
          ? renderButton({
              label: "Open on GitHub",
              actionAttr: "open-url",
              payloadAttr: remoteUrlToOpen,
              small: true,
            })
          : ""}
        ${hostCaps.canUpdateContext
          ? renderButton({
              label: "Attach to Chat",
              actionAttr: "attach-context",
              payloadAttr: node.id,
              small: true,
            })
          : ""}
      </div>
      ${detailsHtml}
      ${neighborButtons(incoming, "in")}
      ${neighborButtons(outgoing, "out")}
    </aside>
  `;
}
