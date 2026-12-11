// Atomic Design Layer 1: Atoms — token-driven primitives (badges, buttons, meters, safe HTML escaping).

export type BadgeTone = "neutral" | "info" | "success" | "warning" | "danger" | "violet";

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

export function renderBadge(label: string, tone: BadgeTone = "neutral"): string {
  const cls = tone === "neutral" ? "rb-badge" : `rb-badge rb-badge-${tone}`;
  return `<span class="${cls}">${escapeHtml(label)}</span>`;
}

export function renderModeBadge(mode: string): string {
  const clean = mode || "always";
  const tone: BadgeTone =
    clean === "always"
      ? "info"
      : clean === "glob"
        ? "violet"
        : clean === "on-demand"
          ? "success"
          : "warning";
  return renderBadge(clean, tone);
}

export function renderTransportBadge(transport: string, existsLocally: boolean): string {
  const label = existsLocally && transport !== "local" ? `${transport} + local` : transport;
  return renderBadge(label, transport === "github" ? "info" : "neutral");
}

export interface ButtonAtomProps {
  readonly label: string;
  readonly actionAttr: string;
  readonly payloadAttr?: string | undefined;
  readonly primary?: boolean | undefined;
  readonly small?: boolean | undefined;
  readonly disabled?: boolean | undefined;
}

export function renderButton(props: ButtonAtomProps): string {
  const classes = [
    "rb-btn",
    props.primary ? "rb-btn-primary" : "",
    props.small ? "rb-btn-sm" : "",
  ]
    .filter(Boolean)
    .join(" ");
  const payload = props.payloadAttr !== undefined ? ` data-payload="${escapeHtml(props.payloadAttr)}"` : "";
  const dis = props.disabled ? " disabled" : "";
  return `<button type="button" class="${classes}" data-action="${escapeHtml(props.actionAttr)}"${payload}${dis}>${escapeHtml(props.label)}</button>`;
}

export function renderBudgetMeter(usedBytes: number, capBytes: number): string {
  const safeCap = Math.max(1, capBytes);
  const pct = Math.min(100, Math.round((usedBytes / safeCap) * 100));
  const fillClass =
    pct >= 92 ? "rb-meter-fill is-danger" : pct >= 75 ? "rb-meter-fill is-warn" : "rb-meter-fill";
  return `<div class="rb-meter" title="${usedBytes.toLocaleString()} / ${safeCap.toLocaleString()} bytes (${pct}%)"><div class="${fillClass}" style="width:${pct}%"></div></div>`;
}

export function renderBrandGlyphSvg(): string {
  return `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="5" cy="6" r="2.5"/><circle cx="5" cy="18" r="2.5"/><circle cx="19" cy="12" r="2.5"/><path d="M7.5 7l9 4"/><path d="M7.5 17l9-4"/></svg>`;
}
