/** Marker used in non-English message files for strings awaiting translation (DESIGN.md §0.4). */
export const TODO = "TODO_TRANSLATE";

type Messages = { [key: string]: string | Messages };

/**
 * Deep-merge `messages` over `fallback`, treating missing keys and TODO_TRANSLATE
 * values as absent, so untranslated strings render in English instead of the marker.
 */
export function withFallback(fallback: Messages, messages: Messages): Messages {
  const out: Messages = {};
  for (const [key, base] of Object.entries(fallback)) {
    const value = messages[key];
    if (typeof base === "string") {
      out[key] = typeof value === "string" && value !== TODO && value.trim() !== "" ? value : base;
    } else {
      out[key] = withFallback(base, typeof value === "object" && value ? value : {});
    }
  }
  return out;
}
