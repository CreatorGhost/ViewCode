import { useAtomValue } from "@effect/atom-react";
import { AuthProvidersManageScope, AuthSettingsWriteScope } from "@t3tools/contracts/auth";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { isAccountDriver } from "@t3tools/shared/providerAccounts";
import { useState, type ReactNode } from "react";

import {
  AddProviderAccountDialog,
  ProviderSignInDialog,
} from "../components/settings/ProviderAccountDialogs";
import { serverEnvironment } from "../state/server";
import { useEnvironmentScope } from "../state/session";
import { providerAccountActionsAvailable } from "./providerPolicyUi";

type Step =
  | { readonly step: "idle" }
  | { readonly step: "add" }
  | { readonly step: "sign-in"; readonly instanceId: ProviderInstanceId; readonly label: string };

/**
 * ViewCode: adds another account of `driver` and signs it in, as Settings → Providers does.
 * The caller renders `dialogs` outside any popover, which closes when focus moves to them.
 */
export function useAddProviderAccount(
  environmentId: EnvironmentId,
  driver: string,
): {
  readonly canAdd: boolean;
  readonly start: () => void;
  readonly dialogs: ReactNode;
} {
  const config = useAtomValue(serverEnvironment.configValueAtom(environmentId));
  const canManage = useEnvironmentScope(environmentId, AuthProvidersManageScope);
  const canWrite = useEnvironmentScope(environmentId, AuthSettingsWriteScope);
  const [state, setState] = useState<Step>({ step: "idle" });
  const actions = providerAccountActionsAvailable({
    driver,
    blocked: (config?.adminBlockedProviderDrivers ?? []).some((blocked) => blocked === driver),
    canManage,
    canWrite,
  });
  const close = () => setState({ step: "idle" });

  let dialogs: ReactNode = null;
  if (isAccountDriver(driver) && state.step === "add" && actions.canAdd) {
    dialogs = (
      <AddProviderAccountDialog
        environmentId={environmentId}
        driver={driver}
        existingIds={new Set(Object.keys(config?.settings.providerInstances ?? {}))}
        // The dialog closes itself before it reports the new account, so sign-in wins.
        onClose={() => setState((current) => (current.step === "add" ? { step: "idle" } : current))}
        onSignIn={(added, label) => {
          if (actions.canSignIn) setState({ step: "sign-in", instanceId: added.instanceId, label });
        }}
      />
    );
  } else if (isAccountDriver(driver) && state.step === "sign-in" && actions.canSignIn) {
    dialogs = (
      <ProviderSignInDialog
        environmentId={environmentId}
        instanceId={state.instanceId}
        label={state.label}
        driver={driver}
        onClose={close}
      />
    );
  }

  return { canAdd: actions.canAdd, start: () => setState({ step: "add" }), dialogs };
}
