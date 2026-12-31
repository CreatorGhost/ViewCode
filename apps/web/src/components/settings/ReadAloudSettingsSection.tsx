import { resolveEnvironmentMachineKind } from "@t3tools/contracts/server";
import { EnvironmentMachineIcon } from "../EnvironmentMachineIcon";
import { speechLanguageLabel } from "@t3tools/client-runtime/speech-model-search";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { plural, part, T, useGT, useLocale, Var } from "gt-react";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import {
  cancelSpeechSynthesisModelDownload,
  downloadSpeechSynthesisModel,
  getCloudSpeechKeys,
  getSpeechSynthesisModels,
  isSpeechModelBusyError,
  linkSpeechSynthesisModels,
  removeSpeechSynthesisModel,
  speechModelDownloadErrorDetail,
} from "@t3tools/client-runtime/voice-input";
import type { PreparedConnection } from "@t3tools/client-runtime/connection";
import { AuthFilesystemReadScope, AuthSettingsWriteScope } from "@t3tools/contracts/auth";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import {
  CloudSpeechSynthesisProvider,
  READ_ALOUD_LABELS,
  READ_ALOUD_SPEEDS,
  DEFAULT_READ_ALOUD_SETTINGS,
  EMPTY_SPEECH_SYNTHESIS_CATALOG,
  WORD_TIMING_MODEL_ID,
  type ReadAloudSettings,
  type SpeechSynthesisCatalog,
  type SpeechSynthesisModelInstall,
  type SpeechSynthesisProvider,
} from "@t3tools/contracts/readAloud";
import { CLOUD_SPEECH_PROVIDER_NAMES } from "@t3tools/contracts/speech";
import { foldSearchText } from "@t3tools/shared/path";
import {
  getClientSettings,
  useClientSettings,
  useClientSettingsHydrated,
  updateClientSettings,
} from "../../hooks/useSettings";
import { useFormattingLocale } from "~/i18n/I18nProvider";
import { useEnvironments, usePrimaryEnvironmentId } from "../../state/environments";
import { useEnvironmentScope, usePreparedConnection } from "../../state/session";
import { runEnvironmentSpeech } from "../../speech/runEnvironmentSpeech";
import { readAloudController } from "../../speech/readAloud";
import {
  CheckIcon,
  DownloadIcon,
  KeyRoundIcon,
  StarIcon,
  Trash2Icon,
  UnplugIcon,
  Volume2Icon,
  XIcon,
} from "lucide-react";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Switch } from "../ui/switch";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
  SelectGroup,
  SelectGroupLabel,
} from "../ui/select";
import {
  SettingsInertControl,
  SettingsRow,
  SettingsSearchTarget,
  SettingsSection,
  useSettingsControlLock,
} from "./settingsLayout";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { useCloudRead } from "./CloudVoiceConfiguration";
import { CatalogCombobox } from "./CatalogCombobox";
import { ModelCatalogToolbar } from "./ModelCatalogToolbar";
import { orderSpeechLanguages, useSpeechModelSizeFormatter } from "./SpeechModelComparison";
import { preferredSpeechLanguages } from "../../speech/preferredSpeechLanguages";
import { ReadAloudKeyDialog } from "./ReadAloudKeyDialog";
import { SpeechProviderIcon } from "./SpeechProviderIcon";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { DEFAULT_CLIENT_SETTINGS } from "@t3tools/contracts/settings";
import { NATURAL_VOICE_TIER_BYTES, resolveReadAloudVoice } from "~/lib/readAloud.logic";
import { isKokoroSupported } from "~/lib/readAloudKokoro";
import {
  isReadAloudSupported,
  speakReadAloud,
  stopReadAloud,
  useReadAloudStore,
} from "~/lib/readAloudPlayer";
import { useIsClientHostEnvironment } from "../../state/clientHostEnvironment";
import { useReadAloudEnvironmentId } from "~/state/voiceModels";
import { AdvancedSettings } from "./AdvancedSettings";
import { ViewCodeReadAloudRows } from "./ReadAloudSettings";
import { useOptionalSettingsScope } from "./SettingsScopeContext";
import {
  BuiltInModelDownload,
  VoiceTile,
  VoiceTiles,
  VoiceTryIt,
  type VoicePlace,
} from "./VoiceTiles";
import { resolveListenPlace, tileAfterDestinationChoice } from "./voicePlaces.logic";

const TRY_KEY = "settings:voice-try-read-aloud";

function LocalSpeechModel({
  prepared,
  model,
  selected,
  recommended,
  refreshing,
  onSelect,
  selectLock,
  onDownloaded,
  onChanged,
}: {
  prepared: PreparedConnection;
  model: SpeechSynthesisCatalog["models"][number];
  selected: boolean;
  recommended: boolean;
  /** A catalog request is in flight; polling waits for it rather than aborting it. */
  refreshing: boolean;
  onSelect: () => void;
  /** Why this device's model choice can't change in the current settings scope. */
  selectLock: string | undefined;
  onDownloaded: () => void;
  onChanged: () => void;
}) {
  const formatSize = useSpeechModelSizeFormatter();
  const gt = useGT();
  const locale = useLocale();
  const languages = model.languages ?? [];
  const canManage = useEnvironmentScope(prepared.environmentId, AuthSettingsWriteScope);
  const [requesting, setRequesting] = useState(false);
  const [error, setError] = useState("");
  const install = model.install;
  const downloading = install?.state === "downloading" || install?.state === "verifying";
  const removeLabel = install?.linkedFrom
    ? gt`Stop using your ${{ name: model.name }} file; the file stays on disk`
    : gt`Delete ${{ name: model.name }}`;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Poll the environment's download progress while it runs.
  useEffect(() => {
    if ((!downloading && !requesting) || refreshing) return;
    const timer = window.setTimeout(onChanged, 1_000);
    return () => window.clearTimeout(timer);
  }, [downloading, requesting, refreshing, onChanged]);
  if (!install) return null;
  const run = async (action: "download" | "cancel" | "remove") => {
    setRequesting(true);
    setError("");
    try {
      const catalog = await runEnvironmentSpeech(
        action === "download"
          ? downloadSpeechSynthesisModel(prepared, model.id)
          : action === "cancel"
            ? cancelSpeechSynthesisModelDownload(prepared, model.id)
            : removeSpeechSynthesisModel(prepared, model.id),
      );
      // A cancelled download also resolves, with the model still downloadable.
      const installed = catalog.models.find((entry) => entry.id === model.id)?.install?.state;
      if (action === "download" && installed === "installed") onDownloaded();
    } catch (cause) {
      setError(
        isSpeechModelBusyError(cause)
          ? gt`Only one model can be downloaded or changed at a time. Wait for the current one to finish, then try again.`
          : action === "download"
            ? (speechModelDownloadErrorDetail(cause) ??
              gt`Could not download the model. Check the environment’s connection and disk space.`)
            : gt`Could not change the model. Try again.`,
      );
    }
    setRequesting(false);
    onChanged();
  };
  const progress =
    install.downloaded === undefined || install.size === 0
      ? 0
      : Math.min(100, (install.downloaded / install.size) * 100);
  return (
    <div className="px-3 py-3">
      <div className="flex flex-col gap-2.5 @min-[28rem]/voice-models:flex-row @min-[28rem]/voice-models:items-start @min-[28rem]/voice-models:gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-sm font-medium leading-5">{model.name}</span>
            {recommended && (
              <Badge variant="outline">
                <StarIcon className="mr-1 size-3" />
                {gt`Recommended`}
              </Badge>
            )}
          </div>
          {model.description ? (
            <p className="mt-0.5 text-xs leading-normal text-muted-foreground">
              {model.description}
            </p>
          ) : null}
          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground tabular-nums">
            {languages.length > 1 ? (
              <span>
                {gt`${plural({ count: languages.length }, { one: part`${{ count: languages.length }} language`, other: part`${{ count: languages.length }} languages` })}`}
              </span>
            ) : languages[0] ? (
              <span>{speechLanguageLabel(languages[0], locale)}</span>
            ) : null}
            <span>{formatSize(install.size)}</span>
          </div>
          {install.linkedFrom && (
            <p className="mt-0.5 break-all text-2xs text-muted-foreground">
              <T>
                Using your file at <Var>{install.linkedFrom}</Var>
              </T>
            </p>
          )}
          {downloading && (
            <div className="mt-2">
              <div
                role="progressbar"
                aria-label={gt`${{ name: model.name }} download progress`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(progress)}
                className="h-1 overflow-hidden rounded-full bg-muted forced-colors:border"
              >
                <div
                  className="h-full bg-primary transition-[width] duration-200 forced-colors:bg-[Highlight]"
                  style={{ width: `${progress}%` }}
                />
              </div>
              <p className="mt-1 text-2xs text-muted-foreground">
                {install.state === "verifying"
                  ? gt`Verifying download…`
                  : gt`${{ percent: Math.round(progress) }}% downloaded`}
              </p>
            </div>
          )}
          {error && (
            <p role="alert" className="mt-1 text-xs text-destructive">
              {error}
            </p>
          )}
        </div>
        <div className="flex max-w-full shrink-0 flex-wrap items-center gap-1.5">
          {downloading ? (
            <Button
              size="icon-sm"
              variant="outline"
              aria-label={gt`Cancel ${{ name: model.name }} download`}
              disabled={!canManage}
              onClick={() => void run("cancel")}
            >
              <XIcon className="size-3.5" />
            </Button>
          ) : install.state === "downloadable" ? (
            <Button
              size="sm"
              variant="outline"
              disabled={!canManage || requesting}
              onClick={() => void run("download")}
            >
              <DownloadIcon />
              <T>Download</T>
            </Button>
          ) : selected ? (
            <Button size="sm" variant="secondary" disabled>
              <CheckIcon />
              <T>Selected</T>
            </Button>
          ) : selectLock === undefined ? (
            <Button size="sm" variant="outline" onClick={onSelect}>
              <T>Use model</T>
            </Button>
          ) : (
            <SettingsInertControl reason={selectLock}>
              <Button size="sm" variant="outline">
                <T>Use model</T>
              </Button>
            </SettingsInertControl>
          )}
          {install.state === "installed" && (
            <SharedTooltipTrigger
              render={
                <Button
                  size="icon-sm"
                  variant="outline"
                  disabled={!canManage || requesting}
                  aria-label={removeLabel}
                  onClick={() => void run("remove")}
                />
              }
              label={removeLabel}
            >
              {install.linkedFrom ? <UnplugIcon /> : <Trash2Icon />}
            </SharedTooltipTrigger>
          )}
        </div>
      </div>
    </div>
  );
}

/** The environment's model that times spoken words for providers that report none. */
function WordTimingRow({
  prepared,
  install,
  refreshing,
  onChanged,
}: {
  prepared: PreparedConnection;
  install: SpeechSynthesisModelInstall;
  /** A catalog request is in flight; polling waits for it rather than aborting it. */
  refreshing: boolean;
  onChanged: () => void;
}) {
  const formatSize = useSpeechModelSizeFormatter();
  const gt = useGT();
  const canManage = useEnvironmentScope(prepared.environmentId, AuthSettingsWriteScope);
  const [requesting, setRequesting] = useState(false);
  const [error, setError] = useState("");
  const downloading = install.state === "downloading" || install.state === "verifying";
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Poll the environment's download progress while it runs.
  useEffect(() => {
    if ((!downloading && !requesting) || refreshing) return;
    const timer = window.setTimeout(onChanged, 1_000);
    return () => window.clearTimeout(timer);
  }, [downloading, requesting, refreshing, onChanged]);
  const run = async (action: "download" | "cancel" | "remove") => {
    setRequesting(true);
    setError("");
    try {
      await runEnvironmentSpeech(
        action === "download"
          ? downloadSpeechSynthesisModel(prepared, WORD_TIMING_MODEL_ID)
          : action === "cancel"
            ? cancelSpeechSynthesisModelDownload(prepared, WORD_TIMING_MODEL_ID)
            : removeSpeechSynthesisModel(prepared, WORD_TIMING_MODEL_ID),
      );
    } catch (cause) {
      setError(
        isSpeechModelBusyError(cause)
          ? gt`Only one model can be downloaded or changed at a time. Wait for the current one to finish, then try again.`
          : action === "download"
            ? (speechModelDownloadErrorDetail(cause) ??
              gt`Could not download the model. Check the environment’s connection and disk space.`)
            : gt`Could not change the model. Try again.`,
      );
    }
    setRequesting(false);
    onChanged();
  };
  const progress =
    install.downloaded === undefined || install.size === 0
      ? 0
      : Math.min(100, (install.downloaded / install.size) * 100);
  return (
    <SettingsRow
      title={gt`Word timing`}
      description={
        error ? (
          <span role="alert" className="text-destructive">
            {error}
          </span>
        ) : downloading ? (
          install.state === "verifying" ? (
            gt`Verifying download…`
          ) : (
            gt`${{ percent: Math.round(progress) }}% downloaded`
          )
        ) : (
          gt`Follows each spoken word exactly and starts reading right at the word you pick. Without it, the highlight is estimated. The model is for non-commercial use only.`
        )
      }
      control={
        downloading ? (
          <Button
            size="icon-sm"
            variant="outline"
            aria-label={gt`Cancel word timing download`}
            disabled={!canManage}
            onClick={() => void run("cancel")}
          >
            <XIcon className="size-3.5" />
          </Button>
        ) : install.state === "installed" ? (
          <SharedTooltipTrigger
            render={
              <Button
                size="icon-sm"
                variant="outline"
                disabled={!canManage || requesting}
                aria-label={gt`Delete the word timing model`}
                onClick={() => void run("remove")}
              />
            }
            label={gt`Delete the word timing model`}
          >
            <Trash2Icon />
          </SharedTooltipTrigger>
        ) : (
          <Button
            size="sm"
            variant="outline"
            disabled={!canManage || requesting}
            onClick={() => void run("download")}
          >
            <DownloadIcon />
            {gt`Download ${{ size: formatSize(install.size) }}`}
          </Button>
        )
      }
    />
  );
}

/** Links model files already on the environment instead of downloading them. */
function LocalSpeechModelLink({
  prepared,
  onChanged,
}: {
  prepared: PreparedConnection;
  onChanged: () => void;
}) {
  const gt = useGT();
  const canManage = useEnvironmentScope(prepared.environmentId, AuthSettingsWriteScope);
  const canReadFiles = useEnvironmentScope(prepared.environmentId, AuthFilesystemReadScope);
  const [path, setPath] = useState("");
  const [linking, setLinking] = useState(false);
  const [error, setError] = useState("");
  if (!canManage || !canReadFiles) return null;
  return (
    <form
      className="mb-2 flex flex-col items-start gap-2 @min-[28rem]/voice-models:flex-row @min-[28rem]/voice-models:items-center"
      onSubmit={(event) => {
        event.preventDefault();
        setLinking(true);
        setError("");
        void runEnvironmentSpeech(linkSpeechSynthesisModels(prepared, path))
          .then(
            () => setPath(""),
            (cause) =>
              setError(
                isSpeechModelBusyError(cause)
                  ? gt`Only one model can be downloaded or changed at a time. Wait for the current one to finish, then try again.`
                  : (speechModelDownloadErrorDetail(cause) ??
                      gt`No speech model file was found at that path.`),
              ),
          )
          .finally(() => {
            setLinking(false);
            onChanged();
          });
      }}
    >
      <div className="w-full min-w-0 flex-1">
        <Input
          size="compact"
          aria-label={gt`Path to a model file or folder already on this environment`}
          placeholder={gt`Already downloaded elsewhere? Paste the model file or folder path`}
          dir="ltr"
          value={path}
          onChange={(event) => setPath(event.target.value)}
        />
        {error && (
          <p role="alert" className="mt-1 text-xs text-destructive">
            {error}
          </p>
        )}
      </div>
      <Button type="submit" size="sm" variant="outline" disabled={linking || !path.trim()}>
        <T>Use existing</T>
      </Button>
    </form>
  );
}

type LocalModelSort = "recommended" | "size";
type LocalModelEntry = SpeechSynthesisCatalog["models"][number];

/** Read aloud's local models, browsed like transcription models: by name, language, and size. */
function LocalSpeechModelBrowser({
  prepared,
  models,
  selectedModel,
  refreshing,
  onSelect,
  onChanged,
}: {
  prepared: PreparedConnection;
  models: ReadonlyArray<LocalModelEntry>;
  selectedModel: string;
  refreshing: boolean;
  onSelect: (id: string) => void;
  onChanged: () => void;
}) {
  const gt = useGT();
  const locale = useLocale();
  const { reason: selectLock } = useSettingsControlLock({ devicePreference: true });
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<LocalModelSort>("recommended");
  const [downloadedOnly, setDownloadedOnly] = useState(false);
  const [selection, setSelection] = useState<string[] | null>(null);
  const [preferred] = useState(preferredSpeechLanguages);
  const spoken = [...new Set(models.flatMap((entry) => entry.languages ?? []))];
  const defaultLanguage = preferred.find((code) => spoken.includes(code));
  const selectedLanguages = selection ?? (defaultLanguage ? [defaultLanguage] : []);
  const query = foldSearchText(search.trim());
  const order = (entry: LocalModelEntry) =>
    entry.id === selectedModel
      ? 0
      : entry.install?.state === "installed"
        ? 1
        : entry.install?.state === "downloading" || entry.install?.state === "verifying"
          ? 2
          : 3;
  const shown = models
    .filter(
      (entry) =>
        selectedLanguages.every((code) => entry.languages?.includes(code) ?? true) &&
        (!downloadedOnly || entry.install?.state === "installed") &&
        (!query || foldSearchText(`${entry.name} ${entry.description ?? ""}`).includes(query)),
    )
    .toSorted((left, right) =>
      sort === "size"
        ? (left.install?.size ?? 0) - (right.install?.size ?? 0)
        : order(left) - order(right) ||
          Number(right.recommended === true) - Number(left.recommended === true),
    );
  const selected = models.find((entry) => entry.id === selectedModel);
  const rendered = selected && !shown.includes(selected) ? [selected, ...shown] : shown;
  const sortLabels: Record<LocalModelSort, string> = {
    recommended: gt`Recommended`,
    size: gt`Smallest`,
  };
  return (
    <SettingsRow
      title={gt`Models`}
      description={gt`Downloaded once to the selected environment, which reads replies without the text leaving it.`}
      className="@container/voice-models"
    >
      <ModelCatalogToolbar
        searchLabel={gt`Search speech models`}
        search={search}
        onSearch={setSearch}
        languages={orderSpeechLanguages(spoken, preferred, locale)}
        selectedLanguages={selectedLanguages}
        onSelectLanguages={setSelection}
        sort={sort}
        sortLabels={sortLabels}
        onSort={setSort}
        downloadedOnly={downloadedOnly}
        onDownloadedOnly={setDownloadedOnly}
      />
      <div
        className="mt-2 mb-2 max-h-96 divide-y divide-border/60 overflow-y-auto rounded-lg border border-border/60"
        role="region"
        aria-label={gt`Read-aloud models`}
        tabIndex={0}
      >
        {shown.length === 0 && (
          <p className="px-3 py-3 text-sm text-muted-foreground">
            <T>No models match.</T>
          </p>
        )}
        {rendered.map((entry) => (
          <LocalSpeechModel
            key={`${prepared.environmentId}:${entry.id}`}
            prepared={prepared}
            model={entry}
            selected={entry.id === selectedModel}
            recommended={entry.recommended === true}
            refreshing={refreshing}
            onSelect={() => onSelect(entry.id)}
            selectLock={selectLock}
            onDownloaded={() => {
              // Settings may have moved on while the model downloaded.
              const current = getClientSettings().readAloud;
              if (
                selectLock === undefined &&
                current.provider === "local" &&
                current.environmentId === prepared.environmentId
              )
                void updateClientSettings({
                  readAloud: { ...current, model: entry.id, voice: "" },
                });
            }}
            onChanged={onChanged}
          />
        ))}
      </div>
      <LocalSpeechModelLink prepared={prepared} onChanged={onChanged} />
    </SettingsRow>
  );
}

/** The device's read-aloud choice, which a project or checkout scope can't change. */
function DeviceSelectionLock({ children }: { children: ReactNode }) {
  const { reason } = useSettingsControlLock({ devicePreference: true });
  if (reason === undefined) return children;
  return <SettingsInertControl reason={reason}>{children}</SettingsInertControl>;
}

export function ReadAloudSettingsSection() {
  const gt = useGT();
  const speedFormat = new Intl.NumberFormat(useFormattingLocale());
  const settings = useClientSettings((value) => value.readAloud);
  const { environments } = useEnvironments();

  const prepared = Option.getOrNull(usePreparedConnection(settings.environmentId));
  const [catalogVersion, setCatalogVersion] = useState(0);
  // A hosted provider is confirmed in its key dialog before read aloud switches to it.
  const [pendingCloud, setPendingCloud] = useState<{
    readonly provider: CloudSpeechSynthesisProvider;
    readonly environmentId: EnvironmentId;
  } | null>(null);
  const catalogKey = JSON.stringify([settings.environmentId, settings.provider]);
  const [catalogState, setCatalogState] = useState<{
    key: string;
    version: number;
    catalog: SpeechSynthesisCatalog;
    failed: boolean;
  }>({ key: "", version: -1, catalog: EMPTY_SPEECH_SYNTHESIS_CATALOG, failed: false });
  const catalog =
    catalogState.key === catalogKey ? catalogState.catalog : EMPTY_SPEECH_SYNTHESIS_CATALOG;
  const error =
    catalogState.key === catalogKey && catalogState.version === catalogVersion
      ? catalogState.failed
        ? gt`Could not load speech models. Check the selected environment and provider configuration.`
        : catalog.error || ""
      : "";
  const model = settings.model || catalog.defaultModel;
  const localModels =
    settings.provider === "local" ? catalog.models.filter((entry) => entry.install) : [];
  const refreshCatalog = () => setCatalogVersion((value) => value + 1);
  const [systemVoices, setSystemVoices] = useState<SpeechSynthesisVoice[]>([]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- The preview belongs to this page, so closing settings stops it.
  useEffect(
    () => () => {
      if (readAloudController.getSnapshot().id === "read-aloud-preview") readAloudController.stop();
    },
    [],
  );
  const state = useSyncExternalStore(
    readAloudController.subscribe,
    readAloudController.getSnapshot,
  );
  const remote = settings.provider !== "off" && settings.provider !== "system";
  const change = (patch: Partial<ReadAloudSettings>) => {
    readAloudController.stop();
    void updateClientSettings({ readAloud: { ...settings, ...patch } });
  };
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- The browser loads its installed voices asynchronously.
  useEffect(() => {
    if (!("speechSynthesis" in window)) return;
    const refresh = () => setSystemVoices(speechSynthesis.getVoices());
    refresh();
    speechSynthesis.addEventListener("voiceschanged", refresh);
    return () => speechSynthesis.removeEventListener("voiceschanged", refresh);
  }, []);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Fetch speech model and voice choices from the selected environment.
  useEffect(() => {
    if (!remote || !prepared) return;
    const abort = new AbortController();
    void runEnvironmentSpeech(
      getSpeechSynthesisModels(prepared, settings.provider as SpeechSynthesisProvider),
      { signal: abort.signal },
    ).then(
      (result) => {
        if (!abort.signal.aborted)
          setCatalogState({
            key: catalogKey,
            version: catalogVersion,
            catalog: result,
            failed: false,
          });
      },
      () => {
        if (!abort.signal.aborted)
          setCatalogState({
            key: catalogKey,
            version: catalogVersion,
            catalog: EMPTY_SPEECH_SYNTHESIS_CATALOG,
            failed: true,
          });
      },
    );
    return () => abort.abort();
  }, [prepared, remote, settings.provider, catalogKey, catalogVersion]);
  const modelEntry = catalog.models.find((entry) => entry.id === model);
  const voices =
    settings.provider === "system"
      ? systemVoices.map((voice) => ({ id: voice.voiceURI, name: voice.name }))
      : (modelEntry?.voices ?? []).map((voice) => ({
          id: voice,
          name: modelEntry?.voiceNames?.[voice] ?? voice,
        }));
  const source = remote ? `${settings.provider}:${settings.environmentId}` : settings.provider;
  const cloudProvider =
    remote && settings.provider !== "local"
      ? (settings.provider as CloudSpeechSynthesisProvider)
      : null;
  const [keys, refreshKeys] = useCloudRead(cloudProvider ? prepared : null, getCloudSpeechKeys);
  const keyMissing =
    cloudProvider !== null &&
    AsyncResult.isSuccess(keys) &&
    !keys.waiting &&
    keys.value?.[cloudProvider] === false;
  const pendingEnvironment = environments.find(
    (entry) => entry.environmentId === pendingCloud?.environmentId,
  );
  const selectedEnvironment = environments.find(
    (entry) => entry.environmentId === settings.environmentId,
  );
  const { reason: lock } = useSettingsControlLock({ devicePreference: true });
  const hydrated = useClientSettingsHydrated();
  const settingsScope = useOptionalSettingsScope();
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const primaryIsHost = useIsClientHostEnvironment(primaryEnvironmentId);
  // ViewCode's own reader: the speaker button on a reply, which always reads on this computer.
  const builtInEnvironmentId = useReadAloudEnvironmentId();
  const builtInSaved = useClientSettings((value) => value.readAloudVoice);
  const builtInRate = useClientSettings((value) => value.readAloudRate);
  const builtInVoice = resolveReadAloudVoice(builtInSaved);
  const builtInSupported = isReadAloudSupported();
  const builtInPlaying = useReadAloudStore((store) => store.playingKey === TRY_KEY);
  const remoteEnvironments = environments.filter(
    (entry) => !primaryIsHost || entry.environmentId !== primaryEnvironmentId,
  );
  const place = resolveListenPlace(
    settings.provider,
    primaryIsHost && settings.environmentId === primaryEnvironmentId,
  );
  const [picking, setPicking] = useState<VoicePlace | null>(null);
  const shownPlace = picking ?? place;
  const remoteEnvironment =
    (place === "remote" ? selectedEnvironment : undefined) ?? remoteEnvironments[0];
  const cloudEnvironment =
    (cloudProvider ? selectedEnvironment : undefined) ??
    environments.find((entry) => entry.environmentId === primaryEnvironmentId) ??
    environments[0];
  const chooseRemote = (environmentId: EnvironmentId) => {
    setPicking(null);
    change({ provider: "local", environmentId, model: "", voice: "" });
  };
  const previewing = state.id === "read-aloud-preview" && state.status !== "error";
  const sample = gt`This is ViewCode. Your agent’s response is ready to read aloud.`;
  const moreOpen =
    settings.provider === "system" ||
    settings.provider === "local" ||
    settings.model !== "" ||
    settings.voice !== "" ||
    settings.speed !== DEFAULT_READ_ALOUD_SETTINGS.speed ||
    settings.skipCodeBlocks !== DEFAULT_READ_ALOUD_SETTINGS.skipCodeBlocks ||
    builtInSaved !== DEFAULT_CLIENT_SETTINGS.readAloudVoice ||
    builtInRate !== DEFAULT_CLIENT_SETTINGS.readAloudRate;
  return (
    <SettingsSection
      id="read-aloud-section"
      title={gt`It talks`}
      description={gt`Hear replies read aloud.`}
    >
      <SettingsSearchTarget id="read-aloud">
        <VoiceTiles label={gt`Where replies are read aloud`}>
          <VoiceTile
            place="computer"
            title={gt`On this computer`}
            line={gt`Private. Works offline.`}
            pressed={shownPlace === "computer"}
            lock={lock ?? (builtInSupported ? undefined : gt`Not available here.`)}
            onPress={() => {
              setPicking(null);
              if (place !== "computer")
                change({ provider: "off", environmentId: null, model: "", voice: "" });
            }}
            footer={
              shownPlace === "computer" &&
              builtInVoice.engine === "kokoro" &&
              isKokoroSupported() ? (
                <BuiltInModelDownload
                  environmentId={builtInEnvironmentId}
                  model={builtInVoice.tier}
                  name={gt`natural voice`}
                  fallbackBytes={NATURAL_VOICE_TIER_BYTES[builtInVoice.tier]}
                  pick={(models) => models.tiers.find((entry) => entry.tier === builtInVoice.tier)}
                />
              ) : null
            }
          />
          <VoiceTile
            place="online"
            title={gt`Online service`}
            line={gt`Needs an account.`}
            pressed={shownPlace === "online"}
            lock={lock ?? (cloudEnvironment ? undefined : gt`Not available here.`)}
            onPress={() => setPicking("online")}
          />
          {remoteEnvironment || place === "remote" ? (
            <VoiceTile
              place="remote"
              title={
                remoteEnvironment
                  ? gt`On ${{ computer: remoteEnvironment.label }}`
                  : gt`On another computer`
              }
              line={gt`Text goes there.`}
              pressed={shownPlace === "remote"}
              lock={lock}
              onPress={() => {
                if (remoteEnvironment) chooseRemote(remoteEnvironment.environmentId);
              }}
            />
          ) : null}
        </VoiceTiles>
      </SettingsSearchTarget>
      {shownPlace === "online" && cloudEnvironment ? (
        <SettingsRow
          title={gt({ context: "online text-to-speech company" })`Service`}
          devicePreference
          description={
            keyMissing && cloudProvider ? (
              <span className="text-destructive">
                {gt`No ${{ company: CLOUD_SPEECH_PROVIDER_NAMES[cloudProvider] }} API key yet. Select ${{ service: READ_ALOUD_LABELS[cloudProvider] }} to add one.`}
              </span>
            ) : undefined
          }
          control={
            <div className="flex flex-wrap items-center gap-1.5">
              {CloudSpeechSynthesisProvider.literals.map((provider) => {
                const chosen =
                  settings.provider === provider &&
                  settings.environmentId === cloudEnvironment.environmentId;
                return (
                  <Button
                    key={provider}
                    type="button"
                    size="sm"
                    variant={chosen ? "secondary" : "outline"}
                    aria-pressed={chosen}
                    onClick={() =>
                      setPendingCloud({ provider, environmentId: cloudEnvironment.environmentId })
                    }
                  >
                    <SpeechProviderIcon provider={provider} />
                    {READ_ALOUD_LABELS[provider]}
                  </Button>
                );
              })}
            </div>
          }
        />
      ) : null}
      {shownPlace === "remote" && remoteEnvironments.length > 1 ? (
        <SettingsRow
          title={gt`Computer`}
          devicePreference
          control={
            <Select
              value={remoteEnvironment?.environmentId ?? ""}
              onValueChange={(value) => {
                const chosen = remoteEnvironments.find((entry) => entry.environmentId === value);
                if (chosen) chooseRemote(chosen.environmentId);
              }}
            >
              <SelectTrigger size="sm" aria-label={gt`Computer that reads aloud`}>
                <SelectValue>{remoteEnvironment?.label}</SelectValue>
              </SelectTrigger>
              <SelectPopup align="end" alignItemWithTrigger={false}>
                {remoteEnvironments.map((entry) => (
                  <SelectItem key={entry.environmentId} value={entry.environmentId}>
                    {entry.label}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          }
        />
      ) : null}
      {pendingCloud && pendingEnvironment && (
        <ReadAloudKeyDialog
          key={`${pendingCloud.environmentId}:${pendingCloud.provider}`}
          environment={pendingEnvironment}
          provider={pendingCloud.provider}
          active={
            settings.provider === pendingCloud.provider &&
            settings.environmentId === pendingCloud.environmentId
          }
          onEnable={() =>
            change({
              provider: pendingCloud.provider,
              environmentId: pendingCloud.environmentId,
              model: "",
              voice: "",
            })
          }
          close={() => {
            setPendingCloud(null);
            refreshCatalog();
            refreshKeys();
          }}
        />
      )}

      {place !== "computer" ? (
        <VoiceTryIt
          label={gt`Try it`}
          activeLabel={gt({ context: "stop speaking" })`Stop`}
          active={previewing}
          icon={<Volume2Icon />}
          onPress={() =>
            previewing
              ? readAloudController.stop()
              : void readAloudController.start("read-aloud-preview", sample, settings)
          }
        >
          {state.id === "read-aloud-preview" && state.error ? (
            <p role="alert" className="text-xs text-destructive">
              {state.error}
            </p>
          ) : null}
        </VoiceTryIt>
      ) : builtInSupported ? (
        <VoiceTryIt
          label={gt`Try it`}
          activeLabel={gt({ context: "stop speaking" })`Stop`}
          active={builtInPlaying}
          icon={<Volume2Icon />}
          onPress={() =>
            builtInPlaying ? stopReadAloud() : speakReadAloud(TRY_KEY, sample, getClientSettings())
          }
        />
      ) : null}
      <AdvancedSettings
        key={hydrated ? "ready" : "loading"}
        targetIds={[
          "read-aloud-engine",
          "read-aloud-voice",
          "read-aloud-speed",
          "read-aloud-speak-mode",
        ]}
        defaultOpen={moreOpen}
        label={{
          text: gt({ context: "more settings" })`More`,
          ariaLabel: gt`More read aloud settings`,
        }}
      >
        <SettingsRow
          title={gt`Speech provider`}
          description={
            keyMissing && cloudProvider ? (
              <span className="text-destructive">
                {selectedEnvironment
                  ? gt`${{ environment: selectedEnvironment.label }} has no ${{ company: CLOUD_SPEECH_PROVIDER_NAMES[cloudProvider] }} API key. Add one with the key button.`
                  : gt`This environment has no ${{ company: CLOUD_SPEECH_PROVIDER_NAMES[cloudProvider] }} API key. Add one with the key button.`}
              </span>
            ) : remote && error ? (
              <span className="text-destructive">{error}</span>
            ) : (
              gt`Read completed replies with the play button beside Copy. Hosted providers receive the response text through the selected environment; a local model runs on it.`
            )
          }
          control={
            <div className="flex min-w-0 items-center gap-1.5">
              <DeviceSelectionLock>
                <Select
                  value={source}
                  onValueChange={(value) => {
                    if (!value) return;
                    // The tiles follow this choice, not one pressed earlier.
                    setPicking(
                      tileAfterDestinationChoice(
                        value !== "off" && value !== "system" && !value.startsWith("local:"),
                      ),
                    );
                    if (value === "off" || value === "system")
                      change({ provider: value, environmentId: null, model: "", voice: "" });
                    else {
                      const [provider, ...rest] = value.split(":");
                      const environment = environments.find(
                        (entry) => entry.environmentId === rest.join(":"),
                      );
                      if (!environment) return;
                      if (provider === "local")
                        change({
                          provider: "local",
                          environmentId: environment.environmentId,
                          model: "",
                          voice: "",
                        });
                      else
                        setPendingCloud({
                          provider: provider as CloudSpeechSynthesisProvider,
                          environmentId: environment.environmentId,
                        });
                    }
                  }}
                >
                  <SelectTrigger
                    size="sm"
                    aria-label={gt`Read-aloud provider`}
                    className="w-auto min-w-0 max-w-72"
                  >
                    <SelectValue>
                      <span className="flex min-w-0 items-center gap-2">
                        {settings.provider === "local" ? (
                          <EnvironmentMachineIcon
                            aria-hidden
                            kind={resolveEnvironmentMachineKind(
                              selectedEnvironment?.serverConfig ?? null,
                            )}
                            className="size-4"
                          />
                        ) : (
                          <SpeechProviderIcon provider={settings.provider} />
                        )}
                        <span className="truncate">
                          {settings.provider === "local" ? (
                            (selectedEnvironment?.label ?? gt`Chosen environment (unavailable)`)
                          ) : remote ? (
                            // The environment is muted, as in the transcription picker.
                            <T>
                              <Var>{READ_ALOUD_LABELS[settings.provider]}</Var>{" "}
                              <span className="text-muted-foreground">
                                via{" "}
                                <Var>
                                  {selectedEnvironment?.label ?? gt`unavailable environment`}
                                </Var>
                              </span>
                            </T>
                          ) : settings.provider === "system" ? (
                            gt`System voices`
                          ) : (
                            gt({ context: "read aloud disabled" })`Off`
                          )}
                        </span>
                      </span>
                    </SelectValue>
                  </SelectTrigger>
                  <SelectPopup align="end" alignItemWithTrigger={false}>
                    <SelectItem value="off">
                      <span className="flex items-center gap-2">
                        <SpeechProviderIcon provider="off" />
                        {gt({ context: "read aloud disabled" })`Off`}
                      </span>
                    </SelectItem>
                    <SelectGroup>
                      <SelectGroupLabel>
                        <T>On this device</T>
                      </SelectGroupLabel>
                      <SelectItem value="system">
                        <span className="flex items-center gap-2">
                          <SpeechProviderIcon provider="system" />
                          {gt`System voices`}
                        </span>
                      </SelectItem>
                    </SelectGroup>
                    {environments.length > 0 && (
                      <SelectGroup>
                        <SelectGroupLabel>
                          <T>On an environment</T>
                        </SelectGroupLabel>
                        {environments.map((environment) => (
                          <SelectItem
                            key={environment.environmentId}
                            value={`local:${environment.environmentId}`}
                          >
                            <span className="flex items-center gap-2">
                              <EnvironmentMachineIcon
                                aria-hidden
                                kind={resolveEnvironmentMachineKind(environment.serverConfig)}
                                className="size-4"
                              />
                              {environment.label}
                            </span>
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    )}
                    {environments.map((environment) => (
                      <SelectGroup key={environment.environmentId}>
                        <SelectGroupLabel>
                          <T>
                            Cloud via <Var>{environment.label}</Var>
                          </T>
                        </SelectGroupLabel>
                        {CloudSpeechSynthesisProvider.literals.map((provider) => (
                          <SelectItem
                            key={provider}
                            value={`${provider}:${environment.environmentId}`}
                            aria-label={gt`${{ provider: READ_ALOUD_LABELS[provider] }} via ${{ environment: environment.label }}`}
                          >
                            <span className="flex items-center gap-2">
                              <SpeechProviderIcon provider={provider} />
                              {READ_ALOUD_LABELS[provider]}
                            </span>
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    ))}
                    {remote && !selectedEnvironment && (
                      <SelectItem value={source}>{gt`Chosen environment (unavailable)`}</SelectItem>
                    )}
                  </SelectPopup>
                </Select>
              </DeviceSelectionLock>
              {cloudProvider && selectedEnvironment && (
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <Button
                        size="icon-sm"
                        type="button"
                        variant="ghost"
                        aria-label={gt`Manage read-aloud key`}
                        onClick={() =>
                          setPendingCloud({
                            provider: cloudProvider,
                            environmentId: selectedEnvironment.environmentId,
                          })
                        }
                      >
                        <KeyRoundIcon aria-hidden className="size-4" />
                      </Button>
                    }
                  />
                  <TooltipPopup>
                    <T>Manage key</T>
                  </TooltipPopup>
                </Tooltip>
              )}
            </div>
          }
        />

        {settings.provider === "off" ? null : (
          <>
            {prepared && localModels.length > 0 && (
              <LocalSpeechModelBrowser
                prepared={prepared}
                models={localModels}
                selectedModel={model}
                refreshing={catalogState.version !== catalogVersion}
                onSelect={(id) => change({ model: id, voice: "" })}
                onChanged={refreshCatalog}
              />
            )}
            {cloudProvider && catalog.supportsModelSelection && catalog.models.length > 0 && (
              <SettingsRow
                title={gt({ context: "text-to-speech model setting" })`Model`}
                devicePreference
                description={gt`The ${{ company: CLOUD_SPEECH_PROVIDER_NAMES[cloudProvider] }} model that reads replies aloud.`}
                control={
                  <div className="w-64 max-w-full">
                    <CatalogCombobox
                      items={catalog.models}
                      value={model}
                      onChange={(next) => {
                        if (next && next !== model) change({ model: next, voice: "" });
                      }}
                      label={gt`Read-aloud model`}
                      placeholder={gt`Search speech models`}
                      empty={<T>No speech model matches.</T>}
                    />
                  </div>
                }
              />
            )}
            {(settings.provider === "system" ||
              (catalog.supportsVoiceSelection && catalog.models.length > 0)) && (
              <SettingsRow
                title={gt({ context: "the speaker voice used to read text aloud" })`Voice`}
                devicePreference
                description={gt`An empty value uses the provider’s default voice.`}
                control={
                  <div className="w-64 max-w-full">
                    {voices.length ? (
                      <CatalogCombobox
                        items={[
                          { id: "", name: gt({ context: "default voice" })`Default` },
                          ...voices,
                        ]}
                        value={settings.voice}
                        onChange={(voice) => {
                          if (voice !== settings.voice) change({ voice });
                        }}
                        label={gt`Read-aloud voice`}
                        placeholder={gt`Search voices`}
                        empty={<T>No voice matches.</T>}
                        showIds={false}
                      />
                    ) : (
                      <Input
                        aria-label={gt`Read-aloud voice`}
                        placeholder={gt`Default voice`}
                        value={settings.voice}
                        onChange={(event) => change({ voice: event.target.value })}
                      />
                    )}
                  </div>
                }
              />
            )}
            <SettingsRow
              title={gt`Speed`}
              devicePreference
              description={gt`Playback speed.`}
              control={
                <Select
                  value={String(settings.speed)}
                  onValueChange={(value) => {
                    if (value) change({ speed: Number(value) });
                  }}
                >
                  <SelectTrigger size="sm" aria-label={gt`Read-aloud speed`}>
                    <SelectValue>{speedFormat.format(settings.speed)}×</SelectValue>
                  </SelectTrigger>
                  <SelectPopup>
                    {READ_ALOUD_SPEEDS.map((speed) => (
                      <SelectItem key={speed} value={String(speed)}>
                        {speedFormat.format(speed)}×
                      </SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
              }
            />
            {prepared && catalog.wordTimingModel && (
              <WordTimingRow
                prepared={prepared}
                install={catalog.wordTimingModel}
                refreshing={catalogState.version !== catalogVersion}
                onChanged={refreshCatalog}
              />
            )}
            <SettingsRow
              title={gt`Skip code blocks`}
              devicePreference
              description={gt`Read the prose and inline identifiers without narrating fenced code blocks.`}
              control={
                <Switch
                  aria-label={gt`Skip code blocks when reading`}
                  checked={settings.skipCodeBlocks}
                  onCheckedChange={(skipCodeBlocks) => change({ skipCodeBlocks })}
                />
              }
            />
            <SettingsRow
              title={gt({ context: "noun, a sample of the voice" })`Preview`}
              description={
                state.id === "read-aloud-preview" && state.error
                  ? state.error
                  : gt`Play a short sample using the selected speech provider.`
              }
              control={
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    state.id === "read-aloud-preview" && state.status !== "error"
                      ? readAloudController.stop()
                      : void readAloudController.start(
                          "read-aloud-preview",
                          gt`This is ViewCode. Your agent’s response is ready to read aloud.`,
                          settings,
                        )
                  }
                >
                  {state.id === "read-aloud-preview" && state.status !== "error"
                    ? gt`Stop preview`
                    : gt`Play preview`}
                </Button>
              }
            />
          </>
        )}

        {settingsScope !== null && builtInSupported ? (
          <div role="group" aria-label={gt`Speaker button on replies`}>
            <h3 className="px-3 pt-4 pb-1 text-xs font-semibold text-muted-foreground sm:px-4">
              {gt`Speaker button on replies`}
            </h3>
            <div className="*:not-first:border-t *:not-first:border-border/50">
              <ViewCodeReadAloudRows />
            </div>
          </div>
        ) : null}
      </AdvancedSettings>
    </SettingsSection>
  );
}
