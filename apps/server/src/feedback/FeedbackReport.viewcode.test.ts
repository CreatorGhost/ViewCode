import { describe, expect, it } from "@effect/vitest";

import { resolveFeedbackSubject } from "./FeedbackReport.ts";

// ViewCode: feedback about its own CLI commands keeps the command as the subject.
describe("resolveFeedbackSubject (ViewCode)", () => {
  it("keeps quick-connect as the subject", () => {
    expect(resolveFeedbackSubject("t3 quick-connect", [])).toBe("t3 quick-connect");
  });
});
