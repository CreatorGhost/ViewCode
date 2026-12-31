import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { SecretProviderId } from "@t3tools/contracts/secretReference";
import type { SecretProviderConfig } from "@t3tools/contracts/settings";
import * as Result from "effect/Result";
import { useState } from "react";
import { T, useGT, useMessages, Var } from "gt-react";

import { useUpdateEnvironmentSettings } from "../../hooks/useSettings";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import {
  draftFromSecretProvider,
  emptySecretProviderDraft,
  secretProviderFromDraft,
  type SecretProviderDraft,
} from "./SecretProviderDialog.logic";
import {
  SECRET_PROVIDER_KINDS,
  SUPPORTED_SECRET_PROVIDER_KINDS,
  type SupportedSecretProviderKind,
} from "./secretProviderKinds";

/** Mounted per open, so each open starts from a fresh draft. */
export function SecretProviderDialog({
  onClose,
  environmentId,
  environmentLabel,
  existingIds,
  existing,
}: {
  readonly onClose: () => void;
  readonly environmentId: EnvironmentId;
  readonly environmentLabel: string;
  readonly existingIds: ReadonlySet<string>;
  readonly existing?: { readonly id: SecretProviderId; readonly config: SecretProviderConfig };
}) {
  const messages = useMessages();
  const gt = useGT();
  const updateSettings = useUpdateEnvironmentSettings(environmentId);
  const [draft, setDraft] = useState<SecretProviderDraft>(
    existing ? draftFromSecretProvider(existing.config) : emptySecretProviderDraft,
  );
  const [submitted, setSubmitted] = useState(false);
  const result = secretProviderFromDraft(
    draft,
    existingIds,
    existing ? { mode: "edit", id: existing.id } : { mode: "add" },
    messages,
  );
  const issues = Result.isFailure(result) ? result.failure : {};
  const nameError = submitted ? issues.name : undefined;
  const accountError = submitted ? issues.account : undefined;

  const update = (patch: Partial<SecretProviderDraft>) => setDraft({ ...draft, ...patch });
  const save = () => {
    setSubmitted(true);
    if (Result.isFailure(result)) return;
    updateSettings({ secretProviders: { [result.success.id]: result.success.config } });
    onClose();
  };

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogPopup className="max-w-md">
        <DialogHeader>
          <DialogTitle>
            {existing ? gt`Edit ${{ label: existing.config.label }}` : gt`Add a secret provider`}
          </DialogTitle>
          <DialogDescription>
            <T>
              Provider variables on <Var>{environmentLabel}</Var> can read values from it by name,
              using its CLI on that server when a provider starts.
            </T>
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <form
            id="secret-provider-form"
            className="grid gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              save();
            }}
          >
            {existing ? null : (
              <div className="grid gap-1.5">
                <Label htmlFor="secret-provider-kind">
                  <T>Type</T>
                </Label>
                <Select
                  value={draft.kind}
                  onValueChange={(value) => {
                    if (value !== null) update({ kind: value as SupportedSecretProviderKind });
                  }}
                >
                  <SelectTrigger id="secret-provider-kind" aria-label={gt`Secret provider type`}>
                    <SelectValue>{SECRET_PROVIDER_KINDS[draft.kind].name}</SelectValue>
                  </SelectTrigger>
                  <SelectPopup>
                    {SUPPORTED_SECRET_PROVIDER_KINDS.map((kind) => (
                      <SelectItem key={kind} value={kind}>
                        {SECRET_PROVIDER_KINDS[kind].name}
                      </SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
              </div>
            )}
            <div className="grid gap-1.5">
              <Label htmlFor="secret-provider-name">
                <T>Name</T>
              </Label>
              <Input
                id="secret-provider-name"
                placeholder={gt`Personal`}
                value={draft.name}
                onChange={(event) => update({ name: event.target.value })}
                maxLength={64}
                aria-invalid={nameError !== undefined}
                aria-describedby={
                  nameError !== undefined ? "secret-provider-name-error" : undefined
                }
                autoFocus
              />
              {nameError !== undefined ? (
                <p
                  id="secret-provider-name-error"
                  role="alert"
                  className="text-xs text-destructive"
                >
                  {nameError}
                </p>
              ) : null}
            </div>
            {draft.kind === "bitwarden" ? (
              <p className="text-xs text-muted-foreground">
                <T>
                  Install the bw CLI on that server, sign in, and start the server with an unlocked
                  BW_SESSION. Reference values as bw://item/field, where field is password,
                  username, totp, uri, notes or a custom field name.
                </T>
              </p>
            ) : null}
            {draft.kind === "bitwarden_secrets_manager" ? (
              <p className="text-xs text-muted-foreground">
                <T>
                  Install the bws CLI on that server and start the server with a machine account
                  token in BWS_ACCESS_TOKEN. Reference values as bws://secret-id.
                </T>
              </p>
            ) : null}
            {draft.kind !== "one_password" ? null : (
              <div className="grid gap-1.5">
                <Label htmlFor="secret-provider-account">
                  <T>Account</T>
                </Label>
                <Input
                  id="secret-provider-account"
                  placeholder="my.1password.com"
                  value={draft.account}
                  onChange={(event) => update({ account: event.target.value })}
                  maxLength={253}
                  spellCheck={false}
                  aria-invalid={accountError !== undefined}
                  aria-describedby={
                    accountError !== undefined ? "secret-provider-account-error" : undefined
                  }
                />
                {accountError !== undefined ? (
                  <p
                    id="secret-provider-account-error"
                    role="alert"
                    className="text-xs text-destructive"
                  >
                    {accountError}
                  </p>
                ) : null}
                <p className="text-xs text-muted-foreground">
                  <T>
                    The account shorthand, sign-in address without https://, or ID that op account
                    list shows.
                  </T>
                </p>
              </div>
            )}
          </form>
        </DialogPanel>
        <DialogFooter variant="bare">
          <Button variant="outline" onClick={onClose}>
            <T>Cancel</T>
          </Button>
          <Button
            type="submit"
            form="secret-provider-form"
            disabled={submitted && Result.isFailure(result)}
          >
            {existing ? gt`Save changes` : gt`Add provider`}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
