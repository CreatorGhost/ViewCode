import { useAtomValue } from "@effect/atom-react";
import { AuthProvidersManageScope } from "@t3tools/contracts/auth";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { isAccountDriver } from "@t3tools/shared/providerAccounts";
import { T, useGT, Var } from "gt-react";
import { ChevronDownIcon, PlusIcon } from "lucide-react";
import { lazy, type ReactNode, Suspense, useState } from "react";

import type { ProviderInstanceEntry } from "../../providerInstances";
import { serverEnvironment } from "../../state/server";
import { useEnvironmentScope } from "../../state/session";
import { useAddProviderAccount } from "../../viewcode/useAddProviderAccount";
import { Button } from "../ui/button";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";
import type { AccountChoice } from "./accountSwitchChoices";
import type { ComposerBannerStackItem } from "./ComposerBannerStack";
import { composerFloatingLayerProps } from "./composerEventScope";
import { percentLeft, usageLimitAccountOptions } from "./usageLimitAccountActions.logic";

/** Puts the account actions ahead of a usage-limit notice's own (wait, resume, cancel). */
export function withUsageLimitAccountActions(
  item: ComposerBannerStackItem,
  accountActions: ReactNode,
): ComposerBannerStackItem {
  return {
    ...item,
    actions: (
      <>
        {accountActions}
        {item.actions}
      </>
    ),
  };
}

const LazyComposerAddProviderDialog = lazy(() =>
  import("./ComposerAddProviderDialog").then((module) => ({
    default: module.ComposerAddProviderDialog,
  })),
);

/**
 * ViewCode: the way out of a usage limit, in the banner itself. One button moves the thread to
 * the account with the most usage left (the next message runs there); with no other account it
 * adds one. Renders nothing when the provider is blocked or this connection cannot add accounts.
 */
export function UsageLimitAccountActions(props: {
  environmentId: EnvironmentId;
  entries: ReadonlyArray<ProviderInstanceEntry>;
  /** The account the stopped run used. */
  limitedInstanceId: ProviderInstanceId | null;
  /** The account the next message will use. */
  selectedInstanceId: ProviderInstanceId | null;
  model: string | null;
  onUseAccount: (instanceId: ProviderInstanceId) => void;
}) {
  const gt = useGT();
  const config = useAtomValue(serverEnvironment.configValueAtom(props.environmentId));
  const canManage = useEnvironmentScope(props.environmentId, AuthProvidersManageScope);
  const [addingProvider, setAddingProvider] = useState(false);
  const { limited, choices } = usageLimitAccountOptions({
    entries: props.entries,
    limitedInstanceId: props.limitedInstanceId,
    model: props.model,
    blockedDrivers: config?.adminBlockedProviderDrivers ?? [],
  });
  const addAccount = useAddProviderAccount(props.environmentId, limited?.driverKind ?? "");
  if (limited === null) return null;

  // Providers without the one-step account dialog go through the Add provider wizard.
  const addViaWizard = !isAccountDriver(limited.driverKind) && config !== null && canManage;
  const startAdd = addAccount.canAdd
    ? addAccount.start
    : addViaWizard
      ? () => setAddingProvider(true)
      : null;
  const dialogs = (
    <>
      {addAccount.dialogs}
      {addingProvider ? (
        <Suspense fallback={null}>
          <LazyComposerAddProviderDialog
            environmentId={props.environmentId}
            onClose={() => setAddingProvider(false)}
          />
        </Suspense>
      ) : null}
    </>
  );

  const selected =
    props.selectedInstanceId !== null && props.selectedInstanceId !== limited.instanceId
      ? props.entries.find((entry) => entry.instanceId === props.selectedInstanceId)
      : undefined;
  if (selected !== undefined) {
    return (
      <span className="px-1 text-muted-foreground" data-usage-limit-account="switched">
        <T>
          Next message uses <Var>{selected.displayName}</Var>
        </T>
      </span>
    );
  }

  const [best, ...rest] = choices;
  if (best === undefined) {
    return startAdd === null ? null : (
      <>
        <Button size="xs" variant="primary-soft" onClick={startAdd}>
          <PlusIcon aria-hidden="true" />
          <T>Add another account</T>
        </Button>
        {dialogs}
      </>
    );
  }
  const label = (choice: AccountChoice) => {
    const left = percentLeft(choice);
    const account = choice.entry.displayName;
    return left === null ? account : gt`${{ account }} (${{ left }}% left)`;
  };
  return (
    <>
      <span className="inline-flex items-center gap-0.5">
        <Button
          size="xs"
          variant="primary-soft"
          onClick={() => props.onUseAccount(best.entry.instanceId)}
        >
          <span className="max-w-64 truncate">
            <T>
              Continue with <Var>{label(best)}</Var>
            </T>
          </span>
        </Button>
        {rest.length > 0 || startAdd ? (
          <Menu>
            <MenuTrigger
              render={
                <Button size="icon-xs" variant="primary-soft" aria-label={gt`Other accounts`} />
              }
            >
              <ChevronDownIcon aria-hidden="true" />
            </MenuTrigger>
            <MenuPopup align="end" {...composerFloatingLayerProps}>
              {rest.map((choice) => (
                <MenuItem
                  key={choice.entry.instanceId}
                  onClick={() => props.onUseAccount(choice.entry.instanceId)}
                >
                  {label(choice)}
                </MenuItem>
              ))}
              {startAdd ? (
                <MenuItem onClick={startAdd}>
                  <PlusIcon aria-hidden="true" />
                  <T>Add another account</T>
                </MenuItem>
              ) : null}
            </MenuPopup>
          </Menu>
        ) : null}
      </span>
      {dialogs}
    </>
  );
}
