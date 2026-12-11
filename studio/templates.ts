// Atomic Design Layer 4: Templates — assembles topbar, metrics strip, filter toolbar,
// active view organism, and slide-over node inspector, with 60fps SVG pan/zoom & hover lineage wiring.

import {
  escapeHtml,
  renderBrandGlyphSvg,
  renderButton,
} from "./atoms.ts";
import {
  renderMetricsStripMolecule,
  renderToolbarMolecule,
} from "./molecules.ts";
import {
  renderHubsOrganism,
  renderInspectorDrawerOrganism,
  renderNetworkGraphOrganism,
  renderRulesAndPoliciesOrganism,
  renderWorkspacesOrganism,
} from "./organisms.ts";
import type {
  DashboardActions,
  DashboardTabId,
  DashboardUiState,
  GraphDetailLevel,
  HostSurfaceCapabilities,
} from "./types.ts";

export function renderDashboardShellTemplate(
  rootEl: HTMLElement,
  state: DashboardUiState,
  hostCaps: HostSurfaceCapabilities,
  actions: DashboardActions,
): void {
  // Preserve active search input caret across live filter renders
  const prevActive = document.activeElement;
  const wasSearchFocused = prevActive instanceof HTMLInputElement && prevActive.id === "rb-search-input";
  const selectionStart = wasSearchFocused ? prevActive.selectionStart : null;
  const selectionEnd = wasSearchFocused ? prevActive.selectionEnd : null;

  const snap = state.snapshot;
  if (!snap) {
    rootEl.innerHTML = `
      <main class="rb-shell">
        <header class="rb-topbar">
          <div class="rb-brand">
            <span class="rb-brand-icon">${renderBrandGlyphSvg()}</span>
            <div>
              <h1 class="rb-brand-title">Rulebook Network</h1>
              <p class="rb-brand-sub">${state.error ? escapeHtml(state.error) : "Loading hubs, packs, rules, policies, and workspaces..."}</p>
            </div>
          </div>
        </header>
      </main>
    `;
    return;
  }

  const orgs = [...new Set(snap.hubs.map((h) => h.org).concat(snap.workspaces.map((w) => w.org)))].filter(Boolean).sort();
  const hubNames = snap.hubs.map((h) => h.name);

  let mainBodyHtml: string;
  if (state.tab === "hubs") {
    mainBodyHtml = renderHubsOrganism(snap, state);
  } else if (state.tab === "rules") {
    mainBodyHtml = renderRulesAndPoliciesOrganism(snap, state);
  } else if (state.tab === "workspaces") {
    mainBodyHtml = renderWorkspacesOrganism(snap, state);
  } else {
    mainBodyHtml = renderNetworkGraphOrganism(snap, state);
  }

  const inspectorHtml = renderInspectorDrawerOrganism(snap, state, hostCaps);
  const hasInspector = inspectorHtml.length > 0;

  rootEl.innerHTML = `
    <main class="rb-shell">
      <header class="rb-topbar">
        <div class="rb-brand">
          <span class="rb-brand-icon">${renderBrandGlyphSvg()}</span>
          <div>
            <h1 class="rb-brand-title">Rulebook Network Dashboard</h1>
            <p class="rb-brand-sub">Visualizing all hubs, packs, canonical rules, executable policies, and harness projections</p>
          </div>
        </div>
        <div class="rb-actions-row">
          ${renderButton({
            label: state.busyAction === "sync" ? "Syncing..." : "Sync Projections",
            actionAttr: "sync-all",
            disabled: Boolean(state.busyAction),
          })}
          ${snap.optimization.quickWinCount > 0
            ? renderButton({
                label:
                  state.busyAction === "optimize"
                    ? "Optimizing..."
                    : `Apply ${snap.optimization.quickWinCount} Quick Win(s)`,
                actionAttr: "optimize-safe",
                primary: true,
                disabled: Boolean(state.busyAction),
              })
            : ""}
          ${renderButton({
            label: state.busyAction === "refresh" ? "Refreshing..." : "Refresh",
            actionAttr: "refresh",
            primary: snap.optimization.quickWinCount === 0,
            disabled: Boolean(state.busyAction),
          })}
        </div>
      </header>

      ${state.notice ? `<div class="rb-banner rb-banner-info"><span>${escapeHtml(state.notice)}</span><button type="button" class="rb-btn rb-btn-sm" data-action="dismiss-notice">Dismiss</button></div>` : ""}
      ${state.error ? `<div class="rb-banner rb-banner-error"><span>${escapeHtml(state.error)}</span></div>` : ""}

      ${renderMetricsStripMolecule(snap.metrics)}
      ${renderToolbarMolecule(state, orgs, hubNames)}

      <div class="rb-stage${hasInspector ? " has-inspector" : ""}">
        <div>${mainBodyHtml}</div>
        ${inspectorHtml}
      </div>
    </main>
  `;

  bindInteractiveEvents(rootEl, state, actions);

  if (wasSearchFocused) {
    const nextSearch = rootEl.querySelector<HTMLInputElement>("#rb-search-input");
    if (nextSearch) {
      nextSearch.focus();
      if (selectionStart !== null && selectionEnd !== null) {
        nextSearch.setSelectionRange(selectionStart, selectionEnd);
      }
    }
  }
}

function bindInteractiveEvents(
  rootEl: HTMLElement,
  state: DashboardUiState,
  actions: DashboardActions,
): void {
  const searchEl = rootEl.querySelector<HTMLInputElement>("#rb-search-input");
  if (searchEl) {
    searchEl.addEventListener("input", () => actions.setSearch(searchEl.value));
  }
  const orgEl = rootEl.querySelector<HTMLSelectElement>("#rb-org-select");
  if (orgEl) {
    orgEl.addEventListener("change", () => actions.setOrgFilter(orgEl.value));
  }
  const hubEl = rootEl.querySelector<HTMLSelectElement>("#rb-hub-select");
  if (hubEl) {
    hubEl.addEventListener("change", () => actions.setHubFilter(hubEl.value));
  }
  const modeEl = rootEl.querySelector<HTMLSelectElement>("#rb-mode-select");
  if (modeEl) {
    modeEl.addEventListener("change", () => actions.setModeFilter(modeEl.value));
  }

  rootEl.addEventListener("click", (ev) => {
    const target = (ev.target as HTMLElement | null)?.closest<HTMLElement>("[data-action]");
    if (!target) return;
    const act = target.dataset["action"];
    const payload = target.dataset["payload"] ?? "";

    switch (act) {
      case "set-tab":
        actions.setTab(payload as DashboardTabId);
        break;
      case "set-graph-detail":
        actions.setGraphDetail(payload as GraphDetailLevel);
        break;
      case "toggle-locked":
        actions.toggleLockedOnly();
        break;
      case "select-node":
        actions.selectNode(state.selectedNodeId === payload ? null : payload);
        break;
      case "close-inspector":
        actions.selectNode(null);
        break;
      case "toggle-hub-expand":
        actions.toggleHubExpand(payload);
        break;
      case "zoom-in":
        actions.setZoomPan(Math.min(2.6, state.zoom * 1.2), state.panX, state.panY);
        break;
      case "zoom-out":
        actions.setZoomPan(Math.max(0.45, state.zoom / 1.2), state.panX, state.panY);
        break;
      case "zoom-reset":
        actions.resetViewport();
        break;
      case "refresh":
        actions.refresh();
        break;
      case "sync-all":
        actions.syncAll();
        break;
      case "optimize-safe":
        actions.runSafeOptimize();
        break;
      case "open-file":
        actions.openFileInPane(payload);
        break;
      case "open-url":
        actions.openExternalUrl(payload);
        break;
      case "attach-context": {
        const node = state.snapshot?.graph.nodes.find((n) => n.id === payload);
        if (node) actions.attachNodeToChat(node);
        break;
      }
      case "dismiss-notice":
        actions.selectNode(state.selectedNodeId);
        break;
    }
  });

  // Bind smooth pan, wheel zoom, and hover lineage on the SVG graph viewport
  const viewport = rootEl.querySelector<HTMLElement>("#rb-graph-viewport");
  const transformGroup = rootEl.querySelector<SVGGElement>("#rb-graph-transform");
  if (viewport && transformGroup) {
    let isDragging = false;
    let startClientX = 0;
    let startClientY = 0;
    let livePanX = state.panX;
    let livePanY = state.panY;
    let liveZoom = state.zoom;

    viewport.addEventListener("pointerdown", (ev) => {
      if ((ev.target as HTMLElement | null)?.closest("[data-action]")) return;
      isDragging = true;
      startClientX = ev.clientX - livePanX;
      startClientY = ev.clientY - livePanY;
      viewport.classList.add("is-panning");
      viewport.setPointerCapture(ev.pointerId);
    });

    viewport.addEventListener("pointermove", (ev) => {
      if (!isDragging) return;
      livePanX = ev.clientX - startClientX;
      livePanY = ev.clientY - startClientY;
      transformGroup.setAttribute("transform", `translate(${livePanX}, ${livePanY}) scale(${liveZoom})`);
    });

    const finishPan = (): void => {
      if (!isDragging) return;
      isDragging = false;
      viewport.classList.remove("is-panning");
      actions.setZoomPan(liveZoom, livePanX, livePanY);
    };
    viewport.addEventListener("pointerup", finishPan);
    viewport.addEventListener("pointercancel", finishPan);

    viewport.addEventListener(
      "wheel",
      (ev) => {
        ev.preventDefault();
        const factor = ev.deltaY < 0 ? 1.09 : 0.91;
        liveZoom = Math.min(2.6, Math.max(0.45, liveZoom * factor));
        transformGroup.setAttribute("transform", `translate(${livePanX}, ${livePanY}) scale(${liveZoom})`);
      },
      { passive: false },
    );

    const nodeGroups = viewport.querySelectorAll<SVGGElement>(".rb-node-group");
    nodeGroups.forEach((g) => {
      g.addEventListener("mouseenter", () => {
        const id = g.dataset["nodeId"] ?? null;
        if (id && state.hoveredNodeId !== id) {
          actions.hoverNode(id);
        }
      });
      g.addEventListener("mouseleave", () => {
        if (state.hoveredNodeId !== null) {
          actions.hoverNode(null);
        }
      });
    });
  }
}
