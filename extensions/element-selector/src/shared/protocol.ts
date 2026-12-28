import type { ElementRef } from "./types";

/**
 * The panel iframe and the content script of the page it sits on talk over a MessageChannel: the
 * content script makes one and hands an end to the frame it created (window.postMessage with the
 * port transferred). Nothing of the extension API is involved, so it works the same in every
 * browser — WebKit gives an extension page framed in a website no more of that API than a content
 * script gets, and an extension port between the two cannot be opened there at all.
 *
 * The page cannot touch any of it. The frame sits in a closed shadow root, so page script has no
 * window to post to; the port's traffic is visible only to its two ends. What a page can do is
 * embed panel.html itself and hand it a port of its own, so each end proves it is the extension
 * before the other listens: the content script leaves a record in chrome.storage.local, which
 * only the extension can read, and
 *  - its offer carries the record's `page` key — the panel takes a port only with that;
 *  - the panel's first message on the port carries the record's `panel` key — the content script
 *    takes nothing from the port before that.
 */

/** The `type` of the window message that carries the port to the panel's frame. */
export const LINK_OFFER = "adi-element-selector:offer";

/** The key in chrome.storage.local that holds every live selector's record, by its nonce. */
export const LINK_RECORDS_KEY = "links";

/** What the content script leaves in storage for the frame it created (see above). */
export interface LinkRecord {
  page: string;
  panel: string;
  /** When it was written; old records are dropped by the next selector that starts. */
  at: number;
}

export type LinkRecords = Record<string, LinkRecord>;

/** The window message the content script posts to the panel's frame, a port transferred with it. */
export interface LinkOffer {
  type: typeof LINK_OFFER;
  key: string;
}

/** The panel's first message on a port it took. */
export interface LinkHello {
  type: "hello";
  key: string;
}

/** The custom tag of the content script's host element. Never registered as a custom element. */
export const HOST_TAG = "adi-element-selector";

/** Keys the picker understands; the panel forwards them when it holds the keyboard focus. */
export type PickKey = "Escape" | "ArrowUp" | "ArrowDown" | "Enter";

export const PICK_KEYS: readonly PickKey[] = ["Escape", "ArrowUp", "ArrowDown", "Enter"];

/** How the panel names an element it wants shown on the page. */
export interface RefTarget {
  id: string;
  selector: string;
  url: string;
  /** The reference's number in the message, shown in the highlight's label. */
  number?: number;
}

export type PanelToPage =
  | { type: "pick:start" }
  | { type: "pick:cancel" }
  | { type: "pick:key"; key: PickKey }
  /** Outline an element while its chip is hovered; `null` removes the outline. */
  | { type: "highlight"; target: RefTarget | null }
  /** Scroll an element into view and flash it. */
  | { type: "reveal"; target: RefTarget }
  /**
   * The panel's layout changed. The frame takes the height; `grip` is the part of the panel's
   * header, in the panel's own coordinates, that should drag the frame around.
   */
  | { type: "layout"; height: number; grip: { left: number; top: number; width: number; height: number } }
  | { type: "close" };

export type PageToPanel =
  /** First message on a fresh port, and again every time the panel is brought back. */
  | { type: "shown" }
  | { type: "pick:state"; picking: boolean }
  | { type: "picked"; ref: ElementRef };
