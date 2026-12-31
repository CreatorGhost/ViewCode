import type { AuthSessionId } from "@t3tools/contracts/baseSchemas";
import type { PushRegisterInput } from "@t3tools/contracts/pushNotifications";
import { WS_METHODS } from "@t3tools/contracts/rpc";
import * as Effect from "effect/Effect";
import * as Push from "../notifications/PushNotifications.ts";

/** The session comes from the authenticated socket, never from a client-supplied id. */
export const make = Effect.fn("make")(function* (sessionId: AuthSessionId) {
  const push = yield* Push.PushNotifications;
  return {
    [WS_METHODS.pushRegister]: (input: PushRegisterInput) => push.register(sessionId, input),
    [WS_METHODS.pushUnregister]: () => push.unregister(sessionId),
  };
});
