export function cleanTail(text: string): string {
  const withoutCode = text
    .replace(/```[\s\S]*?(?:```|$)/g, "")
    .replace(/~~~[\s\S]*?(?:~~~|$)/g, "");
  const paragraphs = withoutCode
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  const readable = paragraphs.filter((p) => {
    try {
      const value: unknown = JSON.parse(p);
      return typeof value !== "object" || value === null;
    } catch {
      return !/^[\[{][\s\S]*[\]}]$/.test(p);
    }
  });
  const candidate = (readable.at(-1) ?? "")
    .replace(/\{[^{}]*\}|\[[^\[\]]*\]/g, (fragment) => {
      try {
        JSON.parse(fragment);
        return "";
      } catch {
        return fragment;
      }
    })
    .replace(/\s+/g, " ")
    .trim();
  // A truncated transcript tail often begins in the middle of an English word.
  if (
    !/^[A-Z0-9가-힣]/u.test(candidate) ||
    /[`{}[\]<>;=\\]|\)\s*\./.test(candidate)
  )
    return "";
  const codeChars = candidate.match(/[{}[\]<>`~|=;\\]/g)?.length ?? 0;
  if (codeChars / Math.max(candidate.length, 1) > 0.08) return "";
  return candidate.slice(0, 140);
}
export function summaryLine(value: unknown): string {
  if (!value || typeof value !== "object" || Array.isArray(value)) return "";
  const s = value as Record<string, unknown>;
  if (typeof s.line !== "string") return "";
  return s.source === "tail" ? cleanTail(s.line) : s.line;
}
