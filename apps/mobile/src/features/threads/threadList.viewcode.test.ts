import { scopeThreadShell } from "@t3tools/client-runtime/viewcodeThread";
import { EnvironmentId, RunId, RuntimeRequestId } from "@t3tools/contracts/baseSchemas";
import type { OrchestrationV2ThreadShell } from "@t3tools/contracts/orchestrationV2";
import * as DateTime from "effect/DateTime";
import { describe, expect, it } from "vite-plus/test";

import { v2ThreadShell } from "../../../../../packages/client-runtime/src/state/orchestrationV2TestFixtures.ts";
import { resolveThreadListRowStatus, resolveThreadListStatus } from "./threadList";

const at = (time: string) => DateTime.makeUnsafe(`2026-06-20T${time}.000Z`);
const finished = {
  ...v2ThreadShell,
  latestRunId: RunId.make("run:done"),
  status: "completed" as const,
  latestRunCompletedAt: at("10:00:00"),
  lastVisitedAt: at("09:00:00"),
};
const row = (fields: Partial<OrchestrationV2ThreadShell> = {}) =>
  scopeThreadShell(EnvironmentId.make("env:home"), { ...finished, ...fields });

describe("Home row status", () => {
  // Home never read the visit watermark, so a chat that finished while the user was elsewhere
  // looked the same as one they had already read.
  it("reads Done for a chat that finished since it was last opened, until it is opened", () => {
    expect(resolveThreadListStatus(row())).toBe("ready");
    expect(resolveThreadListRowStatus(row())).toBe("done");
    expect(resolveThreadListRowStatus(row({ lastVisitedAt: at("10:00:01") }))).toBe("ready");
  });

  it("keeps a request above the mark", () => {
    expect(
      resolveThreadListRowStatus(
        row({
          pendingRuntimeRequest: {
            id: RuntimeRequestId.make("request:1"),
            kind: "user_input",
            createdAt: at("10:00:02"),
            blocking: true,
          },
        }),
      ),
    ).toBe("input");
  });
});
