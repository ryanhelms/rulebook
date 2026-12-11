// Atomic Design Layer 2: Molecules — composed metric cards, filter bars, hub cards, and rule rows.

import {
  escapeHtml,
  renderBadge,
  renderBudgetMeter,
  renderButton,
  renderModeBadge,
  renderTransportBadge,
  truncateText,
} from "./atoms.ts";
import type {
  DashboardMetrics,
  DashboardTabId,
  DashboardUiState,
  HubView,
  PolicyView,
  RuleView,
  WorkspaceView,
} from "./types.ts";

export function renderMetricsStripMolecule(metrics: DashboardMetrics): string {
  const gradeTone =
    metrics.overallScore >= 95 ? "success" : metrics.overallScore >= 80 ? "info" : "warning";
  return `
    <section class="rb-metrics-grid" aria-label="Rulebook network summary">
      <div class="rb-metric-card">
        <span class="rb-metric-label">Hubs</span>
        <span class="rb-metric-value">${metrics.hubCount}</span>
        <span class="rb-metric-note">${metrics.packCount} composable pack(s)</span>
      </div>
      <div class="rb-metric-card">
        <span class="rb-metric-label">Canonical Rules</span>
        <span class="rb-metric-value">${metrics.ruleCount}</span>
        <span class="rb-metric-note">${metrics.lockedRuleCount} policy-locked</span>
      </div>
      <div class="rb-metric-card">
        <span class="rb-metric-label">Exec Policies</span>
        <span class="rb-metric-value">${metrics.policyCount}</span>
        <span class="rb-metric-note">PreToolUse &amp; Starlark</span>
      </div>
      <div class="rb-metric-card">
        <span class="rb-metric-label">Scopes &amp; Repos</span>
        <span class="rb-metric-value">${metrics.workspaceCount}</span>
        <span class="rb-metric-note">Global + subscribed repos</span>
      </div>
      <div class="rb-metric-card">
        <span class="rb-metric-label">Harnesses</span>
        <span class="rb-metric-value">${metrics.harnessCount}</span>
        <span class="rb-metric-note">Compiled projections</span>
      </div>
      <div class="rb-metric-card">
        <span class="rb-metric-label">Hygiene Score</span>
        <span class="rb-metric-value">${metrics.overallScore} ${renderBadge(`Grade ${metrics.grade}`, gradeTone)}</span>
        <span class="rb-metric-note">4-domain scorecard</span>
      </div>
    </section>
  `;
}

export function renderToolbarMolecule(
  state: DashboardUiState,
  orgs: readonly string[],
  hubNames: readonly string[],
): string {
  const tabs: ReadonlyArray<{ readonly id: DashboardTabId; readonly label: string }> = [
    { id: "network", label: "Network Graph" },
    { id: "hubs", label: "Hubs & Packs" },
    { id: "rules", label: "Rules & Policies" },
    { id: "workspaces", label: "Workspaces & Budgets" },
  ];

  const tabHtml = tabs
    .map(
      (t) =>
        `<button type="button" class="rb-tab${state.tab === t.id ? " is-active" : ""}" data-action="set-tab" data-payload="${t.id}">${escapeHtml(t.label)}</button>`,
    )
    .join("");

  const orgOptions = [
    `<option value="">All Orgs</option>`,
    ...orgs.map(
      (o) =>
        `<option value="${escapeHtml(o)}"${state.orgFilter === o ? " selected" : ""}>Org: ${escapeHtml(o)}</option>`,
    ),
  ].join("");

  const hubOptions = [
    `<option value="">All Hubs</option>`,
    ...hubNames.map(
      (h) =>
        `<option value="${escapeHtml(h)}"${state.hubFilter === h ? " selected" : ""}>Hub: ${escapeHtml(h)}</option>`,
    ),
  ].join("");

  const modeOptions = ["", "always", "glob", "on-demand", "manual"]
    .map((m) => {
      const lbl = m ? `Mode: ${m}` : "All Modes";
      return `<option value="${m}"${state.modeFilter === m ? " selected" : ""}>${escapeHtml(lbl)}</option>`;
    })
    .join("");

  return `
    <div class="rb-toolbar">
      <nav class="rb-tabs" aria-label="Dashboard views">${tabHtml}</nav>
      <div class="rb-filters">
        <input
          type="search"
          id="rb-search-input"
          class="rb-input"
          placeholder="Filter hubs, packs, rules, repos..."
          value="${escapeHtml(state.searchQuery)}"
        />
        <select id="rb-org-select" class="rb-select" aria-label="Filter by organization">${orgOptions}</select>
        <select id="rb-hub-select" class="rb-select" aria-label="Filter by hub">${hubOptions}</select>
        <select id="rb-mode-select" class="rb-select" aria-label="Filter by mode">${modeOptions}</select>
        <button
          type="button"
          class="rb-btn rb-btn-sm${state.lockedOnly ? " rb-btn-primary" : ""}"
          data-action="toggle-locked"
        >Locked Only</button>
      </div>
    </div>
  `;
}

export function renderHubCardMolecule(hub: HubView, expanded: boolean): string {
  const extendsHtml =
    hub.extends.length > 0
      ? hub.extends.map((e) => renderBadge(`extends ${e.name}`, "violet")).join(" ")
      : "";

  const packsHtml = hub.packs
    .map((p) => {
      const extChip = p.extends.length > 0 ? `<span style="color:var(--rb-text-tertiary);font-size:11px">extends ${escapeHtml(p.extends.join(", "))}</span>` : "";
      const ruleChips = expanded
        ? `<div class="rb-chip-wrap">${p.resolvedRules
            .map((r) => {
              const colon = r.indexOf(":");
              const targetNode = colon > 0 ? `rule:${r.slice(0, colon)}:${r.slice(colon + 1)}` : `rule:${hub.name}:${r}`;
              return `<button type="button" class="rb-btn rb-btn-sm" data-action="select-node" data-payload="${escapeHtml(targetNode)}">${escapeHtml(r)}</button>`;
            })
            .join("")}</div>`
        : "";
      return `
        <div class="rb-pack-box">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">
            <div style="display:flex;align-items:center;gap:6px">
              <strong style="font-size:12.5px;cursor:pointer" data-action="select-node" data-payload="${escapeHtml(p.id)}">${escapeHtml(p.name)}</strong>
              ${p.isDefault ? renderBadge("default", "info") : ""}
              ${p.required ? renderBadge("required", "warning") : ""}
              ${extChip}
            </div>
            <span style="font-size:11px;color:var(--rb-text-secondary)">${p.resolvedRules.length} rule(s)${p.resolvedPolicies.length ? ` · ${p.resolvedPolicies.length} policy` : ""}</span>
          </div>
          ${p.description ? `<div style="font-size:11.5px;color:var(--rb-text-secondary)">${escapeHtml(p.description)}</div>` : ""}
          ${ruleChips}
        </div>
      `;
    })
    .join("");

  return `
    <article class="rb-card">
      <div class="rb-card-head">
        <div>
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
            <h3 class="rb-card-title" style="cursor:pointer" data-action="select-node" data-payload="${escapeHtml(hub.id)}">${escapeHtml(hub.name)}</h3>
            ${renderBadge(hub.org, "neutral")}
            ${hub.isDefault ? renderBadge("defaultHub", "success") : ""}
            ${renderTransportBadge(hub.transport, hub.existsLocally)}
            ${extendsHtml}
          </div>
          <div style="font-size:11.5px;color:var(--rb-text-secondary);margin-top:3px">
            ${escapeHtml(hub.description || hub.remote || hub.path || "")}
          </div>
        </div>
        ${renderButton({
          label: expanded ? "Collapse" : "Expand Rules",
          actionAttr: "toggle-hub-expand",
          payloadAttr: hub.name,
          small: true,
        })}
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;font-size:11.5px;color:var(--rb-text-tertiary)">
        <span>${hub.packCount} pack(s)</span>·
        <span>${hub.ruleCount} local rule(s)</span>·
        <span>${hub.policyCount} policy(ies)</span>
        ${hub.commit ? `· <code style="font-family:var(--rb-font-mono)">@${escapeHtml(hub.commit)}</code>` : ""}
      </div>
      ${hub.error ? `<div class="rb-banner rb-banner-error">${escapeHtml(hub.error)}</div>` : ""}
      <div style="display:flex;flex-direction:column;gap:6px">${packsHtml || `<span style="color:var(--rb-text-tertiary);font-size:12px">No packs defined.</span>`}</div>
    </article>
  `;
}

export function renderRuleTableRowMolecule(rule: RuleView): string {
  const lockChip = rule.locked ? renderBadge("locked", "warning") : "";
  const overrideChip = rule.overrides ? renderBadge(`overrides ${truncateText(rule.overrides, 28)}`, "violet") : "";
  const harnessChips = rule.harnesses
    ? rule.harnesses.map((h) => renderBadge(h, "neutral")).join(" ")
    : renderBadge("all harnesses", "neutral");

  return `
    <tr class="is-clickable" data-action="select-node" data-payload="${escapeHtml(rule.id)}">
      <td>
        <div style="font-weight:600;font-family:var(--rb-font-mono);font-size:12px">${escapeHtml(rule.relPath)}</div>
        <div style="font-size:11.5px;color:var(--rb-text-secondary);margin-top:2px">${escapeHtml(truncateText(rule.description, 95))}</div>
      </td>
      <td>${renderBadge(rule.originName, rule.originKind === "hub" ? "info" : "neutral")}</td>
      <td>${renderModeBadge(rule.mode)}</td>
      <td><div class="rb-chip-wrap">${lockChip}${overrideChip || (lockChip ? "" : "—")}</div></td>
      <td><div class="rb-chip-wrap">${harnessChips}</div></td>
      <td style="font-family:var(--rb-font-mono);white-space:nowrap">~${rule.estimatedTokens} tok<div style="color:var(--rb-text-tertiary);font-size:10.5px">${rule.bytes.toLocaleString()} B</div></td>
    </tr>
  `;
}

export function renderPolicyTableRowMolecule(pol: PolicyView): string {
  return `
    <tr class="is-clickable" data-action="select-node" data-payload="${escapeHtml(pol.id)}">
      <td>
        <div style="font-weight:600;font-family:var(--rb-font-mono);font-size:12px">${escapeHtml(pol.relPath)}</div>
        <div style="font-size:11.5px;color:var(--rb-text-secondary);margin-top:2px">${escapeHtml(pol.description || "Executable security policy")}</div>
      </td>
      <td>${renderBadge(pol.originName, pol.originKind === "hub" ? "info" : "neutral")}</td>
      <td>${renderBadge("exec-policy", "danger")}</td>
      <td>${pol.locked ? renderBadge("locked", "warning") : "—"}</td>
      <td>${renderBadge(`${pol.ruleCount} guard rule(s)`, "neutral")}</td>
      <td style="font-family:var(--rb-font-mono);white-space:nowrap">${pol.bytes.toLocaleString()} B</td>
    </tr>
  `;
}

export function renderWorkspaceCardMolecule(ws: WorkspaceView): string {
  const subsHtml =
    ws.subscriptions.length > 0
      ? ws.subscriptions
          .map((s) => {
            const pks = (s.packs || []).length > 0 ? `:${(s.packs || []).join(",")}` : "";
            return renderBadge(`${s.name || "hub"}${pks}`, "success");
          })
          .join(" ")
      : renderBadge("standalone local (.rules/)", "neutral");

  const harnessChips = ws.harnesses.map((h) => renderBadge(h, "neutral")).join(" ");

  return `
    <article class="rb-card" style="cursor:pointer" data-action="select-node" data-payload="${escapeHtml(ws.id)}">
      <div class="rb-card-head">
        <div>
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
            <h3 class="rb-card-title">${escapeHtml(ws.name)}</h3>
            ${ws.scope === "global" ? renderBadge("global", "violet") : renderBadge(ws.org, "neutral")}
            ${ws.isActiveWorkspace ? renderBadge("active workspace", "info") : ""}
          </div>
          <div style="font-family:var(--rb-font-mono);font-size:11px;color:var(--rb-text-tertiary);margin-top:3px">${escapeHtml(ws.path)}</div>
        </div>
      </div>
      <div class="rb-chip-wrap">${subsHtml}</div>
      <div style="display:flex;justify-content:space-between;font-size:11.5px;color:var(--rb-text-secondary)">
        <span>${ws.effectiveRuleCount} active rule(s) (${ws.localRuleCount} local · ${ws.localPolicyCount} local policies)</span>
        <span style="font-family:var(--rb-font-mono)">~${ws.agentsMdEstimatedTokens.toLocaleString()} tok</span>
      </div>
      ${renderBudgetMeter(ws.agentsMdBytes, ws.maxBytesCap)}
      <div class="rb-chip-wrap">${harnessChips}</div>
    </article>
  `;
}
