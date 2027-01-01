import * as NodeFS from "node:fs";
import * as NodeModule from "node:module";
import * as NodePath from "node:path";
import * as NodeVM from "node:vm";

import { describe, expect, it } from "vite-plus/test";

import { THREAD_FEED_END_FOLLOW_PROPS } from "./threadFeedEndFollow";

const require = NodeModule.createRequire(import.meta.url);

interface ListInternals {
  readonly prepareMVCP: (ctx: unknown, dataChanged: boolean) => (() => void) | undefined;
  readonly normalizeMaintainScrollAtEnd: (value: unknown) => unknown;
  readonly normalizeMaintainVisibleContentPosition: (value: unknown) => unknown;
}

// The Android build of the patched list, with its internals exposed.
function loadAndroidListInternals(): ListInternals {
  const bundlePath = NodePath.join(
    NodePath.dirname(require.resolve("@legendapp/list/react-native")),
    "react-native.js",
  );
  const source = `${NodeFS.readFileSync(bundlePath, "utf8")}\nmodule.exports.internals = { prepareMVCP, normalizeMaintainScrollAtEnd, normalizeMaintainVisibleContentPosition };`;
  const inert: object = new Proxy(function () {}, {
    get: (_target, key) => (key === Symbol.toPrimitive ? () => "" : inert),
    apply: () => inert,
    construct: () => inert,
  });
  const withInertFallback = (target: object) =>
    new Proxy(target, {
      get: (object, key) => (key in object ? Reflect.get(object, key) : inert),
    });
  const reactNative = withInertFallback({ Platform: withInertFallback({ OS: "android" }) });
  const module = { exports: {} as { internals?: ListInternals } };
  NodeVM.compileFunction(source, ["exports", "require", "module"], { filename: bundlePath })(
    module.exports,
    (id: string) => (id === "react-native" ? reactNative : inert),
    module,
  );
  if (!module.exports.internals) throw new Error(`list internals not found in ${bundlePath}`);
  return module.exports.internals;
}

const list = loadAndroidListInternals();

const viewport = 600;

/** A reader following the end of four rows when the tall second row folds away. */
function foldAboveFollowingReader(props: {
  readonly maintainScrollAtEnd: unknown;
  readonly maintainVisibleContentPosition: unknown;
}) {
  const before = ["ask", "work", "answer", "next"];
  const after = ["ask", "answer", "next"];
  const end = 2400 - viewport;
  const state = {
    didFinishInitialScroll: true,
    idCache: before,
    idsInView: ["answer", "next"],
    indexByKey: new Map(before.map((id, index) => [id, index])),
    positions: [0, 100, 1600, 2300],
    scroll: end,
    scrollLength: viewport,
    scrollPending: end,
    sizes: new Map(),
    sizesKnown: new Map(),
    totalSize: 2400,
    scheduledWork: { cancel: () => {}, has: () => false },
    scrollAdjustHandler: { requestAdjust: () => {} },
    pendingNativeMVCPAdjust: undefined as { readonly amount: number } | undefined,
    props: {
      data: before,
      keyExtractor: (id: string) => id,
      maintainScrollAtEnd: list.normalizeMaintainScrollAtEnd(props.maintainScrollAtEnd),
      maintainVisibleContentPosition: list.normalizeMaintainVisibleContentPosition(
        props.maintainVisibleContentPosition,
      ),
    },
  };
  const values = new Map<string, unknown>([["isFollowingEnd", true]]);
  const settle = list.prepareMVCP({ state, values, listeners: new Map(), scrollAxisGap: 0 }, true);
  Object.assign(state, {
    idCache: after,
    indexByKey: new Map(after.map((id, index) => [id, index])),
    positions: [0, 100, 800],
    totalSize: 900,
  });
  state.props.data = after;
  settle?.();
  return state;
}

describe("thread feed end following on Android", () => {
  it("lands a following reader on the new end when a tall row above folds away", () => {
    expect(foldAboveFollowingReader(THREAD_FEED_END_FOLLOW_PROPS).scroll).toBe(900 - viewport);
  });

  it("needs place holding on for that, so it must never be switched off while following", () => {
    const state = foldAboveFollowingReader({
      ...THREAD_FEED_END_FOLLOW_PROPS,
      maintainVisibleContentPosition: false,
    });
    expect(state.scroll).toBe(2400 - viewport);
  });

  it("gives the list no Android contentInset, which would put its end behind the composer", () => {
    const feed = NodeFS.readFileSync(NodePath.join(import.meta.dirname, "ThreadFeed.tsx"), "utf8");
    const start = feed.indexOf("<KeyboardAwareLegendList");
    const element = feed.slice(start, feed.indexOf("ListHeaderComponent", start));
    expect(element).toContain("{...THREAD_FEED_END_FOLLOW_PROPS}");
    expect(element).not.toMatch(/\bcontentInset\s*[:=]/);
  });
});
