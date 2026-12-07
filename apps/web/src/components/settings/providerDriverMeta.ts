import { providerClients as sharedProviderClients } from "@t3tools/client-runtime/provider-clients";
import { makeProviderClientRegistry } from "@t3tools/provider-core/client";

import { viewCodeProviderClients } from "../../viewcode/providerClients";

// ViewCode's own providers (Command Code, Droid, Devin) join upstream's shared registry here.
export const providerClients = makeProviderClientRegistry([
  ...sharedProviderClients.definitions,
  ...viewCodeProviderClients,
]);
