import { expect, it } from "vite-plus/test";

import { threadHandoffBlocksSend } from "./peerLinks.ts";

// ViewCode: the phone left the composer open on a chat that had moved to another computer,
// and the server refused what it sent.
it("blocks sending to a copy that is moving or has moved, and to nothing else", () => {
  expect(threadHandoffBlocksSend({ handoff: { state: "departing" } })).toBe(true);
  expect(threadHandoffBlocksSend({ handoff: { state: "departed" } })).toBe(true);
  // A pending move is cancelled by sending a message; a failed one left the thread here.
  expect(threadHandoffBlocksSend({ handoff: { state: "pending" } })).toBe(false);
  expect(threadHandoffBlocksSend({ handoff: { state: "failed" } })).toBe(false);
  expect(threadHandoffBlocksSend({ handoff: null })).toBe(false);
  expect(threadHandoffBlocksSend(null)).toBe(false);
});
