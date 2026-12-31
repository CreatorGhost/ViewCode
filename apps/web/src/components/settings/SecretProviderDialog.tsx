import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { SecretProviderId } from "@t3tools/contracts/secretReference";
import type { SecretProviderConfig } from "@t3tools/contracts/settings";
import * as Result from "effect/Result";
import { CheckIcon, ChevronLeftIcon, ChevronRightIcon, CopyIcon } from "lucide-react";
import { useState } from "react";
import { msg, T, useGT, useMessages, Var } from "gt-react";

import { useCopyToClipboard } from "../../hooks/useCopyToClipboard";
import { useUpdateEnvironmentSettings } from "../../hooks/useSettings";
import { cn } from "../../lib/utils";
import { Button } from "../ui/button";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "../ui/collapsible";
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
import {
  defaultSecretProviderName,
  draftFromSecretProvider,
  SECRET_MANAGER_SETUP,
  secretProviderFromDraft,
  type SecretProviderDraft,
} from "./SecretProviderDialog.logic";
import {
  SECRET_PROVIDER_KINDS,
  SUPPORTED_SECRET_PROVIDER_KINDS,
  type SupportedSecretProviderKind,
} from "./secretProviderKinds";

const TILE_HINTS: Readonly<Record<SupportedSecretProviderKind, string>> = {
  one_password: msg("Your vaults"),
  bitwarden: msg("Your vault"),
  bitwarden_secrets_manager: msg("For servers"),
};

/**
 * ViewCode: one logo per password manager; a click is the choice. No status word is shown because
 * the server reports nothing about a manager's CLI until a reference is checked.
 */
export function SecretManagerTiles({
  onPick,
}: {
  readonly onPick: (kind: SupportedSecretProviderKind) => void;
}) {
  const messages = useMessages();
  return (
    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
      {SUPPORTED_SECRET_PROVIDER_KINDS.map((kind) => {
        const { name, icon: Icon } = SECRET_PROVIDER_KINDS[kind];
        return (
          <button
            key={kind}
            type="button"
            data-secret-manager-tile={kind}
            className="group flex cursor-pointer items-center gap-3 rounded-xl border bg-card p-3 text-start outline-none transition-colors hover:border-primary hover:bg-primary/8 focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-inset sm:flex-col sm:gap-2 sm:px-2.5 sm:pt-4 sm:pb-3.5 sm:text-center"
            onClick={() => onPick(kind)}
          >
            <Icon
              aria-hidden
              className="size-9 shrink-0 text-muted-foreground transition-colors group-hover:text-primary group-focus-visible:text-primary"
            />
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="text-sm font-semibold text-balance">{name}</span>
              <span className="text-xs text-muted-foreground">{messages(TILE_HINTS[kind])}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

function SetupCommand({ label, command }: { readonly label: string; readonly command: string }) {
  const gt = useGT();
  const { copyToClipboard, isCopied } = useCopyToClipboard();
  return (
    <li className="flex min-w-0 items-center gap-2 rounded-lg border bg-card py-1 ps-3 pe-1">
      <span className="w-20 shrink-0 text-xs text-muted-foreground">{label}</span>
      <code className="min-w-0 flex-1 py-1 font-mono text-xs wrap-anywhere">{command}</code>
      <Button
        type="button"
        size="icon-xs"
        variant="ghost-muted"
        aria-label={isCopied ? gt`Copied` : gt`Copy ${{ command }}`}
        onClick={() => copyToClipboard(command)}
      >
        {isCopied ? <CheckIcon className="text-success-foreground" /> : <CopyIcon />}
      </Button>
    </li>
  );
}

/**
 * Mounted per open, so each open starts from a fresh draft. Adding opens on the manager tiles
 * unless `initialKind` already names the one picked.
 */
export function SecretProviderDialog({
  onClose,
  environmentId,
  environmentLabel,
  existingIds,
  existing,
  initialKind,
}: {
  readonly onClose: () => void;
  readonly environmentId: EnvironmentId;
  readonly environmentLabel: string;
  readonly existingIds: ReadonlySet<string>;
  readonly existing?: { readonly id: SecretProviderId; readonly config: SecretProviderConfig };
  readonly initialKind?: SupportedSecretProviderKind;
}) {
  const messages = useMessages();
  const gt = useGT();
  const updateSettings = useUpdateEnvironmentSettings(environmentId);
  const draftFor = (kind: SupportedSecretProviderKind): SecretProviderDraft => ({
    kind,
    name: defaultSecretProviderName(SECRET_PROVIDER_KINDS[kind].name, existingIds),
    account: "",
  });
  const [draft, setDraft] = useState<SecretProviderDraft | null>(
    existing
      ? draftFromSecretProvider(existing.config)
      : initialKind === undefined
        ? null
        : draftFor(initialKind),
  );
  const [submitted, setSubmitted] = useState(false);
  // Editing is mostly renaming, so the name is in view from the start.
  const [moreOpen, setMoreOpen] = useState(existing !== undefined);

  const close = (next: boolean) => {
    if (!next) onClose();
  };
  if (draft === null) {
    return (
      <Dialog open onOpenChange={close}>
        <DialogPopup className="max-w-lg">
          <DialogHeader>
            <DialogTitle>
              <T>Add a password manager</T>
            </DialogTitle>
            <DialogDescription>
              <T>Which one do you use?</T>
            </DialogDescription>
          </DialogHeader>
          <DialogPanel>
            <SecretManagerTiles onPick={(kind) => setDraft(draftFor(kind))} />
          </DialogPanel>
        </DialogPopup>
      </Dialog>
    );
  }

  const result = secretProviderFromDraft(
    draft,
    existingIds,
    existing ? { mode: "edit", id: existing.id } : { mode: "add" },
    messages,
  );
  const issues = Result.isFailure(result) ? result.failure : {};
  const nameError = submitted ? issues.name : undefined;
  const accountError = submitted ? issues.account : undefined;
  const setup = SECRET_MANAGER_SETUP[draft.kind];
  const managerName = SECRET_PROVIDER_KINDS[draft.kind].name;

  const update = (patch: Partial<SecretProviderDraft>) => setDraft({ ...draft, ...patch });
  const save = () => {
    setSubmitted(true);
    if (Result.isFailure(result)) return;
    updateSettings({ secretProviders: { [result.success.id]: result.success.config } });
    onClose();
  };

  return (
    <Dialog open onOpenChange={close}>
      <DialogPopup className="max-w-lg">
        <DialogHeader>
          {existing ? null : (
            <Button
              size="xs"
              variant="ghost-muted"
              className="-ms-2 self-start"
              onClick={() => {
                setSubmitted(false);
                setDraft(null);
              }}
            >
              <ChevronLeftIcon />
              <T>Back</T>
            </Button>
          )}
          <DialogTitle>
            {existing
              ? gt`Edit ${{ label: existing.config.label }}`
              : gt`Add ${{ manager: managerName }}`}
          </DialogTitle>
          <DialogDescription>
            <T>
              Run these on <Var>{environmentLabel}</Var>.
            </T>
            {setup.after === null ? null : <> {messages(setup.after)}</>}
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
            <div className="grid gap-1.5">
              <ul className="grid gap-1.5">
                {setup.steps.map((step) => (
                  <SetupCommand
                    key={step.command}
                    label={messages(step.label)}
                    command={step.command}
                  />
                ))}
              </ul>
              <a
                href={setup.helpUrl}
                target="_blank"
                rel="noreferrer noopener"
                className="w-fit text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
              >
                <T>Other ways to install</T>
              </a>
            </div>
            {/* 1Password cannot read anything without the account, so it is not under More. */}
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
                  autoFocus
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
              </div>
            )}
            <Collapsible
              data-advanced
              open={moreOpen || nameError !== undefined}
              onOpenChange={setMoreOpen}
            >
              <CollapsibleTrigger
                render={<Button size="sm" variant="ghost" className="-ms-2 w-fit" />}
              >
                <ChevronRightIcon
                  aria-hidden
                  className={cn(
                    "transition-transform",
                    (moreOpen || nameError !== undefined) && "rotate-90",
                  )}
                />
                {gt({ context: "section of optional password manager settings" })`More`}
              </CollapsibleTrigger>
              <CollapsiblePanel keepMounted>
                <div className="grid gap-1.5 pt-2">
                  <Label htmlFor="secret-provider-name">
                    <T>Name</T>
                  </Label>
                  <Input
                    id="secret-provider-name"
                    placeholder={managerName}
                    value={draft.name}
                    onChange={(event) => update({ name: event.target.value })}
                    maxLength={64}
                    aria-invalid={nameError !== undefined}
                    aria-describedby={
                      nameError !== undefined ? "secret-provider-name-error" : undefined
                    }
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
              </CollapsiblePanel>
            </Collapsible>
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
            {existing
              ? gt`Save changes`
              : gt({ context: "button, adds the chosen password manager" })`Add`}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
