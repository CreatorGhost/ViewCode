import { Platform, useWindowDimensions } from "react-native";

import { resolveComposerTextRole } from "../../../lib/appearancePreferences";
import { useScaledTextRole, type ScaledTextRole } from "../../../lib/useScaledTextRole";

export { useScaledTextRole, type ScaledTextRole };

export function useComposerTextRole(): ScaledTextRole {
  const body = useScaledTextRole("body");
  const { fontScale } = useWindowDimensions();
  return resolveComposerTextRole(body, fontScale, Platform.OS);
}
