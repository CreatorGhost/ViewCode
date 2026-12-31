import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { SecretReference, type SecretProviderId } from "@t3tools/contracts/secretReference";
import type { SecretProviderConfig, SecretProviderKind } from "@t3tools/contracts/settings";
import { builtInSecretProviderDefinitions } from "@t3tools/secret-provider-definitions/registry";
import {
  invalidSecretReferenceText,
  supportsSecretReferences,
} from "@t3tools/client-runtime/secret-request";
import { useAtomValue } from "@effect/atom-react";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { T, useGT, useMessages } from "gt-react";
import { KeyRoundIcon, TypeIcon } from "lucide-react";
import {
  useId,
  useState,
  type ComponentProps,
  type ComponentType,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";

import { useEnvironmentSettings } from "../../hooks/useSettings";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { Button } from "../ui/button";
import { DraftInput } from "../ui/draft-input";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Spinner } from "../ui/spinner";
import { SecretInput } from "./SecretInput";
import { secretProviderKindIcon, type SupportedSecretProviderKind } from "./secretProviderKinds";
import { classifySecretProvider, SECRET_REFERENCE_HINTS } from "./SecretProviderDialog.logic";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

export interface SecretSource {
  readonly id: SecretProviderId;
  readonly kind: SecretProviderKind;
  readonly label: string;
}

const NO_SECRET_SOURCES: ReadonlyArray<SecretSource> = [];
const STORED_VALUE = "__stored__";
const decodeSecretReference = Schema.decodeUnknownOption(SecretReference);

/** Secret providers a setting can point at; empty when the environment cannot read references. */
export function useSecretSources(environmentId: EnvironmentId): ReadonlyArray<SecretSource> {
  const providers = useEnvironmentSettings(environmentId, (settings) => settings.secretProviders);
  const supported = useAtomValue(
    serverEnvironment.configValueAtom(environmentId),
    supportsSecretReferences,
  );
  if (!supported) return NO_SECRET_SOURCES;
  return (Object.entries(providers) as Array<[SecretProviderId, SecretProviderConfig]>)
    .filter(([, config]) => classifySecretProvider(config).kind !== "unsupported")
    .map(([id, config]) => ({ id, kind: config.kind, label: config.label }));
}

function SourceIcon(props: { readonly icon: ComponentType<{ readonly className?: string }> }) {
  return <props.icon className="size-3.5 shrink-0" />;
}

function SourceLabel(props: {
  readonly icon: ComponentType<{ readonly className?: string }>;
  readonly label: string;
}) {
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <props.icon className="size-3.5 shrink-0" />
      <span className="truncate">{props.label}</span>
    </span>
  );
}

/** Picks Value (`null`) or one of `sources`; a `value` no longer among them stays listed. */
export function SecretSourceSelect(props: {
  readonly value: SecretProviderId | null;
  readonly sources: ReadonlyArray<
    Pick<SecretSource, "id" | "label"> & { readonly kind?: SecretSource["kind"] }
  >;
  readonly label: string;
  readonly disabled?: boolean;
  readonly onValueChange: (provider: SecretProviderId | null) => void;
}) {
  const gt = useGT();
  const { value, sources } = props;
  const known = value === null || sources.some((source) => source.id === value);
  const title = sources.find((source) => source.id === value)?.label ?? value;
  return (
    <Select
      value={value ?? STORED_VALUE}
      onValueChange={(next) =>
        props.onValueChange(
          next === STORED_VALUE || next === null ? null : (next as SecretProviderId),
        )
      }
      {...(props.disabled === undefined ? {} : { disabled: props.disabled })}
    >
      <SharedTooltipTrigger
        render={
          <SelectTrigger
            size="sm"
            className="w-auto min-w-0 shrink-0"
            aria-label={gt`${{ label: props.label }} source`}
          >
            <SelectValue>
              <SourceIcon
                icon={
                  value === null
                    ? TypeIcon
                    : secretProviderKindIcon(
                        sources.find((source) => source.id === value)?.kind ?? "",
                      )
                }
              />
            </SelectValue>
          </SelectTrigger>
        }
        label={
          value === null
            ? gt`Typed in here. Click to read it from a password manager.`
            : gt`Read from ${{ source: title }}. Click to change.`
        }
      />
      <SelectPopup align="start" alignItemWithTrigger={false}>
        <SelectItem value={STORED_VALUE}>
          <SourceLabel
            icon={TypeIcon}
            label={gt({ context: "secret source: a value typed in directly" })`Value`}
          />
        </SelectItem>
        {sources.map((source) => (
          <SelectItem key={source.id} value={source.id}>
            <SourceLabel icon={secretProviderKindIcon(source.kind ?? "")} label={source.label} />
          </SelectItem>
        ))}
        {known ? null : (
          <SelectItem value={value}>
            <SourceLabel icon={KeyRoundIcon} label={value} />
          </SelectItem>
        )}
      </SelectPopup>
    </Select>
  );
}

type SecretCheck =
  | { readonly status: "checking" }
  | { readonly status: "resolved" }
  | { readonly status: "failed"; readonly detail: string };

interface SecretCheckRun {
  readonly secretKey: string;
  readonly state: SecretCheck;
}

const secretCheckKey = (secret: SecretReference) => `${secret.provider}\u0000${secret.reference}`;

/**
 * Asks the server to resolve the committed reference, so a typo shows here and not at provider
 * start. The answer is only found or not; the value never reaches the client.
 */
function SecretCheckButton(props: {
  readonly environmentId: EnvironmentId;
  readonly secret: SecretReference;
  readonly label: string;
  readonly disabled?: boolean | undefined;
  readonly checking: boolean;
  readonly setCheck: Dispatch<SetStateAction<SecretCheckRun | null>>;
}) {
  const gt = useGT();
  const { environmentId, secret, setCheck } = props;
  const supported = useAtomValue(
    serverEnvironment.configValueAtom(environmentId),
    (config) => config?.environment.capabilities.secretSourceCheck === true,
  );
  const canCheck = useAtomValue(serverEnvironment.checkSecretSource.permissionAtom(environmentId));
  const checkSecretSource = useAtomCommand(serverEnvironment.checkSecretSource);

  const run = async () => {
    const secretKey = secretCheckKey(secret);
    const pending = { secretKey, state: { status: "checking" } } as const;
    setCheck(pending);
    const response = await checkSecretSource({ environmentId, input: { source: secret } });
    const next: SecretCheck =
      response._tag !== "Success"
        ? { status: "failed", detail: gt`Could not reach the server` }
        : response.value._tag === "Resolved"
          ? { status: "resolved" }
          : { status: "failed", detail: response.value.detail };
    setCheck((previous) => (previous === pending ? { secretKey, state: next } : previous));
  };

  if (!supported) return null;
  return (
    <SharedTooltipTrigger
      render={
        <span className="inline-flex">
          <Button
            type="button"
            size="xs"
            variant="outline"
            disabled={props.disabled === true || !canCheck || props.checking}
            onClick={() => void run()}
            aria-label={props.label}
          >
            {props.checking ? <Spinner /> : null}
            <T>Check</T>
          </Button>
        </span>
      }
      label={
        canCheck
          ? gt`Check that the secret resolves`
          : gt`You cannot check secrets on this environment`
      }
    />
  );
}

type SecretSourceInputProps = Omit<ComponentProps<typeof SecretInput>, "value" | "children"> & {
  readonly value: string | SecretReference;
  /** Offers a check of the committed reference on this environment. */
  readonly environmentId?: EnvironmentId | undefined;
  readonly sources: ReadonlyArray<SecretSource>;
  readonly onSecretChange: (secret: SecretReference | undefined) => void;
  /** Whether the selected source and committed field can be saved or used. */
  readonly onValidityChange?: (valid: boolean) => void;
  /** Places the parts in the caller's layout; `source` is null when there is nothing to pick. */
  readonly children?: (parts: {
    readonly source: ReactNode;
    readonly value: ReactNode;
  }) => ReactNode;
};

/** A secret entered here, or read from a secret provider when one is configured. */
export function SecretSourceInput({
  value,
  environmentId,
  sources,
  onSecretChange,
  onValidityChange,
  children,
  ...rest
}: SecretSourceInputProps) {
  // A provider picked here applies once a reference for it is committed.
  const gt = useGT();
  const messages = useMessages();
  const [pendingProvider, setPendingProvider] = useState<SecretProviderId | null>(null);
  const [rejectedReference, setRejectedReference] = useState<string | null>(null);
  const rejectedReferenceErrorId = useId();
  const referenceHintId = useId();
  const [check, setCheck] = useState<SecretCheckRun | null>(null);
  const secret = typeof value === "string" ? undefined : value;
  const input = { ...rest, value: typeof value === "string" ? value : "" };
  const provider = pendingProvider ?? secret?.provider ?? null;
  const reference = secret !== undefined && secret.provider === provider ? secret.reference : "";
  const providerSource = sources.find((source) => source.id === provider);
  const definition = providerSource && builtInSecretProviderDefinitions.find(providerSource.kind);
  const label = input["aria-label"] ?? gt`Secret`;
  const checkState =
    secret !== undefined && pendingProvider === null && check?.secretKey === secretCheckKey(secret)
      ? check.state
      : undefined;
  // The format is only in the way once a reference is in the field.
  const referenceHint =
    providerSource !== undefined &&
    providerSource.kind in SECRET_REFERENCE_HINTS &&
    reference === "" &&
    rejectedReference === null
      ? messages(SECRET_REFERENCE_HINTS[providerSource.kind as SupportedSecretProviderKind])
      : undefined;
  const source =
    sources.length === 0 && provider === null ? null : (
      <SecretSourceSelect
        value={provider}
        sources={sources}
        label={label}
        onValueChange={(next) => {
          setRejectedReference(null);
          if (next === null) {
            setPendingProvider(null);
            onValidityChange?.(true);
            if (secret !== undefined) onSecretChange(undefined);
            return;
          }
          onValidityChange?.(next === secret?.provider);
          setPendingProvider(next === secret?.provider ? null : next);
        }}
      />
    );

  const valueField =
    provider === null ? (
      <SecretInput {...input} />
    ) : (
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex min-w-0 items-center gap-1.5">
          <DraftInput
            {...(input.id !== undefined ? { id: input.id } : {})}
            size="sm"
            font="mono"
            className="min-w-0 flex-1"
            value={rejectedReference ?? reference}
            onCommit={(next) => {
              if (next.trim().length === 0) {
                setRejectedReference(null);
                onValidityChange?.(pendingProvider === null && secret !== undefined);
                if (pendingProvider === null && secret !== undefined) onSecretChange(undefined);
                return;
              }
              const decoded = decodeSecretReference({ provider, reference: next });
              if (
                Option.isNone(decoded) ||
                definition?.isReference(decoded.value.reference) === false
              ) {
                setRejectedReference(next);
                onValidityChange?.(false);
                return;
              }
              setRejectedReference(null);
              setPendingProvider(null);
              onValidityChange?.(true);
              onSecretChange(decoded.value);
            }}
            autoComplete="off"
            placeholder={definition?.referencePlaceholder}
            spellCheck={false}
            aria-label={gt`${{ label }} reference`}
            aria-invalid={rejectedReference !== null}
            aria-describedby={
              [
                input["aria-describedby"],
                rejectedReference !== null ? rejectedReferenceErrorId : null,
                referenceHint !== undefined ? referenceHintId : null,
              ]
                .filter(Boolean)
                .join(" ") || undefined
            }
          />
          {environmentId !== undefined &&
          secret !== undefined &&
          pendingProvider === null &&
          rejectedReference === null ? (
            <SecretCheckButton
              environmentId={environmentId}
              secret={secret}
              label={gt`Check ${{ label }}`}
              disabled={input.disabled}
              checking={checkState?.status === "checking"}
              setCheck={setCheck}
            />
          ) : null}
        </div>
        {rejectedReference !== null ? (
          <p id={rejectedReferenceErrorId} role="alert" className="text-2xs text-destructive">
            {definition
              ? invalidSecretReferenceText(definition.invalidReferenceMessage, messages)
              : gt`Enter a valid secret reference.`}
          </p>
        ) : referenceHint !== undefined ? (
          <p id={referenceHintId} className="text-2xs text-pretty text-muted-foreground">
            {referenceHint}
          </p>
        ) : checkState?.status === "resolved" ? (
          <p role="status" className="text-2xs text-success-foreground">
            {gt({ context: "the secret reference exists in the password manager" })`Found`}
          </p>
        ) : checkState?.status === "failed" ? (
          <p role="status" className="text-2xs wrap-anywhere text-destructive">
            {checkState.detail}
          </p>
        ) : null}
      </div>
    );

  if (children !== undefined) return children({ source, value: valueField });
  if (source === null) return valueField;
  return (
    <div className="flex min-w-0 flex-1 items-start gap-1.5">
      {source}
      {valueField}
    </div>
  );
}
