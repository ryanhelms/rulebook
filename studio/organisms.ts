// Atomic Design Layer 3: Organisms — the Helms top bar and status bar, the operations floor (interactive
// SVG topology), the hubs grid, the rules & policies tables, the workspaces grid and the details panel.

import {
  escapeHtml,
  formatCount,
  formatCountNoun,
  renderButton,
  renderCloseButton,
  renderKind,
  renderLockedKind,
  renderMiniButton,
  renderModeKind,
  renderProductMark,
  renderStatusLight,
  renderTag,
  resolveHarnessIdentity,
  truncateText,
} from "./atoms.ts";
import {
  renderCopyBoxMolecule,
  renderDetailSegmentMolecule,
  renderEmptyMolecule,
  renderHubPanelMolecule,
  renderKeyValueMolecule,
  renderPolicyTableRowMolecule,
  renderRuleRefChipsMolecule,
  renderRuleTableRowMolecule,
  renderStatusNoteMolecule,
  renderStatusSegmentMolecule,
  renderWorkspacePanelMolecule,
  renderZoomSegmentMolecule,
} from "./molecules.ts";
import type { CopyBoxProps, KeyValueRow } from "./molecules.ts";
import { DASHBOARD_VIEWS } from "./types.ts";
import type {
  DashboardSnapshot,
  DashboardUiState,
  EdgeKind,
  GraphEdge,
  GraphNode,
  HostSurfaceCapabilities,
  NodeKind,
} from "./types.ts";

// ---- Shell chrome: top bar and status bar ------------------------------------------------------

/** The sticky top bar. The shell fills its slots in place, so the lights turn instead of being redrawn. */
export function renderTopBarOrganism(): string {
  const stations = DASHBOARD_VIEWS.map((v) => `<i class="nx-station" data-station="${v.id}"></i>`).join("");
  return `
    <header class="bar" id="rb-top" data-busy="false">
      <div class="rb-top-in">
        <h1 class="mark nx-brandmark">${renderProductMark()}<span>Rulebook</span></h1>
        <span class="label rb-top-tag">// network studio</span>
        <div class="rb-top-end">
          <p class="nx-conn" data-slot="network">network ${renderStatusLight("idle")}<b></b></p>
          <div class="tools"><button type="button" data-action="toggle-theme" data-slot="theme">Theme: <b>dark</b></button></div>
          <div class="actions" data-slot="actions"></div>
        </div>
      </div>
      <div class="nx-rail" data-slot="rail" aria-hidden="true">${stations}<i class="nx-rail-node"></i></div>
    </header>
  `;
}

/** The fixed status bar. Every segment prints a real state of this page, as a light and a word. */
export function renderStatusBarOrganism(): string {
  return `
    <aside class="status" aria-label="Session status">
      <div class="rb-status-in">
        ${renderStatusSegmentMolecule("// session", "session", false)}
        <span class="opt" data-slot="harnesses" hidden>harnesses <b data-harness-count></b><span class="nx-lights" data-harness-lights></span></span>
        ${renderStatusSegmentMolecule("network", "status-network", false)}
        ${renderStatusSegmentMolecule("hygiene", "hygiene", true)}
        <span class="clock">local time <b data-slot="clock">--:--:--</b></span>
        <span class="last">last: <span data-slot="last"><b>none</b></span></span>
      </div>
    </aside>
  `;
}

/** StatusNotes above the facts: a load or action failure, and the quick wins that are ready. */
export function renderNotesOrganism(state: DashboardUiState): string {
  const notes: string[] = [];
  if (state.error !== null) {
    notes.push(
      state.snapshot === null
        ? renderStatusNoteMolecule(
            "err",
            `The studio could not load the network. Check that the Rulebook server is running, then press Refresh. Detail: ${state.error}`,
          )
        : renderStatusNoteMolecule(
            "err",
            `The last action failed: ${state.error}. The numbers below are from the last good load. Press Refresh to try again.`,
          ),
    );
  }
  const opt = state.snapshot?.optimization;
  if (opt && opt.quickWinCount > 0) {
    const noun = formatCountNoun(opt.quickWinCount, "quick win");
    notes.push(
      renderStatusNoteMolecule(
        "info",
        `hygiene: ${opt.overallScore}/100 ${opt.grade}. ${noun} ${opt.quickWinCount === 1 ? "is" : "are"} ready. Press "Apply ${noun}" to apply ${opt.quickWinCount === 1 ? "it" : "them"}.`,
      ),
    );
  }
  return notes.join("");
}

// ---- Lineage: pure graph walk, shared with the shell's hover and selection focus ----------------

export interface LineageEdge {
  readonly id: string;
  readonly from: string;
  readonly to: string;
}

export interface LineageSet {
  readonly nodes: ReadonlySet<string>;
  readonly edges: ReadonlySet<string>;
}

function walkLineage(
  focusId: string,
  edges: readonly LineageEdge[],
  nextOf: (e: LineageEdge) => string,
  matchOf: (e: LineageEdge) => string,
  nodes: Set<string>,
  lit: Set<string>,
): void {
  const queue: string[] = [focusId];
  const seen = new Set<string>([focusId]);
  for (let curr = queue.shift(); curr !== undefined; curr = queue.shift()) {
    for (const e of edges) {
      if (matchOf(e) !== curr) continue;
      const next = nextOf(e);
      lit.add(e.id);
      nodes.add(next);
      if (!seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
}

/** Everything upstream and downstream of one node. */
export function computeLineage(focusId: string | null, edges: readonly LineageEdge[]): LineageSet {
  const nodes = new Set<string>();
  const lit = new Set<string>();
  if (focusId === null) return { nodes, edges: lit };
  nodes.add(focusId);
  walkLineage(focusId, edges, (e) => e.from, (e) => e.to, nodes, lit);
  walkLineage(focusId, edges, (e) => e.to, (e) => e.from, nodes, lit);
  return { nodes, edges: lit };
}

// ---- 01 // topology: the operations floor --------------------------------------------------------

interface PositionedNode {
  readonly node: GraphNode;
  readonly col: number;
  readonly row: number;
  readonly x: number;
  readonly y: number;
}

// The floor sits on the 32px Helms grid: a card is 7 cells by 56px, a column pitch is 10 cells.
const GRID = 32;
const NODE_W = GRID * 6;
const NODE_H = 56;
const COL_GAP = GRID * 2;
const ROW_PITCH = GRID * 2;
const PAD_X = GRID;
const PAD_Y = GRID * 2;
const MIN_W = GRID * 30;
const MIN_H = GRID * 17;

type RailTone = "accent" | "info" | "rose" | "success";

interface RailStyle {
  readonly rail: RailTone;
  readonly dashed: boolean;
  /** Sideways offset of the bend, so rails of different kinds do not share one trunk. */
  readonly lane: number;
}

const EDGE_RAILS: Readonly<Record<EdgeKind, RailStyle>> = {
  "contains-pack": { rail: "accent", dashed: false, lane: 0 },
  "pack-rule": { rail: "accent", dashed: false, lane: 0 },
  "local-rule": { rail: "accent", dashed: false, lane: 0 },
  "hub-extends": { rail: "info", dashed: true, lane: -12 },
  "pack-extends": { rail: "info", dashed: true, lane: -12 },
  overrides: { rail: "info", dashed: true, lane: -12 },
  "pack-policy": { rail: "rose", dashed: false, lane: 12 },
  "local-policy": { rail: "rose", dashed: false, lane: 12 },
  subscribes: { rail: "success", dashed: false, lane: 6 },
  "projects-to": { rail: "success", dashed: false, lane: 6 },
};

const RAIL_LEGEND: ReadonlyArray<{ readonly rail: RailTone; readonly dashed: boolean; readonly word: string }> = [
  { rail: "accent", dashed: false, word: "contains" },
  { rail: "info", dashed: true, word: "extends / overrides" },
  { rail: "rose", dashed: false, word: "policy" },
  { rail: "success", dashed: false, word: "subscribes / projects" },
];

interface NodeFace {
  readonly kind: string;
  readonly meta: string;
  readonly metaTone: "none" | "warn" | "live";
}

const NODE_FACES: Readonly<Record<NodeKind, (node: GraphNode) => NodeFace>> = {
  hub: (n) => ({ kind: "HUB", meta: n.isDefault ? "DEFAULT" : (n.transport ?? "").toUpperCase(), metaTone: "none" }),
  pack: (n) => ({ kind: "PACK", meta: n.isDefault ? "DEFAULT" : "", metaTone: "none" }),
  rule: (n) =>
    n.locked
      ? { kind: "RULE", meta: "LOCKED", metaTone: "warn" }
      : { kind: "RULE", meta: (n.mode === "on-demand" ? "auto" : (n.mode ?? "always")).toUpperCase(), metaTone: "none" },
  policy: (n) => ({ kind: "POLICY", meta: n.locked ? "LOCKED" : "", metaTone: n.locked ? "warn" : "none" }),
  scope: (n) => ({
    kind: n.isGlobal ? "GLOBAL" : "REPO",
    meta: n.isActiveWorkspace ? "ACTIVE" : "",
    metaTone: n.isActiveWorkspace ? "live" : "none",
  }),
  harness: () => ({ kind: "HARNESS", meta: "", metaTone: "none" }),
};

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

/** A square-cornered bus rail from one card to another, bent once in the gap beside the source. */
function routeRail(src: PositionedNode, dst: PositionedNode, lane: number): {
  readonly d: string;
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
} {
  const y1 = src.y + NODE_H / 2;
  const y2 = dst.y + NODE_H / 2;
  if (src.col === dst.col) {
    // Same column: loop out on the free side, further out for a longer hop.
    const outward = src.col === 0 ? -1 : 1;
    const x = outward < 0 ? src.x : src.x + NODE_W;
    const reach = outward * Math.min(GRID * 1.25, 14 + Math.abs(dst.row - src.row) * 4);
    return { d: `M${x} ${y1}H${x + reach}V${y2}H${x}`, x1: x, y1, x2: x, y2 };
  }
  const forward = src.col < dst.col;
  const x1 = forward ? src.x + NODE_W : src.x;
  const x2 = forward ? dst.x : dst.x + NODE_W;
  const bend = forward ? x1 + COL_GAP / 2 + lane : x1 - COL_GAP / 2 - lane;
  return { d: `M${x1} ${y1}H${bend}V${y2}H${x2}`, x1, y1, x2, y2 };
}

function renderNodeSvg(p: PositionedNode, sublabel: string): string {
  const { node } = p;
  const face = NODE_FACES[node.kind](node);
  const isHarness = node.kind === "harness";
  const identity = isHarness ? resolveHarnessIdentity(node.harnessId ?? node.label) : null;
  const textX = isHarness ? 46 : 12;
  const title = truncateText(node.label, isHarness ? 20 : 25);
  const sub = truncateText(sublabel, isHarness ? 22 : 28);
  const hostAttr = identity?.host ? ` data-host="${identity.host}"` : "";
  const tile = identity
    ? `<rect class="rb-node-tile" x="12" y="18" width="24" height="24" rx="0"/><path class="rb-node-facet" d="M12 18H36L12 42Z"/><text class="rb-node-ink" x="24" y="33.5" text-anchor="middle">${escapeHtml(identity.letters)}</text>`
    : "";
  const led =
    face.metaTone === "live"
      ? `<rect class="rb-node-led" x="${NODE_W - 18}" y="14" width="6" height="6" rx="0" transform="rotate(45 ${NODE_W - 15} 17)"/>`
      : "";
  const metaX = face.metaTone === "live" ? NODE_W - 26 : NODE_W - 12;
  const meta = face.meta
    ? `<text class="rb-node-meta" x="${metaX}" y="21" text-anchor="end"${face.metaTone === "none" ? "" : ` data-tone="${face.metaTone}"`}>${escapeHtml(face.meta)}</text>`
    : "";
  const aria = `${face.kind.toLowerCase()} ${node.label}${face.meta ? `, ${face.meta.toLowerCase()}` : ""}. ${sublabel}`;

  return `
    <g class="rb-node" data-node-id="${escapeHtml(node.id)}" data-kind="${node.kind}"${hostAttr} transform="translate(${p.x} ${p.y})" tabindex="0" role="button" aria-pressed="false" aria-label="${escapeHtml(aria)}" data-action="select-node" data-payload="${escapeHtml(node.id)}">
      <rect class="rb-node-card" width="${NODE_W}" height="${NODE_H}" rx="0"/>
      <rect class="rb-node-rail" width="${NODE_W}" height="2" rx="0"/>
      ${tile}
      <text class="rb-node-kind" x="${textX}" y="21">${escapeHtml(face.kind)}</text>
      ${meta}${led}
      <text class="rb-node-t" x="${textX}" y="37">${escapeHtml(title)}</text>
      <text class="rb-node-s" x="${textX}" y="49">${escapeHtml(sub)}</text>
    </g>
  `;
}

export function renderNetworkGraphOrganism(snapshot: DashboardSnapshot, state: DashboardUiState): string {
  const includeRuleLayer = state.graphDetail === "full" || Boolean(state.modeFilter || state.lockedOnly);
  const filteredNodes = snapshot.graph.nodes.filter((n) => {
    if (!includeRuleLayer && n.kind === "rule") return false;
    return matchesFilters(n, state);
  });
  const visibleIds = new Set<string>(filteredNodes.map((n) => n.id));
  const visibleEdges = snapshot.graph.edges.filter((e) => visibleIds.has(e.from) && visibleIds.has(e.to));

  const header = `
    <div class="panel-h">
      <span class="label">01 // network topology</span>
      <div class="rb-floor-tools">
        ${renderDetailSegmentMolecule(state.graphDetail, {
          macro: snapshot.graph.nodes.filter((n) => n.kind !== "rule").length,
          full: snapshot.graph.nodes.length,
        })}
        ${renderZoomSegmentMolecule()}
      </div>
    </div>
  `;

  if (filteredNodes.length === 0) {
    return `<section class="panel rb-block" aria-label="Network topology">${header}${renderEmptyMolecule("No nodes match the filters.", "Clear the filter, or pick another org, hub or mode.")}</section>`;
  }

  // Columns follow the graph layers. A layer with no nodes is left out.
  const colDefs: ReadonlyArray<{ readonly layer: number; readonly title: string }> = [
    { layer: 0, title: "hubs" },
    { layer: 1, title: "packs" },
    { layer: 2, title: includeRuleLayer ? "rules & policies" : "policies" },
    { layer: 3, title: "scopes" },
    { layer: 4, title: "harnesses" },
  ].filter((col) => filteredNodes.some((n) => n.layer === col.layer));

  const layerToCol = new Map<number, number>(colDefs.map((c, idx) => [c.layer, idx]));
  const columns: GraphNode[][] = colDefs.map(() => []);
  for (const n of filteredNodes) {
    columns[layerToCol.get(n.layer) ?? 0]?.push(n);
  }

  const tallest = Math.max(...columns.map((c) => c.length));
  const canvasH = Math.max(MIN_H, PAD_Y + tallest * ROW_PITCH + GRID);
  const canvasW = Math.max(MIN_W, PAD_X * 2 + colDefs.length * NODE_W + Math.max(0, colDefs.length - 1) * COL_GAP);

  const positions = new Map<string, PositionedNode>();
  columns.forEach((list, col) => {
    const x = PAD_X + col * (NODE_W + COL_GAP);
    // Every column starts at the top row, so the first screen of the floor shows the head of each layer.
    list.forEach((node, row) => {
      positions.set(node.id, { node, col, row, x, y: PAD_Y + row * ROW_PITCH });
    });
  });

  const headersSvg = colDefs
    .map((c, idx) => {
      const x = PAD_X + idx * (NODE_W + COL_GAP);
      return `<text class="rb-col-h" x="${x}" y="${GRID + 6}">// ${escapeHtml(c.title.toUpperCase())} <tspan class="rb-col-n">${columns[idx]?.length ?? 0}</tspan></text>`;
    })
    .join("");

  const usedRails = new Set<RailTone>();
  const railsSvg: string[] = [];
  const endsSvg: string[] = [];
  for (const edge of visibleEdges) {
    const src = positions.get(edge.from);
    const dst = positions.get(edge.to);
    if (!src || !dst) continue;
    const style = EDGE_RAILS[edge.kind];
    usedRails.add(style.rail);
    const route = routeRail(src, dst, style.lane);
    const attrs = `data-edge-id="${escapeHtml(edge.id)}" data-from="${escapeHtml(edge.from)}" data-to="${escapeHtml(edge.to)}" data-rail="${style.rail}"${style.dashed ? " data-dash" : ""}`;
    railsSvg.push(`<g class="rb-edge" ${attrs}><path class="rb-edge-path" d="${route.d}"/></g>`);
    // Ends are drawn above the cards: a square port where the rail arrives, and the round
    // signal node at both ends, which shows only while the rail is on a lit lineage.
    endsSvg.push(
      `<g class="rb-edge" ${attrs}><rect class="rb-edge-port" x="${route.x2 - 3}" y="${route.y2 - 3}" width="6" height="6" rx="0"/><circle class="rb-edge-dot" cx="${route.x1}" cy="${route.y1}" r="4"/><circle class="rb-edge-dot" cx="${route.x2}" cy="${route.y2}" r="4"/></g>`,
    );
  }

  const projectedScopes = (harnessNodeId: string): number =>
    snapshot.graph.edges.filter((e) => e.to === harnessNodeId && e.kind === "projects-to").length;
  const nodesSvg = [...positions.values()]
    .map((p) =>
      renderNodeSvg(
        p,
        p.node.kind === "harness" ? `${formatCountNoun(projectedScopes(p.node.id), "scope")} projected` : p.node.sublabel,
      ),
    )
    .join("");

  const legend = [
    ...RAIL_LEGEND.filter((k) => usedRails.has(k.rail)).map(
      (k) => `<li><i class="rb-key"${k.dashed ? " data-dash" : ""} style="--k:var(--${k.rail})"></i>${k.word}</li>`,
    ),
    `<li><i class="nx-node"></i>lineage</li>`,
  ].join("");

  return `
    <section class="panel rb-block" aria-label="Network topology">
      ${header}
      <ul class="rb-legend label" aria-label="Legend">${legend}</ul>
      <div class="rb-floor grid-bg" id="rb-graph-viewport">
        <svg id="rb-graph-svg" data-canvas-w="${canvasW}" data-canvas-h="${canvasH}" role="group" aria-label="Network graph: ${formatCountNoun(filteredNodes.length, "node")}, ${formatCountNoun(visibleEdges.length, "rail")}. Select a node to read its details.">
          <g id="rb-graph-transform">
            ${headersSvg}
            <g>${railsSvg.join("")}</g>
            <g>${nodesSvg}</g>
            <g>${endsSvg.join("")}</g>
          </g>
        </svg>
        <span class="rb-reg" data-c="tl" aria-hidden="true">+</span>
        <span class="rb-reg" data-c="tr" aria-hidden="true">+</span>
        <span class="rb-reg" data-c="bl" aria-hidden="true">+</span>
        <span class="rb-reg" data-c="br" aria-hidden="true">+</span>
        <p class="nx-coord" aria-hidden="true">cell <b data-coord-cell>0,0</b> · zoom <b data-coord-zoom>100%</b></p>
      </div>
    </section>
  `;
}

// ---- 02 // hubs ------------------------------------------------------------------------------------

export function renderHubsOrganism(snapshot: DashboardSnapshot, state: DashboardUiState): string {
  const q = state.searchQuery.trim().toLowerCase();
  const filtered = snapshot.hubs.filter((h) => {
    if (state.orgFilter && h.org !== state.orgFilter) return false;
    if (state.hubFilter && h.name !== state.hubFilter) return false;
    if (q) {
      const hay = `${h.name} ${h.org} ${h.description} ${h.remote ?? ""} ${h.packs.map((p) => p.name).join(" ")}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (filtered.length === 0) {
    return snapshot.hubs.length === 0
      ? renderEmptyMolecule("No hubs are registered.", "Run `rulebook hub init` or `rulebook hub register`, then press Refresh.")
      : renderEmptyMolecule("No hubs match the filters.", "Clear the filter, or pick another org or hub.");
  }
  return `<div class="rb-grid">${filtered
    .map((h, idx) => renderHubPanelMolecule(h, state.expandedHubs.has(h.name), idx))
    .join("")}</div>`;
}

// ---- 03 // rules & policies ------------------------------------------------------------------------

function renderTablePanel(label: string, countTag: string, head: readonly string[], rows: string, emptyText: string, index: number): string {
  const body = rows
    ? `<div class="scroll"><table class="stack"><thead><tr>${head.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table></div>`
    : `<div class="panel-b"><p class="rb-text">${escapeHtml(emptyText)}</p></div>`;
  return `<section class="panel rb-block" style="--i:${index}" aria-label="${escapeHtml(label)}"><div class="panel-h"><span class="label">// ${escapeHtml(label)}</span>${renderTag(countTag)}</div>${body}</section>`;
}

export function renderRulesAndPoliciesOrganism(snapshot: DashboardSnapshot, state: DashboardUiState): string {
  const q = state.searchQuery.trim().toLowerCase();
  const filteredRules = snapshot.rules.filter((r) => {
    if (state.orgFilter && r.org !== state.orgFilter) return false;
    if (state.hubFilter && r.originName !== state.hubFilter) return false;
    if (state.modeFilter && r.mode !== state.modeFilter) return false;
    if (state.lockedOnly && !r.locked) return false;
    if (q && !`${r.relPath} ${r.originName} ${r.description} ${r.body}`.toLowerCase().includes(q)) return false;
    return true;
  });

  // A policy has no mode, so a mode filter lists none.
  const filteredPolicies = state.modeFilter
    ? []
    : snapshot.policies.filter((p) => {
        if (state.orgFilter && p.org !== state.orgFilter) return false;
        if (state.hubFilter && p.originName !== state.hubFilter) return false;
        if (state.lockedOnly && !p.locked) return false;
        if (q && !`${p.relPath} ${p.originName} ${p.description}`.toLowerCase().includes(q)) return false;
        return true;
      });

  return [
    renderTablePanel(
      "executable policies",
      `${formatCount(filteredPolicies.length)} of ${formatCount(snapshot.policies.length)}`,
      ["Policy", "Text", "Origin", "Kind", "Lock", "Guards", "Bytes"],
      filteredPolicies.map(renderPolicyTableRowMolecule).join(""),
      state.modeFilter ? "A policy has no mode. Clear the mode filter to list policies." : "No policies match the filters.",
      0,
    ),
    renderTablePanel(
      "canonical rules",
      `${formatCount(filteredRules.length)} of ${formatCount(snapshot.rules.length)}`,
      ["Rule", "Text", "Origin", "Mode", "Lock", "Harnesses", "Tokens"],
      filteredRules.map(renderRuleTableRowMolecule).join(""),
      "No rules match the filters.",
      1,
    ),
  ].join("");
}

// ---- 04 // workspaces ------------------------------------------------------------------------------

export function renderWorkspacesOrganism(snapshot: DashboardSnapshot, state: DashboardUiState): string {
  const q = state.searchQuery.trim().toLowerCase();
  const filtered = snapshot.workspaces.filter((ws) => {
    if (state.orgFilter && ws.org !== state.orgFilter && ws.scope !== "global") return false;
    if (state.hubFilter && !ws.subscriptions.some((s) => s.name === state.hubFilter)) return false;
    if (q && !`${ws.name} ${ws.org} ${ws.path}`.toLowerCase().includes(q)) return false;
    return true;
  });

  if (filtered.length === 0) {
    return renderEmptyMolecule("No workspaces match the filters.", "Clear the filter, or pick another org or hub.");
  }
  return `<div class="rb-grid">${filtered.map(renderWorkspacePanelMolecule).join("")}</div>`;
}

// ---- Details panel ---------------------------------------------------------------------------------

interface InspectorDetail {
  readonly chipsHtml: string;
  readonly description: string;
  readonly rows: readonly KeyValueRow[];
  readonly copies: readonly CopyBoxProps[];
  readonly code: { readonly label: string; readonly text: string } | null;
  readonly extraHtml: string;
  readonly filePath: string | null;
  readonly remoteUrl: string | null;
}

const EMPTY_DETAIL: InspectorDetail = {
  chipsHtml: "",
  description: "",
  rows: [],
  copies: [],
  code: null,
  extraHtml: "",
  filePath: null,
  remoteUrl: null,
};

type InspectorDetailBuilder = (node: GraphNode, snapshot: DashboardSnapshot) => InspectorDetail;

/** One builder for each node kind. Each reads its typed record from the snapshot by id. */
const INSPECTOR_DETAILS: Readonly<Record<NodeKind, InspectorDetailBuilder>> = {
  rule: (node, snapshot) => {
    const r = snapshot.rules.find((x) => x.id === node.id);
    if (!r) return { ...EMPTY_DETAIL, description: node.sublabel };
    return {
      ...EMPTY_DETAIL,
      chipsHtml: `${renderModeKind(r.mode)}${r.locked ? renderLockedKind() : ""}${r.overrides ? renderKind(`overrides ${r.overrides}`) : ""}`,
      description: r.description,
      rows: [
        { key: "origin", value: `${r.originName} (${r.org})` },
        { key: "priority", value: String(r.priority) },
        ...(r.paths.length > 0 ? [{ key: "globs", value: r.paths.join(", "), mono: true }] : []),
        { key: "harnesses", value: r.harnesses ? r.harnesses.join(", ") : "all" },
        { key: "size", value: `${formatCount(r.bytes)} B · ${formatCount(r.lines)} lines · ~${formatCount(r.estimatedTokens)} tok` },
      ],
      copies: [{ id: "rb-copy-source", label: "path", value: r.sourceUri }],
      code: r.body ? { label: "markdown", text: r.body } : null,
      filePath: r.sourceUri.startsWith("/") ? r.sourceUri : null,
    };
  },
  policy: (node, snapshot) => {
    const p = snapshot.policies.find((x) => x.id === node.id);
    if (!p) return { ...EMPTY_DETAIL, description: node.sublabel };
    return {
      ...EMPTY_DETAIL,
      chipsHtml: `${renderKind("policy", "policy")}${p.locked ? renderLockedKind() : ""}`,
      description: p.description,
      rows: [
        { key: "origin", value: `${p.originName} (${p.org})` },
        { key: "guards", value: formatCount(p.ruleCount) },
        { key: "size", value: `${formatCount(p.bytes)} B` },
      ],
      copies: [{ id: "rb-copy-source", label: "path", value: p.sourceUri }],
      code: { label: "guards", text: JSON.stringify(p.rules, null, 2) },
      filePath: p.sourceUri.startsWith("/") ? p.sourceUri : null,
    };
  },
  hub: (node, snapshot) => {
    const h = snapshot.hubs.find((x) => x.id === node.id);
    if (!h) return { ...EMPTY_DETAIL, description: node.sublabel };
    return {
      ...EMPTY_DETAIL,
      chipsHtml: `${renderTag(h.transport)}${h.isDefault ? renderTag("default hub", "accent") : ""}`,
      description: h.description,
      rows: [
        { key: "org", value: h.org },
        { key: "commit", value: h.commit ?? "none", mono: true },
        { key: "default packs", value: h.defaultPacks.length > 0 ? h.defaultPacks.join(", ") : "none" },
        { key: "extends", value: h.extends.length > 0 ? h.extends.map((e) => e.name).join(", ") : "none" },
        { key: "packs", value: formatCount(h.packCount) },
        { key: "rules", value: formatCount(h.ruleCount) },
        { key: "policies", value: formatCount(h.policyCount) },
      ],
      copies: [
        ...(h.path ? [{ id: "rb-copy-path", label: "path", value: h.path }] : []),
        ...(h.remote ? [{ id: "rb-copy-remote", label: "remote", value: h.remote }] : []),
      ],
      extraHtml: h.error ? renderStatusNoteMolecule("err", `Hub ${h.name} did not load: ${h.error}`) : "",
      filePath: h.path ? `${h.path}/rulebook-hub.json` : null,
      remoteUrl: h.remote && h.remote.startsWith("http") ? h.remote.replace(/\.git$/i, "") : null,
    };
  },
  pack: (node, snapshot) => {
    const pk = snapshot.hubs.flatMap((h) => h.packs).find((x) => x.id === node.id);
    if (!pk) return { ...EMPTY_DETAIL, description: node.sublabel };
    return {
      ...EMPTY_DETAIL,
      chipsHtml: `${pk.isDefault ? renderTag("default", "accent") : ""}${pk.required ? renderTag("required", "todo") : ""}${pk.resolvedPolicies.map((p) => renderKind(p, "policy")).join("")}`,
      description: pk.description,
      rows: [
        { key: "hub", value: pk.hubName },
        { key: "extends", value: pk.extends.length > 0 ? pk.extends.join(", ") : "none" },
        { key: "rules", value: `${formatCount(pk.resolvedRules.length)} resolved · ${formatCount(pk.directRules.length)} direct` },
        { key: "policies", value: `${formatCount(pk.resolvedPolicies.length)} resolved · ${formatCount(pk.directPolicies.length)} direct` },
      ],
      copies: [{ id: "rb-copy-id", label: "id", value: pk.id }],
      extraHtml:
        pk.resolvedRules.length > 0
          ? `<section class="nx-sec"><h3 class="label">// resolved rules <b>${pk.resolvedRules.length}</b></h3><div class="rb-chips">${renderRuleRefChipsMolecule(pk.resolvedRules, pk.hubName)}</div></section>`
          : "",
    };
  },
  scope: (node, snapshot) => {
    const ws = snapshot.workspaces.find((x) => x.id === node.id);
    if (!ws) return { ...EMPTY_DETAIL, description: node.sublabel };
    return {
      ...EMPTY_DETAIL,
      chipsHtml: `${renderTag(ws.scope)}${ws.isActiveWorkspace ? renderTag("active", "accent") : ""}`,
      rows: [
        { key: "org", value: ws.org },
        { key: "active rules", value: formatCount(ws.effectiveRuleCount) },
        { key: "local rules", value: formatCount(ws.localRuleCount) },
        { key: "local policies", value: formatCount(ws.localPolicyCount) },
        { key: "AGENTS.md", value: `${formatCount(ws.agentsMdBytes)} / ${formatCount(ws.maxBytesCap)} B · ~${formatCount(ws.agentsMdEstimatedTokens)} tok` },
        { key: "harnesses", value: ws.harnesses.length > 0 ? ws.harnesses.join(", ") : "none" },
      ],
      copies: [
        { id: "rb-copy-path", label: "path", value: ws.path },
        { id: "rb-copy-config", label: "config", value: ws.configPath },
      ],
      code: { label: "subscriptions", text: JSON.stringify(ws.subscriptions, null, 2) },
      filePath: ws.configPath,
    };
  },
  harness: (node, snapshot) => {
    const scopes = snapshot.graph.edges.filter((e) => e.to === node.id && e.kind === "projects-to").length;
    return {
      ...EMPTY_DETAIL,
      rows: [
        { key: "harness", value: node.harnessId ?? node.label },
        { key: "scopes projected", value: formatCount(scopes) },
      ],
      copies: [{ id: "rb-copy-id", label: "id", value: node.id }],
    };
  },
};

const NEIGHBOUR_LIMIT = 18;

function renderNeighbours(snapshot: DashboardSnapshot, edges: readonly GraphEdge[], dir: "in" | "out"): string {
  if (edges.length === 0) return "";
  const chips = edges
    .slice(0, NEIGHBOUR_LIMIT)
    .map((e) => {
      const otherId = dir === "in" ? e.from : e.to;
      const other = snapshot.graph.nodes.find((n) => n.id === otherId);
      return renderMiniButton({ label: other ? other.label : otherId, action: "select-node", payload: otherId, raw: true, title: e.kind });
    })
    .join("");
  const more = edges.length > NEIGHBOUR_LIMIT ? `<span class="label">+${edges.length - NEIGHBOUR_LIMIT} more</span>` : "";
  return `<section class="nx-sec"><h3 class="label">// ${dir === "in" ? "upstream" : "downstream"} <b>${edges.length}</b></h3><div class="rb-chips">${chips}${more}</div></section>`;
}

/** The body of the 344px details panel, or an empty string when nothing is selected. */
export function renderInspectorOrganism(
  snapshot: DashboardSnapshot,
  state: DashboardUiState,
  hostCaps: HostSurfaceCapabilities,
): string {
  if (!state.selectedNodeId) return "";
  const node = snapshot.graph.nodes.find((n) => n.id === state.selectedNodeId);
  if (!node) return "";

  const detail = INSPECTOR_DETAILS[node.kind](node, snapshot);
  const incoming = snapshot.graph.edges.filter((e) => e.to === node.id);
  const outgoing = snapshot.graph.edges.filter((e) => e.from === node.id);

  // No primary button here: the one filled action of the view is in the top bar.
  const actions = [
    detail.filePath && hostCaps.canOpenSidePaneFile
      ? renderButton({ label: "Open in side pane", action: "open-file", payload: detail.filePath })
      : "",
    hostCaps.canUpdateContext ? renderButton({ label: "Attach to chat", action: "attach-context", payload: node.id }) : "",
    detail.remoteUrl ? renderButton({ label: "Open remote", action: "open-url", payload: detail.remoteUrl }) : "",
  ].join("");

  return `
    <div class="panel-h">
      <span class="label">// details</span>
      ${renderTag(node.kind, "accent")}
      ${renderCloseButton("close-inspector", "Close details")}
    </div>
    <div class="rb-inspector-scroll" tabindex="-1">
      <section class="nx-sec">
        <h2 class="nx-sec-t">${escapeHtml(node.label)}</h2>
        <p class="rb-path">${escapeHtml(node.id)}</p>
        ${detail.chipsHtml ? `<div class="rb-chips">${detail.chipsHtml}</div>` : ""}
        ${detail.description ? `<p class="rb-text">${escapeHtml(detail.description)}</p>` : ""}
      </section>
      ${detail.rows.length > 0 ? `<section class="nx-sec"><h3 class="label">// facts</h3>${renderKeyValueMolecule(detail.rows)}</section>` : ""}
      ${detail.copies.length > 0 ? `<section class="nx-sec">${detail.copies.map(renderCopyBoxMolecule).join("")}</section>` : ""}
      ${detail.extraHtml}
      ${detail.code ? `<section class="nx-sec"><h3 class="label">// ${escapeHtml(detail.code.label)}</h3><pre class="rb-code" tabindex="0">${escapeHtml(detail.code.text)}</pre></section>` : ""}
      ${renderNeighbours(snapshot, incoming, "in")}
      ${renderNeighbours(snapshot, outgoing, "out")}
      ${actions ? `<section class="nx-sec"><h3 class="label">// actions</h3><div class="actions">${actions}</div></section>` : ""}
    </div>
  `;
}
