import { cleanTail } from "../shared/summary-text";
export function tailSummary(
  entries: readonly {
    turnId?: string | null;
    item: { type: string; text?: unknown };
  }[],
  turnId: string,
  status: string,
  attention: string | null,
): {
  state: "needs-review" | "in-progress" | "done" | "idle";
  line: string;
  source: "tail";
  at: string;
} | null {
  const texts = entries
    .filter(
      (e) =>
        e.turnId === turnId &&
        e.item.type === "assistant_message" &&
        "text" in e.item &&
        typeof e.item.text === "string",
    )
    .map((e) => (e.item as unknown as { text: string }).text.trim())
    .filter(Boolean);
  if (!texts.length) return null;
  const line = cleanTail(texts[texts.length - 1]);
  const state =
    attention === "permission" ||
    attention === "error" ||
    attention === "finished"
      ? "needs-review"
      : status === "running"
        ? "in-progress"
        : status === "idle"
          ? "done"
          : "idle";
  return { state, line, source: "tail", at: new Date().toISOString() };
}
