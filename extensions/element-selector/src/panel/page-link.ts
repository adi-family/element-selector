import {
  LINK_OFFER,
  LINK_RECORDS_KEY,
  type LinkHello,
  type LinkOffer,
  type LinkRecord,
  type LinkRecords,
  type PageToPanel,
  type PanelToPage,
} from "../shared/protocol";
import { trace, traceErrors } from "../shared/trace";

/** The panel's connection to the content script of the page it is embedded in. */
export interface PageLink {
  post(message: PanelToPage): void;
  /** Returns the function that unsubscribes. */
  subscribe(listener: (message: PageToPanel) => void): () => void;
  close(): void;
}

export type LinkStatus = "connected" | "lost";

/**
 * How long the panel waits for the content script's port before it calls itself detached. The
 * content script offers one as soon as this frame has loaded and keeps offering for longer than
 * this, so a port that comes late still connects.
 */
const OFFER_WAIT = 3000;

// The content script put a nonce in the URL; without one, this frame is not its frame.
const nonce = location.hash.slice(1);

/**
 * The newest port offered to this frame. Taken here, as the module loads, and not when the panel
 * mounts: the content script posts its offer when the frame's load event fires, which can be
 * before React has run a single effect.
 */
let offered: { key: string; port: MessagePort } | null = null;
let offerArrived: (() => void) | null = null;

traceErrors("panel");
trace("panel", `loaded: nonce ${nonce ? "present" : "missing"}, framed ${window.parent !== window}, storage ${typeof chrome?.storage?.local}`);

window.addEventListener("message", (event) => {
  // Who posted it is not asked: a page that embeds this file can post here too, and what tells
  // the content script's offer from a page's is the key it carries, checked in `take`.
  const data = event.data as Partial<LinkOffer> | null;
  const port = event.ports[0];
  if (!port || !data || data.type !== LINK_OFFER || typeof data.key !== "string") return;
  trace("panel", `offer received from ${event.source === window.parent ? "the parent" : event.source === null ? "no window" : "another window"}`);
  offered?.port.close();
  offered = { key: data.key, port };
  offerArrived?.();
});

function isRecord(value: unknown): value is LinkRecord {
  if (typeof value !== "object" || value === null) return false;
  const { page, panel } = value as Partial<LinkRecord>;
  return typeof page === "string" && page !== "" && typeof panel === "string" && panel !== "";
}

/** What the content script that made this frame left in storage, where no page can write. */
async function readRecord(): Promise<LinkRecord | null> {
  try {
    const items = await chrome.storage.local.get(LINK_RECORDS_KEY);
    const record = (items[LINK_RECORDS_KEY] as LinkRecords | undefined)?.[nonce];
    trace("panel", `record ${isRecord(record) ? "found" : "missing"}`);
    return isRecord(record) ? record : null;
  } catch (error) {
    trace("panel", `record unreadable: ${String(error)}`);
    return null;
  }
}

/**
 * Connects to the content script of the page this frame is in, over the port it offers (see
 * protocol.ts). `connected` is reported once an offer has carried the key only that content script
 * and this extension know — never for a port from anybody else.
 *
 * `lost` is the normal outcome when the panel is opened anywhere but inside the selector's own
 * iframe — in a tab of its own, or embedded by a page — and the panel stays inert there.
 */
export function connectToPage(onStatus: (status: LinkStatus) => void): PageLink {
  const listeners = new Set<(message: PageToPanel) => void>();
  let port: MessagePort | null = null;
  let closed = false;
  let status: "connecting" | LinkStatus = "connecting";
  /** Offers are checked against storage, which takes a moment; only the newest one may win. */
  let turn = 0;

  const report = (next: LinkStatus) => {
    if (closed || status === next) return;
    status = next;
    trace("panel", next);
    onStatus(next);
  };

  const take = async () => {
    const offer = offered;
    if (!offer || closed) return;
    offered = null;
    const mine = ++turn;
    const record = await readRecord();
    if (closed || mine !== turn || !record || record.page !== offer.key) {
      trace("panel", `offer dropped: ${closed ? "closed" : mine !== turn ? "superseded" : !record ? "no record" : "wrong key"}`);
      offer.port.close();
      return;
    }
    port?.close();
    port = offer.port;
    offer.port.onmessage = (event) => {
      if (port !== offer.port) return;
      for (const listener of [...listeners]) listener(event.data as PageToPanel);
    };
    offer.port.postMessage({ type: "hello", key: record.panel } satisfies LinkHello);
    report("connected");
  };

  const waiting = setTimeout(() => {
    if (!port) report("lost");
  }, nonce ? OFFER_WAIT : 0);
  if (nonce) {
    offerArrived = () => void take();
    void take();
  }

  return {
    post(message) {
      try {
        port?.postMessage(message);
      } catch {
        // The page's end is gone; there is nobody to tell.
      }
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    close() {
      closed = true;
      clearTimeout(waiting);
      offerArrived = null;
      port?.close();
      port = null;
    },
  };
}
