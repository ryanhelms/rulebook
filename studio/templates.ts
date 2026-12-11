// Atomic Design Layer 4: Templates — the Helms console shell. It mounts the page wireframe once
// (skip link, top bar, notes, facts, control bar, stage + details panel, toasts, status bar), then
// redraws only the regions whose markup changed. Lights, the rail node, the floor's pan and zoom,
// lineage focus and the clock update in place, so nothing replays and the search caret never moves.

import { formatCount } from "./atoms.ts";
import {
  readHygiene,
  readNetworkLink,
  readSession,
  renderControlBarMolecule,
  renderFactsMolecule,
  renderHarnessLightsMolecule,
  renderLoadingMolecule,
  renderTopActionsMolecule,
} from "./molecules.ts";
import type { LightReading } from "./molecules.ts";
import {
  computeLineage,
  renderHubsOrganism,
  renderInspectorOrganism,
  renderNetworkGraphOrganism,
  renderNotesOrganism,
  renderRulesAndPoliciesOrganism,
  renderStatusBarOrganism,
  renderTopBarOrganism,
  renderWorkspacesOrganism,
} from "./organisms.ts";
import type { LineageEdge } from "./organisms.ts";
import { DASHBOARD_VIEWS, isDashboardTabId, isGraphDetailLevel } from "./types.ts";
import type {
  DashboardActions,
  DashboardSnapshot,
  DashboardTabId,
  DashboardUiState,
  FilterKey,
  HostSurfaceCapabilities,
  ToastView,
  UiActionId,
} from "./types.ts";

const ZOOM_MIN = 0.45;
const ZOOM_MAX = 2.6;
/** The smallest scale the home view may use before the floor asks to be panned instead. */
const HOME_ZOOM_MIN = 0.7;
const ZOOM_STEP = 1.2;
const WHEEL_STEP = 1.09;
const GRID_CELL = 32;
const COPY_RESET_MS = 1600;
const COUNT_UP_MS = 800;

type ViewRenderer = (snapshot: DashboardSnapshot, state: DashboardUiState) => string;

const VIEW_RENDERERS: Readonly<Record<DashboardTabId, ViewRenderer>> = {
  network: renderNetworkGraphOrganism,
  hubs: renderHubsOrganism,
  rules: renderRulesAndPoliciesOrganism,
  workspaces: renderWorkspacesOrganism,
};

type ActionHandler = (payload: string, source: Element, event: Event) => void;

interface FloorView {
  zoom: number;
  panX: number;
  panY: number;
}

/** The fitted view the floor returns to: the scale and offset that `zoom 100%` stands for. */
interface FloorHome {
  readonly zoom: number;
  readonly x: number;
  readonly y: number;
}

interface PanGesture {
  readonly pointerId: number;
  readonly startClientX: number;
  readonly startClientY: number;
  readonly startPanX: number;
  readonly startPanY: number;
}

function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function requireEl<TElement extends Element>(root: ParentNode, selector: string): TElement {
  const el = root.querySelector<TElement>(selector);
  if (!el) throw new Error(`Rulebook studio shell is missing ${selector}`);
  return el;
}

/** The key that finds a control again after its region is redrawn: its id, or its action and payload. */
function focusKeyOf(el: Element): string | null {
  if (el.id) return `#${el.id}`;
  const action = el.getAttribute("data-action");
  return action ? `${action}\u0000${el.getAttribute("data-payload") ?? ""}` : null;
}

function findByFocusKey(root: Element, key: string): HTMLElement | SVGElement | null {
  for (const el of root.querySelectorAll<HTMLElement | SVGElement>("[id], [data-action]")) {
    if (focusKeyOf(el) === key) return el;
  }
  return null;
}

/** A region of the shell. It redraws only when its markup changes, and keeps keyboard focus when it does. */
class Region {
  private html: string | null = null;

  constructor(readonly el: HTMLElement) {}

  wouldChange(html: string): boolean {
    return html !== this.html;
  }

  patch(html: string): boolean {
    if (html === this.html) return false;
    const active = document.activeElement;
    const key = active && this.el.contains(active) ? focusKeyOf(active) : null;
    const hadFocus = active !== null && this.el.contains(active);
    this.el.innerHTML = html;
    this.html = html;
    if (hadFocus) {
      const next = (key ? findByFocusKey(this.el, key) : null) ?? this.el.querySelector<HTMLElement>("[data-focus-fallback], button, [tabindex]");
      next?.focus({ preventScroll: true });
    }
    return true;
  }
}

class StudioShell {
  private state: DashboardUiState;
  private hostCaps: HostSurfaceCapabilities;

  private readonly top: HTMLElement;
  private readonly rail: HTMLElement;
  private readonly main: HTMLElement;
  private readonly stage: HTMLElement;
  private readonly scrim: HTMLElement;
  private readonly live: HTMLElement;
  private readonly toasts: HTMLElement;
  private readonly themeButton: HTMLElement;
  private readonly statusBar: HTMLElement;

  private readonly actionsRegion: Region;
  private readonly notesRegion: Region;
  private readonly factsRegion: Region;
  private readonly controlsRegion: Region;
  private readonly viewRegion: Region;
  private readonly inspectorRegion: Region;
  private readonly harnessLightsRegion: Region;

  private readonly handlers: Readonly<Record<UiActionId, ActionHandler>>;

  private readonly floorView: FloorView = { zoom: 1, panX: 0, panY: 0 };
  private pan: PanGesture | null = null;
  private transformFrame = 0;
  private floorEdges: readonly LineageEdge[] = [];
  private hoverId: string | null = null;
  private spotFloor: HTMLElement | null = null;

  private countedUp = false;
  private railReady = false;
  private lastTab: DashboardTabId | null = null;
  private hadSnapshot = false;
  private wasBusy = false;
  private lastLivePulseSeq = 0;
  private wasInspectorOpen = false;
  private shownEvent: string | null = null;
  private expandedSeen: ReadonlySet<string> = new Set<string>();

  constructor(
    private readonly root: HTMLElement,
    private readonly actions: DashboardActions,
    state: DashboardUiState,
    hostCaps: HostSurfaceCapabilities,
  ) {
    this.state = state;
    this.hostCaps = hostCaps;

    root.innerHTML = `
      <a class="skip" href="#rb-main" data-action="skip-to-main">Skip to content</a>
      ${renderTopBarOrganism()}
      <main class="rb-main" id="rb-main" tabindex="-1">
        <div class="rb-notes" data-region="notes"></div>
        <section class="rb-facts facts" data-region="facts" aria-label="Network facts" hidden></section>
        <div class="rb-controls" data-region="controls" hidden></div>
        <div class="rb-stage" data-region="stage" data-details="closed">
          <div class="rb-view" data-region="view"></div>
          <aside class="panel rb-inspector" data-region="inspector" aria-label="Details" hidden></aside>
        </div>
      </main>
      <div class="nx-scrim rb-scrim" data-region="scrim" data-action="close-inspector" hidden></div>
      <div class="nx-dock"><div class="nx-toasts" data-region="toasts" role="status" aria-live="polite"></div></div>
      <p class="nx-sr" data-region="live" aria-live="polite"></p>
      ${renderStatusBarOrganism()}
    `;

    this.top = requireEl<HTMLElement>(root, "#rb-top");
    this.rail = requireEl<HTMLElement>(root, '[data-slot="rail"]');
    this.main = requireEl<HTMLElement>(root, "#rb-main");
    this.stage = requireEl<HTMLElement>(root, '[data-region="stage"]');
    this.scrim = requireEl<HTMLElement>(root, '[data-region="scrim"]');
    this.live = requireEl<HTMLElement>(root, '[data-region="live"]');
    this.toasts = requireEl<HTMLElement>(root, '[data-region="toasts"]');
    this.themeButton = requireEl<HTMLElement>(root, '[data-slot="theme"]');
    this.statusBar = requireEl<HTMLElement>(root, ".status");

    this.actionsRegion = new Region(requireEl<HTMLElement>(root, '[data-slot="actions"]'));
    this.notesRegion = new Region(requireEl<HTMLElement>(root, '[data-region="notes"]'));
    this.factsRegion = new Region(requireEl<HTMLElement>(root, '[data-region="facts"]'));
    this.controlsRegion = new Region(requireEl<HTMLElement>(root, '[data-region="controls"]'));
    this.viewRegion = new Region(requireEl<HTMLElement>(root, '[data-region="view"]'));
    this.inspectorRegion = new Region(requireEl<HTMLElement>(root, '[data-region="inspector"]'));
    this.harnessLightsRegion = new Region(requireEl<HTMLElement>(root, "[data-harness-lights]"));

    this.handlers = this.buildHandlers();
    this.bindEvents();
    this.startClock();
  }

  // ---- render ------------------------------------------------------------------------------------

  render(state: DashboardUiState, hostCaps: HostSurfaceCapabilities): void {
    this.state = state;
    this.hostCaps = hostCaps;
    const snap = state.snapshot;

    this.renderTopBar();
    this.notesRegion.patch(renderNotesOrganism(state));

    this.factsRegion.el.hidden = snap === null;
    if (snap !== null && this.factsRegion.patch(renderFactsMolecule(snap.metrics))) {
      this.countUpFacts();
    }

    this.renderControls(snap);
    this.renderView(snap);
    this.renderInspector(snap);
    this.syncToasts(state.toasts);
    this.renderStatusBar(snap);
    this.positionRail();
  }

  private renderTopBar(): void {
    const { state } = this;
    this.setLight(requireEl<HTMLElement>(this.top, '[data-slot="network"]'), readNetworkLink(state));
    this.actionsRegion.patch(renderTopActionsMolecule(state));

    const themeWord = requireEl<HTMLElement>(this.themeButton, "b");
    if (themeWord.textContent !== state.theme) themeWord.textContent = state.theme;
    this.themeButton.setAttribute("aria-label", `Theme: ${state.theme}. Switch to ${state.theme === "dark" ? "light" : "dark"}.`);

    // A signal runs along the bar's rail once on an action start OR when a live filesystem update lands.
    const busy = state.busyAction !== null;
    const liveArrived = state.livePulseSeq !== this.lastLivePulseSeq;
    this.lastLivePulseSeq = state.livePulseSeq;
    this.top.dataset["busy"] = busy ? "true" : "false";
    if ((busy && !this.wasBusy) || liveArrived) {
      this.top.classList.remove("is-run");
      void this.top.offsetWidth;
      this.top.classList.add("is-run");
    }
    this.wasBusy = busy;
  }

  private renderControls(snap: DashboardSnapshot | null): void {
    const { state } = this;
    this.controlsRegion.el.hidden = snap === null;
    if (snap === null) return;
    const orgs = [...new Set(snap.hubs.map((h) => h.org).concat(snap.workspaces.map((w) => w.org)))].filter(Boolean).sort();
    this.controlsRegion.patch(renderControlBarMolecule(state, orgs, snap.hubs.map((h) => h.name)));
    // The search value is set in place, never through markup, so live typing keeps its caret.
    const search = this.controlsRegion.el.querySelector<HTMLInputElement>("#rb-search-input");
    if (search && search.value !== state.searchQuery) search.value = state.searchQuery;
  }

  private renderView(snap: DashboardSnapshot | null): void {
    const { state } = this;
    const html = snap === null ? (state.loading ? renderLoadingMolecule() : "") : VIEW_RENDERERS[state.tab](snap, state);
    if (this.viewRegion.wouldChange(html)) {
      // Blocks rise in once, when a view opens or the first data lands. A filter redraws in place.
      const arriving = snap !== null && (!this.hadSnapshot || this.lastTab !== state.tab);
      this.viewRegion.el.classList.toggle("is-arriving", arriving);
      this.viewRegion.patch(html);
      this.floorEdges = this.collectFloorEdges();
      this.hoverId = null;
      this.spotFloor = null;
      this.markNewlyExpandedHubs();
    }
    this.hadSnapshot = snap !== null;
    this.lastTab = state.tab;
    this.expandedSeen = state.expandedHubs;

    // The shell owns the floor's live pan and zoom; state is the value to restore after a redraw.
    if (this.pan === null) {
      this.floorView.zoom = state.zoom;
      this.floorView.panX = state.panX;
      this.floorView.panY = state.panY;
    }
    this.applyFloorTransform();
    this.syncSelection();
    this.applyLineageFocus();
  }

  private markNewlyExpandedHubs(): void {
    for (const name of this.state.expandedHubs) {
      if (this.expandedSeen.has(name)) continue;
      for (const tbl of this.viewRegion.el.querySelectorAll<HTMLElement>(".tbl")) {
        const toggle = tbl.parentElement?.querySelector('[data-action="toggle-hub-expand"]');
        if (toggle?.getAttribute("data-payload") === name) tbl.classList.add("rb-drop");
      }
    }
  }

  private renderInspector(snap: DashboardSnapshot | null): void {
    const html = snap === null ? "" : renderInspectorOrganism(snap, this.state, this.hostCaps);
    const open = html !== "";
    const region = this.inspectorRegion;
    region.el.hidden = !open;
    this.scrim.hidden = !open;
    this.stage.dataset["details"] = open ? "open" : "closed";
    if (region.patch(html) && open) {
      const scroller = region.el.querySelector<HTMLElement>(".rb-inspector-scroll");
      if (scroller) scroller.scrollTop = 0;
    }
    // On a small screen the panel slides over the page, so focus moves into it.
    if (open && !this.wasInspectorOpen && window.matchMedia("(max-width: 1179px)").matches) {
      region.el.querySelector<HTMLElement>('[data-action="close-inspector"]')?.focus({ preventScroll: true });
    }
    this.wasInspectorOpen = open;
  }

  private renderStatusBar(snap: DashboardSnapshot | null): void {
    const { state, statusBar } = this;
    this.setLight(requireEl<HTMLElement>(statusBar, '[data-slot="session"]'), readSession(state));
    this.setLight(requireEl<HTMLElement>(statusBar, '[data-slot="status-network"]'), readNetworkLink(state));

    // Show only what this page can check: without a snapshot there is no harness or hygiene segment.
    const harnesses = requireEl<HTMLElement>(statusBar, '[data-slot="harnesses"]');
    const hygiene = requireEl<HTMLElement>(statusBar, '[data-slot="hygiene"]');
    harnesses.hidden = snap === null;
    hygiene.hidden = snap === null;
    if (snap !== null) {
      const ids = snap.graph.nodes.flatMap((n) => (n.kind === "harness" && n.harnessId ? [n.harnessId] : []));
      requireEl<HTMLElement>(harnesses, "[data-harness-count]").textContent = formatCount(snap.metrics.harnessCount);
      // While a sync runs, projections are being written to every harness: their lights turn live.
      this.harnessLightsRegion.patch(renderHarnessLightsMolecule(ids, state.busyAction === "sync"));
      this.setLight(hygiene, readHygiene(snap.metrics));
    }

    // `last:` prints the latest real event, in three steps, each time it changes.
    if (state.lastEvent !== this.shownEvent) {
      this.shownEvent = state.lastEvent;
      const word = document.createElement("b");
      word.className = "nx-tick";
      word.textContent = state.lastEvent ?? "none";
      requireEl<HTMLElement>(statusBar, '[data-slot="last"]').replaceChildren(word);
    }
  }

  /** Sets a light and the word beside it in place, so a light turns into a diamond instead of being redrawn. */
  private setLight(segment: HTMLElement, reading: LightReading): void {
    const led = requireEl<HTMLElement>(segment, ".nx-led");
    const word = requireEl<HTMLElement>(segment, "b");
    for (const el of [segment, led]) {
      if (reading.state === "idle") el.removeAttribute("data-state");
      else el.setAttribute("data-state", reading.state);
    }
    if (word.textContent !== reading.word) word.textContent = reading.word;
  }

  private syncToasts(toasts: readonly ToastView[]): void {
    const wanted = new Set<string>(toasts.map((t) => String(t.id)));
    for (const el of [...this.toasts.children]) {
      if (!wanted.has(el.getAttribute("data-toast-id") ?? "")) el.remove();
    }
    for (const toast of toasts) {
      let el: Element | null = null;
      for (const child of this.toasts.children) {
        if (child.getAttribute("data-toast-id") === String(toast.id)) el = child;
      }
      if (!el) {
        el = document.createElement("p");
        el.className = "nx-toast";
        el.setAttribute("data-toast-id", String(toast.id));
        el.textContent = toast.message;
        this.toasts.append(el);
      }
      el.classList.toggle("is-out", toast.leaving);
    }
  }

  /** Facts count up from 0 once, on the first load. With reduced motion the final number is simply there. */
  private countUpFacts(): void {
    if (this.countedUp) return;
    this.countedUp = true;
    if (prefersReducedMotion()) return;
    const cells = [...this.factsRegion.el.querySelectorAll<HTMLElement>("b[data-count]")].map((el) => ({
      el,
      target: Number(el.dataset["count"] ?? "0"),
    }));
    const startedAt = performance.now();
    const tick = (now: number): void => {
      const t = Math.min(1, (now - startedAt) / COUNT_UP_MS);
      const eased = 1 - (1 - t) ** 3;
      for (const cell of cells) cell.el.textContent = formatCount(cell.target * eased);
      if (t < 1) window.requestAnimationFrame(tick);
    };
    window.requestAnimationFrame(tick);
  }

  private startClock(): void {
    const clock = requireEl<HTMLElement>(this.statusBar, '[data-slot="clock"]');
    const two = (n: number): string => String(n).padStart(2, "0");
    const tick = (): void => {
      const now = new Date();
      clock.textContent = `${two(now.getHours())}:${two(now.getMinutes())}:${two(now.getSeconds())}`;
    };
    tick();
    window.setInterval(tick, 1000);
  }

  // ---- the rail: the round node sits above the open view and slides when the view changes --------

  private positionRail(): void {
    const controls = this.controlsRegion.el;
    const railLeft = this.rail.getBoundingClientRect().left;
    const centreOf = (id: DashboardTabId): number | null => {
      const button = controls.querySelector<HTMLElement>(`[data-views] button[data-payload="${id}"]`);
      if (!button) return null;
      const box = button.getBoundingClientRect();
      return box.width === 0 ? null : box.left + box.width / 2 - railLeft;
    };

    const current = controls.hidden ? null : centreOf(this.state.tab);
    if (current === null) {
      this.rail.style.setProperty("--nx-on", "0");
      return;
    }
    for (const view of DASHBOARD_VIEWS) {
      const station = this.rail.querySelector<HTMLElement>(`[data-station="${view.id}"]`);
      const x = centreOf(view.id);
      if (!station || x === null) continue;
      station.style.setProperty("--x", `${x.toFixed(1)}px`);
      station.classList.toggle("is-current", view.id === this.state.tab);
    }
    this.rail.style.setProperty("--nx-x", `${current.toFixed(1)}px`);
    this.rail.style.setProperty("--nx-on", "1");
    if (!this.railReady) {
      // Place the node first, then let it slide: it must not fly in from the corner on load.
      this.railReady = true;
      window.requestAnimationFrame(() => window.requestAnimationFrame(() => this.rail.classList.add("is-ready")));
    }
  }

  private measureStickyHeights(): void {
    const barH = this.top.getBoundingClientRect().height;
    const controlsH = this.controlsRegion.el.hidden ? 0 : this.controlsRegion.el.getBoundingClientRect().height;
    const style = document.documentElement.style;
    style.setProperty("--rb-bar-h", `${Math.round(barH)}px`);
    style.setProperty("--rb-sticky-h", `${Math.round(barH + controlsH)}px`);
  }

  // ---- the floor: pan, zoom, pointer readout, lineage -------------------------------------------

  private floorSvg(): SVGSVGElement | null {
    return this.viewRegion.el.querySelector<SVGSVGElement>("#rb-graph-svg");
  }

  /**
   * The floor's home view. The graph is drawn in CSS pixels, so its type stays sharp. Home fits the
   * graph to the floor's width, never larger than 1:1 and never smaller than `HOME_ZOOM_MIN`, and
   * starts at the top row. The zoom the user sees is relative to home: `100%` is this view.
   */
  private floorHome(): FloorHome {
    const svg = this.floorSvg();
    const canvasW = Number(svg?.getAttribute("data-canvas-w") ?? 0);
    const floorW = svg?.getBoundingClientRect().width ?? 0;
    if (!(canvasW > 0) || !(floorW > 0)) return { zoom: 1, x: 0, y: 0 };
    const zoom = Math.min(1, Math.max(HOME_ZOOM_MIN, floorW / canvasW));
    return { zoom, x: Math.max(0, (floorW - canvasW * zoom) / 2), y: 0 };
  }

  private applyFloorTransform(): void {
    const group = this.viewRegion.el.querySelector<SVGGElement>("#rb-graph-transform");
    if (!group) return;
    const { zoom, panX, panY } = this.floorView;
    const home = this.floorHome();
    group.setAttribute(
      "transform",
      `translate(${(home.x + panX).toFixed(2)} ${(home.y + panY).toFixed(2)}) scale(${(home.zoom * zoom).toFixed(4)})`,
    );
    const percent = `${Math.round(zoom * 100)}%`;
    for (const el of this.viewRegion.el.querySelectorAll<HTMLElement>("[data-zoom-label], [data-coord-zoom]")) {
      if (el.textContent !== percent) el.textContent = percent;
    }
  }

  private scheduleFloorTransform(): void {
    if (this.transformFrame !== 0) return;
    this.transformFrame = window.requestAnimationFrame(() => {
      this.transformFrame = 0;
      this.applyFloorTransform();
    });
  }

  private commitFloorView(): void {
    this.actions.setZoomPan(this.floorView.zoom, this.floorView.panX, this.floorView.panY);
  }

  /** Zooms about a point given in client pixels, or about the centre of the floor. */
  private zoomFloor(factor: number, clientX?: number, clientY?: number): void {
    const svg = this.floorSvg();
    if (!svg) return;
    const box = svg.getBoundingClientRect();
    const home = this.floorHome();
    // The anchor and the pan are both in floor pixels: the SVG has no viewBox.
    const anchorX = (clientX ?? box.left + box.width / 2) - box.left - home.x;
    const anchorY = (clientY ?? box.top + box.height / 2) - box.top - home.y;
    const view = this.floorView;
    const next = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, view.zoom * factor));
    const ratio = next / view.zoom;
    view.panX = anchorX - (anchorX - view.panX) * ratio;
    view.panY = anchorY - (anchorY - view.panY) * ratio;
    view.zoom = next;
    this.scheduleFloorTransform();
    this.commitFloorView();
  }

  private collectFloorEdges(): readonly LineageEdge[] {
    const byId = new Map<string, LineageEdge>();
    for (const el of this.viewRegion.el.querySelectorAll(".rb-edge[data-edge-id]")) {
      const id = el.getAttribute("data-edge-id");
      const from = el.getAttribute("data-from");
      const to = el.getAttribute("data-to");
      if (id && from && to) byId.set(id, { id, from, to });
    }
    return [...byId.values()];
  }

  /** Marks the selected item in whichever view is open: a floor card, a panel or a table row. */
  private syncSelection(): void {
    const selected = this.state.selectedNodeId;
    for (const el of this.viewRegion.el.querySelectorAll("[data-node-id]")) {
      const isSelected = selected !== null && el.getAttribute("data-node-id") === selected;
      el.classList.toggle("is-selected", isSelected);
      if (el.classList.contains("rb-node")) el.setAttribute("aria-pressed", isSelected ? "true" : "false");
    }
  }

  /** Lights the full upstream and downstream lineage of the hovered or selected node, and dims the rest. */
  private applyLineageFocus(): void {
    const floor = this.viewRegion.el.querySelector(".rb-floor");
    if (!floor) return;
    const nodes = [...floor.querySelectorAll(".rb-node")];
    const wanted = this.hoverId ?? this.state.selectedNodeId;
    const focusId = wanted !== null && nodes.some((n) => n.getAttribute("data-node-id") === wanted) ? wanted : null;
    const lineage = computeLineage(focusId, this.floorEdges);
    for (const node of nodes) {
      node.classList.toggle("is-dim", focusId !== null && !lineage.nodes.has(node.getAttribute("data-node-id") ?? ""));
    }
    for (const edge of floor.querySelectorAll(".rb-edge")) {
      const lit = focusId !== null && lineage.edges.has(edge.getAttribute("data-edge-id") ?? "");
      edge.classList.toggle("is-lit", lit);
      edge.classList.toggle("is-dim", focusId !== null && !lit);
    }
  }

  private setHover(nodeId: string | null): void {
    if (nodeId === this.hoverId) return;
    this.hoverId = nodeId;
    this.applyLineageFocus();
    this.actions.hoverNode(nodeId);
  }

  private setSpot(floor: HTMLElement | null, clientX = 0, clientY = 0): void {
    if (floor === null) {
      this.spotFloor?.style.setProperty("--nx-spot", "0");
      this.spotFloor = null;
      return;
    }
    if (this.spotFloor !== floor) {
      this.spotFloor?.style.setProperty("--nx-spot", "0");
      this.spotFloor = floor;
    }
    const box = floor.getBoundingClientRect();
    const x = clientX - box.left;
    const y = clientY - box.top;
    floor.style.setProperty("--nx-spot", "1");
    floor.style.setProperty("--nx-mx", `${x.toFixed(0)}px`);
    floor.style.setProperty("--nx-my", `${y.toFixed(0)}px`);
    const cell = floor.querySelector<HTMLElement>("[data-coord-cell]");
    const text = `${Math.max(0, Math.floor(x / GRID_CELL))},${Math.max(0, Math.floor(y / GRID_CELL))}`;
    if (cell && cell.textContent !== text) cell.textContent = text;
  }

  // ---- copy: Copy -> Copied, a signal along the box, and a polite announcement -------------------

  private async copyFrom(codeId: string, button: Element): Promise<void> {
    const code = document.getElementById(codeId);
    const box = button.closest(".install");
    const label = button.getAttribute("data-copy-label") ?? "value";
    const text = code?.textContent ?? "";
    if (!code || !box || text === "") return;

    let copied = false;
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
    } catch {
      copied = false;
    }

    if (copied) {
      box.setAttribute("data-state", "copied");
      button.setAttribute("data-state", "copied");
      button.textContent = "Copied";
      this.live.textContent = `Copied ${label}.`;
      this.actions.reportEvent(`copied ${label}`);
    } else {
      // Never print "Copied" for a copy that did not happen: select the text instead.
      const range = document.createRange();
      range.selectNodeContents(code);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      button.textContent = "Select";
      this.live.textContent = `The browser blocked the copy. The ${label} is selected: copy it with the keyboard.`;
      this.actions.reportEvent(`copy blocked: ${label}`);
    }
    window.setTimeout(() => {
      box.removeAttribute("data-state");
      button.removeAttribute("data-state");
      button.textContent = "Copy";
    }, COPY_RESET_MS);
  }

  // ---- events: bound once, read the latest state ------------------------------------------------

  private buildHandlers(): Readonly<Record<UiActionId, ActionHandler>> {
    const { actions } = this;
    return {
      "set-tab": (payload) => {
        if (isDashboardTabId(payload)) actions.setTab(payload);
      },
      "set-graph-detail": (payload) => {
        if (isGraphDetailLevel(payload)) actions.setGraphDetail(payload);
      },
      "toggle-locked": () => actions.toggleLockedOnly(),
      "select-node": (payload) => actions.selectNode(this.state.selectedNodeId === payload ? null : payload),
      "close-inspector": () => actions.selectNode(null),
      "toggle-hub-expand": (payload) => actions.toggleHubExpand(payload),
      "zoom-in": () => this.zoomFloor(ZOOM_STEP),
      "zoom-out": () => this.zoomFloor(1 / ZOOM_STEP),
      "zoom-reset": () => actions.resetViewport(),
      refresh: () => actions.refresh(),
      "sync-all": () => actions.syncAll(),
      "optimize-safe": () => actions.runSafeOptimize(),
      "open-file": (payload) => actions.openFileInPane(payload),
      "open-url": (payload) => actions.openExternalUrl(payload),
      "attach-context": (payload) => {
        const node = this.state.snapshot?.graph.nodes.find((n) => n.id === payload);
        if (node) actions.attachNodeToChat(node);
      },
      copy: (payload, source) => {
        void this.copyFrom(payload, source);
      },
      "toggle-theme": (_payload, source) => {
        const box = source.getBoundingClientRect();
        actions.toggleTheme({ x: box.left + box.width / 2, y: box.top + box.height / 2 });
      },
      "skip-to-main": (_payload, _source, event) => {
        event.preventDefault();
        this.main.focus();
      },
    };
  }

  private isUiActionId(value: string): value is UiActionId {
    return Object.hasOwn(this.handlers, value);
  }

  private runAction(source: Element, event: Event): void {
    if (source.getAttribute("aria-disabled") === "true") return;
    const action = source.getAttribute("data-action") ?? "";
    if (!this.isUiActionId(action)) return;
    this.handlers[action](source.getAttribute("data-payload") ?? "", source, event);
  }

  private bindEvents(): void {
    const { root, actions } = this;
    const targetOf = (ev: Event): Element | null => (ev.target instanceof Element ? ev.target : null);
    const floorOf = (el: Element | null): HTMLElement | null => el?.closest<HTMLElement>(".rb-floor") ?? null;

    root.addEventListener("click", (ev) => {
      const source = targetOf(ev)?.closest("[data-action]");
      if (source) this.runAction(source, ev);
    });

    root.addEventListener("keydown", (ev) => {
      const target = targetOf(ev);
      if (ev.key === "Escape" && this.state.selectedNodeId !== null) {
        actions.selectNode(null);
        return;
      }
      // A floor card is an SVG group with role="button": Enter and Space press it.
      if ((ev.key === "Enter" || ev.key === " ") && target?.classList.contains("rb-node")) {
        ev.preventDefault();
        this.runAction(target, ev);
      }
    });

    root.addEventListener("input", (ev) => {
      const target = targetOf(ev);
      if (target instanceof HTMLInputElement && target.id === "rb-search-input") actions.setSearch(target.value);
    });

    const filterSetters: Readonly<Record<FilterKey, (value: string) => void>> = {
      org: actions.setOrgFilter,
      hub: actions.setHubFilter,
      mode: actions.setModeFilter,
    };
    root.addEventListener("change", (ev) => {
      const target = targetOf(ev);
      if (!(target instanceof HTMLSelectElement)) return;
      const key = target.dataset["filter"];
      if (key === "org" || key === "hub" || key === "mode") filterSetters[key](target.value);
    });

    // Pan: drag the floor. A press on a card or a control is a click, not a drag.
    root.addEventListener("pointerdown", (ev) => {
      const target = targetOf(ev);
      const floor = floorOf(target);
      const svg = this.floorSvg();
      if (!floor || !svg || ev.button !== 0 || target?.closest("[data-action]")) return;
      this.pan = {
        pointerId: ev.pointerId,
        startClientX: ev.clientX,
        startClientY: ev.clientY,
        startPanX: this.floorView.panX,
        startPanY: this.floorView.panY,
      };
      floor.classList.add("is-panning");
      floor.setPointerCapture(ev.pointerId);
    });

    root.addEventListener("pointermove", (ev) => {
      const floor = floorOf(targetOf(ev));
      this.setSpot(floor, ev.clientX, ev.clientY);
      const pan = this.pan;
      if (!pan || pan.pointerId !== ev.pointerId) return;
      this.floorView.panX = pan.startPanX + (ev.clientX - pan.startClientX);
      this.floorView.panY = pan.startPanY + (ev.clientY - pan.startClientY);
      this.scheduleFloorTransform();
    });

    const endPan = (ev: PointerEvent): void => {
      if (!this.pan || this.pan.pointerId !== ev.pointerId) return;
      this.pan = null;
      this.viewRegion.el.querySelector(".rb-floor")?.classList.remove("is-panning");
      this.commitFloorView();
    };
    root.addEventListener("pointerup", endPan);
    root.addEventListener("pointercancel", endPan);
    root.addEventListener("pointerleave", () => this.setSpot(null));

    root.addEventListener(
      "wheel",
      (ev) => {
        if (!floorOf(targetOf(ev))) return;
        ev.preventDefault();
        this.zoomFloor(ev.deltaY < 0 ? WHEEL_STEP : 1 / WHEEL_STEP, ev.clientX, ev.clientY);
      },
      { passive: false },
    );

    // Lineage follows the pointer and keyboard focus. It changes classes only, never the markup.
    const nodeIdOf = (el: Element | null): string | null =>
      floorOf(el) ? (el?.closest(".rb-node")?.getAttribute("data-node-id") ?? null) : null;
    root.addEventListener("pointerover", (ev) => this.setHover(nodeIdOf(targetOf(ev))));
    root.addEventListener("focusin", (ev) => this.setHover(nodeIdOf(targetOf(ev))));
    root.addEventListener("focusout", () => this.setHover(null));

    // The rail node and the sticky offsets follow the real layout.
    const relayout = (): void => {
      this.measureStickyHeights();
      this.positionRail();
      this.scheduleFloorTransform();
    };
    const observer = new ResizeObserver(relayout);
    observer.observe(this.top);
    observer.observe(this.controlsRegion.el);
    // The floor's home view depends on its width, which changes when the details panel opens.
    observer.observe(this.viewRegion.el);
    window.addEventListener("resize", relayout);
    void document.fonts.ready.then(relayout);
  }
}

const SHELLS = new WeakMap<HTMLElement, StudioShell>();

/** Draws the studio into `rootEl`. The first call mounts the shell; later calls update it in place. */
export function renderDashboardShellTemplate(
  rootEl: HTMLElement,
  state: DashboardUiState,
  hostCaps: HostSurfaceCapabilities,
  actions: DashboardActions,
): void {
  let shell = SHELLS.get(rootEl);
  if (!shell) {
    shell = new StudioShell(rootEl, actions, state, hostCaps);
    SHELLS.set(rootEl, shell);
  }
  shell.render(state, hostCaps);
}
