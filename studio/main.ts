// Atomic Design Layer 5: Page Controller — dual-mode controller supporting BOTH:
// 1. Official SEP-1865 MCP Apps SDK (`@modelcontextprotocol/ext-apps`) inside Antigravity side-pane/global view
// 2. Standalone local browser HTTP mode (`node scripts/rulebook.mjs dashboard`) for Claude Code, Codex, and CLI.

import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from "@modelcontextprotocol/ext-apps";

import { renderDashboardShellTemplate } from "./templates.ts";
import type {
  DashboardActions,
  DashboardSnapshot,
  DashboardUiState,
  GraphNode,
  HostSurfaceCapabilities,
} from "./types.ts";

const rootEl: HTMLElement = document.getElementById("root") ?? document.body;
const isEmbeddedIframe: boolean = (() => {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
})();

let uiState: DashboardUiState = {
  loading: true,
  busyAction: null,
  tab: "network",
  graphDetail: "macro",
  searchQuery: "",
  orgFilter: "",
  hubFilter: "",
  modeFilter: "",
  lockedOnly: false,
  selectedNodeId: null,
  hoveredNodeId: null,
  expandedHubs: new Set<string>(),
  zoom: 1,
  panX: 0,
  panY: 0,
  notice: null,
  error: null,
  snapshot: null,
};

let hostCaps: HostSurfaceCapabilities = {
  isMcpApp: isEmbeddedIframe,
  canCallTools: true,
  canSendMessage: false,
  canUpdateContext: false,
  canOpenLinks: !isEmbeddedIframe,
  canOpenSidePaneFile: isEmbeddedIframe,
};

const app = new App({ name: "Rulebook Network", version: "0.7.0" }, {});

function setState(patch: Partial<DashboardUiState>): void {
  uiState = { ...uiState, ...patch };
  renderDashboardShellTemplate(rootEl, uiState, hostCaps, actions);
}

function applyIncomingSnapshot(raw: unknown, applyInitialView: boolean): void {
  if (!raw || typeof raw !== "object") return;
  const snap = raw as DashboardSnapshot;
  if (!snap.metrics || !snap.graph) return;

  const init = snap.initialView;
  setState({
    loading: false,
    busyAction: null,
    error: null,
    snapshot: snap,
    ...(applyInitialView && init?.tab ? { tab: init.tab } : {}),
    ...(applyInitialView && init?.focusHub ? { hubFilter: init.focusHub } : {}),
    ...(applyInitialView && init?.search ? { searchQuery: init.search } : {}),
  });
}

async function fetchStandaloneSnapshot(applyInitialView: boolean): Promise<void> {
  try {
    const res = await fetch("/api/dashboard");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json: unknown = await res.json();
    applyIncomingSnapshot(json, applyInitialView);
  } catch (err) {
    setState({
      loading: false,
      busyAction: null,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

async function runStandaloneAction(actionName: string, busyKey: string): Promise<void> {
  setState({ busyAction: busyKey, notice: null, error: null });
  try {
    const res = await fetch("/api/action", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: actionName }),
    });
    const json = (await res.json()) as {
      readonly ok?: boolean;
      readonly message?: string;
      readonly snapshot?: DashboardSnapshot;
    };
    if (json.snapshot) {
      applyIncomingSnapshot(json.snapshot, false);
    }
    setState({
      busyAction: null,
      notice: json.message ?? "Action completed.",
    });
  } catch (err) {
    setState({
      busyAction: null,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

const actions: DashboardActions = {
  setTab: (tab) => setState({ tab }),
  setGraphDetail: (graphDetail) => setState({ graphDetail }),
  setSearch: (searchQuery) => setState({ searchQuery }),
  setOrgFilter: (orgFilter) => setState({ orgFilter }),
  setHubFilter: (hubFilter) => setState({ hubFilter }),
  setModeFilter: (modeFilter) => setState({ modeFilter }),
  toggleLockedOnly: () => setState({ lockedOnly: !uiState.lockedOnly }),
  selectNode: (selectedNodeId) => setState({ selectedNodeId, notice: null }),
  hoverNode: (hoveredNodeId) => setState({ hoveredNodeId }),
  toggleHubExpand: (hubName) => {
    const next = new Set<string>(uiState.expandedHubs);
    if (next.has(hubName)) next.delete(hubName);
    else next.add(hubName);
    setState({ expandedHubs: next });
  },
  setZoomPan: (zoom, panX, panY) => {
    uiState = { ...uiState, zoom, panX, panY };
  },
  resetViewport: () => setState({ zoom: 1, panX: 0, panY: 0 }),

  refresh: () => {
    if (!hostCaps.isMcpApp) {
      setState({ busyAction: "refresh" });
      void fetchStandaloneSnapshot(false);
      return;
    }
    setState({ busyAction: "refresh", error: null });
    void (async () => {
      try {
        const res = await app.callServerTool({
          name: "rulebook_open_dashboard",
          arguments: { tab: uiState.tab },
        });
        if (!res.isError && res.structuredContent) {
          applyIncomingSnapshot(res.structuredContent, false);
        } else {
          setState({ busyAction: null });
        }
      } catch (err) {
        setState({
          busyAction: null,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    })();
  },

  syncAll: () => {
    if (!hostCaps.isMcpApp) {
      void runStandaloneAction("sync", "sync");
      return;
    }
    setState({ busyAction: "sync", notice: null, error: null });
    void (async () => {
      try {
        await app.callServerTool({ name: "hub_sync", arguments: { scope: "global" } });
        await app.callServerTool({ name: "hub_sync", arguments: { scope: "project" } });
        const refreshed = await app.callServerTool({
          name: "rulebook_open_dashboard",
          arguments: { tab: uiState.tab },
        });
        if (!refreshed.isError && refreshed.structuredContent) {
          applyIncomingSnapshot(refreshed.structuredContent, false);
        }
        setState({ busyAction: null, notice: "Synchronized global and active workspace projections." });
      } catch (err) {
        setState({
          busyAction: null,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    })();
  },

  runSafeOptimize: () => {
    if (!hostCaps.isMcpApp) {
      void runStandaloneAction("optimize_safe", "optimize");
      return;
    }
    setState({ busyAction: "optimize", notice: null, error: null });
    void (async () => {
      try {
        await app.callServerTool({
          name: "optimize_apply",
          arguments: { safe_only: true },
        });
        const refreshed = await app.callServerTool({
          name: "rulebook_open_dashboard",
          arguments: { tab: uiState.tab },
        });
        if (!refreshed.isError && refreshed.structuredContent) {
          applyIncomingSnapshot(refreshed.structuredContent, false);
        }
        setState({ busyAction: null, notice: "Applied safe Rulebook Quick Wins." });
      } catch (err) {
        setState({
          busyAction: null,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    })();
  },

  openFileInPane: (absPath) => {
    if (!hostCaps.isMcpApp) return;
    const uri = absPath.startsWith("file://") ? absPath : `file://${absPath}`;
    void (async () => {
      try {
        await (app as unknown as {
          request: (
            req: { method: string; params: Record<string, unknown> },
            schema?: unknown,
          ) => Promise<unknown>;
        }).request({
          method: "com.google.antigravity/toggle-aux-pane",
          params: { tabType: "fileView", uri },
        });
      } catch {
        setState({ notice: `File path: ${absPath}` });
      }
    })();
  },

  openExternalUrl: (url) => {
    if (!hostCaps.isMcpApp) {
      window.open(url, "_blank", "noopener,noreferrer");
      return;
    }
    if (hostCaps.canOpenLinks) {
      void app.openLink({ url });
    }
  },

  attachNodeToChat: (node: GraphNode) => {
    if (!hostCaps.canUpdateContext) return;
    void app.updateModelContext({
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              rulebookNodeId: node.id,
              kind: node.kind,
              label: node.label,
              details: node.data,
            },
            null,
            2,
          ),
          _meta: {
            "com.google.antigravity/ui": {
              label: `Rulebook ${node.kind}: ${node.label}`,
            },
          },
        },
      ],
    });
    setState({ notice: `Attached "${node.label}" to your next chat message.` });
  },
};

async function boot(): Promise<void> {
  renderDashboardShellTemplate(rootEl, uiState, hostCaps, actions);

  if (!isEmbeddedIframe) {
    await fetchStandaloneSnapshot(true);
    return;
  }

  let receivedResult = false;
  app.ontoolinput = () => {
    if (!uiState.snapshot) setState({ loading: true });
  };
  app.ontoolresult = (result) => {
    receivedResult = true;
    if (result.structuredContent) {
      applyIncomingSnapshot(result.structuredContent, true);
    }
  };
  app.onhostcontextchanged = (ctx) => {
    if (ctx.theme) applyDocumentTheme(ctx.theme);
    if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
  };

  try {
    await app.connect();
    const ctx = app.getHostContext();
    if (ctx?.theme) applyDocumentTheme(ctx.theme);
    if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);

    const caps = app.getHostCapabilities();
    hostCaps = {
      isMcpApp: true,
      canCallTools: Boolean(caps?.serverTools ?? true),
      canSendMessage: Boolean(caps?.message),
      canUpdateContext: Boolean(caps?.updateModelContext),
      canOpenLinks: Boolean(caps?.openLinks),
      canOpenSidePaneFile: true,
    };

    // If opened from global sidebar or "+" menu before tool result arrives, fetch snapshot immediately
    window.setTimeout(() => {
      if (!receivedResult && !uiState.snapshot && hostCaps.canCallTools) {
        actions.refresh();
      }
    }, 180);
  } catch {
    // Fallback to local HTTP API if running inside a non-MCP iframe wrapper
    hostCaps = { ...hostCaps, isMcpApp: false, canOpenLinks: true, canOpenSidePaneFile: false };
    await fetchStandaloneSnapshot(true);
  }
}

void boot();
