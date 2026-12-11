// Atomic Design Layer 2: Molecules — Helms Facts, SegmentedControl + filters, StatusNote, InstallCommand-style
// copy box, key-value rows, hub and workspace Panels, and DataTable rows. Molecules compose atoms only.

import {
  escapeHtml,
  formatCount,
  formatCountNoun,
  readBudget,
  renderAvatar,
  renderBudgetMeter,
  renderButton,
  renderKind,
  renderLockedKind,
  renderMiniButton,
  renderModeKind,
  renderSelectLink,
  renderStateLine,
  renderStatusLight,
  renderTag,
  resolveHarnessIdentity,
  truncateText,
} from "./atoms.ts";
import { DASHBOARD_VIEWS } from "./types.ts";
import type {
  DashboardMetrics,
  DashboardUiState,
  FilterKey,
  GraphDetailLevel,
  HubView,
  NetworkLinkWord,
  PackView,
  PolicyView,
  RuleView,
  StatusLightState,
  WorkspaceView,
} from "./types.ts";

// ---- Readings: pure selectors that turn state into a light and its word ----------------------

export interface LightReading<TWord extends string = string> {
  readonly state: StatusLightState;
  readonly word: TWord;
}

/** `network`: busy while a request is in flight, error when the last one failed, warn while reconnecting, live otherwise. */
export function readNetworkLink(state: DashboardUiState): LightReading<NetworkLinkWord> {
  if (state.loading || state.busyAction !== null) return { state: "busy", word: "busy" };
  if (state.error !== null || state.snapshot === null) return { state: "fail", word: "error" };
  if (state.liveLink === "reconnecting") return { state: "warn", word: "reconnecting" };
  return { state: "live", word: "live" };
}

/** `// session`: live while this session runs an action, idle otherwise. */
export function readSession(state: DashboardUiState): LightReading<"live" | "idle"> {
  return state.loading || state.busyAction !== null
    ? { state: "live", word: "live" }
    : { state: "idle", word: "idle" };
}

/** `hygiene`: the scorecard's own score and grade. */
export function readHygiene(metrics: DashboardMetrics): LightReading {
  const state: StatusLightState = metrics.overallScore >= 90 ? "ok" : metrics.overallScore >= 70 ? "warn" : "fail";
  return { state, word: `${metrics.overallScore}/100 ${metrics.grade}` };
}

/** A workspace is `active` when it is the open one, `synced` when its AGENTS.md projection is on disk. */
export function readWorkspace(ws: WorkspaceView): LightReading<"active" | "synced" | "no projection"> {
  if (ws.isActiveWorkspace) return { state: "live", word: "active" };
  if (ws.agentsMdBytes > 0) return { state: "ok", word: "synced" };
  return { state: "idle", word: "no projection" };
}

// ---- Facts -----------------------------------------------------------------------------------

interface FactView {
  readonly label: string;
  readonly value: number;
  readonly extraHtml?: string;
}

/** A hairline strip of real numbers from `snapshot.metrics`. The numbers count up once, on first load. */
export function renderFactsMolecule(metrics: DashboardMetrics): string {
  const facts: readonly FactView[] = [
    { label: "hubs", value: metrics.hubCount },
    { label: "packs", value: metrics.packCount },
    { label: "canonical rules", value: metrics.ruleCount },
    { label: "locked", value: metrics.lockedRuleCount },
    { label: "policies", value: metrics.policyCount },
    { label: "workspaces", value: metrics.workspaceCount },
    {
      label: "hygiene / 100",
      value: metrics.overallScore,
      extraHtml: renderTag(`grade ${metrics.grade}`, metrics.overallScore >= 90 ? "ok" : "todo"),
    },
  ];
  return facts
    .map(
      (f) =>
        `<div><span class="rb-fact-n"><b class="t-stat" data-count="${f.value}">${formatCount(f.value)}</b>${f.extraHtml ?? ""}</span><span class="label">${escapeHtml(f.label)}</span></div>`,
    )
    .join("");
}

// ---- Top bar actions --------------------------------------------------------------------------

const BUSY_LABELS: Readonly<Record<string, string>> = {
  sync: "Syncing",
  optimize: "Applying",
  refresh: "Refreshing",
};

/** Exactly one primary action: `Apply N quick wins` when there are quick wins, else `Sync projections`. */
export function renderTopActionsMolecule(state: DashboardUiState): string {
  const quickWinCount = state.snapshot?.optimization.quickWinCount ?? 0;
  const busy = state.busyAction !== null;
  const label = (key: string, idle: string): string => (state.busyAction === key ? (BUSY_LABELS[key] ?? idle) : idle);
  const buttons: string[] = [
    renderButton({
      label: label("sync", "Sync projections"),
      action: "sync-all",
      variant: quickWinCount === 0 ? "primary" : "secondary",
      disabled: busy,
    }),
  ];
  if (quickWinCount > 0) {
    buttons.push(
      renderButton({
        label: label("optimize", `Apply ${formatCountNoun(quickWinCount, "quick win")}`),
        action: "optimize-safe",
        variant: "primary",
        disabled: busy,
      }),
    );
  }
  buttons.push(renderButton({ label: label("refresh", "Refresh"), action: "refresh", disabled: busy }));
  return buttons.join("");
}

// ---- Control bar: SegmentedControl for the views, then the filters ---------------------------

interface FilterSelectProps {
  readonly key: FilterKey;
  readonly label: string;
  readonly allLabel: string;
  readonly options: readonly string[];
  readonly selected: string;
}

function renderFilterSelect(props: FilterSelectProps): string {
  const options = [
    `<option value="">${escapeHtml(props.allLabel)}</option>`,
    ...props.options.map(
      (o) => `<option value="${escapeHtml(o)}"${props.selected === o ? " selected" : ""}>${escapeHtml(o)}</option>`,
    ),
  ].join("");
  return `<label class="rb-filter"><span class="label">${escapeHtml(props.label)}</span><select id="rb-${props.key}-select" class="input sm" data-filter="${props.key}">${options}</select></label>`;
}

const RULE_MODES: readonly string[] = ["always", "glob", "on-demand", "manual"];

export function renderControlBarMolecule(
  state: DashboardUiState,
  orgs: readonly string[],
  hubNames: readonly string[],
): string {
  const tabs = DASHBOARD_VIEWS.map(
    (v) =>
      `<button type="button" data-action="set-tab" data-payload="${v.id}" aria-pressed="${state.tab === v.id ? "true" : "false"}">${v.number} // ${escapeHtml(v.label)}</button>`,
  ).join("");

  return `
    <div class="nx-seg" role="group" aria-label="View" data-views>${tabs}</div>
    <div class="rb-filters">
      <label class="rb-filter"><span class="label">filter</span><input type="search" id="rb-search-input" class="input sm" placeholder="hub, pack, rule, repo" autocomplete="off" spellcheck="false" /></label>
      ${renderFilterSelect({ key: "org", label: "org", allLabel: "all", options: orgs, selected: state.orgFilter })}
      ${renderFilterSelect({ key: "hub", label: "hub", allLabel: "all", options: hubNames, selected: state.hubFilter })}
      ${renderFilterSelect({ key: "mode", label: "mode", allLabel: "all", options: RULE_MODES, selected: state.modeFilter })}
      ${renderMiniButton({ label: "Locked only", action: "toggle-locked", pressed: state.lockedOnly })}
    </div>
  `;
}

export interface DetailCounts {
  readonly macro: number;
  readonly full: number;
}

/** `Macro` hides the rule layer, `Full` shows every node. Each count says how many nodes that choice shows. */
export function renderDetailSegmentMolecule(detail: GraphDetailLevel, counts: DetailCounts): string {
  const button = (id: GraphDetailLevel, label: string, count: number): string =>
    `<button type="button" data-action="set-graph-detail" data-payload="${id}" aria-pressed="${detail === id ? "true" : "false"}">${label} <b>${formatCount(count)}</b></button>`;
  return `<div class="nx-seg" role="group" aria-label="Detail">${button("macro", "Macro", counts.macro)}${button("full", "Full", counts.full)}</div>`;
}

/** `−` `100%` `+`. The shell prints the live zoom in the middle button, so panning never redraws the floor. */
export function renderZoomSegmentMolecule(): string {
  return `<div class="nx-seg rb-zoom" role="group" aria-label="Zoom"><button type="button" data-action="zoom-out" aria-label="Zoom out">−</button><button type="button" data-action="zoom-reset" aria-label="Reset zoom to 100%" data-zoom-label>100%</button><button type="button" data-action="zoom-in" aria-label="Zoom in">+</button></div>`;
}

// ---- Feedback ---------------------------------------------------------------------------------

export type StatusNoteTone = "plain" | "info" | "ok" | "warn" | "err";

/** A StatusNote: one or two literal sentences with a 2px coloured bar on the left edge. */
export function renderStatusNoteMolecule(tone: StatusNoteTone, text: string): string {
  const toneAttr = tone === "plain" ? "" : ` data-tone="${tone}"`;
  const role = tone === "err" ? ` role="alert"` : "";
  return `<p class="status-note"${toneAttr}${role}>${escapeHtml(text)}</p>`;
}

export function renderEmptyMolecule(title: string, text: string): string {
  return `<div class="nx-empty"><h3>${escapeHtml(title)}</h3><p>${escapeHtml(text)}</p></div>`;
}

export function renderLoadingMolecule(): string {
  return `<div class="nx-skel" aria-hidden="true"><i style="--i:0"></i><i style="--i:1"></i><i style="--i:2"></i></div><p class="nx-sr">Loading the network.</p>`;
}

// ---- Details panel pieces ---------------------------------------------------------------------

export interface KeyValueRow {
  readonly key: string;
  readonly value: string;
  readonly mono?: boolean;
}

export function renderKeyValueMolecule(rows: readonly KeyValueRow[]): string {
  if (rows.length === 0) return "";
  const body = rows
    .map(
      (r) =>
        `<div><dt>${escapeHtml(r.key)}</dt><dd${r.mono ? ` class="mono"` : ""}>${escapeHtml(r.value)}</dd></div>`,
    )
    .join("");
  return `<dl class="nx-kv">${body}</dl>`;
}

export interface CopyBoxProps {
  /** Unique within the panel: the Copy button points at it. */
  readonly id: string;
  /** What is copied, in one word: `path`, `uri`, `remote`. It prints in `last: copied path`. */
  readonly label: string;
  readonly value: string;
}

/** An InstallCommand-style box: the value in a code box with a Copy button. */
export function renderCopyBoxMolecule(props: CopyBoxProps): string {
  return `<div class="rb-stack"><span class="label">${escapeHtml(props.label)}</span><div class="install"><code id="${escapeHtml(props.id)}">${escapeHtml(props.value)}</code><button type="button" data-action="copy" data-payload="${escapeHtml(props.id)}" data-copy-label="${escapeHtml(props.label)}" aria-label="Copy ${escapeHtml(props.label)}">Copy</button></div></div>`;
}

// ---- 02 // hubs --------------------------------------------------------------------------------

function ruleNodeIdFromRef(ref: string, hubName: string): string {
  const colon = ref.indexOf(":");
  return colon > 0 ? `rule:${ref.slice(0, colon)}:${ref.slice(colon + 1)}` : `rule:${hubName}:${ref}`;
}

/** Chips that select a pack's resolved rules. Shared by the hub panel and the details panel. */
export function renderRuleRefChipsMolecule(refs: readonly string[], hubName: string): string {
  return refs
    .map((r) =>
      renderMiniButton({ label: r, action: "select-node", payload: ruleNodeIdFromRef(r, hubName), raw: true }),
    )
    .join("");
}

function renderPackBox(pack: PackView): string {
  const counts = [
    formatCountNoun(pack.resolvedRules.length, "rule"),
    ...(pack.resolvedPolicies.length > 0 ? [formatCountNoun(pack.resolvedPolicies.length, "policy", "policies")] : []),
  ].join(" · ");
  const policies =
    pack.resolvedPolicies.length > 0
      ? `<div class="rb-chips">${pack.resolvedPolicies.map((p) => renderKind(p, "policy")).join("")}</div>`
      : "";
  return `
    <div class="rb-pack" data-node-id="${escapeHtml(pack.id)}">
      <div class="rb-row split">
        <span class="rb-row"><span class="rb-pack-n">${renderSelectLink(pack.name, pack.id)}</span>${pack.isDefault ? renderTag("default", "accent") : ""}${pack.required ? renderTag("required", "todo") : ""}</span>
        <span class="label">${escapeHtml(counts)}</span>
      </div>
      ${pack.extends.length > 0 ? `<p class="rb-path">extends: ${escapeHtml(pack.extends.join(", "))}</p>` : ""}
      ${pack.description ? `<p class="rb-text">${escapeHtml(pack.description)}</p>` : ""}
      ${policies}
    </div>
  `;
}

function renderHubRuleRow(rule: RuleView): string {
  return `
    <tr data-node-id="${escapeHtml(rule.id)}" data-action="select-node" data-payload="${escapeHtml(rule.id)}">
      <td data-l="rule">${renderSelectLink(rule.relPath, rule.id)}</td>
      <td data-l="mode">${renderModeKind(rule.mode)}</td>
      <td data-l="lock">${rule.locked ? renderLockedKind() : "open"}</td>
      <td data-l="tokens" class="num">~${formatCount(rule.estimatedTokens)}</td>
    </tr>
  `;
}

export function renderHubPanelMolecule(hub: HubView, expanded: boolean, index: number): string {
  const transport = hub.existsLocally && hub.transport !== "local" ? `${hub.transport} + local` : hub.transport;
  const facts: ReadonlyArray<readonly [string, string]> = [
    ["remote", hub.remote ?? "none"],
    ["commit", hub.commit ?? "none"],
    ["extends", hub.extends.length > 0 ? hub.extends.map((e) => e.name).join(", ") : "none"],
    ["packs", formatCount(hub.packCount)],
    ["rules", formatCount(hub.ruleCount)],
    ["policies", formatCount(hub.policyCount)],
  ];
  const factsHtml = facts
    .map(([k, v]) => `<div><dt>${k}</dt><dd${k === "remote" || k === "commit" ? ` class="mono"` : ""}>${escapeHtml(v)}</dd></div>`)
    .join("");
  const packsHtml =
    hub.packs.length > 0
      ? `<div class="rb-packs">${hub.packs.map(renderPackBox).join("")}</div>`
      : `<p class="rb-text">packs: none</p>`;
  const rulesHtml =
    hub.rules.length === 0
      ? ""
      : `
        <div class="rb-row">${renderMiniButton({
          label: expanded ? "Hide rules" : `Show ${formatCountNoun(hub.rules.length, "rule")}`,
          action: "toggle-hub-expand",
          payload: hub.name,
          expanded,
        })}</div>
        ${
          expanded
            ? `<div class="tbl scroll"><table class="stack"><thead><tr><th>Rule</th><th>Mode</th><th>Lock</th><th>Tokens</th></tr></thead><tbody>${hub.rules.map(renderHubRuleRow).join("")}</tbody></table></div>`
            : ""
        }
      `;

  return `
    <article class="panel card rb-block" style="--i:${index}" data-node-id="${escapeHtml(hub.id)}" aria-label="Hub ${escapeHtml(hub.name)}">
      <div class="panel-h"><span class="label">// ${escapeHtml(hub.org)} · ${escapeHtml(hub.name)}</span>${renderTag(transport)}</div>
      <div class="panel-b rb-stack">
        <div class="rb-row"><h3 class="rb-panel-t">${renderSelectLink(hub.name, hub.id)}</h3>${hub.isDefault ? renderTag("default hub", "accent") : ""}</div>
        ${hub.description ? `<p class="rb-text">${escapeHtml(hub.description)}</p>` : ""}
        <dl class="nx-kv-row">${factsHtml}</dl>
        ${hub.error ? renderStatusNoteMolecule("err", `Hub ${hub.name} did not load: ${hub.error}`) : ""}
        ${packsHtml}
        ${rulesHtml}
      </div>
    </article>
  `;
}

// ---- 03 // rules & policies -------------------------------------------------------------------

export function renderRuleTableRowMolecule(rule: RuleView): string {
  const harnesses = rule.harnesses ? rule.harnesses.join(", ") : "all";
  return `
    <tr data-node-id="${escapeHtml(rule.id)}" data-action="select-node" data-payload="${escapeHtml(rule.id)}">
      <td data-l="rule">${renderSelectLink(rule.relPath, rule.id)}</td>
      <td data-l="text"><div class="rb-cell-text">${escapeHtml(rule.description || "none")}</div></td>
      <td data-l="origin">${renderTag(truncateText(rule.originName, 28))}</td>
      <td data-l="mode">${renderModeKind(rule.mode)}</td>
      <td data-l="lock"><span class="rb-chips">${rule.locked ? renderLockedKind() : "open"}${rule.overrides ? renderKind(`overrides ${truncateText(rule.overrides, 28)}`) : ""}</span></td>
      <td data-l="harnesses">${escapeHtml(harnesses)}</td>
      <td data-l="tokens" class="num">~${formatCount(rule.estimatedTokens)}</td>
    </tr>
  `;
}

export function renderPolicyTableRowMolecule(pol: PolicyView): string {
  return `
    <tr data-node-id="${escapeHtml(pol.id)}" data-action="select-node" data-payload="${escapeHtml(pol.id)}">
      <td data-l="policy">${renderSelectLink(pol.relPath, pol.id)}</td>
      <td data-l="text"><div class="rb-cell-text">${escapeHtml(pol.description || "none")}</div></td>
      <td data-l="origin">${renderTag(truncateText(pol.originName, 28))}</td>
      <td data-l="kind">${renderKind("policy", "policy")}</td>
      <td data-l="lock">${pol.locked ? renderLockedKind() : "open"}</td>
      <td data-l="guards" class="num">${formatCount(pol.ruleCount)}</td>
      <td data-l="bytes" class="num">${formatCount(pol.bytes)}</td>
    </tr>
  `;
}

// ---- 04 // workspaces --------------------------------------------------------------------------

/** Harness tiles with the harness name and its state word. `on`: this scope projects to it. */
export function renderHarnessListMolecule(harnessIds: readonly string[]): string {
  if (harnessIds.length === 0) return `<p class="rb-text">harnesses: none</p>`;
  const items = harnessIds
    .map((h) => `<li>${renderAvatar(h)}<span>${escapeHtml(h)}</span><span class="label">on</span></li>`)
    .join("");
  return `<ul class="rb-harness-l" aria-label="Harnesses">${items}</ul>`;
}

export function renderWorkspacePanelMolecule(ws: WorkspaceView, index: number): string {
  const reading = readWorkspace(ws);
  const budget = readBudget(ws.agentsMdBytes, ws.maxBytesCap);
  const subs =
    ws.subscriptions.length > 0
      ? ws.subscriptions
          .map((s) => {
            const packs = s.packs && s.packs.length > 0 ? `:${s.packs.join(",")}` : "";
            return renderTag(`${s.name ?? "hub"}${packs}`);
          })
          .join("")
      : renderTag("local .rules/");
  const heading = ws.scope === "global" ? "// global" : `// ${escapeHtml(ws.org)} · ${escapeHtml(ws.name)}`;

  return `
    <article class="panel card rb-block" style="--i:${index}" data-node-id="${escapeHtml(ws.id)}" data-action="select-node" data-payload="${escapeHtml(ws.id)}" aria-label="Workspace ${escapeHtml(ws.name)}">
      <div class="panel-h"><span class="label">${heading}</span>${renderStateLine(reading)}</div>
      <div class="panel-b rb-stack">
        <h3 class="rb-panel-t">${renderSelectLink(ws.name, ws.id)}</h3>
        <p class="rb-path">${escapeHtml(ws.path)}</p>
        <div class="rb-stack"><span class="label">subscribed</span><div class="rb-chips">${subs}</div></div>
        <dl class="nx-kv-row">
          <div><dt>active rules</dt><dd>${formatCount(ws.effectiveRuleCount)}</dd></div>
          <div><dt>local rules</dt><dd>${formatCount(ws.localRuleCount)}</dd></div>
          <div><dt>local policies</dt><dd>${formatCount(ws.localPolicyCount)}</dd></div>
        </dl>
        <div class="rb-stack">
          <div class="rb-row split"><span class="label">AGENTS.md budget</span><span class="label">${formatCount(ws.agentsMdBytes)} / ${formatCount(ws.maxBytesCap)} B · ${budget.percent}% · ${budget.word} · ~${formatCount(ws.agentsMdEstimatedTokens)} tok</span></div>
          ${renderBudgetMeter(ws.agentsMdBytes, ws.maxBytesCap, `AGENTS.md budget for ${ws.name}`)}
        </div>
        ${budget.tone === "fail" ? renderStatusNoteMolecule("warn", `AGENTS.md is at ${budget.percent}% of its byte budget. Move always-on rules to glob mode, then sync.`) : ""}
        ${renderHarnessListMolecule(ws.harnesses)}
      </div>
    </article>
  `;
}

// ---- Status bar --------------------------------------------------------------------------------

/** One square light for each harness, in its agent colour. Each is a button with the harness name as its label. */
export function renderHarnessLightsMolecule(harnessIds: readonly string[], live: boolean): string {
  return harnessIds
    .map((h) => {
      const identity = resolveHarnessIdentity(h);
      const host = identity.host ? ` data-host="${identity.host}"` : "";
      return `<button type="button" class="nx-light${live ? " is-live" : ""}"${host} data-action="select-node" data-payload="harness:${escapeHtml(h)}" title="${escapeHtml(h)}"><i aria-hidden="true"></i><span class="nx-sr">${escapeHtml(h)}</span></button>`;
    })
    .join("");
}

/** The markup of one `key ■ word` status segment. The shell updates its light and word in place. */
export function renderStatusSegmentMolecule(key: string, slot: string, optional: boolean): string {
  return `<span class="nx-sys${optional ? " opt" : ""}" data-slot="${slot}">${escapeHtml(key)}${renderStatusLight("idle")}<b></b></span>`;
}
