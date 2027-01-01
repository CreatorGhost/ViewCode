import { useAtomValue } from "@effect/atom-react";
import { acpRegistryAgentConfig } from "@t3tools/client-runtime/acp-agents";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import {
  acpManualProblems,
  defaultNewProviderName,
  NEW_PROVIDER_DEFINITIONS,
  newProviderInstance,
  newProviderInstanceId,
  newProviderInstanceIdProblem,
  newProviderNameProblem,
  takenProviderInstanceIds,
} from "@t3tools/client-runtime/new-provider";
import {
  deriveProviderInstanceRows,
  managedInstanceLocks,
} from "@t3tools/client-runtime/provider-instance-settings";
import { deriveProviderSettingsFields } from "@t3tools/client-runtime/provider-settings-form";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import type { AcpRegistrySearchAgent } from "@t3tools/contracts/acpRegistry";
import { AuthProvidersManageScope } from "@t3tools/contracts/auth";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { isManagedDriverAllowed } from "@t3tools/contracts/managedPolicy";
import {
  ProviderDriverKind,
  ProviderInstanceId,
  type ProviderInstanceEnvironmentVariable,
} from "@t3tools/contracts/providerInstance";
import type { ProviderClientDefinition } from "@t3tools/provider-core/client";
import * as Schema from "effect/Schema";
import { T, useGT, useMessages, Var } from "gt-react";
import { AlertTriangleIcon, ChevronRightIcon, EllipsisIcon, ExternalLinkIcon } from "lucide-react";
import { type FormEvent, type KeyboardEvent, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";

import {
  useEnvironmentSettings,
  usePersistEnvironmentProviderInstanceMutation,
} from "../../hooks/useSettings";
import { cn } from "../../lib/utils";
import { useManagedPolicy } from "../../state/managedPolicy";
import { providersIgnoringCheckedAtAtom, serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { readEnvironmentScope, useEnvironmentScope } from "../../state/session";
import {
  isAdminBlockedProvider,
  providerSetupUnavailableReason,
} from "../../viewcode/providerPolicyUi";
import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "../ui/alert";
import { Badge } from "../ui/badge";
import { Button, InlineButton } from "../ui/button";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "../ui/collapsible";
import { Dialog } from "../ui/dialog";
import { Input } from "../ui/input";
import { Spinner } from "../ui/spinner";
import { toastManager } from "../ui/toast";
import { WizardFooter, WizardHeader, WizardPanel, WizardPopup } from "../ui/wizard";
import { AcpRegistrySearchStep, useAcpRegistrySearch } from "./AcpRegistrySearchStep";
import { hasOtherAccountConfig, newAccountNeedsOwnHome } from "./addProviderInstance.logic";
import { AddManagedCodexAccountDialog } from "./CodexSetupSection";
import { MultipleAccountsNote } from "./MultipleAccountsNote";
import { ProviderAccentColorPicker } from "./ProviderAccentColorPicker";
import { providerClients } from "./providerDriverMeta";
import { ProviderEnvironmentSection } from "./ProviderEnvironmentSection";
import { ProviderSettingsForm } from "./ProviderSettingsForm";
import { ProviderWizardAuthenticationStep } from "./ProviderWizardAuthenticationStep";
import { useSecretSources } from "./SecretSourceInput";
import { SettingsGroup } from "./SettingsGroup";
import { SettingsRow } from "./settingsLayout";

const CODEX_DRIVER_KIND = ProviderDriverKind.make("codex");
const ACP_DRIVER_KIND = ProviderDriverKind.make("acpRegistry");
const ACP_DEFINITION = providerClients.get(ACP_DRIVER_KIND)!;
const PROVIDER_OPTIONS = [
  ...NEW_PROVIDER_DEFINITIONS.filter((option) => option.featured !== false),
  ...NEW_PROVIDER_DEFINITIONS.filter((option) => option.featured === false),
];

/** The agent form's fields that must be filled in, apart from the ones that go under Advanced. */
const pickAcpFields = (...keys: ReadonlyArray<string>) => ({
  driverKind: ACP_DRIVER_KIND,
  settingsSchema: Schema.Struct(
    Object.fromEntries(keys.map((key) => [key, ACP_DEFINITION.settingsSchema.fields[key]!])),
  ),
});
const ACP_COMMAND_FORM = pickAcpFields("commandPath");
const ACP_ID_FORM = pickAcpFields("agentId");
const ACP_ID_ADVANCED_FORM = pickAcpFields("commandPath", "authMethodId");

/** What is being added: a built-in provider, or one of the three ways to add another agent. */
type Choice =
  | { readonly kind: "provider"; readonly driver: ProviderDriverKind }
  | { readonly kind: "agent"; readonly agent: AcpRegistrySearchAgent }
  | { readonly kind: "command" }
  | { readonly kind: "agentId" };

const choiceKey = (choice: Choice): string =>
  choice.kind === "provider"
    ? choice.driver
    : choice.kind === "agent"
      ? `agent:${choice.agent.id}`
      : choice.kind;

interface Draft {
  /** Null while the name is the suggested one. */
  readonly label: string | null;
  readonly accentColor: string;
  /** Null while the ID follows the name. */
  readonly instanceIdOverride: string | null;
  readonly config: Record<string, unknown> | undefined;
  readonly environment: ReadonlyArray<ProviderInstanceEnvironmentVariable>;
}

const newDraft = (choice: Choice): Draft => ({
  label: null,
  accentColor: "",
  instanceIdOverride: null,
  config:
    choice.kind === "agent"
      ? acpRegistryAgentConfig(choice.agent)
      : choice.kind === "command"
        ? { source: "local", commandArgs: [] }
        : undefined,
  environment: [],
});

const TILE_CLASS_NAME =
  "group flex min-h-24 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border bg-card px-2 py-3 text-center outline-none transition-colors hover:border-primary hover:bg-primary/8 focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-inset disabled:cursor-default disabled:opacity-60 disabled:hover:border-border disabled:hover:bg-card aria-expanded:border-primary aria-expanded:bg-primary/8";

/** ViewCode: one logo per provider, and a last tile for everything else. A click is the choice. */
function ProviderTiles({
  options,
  added,
  disabled,
  providersDisabled,
  blockedReason,
  onPick,
  somethingElseOpen,
  onSomethingElse,
}: {
  readonly options: ReadonlyArray<ProviderClientDefinition>;
  readonly added: ReadonlySet<string>;
  readonly disabled: boolean;
  /** No provider can be set up here; the reason is said once, under the tiles. */
  readonly providersDisabled: boolean;
  /** Why admin policy keeps this one provider from being set up here. */
  readonly blockedReason: (driver: ProviderDriverKind) => string | null;
  readonly onPick: (driver: ProviderDriverKind) => void;
  /** Null where the agent registry is not offered. */
  readonly somethingElseOpen: boolean | null;
  readonly onSomethingElse: () => void;
}) {
  const gt = useGT();
  return (
    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
      {options.map((option) => {
        const reason = blockedReason(option.driverKind);
        return (
          <button
            key={option.driverKind}
            type="button"
            data-provider-tile={option.driverKind}
            disabled={disabled || providersDisabled || reason !== null}
            className={TILE_CLASS_NAME}
            onClick={() => onPick(option.driverKind)}
          >
            <ProviderInstanceIcon
              driverKind={option.driverKind}
              displayName={option.label}
              iconClassName="size-7"
            />
            <span className="max-w-full truncate text-sm font-semibold">{option.label}</span>
            {reason ? (
              <span className="text-xs text-pretty text-muted-foreground">{reason}</span>
            ) : option.badgeLabel ? (
              <Badge variant="warning" size="sm">
                {option.badgeLabel}
              </Badge>
            ) : added.has(option.driverKind) ? (
              <span className="text-xs text-muted-foreground">
                {gt({ context: "provider is already set up" })`Added`}
              </span>
            ) : null}
          </button>
        );
      })}
      {somethingElseOpen === null ? null : (
        <button
          type="button"
          aria-expanded={somethingElseOpen}
          disabled={disabled}
          className={TILE_CLASS_NAME}
          onClick={onSomethingElse}
        >
          <EllipsisIcon
            aria-hidden
            className="size-7 text-muted-foreground transition-colors group-hover:text-primary group-aria-expanded:text-primary"
          />
          <span className="text-sm font-semibold">
            <T>Something else</T>
          </span>
        </button>
      )}
    </div>
  );
}

/** Codex runs on the CLI. The ChatGPT connection stays reachable, as the limited choice it is. */
function CodexAccountChoice({
  value,
  environmentLabel,
  onChange,
}: {
  readonly value: "cli" | "chatgpt";
  readonly environmentLabel: string;
  readonly onChange: (value: "cli" | "chatgpt") => void;
}) {
  const gt = useGT();
  return value === "cli" ? (
    <p className="text-xs text-muted-foreground">
      {gt`Uses the Codex CLI on ${{ environment: environmentLabel }} and its sign-in.`}{" "}
      <InlineButton onClick={() => onChange("chatgpt")}>
        <T>Connect a ChatGPT account instead</T>
      </InlineButton>
    </p>
  ) : (
    <Alert variant="warning" role="note">
      <AlertTriangleIcon />
      <AlertTitle>
        <span className="text-foreground">
          <T>Use Codex CLI instead</T>
        </span>
      </AlertTitle>
      <AlertDescription>
        <p className="text-muted-foreground">
          <T>
            With a ChatGPT account, ViewCode installs its own copy of Codex and signs it in with
            your browser.
          </T>
        </p>
      </AlertDescription>
      <AlertAction>
        <Button size="xs" variant="outline" onClick={() => onChange("cli")}>
          <T>Use the Codex CLI</T>
        </Button>
      </AlertAction>
    </Alert>
  );
}

function AgentLinks({ agent }: { readonly agent: AcpRegistrySearchAgent }) {
  const gt = useGT();
  return (
    <div className="flex shrink-0 flex-wrap justify-end gap-2">
      {agent.website ? (
        <Button
          size="sm"
          variant="outline"
          render={
            <a
              aria-label={gt`Open documentation for ${{ name: agent.name }} (${{ id: agent.id }})`}
              href={agent.website}
              rel="noreferrer"
              target="_blank"
            />
          }
        >
          <T>Docs</T>
          <ExternalLinkIcon aria-hidden />
        </Button>
      ) : null}
      {agent.repository ? (
        <Button
          size="sm"
          variant="outline"
          render={
            <a
              aria-label={gt`Open source for ${{ name: agent.name }} (${{ id: agent.id }})`}
              href={agent.repository}
              rel="noreferrer"
              target="_blank"
            />
          }
        >
          {gt({ context: "link to source code" })`Source`}
          <ExternalLinkIcon aria-hidden />
        </Button>
      ) : null}
    </div>
  );
}

interface AddProviderInstanceDialogProps {
  readonly open: boolean;
  readonly environmentId: EnvironmentId;
  readonly environmentLabel: string;
  readonly onOpenChange: (open: boolean) => void;
  readonly onCreated?: (instanceId: ProviderInstanceId, driver: ProviderDriverKind) => void;
  /** Opens with Something else already showing the agent search. */
  readonly showMoreProviders?: boolean;
  /** ViewCode: skips the logo tiles and opens at this provider, when it can be set up here. */
  readonly initialProvider?: ProviderDriverKind;
  /** False leaves out the choice to connect a ChatGPT account, as the Welcome page does. */
  readonly offerChatGptAccount?: boolean;
  /** False where `onCreated` opens the new provider's page, which has its own sign-in. */
  readonly signInAfterAdding?: boolean;
}

export function AddProviderInstanceDialog({
  open,
  environmentId,
  environmentLabel,
  onOpenChange,
  onCreated,
  showMoreProviders = false,
  initialProvider,
  offerChatGptAccount = true,
  signInAfterAdding = true,
}: AddProviderInstanceDialogProps) {
  const gt = useGT();
  const m = useMessages();
  const formId = useId();
  const settings = useEnvironmentSettings(environmentId);
  const secretSources = useSecretSources(environmentId);
  const persistProviderInstance = usePersistEnvironmentProviderInstanceMutation(environmentId);
  const addProviderAccount = useAtomCommand(serverEnvironment.addProviderAccount, {
    reportFailure: false,
  });
  const canManageProviders = useEnvironmentScope(environmentId, AuthProvidersManageScope);
  const serverProviders = useAtomValue(providersIgnoringCheckedAtAtom(environmentId));
  // Drivers the administrator's policy leaves out are not offered at all.
  const managedPolicy = useManagedPolicy(environmentId);
  const options = PROVIDER_OPTIONS.filter((option) =>
    isManagedDriverAllowed(managedPolicy, option.driverKind),
  );
  const agentsAllowed = isManagedDriverAllowed(managedPolicy, ACP_DRIVER_KIND);
  const addedDrivers = new Set<string>(
    deriveProviderInstanceRows(settings, serverProviders).map((row) => row.driver),
  );

  // ViewCode: IT's machine-wide policy, and what this session may do.
  const policyConfig = useAtomValue(serverEnvironment.configValueAtom(environmentId));
  const adminBlockedDrivers = policyConfig?.adminBlockedProviderDrivers ?? [];
  const setupReason = (candidate: { readonly driver: string; readonly config?: unknown }) =>
    providerSetupUnavailableReason({
      instance: candidate,
      blockedDrivers: adminBlockedDrivers,
      hasConfiguration: policyConfig !== null,
      canManage: canManageProviders,
    });
  const selectableOptions = options.filter(
    ({ driverKind }) => !isAdminBlockedProvider({ driver: driverKind }, adminBlockedDrivers),
  );

  const preselected = selectableOptions.find((option) => option.driverKind === initialProvider);
  const [step, setStep] = useState(preselected ? 1 : 0);
  const [choice, setChoice] = useState<Choice>(() => ({
    kind: "provider",
    driver: (preselected ?? selectableOptions[0])?.driverKind ?? CODEX_DRIVER_KIND,
  }));
  const [somethingElseOpen, setSomethingElseOpen] = useState(showMoreProviders);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [codexAccount, setCodexAccount] = useState<"cli" | "chatgpt">("cli");
  const [addingChatGptAccount, setAddingChatGptAccount] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [created, setCreated] = useState<{
    readonly instanceId: ProviderInstanceId;
    readonly name: string;
  } | null>(null);

  const popupRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const submitRef = useRef<HTMLButtonElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  // Closing doesn't stop a save on its way, so its result then goes to a toast.
  const closed = useRef(false);

  const registry = useAcpRegistrySearch(
    environmentId,
    agentsAllowed &&
      (somethingElseOpen || options.length === 0) &&
      step === 0 &&
      !addingChatGptAccount,
  );
  const isPreparingAgent = registry.preparingId !== null;

  const key = choiceKey(choice);
  const driver = choice.kind === "provider" ? choice.driver : ACP_DRIVER_KIND;
  const definition = providerClients.get(driver) ?? ACP_DEFINITION;
  const draft = drafts[key] ?? newDraft(choice);
  const updateDraft = (patch: Partial<Draft>) => {
    setSaveError(null);
    setDrafts((existing) => ({
      ...existing,
      [key]: { ...(existing[key] ?? newDraft(choice)), ...patch },
    }));
  };

  const selectedSetupReason = setupReason(
    // Step one names no provider: only what holds for all of them is said under the tiles.
    step === 0 ? { driver: "" } : { driver, config: draft.config },
  );

  const taken = takenProviderInstanceIds(settings);
  const suggestedLabel =
    choice.kind === "provider"
      ? defaultNewProviderName(driver, taken)
      : choice.kind === "agent"
        ? choice.agent.name
        : "";
  const label = draft.label ?? suggestedLabel;
  const instanceId = newProviderInstanceId(
    {
      driver,
      // The suggestion already carries the free number, which the ID would otherwise repeat.
      label: draft.label ?? (choice.kind === "provider" ? definition.label : suggestedLabel),
      instanceIdOverride: draft.instanceIdOverride,
    },
    taken,
  );
  const idProblem = newProviderInstanceIdProblem(instanceId, taken, m);
  const shownIdProblem = attempted || draft.instanceIdOverride !== null ? idProblem : null;
  const nameProblem =
    idProblem === null
      ? newProviderNameProblem({ driver, label }, ProviderInstanceId.make(instanceId), m)
      : label.trim() === ""
        ? gt`Enter a name.`
        : null;
  const shownNameProblem = attempted ? nameProblem : null;
  // A typed command or agent ID suggests no name, so that one is asked for up front.
  const asksForName = choice.kind === "command" || choice.kind === "agentId";
  const requiredProblem =
    choice.kind === "command" || choice.kind === "agentId"
      ? acpManualProblems({ config: draft.config }).length === 0
        ? null
        : choice.kind === "command"
          ? gt`Enter the command that starts the agent.`
          : gt`Enter the agent's ID as the ACP Registry lists it, such as ${{ example: "devin" }}.`
      : null;

  // A policy that owns this driver's launch settings also rules out ChatGPT's own runtime.
  const driverLocks = managedInstanceLocks(managedPolicy, driver, m);
  const choosesCodexAccount =
    driver === CODEX_DRIVER_KIND &&
    offerChatGptAccount &&
    !driverLocks?.configKeys.has("setupMode");
  const usesChatGpt = choosesCodexAccount && codexAccount === "chatgpt";

  const close = () => {
    closed.current = true;
    onOpenChange(false);
  };

  const openDetails = (next: Choice) => {
    // Rendered before focusing: the step's fields exist only once it shows.
    flushSync(() => {
      setChoice(next);
      if (choiceKey(next) !== key) {
        setAdvancedOpen(false);
        setAttempted(false);
      }
      setSaveError(null);
      setStep(1);
    });
    // From the top, so a narrow screen doesn't open past what comes before the name.
    formRef.current?.scrollIntoView({ block: "start" });
    // The name is asked for only where none can be suggested. Elsewhere it is filled in already.
    if (next.kind === "command" || next.kind === "agentId") {
      nameRef.current?.focus({ preventScroll: true });
    } else {
      submitRef.current?.focus({ preventScroll: true });
    }
  };

  const goBack = () => {
    if (isSaving) return;
    setStep(0);
  };

  const handleSave = async () => {
    if (
      !readEnvironmentScope(environmentId, AuthProvidersManageScope) ||
      selectedSetupReason !== null
    )
      return;
    if (isSaving || created) return;
    if (usesChatGpt) {
      setAddingChatGptAccount(true);
      return;
    }
    const firstInvalid = () =>
      formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]') ?? null;
    const hasProblem = idProblem !== null || nameProblem !== null || requiredProblem !== null;
    // A provider field keeps text it rejected to itself, so the page is asked for those.
    if (hasProblem || firstInvalid() !== null) {
      flushSync(() => {
        setAttempted(true);
        // A field that waits under More is not marked invalid until this render.
        if (idProblem !== null || firstInvalid()?.closest("[data-advanced]")) setAdvancedOpen(true);
      });
      const requiredInput = formRef.current?.querySelector<HTMLElement>("[data-required] input");
      const target = nameProblem === null && requiredProblem !== null ? requiredInput : null;
      (target ?? firstInvalid())?.focus();
      return;
    }

    setIsSaving(true);
    setSaveError(null);
    const id = ProviderInstanceId.make(instanceId);
    const name = label.trim();
    const account = {
      kind: choice.kind,
      driver,
      config: draft.config,
      homeLocked: driverLocks?.configKeys.has("homePath") === true,
    };
    const instance = newProviderInstance({ ...draft, driver, label });
    const failureMessage = (failure: Parameters<typeof squashAtomCommandFailure>[0]) => {
      const error = squashAtomCommandFailure(failure);
      return error instanceof Error
        ? (thrownErrorMessage(error, m) ?? error.message)
        : gt`The settings update failed.`;
    };
    let ownHome = false;
    let result:
      | Awaited<ReturnType<typeof persistProviderInstance>>
      | Awaited<ReturnType<typeof addProviderAccount>>;
    if (newAccountNeedsOwnHome(account)) {
      // ViewCode: with no folder chosen the account would sign in as the first one.
      ownHome = true;
      result = await addProviderAccount({
        environmentId,
        input: {
          driver: account.driver,
          instanceId: id,
          displayName: name,
          ...(instance.accentColor ? { accentColor: instance.accentColor } : {}),
        },
      });
      if (result._tag === "Success" && hasOtherAccountConfig(draft.config)) {
        const { homePath, shadowHomePath } = result.value;
        const saved = await persistProviderInstance({
          operation: "upsert",
          instanceId: id,
          instance: newProviderInstance({
            ...draft,
            driver,
            label,
            config: { ...draft.config, homePath, ...(shadowHomePath ? { shadowHomePath } : {}) },
          }),
        });
        // The account exists by now, so this is reported without calling the add failed.
        if (saved._tag === "Failure") {
          toastManager.add({
            type: "error",
            title: gt`${{ provider: name }} was added, but its extra settings were not saved`,
            description: gt`Edit the account in Settings to set them. ${{ reason: failureMessage(saved) }}`,
          });
        }
      }
    } else {
      result = await persistProviderInstance({ operation: "create", instanceId: id, instance });
    }
    setIsSaving(false);
    if (result._tag === "Failure") {
      const message = failureMessage(result);
      if (closed.current) {
        toastManager.add({
          type: "error",
          title: gt`Could not add ${{ provider: name }}`,
          description: message,
        });
      } else {
        setSaveError(message);
      }
      return;
    }
    onCreated?.(id, driver);
    if (
      signInAfterAdding &&
      !closed.current &&
      (ownHome ||
        driver === CODEX_DRIVER_KIND ||
        choice.kind === "agent" ||
        choice.kind === "agentId")
    ) {
      setCreated({ instanceId: id, name });
      return;
    }
    toastManager.add({ type: "success", title: gt`${{ provider: name }} added` });
    if (!closed.current) close();
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void handleSave();
  };
  // Fields that save on blur keep Enter to themselves. They have blurred by now, so once their text
  // is in the draft, Enter submits from them too.
  const handleFormKeyDown = (event: KeyboardEvent<HTMLFormElement>) => {
    const { target } = event;
    if (event.key !== "Enter" || !event.defaultPrevented || event.repeat) return;
    if (!(target instanceof HTMLInputElement) || !event.currentTarget.contains(target)) return;
    const form = event.currentTarget;
    flushSync(() => setSaveError(null));
    form.requestSubmit();
  };

  if (addingChatGptAccount && setupReason({ driver: CODEX_DRIVER_KIND }) === null) {
    return (
      <AddManagedCodexAccountDialog
        environmentId={environmentId}
        onClose={() => onOpenChange(false)}
        onAccountCreated={(id) => onCreated?.(id, CODEX_DRIVER_KIND)}
      />
    );
  }

  const choiceName =
    choice.kind === "provider"
      ? definition.label
      : choice.kind === "agent"
        ? choice.agent.name
        : choice.kind === "command"
          ? gt`Local command`
          : gt`Registry ID`;
  const managedFields = driverLocks && { keys: driverLocks.configKeys, reason: driverLocks.reason };
  const setConfig = (config: Record<string, unknown> | undefined) => updateDraft({ config });

  const nameRow = (
    <SettingsRow
      title={
        <label htmlFor="add-provider-label">{gt({ context: "noun, display name" })`Name`}</label>
      }
      status={
        shownNameProblem ? (
          <span id="add-provider-label-error" role="alert" className="text-destructive">
            {shownNameProblem}
          </span>
        ) : undefined
      }
      control={
        <Input
          ref={nameRef}
          id="add-provider-label"
          aria-describedby={shownNameProblem ? "add-provider-label-error" : undefined}
          aria-invalid={shownNameProblem !== null}
          size="sm"
          className="w-full @min-[32rem]/settings-row:w-56"
          placeholder={gt`e.g. Work`}
          value={label}
          onChange={(event) => updateDraft({ label: event.target.value })}
        />
      }
    />
  );

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) close();
      }}
    >
      <WizardPopup
        ref={popupRef}
        size="wide"
        initialFocus={(openType) =>
          openType === "touch"
            ? popupRef.current
            : ((showMoreProviders && step === 0 ? searchRef.current : null) ?? true)
        }
      >
        {created ? (
          <>
            <WizardHeader title={gt`Sign in to ${{ provider: created.name }}`} />
            <ProviderWizardAuthenticationStep
              environmentId={environmentId}
              environmentLabel={environmentLabel}
              instanceId={created.instanceId}
              onFinish={close}
            />
          </>
        ) : (
          <>
            <WizardHeader
              title={
                step === 0 ? (
                  gt`Add an AI account`
                ) : (
                  <span className="flex items-center gap-2.5">
                    {choice.kind === "provider" ? (
                      <ProviderInstanceIcon
                        driverKind={driver}
                        displayName={definition.label}
                        iconClassName="size-5"
                      />
                    ) : null}
                    <span dir="auto" className="min-w-0 truncate">
                      {gt`Add ${{ provider: label.trim() || choiceName }}`}
                    </span>
                  </span>
                )
              }
              description={
                step === 0 ? (
                  <T>
                    Pick one to use on <Var>{environmentLabel}</Var>.
                  </T>
                ) : (
                  <T>
                    On <Var>{environmentLabel}</Var>.
                  </T>
                )
              }
            />

            <WizardPanel>
              {step === 0 ? (
                <div className="grid gap-6">
                  {options.length > 0 ? (
                    <ProviderTiles
                      options={options}
                      added={addedDrivers}
                      disabled={isPreparingAgent}
                      providersDisabled={selectedSetupReason !== null}
                      blockedReason={(candidate) =>
                        isAdminBlockedProvider({ driver: candidate }, adminBlockedDrivers)
                          ? setupReason({ driver: candidate })
                          : null
                      }
                      onPick={(picked) => openDetails({ kind: "provider", driver: picked })}
                      somethingElseOpen={agentsAllowed ? somethingElseOpen : null}
                      onSomethingElse={() => setSomethingElseOpen((shown) => !shown)}
                    />
                  ) : null}
                  {agentsAllowed && (somethingElseOpen || options.length === 0) ? (
                    <AcpRegistrySearchStep
                      environmentId={environmentId}
                      registry={registry}
                      providerInstances={settings.providerInstances}
                      onPrepared={(agent) => openDetails({ kind: "agent", agent })}
                      onManualConfiguration={() => openDetails({ kind: "agentId" })}
                      onLocalConfiguration={() => openDetails({ kind: "command" })}
                      searchInputRef={searchRef}
                    />
                  ) : null}
                </div>
              ) : null}

              {/* Stays mounted behind step one, so Back loses nothing, not even unfinished rows. */}
              <form
                key={key}
                id={formId}
                ref={formRef}
                noValidate
                className={cn("grid scroll-mt-5 gap-4", step === 0 && "hidden")}
                onSubmit={handleSubmit}
                onKeyDown={handleFormKeyDown}
              >
                {choice.kind === "agent" ? (
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p dir="auto" className="truncate text-sm font-medium text-foreground">
                        {choice.agent.name}
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        <T>
                          Version <Var>{choice.agent.version}</Var>
                        </T>
                      </p>
                    </div>
                    <AgentLinks agent={choice.agent} />
                  </div>
                ) : null}
                {choosesCodexAccount ? (
                  <CodexAccountChoice
                    value={codexAccount}
                    environmentLabel={environmentLabel}
                    onChange={setCodexAccount}
                  />
                ) : null}
                <MultipleAccountsNote environmentId={environmentId} driver={driver} />

                {usesChatGpt ? null : (
                  <>
                    {asksForName ? (
                      <SettingsGroup>
                        {nameRow}
                        {/* The problem goes under the command, above its arguments. */}
                        <div
                          data-required
                          className="flex flex-col [&>[data-slot=settings-row]:nth-child(2)]:order-2 [&>[data-slot=settings-row]:nth-child(2)]:border-t [&>[data-slot=settings-row]:nth-child(2)]:border-border/50"
                        >
                          <ProviderSettingsForm
                            definition={choice.kind === "command" ? ACP_COMMAND_FORM : ACP_ID_FORM}
                            value={draft.config}
                            idPrefix={`add-provider-${key}`}
                            onChange={setConfig}
                            environmentId={environmentId}
                          />
                          {attempted && requiredProblem ? (
                            <p
                              role="alert"
                              className="order-1 px-3 pb-3 text-xs text-destructive sm:px-4"
                            >
                              {requiredProblem}
                            </p>
                          ) : null}
                        </div>
                      </SettingsGroup>
                    ) : (
                      // ViewCode: with the name under More too, this step showed nothing to fill in.
                      <SettingsGroup>{nameRow}</SettingsGroup>
                    )}

                    <Collapsible
                      data-advanced
                      open={advancedOpen}
                      onOpenChange={(next) => setAdvancedOpen(next)}
                    >
                      <CollapsibleTrigger
                        render={<Button size="sm" variant="ghost" className="w-fit" />}
                      >
                        <ChevronRightIcon
                          aria-hidden
                          className={cn("transition-transform", advancedOpen && "rotate-90")}
                        />
                        {gt({ context: "section of optional account settings" })`More`}
                      </CollapsibleTrigger>
                      {/* WizardPanel already animates its height, so the fold opens without its own. */}
                      <CollapsiblePanel animate={false} keepMounted>
                        <SettingsGroup className="mt-2">
                          <SettingsRow
                            title={gt`Accent color`}
                            description={gt`Optional marker shown in the picker.`}
                            control={
                              <ProviderAccentColorPicker
                                displayName={label || definition.label}
                                value={draft.accentColor || undefined}
                                onCommit={(accentColor) => updateDraft({ accentColor })}
                                layout="inline"
                              />
                            }
                          />
                          <SettingsRow
                            title={
                              <label htmlFor="add-provider-instance-id">
                                <T>Instance ID</T>
                              </label>
                            }
                            description={
                              <span id="add-provider-instance-id-description">
                                <T>
                                  How settings files refer to this provider. It can't be changed
                                  later.
                                </T>
                              </span>
                            }
                            status={
                              shownIdProblem ? (
                                <span
                                  id="add-provider-instance-id-error"
                                  role="alert"
                                  className="text-destructive"
                                >
                                  {shownIdProblem}
                                </span>
                              ) : undefined
                            }
                            control={
                              <Input
                                dir="ltr"
                                id="add-provider-instance-id"
                                aria-describedby={
                                  shownIdProblem
                                    ? "add-provider-instance-id-description add-provider-instance-id-error"
                                    : "add-provider-instance-id-description"
                                }
                                aria-invalid={shownIdProblem !== null}
                                size="sm"
                                className="w-full @min-[32rem]/settings-row:w-56"
                                spellCheck={false}
                                value={instanceId}
                                onChange={(event) =>
                                  updateDraft({ instanceIdOverride: event.target.value })
                                }
                              />
                            }
                          />
                          {choice.kind === "provider" &&
                          deriveProviderSettingsFields(definition, undefined, m).length > 0 ? (
                            <ProviderSettingsForm
                              definition={definition}
                              value={draft.config}
                              idPrefix={`add-provider-${key}`}
                              onChange={setConfig}
                              managed={managedFields}
                              environmentId={environmentId}
                            />
                          ) : null}
                          {choice.kind === "agentId" ? (
                            <ProviderSettingsForm
                              definition={ACP_ID_ADVANCED_FORM}
                              value={draft.config}
                              idPrefix={`add-provider-${key}`}
                              onChange={setConfig}
                              environmentId={environmentId}
                            />
                          ) : null}
                          {choice.kind === "command" ? (
                            <ProviderEnvironmentSection
                              environment={draft.environment}
                              onChange={(environment) => updateDraft({ environment })}
                              secretSources={secretSources}
                              environmentId={environmentId}
                            />
                          ) : null}
                        </SettingsGroup>
                      </CollapsiblePanel>
                    </Collapsible>
                  </>
                )}
              </form>
            </WizardPanel>

            {saveError !== null || selectedSetupReason !== null ? (
              <div className="px-6 pt-4">
                {saveError !== null ? (
                  <Alert variant="error">
                    <AlertDescription>{saveError}</AlertDescription>
                  </Alert>
                ) : (
                  <Alert variant="info" role="note">
                    <AlertDescription>
                      {canManageProviders
                        ? selectedSetupReason
                        : gt`This session can view providers but can't change their settings.`}
                    </AlertDescription>
                  </Alert>
                )}
              </div>
            ) : null}
            <WizardFooter>
              <Button
                size="sm"
                variant="ghost"
                disabled={isSaving}
                onClick={step === 0 ? close : goBack}
              >
                {step === 0 ? gt`Cancel` : gt`Back`}
              </Button>
              {step === 1 ? (
                <Button
                  key="add"
                  ref={submitRef}
                  type="submit"
                  form={formId}
                  size="sm"
                  disabled={isSaving || selectedSetupReason !== null}
                >
                  {isSaving ? (
                    <>
                      <Spinner aria-hidden />
                      <T>Adding…</T>
                    </>
                  ) : usesChatGpt ? (
                    <T>Continue</T>
                  ) : (
                    <T>Add account</T>
                  )}
                </Button>
              ) : null}
            </WizardFooter>
          </>
        )}
      </WizardPopup>
    </Dialog>
  );
}
