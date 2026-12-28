/**
 * A flight recorder for browsers with no inspector to open on an extension — where the only thing
 * that can be read afterwards is the extension's own storage. Built with `TRACE=1`, every call
 * leaves a line in chrome.storage.local under a `trace:` key; in a normal build `__TRACE__` is
 * false and the bundler drops the calls and this body with them.
 */
let sequence = 0;

export function trace(where: "background" | "content" | "panel", what: string): void {
  if (!__TRACE__) return;
  try {
    const key = `trace:${Date.now()}:${String(sequence++).padStart(3, "0")}:${where}`;
    void chrome.storage.local.set({ [key]: what }).catch(() => {});
  } catch {
    // No storage here; there is nowhere else to say so.
  }
}

/** Records uncaught errors and unhandled rejections of the context it is called in. */
export function traceErrors(where: "background" | "content" | "panel"): void {
  if (!__TRACE__) return;
  const text = (reason: unknown) => (reason instanceof Error ? `${reason.name}: ${reason.message}` : String(reason));
  globalThis.addEventListener("error", (event) => trace(where, `error: ${text((event as ErrorEvent).error ?? (event as ErrorEvent).message)}`));
  globalThis.addEventListener("unhandledrejection", (event) => trace(where, `rejection: ${text((event as PromiseRejectionEvent).reason)}`));
}
