import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

const CursorCliConfig = Schema.Struct({
  authInfo: Schema.Struct({ authId: Schema.String }),
});
const decodeCliConfig = Schema.decodeSync(Schema.fromJsonString(CursorCliConfig));
const decodeCliConfigOption = Schema.decodeUnknownOption(Schema.fromJsonString(CursorCliConfig));

/** Whether the CLI config names a signed-in account; an unreadable config names none. */
export const hasCursorCliLogin = (config: string): boolean =>
  Option.exists(decodeCliConfigOption(config), (parsed) => parsed.authInfo.authId.trim() !== "");

export function cursorCliLoginIdentity(config: string) {
  const identity = decodeCliConfig(config).authInfo.authId.trim();
  if (!identity) throw new Error("Cursor CLI login identity is missing");
  return identity;
}
