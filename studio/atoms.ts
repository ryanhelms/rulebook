// Atomic Design Layer 1: Atoms — Helms primitives as plain markup: StatusLight, Tag, Kind, Button,
// Avatar, budget meter, ProductMark, and safe HTML escaping. Every colour comes from a Helms token class.

import type { StatusLightState, UiActionId } from "./types.ts";

export type TagTone = "neutral" | "accent" | "ok" | "todo";
export type KindTone = "neutral" | "always" | "glob" | "manual" | "locked" | "policy";
export type ButtonVariant = "primary" | "secondary";
export type AvatarSize = "sm" | "md";

export function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function truncateText(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  return `${text.slice(0, Math.max(1, maxLen - 1))}…`;
}

export function formatCount(value: number): string {
  return Math.round(value).toLocaleString("en-US");
}

/** `1 rule`, `2 rules`: a count with its noun, so a label never prints `rule(s)`. */
export function formatCountNoun(count: number, singular: string, plural: string = `${singular}s`): string {
  return `${formatCount(count)} ${count === 1 ? singular : plural}`;
}

// ---- StatusLight ---------------------------------------------------------------------------

/** A 6px square light. It never carries meaning alone: use `renderStateLine` to print its word. */
export function renderStatusLight(state: StatusLightState): string {
  const attr = state === "idle" ? "" : ` data-state="${state}"`;
  return `<i class="nx-led"${attr} aria-hidden="true"></i>`;
}

export interface StateLineProps {
  readonly state: StatusLightState;
  readonly word: string;
}

/** A light and its word, for example `◆ active` or `■ synced`. */
export function renderStateLine(props: StateLineProps): string {
  const attr = props.state === "idle" ? "" : ` data-state="${props.state}"`;
  return `<span class="nx-state label"${attr}>${renderStatusLight(props.state)}<b>${escapeHtml(props.word)}</b></span>`;
}

// ---- Tag and Kind --------------------------------------------------------------------------

export function renderTag(label: string, tone: TagTone = "neutral"): string {
  const cls = tone === "neutral" ? "tag" : `tag ${tone}`;
  return `<span class="${cls}">${escapeHtml(label)}</span>`;
}

export function renderKind(label: string, tone: KindTone = "neutral"): string {
  const cls = tone === "neutral" ? "kind" : `kind k-${tone}`;
  return `<span class="${cls}">${escapeHtml(label)}</span>`;
}

const MODE_KIND_TONES: Readonly<Record<string, KindTone>> = {
  always: "always",
  glob: "glob",
  manual: "manual",
};

/** The chip for a rule mode: `always`, `glob`, `manual`, or `auto` for an on-demand rule. */
export function renderModeKind(mode: string): string {
  const clean = mode || "always";
  const label = clean === "on-demand" ? "auto" : clean;
  return renderKind(label, MODE_KIND_TONES[clean] ?? "neutral");
}

export function renderLockedKind(): string {
  return renderKind("locked", "locked");
}

// ---- Buttons -------------------------------------------------------------------------------

export interface ButtonAtomProps {
  readonly label: string;
  readonly action: UiActionId;
  readonly payload?: string | undefined;
  /** At most one `primary` button may be in a view. Every other action is `secondary`. */
  readonly variant?: ButtonVariant | undefined;
  readonly disabled?: boolean | undefined;
}

function actionAttrs(action: UiActionId, payload: string | undefined): string {
  const payloadAttr = payload !== undefined ? ` data-payload="${escapeHtml(payload)}"` : "";
  return `data-action="${action}"${payloadAttr}`;
}

export function renderButton(props: ButtonAtomProps): string {
  const cls = props.variant === "primary" ? "btn sm primary" : "btn sm";
  // aria-disabled, not disabled: the button keeps keyboard focus while an action runs. The shell ignores its clicks.
  const dis = props.disabled ? ` aria-disabled="true"` : "";
  return `<button type="button" class="${cls}" ${actionAttrs(props.action, props.payload)}${dis}>${escapeHtml(props.label)}</button>`;
}

export interface MiniButtonAtomProps {
  readonly label: string;
  readonly action: UiActionId;
  readonly payload?: string | undefined;
  /** `raw` keeps the label's own case, for a file path or an id. */
  readonly raw?: boolean | undefined;
  readonly pressed?: boolean | undefined;
  readonly expanded?: boolean | undefined;
  readonly title?: string | undefined;
}

export function renderMiniButton(props: MiniButtonAtomProps): string {
  const cls = props.raw ? "nx-mini raw" : "nx-mini";
  const pressed = props.pressed !== undefined ? ` aria-pressed="${props.pressed ? "true" : "false"}"` : "";
  const expanded = props.expanded !== undefined ? ` aria-expanded="${props.expanded ? "true" : "false"}"` : "";
  const title = props.title !== undefined ? ` title="${escapeHtml(props.title)}"` : "";
  return `<button type="button" class="${cls}" ${actionAttrs(props.action, props.payload)}${pressed}${expanded}${title}>${escapeHtml(props.label)}</button>`;
}

/** A text button that selects a node: the accessible way into the details panel. */
export function renderSelectLink(label: string, nodeId: string): string {
  return `<button type="button" class="rb-link" ${actionAttrs("select-node", nodeId)}>${escapeHtml(label)}</button>`;
}

export function renderCloseButton(action: UiActionId, ariaLabel: string): string {
  return `<button type="button" class="nx-icon-btn quiet" data-action="${action}" aria-label="${escapeHtml(ariaLabel)}"><svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M4 4l8 8M12 4l-8 8"/></svg></button>`;
}

// ---- Avatar --------------------------------------------------------------------------------

export interface HarnessIdentity {
  /** The two letters on the tile. */
  readonly letters: string;
  /** The `data-host` that picks the agent colour, or null for a tool tile on `bg-400`. */
  readonly host: "claude" | "codex" | "antigravity" | "gemini" | null;
}

const HARNESS_IDENTITIES: Readonly<Record<string, HarnessIdentity>> = {
  claude: { letters: "CC", host: "claude" },
  codex: { letters: "CX", host: "codex" },
  antigravity: { letters: "AG", host: "antigravity" },
  gemini: { letters: "GM", host: "gemini" },
  copilot: { letters: "CP", host: null },
  cursor: { letters: "CU", host: null },
  windsurf: { letters: "WS", host: null },
};

/** An agent colour names an agent only. A harness without one gets a neutral tool tile. */
export function resolveHarnessIdentity(harnessId: string): HarnessIdentity {
  return HARNESS_IDENTITIES[harnessId] ?? { letters: harnessId.slice(0, 2).toUpperCase() || "??", host: null };
}

/** The square two-letter tile. It is hidden from screen readers, so print the name beside it. */
export function renderAvatar(harnessId: string, size: AvatarSize = "sm"): string {
  const identity = resolveHarnessIdentity(harnessId);
  const cls = size === "sm" ? "nx-avatar sm" : "nx-avatar";
  const host = identity.host ? ` data-host="${identity.host}"` : "";
  return `<span class="${cls}"${host} aria-hidden="true">${escapeHtml(identity.letters)}</span>`;
}

// ---- Budget meter --------------------------------------------------------------------------

export interface BudgetReading {
  readonly percent: number;
  readonly tone: "ok" | "warn" | "fail";
  /** The word beside the meter: `ok`, `near cap` or `over cap`. */
  readonly word: string;
}

export function readBudget(usedBytes: number, capBytes: number): BudgetReading {
  const safeCap = Math.max(1, capBytes);
  const percent = Math.round((usedBytes / safeCap) * 100);
  if (percent >= 100) return { percent, tone: "fail", word: "over cap" };
  if (percent >= 75) return { percent, tone: "warn", word: "near cap" };
  return { percent, tone: "ok", word: "ok" };
}

/** A square linear meter. The fill is a `transform`, so nothing animates width. */
export function renderBudgetMeter(usedBytes: number, capBytes: number, label: string): string {
  const reading = readBudget(usedBytes, capBytes);
  const fill = Math.max(0, Math.min(1, reading.percent / 100));
  const tone = reading.tone === "ok" ? "" : ` data-tone="${reading.tone}"`;
  return `<div class="rb-meter"${tone} role="meter" aria-label="${escapeHtml(label)}" aria-valuemin="0" aria-valuemax="${Math.max(1, capBytes)}" aria-valuenow="${Math.max(0, usedBytes)}" aria-valuetext="${reading.percent}% of budget, ${reading.word}"><i style="--v:${fill.toFixed(3)}"></i></div>`;
}

// ---- ProductMark ---------------------------------------------------------------------------

/** Rulebook's ProductMark on the 72-unit grid: the canonical spine, three rule rails and one node.
 *  The same drawing as `assets/logo.svg`, in token colours. Hidden from screen readers: the name sits beside it. */
export function renderProductMark(): string {
  return `<span class="nx-product-mark" aria-hidden="true"><svg viewBox="0 0 72 72" focusable="false"><path class="pm-rail" style="--i:0" d="M8 6H16V66H8Z"/><path class="pm-rail" style="--i:1" d="M22 8H64V16H22Z"/><path class="pm-rail" style="--i:2" d="M22 32H46V40H22Z"/><path class="pm-rail" style="--i:3" d="M22 56H64V64H22Z"/><circle class="pm-node" cx="58" cy="36" r="6.1"/></svg></span>`;
}
