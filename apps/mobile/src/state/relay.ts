import { createRelayEnvironmentDiscoveryAtoms } from "@t3tools/client-runtime/state/relay";

import { connectionAtomRuntime } from "../connection/runtime";

/**
 * Settings pages shared with upstream read this. ViewCode mobile has no T3 Connect session
 * (`connection/platform.ts`), so it never finds an environment.
 */
export const relayEnvironmentDiscovery =
  createRelayEnvironmentDiscoveryAtoms(connectionAtomRuntime);
