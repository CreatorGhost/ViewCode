import { describe, expect, it, vi } from "vite-plus/test";

import { attachListFlip, skipNextListFlip } from "./listFlip";

const OPTIONS = { duration: 180, easing: "ease-out" } as const;

function makeList(rows: number) {
  const list = document.createElement("ul");
  list.style.cssText = "display:flex;flex-direction:column;margin:0;padding:0;width:200px";
  for (let index = 0; index < rows; index += 1) {
    const row = document.createElement("li");
    row.style.cssText = "height:20px;list-style:none";
    row.textContent = `row ${index}`;
    list.append(row);
  }
  document.body.append(list);
  return { list, [Symbol.dispose]: () => list.remove() };
}
// Mutation records are delivered in a microtask after the change.
const settled = () => Promise.resolve();
const rows = (list: HTMLElement) => Array.from(list.children) as HTMLElement[];

describe("attachListFlip", () => {
  it("holds no timer or per-row observer while the list is idle", async () => {
    using intervals = vi.spyOn(window, "setInterval");
    using timeouts = vi.spyOn(window, "setTimeout");
    using intersections = vi.spyOn(window, "IntersectionObserver");
    using made = makeList(40);
    const { list } = made;
    const detach = attachListFlip(list, OPTIONS);
    await settled();
    expect(intervals).not.toHaveBeenCalled();
    expect(timeouts).not.toHaveBeenCalled();
    expect(intersections).not.toHaveBeenCalled();
    expect(rows(list).every((row) => row.getAnimations().length === 0)).toBe(true);
    detach();
  });

  it("glides the rows a reorder moved and leaves the others", async () => {
    using made = makeList(4);
    const { list } = made;
    const detach = attachListFlip(list, OPTIONS);
    const [first, second, third, last] = rows(list);
    list.insertBefore(third!, first!);
    await settled();
    expect(first!.getAnimations()).toHaveLength(1);
    expect(second!.getAnimations()).toHaveLength(1);
    expect(third!.getAnimations()).toHaveLength(1);
    expect(last!.getAnimations()).toHaveLength(0);
    detach();
  });

  it("fades a new row in and a removed row out in place, then drops it", async () => {
    using made = makeList(3);
    const { list } = made;
    const detach = attachListFlip(list, OPTIONS);
    const [first, second] = rows(list);
    const added = document.createElement("li");
    added.style.height = "20px";
    list.append(added);
    await settled();
    expect(added.getAnimations()).toHaveLength(1);

    first!.remove();
    await settled();
    expect(first!.isConnected).toBe(true);
    expect(first!.getAttribute("aria-hidden")).toBe("true");
    expect(first!.style.top).toBe("0px");
    expect(second!.getAnimations()).toHaveLength(1);
    for (const animation of first!.getAnimations()) animation.finish();
    await vi.waitFor(() => expect(first!.isConnected).toBe(false));
    detach();
  });

  it("starts a second glide from where the row is drawn, with one animation", async () => {
    using made = makeList(3);
    const { list } = made;
    const detach = attachListFlip(list, { duration: 10_000, easing: "linear" });
    const [first, second, third] = rows(list);
    // First moves down one row (20px), then, half way there, down another.
    list.insertBefore(second!, first!);
    await settled();
    first!.getAnimations()[0]!.currentTime = 5_000;
    const drawnTop = first!.getBoundingClientRect().top;
    list.append(first!);
    await settled();
    expect(first!.getAnimations()).toHaveLength(1);
    expect(first!.getBoundingClientRect().top).toBeCloseTo(drawnTop, 0);
    expect(third!.getAnimations()).toHaveLength(1);
    detach();
  });

  it("does not glide the change that follows a drag drop", async () => {
    using made = makeList(3);
    const { list } = made;
    const detach = attachListFlip(list, OPTIONS);
    skipNextListFlip();
    list.insertBefore(list.lastElementChild!, list.firstElementChild);
    await settled();
    expect(rows(list).every((row) => row.getAnimations().length === 0)).toBe(true);
    // The skipped change is still the new baseline.
    vi.spyOn(performance, "now").mockReturnValue(performance.now() + 1_000);
    list.insertBefore(list.lastElementChild!, list.firstElementChild);
    await settled();
    expect(rows(list).some((row) => row.getAnimations().length > 0)).toBe(true);
    vi.restoreAllMocks();
    detach();
  });

  it("animates nothing past the row cap or once detached", async () => {
    using madeLong = makeList(6);
    const long = madeLong.list;
    const detachLong = attachListFlip(long, { ...OPTIONS, maxRows: 5 });
    long.insertBefore(long.lastElementChild!, long.firstElementChild);
    await settled();
    expect(rows(long).every((row) => row.getAnimations().length === 0)).toBe(true);
    detachLong();

    using made = makeList(3);
    const { list } = made;
    attachListFlip(list, OPTIONS)();
    list.insertBefore(list.lastElementChild!, list.firstElementChild);
    await settled();
    expect(rows(list).every((row) => row.getAnimations().length === 0)).toBe(true);
  });
});
