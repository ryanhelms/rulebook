// Explicit strict TypeScript contracts for the Rulebook Network Studio (SEP-1865 MCP App + browser UI),
// drawn with the Helms design system.

export type DashboardTabId = "network" | "hubs" | "rules" | "workspaces";
export type GraphDetailLevel = "macro" | "full";
export type ThemeId = "dark" | "light";

/** Helms StatusLight states. `idle` renders with no `data-state`. Only `live` turns into a diamond. */
export type StatusLightState = "idle" | "ok" | "warn" | "fail" | "busy" | "live";

/** The word printed beside the network light. */
export type NetworkLinkWord = "live" | "reconnecting" | "busy" | "error";

/** Real-time transport health of the SSE (`/api/events`) or SEP-1865 (`rulebook_dashboard_watch`) stream. */
export type LiveLinkState = "connecting" | "live" | "reconnecting";

/** One of the four views. `number` and `label` print as a code comment: `01 // topology`. */
export interface DashboardViewDescriptor {
  readonly id: DashboardTabId;
  readonly number: string;
  readonly label: string;
}

export const DASHBOARD_VIEWS: readonly DashboardViewDescriptor[] = [
  { id: "network", number: "01", label: "topology" },
  { id: "hubs", number: "02", label: "hubs" },
  { id: "rules", number: "03", label: "rules & policies" },
  { id: "workspaces", number: "04", label: "workspaces" },
];

export function isDashboardTabId(value: string): value is DashboardTabId {
  return DASHBOARD_VIEWS.some((v) => v.id === value);
}

export function isGraphDetailLevel(value: string): value is GraphDetailLevel {
  return value === "macro" || value === "full";
}

/** Every `data-action` the shell understands. Atoms take this type, so markup and handlers cannot drift. */
export type UiActionId =
  | "set-tab"
  | "set-graph-detail"
  | "toggle-locked"
  | "select-node"
  | "close-inspector"
  | "toggle-hub-expand"
  | "zoom-in"
  | "zoom-out"
  | "zoom-reset"
  | "refresh"
  | "sync-all"
  | "optimize-safe"
  | "open-file"
  | "open-url"
  | "attach-context"
  | "copy"
  | "toggle-theme"
  | "skip-to-main";

/** The select filters in the control bar, keyed by their `data-filter` value. */
export type FilterKey = "org" | "hub" | "mode";
export type NodeKind = "hub" | "pack" | "rule" | "policy" | "scope" | "harness";
export type EdgeKind =
  | "hub-extends"
  | "contains-pack"
  | "pack-extends"
  | "pack-rule"
  | "pack-policy"
  | "subscribes"
  | "overrides"
  | "local-rule"
  | "local-policy"
  | "projects-to";

export interface HubExtendView {
  readonly name: string;
  readonly remote?: string | undefined;
  readonly ref?: string | undefined;
  readonly packs?: readonly string[] | undefined;
}

export interface PackView {
  readonly id: string;
  readonly hubName: string;
  readonly name: string;
  readonly description: string;
  readonly required: boolean;
  readonly isDefault: boolean;
  readonly extends: readonly string[];
  readonly directRules: readonly string[];
  readonly resolvedRules: readonly string[];
  readonly directPolicies: readonly string[];
  readonly resolvedPolicies: readonly string[];
}

export interface RuleView {
  readonly id: string;
  readonly originKind: "hub" | "global-local" | "project-local";
  readonly originName: string;
  readonly org: string;
  readonly relPath: string;
  readonly sourceUri: string;
  readonly mode: string;
  readonly locked: boolean;
  readonly overrides: string | null;
  readonly paths: readonly string[];
  readonly harnesses: readonly string[] | null;
  readonly priority: number;
  readonly description: string;
  readonly bytes: number;
  readonly lines: number;
  readonly estimatedTokens: number;
  readonly body: string;
  readonly frontmatter: Readonly<Record<string, unknown>>;
}

export interface PolicyGuardEntry {
  readonly kind?: string | undefined;
  readonly pattern?: readonly string[] | string | undefined;
  readonly host?: string | undefined;
  readonly protocol?: string | undefined;
  readonly decision?: string | undefined;
  readonly justification?: string | undefined;
}

export interface PolicyView {
  readonly id: string;
  readonly policyId: string;
  readonly originKind: "hub" | "global-local" | "project-local";
  readonly originName: string;
  readonly org: string;
  readonly relPath: string;
  readonly sourceUri: string;
  readonly description: string;
  readonly locked: boolean;
  readonly ruleCount: number;
  readonly bytes: number;
  readonly rules: readonly PolicyGuardEntry[];
}

export interface HubSubscriptionView {
  readonly enabled?: boolean | undefined;
  readonly name?: string | undefined;
  readonly remote?: string | undefined;
  readonly packs?: readonly string[] | undefined;
  readonly include?: readonly string[] | undefined;
  readonly exclude?: readonly string[] | undefined;
}

export interface HubView {
  readonly id: string;
  readonly name: string;
  readonly org: string;
  readonly isDefault: boolean;
  readonly path: string | null;
  readonly remote: string | null;
  readonly transport: string;
  readonly existsLocally: boolean;
  readonly commit: string | null;
  readonly ok: boolean;
  readonly error: string | null;
  readonly description: string;
  readonly defaultPacks: readonly string[];
  readonly requiredPacks: readonly string[];
  readonly extends: readonly HubExtendView[];
  readonly packCount: number;
  readonly ruleCount: number;
  readonly policyCount: number;
  readonly packs: readonly PackView[];
  readonly rules: readonly RuleView[];
  readonly policies: readonly PolicyView[];
}

export interface WorkspaceView {
  readonly id: string;
  readonly scope: "global" | "project";
  readonly name: string;
  readonly org: string;
  readonly path: string;
  readonly configPath: string;
  readonly isActiveWorkspace: boolean;
  readonly harnesses: readonly string[];
  readonly subscriptions: readonly HubSubscriptionView[];
  readonly effectiveRuleCount: number;
  readonly localRuleCount: number;
  readonly localPolicyCount: number;
  readonly agentsMdBytes: number;
  readonly agentsMdEstimatedTokens: number;
  readonly maxBytesCap: number;
}

export interface GraphNode {
  readonly id: string;
  readonly kind: NodeKind;
  readonly layer: number;
  readonly label: string;
  readonly sublabel: string;
  readonly org?: string | undefined;
  readonly hubName?: string | undefined;
  readonly packName?: string | undefined;
  readonly mode?: string | undefined;
  readonly locked?: boolean | undefined;
  readonly overrides?: string | null | undefined;
  readonly transport?: string | undefined;
  readonly isDefault?: boolean | undefined;
  readonly isGlobal?: boolean | undefined;
  readonly isActiveWorkspace?: boolean | undefined;
  readonly harnessId?: string | undefined;
  readonly bytes?: number | undefined;
  readonly estimatedTokens?: number | undefined;
  readonly data: unknown;
}

export interface GraphEdge {
  readonly id: string;
  readonly from: string;
  readonly to: string;
  readonly kind: EdgeKind;
  readonly label: string;
}

export interface DashboardMetrics {
  readonly hubCount: number;
  readonly packCount: number;
  readonly ruleCount: number;
  readonly lockedRuleCount: number;
  readonly policyCount: number;
  readonly workspaceCount: number;
  readonly harnessCount: number;
  readonly overallScore: number;
  readonly grade: string;
}

export interface OptimizationSummaryView {
  readonly overallScore: number;
  readonly grade: string;
  readonly domains: Readonly<Record<string, number>>;
  readonly totalActions: number;
  readonly quickWinCount: number;
  readonly recommendedNextStep: string;
}

export interface DashboardSnapshot {
  readonly ok: boolean;
  readonly revision?: string | undefined;
  readonly uiRevision?: string | undefined;
  readonly cssRevision?: string | undefined;
  readonly jsRevision?: string | undefined;
  readonly generatedAt: string;
  readonly initialView?: {
    readonly tab?: DashboardTabId | undefined;
    readonly focusHub?: string | null | undefined;
    readonly search?: string | undefined;
  };
  readonly metrics: DashboardMetrics;
  readonly optimization: OptimizationSummaryView;
  readonly hubs: readonly HubView[];
  readonly rules: readonly RuleView[];
  readonly policies: readonly PolicyView[];
  readonly workspaces: readonly WorkspaceView[];
  readonly graph: {
    readonly nodes: readonly GraphNode[];
    readonly edges: readonly GraphEdge[];
  };
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Runtime check at the wire boundary: a tool result or an HTTP body becomes a snapshot only if it has its shape. */
export function isDashboardSnapshot(value: unknown): value is DashboardSnapshot {
  if (!isRecord(value)) return false;
  const { metrics, optimization, graph } = value;
  if (!isRecord(metrics) || !isRecord(optimization) || !isRecord(graph)) return false;
  const metricKeys = ["hubCount", "packCount", "ruleCount", "lockedRuleCount", "policyCount", "workspaceCount", "harnessCount", "overallScore"];
  return (
    metricKeys.every((k) => typeof metrics[k] === "number") &&
    typeof metrics["grade"] === "string" &&
    typeof optimization["quickWinCount"] === "number" &&
    Array.isArray(value["hubs"]) &&
    Array.isArray(value["rules"]) &&
    Array.isArray(value["policies"]) &&
    Array.isArray(value["workspaces"]) &&
    Array.isArray(graph["nodes"]) &&
    Array.isArray(graph["edges"])
  );
}

/** The body of `POST /api/action` in standalone browser mode. */
export interface StandaloneActionResult {
  readonly ok: boolean;
  readonly message: string | null;
  readonly snapshot: DashboardSnapshot | null;
}

export function parseStandaloneActionResult(value: unknown): StandaloneActionResult {
  if (!isRecord(value)) return { ok: false, message: null, snapshot: null };
  const snapshot = value["snapshot"];
  return {
    ok: value["ok"] !== false,
    message: typeof value["message"] === "string" ? value["message"] : null,
    snapshot: isDashboardSnapshot(snapshot) ? snapshot : null,
  };
}

/** Wire contract for both Browser SSE `event: snapshot` and SEP-1865 `rulebook_dashboard_watch`. */
export interface LiveWatchEventPayload {
  readonly changed: boolean;
  readonly revision: string | null;
  readonly changedFile: string | null;
  readonly changedScope: string | null;
  readonly snapshot: DashboardSnapshot | null;
  readonly uiChanged: boolean;
  readonly cssChanged: boolean;
  readonly jsChanged: boolean;
  readonly uiRevision: string | null;
  readonly cssRevision: string | null;
  readonly jsRevision: string | null;
  readonly uiCss: string | null;
}

export function parseLiveWatchEvent(value: unknown): LiveWatchEventPayload | null {
  if (!isRecord(value)) return null;
  const revision = typeof value["revision"] === "string" ? value["revision"] : null;
  const changedFile = typeof value["changedFile"] === "string" ? value["changedFile"] : null;
  const changedScope = typeof value["changedScope"] === "string" ? value["changedScope"] : null;
  const rawSnap = value["snapshot"];
  const snapshot = isDashboardSnapshot(rawSnap) ? rawSnap : null;
  const uiChanged = value["uiChanged"] === true;
  const cssChanged = value["cssChanged"] === true;
  const jsChanged = value["jsChanged"] === true;
  const uiRevision = typeof value["uiRevision"] === "string" ? value["uiRevision"] : snapshot?.uiRevision ?? null;
  const cssRevision = typeof value["cssRevision"] === "string" ? value["cssRevision"] : snapshot?.cssRevision ?? null;
  const jsRevision = typeof value["jsRevision"] === "string" ? value["jsRevision"] : snapshot?.jsRevision ?? null;
  const uiCss = typeof value["uiCss"] === "string" ? value["uiCss"] : null;
  const changed = typeof value["changed"] === "boolean" ? value["changed"] : snapshot !== null || uiChanged;
  return {
    changed,
    revision: revision ?? snapshot?.revision ?? null,
    changedFile,
    changedScope,
    snapshot,
    uiChanged,
    cssChanged,
    jsChanged,
    uiRevision,
    cssRevision,
    jsRevision,
    uiCss,
  };
}

export interface HostSurfaceCapabilities {
  readonly isMcpApp: boolean;
  readonly canCallTools: boolean;
  readonly canSendMessage: boolean;
  readonly canUpdateContext: boolean;
  readonly canOpenLinks: boolean;
  readonly canOpenSidePaneFile: boolean;
}

/** A self-dismissing confirmation. `leaving` is true while it fades out. */
export interface ToastView {
  readonly id: number;
  readonly message: string;
  readonly leaving: boolean;
}

/** Where the theme wipe starts: the centre of the theme button, in viewport pixels. */
export interface ThemeWipeOrigin {
  readonly x: number;
  readonly y: number;
}

export interface DashboardUiState {
  readonly loading: boolean;
  readonly busyAction: string | null;
  readonly liveLink: LiveLinkState;
  readonly livePulseSeq: number;
  readonly theme: ThemeId;
  readonly tab: DashboardTabId;
  readonly graphDetail: GraphDetailLevel;
  readonly searchQuery: string;
  readonly orgFilter: string;
  readonly hubFilter: string;
  readonly modeFilter: string;
  readonly lockedOnly: boolean;
  readonly selectedNodeId: string | null;
  readonly hoveredNodeId: string | null;
  readonly expandedHubs: ReadonlySet<string>;
  readonly zoom: number;
  readonly panX: number;
  readonly panY: number;
  readonly toasts: readonly ToastView[];
  /** The latest real user or system event, printed after `last:` in the status bar. */
  readonly lastEvent: string | null;
  readonly error: string | null;
  readonly snapshot: DashboardSnapshot | null;
}

export interface DashboardActions {
  readonly setTab: (tab: DashboardTabId) => void;
  readonly setGraphDetail: (detail: GraphDetailLevel) => void;
  readonly setSearch: (q: string) => void;
  readonly setOrgFilter: (org: string) => void;
  readonly setHubFilter: (hub: string) => void;
  readonly setModeFilter: (mode: string) => void;
  readonly toggleLockedOnly: () => void;
  readonly selectNode: (nodeId: string | null) => void;
  readonly hoverNode: (nodeId: string | null) => void;
  readonly toggleHubExpand: (hubName: string) => void;
  readonly setZoomPan: (zoom: number, panX: number, panY: number) => void;
  readonly resetViewport: () => void;
  readonly toggleTheme: (origin: ThemeWipeOrigin | null) => void;
  readonly reportEvent: (text: string) => void;
  readonly refresh: () => void;
  readonly syncAll: () => void;
  readonly runSafeOptimize: () => void;
  readonly openFileInPane: (absPath: string) => void;
  readonly openExternalUrl: (url: string) => void;
  readonly attachNodeToChat: (node: GraphNode) => void;
}
