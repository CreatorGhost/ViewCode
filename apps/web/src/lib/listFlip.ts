import { observeResize } from "./observeResize";

// Rows glide when a list's children change: moved rows slide, new ones fade in, removed ones
// fade out in place. `@formkit/auto-animate` did this with a 2 s timer and an
// IntersectionObserver per row; this holds one MutationObserver per list and no timers.

interface Box {
  readonly top: number;
  readonly left: number;
  readonly width: number;
  readonly height: number;
}

export interface ListFlipOptions {
  readonly duration: number;
  readonly easing: string;
  /** Above this many rows a change is not animated: little of it is on screen. */
  readonly maxRows?: number;
}

const DEFAULT_MAX_ROWS = 80;
const SKIP_WINDOW_MS = 250;
let skipUntil = 0;

/**
 * Call when a drag drop is about to reorder rows: the drag library has already moved them
 * on screen, so gliding them from their old places would replay the move.
 */
export function skipNextListFlip(): void {
  skipUntil = performance.now() + SKIP_WINDOW_MS;
}

// Offsets are relative to the list and ignore transforms, so they stay true while the page
// scrolls and while a row is mid-glide.
function measure(element: HTMLElement): Box {
  return {
    top: element.offsetTop,
    left: element.offsetLeft,
    width: element.offsetWidth,
    height: element.offsetHeight,
  };
}

/** Returns the detach function. */
export function attachListFlip(list: HTMLElement, options: ListFlipOptions): () => void {
  if (typeof MutationObserver === "undefined" || typeof list.animate !== "function") {
    return () => {};
  }
  const maxRows = options.maxRows ?? DEFAULT_MAX_ROWS;
  const timing = { duration: options.duration, easing: options.easing };
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const leaving = new Set<Element>();
  const glides = new Map<HTMLElement, Animation>();
  let boxes = new Map<HTMLElement, Box>();

  const remeasure = () => {
    const next = new Map<HTMLElement, Box>();
    if (list.childElementCount - leaving.size <= maxRows) {
      for (const child of list.children) {
        if (child instanceof HTMLElement && !leaving.has(child)) next.set(child, measure(child));
      }
    }
    boxes = next;
  };

  const fadeOut = (row: HTMLElement, box: Box) => {
    leaving.add(row);
    Object.assign(row.style, {
      position: "absolute",
      top: `${box.top}px`,
      left: `${box.left}px`,
      width: `${box.width}px`,
      height: `${box.height}px`,
      margin: "0",
      pointerEvents: "none",
    });
    row.inert = true;
    row.setAttribute("aria-hidden", "true");
    list.append(row);
    const done = () => {
      row.remove();
      leaving.delete(row);
    };
    row.animate([{ opacity: 1 }, { opacity: 0 }], timing).finished.then(done, done);
  };

  if (getComputedStyle(list).position === "static") list.style.position = "relative";
  remeasure();

  const mutations = new MutationObserver((records) => {
    const previous = boxes;
    remeasure();
    // Nothing held (first rows, or a list past the cap on either side): no glide to draw.
    if (reducedMotion.matches || previous.size === 0 || boxes.size === 0) return;
    if (performance.now() < skipUntil) return;
    for (const [row, box] of boxes) {
      const before = previous.get(row);
      if (before === undefined) {
        row.animate([{ opacity: 0 }, { opacity: 1 }], timing);
        continue;
      }
      let dx = before.left - box.left;
      let dy = before.top - box.top;
      if (dx === 0 && dy === 0) continue;
      // A row still gliding starts from where it is drawn now, not from where it was heading.
      const running = glides.get(row);
      if (running !== undefined && running.playState === "running") {
        const drawn = row.getBoundingClientRect();
        running.cancel();
        const resting = row.getBoundingClientRect();
        dx += drawn.left - resting.left;
        dy += drawn.top - resting.top;
      }
      const glide = row.animate(
        [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "translate(0, 0)" }],
        timing,
      );
      glides.set(row, glide);
      const forget = () => {
        if (glides.get(row) === glide) glides.delete(row);
      };
      glide.finished.then(forget, forget);
    }
    for (const record of records) {
      for (const node of record.removedNodes) {
        if (!(node instanceof HTMLElement) || node.isConnected || leaving.has(node)) continue;
        const box = previous.get(node);
        if (box !== undefined) fadeOut(node, box);
      }
    }
  });
  mutations.observe(list, { childList: true });
  // Rows that grow or shrink without a child change move the ones below them.
  const stopResize = observeResize(list, remeasure);

  return () => {
    mutations.disconnect();
    stopResize();
    for (const row of leaving) row.remove();
    leaving.clear();
    glides.clear();
  };
}
