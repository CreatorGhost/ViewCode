import {
  type EnvironmentId,
  MessageId,
  type ThreadId,
  type TurnId,
} from "@t3tools/contracts/baseSchemas";
import type {
  ChatAttachment,
  ChatFileAttachment,
  ChatImageAttachment,
} from "@t3tools/contracts/chatAttachment";
import type { OrchestrationMessageContext } from "@t3tools/contracts/composerContext";
import * as Haptics from "expo-haptics";
import { KeyboardAwareLegendList } from "@legendapp/list/keyboard";
import { type LegendListRef, useViewabilityAmount } from "@legendapp/list/react-native";
import { encodeComposerContextFragment } from "@t3tools/shared/composerContextClipboard";
import { parseThreadLinkHref } from "@t3tools/shared/threadLinks";
import {
  collectComposerContextReferences,
  parseComposerContextHref,
  replaceComposerContextReferences,
} from "@t3tools/shared/composerContextReferences";
import {
  type CodexArtifactTemplate,
  codexArtifactTemplatePresentationLabel,
} from "@t3tools/client-runtime/codex-artifact-templates";
import { resolveAssetUrl } from "@t3tools/client-runtime/state/assets";
import { formatAttachmentSize } from "@t3tools/client-runtime/state/attachments";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import {
  classifyMarkdownImageSource,
  markdownImageSourceFragment,
} from "@t3tools/client-runtime/markdown-images";
import { resolveViewedImageAsset } from "@t3tools/client-runtime/viewcode-work-log/presentation";
import {
  renderCodexFileCitationsAsMarkdown,
  splitCodexArtifactTemplateMarkdown,
} from "@t3tools/client-runtime/codex-markdown-directives";
import { CHAT_LIST_ANCHOR_OFFSET, resolveChatListAnchoredEndSpace } from "@t3tools/shared/chatList";
import { imageMimeType } from "@t3tools/shared/image";
import { videoMimeType } from "@t3tools/shared/video";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import {
  type ReactNode,
  type RefObject,
  createContext,
  memo,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  Alert,
  type ColorValue,
  Image,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text as NativeText,
  View,
  useWindowDimensions,
} from "react-native";
import Animated from "react-native-reanimated";
import { FadeIn, FadeOut, ReduceMotion, type SharedValue } from "react-native-reanimated";
import {
  normalizeNativeMarkdownUrl,
  resolveMarkdownInlineCodePresentation,
  resolveMarkdownLinkIcon,
  resolveMarkdownLinkPresentation,
} from "@t3tools/mobile-markdown-text/links";
import { htmlRenderFrameHeight } from "@t3tools/shared/htmlRender";
import * as Option from "effect/Option";
import { KeyboardStickyView } from "react-native-keyboard-controller";
import { isMarkdownFileLinkLabel } from "@t3tools/client-runtime/markdown-links";
import { type MarkdownNode, getTextContent } from "react-native-nitro-markdown/headless";
import { HeaderHeightContext } from "@react-navigation/elements";
import {
  type CustomRenderers,
  Markdown,
  type NodeStyleOverrides,
  type PartialMarkdownTheme,
} from "react-native-nitro-markdown";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { faviconUrlForOrigin } from "@t3tools/shared/favicon";
import { markdownFileIconSource } from "@t3tools/mobile-markdown-text/file-icons";
import { markdownLinkIconSource } from "@t3tools/mobile-markdown-text/link-icons";
import {
  linkPastedSecretReferences,
  secretRequestPrivacyNote,
} from "@t3tools/client-runtime/secret-request";
import { blankCodexQuestionFences } from "@t3tools/shared/codexQuestionBlocks";
import { findLatestTurnChangingFile } from "@t3tools/client-runtime/state/thread-checkpoints";
import { renderAssistantCitationsAsText } from "../../lib/assistantCitationText";
import { ReadAloudButton, readAloudKey } from "../speech/ReadAloudButton";
import {
  WorktreeSetupCard,
  type WorktreeSetupCardProps,
  WorktreeWorkingHeader,
} from "./worktree-setup-card";
import { ComposerContextSheet } from "../../components/ComposerContextSheet";
import { writeComposerContextClipboard } from "../../lib/composerContextClipboard";
import { type AppSymbolName, SymbolView } from "../../components/AppSymbol";
import { FilePreviewModal, type FilePreviewSource } from "../../components/ui/FilePreviewModal";
import { isPdfFile } from "../../lib/filePreview";
import { flattenThemeColor } from "../../lib/mobileTheme";
import { PresentationSource } from "../../components/NativePresentation";
import { useUniwindTheme } from "../../lib/useUniwindTheme";
import { scopedThreadKey } from "../../lib/scopedEntities";
import { copyTextWithHaptic } from "../../lib/copyTextWithHaptic";
import { downloadAndShareAttachment } from "../../lib/attachmentDownload";
import { hasWideMarkdownBlock } from "../../lib/wideMarkdownBlocks";
import {
  type MarkdownFileContextMenu,
  type MarkdownImageRenderer,
  type NativeMarkdownTextStyle,
  type SelectableMarkdownSkill,
  SelectableMarkdownText,
  hasNativeSelectableMarkdownText,
} from "../../native/SelectableMarkdownText";
import { AppText as Text } from "../../components/AppText";
import { VideoPreviewModal, type VideoPreviewSource } from "../../components/ui/VideoPreviewModal";
import { resolveMarkdownMediaPreview } from "../../lib/markdownMedia";
import {
  type MediaVideoPreviewSource,
  attachmentVideoPreviewSource,
  mediaVideoPreviewUri,
  mediaVideoThumbnailKey,
} from "../../lib/videoPreviewSource";
import { CopyTextButton } from "../../components/CopyTextButton";
import { parseReviewCommentMessageSegments } from "../review/reviewCommentSelection";
import {
  ReviewCommentCard,
  type ReviewCommentColors,
  useReviewCommentColors,
} from "../review/ReviewCommentCard";
import { cn } from "../../lib/cn";
import {
  type LayoutVariant,
  deriveCenteredContentHorizontalPadding,
  deriveThreadFeedInitialContentInset,
  deriveThreadWorkLogSizing,
} from "../../lib/viewcodeLayout";
import {
  resolveMarkdownFontSizes,
  resolveNativeMarkdownTypography,
} from "../../lib/appearancePreferences";
import { useAppearancePreferences } from "../settings/appearance/AppearancePreferencesProvider";
import { PierreEntryIcon } from "../../components/PierreEntryIcon";
import {
  type ThreadFeedEntry,
  type ThreadFeedLatestTurn,
  deriveThreadFeedPresentation,
  deriveUnsettledTurnId,
  forkDividerLabel,
  isDividerActivityGroup,
} from "../../lib/threadActivity";
import type { ForkActivityPayload } from "@t3tools/client-runtime/viewcodeThread";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { useThreadShell } from "../../state/entities";
import { AssistantForkButton } from "./AssistantForkButton";
import type { ThreadContentPresentation } from "./threadContentPresentation";
import {
  type ThreadFeedLiveFollowEvent,
  type ThreadWorkGroupScrollPosition,
  resolveThreadFeedLiveFollow,
} from "./thread-feed-live-follow";
import {
  THREAD_DISCLOSURE_TRANSITION_MS,
  ThreadAgentSpawnCard,
  ThreadDisclosureChevron,
  ThreadReasoningRow,
  ThreadThinkingRow,
  ThreadWorkGroupToggle,
  ThreadWorkLog,
  WORK_GROUP_TOGGLE_HEIGHT,
  collapsedWorkLogHeight,
} from "./thread-work-log";
import { openThreadFromThread } from "./openThreadFromThread";
import { ThreadSubagentGroup } from "./thread-subagent-group";
import { type PendingThreadFeedEntry, appendPendingThreadMessages } from "./pending-thread-feed";
import type { QueuedThreadMessage } from "../../state/thread-outbox-model";
import { ThreadHtmlRender, htmlRenderRowHeight } from "./HtmlRenderWebView";
import {
  assetEnvironment,
  useAssetUrl,
  useAssetUrlState,
  useRefreshAssetUrl,
} from "../../state/assets";
import { useAtomQueryRunner } from "../../state/use-atom-query-runner";
import { usePreparedConnection } from "../../state/session";
import { useLiveThreadLinkLabels } from "./useLiveThreadLinkLabels";
import { useEnvironmentPresentation } from "../../state/presentation";
import { useThreadSelection } from "../../state/use-thread-selection";
import { composerDocumentAttachmentRecord } from "../../lib/composerContext";
import {
  basename,
  fileRoutePathSegments,
  isAbsolutePath,
  resolveWorkspaceRelativeFilePath,
} from "../files/filePath";
import { type FileChipAction, fileChipMenu, resolveFileChipTarget } from "./fileChipMenu";
import { useFileChipShare } from "./useFileChipShare";
import {
  MarkdownImageAvailableWidthContext,
  ThreadMarkdownImage,
  ThreadMarkdownImageUnavailable,
  ThreadMarkdownImageView,
} from "./ThreadMarkdownImage";
import {
  AgentChatterHeaderRow,
  IncomingAgentMessageCard,
  OutgoingAgentMessageCard,
} from "./AgentMessageCard";
import {
  type AgentChatterHeaderEntry,
  findLastUserMessageIndex,
  groupAgentChatter,
  isAgentMessageEntry,
  readAgentEnvelope,
} from "./agentChatter";
import { IOS_NAV_BAR_HEIGHT } from "../../lib/layoutMetrics";
import { tryOpenExternalUrl } from "../../lib/openExternalUrl";
import { VideoAttachmentTile } from "../../components/VideoAttachmentTile";
import { MediaVideoPlayer } from "../../components/MediaVideoPlayer";
import type { ReviewDiffTheme } from "../review/shikiReviewHighlighter";
import { type PullRequestFeedEntry, insertPullRequestFeedEntries } from "./pull-request-feed";
import { ThreadPullRequestFeedCard } from "./ThreadPullRequestFeedCard";
import { useThreadFeedPullRequests } from "./useThreadPullRequestFlow";
import { ReviewFindingsFeedCard } from "../review/findings/ReviewFindingsFeedCard";
import { FeedbackRequestCard } from "./FeedbackRequestCard";
import { HandoffRequestCard } from "./HandoffRequestCard";
import { LinkRequestCard } from "./LinkRequestCard";
import { ProposedPlanCard } from "./ProposedPlanCard";
import { SecretRequestCard } from "./SecretRequestCard";
import { useMarkdownCodeHighlight } from "./markdownCodeHighlightState";
import { appAtomRegistry } from "../../state/atom-registry";
import { environmentThreadDetails } from "../../state/threads";
import { getReviewSectionIdForCheckpoint } from "../review/reviewModel";
import { setReviewSelectedSectionIdForThread } from "../review/reviewState";

/**
 * What the list renders: the presented feed with agent chatter folded behind headers, and the
 * thread's pull request cards where it got each one.
 */
type RenderedFeedEntry = PendingThreadFeedEntry | AgentChatterHeaderEntry | PullRequestFeedEntry;

/** `ml-7` gutter plus the `px-3` padding of the expanded reasoning container. */
const REASONING_CONTENT_INSET = 52;

const WIDE_MARKDOWN_BLOCK_OPTIONS = {
  // Native iOS blockquotes and adjacent selectable text are separate layout
  // chunks. Giving their shrink-to-fit bubble a definite width keeps both
  // chunks measured against the width at which UIKit draws them.
  includeBlockquotes: Platform.OS === "ios",
  includeOrderedLists: Platform.OS === "android",
} as const;

const MESSAGE_TIME_FORMATTER = new Intl.DateTimeFormat(undefined, {
  hour: "numeric",
  minute: "2-digit",
});
function formatMessageTime(input: string): string {
  const timestamp = Date.parse(input);
  if (Number.isNaN(timestamp)) {
    return "";
  }
  return MESSAGE_TIME_FORMATTER.format(timestamp);
}

// Fixed heights mirror renderFeedEntry's classNames and are only used while
// text fits at the current font settings. Larger accessibility text is measured.
const TURN_FOLD_HEIGHT = 42; // min-h-11 (38.5) + mb-1 (3.5), with the mobile 14px rem
// Tailwind spacing on the mobile 14px rem: px-3.5 on the user bubble, px-1 on
// assistant rows. Images size their frame from these before their own layout.
const USER_BUBBLE_HORIZONTAL_PADDING = 3.5 * 3.5;
const ASSISTANT_ROW_HORIZONTAL_PADDING = 3.5;
// Let neighboring rows move out of the new rows' space before showing their text.
const THREAD_FEED_DISCLOSURE_ENTER_TRANSITION = FadeIn.delay(
  THREAD_DISCLOSURE_TRANSITION_MS,
).duration(140);

// Entering animations must only play for rows born just now — LegendList
// remounts rows when they scroll back into view, and replaying an entrance for
// old content would be its own kind of jank.
const FRESH_ENTRY_WINDOW_MS = 3_000;
function isFreshTimestamp(input: string): boolean {
  const timestamp = Date.parse(input);
  return Number.isFinite(timestamp) && Date.now() - timestamp < FRESH_ENTRY_WINDOW_MS;
}

export interface ThreadFeedProps {
  readonly worktreeSetup?: WorktreeSetupCardProps | null;
  readonly setupWorkingStartedAt?: string | null;
  readonly queuedMessages: ReadonlyArray<QueuedThreadMessage>;
  readonly dispatchingMessageId: MessageId | null;
  /** User messages the agent may never have received, by id. */
  readonly undeliveredMessages?: ReadonlyMap<string, string> | undefined;
  readonly onEditPendingMessage: (message: QueuedThreadMessage) => void;
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly workspaceRoot?: string | null;
  readonly feed: ReadonlyArray<ThreadFeedEntry>;
  readonly contentPresentation: ThreadContentPresentation;
  readonly agentLabel: string;
  readonly latestTurn: ThreadFeedLatestTurn | null;
  readonly activeWorkStartedAt: string | null;
  readonly listRef: RefObject<LegendListRef | null>;
  readonly freeze: SharedValue<boolean>;
  readonly anchorMessageId: MessageId | null;
  readonly submittedMessageId: MessageId | null;
  readonly contentInsetEndAdjustment: SharedValue<number>;
  readonly contentTopInset?: number;
  readonly contentBottomInset?: number;
  readonly contentMaxWidth?: number;
  readonly layoutVariant?: LayoutVariant;
  readonly usesAutomaticContentInsets?: boolean;
  readonly onHeaderMaterialVisibilityChange?: (visible: boolean) => void;
  readonly onEndFollowEnabledChange?: (enabled: boolean) => void;
  /**
   * Distance from the feed's bottom edge to the "Your last message" chip. The
   * screen supplies it so the chip clears the floating scroll/status controls.
   */
  readonly lastMessageChipBottomInset?: number;
  /** Whether the chip rides the keyboard; the screen passes the composer's own flag. */
  readonly lastMessageChipFollowsKeyboard?: boolean;
  readonly skills?: ReadonlyArray<SelectableMarkdownSkill>;
  readonly onUseArtifactTemplate?: (template: CodexArtifactTemplate) => void;
  /** Non-null when older turns exist beyond the loaded window. */
  readonly loadEarlier?: {
    readonly loading: boolean;
    readonly onLoadEarlier: () => void;
  } | null;
}

/**
 * Older turns come from the server, so while the environment is disconnected the
 * button says why it cannot load instead of being a dead tap.
 */
function LoadEarlierTurnsButton(props: {
  readonly environmentId: EnvironmentId;
  readonly loading: boolean;
  readonly onLoadEarlier: () => void;
}) {
  const connected =
    useEnvironmentPresentation(props.environmentId).presentation?.connection.phase === "connected";
  return (
    <Pressable
      accessibilityRole="button"
      onPress={props.onLoadEarlier}
      disabled={props.loading || !connected}
      className="min-h-11 items-center justify-center py-2"
    >
      <Text className="text-xs text-foreground-secondary">
        {!connected
          ? "Connect to load earlier turns"
          : props.loading
            ? "Loading earlier turns…"
            : "Load earlier turns"}
      </Text>
    </Pressable>
  );
}

function MessageAttachmentImage(props: {
  readonly environmentId: EnvironmentId;
  readonly attachmentId: string;
  readonly name: string;
  readonly mimeType: string;
  readonly className: string;
  readonly onPressPreview: (source: FilePreviewSource) => void;
}) {
  const sourceIdentifier = useId();
  const resource = useMemo(
    () => ({
      _tag: "attachment" as const,
      attachmentId: props.attachmentId,
      fileName: props.name,
      mimeType: props.mimeType,
    }),
    [props.attachmentId, props.name, props.mimeType],
  );
  const uri = useAssetUrl(props.environmentId, resource);
  const refreshAssetUrl = useRefreshAssetUrl(props.environmentId, resource);
  const retriedImage = useRef(false);

  if (uri === null) {
    return (
      <View className={`${props.className} items-center justify-center`}>
        <ActivityIndicator />
      </View>
    );
  }

  return (
    <PresentationSource identifier={sourceIdentifier}>
      <Pressable
        accessibilityRole="imagebutton"
        accessibilityLabel={`Open ${props.name}`}
        onPress={() =>
          // The viewer mints its own URL from the resource so the image survives a refresh.
          props.onPressPreview({
            kind: "image",
            environmentId: props.environmentId,
            resource,
            name: props.name,
            sourceIdentifier,
            actionsSource: {
              name: props.name,
              mimeType: props.mimeType,
              environmentId: props.environmentId,
              resource,
            },
          })
        }
      >
        <Image
          source={{ uri }}
          className={props.className}
          resizeMode="cover"
          onLoad={() => {
            retriedImage.current = false;
          }}
          onError={() => {
            if (retriedImage.current) return;
            retriedImage.current = true;
            void refreshAssetUrl();
          }}
        />
      </Pressable>
    </PresentationSource>
  );
}

// The attachment union has an open member (`type: string` for attachment
// types from newer servers), so literal comparisons do not narrow it. Split
// with guards and render unknown types as inert rows, never crash.
function isImageAttachment(attachment: ChatAttachment): attachment is ChatImageAttachment {
  // Messages sent before pictures were typed by content carry `file`; they are still
  // pictures, and reading them as such is what lets them keep their thumbnail.
  return attachment.type === "image" || imageMimeType(attachment) !== null;
}

function isFileAttachment(attachment: ChatAttachment): attachment is ChatFileAttachment {
  return attachment.type === "file";
}

function MessageAttachmentFile(props: {
  readonly environmentId: EnvironmentId;
  readonly attachment: ChatFileAttachment;
  readonly onPressPreview: (source: FilePreviewSource) => void;
  readonly onPressVideo: (attachment: ChatFileAttachment, sourceIdentifier: string) => void;
}) {
  const sourceIdentifier = useId();
  const navigation = useNavigation();
  const { selectedThread } = useThreadSelection();
  const createAssetUrl = useAtomQueryRunner(assetEnvironment.createUrl, {
    refresh: true,
    reportFailure: false,
  });
  const preparedConnection = usePreparedConnection(props.environmentId);
  const { attachment } = props;
  const videoType = videoMimeType(attachment);
  const isPdf = isPdfFile(attachment);
  const fileTypeLabel = isPdf
    ? "PDF"
    : (attachment.name.match(/\.([a-z0-9]{1,8})$/i)?.[1]?.toUpperCase() ?? "File");
  const sizeLabel = formatAttachmentSize(attachment.sizeBytes, undefined, undefined);
  const thumbnailUrl = useAssetUrl(
    props.environmentId,
    videoType === null
      ? null
      : {
          _tag: "attachment",
          attachmentId: attachment.id,
          fileName: attachment.name,
          mimeType: videoType,
        },
  );
  const httpBaseUrl = Option.isSome(preparedConnection)
    ? preparedConnection.value.httpBaseUrl
    : null;
  const openingRef = useRef<AbortController | null>(null);
  const [opening, setOpening] = useState(false);

  useFocusEffect(
    useCallback(() => {
      setOpening(false);
      return () => {
        openingRef.current?.abort();
        openingRef.current = null;
      };
    }, [props.environmentId, attachment.id, httpBaseUrl]),
  );

  const shareFile = (sourceIdentifier?: string) => {
    if (httpBaseUrl === null || openingRef.current) return;
    const controller = new AbortController();
    openingRef.current = controller;
    setOpening(true);
    void (async () => {
      try {
        const result = await createAssetUrl({
          environmentId: props.environmentId,
          input: {
            resource: {
              _tag: "attachment",
              attachmentId: attachment.id,
              fileName: attachment.name,
              mimeType: attachment.mimeType,
            },
          },
        });
        if (controller.signal.aborted) return;
        if (result._tag === "Failure") {
          throw squashAtomCommandFailure(result);
        }
        const url = resolveAssetUrl(httpBaseUrl, result.value.relativeUrl);
        if (url === null) {
          throw new Error("The attachment could not be opened.");
        }
        await downloadAndShareAttachment({
          url,
          attachment,
          signal: controller.signal,
          sourceIdentifier,
        });
      } catch (error) {
        if (!controller.signal.aborted) {
          Alert.alert(
            "Could not open attachment",
            error instanceof Error ? error.message : "The attachment is unavailable.",
          );
        }
      } finally {
        if (openingRef.current === controller) {
          openingRef.current = null;
          setOpening(false);
        }
      }
    })();
  };

  if (videoType !== null) {
    const sourceIdentifier = `attachment:${props.environmentId}:${attachment.id}`;
    return (
      <VideoAttachmentTile
        name={attachment.name}
        sourceIdentifier={sourceIdentifier}
        thumbnailSource={thumbnailUrl}
        actionsSource={
          attachmentVideoPreviewSource(props.environmentId, attachment, sourceIdentifier)
            .actionsSource
        }
        disabled={opening || httpBaseUrl === null}
        onPress={(sourceIdentifier) => props.onPressVideo(attachment, sourceIdentifier)}
        className="my-1 rounded-2xl"
        style={{ width: 224, maxWidth: "100%", aspectRatio: 16 / 9 }}
      />
    );
  }

  return (
    <>
      <PresentationSource
        identifier={sourceIdentifier}
        className="my-1"
        style={{ width: 280, maxWidth: "100%" }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Open ${attachment.name}`}
          accessibilityValue={{ text: `${fileTypeLabel}, ${sizeLabel}` }}
          accessibilityState={{ disabled: opening || httpBaseUrl === null, busy: opening }}
          disabled={opening || httpBaseUrl === null}
          className="min-w-0 flex-row items-center gap-3 rounded-xl border border-border bg-card p-3 active:bg-subtle"
          onLongPress={() => shareFile(sourceIdentifier)}
          onPress={() =>
            isPdf
              ? props.onPressPreview({
                  kind: "pdf",
                  name: attachment.name,
                  environmentId: props.environmentId,
                  resource: {
                    _tag: "attachment",
                    attachmentId: attachment.id,
                    fileName: attachment.name,
                    mimeType: "application/pdf",
                  },
                  sourceIdentifier,
                })
              : navigation.navigate("ThreadAttachment", {
                  environmentId: String(props.environmentId),
                  ...(selectedThread ? { threadId: String(selectedThread.id) } : {}),
                  attachmentId: attachment.id,
                  name: attachment.name,
                  mimeType: attachment.mimeType,
                  sizeBytes: String(attachment.sizeBytes),
                })
          }
        >
          <View className="h-12 w-10 shrink-0 items-center justify-center rounded-lg bg-subtle">
            {opening ? (
              <ActivityIndicator size="small" />
            ) : (
              <PierreEntryIcon path={attachment.name} kind="file" size={26} />
            )}
          </View>
          <View className="min-w-0 flex-1 gap-1">
            <Text className="font-t3-medium text-sm text-foreground" numberOfLines={2}>
              {attachment.name}
            </Text>
            <Text className="text-xs text-foreground-muted" numberOfLines={1}>
              {fileTypeLabel} · {sizeLabel}
            </Text>
          </View>
          <SymbolView
            name="chevron.right"
            size={12}
            tintColorClassName="accent-foreground-muted"
            type="monochrome"
          />
        </Pressable>
      </PresentationSource>
    </>
  );
}

/**
 * An attachment type this build does not know (newer server). Rendered as an
 * inert row: the name is still useful, but there is nothing to open.
 */
function MessageAttachmentUnknown(props: { readonly name: string }) {
  return (
    <View className="flex-row items-center gap-2 py-1">
      <PierreEntryIcon path={props.name} kind="file" size={16} />
      <Text className="min-w-0 flex-1 text-sm text-foreground" numberOfLines={1}>
        {props.name}
      </Text>
    </View>
  );
}

// Agent rows are one line tall, so they must not share a size estimate with user bubbles.
function getFeedItemType(entry: RenderedFeedEntry): string {
  if (entry.type === "turn-item-card") return `turn-item-card:${entry.card.item.type}`;
  if (entry.type !== "message") return entry.type;
  return isAgentMessageEntry(entry) ? "agent-message:in" : `message:${entry.message.role}`;
}

const LAST_MESSAGE_CHIP_ENTERING = FadeIn.duration(180).reduceMotion(ReduceMotion.System);
const LAST_MESSAGE_CHIP_EXITING = FadeOut.duration(120).reduceMotion(ReduceMotion.System);

const ThreadMediaVisibleContext = createContext(false);
// LegendList only computes hook visibility when the list has a viewability config.
const THREAD_MEDIA_VIEWABILITY_CONFIG = { itemVisiblePercentThreshold: 0 };

function ThreadMediaVisibility(props: { readonly children: ReactNode }) {
  const [visible, setVisible] = useState(false);
  useViewabilityAmount<ThreadFeedEntry>(
    useCallback((token) => setVisible(token.sizeVisible > 0), []),
  );
  return <ThreadMediaVisibleContext value={visible}>{props.children}</ThreadMediaVisibleContext>;
}

function ThreadMarkdownVideo(props: { readonly source: MediaVideoPreviewSource }) {
  const { source } = props;
  const visible = useContext(ThreadMediaVisibleContext);
  const thumbnailKey = mediaVideoThumbnailKey(source);
  const asset = useAssetUrlState(
    "environmentId" in source ? source.environmentId : null,
    "resource" in source ? source.resource : null,
  );
  const refreshAssetUrl = useRefreshAssetUrl(
    "environmentId" in source ? source.environmentId : null,
    "resource" in source ? source.resource : null,
  );
  const uri = mediaVideoPreviewUri(source, asset._tag === "Success" ? asset.url : null);
  return (
    <MediaVideoPlayer
      key={thumbnailKey}
      uri={uri}
      resolvePlaybackUri={
        "resource" in source
          ? async () => mediaVideoPreviewUri(source, await refreshAssetUrl())
          : undefined
      }
      name={source.name}
      thumbnailKey={thumbnailKey}
      thumbnailVisible={visible}
      unavailable={"resource" in source && asset._tag === "Failure"}
      actionsSource={source.actionsSource}
    />
  );
}

const MARKDOWN_MONO_FONT = Platform.select({
  ios: "ui-monospace",
  android: "monospace",
  default: "monospace",
});

interface MarkdownStyleSets {
  readonly user: MarkdownStyleSet;
  readonly assistant: MarkdownStyleSet;
  /** Thinking traces: muted and one step smaller so they read as asides. */
  readonly reasoning: MarkdownStyleSet;
}

interface MarkdownStyleSet {
  readonly theme: PartialMarkdownTheme;
  readonly styles: NodeStyleOverrides;
  readonly renderers: CustomRenderers;
  readonly nativeTextStyle: NativeMarkdownTextStyle;
}

const failedMarkdownFaviconHosts = new Set<string>();
const MarkdownLinkLabelContext = createContext<"file" | "other" | null>(null);
const markdownLinkStyles = StyleSheet.create({
  inlineIcon: {
    width: 14,
    height: 14,
    marginHorizontal: 3,
    transform: [{ translateY: 2 }],
    flexShrink: 0,
  },
  favicon: {
    borderRadius: 3,
  },
});

const MarkdownExternalLink = memo(function MarkdownExternalLink(props: {
  readonly children: ReactNode;
  readonly color: string;
  readonly host: string;
  readonly href: string;
  readonly onPress: (href: string) => void;
}) {
  const [failedHost, setFailedHost] = useState<string | null>(null);
  const linkIcon = resolveMarkdownLinkIcon(props.host);
  const faviconUrl = linkIcon ? null : faviconUrlForOrigin(`https://${props.host}`);

  return (
    <NativeText
      className="font-sans"
      onPress={() => props.onPress(props.href)}
      style={{
        color: props.color,
        textDecorationLine: "none",
      }}
    >
      {linkIcon ? (
        <Image
          source={markdownLinkIconSource(linkIcon)}
          style={markdownLinkStyles.inlineIcon}
          tintColor={props.color}
        />
      ) : faviconUrl !== null &&
        failedHost !== props.host &&
        !failedMarkdownFaviconHosts.has(props.host) ? (
        <Image
          source={{
            uri: faviconUrl,
          }}
          style={[markdownLinkStyles.inlineIcon, markdownLinkStyles.favicon]}
          onError={() => {
            failedMarkdownFaviconHosts.add(props.host);
            setFailedHost(props.host);
          }}
        />
      ) : (
        <NativeText style={{ color: props.color }}>{" ◉ "}</NativeText>
      )}
      {props.children}
    </NativeText>
  );
});

function MarkdownInlineCode(props: {
  readonly content: string;
  readonly textColor: string;
  readonly codeColor: string;
  readonly fontSize: number;
  readonly lineHeight: number;
  readonly onLinkPress: (href: string) => void;
}) {
  const insideLink = useContext(MarkdownLinkLabelContext);
  const presentation = insideLink ? null : resolveMarkdownInlineCodePresentation(props.content);
  return (
    <NativeText
      className={presentation ? "font-t3-bold" : "font-mono"}
      onPress={presentation ? () => props.onLinkPress(presentation.href) : undefined}
      style={{
        color: presentation ? props.textColor : props.codeColor,
        fontSize: props.fontSize,
        lineHeight: props.lineHeight,
      }}
    >
      {presentation ? (
        <Image
          source={markdownFileIconSource(presentation.icon)}
          style={markdownLinkStyles.inlineIcon}
        />
      ) : null}
      {presentation?.label ?? props.content}
    </NativeText>
  );
}

function MarkdownImage(props: {
  readonly node: MarkdownNode;
  readonly renderImage: MarkdownImageRenderer;
}) {
  const insideLink = useContext(MarkdownLinkLabelContext);
  if (insideLink === "file")
    return <NativeText>{props.node.alt ?? props.node.title ?? ""}</NativeText>;
  return props.node.href
    ? props.renderImage({
        href: props.node.href,
        alt: props.node.alt ?? null,
        title: props.node.title ?? null,
      })
    : null;
}

const ARTIFACT_TEMPLATE_SYMBOL_BY_KIND: Record<
  CodexArtifactTemplate["artifactKind"],
  AppSymbolName
> = {
  document: "doc.text",
  presentation: "chart.bar.xaxis",
  spreadsheet: "chart.bar.xaxis",
  site: "safari",
  "google-docs": "doc.text",
  "google-slides": "chart.bar.xaxis",
  "google-sheets": "chart.bar.xaxis",
  image: "camera",
  email: "text.bubble",
  slack: "text.bubble",
};

function ArtifactTemplateCard(props: {
  readonly template: CodexArtifactTemplate;
  readonly onUse?: ((template: CodexArtifactTemplate) => void) | undefined;
}) {
  return (
    <View className="my-2 min-w-0 flex-row items-center gap-3 rounded-2xl border border-border bg-card px-3 py-3">
      <View className="relative h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-subtle">
        <SymbolView
          name={ARTIFACT_TEMPLATE_SYMBOL_BY_KIND[props.template.artifactKind]}
          size={20}
          tintColorClassName="accent-foreground-muted"
          type="monochrome"
        />
        <View className="absolute -right-1 -bottom-1 h-4 w-4 items-center justify-center rounded-full bg-fuchsia-500">
          <SymbolView
            name={{ ios: "sparkles", android: "auto_awesome" }}
            size={9}
            tintColor="white"
            type="monochrome"
          />
        </View>
      </View>
      <View className="min-w-0 flex-1">
        <Text className="font-t3-bold text-sm text-foreground" numberOfLines={1}>
          {props.template.displayName}
        </Text>
        <Text className="text-xs text-foreground-muted">
          {codexArtifactTemplatePresentationLabel(props.template.artifactKind)}
        </Text>
      </View>
      {props.onUse ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Use ${props.template.displayName} template`}
          className="min-h-9 justify-center rounded-lg border border-border bg-subtle px-3 active:opacity-65"
          onPress={() => props.onUse?.(props.template)}
        >
          <Text className="font-t3-bold text-xs text-foreground">Use template</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Tap opens a link; long-press on a native file chip shows its menu. Built once per feed. */
interface MarkdownLinkHandlers {
  readonly onLinkPress: (href: string) => void;
  readonly fileContextMenu: (href: string) => MarkdownFileContextMenu | undefined;
  readonly onFileContextMenuAction: (href: string, actionId: string) => void;
}

const AssistantMarkdownContent = memo(function AssistantMarkdownContent(props: {
  readonly markdown: string;
  readonly environmentId: EnvironmentId;
  readonly markdownStyles: MarkdownStyleSet;
  readonly linkHandlers: MarkdownLinkHandlers;
  readonly onUseArtifactTemplate?: ((template: CodexArtifactTemplate) => void) | undefined;
  readonly renderImage: MarkdownImageRenderer;
  readonly skills?: ReadonlyArray<SelectableMarkdownSkill> | undefined;
}) {
  const markdown = useLiveThreadLinkLabels(props.markdown, props.environmentId);
  const segments = useMemo(() => splitCodexArtifactTemplateMarkdown(markdown), [markdown]);

  return segments.map((segment) => {
    if (segment.kind === "artifact-template") {
      return (
        <ArtifactTemplateCard
          key={`artifact-template:${segment.sourceOffset}`}
          template={segment.template}
          onUse={props.onUseArtifactTemplate}
        />
      );
    }
    if (segment.markdown.trim().length === 0) return null;

    const markdown = renderCodexFileCitationsAsMarkdown(segment.markdown);
    return hasNativeSelectableMarkdownText() ? (
      <SelectableMarkdownText
        key={`markdown:${segment.sourceOffset}`}
        markdown={markdown}
        skills={props.skills}
        textStyle={props.markdownStyles.nativeTextStyle}
        {...props.linkHandlers}
        renderImage={props.renderImage}
      />
    ) : (
      <Markdown
        key={`markdown:${segment.sourceOffset}`}
        options={{ gfm: true }}
        renderers={props.markdownStyles.renderers}
        styles={props.markdownStyles.styles}
        theme={props.markdownStyles.theme}
      >
        {markdown}
      </Markdown>
    );
  });
});

function MarkdownCodeBlock(props: {
  readonly backgroundColor: string;
  readonly borderColor: string;
  readonly content: string;
  readonly copyTintColor: ColorValue;
  readonly headerTextColor: string;
  readonly fontSize: number;
  readonly highlightCode: boolean;
  readonly language?: string | null;
  readonly lineHeight: number;
  readonly textColor: string;
  readonly theme: ReviewDiffTheme;
}) {
  const content = props.content.replace(/\n$/, "");
  const languageLabel = props.language?.trim() || "text";
  const highlighted = useMarkdownCodeHighlight({
    code: content,
    enabled: props.highlightCode && Boolean(props.language?.trim()),
    language: props.language,
    theme: props.theme,
  });
  let tokenOffset = 0;

  return (
    <View
      className="my-3 min-w-0 max-w-full self-stretch overflow-hidden rounded-lg border"
      style={{ backgroundColor: props.backgroundColor, borderColor: props.borderColor }}
    >
      <View
        className="flex-row items-center justify-between gap-2 border-b py-1 pr-1.5 pl-3.5"
        style={{ borderBottomColor: props.borderColor }}
      >
        <NativeText
          className="flex-1 font-mono uppercase opacity-70"
          numberOfLines={1}
          style={{
            color: props.headerTextColor,
            fontSize: props.fontSize,
            ...(Platform.OS === "android" ? { includeFontPadding: false } : null),
          }}
        >
          {languageLabel}
        </NativeText>
        <CopyTextButton
          accessibilityLabel="Copy code"
          text={content}
          tintColor={props.copyTintColor}
          buttonSize={32}
          iconSize={16}
        />
      </View>
      <ScrollView
        horizontal
        bounces={false}
        nestedScrollEnabled={Platform.OS === "android"}
        showsHorizontalScrollIndicator={false}
        contentContainerClassName="px-3.5 py-3"
      >
        <NativeText
          selectable
          selectionColorClassName={Platform.OS === "android" ? "accent-focus/32" : undefined}
          className="font-mono"
          style={{
            color: props.textColor,
            fontSize: props.fontSize,
            lineHeight: props.lineHeight,
            ...(Platform.OS === "android" ? { includeFontPadding: false } : null),
          }}
        >
          {highlighted
            ? highlighted.map((line, lineIndex) => {
                const lineStartOffset = tokenOffset;
                const lineText = line.map((token) => token.content).join("");
                const renderedLine = (
                  <NativeText key={`line:${lineStartOffset}:${lineText}`}>
                    {line.map((token) => {
                      const startOffset = tokenOffset;
                      tokenOffset += token.content.length;
                      const fontStyle =
                        token.fontStyle !== null && (token.fontStyle & 1) === 1
                          ? ("italic" as const)
                          : ("normal" as const);
                      const fontWeight =
                        token.fontStyle !== null && (token.fontStyle & 2) === 2
                          ? ("700" as const)
                          : ("400" as const);

                      return (
                        <NativeText
                          key={`${startOffset}:${token.content}:${token.color ?? ""}:${
                            token.fontStyle ?? ""
                          }`}
                          style={{
                            color: token.color ?? props.textColor,
                            fontStyle,
                            fontWeight,
                          }}
                        >
                          {token.content}
                        </NativeText>
                      );
                    })}
                    {lineIndex + 1 < highlighted.length ? "\n" : ""}
                  </NativeText>
                );
                if (lineIndex + 1 < highlighted.length) {
                  tokenOffset += 1;
                }
                return renderedLine;
              })
            : content}
        </NativeText>
      </ScrollView>
    </View>
  );
}

function useMarkdownStyles(
  onLinkPress: (href: string) => void,
  renderImage: MarkdownImageRenderer,
): MarkdownStyleSets {
  const { appearance, themeAppearance, fontFamilies } = useAppearancePreferences();
  const markdownFontSizes = useMemo(
    () => resolveMarkdownFontSizes(appearance.baseFontSize),
    [appearance.baseFontSize],
  );
  const nativeMarkdownTypography = useMemo(
    () => resolveNativeMarkdownTypography(appearance.baseFontSize),
    [appearance.baseFontSize],
  );
  const themeMode = themeAppearance;
  const theme = useUniwindTheme();
  const markdownBodyColor = theme["--color-md-body"];
  const markdownStrongColor = theme["--color-md-strong"];
  const markdownLinkColor = theme["--color-md-link"];
  const markdownBlockquoteBg = theme["--color-md-blockquote-bg"];
  const markdownBlockquoteBorder = theme["--color-md-blockquote-border"];
  const markdownCodeBg = theme["--color-md-code-bg"];
  const markdownCodeText = theme["--color-md-code-text"];
  const markdownInlineCodeText = theme["--color-foreground-secondary"];
  const markdownHrColor = theme["--color-md-hr"];
  const markdownMutedColor = theme["--color-foreground-muted"];
  // Native chip drawing parses opaque hex only, and this role is translucent.
  const contextChipBorderColor = flattenThemeColor(
    theme["--color-border"],
    theme["--color-user-bubble"],
  );
  const markdownUserBodyColor = theme["--color-user-bubble-foreground"];
  const markdownUserCodeBg = theme["--color-md-user-code-bg"];
  const markdownUserCodeText = theme["--color-md-user-code-text"];
  const markdownUserInlineCodeText = theme["--color-user-bubble-foreground-muted"];
  const markdownUserFenceBg = theme["--color-md-user-fence-bg"];
  const markdownUserFenceText = theme["--color-md-user-fence-text"];
  const iconSubtleColor = theme["--color-icon-subtle"];
  const inlineSkillForeground = theme["--color-inline-skill-foreground"];
  const userBubbleSkillForeground = theme["--color-user-bubble-skill-foreground"];
  const userBubbleForegroundMuted = theme["--color-user-bubble-foreground-muted"];
  const regularFontFamily = fontFamilies.regular;
  const boldFontFamily = fontFamilies.bold;

  return useMemo(() => {
    const baseTheme: PartialMarkdownTheme = {
      colors: {
        text: markdownBodyColor,
        heading: markdownStrongColor,
        link: markdownLinkColor,
        blockquote: markdownBlockquoteBorder,
        border: markdownHrColor,
        surface: "transparent",
        surfaceLight: markdownBlockquoteBg,
        accent: markdownLinkColor,
        tableBorder: markdownHrColor,
        tableHeader: markdownBlockquoteBg,
        tableHeaderText: markdownStrongColor,
        tableRowOdd: "transparent",
        tableRowEven: "transparent",
      },
      spacing: {
        xs: 4,
        s: 4,
        m: 8,
        l: 8,
        xl: 16,
      },
      fontSizes: {
        s: markdownFontSizes.s,
        m: markdownFontSizes.m,
        h1: markdownFontSizes.h1,
        h2: markdownFontSizes.h2,
        h3: markdownFontSizes.h3,
        h4: markdownFontSizes.h4,
        h5: markdownFontSizes.h5,
        h6: markdownFontSizes.h6,
      },
      fontFamilies: {
        regular: regularFontFamily,
        heading: boldFontFamily,
        mono: MARKDOWN_MONO_FONT,
      },
      headingWeight: "700",
      borderRadius: {
        s: 4,
        m: 8,
        l: 12,
      },
      showCodeLanguage: false,
    };

    const baseStyles: NodeStyleOverrides = {
      document: { flexShrink: 1 },
      paragraph: { marginTop: 0, marginBottom: 10 },
      list: { marginTop: 4, marginBottom: 8 },
      list_item: { marginTop: 0, marginBottom: 4 },
      task_list_item: { marginTop: 0, marginBottom: 4 },
      text: { lineHeight: markdownFontSizes.bodyLineHeight },
      bold: {
        fontWeight: "700",
        color: markdownStrongColor,
        fontFamily: boldFontFamily,
      },
      italic: { fontStyle: "italic" },
      link: {
        color: markdownLinkColor,
        textDecorationLine: "underline" as const,
      },
      blockquote: {
        borderLeftWidth: 2,
        borderLeftColor: markdownBlockquoteBorder,
        paddingLeft: 11,
        paddingVertical: 2,
        marginLeft: 0,
        marginVertical: 10,
      },
      heading: {
        fontFamily: boldFontFamily,
        color: markdownStrongColor,
        marginTop: 18,
        marginBottom: 8,
      },
      horizontal_rule: {
        backgroundColor: markdownHrColor,
        height: 1,
        marginVertical: 12,
      },
    };

    const createMarkdownRenderers = (
      inlineTextColor: string,
      inlineCodeTextColor: string,
      blockBackgroundColor: string,
      blockTextColor: string,
      copyTintColor: ColorValue,
      preserveSoftBreaks: boolean,
      highlightCode: boolean,
    ): CustomRenderers => ({
      link: ({ children, node, href = "" }) => {
        const presentation = resolveMarkdownLinkPresentation(href);
        if (presentation.kind === "file") {
          return (
            <MarkdownLinkLabelContext.Provider value="file">
              <NativeText onPress={() => onLinkPress(href)} style={{ color: inlineTextColor }}>
                {!isMarkdownFileLinkLabel(getTextContent(node), href) && <>{children} </>}
                <NativeText
                  className="font-t3-bold"
                  onPress={() => onLinkPress(href)}
                  style={{ color: inlineTextColor }}
                >
                  <Image
                    source={markdownFileIconSource(presentation.icon)}
                    style={markdownLinkStyles.inlineIcon}
                  />
                  {presentation.label}
                </NativeText>
              </NativeText>
            </MarkdownLinkLabelContext.Provider>
          );
        }
        if (presentation.kind === "external") {
          return (
            <MarkdownLinkLabelContext.Provider value="other">
              <MarkdownExternalLink
                href={presentation.href}
                host={presentation.host}
                color={markdownLinkColor}
                onPress={onLinkPress}
              >
                {children}
              </MarkdownExternalLink>
            </MarkdownLinkLabelContext.Provider>
          );
        }
        const linkHref = presentation.href;
        return (
          <MarkdownLinkLabelContext.Provider value="other">
            <NativeText
              className="underline"
              onPress={linkHref ? () => onLinkPress(linkHref) : undefined}
              style={{ color: markdownLinkColor }}
            >
              {children}
            </NativeText>
          </MarkdownLinkLabelContext.Provider>
        );
      },
      list: ({ node, Renderer, ordered = false, start = 1 }) => (
        <View className="mt-0.5 mb-2">
          {node.children?.map((child, index) => {
            const childKey = `${child.type}:${child.beg ?? "unknown"}:${child.end ?? "unknown"}`;
            if (child.type === "task_list_item") {
              return (
                <Renderer key={childKey} node={child} depth={1} inListItem parentIsText={false} />
              );
            }
            return (
              <View className="mb-[3px] flex-row items-start" key={childKey}>
                <NativeText
                  className="font-sans"
                  style={{
                    width: ordered ? 22 : 12,
                    marginRight: 5,
                    color: inlineTextColor,
                    fontSize: markdownFontSizes.m,
                    lineHeight: markdownFontSizes.bodyLineHeight,
                    textAlign: ordered ? "right" : "center",
                  }}
                >
                  {ordered ? `${start + index}.` : "•"}
                </NativeText>
                <View className="min-w-0 flex-1 shrink overflow-hidden">
                  <Renderer node={child} depth={1} inListItem parentIsText={false} />
                </View>
              </View>
            );
          })}
        </View>
      ),
      image: ({ node }) => <MarkdownImage node={node} renderImage={renderImage} />,
      code_inline: ({ content }) => (
        <MarkdownInlineCode
          content={content ?? ""}
          textColor={inlineTextColor}
          codeColor={inlineCodeTextColor}
          fontSize={markdownFontSizes.codeBlockFontSize}
          lineHeight={markdownFontSizes.bodyLineHeight}
          onLinkPress={onLinkPress}
        />
      ),
      ...(preserveSoftBreaks
        ? {
            soft_break: () => <NativeText>{"\n"}</NativeText>,
          }
        : {}),
      code_block: ({ content = "", language }) => (
        <MarkdownCodeBlock
          backgroundColor={blockBackgroundColor}
          borderColor={markdownHrColor}
          content={content}
          copyTintColor={copyTintColor}
          fontSize={markdownFontSizes.codeBlockFontSize}
          headerTextColor={blockTextColor}
          highlightCode={highlightCode}
          language={language}
          lineHeight={markdownFontSizes.codeBlockLineHeight}
          textColor={blockTextColor}
          theme={themeMode}
        />
      ),
    });

    const userTheme: PartialMarkdownTheme = {
      ...baseTheme,
      colors: {
        ...baseTheme.colors,
        text: markdownUserBodyColor,
        heading: markdownUserBodyColor,
        link: markdownUserBodyColor,
        code: markdownUserCodeText,
        codeBackground: markdownUserCodeBg,
        border: markdownUserFenceBg,
      },
    };
    const userStyles: NodeStyleOverrides = {
      ...baseStyles,
      paragraph: { marginTop: 0, marginBottom: 0 },
      bold: {
        fontWeight: "700",
        color: markdownUserBodyColor,
        fontFamily: boldFontFamily,
      },
      heading: {
        ...baseStyles.heading,
        color: markdownUserBodyColor,
        marginTop: 8,
        marginBottom: 4,
      },
      link: {
        color: markdownUserBodyColor,
        textDecorationLine: "underline" as const,
      },
    };

    const assistantTheme: PartialMarkdownTheme = {
      ...baseTheme,
      colors: {
        ...baseTheme.colors,
        code: markdownCodeText,
        codeBackground: markdownCodeBg,
        border: markdownCodeBg,
      },
    };
    const assistantStyles: NodeStyleOverrides = {
      ...baseStyles,
    };

    const sets = {
      user: {
        theme: userTheme,
        styles: userStyles,
        renderers: createMarkdownRenderers(
          markdownUserCodeText,
          markdownUserInlineCodeText,
          markdownUserFenceBg,
          markdownUserFenceText,
          userBubbleForegroundMuted,
          true,
          false,
        ),
        nativeTextStyle: {
          color: markdownUserBodyColor,
          strongColor: markdownUserBodyColor,
          mutedColor: markdownUserBodyColor,
          linkColor: markdownUserBodyColor,
          inlineCodeColor: markdownUserInlineCodeText,
          codeColor: markdownUserCodeText,
          codeBackgroundColor: markdownUserCodeBg,
          codeBlockBackgroundColor: markdownUserFenceBg,
          fileTextColor: markdownUserBodyColor,
          skillTextColor: userBubbleSkillForeground,
          quoteMarkerColor: markdownUserBodyColor,
          dividerColor: markdownUserBodyColor,
          contextChipBorderColor,
          fontSize: nativeMarkdownTypography.fontSize,
          lineHeight: nativeMarkdownTypography.lineHeight,
          headingFontSizes: nativeMarkdownTypography.headingFontSizes,
          fontFamily: regularFontFamily,
          headingFontFamily: boldFontFamily,
          boldFontFamily,
        },
      },
      assistant: {
        theme: assistantTheme,
        styles: assistantStyles,
        renderers: createMarkdownRenderers(
          markdownCodeText,
          markdownInlineCodeText,
          markdownCodeBg,
          markdownCodeText,
          iconSubtleColor,
          false,
          true,
        ),
        nativeTextStyle: {
          color: markdownBodyColor,
          strongColor: markdownStrongColor,
          mutedColor: markdownBodyColor,
          linkColor: markdownLinkColor,
          inlineCodeColor: markdownInlineCodeText,
          codeColor: markdownCodeText,
          codeBackgroundColor: markdownCodeBg,
          codeBlockBackgroundColor: markdownCodeBg,
          fileTextColor: markdownCodeText,
          skillTextColor: inlineSkillForeground,
          quoteMarkerColor: markdownBlockquoteBorder,
          dividerColor: markdownHrColor,
          contextChipBorderColor,
          fontSize: nativeMarkdownTypography.fontSize,
          lineHeight: nativeMarkdownTypography.lineHeight,
          headingFontSizes: nativeMarkdownTypography.headingFontSizes,
          fontFamily: regularFontFamily,
          headingFontFamily: boldFontFamily,
          boldFontFamily,
        },
      },
    };
    return {
      ...sets,
      reasoning: {
        ...sets.assistant,
        nativeTextStyle: {
          ...sets.assistant.nativeTextStyle,
          color: markdownMutedColor,
          strongColor: markdownMutedColor,
          mutedColor: markdownMutedColor,
          fontSize: nativeMarkdownTypography.fontSize - 1,
          lineHeight: nativeMarkdownTypography.lineHeight - 2,
        },
      },
    };
  }, [
    boldFontFamily,
    contextChipBorderColor,
    iconSubtleColor,
    inlineSkillForeground,
    markdownBlockquoteBg,
    markdownBlockquoteBorder,
    markdownBodyColor,
    markdownCodeBg,
    markdownCodeText,
    markdownFontSizes,
    markdownHrColor,
    markdownInlineCodeText,
    markdownLinkColor,
    markdownMutedColor,
    markdownStrongColor,
    markdownUserBodyColor,
    markdownUserCodeBg,
    markdownUserCodeText,
    markdownUserFenceBg,
    markdownUserFenceText,
    markdownUserInlineCodeText,
    nativeMarkdownTypography,
    onLinkPress,
    regularFontFamily,
    renderImage,
    themeMode,
    userBubbleForegroundMuted,
    userBubbleSkillForeground,
  ]);
}

function renderFeedEntry(
  info: { item: RenderedFeedEntry; index: number },
  props: Pick<
    ThreadFeedProps,
    | "environmentId"
    | "threadId"
    | "workspaceRoot"
    | "onUseArtifactTemplate"
    | "skills"
    | "dispatchingMessageId"
    | "undeliveredMessages"
    | "onEditPendingMessage"
  > & {
    readonly copiedRowId: string | null;
    readonly expandedWorkRows: Record<string, boolean>;
    readonly expandedReasoningMessageIds: ReadonlySet<string>;
    readonly workRowSizing: ReturnType<typeof deriveThreadWorkLogSizing>;
    readonly workGroupScrollPositions: Map<string, ThreadWorkGroupScrollPosition>;
    readonly terminalAssistantMessageIds: ReadonlySet<string>;
    readonly unsettledTurnId: TurnId | null;
    readonly isWorking: boolean;
    readonly onCopyWorkRow: (rowId: string, value: string) => void;
    readonly onToggleWorkGroup: (groupId: string, anchorKey: string) => void;
    readonly onToggleWorkRow: (rowId: string, anchorKey: string) => void;
    readonly onToggleTurnFold: (turnId: TurnId, open: boolean) => void;
    readonly onToggleAgentChatter: (groupId: string, expanded: boolean) => void;
    readonly onToggleReasoning: (messageId: string) => void;
    readonly onPressPreview: (source: FilePreviewSource) => void;
    readonly onPressVideo: (attachment: ChatFileAttachment, sourceIdentifier: string) => void;
    readonly markdownLinkHandlers: MarkdownLinkHandlers;
    readonly renderMarkdownImage: MarkdownImageRenderer;
    readonly renderViewedImage: MarkdownImageRenderer;
    readonly iconSubtleColor: string | import("react-native").ColorValue;
    readonly screenColor: string;
    readonly userBubbleColor: string | import("react-native").ColorValue;
    readonly markdownStyles: MarkdownStyleSets;
    readonly reviewCommentColors: ReviewCommentColors;
    readonly reviewCommentBubbleWidth: number;
    readonly themeAppearance: "light" | "dark";
    readonly userBubbleMaxWidth: number;
    /** Width assistant markdown lays out in, so images can size their frame before layout. */
    readonly markdownContentWidth: number;
  },
) {
  const entry = info.item;
  const { markdownStyles, iconSubtleColor, userBubbleColor } = props;

  if (entry.type === "turn-fold") {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: entry.expanded }}
        onPress={() => props.onToggleTurnFold(entry.turnId, entry.expanded)}
        hitSlop={4}
        className="mb-1 min-h-11 flex-row items-center gap-2 border-b border-border-subtle px-2"
        style={{
          minHeight: Math.max(TURN_FOLD_HEIGHT - 3.5, props.workRowSizing.estimatedRowHeight),
        }}
      >
        <Text
          key={props.workRowSizing.textSizeKey}
          className="text-sm tabular-nums text-foreground-muted"
        >
          {entry.label}
        </Text>
        {/* Same weight and chevron as the work-group toggle so stacked folds read as one style. */}
        <ThreadDisclosureChevron
          expanded={entry.expanded}
          collapsedDirection="down"
          size={11}
          tintColor={iconSubtleColor}
        />
      </Pressable>
    );
  }

  if (entry.type === "agent-chatter") {
    return (
      <AgentChatterHeaderRow
        entry={entry}
        iconColor={iconSubtleColor}
        onToggle={props.onToggleAgentChatter}
      />
    );
  }

  if (entry.type === "thinking") {
    return <ThreadThinkingRow rowSizing={props.workRowSizing} iconSubtleColor={iconSubtleColor} />;
  }

  if (entry.type === "html-render") {
    return (
      <ThreadHtmlRender
        citeItemId={undefined}
        environmentId={props.environmentId}
        threadId={props.threadId}
        render={entry.render}
        iconColor={iconSubtleColor}
      />
    );
  }

  if (entry.type === "pull-request") {
    return (
      <ThreadPullRequestFeedCard
        environmentId={props.environmentId}
        threadId={props.threadId}
        pullRequestKey={entry.pullRequestKey}
        current={entry.current}
      />
    );
  }

  if (entry.type === "turn-item-card") {
    const { item } = entry.card;
    const cardProps = {
      environmentId: props.environmentId,
      projectedItem: entry.card,
      iconColor: iconSubtleColor,
    };
    // Keyed by request: a card holds what the user typed, and must not carry it to another.
    switch (item.type) {
      case "secret_request":
        return <SecretRequestCard key={entry.id} {...cardProps} />;
      case "link_request":
        return <LinkRequestCard key={entry.id} {...cardProps} />;
      case "feedback_request":
        return <FeedbackRequestCard key={entry.id} {...cardProps} />;
      case "handoff_request":
        return <HandoffRequestCard key={entry.id} {...cardProps} />;
      case "proposed_plan":
        return item.markdown.trim().length === 0 ? null : (
          <ProposedPlanCard
            environmentId={props.environmentId}
            workspaceRoot={props.workspaceRoot}
            markdown={item.markdown}
            renderMarkdown={(markdown) => (
              <MarkdownImageAvailableWidthContext value={props.markdownContentWidth}>
                <AssistantMarkdownContent
                  markdown={markdown}
                  environmentId={props.environmentId}
                  markdownStyles={markdownStyles.assistant}
                  linkHandlers={props.markdownLinkHandlers}
                  renderImage={props.renderMarkdownImage}
                  skills={props.skills}
                />
              </MarkdownImageAvailableWidthContext>
            )}
          />
        );
    }
  }

  if (entry.type === "review-findings") {
    return (
      <ReviewFindingsFeedCard
        environmentId={props.environmentId}
        threadId={props.threadId}
        findings={entry.findings}
        iconColor={iconSubtleColor}
      />
    );
  }

  if (entry.type === "agent-message") {
    return (
      <OutgoingAgentMessageCard
        sent={entry.sent}
        environmentId={props.environmentId}
        iconColor={iconSubtleColor}
        timeLabel={formatMessageTime(entry.createdAt)}
      />
    );
  }

  if (entry.type === "agent-spawn") {
    return (
      <ThreadAgentSpawnCard
        summary={entry.summary}
        expanded={entry.expanded}
        iconSubtleColor={iconSubtleColor}
        rowSizing={props.workRowSizing}
        onToggle={() => props.onToggleWorkGroup(entry.id, entry.id)}
        onCopy={() => props.onCopyWorkRow(entry.activity.id, entry.activity.getCopyText())}
      />
    );
  }

  if (entry.type === "spawned-agents") {
    return (
      <ThreadSubagentGroup
        environmentId={props.environmentId}
        threadId={props.threadId}
        agents={entry.agents}
        expanded={entry.expanded}
        iconSubtleColor={iconSubtleColor}
        onToggle={() => props.onToggleWorkGroup(entry.id, entry.id)}
      />
    );
  }

  if (entry.type === "work-toggle") {
    return (
      <ThreadWorkGroupToggle
        environmentId={props.environmentId}
        rowSizing={props.workRowSizing}
        expanded={entry.expanded}
        hiddenCount={entry.hiddenCount}
        iconSubtleColor={iconSubtleColor}
        summary={entry.summary}
        summaryKind={entry.summaryKind}
        themeAppearance={props.themeAppearance}
        toolSurface={entry.toolSurface}
        toolIcon={entry.toolIcon}
        summaryToolIcon={entry.summaryToolIcon}
        hasFailure={entry.hasFailure}
        shimmer={entry.shimmer}
        thought={entry.thought}
        onToggle={() => props.onToggleWorkGroup(entry.groupId, entry.id)}
      />
    );
  }

  if (entry.type === "activity-group" && isDividerActivityGroup(entry)) {
    const fork = entry.activities[0]!.workEntry.fork;
    if (fork) {
      return (
        <ForkDivider
          environmentId={props.environmentId}
          fork={fork}
          iconSubtleColor={iconSubtleColor}
        />
      );
    }
    const label = entry.activities[0]!.summary;
    return (
      <View
        accessible
        accessibilityLabel={label}
        className="mb-3 flex-row items-center gap-3 px-1 py-1"
      >
        <View className="h-px flex-1 bg-subtle" />
        <View className="shrink-0 flex-row items-center gap-1.5">
          <SymbolView
            name="arrow.down.right.and.arrow.up.left"
            size={12}
            tintColor={iconSubtleColor}
            type="monochrome"
          />
          <Text className="font-t3-medium text-xs text-foreground-muted">{label}</Text>
        </View>
        <View className="h-px flex-1 bg-subtle" />
      </View>
    );
  }

  if (entry.type === "message") {
    const { message } = entry;
    if (message.role === "reasoning") {
      const messages = entry.reasoningMessages ?? [message];
      return (
        <ThreadReasoningRow
          rowSizing={props.workRowSizing}
          iconSubtleColor={iconSubtleColor}
          expanded={props.expandedReasoningMessageIds.has(entry.id)}
          label={`Thought${messages.length > 1 ? ` (×${messages.length})` : ""}`}
          streaming={false}
          onToggle={() => props.onToggleReasoning(entry.id)}
        >
          <MarkdownImageAvailableWidthContext
            value={props.markdownContentWidth - REASONING_CONTENT_INSET}
          >
            <View className="gap-3">
              {messages.map((reasoningMessage) => (
                <AssistantMarkdownContent
                  key={reasoningMessage.id}
                  markdown={reasoningMessage.text}
                  environmentId={props.environmentId}
                  markdownStyles={markdownStyles.reasoning}
                  linkHandlers={props.markdownLinkHandlers}
                  renderImage={props.renderMarkdownImage}
                  skills={props.skills}
                />
              ))}
            </View>
          </MarkdownImageAvailableWidthContext>
        </ThreadReasoningRow>
      );
    }
    const agentReport = message.agentReport;
    if (agentReport) {
      // What a delegated agent reported back: a row in the agent's work, never a user bubble.
      const agents = agentReport.agents;
      return (
        <ThreadReasoningRow
          rowSizing={props.workRowSizing}
          iconSubtleColor={iconSubtleColor}
          expanded={props.expandedReasoningMessageIds.has(entry.id)}
          icon="cpu"
          label={agentReport.summary}
          streaming={false}
          onToggle={() => props.onToggleReasoning(entry.id)}
        >
          <MarkdownImageAvailableWidthContext
            value={props.markdownContentWidth - REASONING_CONTENT_INSET}
          >
            <View className="gap-3">
              <AssistantMarkdownContent
                markdown={message.text}
                environmentId={props.environmentId}
                markdownStyles={markdownStyles.reasoning}
                linkHandlers={props.markdownLinkHandlers}
                renderImage={props.renderMarkdownImage}
                skills={props.skills}
              />
              {agents.length === 0 ? null : (
                <View className="flex-row flex-wrap gap-x-4 gap-y-1">
                  {agents.map((agent) => (
                    <OpenAgentThreadLink
                      key={`${agent.environmentId ?? ""}:${agent.threadId}`}
                      environmentId={agent.environmentId ?? props.environmentId}
                      threadId={agent.threadId}
                      // One link needs no name; several are told apart by their task.
                      label={agents.length === 1 ? undefined : agent.title}
                    />
                  ))}
                </View>
              )}
            </View>
          </MarkdownImageAvailableWidthContext>
        </ThreadReasoningRow>
      );
    }
    const agentEnvelope = readAgentEnvelope(message);
    if (agentEnvelope) {
      return (
        <IncomingAgentMessageCard
          envelope={agentEnvelope}
          environmentId={props.environmentId}
          iconColor={iconSubtleColor}
          timeLabel={formatMessageTime(message.createdAt)}
        />
      );
    }
    const isUser = message.role === "user";
    const renderedText = renderAssistantCitationsAsText(message.text);
    const styles = isUser ? markdownStyles.user : markdownStyles.assistant;
    const timestampLabel = formatMessageTime(isUser ? message.createdAt : message.updatedAt);
    const attachments = message.attachments ?? [];
    const hasReviewCommentContext = message.text.includes("<review_comment");
    // A bubble that sizes itself from its content cannot lay out a block whose
    // intrinsic width overflows `maxWidth`: Android positions the bubble's
    // children during the unclamped pass and never moves them once the width
    // is clamped, so the paragraphs around the block end up drawn on top of
    // each other. Pinning the width removes that pass.
    const hasWideBlock = hasWideMarkdownBlock(renderedText, WIDE_MARKDOWN_BLOCK_OPTIONS);
    const assistantTurnStillInProgress =
      message.role === "assistant" &&
      props.unsettledTurnId !== null &&
      message.turnId === props.unsettledTurnId;
    const showAssistantMeta =
      message.role === "assistant" &&
      props.terminalAssistantMessageIds.has(message.id) &&
      !assistantTurnStillInProgress &&
      !message.streaming;

    if (isUser) {
      const referenceIds = new Set(
        collectComposerContextReferences(message.text).map((reference) => reference.contextId),
      );
      const inlineAttachmentIds = new Set(
        message.context?.records.flatMap((record) =>
          "attachmentId" in record && referenceIds.has(record.contextId)
            ? [record.attachmentId]
            : [],
        ),
      );
      const visibleAttachments = attachments.filter(
        (attachment) => isImageAttachment(attachment) || !inlineAttachmentIds.has(attachment.id),
      );
      return (
        <View className="mb-5 items-end">
          <View
            // Clipped, so a table or code block wider than the bubble can never draw over the
            // rows beside it; such blocks scroll sideways inside.
            className="min-w-0 gap-2 overflow-hidden rounded-[20px] px-3.5 py-2.5"
            style={{
              backgroundColor: userBubbleColor,
              maxWidth: props.userBubbleMaxWidth,
              ...(hasReviewCommentContext
                ? { width: props.reviewCommentBubbleWidth }
                : hasWideBlock
                  ? { width: props.userBubbleMaxWidth }
                  : null),
            }}
          >
            {entry.pendingMessage?.attachments.map((attachment) =>
              attachment.type === "image" && attachment.uploadedAttachmentId ? (
                <MessageAttachmentImage
                  key={attachment.id}
                  environmentId={props.environmentId}
                  attachmentId={attachment.uploadedAttachmentId}
                  name={attachment.name}
                  mimeType={attachment.mimeType}
                  className="h-[140px] w-[180px] rounded-[14px]"
                  onPressPreview={props.onPressPreview}
                />
              ) : attachment.type === "image" ? (
                <Image
                  key={attachment.id}
                  source={{ uri: attachment.previewUri }}
                  accessibilityLabel={attachment.name}
                  style={{ width: 180, height: 140, borderRadius: 14 }}
                />
              ) : (
                <MessageAttachmentUnknown key={attachment.id} name={attachment.name} />
              ),
            )}
            {/* An empty container still takes a gap, which pads every attachment-free bubble. */}
            {visibleAttachments.length > 0 ? (
              <View className={inlineAttachmentIds.size ? "flex-row flex-wrap gap-2" : "gap-2"}>
                {visibleAttachments.map((attachment) => {
                  return isImageAttachment(attachment) ? (
                    <MessageAttachmentImage
                      key={attachment.id}
                      environmentId={props.environmentId}
                      attachmentId={attachment.id}
                      name={attachment.name}
                      mimeType={attachment.mimeType}
                      className={
                        inlineAttachmentIds.size
                          ? "h-24 w-24 rounded-[14px] bg-user-bubble-foreground/15"
                          : "aspect-[1.3] w-full rounded-[14px] bg-user-bubble-foreground/15"
                      }
                      onPressPreview={props.onPressPreview}
                    />
                  ) : isFileAttachment(attachment) ? (
                    <MessageAttachmentFile
                      key={attachment.id}
                      environmentId={props.environmentId}
                      attachment={attachment}
                      onPressPreview={props.onPressPreview}
                      onPressVideo={props.onPressVideo}
                    />
                  ) : (
                    <MessageAttachmentUnknown key={attachment.id} name={attachment.name} />
                  );
                })}
              </View>
            ) : null}
            {message.text.trim().length > 0 ? (
              <MarkdownImageAvailableWidthContext
                value={props.userBubbleMaxWidth - USER_BUBBLE_HORIZONTAL_PADDING * 2}
              >
                <UserMessageContent
                  text={renderedText}
                  environmentId={props.environmentId}
                  context={message.context}
                  markdownStyles={styles}
                  reviewCommentColors={props.reviewCommentColors}
                  skills={props.skills}
                  linkHandlers={props.markdownLinkHandlers}
                  renderImage={props.renderMarkdownImage}
                />
              </MarkdownImageAvailableWidthContext>
            ) : null}
          </View>
          {props.undeliveredMessages?.has(message.id) ? (
            // The provider never started this turn; the agent may not have seen it.
            <Text className="mt-1 pr-0.5 text-right font-t3-medium text-xs text-danger-foreground">
              Not delivered. The agent may not have received this message.
            </Text>
          ) : null}
          <View className="mt-1 flex-row items-center justify-end gap-1 pr-0.5">
            <Text className="font-t3-medium text-xs tabular-nums text-foreground-secondary">
              {entry.pendingMessage && !entry.acknowledged ? "Pending" : timestampLabel}
            </Text>
            {entry.pendingMessage &&
            !entry.acknowledged &&
            !entry.pendingMessage.creation &&
            entry.pendingMessage.messageId !== props.dispatchingMessageId ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Edit pending message"
                hitSlop={8}
                className="size-7 items-center justify-center"
                onPress={() => {
                  if (entry.pendingMessage) props.onEditPendingMessage(entry.pendingMessage);
                }}
              >
                <SymbolView name="pencil" size={14} tintColor={iconSubtleColor} />
              </Pressable>
            ) : null}
            {message.text.trim().length > 0 ? (
              <CopyTextButton
                accessibilityLabel="Copy message"
                text={message.text}
                onCopy={
                  message.context
                    ? () =>
                        writeComposerContextClipboard(message.text, {
                          version: 1,
                          source: { environmentId: props.environmentId, messageId: message.id },
                          records: message.context!.records,
                        })
                    : undefined
                }
                tintColor={iconSubtleColor}
                buttonSize={28}
                iconSize={13}
              />
            ) : null}
          </View>
        </View>
      );
    }

    // Skip empty assistant messages (no text, no attachments) — they would
    // render as an orphaned timestamp and break adjacent activity-group merging.
    if (renderedText.trim().length === 0 && attachments.length === 0) {
      return null;
    }

    // Assistant messages hit the same Android unclamped-pass bug as user
    // bubbles: wide markdown blocks cause children to be positioned at
    // intrinsic width before the container is clamped, overlapping the
    // timestamp/copy button row. Pinning the width removes that pass.
    const enterAnimated = isFreshTimestamp(message.createdAt);
    return (
      <Animated.View
        className={cn(showAssistantMeta ? "mb-5 px-1" : "mb-1 px-1", hasWideBlock && "w-full")}
        {...(enterAnimated ? { entering: FadeIn.duration(220) } : {})}
      >
        {renderedText.trim().length > 0 ? (
          <MarkdownImageAvailableWidthContext value={props.markdownContentWidth}>
            <AssistantMarkdownContent
              markdown={blankCodexQuestionFences(renderedText)}
              environmentId={props.environmentId}
              markdownStyles={styles}
              linkHandlers={props.markdownLinkHandlers}
              onUseArtifactTemplate={props.onUseArtifactTemplate}
              renderImage={props.renderMarkdownImage}
              skills={props.skills}
            />
          </MarkdownImageAvailableWidthContext>
        ) : null}
        {attachments.map((attachment) => {
          return isImageAttachment(attachment) ? (
            <MessageAttachmentImage
              key={attachment.id}
              environmentId={props.environmentId}
              attachmentId={attachment.id}
              name={attachment.name}
              mimeType={attachment.mimeType}
              className="mt-1.5 aspect-[1.3] w-full rounded-[18px] bg-subtle-strong"
              onPressPreview={props.onPressPreview}
            />
          ) : isFileAttachment(attachment) ? (
            <MessageAttachmentFile
              key={attachment.id}
              environmentId={props.environmentId}
              attachment={attachment}
              onPressPreview={props.onPressPreview}
              onPressVideo={props.onPressVideo}
            />
          ) : (
            <MessageAttachmentUnknown key={attachment.id} name={attachment.name} />
          );
        })}
        {showAssistantMeta ? (
          <View className="mt-1 flex-row items-center gap-1">
            <CopyTextButton
              accessibilityLabel="Copy message"
              text={renderedText}
              tintColor={iconSubtleColor}
              buttonSize={28}
              iconSize={13}
            />
            {renderedText.trim().length > 0 ? (
              <ReadAloudButton
                speechKey={readAloudKey(
                  scopedThreadKey(props.environmentId, props.threadId),
                  message.id,
                )}
                markdown={renderedText}
                tintColor={iconSubtleColor}
              />
            ) : null}
            <AssistantForkButton
              environmentId={props.environmentId}
              threadId={props.threadId}
              messageId={message.id}
              tintColor={iconSubtleColor}
            />
            <Text className="font-t3-medium text-xs tabular-nums text-foreground-secondary">
              {timestampLabel}
            </Text>
          </View>
        ) : null}
      </Animated.View>
    );
  }

  return (
    <ThreadWorkLog
      // Fixed native rows need fresh measurement after a text-size change.
      // Anchors/details live in ThreadFeed and survive this group-only remount.
      key={`${entry.id}:${props.workRowSizing.textSizeKey}`}
      activities={entry.activities}
      environmentId={props.environmentId}
      anchorKey={entry.id}
      copiedRowId={props.copiedRowId}
      expandedRows={props.expandedWorkRows}
      rowSizing={props.workRowSizing}
      scrollPositions={props.workGroupScrollPositions}
      iconSubtleColor={iconSubtleColor}
      edgeFadeColor={props.screenColor}
      themeAppearance={props.themeAppearance}
      onCopyRow={props.onCopyWorkRow}
      onToggleRow={props.onToggleWorkRow}
      renderImage={props.renderViewedImage}
    />
  );
}

/** Opens the agent a report came from; the wording is the review row's "View agent". */
/** Where a fork came from (or the fork made here); a tap opens that chat. */
function ForkDivider(props: {
  readonly environmentId: EnvironmentId;
  readonly fork: ForkActivityPayload;
  readonly iconSubtleColor: ColorValue;
}) {
  const navigation = useNavigation();
  const { threadId } = props.fork;
  const related = useThreadShell(scopeThreadRef(props.environmentId, threadId));
  const label = forkDividerLabel(props.fork, related?.title ?? null);
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={label}
      accessibilityHint="Opens that chat."
      // A deleted source has nothing to open.
      disabled={related === null}
      onPress={() =>
        openThreadFromThread(navigation, {
          environmentId: String(props.environmentId),
          threadId: String(threadId),
        })
      }
      className="mb-3 flex-row items-center gap-3 px-1 py-1 active:opacity-70"
    >
      <View className="h-px flex-1 bg-subtle" />
      <View className="max-w-[80%] shrink flex-row items-center gap-1.5">
        <SymbolView
          name="arrow.triangle.branch"
          size={12}
          tintColor={props.iconSubtleColor}
          type="monochrome"
        />
        <Text
          numberOfLines={1}
          className={cn(
            "shrink font-t3-medium text-xs text-foreground-muted",
            related !== null && "underline",
          )}
        >
          {label}
        </Text>
      </View>
      <View className="h-px flex-1 bg-subtle" />
    </Pressable>
  );
}

function OpenAgentThreadLink(props: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly label?: string | undefined;
}) {
  const navigation = useNavigation();
  const agent = useThreadShell(scopeThreadRef(props.environmentId, props.threadId));
  // An archived or deleted agent, or one on a computer this phone is not connected to, has
  // nothing to open.
  if (agent === null) return null;
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityHint="Opens that agent's thread."
      hitSlop={6}
      onPress={() =>
        openThreadFromThread(navigation, {
          environmentId: String(props.environmentId),
          threadId: String(props.threadId),
        })
      }
      className="max-w-full shrink self-start active:opacity-70"
    >
      <Text numberOfLines={1} className="text-xs text-foreground underline">
        {props.label ? `View agent: ${props.label}` : "View agent"}
      </Text>
    </Pressable>
  );
}

type UserMessageContentProps = {
  readonly text: string;
  readonly environmentId: EnvironmentId;
  readonly context?: OrchestrationMessageContext;
  readonly markdownStyles: MarkdownStyleSet;
  readonly reviewCommentColors: ReviewCommentColors;
  readonly skills?: ReadonlyArray<SelectableMarkdownSkill>;
  readonly linkHandlers: MarkdownLinkHandlers;
  readonly renderImage: MarkdownImageRenderer;
};

function UserMessageContent(props: UserMessageContentProps) {
  const [selected, setSelected] = useState<{ contextId: string; label: string } | null>(null);
  const navigation = useNavigation();
  const { selectedThread } = useThreadSelection();
  const labelled = useLiveThreadLinkLabels(
    replaceComposerContextReferences(props.text, (ref) => {
      const available = props.context?.records.some((record) => record.contextId === ref.contextId);
      return `[${ref.label}${available ? "" : " (unavailable)"}](t3-context://v1/${ref.kind}/${ref.contextId})`;
    }),
    props.environmentId,
  );
  const { text, secrets } = linkPastedSecretReferences(labelled);
  const onLinkPress = (href: string) => {
    const reference = parseComposerContextHref(href);
    if (!reference) return props.linkHandlers.onLinkPress?.(href);
    if (reference.kind === "secret") {
      const secret = secrets[Number(reference.contextId)];
      if (secret) Alert.alert(secret.name, secretRequestPrivacyNote({ delivery: "file" }));
      return;
    }
    const record = props.context?.records.find(
      (record) => record.contextId === reference.contextId,
    );
    if (record?.kind === "mention" && "path" in record) {
      props.linkHandlers.onLinkPress?.(record.path);
      return;
    }
    // Documents open in the file screen; pictures, video and PDF keep their native viewers.
    const document = composerDocumentAttachmentRecord(record);
    if (document) {
      navigation.navigate("ThreadAttachment", {
        environmentId: String(props.environmentId),
        ...(selectedThread ? { threadId: String(selectedThread.id) } : {}),
        attachmentId: document.attachmentId,
        name: document.name,
        mimeType: document.mimeType,
        sizeBytes: String(document.sizeBytes),
      });
      return;
    }
    setSelected({ contextId: reference.contextId, label: record?.label ?? "Context unavailable" });
  };
  return (
    <>
      <LegacyUserMessageContent
        {...props}
        text={text}
        linkHandlers={{ ...props.linkHandlers, onLinkPress }}
      />
      {selected ? (
        <ComposerContextSheet
          label={selected.label}
          environmentId={props.environmentId}
          records={props.context?.records}
          record={props.context?.records.find((record) => record.contextId === selected.contextId)}
          onClose={() => setSelected(null)}
        />
      ) : null}
    </>
  );
}

function LegacyUserMessageContent(props: UserMessageContentProps) {
  const text = props.text;
  const segments = parseReviewCommentMessageSegments(text);
  const hasReviewComment = segments.some((segment) => segment.kind === "review-comment");
  // A message can hold both a review comment and context chips. The fragment travels with every
  // text run, so copying from the segmented branch carries the same context as the plain one.
  const contextClipboardFragment = props.context
    ? (encodeComposerContextFragment({
        version: 1,
        source: { environmentId: props.environmentId },
        records: props.context.records,
      }) ?? undefined)
    : undefined;
  if (!hasReviewComment) {
    if (hasNativeSelectableMarkdownText()) {
      return (
        <SelectableMarkdownText
          markdown={text}
          contextClipboardFragment={contextClipboardFragment}
          skills={props.skills}
          textStyle={props.markdownStyles.nativeTextStyle}
          preserveSoftBreaks
          {...props.linkHandlers}
          renderImage={props.renderImage}
        />
      );
    }
    return (
      <Markdown
        options={{ gfm: true }}
        renderers={props.markdownStyles.renderers}
        styles={props.markdownStyles.styles}
        theme={props.markdownStyles.theme}
      >
        {text}
      </Markdown>
    );
  }

  return (
    <View className="w-full gap-2">
      {segments.map((segment) => {
        if (segment.kind === "review-comment") {
          return (
            <ReviewCommentCard
              key={segment.comment.id}
              comment={segment.comment}
              colors={props.reviewCommentColors}
            />
          );
        }

        const text = segment.text.trim();
        if (text.length === 0) {
          return null;
        }

        return hasNativeSelectableMarkdownText() ? (
          <SelectableMarkdownText
            key={segment.id}
            markdown={text}
            contextClipboardFragment={contextClipboardFragment}
            skills={props.skills}
            textStyle={props.markdownStyles.nativeTextStyle}
            preserveSoftBreaks
            {...props.linkHandlers}
            renderImage={props.renderImage}
          />
        ) : (
          <Markdown
            key={segment.id}
            options={{ gfm: true }}
            renderers={props.markdownStyles.renderers}
            styles={props.markdownStyles.styles}
            theme={props.markdownStyles.theme}
          >
            {text}
          </Markdown>
        );
      })}
    </View>
  );
}

function ThreadFeedPlaceholder(props: {
  readonly bottomInset: number;
  readonly detail: string;
  readonly horizontalPadding: number;
  readonly title: string;
  readonly topInset: number;
}) {
  return (
    <View
      style={{
        flex: 1,
        flexGrow: 1,
        alignItems: "center",
        justifyContent: "center",
        paddingTop: props.topInset,
        paddingBottom: props.bottomInset,
        paddingHorizontal: props.horizontalPadding + 24,
      }}
    >
      <View className="max-w-[320px] items-center gap-2">
        <Text className="text-center font-t3-bold text-lg text-foreground">{props.title}</Text>
        <Text className="text-center text-sm leading-normal text-foreground-secondary">
          {props.detail}
        </Text>
      </View>
    </View>
  );
}

export const ThreadFeed = memo(function ThreadFeed(props: ThreadFeedProps) {
  const navigation = useNavigation();
  const { themeAppearance } = useAppearancePreferences();
  const copyFeedbackTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const disclosureSettleFrameRef = useRef<number | null>(null);
  const disclosureSettleSecondFrameRef = useRef<number | null>(null);
  const disclosureAnchorKeyRef = useRef<string | null>(null);
  const headerMaterialVisibleRef = useRef(false);
  const previousLatestTurnRef = useRef(props.latestTurn);
  const userScrollSettleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { width: windowWidth, fontScale } = useWindowDimensions();
  const { appearance } = useAppearancePreferences();
  const workRowSizing = useMemo(
    () => deriveThreadWorkLogSizing({ baseFontSize: appearance.baseFontSize, fontScale }),
    [appearance.baseFontSize, fontScale],
  );
  const previousTextSize = useRef(workRowSizing.textSizeKey);
  useLayoutEffect(() => {
    if (previousTextSize.current === workRowSizing.textSizeKey) {
      return;
    }
    previousTextSize.current = workRowSizing.textSizeKey;
    // Text-size changes invalidate the outer list's fixed-height cache too.
    // This never runs for scrolling, streamed output, or disclosure toggles.
    props.listRef.current?.clearCaches({ mode: "sizes" });
  }, [workRowSizing.textSizeKey, props.listRef]);
  const [viewportWidth, setViewportWidth] = useState(() =>
    props.layoutVariant === "split" ? 0 : windowWidth,
  );
  const [viewportHeight, setViewportHeight] = useState(0);
  const [disclosureToggleSettling, setDisclosureToggleSettling] = useState(false);
  // Live-follow latch. LegendList's maintainScrollAtEnd alone re-pins the feed
  // whenever the viewport drifts back inside its geometric threshold, which
  // yanked users off history they were reading every time a stream chunk grew
  // a row. Scrolling away or expanding a disclosure above the end breaks
  // follow; reaching the end (or sending / switching threads) re-arms it.
  const [endFollowEnabled, setEndFollowEnabled] = useState(true);
  const endFollowEnabledRef = useRef(true);
  // A "user scroll session" spans from drag start through the end of its
  // momentum; scroll events only break follow inside that session, so MVCP
  // compensations and programmatic scrolls never strand a follower.
  const userScrollSessionRef = useRef(false);
  const setEndFollow = useCallback(
    (enabled: boolean) => {
      if (endFollowEnabledRef.current === enabled) {
        return;
      }
      endFollowEnabledRef.current = enabled;
      setEndFollowEnabled(enabled);
      props.onEndFollowEnabledChange?.(enabled);
    },
    [props.onEndFollowEnabledChange],
  );
  const transitionEndFollow = useCallback(
    (event: ThreadFeedLiveFollowEvent) => {
      setEndFollow(resolveThreadFeedLiveFollow(endFollowEnabledRef.current, event));
    },
    [setEndFollow],
  );
  const [interactionState, setInteractionState] = useState<{
    readonly copiedRowId: string | null;
    readonly expandedWorkGroups: Record<string, boolean>;
    readonly expandedWorkRows: Record<string, boolean>;
    readonly expandedTurnIds: ReadonlySet<TurnId>;
    /** The latest turn starts open under its "Worked for" header; closing it lands here. */
    readonly collapsedTurnIds: ReadonlySet<TurnId>;
    readonly expandedReasoningMessageIds: ReadonlySet<string>;
    /** Agent-chatter groups the user opened or closed, by group id; absent means the default. */
    readonly agentChatterOverrides: Readonly<Record<string, boolean>>;
  }>({
    copiedRowId: null,
    expandedWorkGroups: {},
    expandedWorkRows: {},
    expandedTurnIds: new Set(),
    collapsedTurnIds: new Set(),
    expandedReasoningMessageIds: new Set(),
    agentChatterOverrides: {},
  });
  const {
    copiedRowId,
    expandedWorkGroups,
    expandedWorkRows,
    expandedTurnIds,
    collapsedTurnIds,
    expandedReasoningMessageIds,
    agentChatterOverrides,
  } = interactionState;
  const [expandedFile, setExpandedFile] = useState<FilePreviewSource | null>(null);
  const [expandedVideo, setExpandedVideo] = useState<VideoPreviewSource | null>(null);
  const fileShareSourceIdentifier = useId();
  const shareFileChip = useFileChipShare(
    props.environmentId,
    props.threadId,
    fileShareSourceIdentifier,
  );
  useEffect(() => {
    setExpandedVideo(null);
    setExpandedFile(null);
  }, [props.environmentId, props.threadId, props.contentPresentation.kind]);
  const horizontalPadding = props.layoutVariant === "split" ? 20 : 16;
  const contentHorizontalPadding = deriveCenteredContentHorizontalPadding({
    viewportWidth,
    maxContentWidth: props.contentMaxWidth ?? null,
    minimumPadding: horizontalPadding,
  });
  const contentWidth = Math.max(0, viewportWidth - contentHorizontalPadding * 2);
  const userBubbleMaxWidth = contentWidth * 0.85;
  const markdownContentWidth = Math.max(0, contentWidth - ASSISTANT_ROW_HORIZONTAL_PADDING * 2);
  const reviewCommentBubbleWidth = Math.min(Math.max(280, contentWidth * 0.85), contentWidth);
  const insets = useSafeAreaInsets();
  const topContentInset = props.contentTopInset ?? insets.top + IOS_NAV_BAR_HEIGHT;
  const bottomContentInset = props.contentBottomInset ?? 18;
  const usesNativeAutomaticInsets =
    props.usesAutomaticContentInsets === true && Platform.OS === "ios";
  const initialContentInset = deriveThreadFeedInitialContentInset({
    platform: Platform.OS,
    usesNativeAutomaticInsets,
    bottomContentInset,
  });
  // With automatic insets the header inset lives in UIKit's adjustedContentInset,
  // which LegendList's JS anchoring math cannot see — it measures the anchored
  // end space from the scroll view's frame top. Fold the header height back into
  // the anchor offset or a just-sent message anchors underneath the header and
  // the oversized end space keeps maintainScrollAtEnd snapping away from earlier
  // messages. Read the context directly (useHeaderHeight throws outside a
  // header-providing screen) and fall back to the standard iOS bar height.
  const navigationHeaderHeight = useContext(HeaderHeightContext);
  const anchorTopInset = usesNativeAutomaticInsets
    ? navigationHeaderHeight || insets.top + IOS_NAV_BAR_HEIGHT
    : topContentInset;

  const theme = useUniwindTheme();
  const iconSubtleColor = theme["--color-icon-subtle"];
  const screenColor = theme["--color-screen"];
  const userBubbleColor = theme["--color-user-bubble"];
  const onMarkdownLinkPress = useCallback(
    (href: string) => {
      const linkedThreadId = parseThreadLinkHref(href);
      if (linkedThreadId) {
        void Haptics.selectionAsync();
        navigation.navigate("Thread", {
          environmentId: String(props.environmentId),
          threadId: String(linkedThreadId),
        });
        return;
      }
      const presentation = resolveMarkdownLinkPresentation(href);
      if (presentation.kind === "file") {
        const relativePath = resolveWorkspaceRelativeFilePath(
          props.workspaceRoot,
          presentation.path,
        );
        if (relativePath) {
          void Haptics.selectionAsync();
          if (isPdfFile({ name: relativePath })) {
            setExpandedFile(
              (current) =>
                current ?? {
                  kind: "pdf",
                  name: relativePath.split("/").at(-1),
                  environmentId: props.environmentId,
                  resource: {
                    _tag: "workspace-file",
                    threadId: props.threadId,
                    path: relativePath,
                  },
                },
            );
            return;
          }
          navigation.navigate("ThreadFile", {
            environmentId: String(props.environmentId),
            threadId: String(props.threadId),
            path: fileRoutePathSegments(relativePath),
            ...(presentation.line ? { line: String(presentation.line) } : {}),
          });
          return;
        }
      }

      const media = resolveMarkdownMediaPreview(href, {
        environmentId: props.environmentId,
        threadId: props.threadId,
        workspaceRoot: props.workspaceRoot,
      });
      if (media) {
        void Haptics.selectionAsync();
        if (media.kind === "video") {
          setExpandedVideo((current) => current ?? media.source);
        } else {
          setExpandedFile((current) => current ?? media.source);
        }
        return;
      }

      // A host file outside the workspace, such as a report an agent wrote to
      // a temp directory, opens read-only in the file screen.
      if (presentation.kind === "file" && isAbsolutePath(presentation.path)) {
        void Haptics.selectionAsync();
        if (isPdfFile({ name: presentation.path })) {
          setExpandedFile(
            (current) =>
              current ?? {
                kind: "pdf",
                name: basename(presentation.path),
                environmentId: props.environmentId,
                resource: {
                  _tag: "media-file",
                  threadId: props.threadId,
                  path: presentation.path,
                },
              },
          );
          return;
        }
        navigation.navigate("ThreadFile", {
          environmentId: String(props.environmentId),
          threadId: String(props.threadId),
          path: fileRoutePathSegments(presentation.path),
          ...(presentation.line ? { line: String(presentation.line) } : {}),
        });
        return;
      }

      if (presentation.kind !== "file" && presentation.href) {
        if (/^https?:\/\//i.test(presentation.href) && isPdfFile({ name: presentation.href })) {
          setExpandedFile(
            (current) => current ?? { kind: "pdf", uri: presentation.href!, name: "Document.pdf" },
          );
          return;
        }
        void tryOpenExternalUrl(presentation.href, "markdown-link");
      }
    },
    [props.environmentId, props.threadId, props.workspaceRoot, navigation],
  );
  const latestTurnChangingFile = useCallback(
    (relativePath: string | null | undefined) =>
      relativePath
        ? findLatestTurnChangingFile(
            appAtomRegistry.get(
              environmentThreadDetails.checkpointSummariesAtom({
                environmentId: props.environmentId,
                threadId: props.threadId,
              }),
            ),
            relativePath,
          )
        : null,
    [props.environmentId, props.threadId],
  );
  const markdownLinkHandlers = useMemo<MarkdownLinkHandlers>(
    () => ({
      onLinkPress: onMarkdownLinkPress,
      fileContextMenu: (href) => {
        const target = resolveFileChipTarget(href, props.workspaceRoot);
        return target
          ? fileChipMenu(target, latestTurnChangingFile(target.relativePath) !== null)
          : undefined;
      },
      onFileContextMenuAction: (href, actionId) => {
        const target = resolveFileChipTarget(href, props.workspaceRoot);
        if (!target) return;
        switch (actionId as FileChipAction) {
          case "copy-full-path":
            if (target.fullPath) copyTextWithHaptic(target.fullPath);
            return;
          case "copy-relative-path":
            if (target.relativePath) copyTextWithHaptic(target.relativePath);
            return;
          case "open-in-diff": {
            const found = latestTurnChangingFile(target.relativePath);
            if (!found) return;
            const ref = { environmentId: props.environmentId, threadId: props.threadId };
            void Haptics.selectionAsync();
            setReviewSelectedSectionIdForThread(
              ref,
              getReviewSectionIdForCheckpoint(found.summary),
            );
            navigation.navigate("ThreadReview", {
              ...ref,
              turnCount: found.summary.checkpointTurnCount,
              path: found.path,
            });
            return;
          }
          case "open-file":
            onMarkdownLinkPress(href);
            return;
          case "save":
            shareFileChip(target);
            return;
        }
      },
    }),
    [
      latestTurnChangingFile,
      navigation,
      onMarkdownLinkPress,
      props.environmentId,
      props.threadId,
      props.workspaceRoot,
      shareFileChip,
    ],
  );
  const renderMarkdownImage = useCallback<MarkdownImageRenderer>(
    (image) => {
      const media = resolveMarkdownMediaPreview(image.href, {
        environmentId: props.environmentId,
        threadId: props.threadId,
        workspaceRoot: props.workspaceRoot,
        imageEmbed: true,
      });
      if (media?.kind === "video") {
        return (
          <ThreadMarkdownVideo
            key={image.href}
            source={{ ...media.source, name: image.alt ?? media.source.name }}
          />
        );
      }
      const imageSource = classifyMarkdownImageSource(image.href, props.workspaceRoot ?? null);
      if (imageSource._tag === "Direct") {
        return (
          <ThreadMarkdownImageView
            uri={normalizeNativeMarkdownUrl(imageSource.uri)}
            sourceKey={imageSource.uri}
            unavailable={false}
            alt={image.alt}
            actionsSource={media?.source.actionsSource}
            onPressPreview={(source) => setExpandedFile((current) => current ?? source)}
          />
        );
      }
      if (imageSource._tag === "Blocked") {
        return <ThreadMarkdownImageUnavailable alt={image.alt} />;
      }
      return (
        <ThreadMarkdownImage
          environmentId={props.environmentId}
          resource={{
            _tag: "media-file",
            threadId: props.threadId,
            path: imageSource.path,
          }}
          alt={image.alt}
          srcFragment={markdownImageSourceFragment(image.href)}
          actionsSource={media?.source.actionsSource}
          onPressPreview={(source) => setExpandedFile((current) => current ?? source)}
        />
      );
    },
    [props.environmentId, props.threadId, props.workspaceRoot],
  );
  const renderViewedImage = useCallback<MarkdownImageRenderer>(
    (image) => {
      const viewedImage = resolveViewedImageAsset(image.href, {
        threadId: props.threadId,
        workspaceRoot: props.workspaceRoot,
      });
      const media = viewedImage
        ? resolveMarkdownMediaPreview(image.href, {
            environmentId: props.environmentId,
            threadId: props.threadId,
            workspaceRoot: props.workspaceRoot,
            imageEmbed: true,
          })
        : null;
      const actionsSource = media?.source.actionsSource;
      return viewedImage ? (
        <ThreadMarkdownImage
          environmentId={props.environmentId}
          resource={viewedImage.resource}
          alt={viewedImage.alt}
          srcFragment={viewedImage.srcFragment}
          actionsSource={
            actionsSource && "resource" in actionsSource
              ? { ...actionsSource, resource: viewedImage.resource }
              : undefined
          }
          onPressPreview={(source) => setExpandedFile((current) => current ?? source)}
        />
      ) : null;
    },
    [props.environmentId, props.threadId, props.workspaceRoot],
  );
  const markdownStyles = useMarkdownStyles(onMarkdownLinkPress, renderMarkdownImage);
  const reviewCommentColors = useReviewCommentColors();
  // One definition of "still live", shared with the fold derivation: two
  // copies of this test are what let a row and the fold beside it disagree.
  const unsettledTurnId = deriveUnsettledTurnId(props.latestTurn ?? null);
  // LegendList does not invalidate visible rows when only the renderItem closure changes.
  // Include turn completion so unchanged message rows reveal their footer and spacing
  // even when the final message update arrives before the turn settles.
  const listAppearanceData = useMemo(
    () => ({
      worktreeSetup: props.worktreeSetup,
      setupWorkingStartedAt: props.setupWorkingStartedAt,
      dispatchingMessageId: props.dispatchingMessageId,
      undeliveredMessages: props.undeliveredMessages,
      unsettledTurnId,
      copiedRowId,
      expandedWorkRows,
      expandedReasoningMessageIds,
      workRowSizing,
      iconSubtleColor,
      markdownStyles,
      reviewCommentColors,
      themeAppearance,
      userBubbleColor,
      viewportWidth,
    }),
    [
      props.worktreeSetup,
      props.setupWorkingStartedAt,
      props.dispatchingMessageId,
      props.undeliveredMessages,
      unsettledTurnId,
      copiedRowId,
      expandedWorkRows,
      expandedReasoningMessageIds,
      workRowSizing,
      iconSubtleColor,
      markdownStyles,
      reviewCommentColors,
      themeAppearance,
      userBubbleColor,
      viewportWidth,
    ],
  );
  const reportHeaderMaterialVisibility = useCallback(
    (visible: boolean) => {
      if (headerMaterialVisibleRef.current === visible) {
        return;
      }
      headerMaterialVisibleRef.current = visible;
      props.onHeaderMaterialVisibilityChange?.(visible);
    },
    [props.onHeaderMaterialVisibilityChange],
  );
  const handleScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      // anchorTopInset, not topContentInset: under automatic insets the list
      // rests at contentOffset.y = -headerHeight (the inset lives only in
      // UIKit's adjustedContentInset, so topContentInset is 0 here). Add the
      // header height back or the material toggles a full header too late.
      reportHeaderMaterialVisibility(event.nativeEvent.contentOffset.y + anchorTopInset > 6);
      // LegendList recomputes its inset-aware end distance before invoking
      // this handler, so getState() is current. Only the actual end re-arms
      // follow: its broader maintain-scroll threshold is large enough for a
      // streaming chunk to pull a user back before their upward drag escapes.
      // A live user-scroll session still wins even if the first scroll event
      // remains inside LegendList's at-end tolerance.
      const listState = props.listRef.current?.getState();
      if (listState) {
        transitionEndFollow({
          type: "scroll",
          isAtEnd: listState.isAtEnd,
          userScrollSessionActive: userScrollSessionRef.current,
        });
      }
    },
    [reportHeaderMaterialVisibility, anchorTopInset, props.listRef, transitionEndFollow],
  );
  const clearUserScrollSettle = useCallback(() => {
    if (userScrollSettleTimerRef.current !== null) {
      clearTimeout(userScrollSettleTimerRef.current);
      userScrollSettleTimerRef.current = null;
    }
  }, []);
  const handleScrollBeginDrag = useCallback(() => {
    clearUserScrollSettle();
    userScrollSessionRef.current = true;
    // Pause before the first scroll event. Otherwise a stream update can run
    // maintainScrollAtEnd between touch-down and the drag leaving its threshold.
    transitionEndFollow({ type: "user-scroll-begin" });
  }, [clearUserScrollSettle, transitionEndFollow]);
  const finishUserScroll = useCallback(
    (releaseIsAtEnd?: boolean) => {
      clearUserScrollSettle();
      const userScrollSessionActive = userScrollSessionRef.current;
      userScrollSessionRef.current = false;
      transitionEndFollow({
        type: "user-scroll-end",
        // With no momentum, preserve the finger-release position. Streaming
        // growth during the native momentum-detection window must not turn a
        // release at the live edge into an opt-out from follow.
        isAtEnd: releaseIsAtEnd ?? props.listRef.current?.getState().isAtEnd ?? false,
        userScrollSessionActive,
      });
    },
    [clearUserScrollSettle, props.listRef, transitionEndFollow],
  );
  // Finger-lift velocity is not a reliable momentum signal: a gentle fling
  // can report zero and still decelerate. Give native momentum a short window
  // to announce itself; if it does, onMomentumScrollBegin cancels this fallback
  // and the session survives until the settled momentum-end position. This
  // mirrors the native-event handoff used by the home thread list's scroll gate.
  const handleScrollEndDrag = useCallback(() => {
    clearUserScrollSettle();
    const releaseIsAtEnd = props.listRef.current?.getState().isAtEnd ?? false;
    userScrollSettleTimerRef.current = setTimeout(() => finishUserScroll(releaseIsAtEnd), 160);
  }, [clearUserScrollSettle, finishUserScroll, props.listRef]);
  const handleMomentumScrollBegin = useCallback(() => {
    if (userScrollSessionRef.current) {
      clearUserScrollSettle();
    }
  }, [clearUserScrollSettle]);
  const handleMomentumScrollEnd = useCallback(() => {
    finishUserScroll();
  }, [finishUserScroll]);

  useEffect(() => clearUserScrollSettle, [clearUserScrollSettle]);

  const handleViewportLayout = useCallback((event: LayoutChangeEvent) => {
    const nextWidth = Math.round(event.nativeEvent.layout.width);
    const nextHeight = Math.round(event.nativeEvent.layout.height);
    setViewportWidth((current) => (Math.abs(current - nextWidth) > 1 ? nextWidth : current));
    setViewportHeight((current) => (Math.abs(current - nextHeight) > 1 ? nextHeight : current));
  }, []);

  // Thread identity is env-scoped: two environments can hold the same
  // ThreadId, and keying resets (or the list mount) on the bare id would
  // carry stale scroll/follow state across an environment switch.
  const feedThreadKey = scopedThreadKey(props.environmentId, props.threadId);
  // Virtualized groups can unmount without losing the reader's place. This cache
  // belongs to this thread view only and never causes per-scroll React updates.
  const workGroupScrollPositions = useMemo(
    () => new Map<string, ThreadWorkGroupScrollPosition>(),
    [feedThreadKey],
  );

  useEffect(() => {
    reportHeaderMaterialVisibility(false);
  }, [feedThreadKey, reportHeaderMaterialVisibility]);

  // A thread switch opens pinned to the end; a send explicitly returns to the
  // live edge (ThreadDetailScreen scrolls the new message into place). Both
  // re-arm follow regardless of where the user had scrolled before.
  useEffect(() => {
    clearUserScrollSettle();
    userScrollSessionRef.current = false;
    transitionEndFollow({ type: "reset" });
  }, [clearUserScrollSettle, feedThreadKey, transitionEndFollow]);
  useEffect(() => {
    if (props.submittedMessageId !== null) {
      clearUserScrollSettle();
      userScrollSessionRef.current = false;
      transitionEndFollow({ type: "reset" });
    }
  }, [clearUserScrollSettle, props.submittedMessageId, transitionEndFollow]);

  const expandedWorkGroupIds = useMemo(() => {
    const ids = new Set<string>();
    for (const [groupId, expanded] of Object.entries(expandedWorkGroups)) {
      if (expanded) {
        ids.add(groupId);
      }
    }
    return ids;
  }, [expandedWorkGroups]);
  const presentedFeed = useMemo(
    () =>
      appendPendingThreadMessages(
        deriveThreadFeedPresentation(
          props.feed,
          props.latestTurn,
          expandedTurnIds,
          expandedWorkGroupIds,
          props.activeWorkStartedAt,
          { keepLatestTurnOpen: true, collapsedTurnIds },
        ),
        props.feed,
        props.queuedMessages,
      ),
    [
      props.queuedMessages,
      expandedTurnIds,
      collapsedTurnIds,
      expandedWorkGroupIds,
      props.activeWorkStartedAt,
      props.feed,
      props.latestTurn,
    ],
  );
  const working = props.activeWorkStartedAt !== null;
  const { entries: chatterFeed, memberIds: chatterMemberIds } = useMemo(
    () => groupAgentChatter(presentedFeed, { overrides: agentChatterOverrides, working }),
    [presentedFeed, agentChatterOverrides, working],
  );
  const feedPullRequests = useThreadFeedPullRequests(
    useMemo(
      () => ({ environmentId: props.environmentId, threadId: props.threadId }),
      [props.environmentId, props.threadId],
    ),
  );
  const renderedFeed = useMemo(
    () => insertPullRequestFeedEntries(chatterFeed, feedPullRequests),
    [chatterFeed, feedPullRequests],
  );
  // "Your last message" chip: shown while the user's last message has scrolled
  // out of view above. LegendList reports viewable rows only when membership
  // changes, so keep the first viewable row's id and resolve its index against
  // the current list (folding a group shifts indices without changing membership).
  const [firstViewableId, setFirstViewableId] = useState<string | null>(null);
  const handleViewableItemsChanged = useCallback(
    (info: { readonly viewableItems: ReadonlyArray<{ readonly key: string }> }) => {
      setFirstViewableId(info.viewableItems[0]?.key ?? null);
    },
    [],
  );
  const lastUserMessageIndex = useMemo(
    () => findLastUserMessageIndex(renderedFeed),
    [renderedFeed],
  );
  const showLastMessageChip = useMemo(
    () =>
      lastUserMessageIndex >= 0 &&
      firstViewableId !== null &&
      renderedFeed.findIndex((entry) => entry.id === firstViewableId) > lastUserMessageIndex,
    [firstViewableId, lastUserMessageIndex, renderedFeed],
  );
  const setupAnchorIndex = renderedFeed.findIndex(
    (entry) => entry.type === "message" && entry.message.role === "user",
  );
  // The empty↔filled key below remounts the list and resets its imperative
  // content-inset override. Seed the fresh instance synchronously with the
  // current overlay height before the scroll integration's next reaction;
  // on Android the declarative contentInset floor covers this same window.
  // The thinking row a running thread shows while its messages load is not
  // content: the list must still remount, and so open at the end, when they
  // arrive.
  const listMountKey = `${feedThreadKey}:${renderedFeed.some((entry) => entry.type !== "thinking") ? "filled" : "empty"}`;
  useLayoutEffect(() => {
    const bottom = props.contentInsetEndAdjustment.value;
    if (bottom > 0) {
      props.listRef.current?.reportContentInset({ bottom });
    }
  }, [listMountKey, props.contentInsetEndAdjustment, props.listRef]);

  const anchoredEndSpace = useMemo(
    () =>
      resolveChatListAnchoredEndSpace(
        renderedFeed,
        props.anchorMessageId,
        (entry) => (entry.type === "message" && entry.message.role === "user" ? entry.id : null),
        { anchorOffset: anchorTopInset + CHAT_LIST_ANCHOR_OFFSET },
      ),
    [renderedFeed, props.anchorMessageId, anchorTopInset],
  );
  const terminalAssistantMessageIds = useMemo(() => {
    const terminalIdsByTurn = new Map<TurnId, string>();
    for (const entry of props.feed) {
      if (entry.type === "message" && entry.message.role === "assistant" && entry.message.turnId) {
        terminalIdsByTurn.set(entry.message.turnId, entry.message.id);
      }
    }
    return new Set(terminalIdsByTurn.values());
  }, [props.feed]);
  useEffect(() => {
    const previous = previousLatestTurnRef.current;
    previousLatestTurnRef.current = props.latestTurn;
    if (!props.latestTurn || !previous) {
      return;
    }
    if (props.latestTurn.turnId === previous.turnId) {
      if (previous.state === "running" && props.latestTurn.state === "interrupted") {
        const interruptedTurnId = props.latestTurn.turnId;
        setInteractionState((current) => ({
          ...current,
          expandedTurnIds: new Set(current.expandedTurnIds).add(interruptedTurnId),
        }));
      }
      return;
    }
    setInteractionState((current) => {
      if (!current.expandedTurnIds.has(previous.turnId)) {
        return current;
      }
      const next = new Set(current.expandedTurnIds);
      next.delete(previous.turnId);
      return { ...current, expandedTurnIds: next };
    });
  }, [props.latestTurn]);

  useEffect(() => {
    return () => {
      if (copyFeedbackTimeoutRef.current) {
        clearTimeout(copyFeedbackTimeoutRef.current);
      }
      if (disclosureSettleFrameRef.current !== null) {
        cancelAnimationFrame(disclosureSettleFrameRef.current);
      }
      if (disclosureSettleSecondFrameRef.current !== null) {
        cancelAnimationFrame(disclosureSettleSecondFrameRef.current);
      }
    };
  }, []);

  const settleDisclosureAfterLayout = useCallback(() => {
    if (disclosureSettleFrameRef.current !== null) {
      cancelAnimationFrame(disclosureSettleFrameRef.current);
    }
    if (disclosureSettleSecondFrameRef.current !== null) {
      cancelAnimationFrame(disclosureSettleSecondFrameRef.current);
    }
    disclosureSettleFrameRef.current = requestAnimationFrame(() => {
      disclosureSettleSecondFrameRef.current = requestAnimationFrame(() => {
        // A disclosure can leave the reader above the end without a drag.
        // Reconcile follow before a later layout or resume can re-pin it.
        const listState = props.listRef.current?.getState();
        if (listState) {
          transitionEndFollow({
            type: "disclosure-settled",
            isAtEnd: listState.isAtEnd,
            userScrollSessionActive: userScrollSessionRef.current,
          });
        }
        disclosureAnchorKeyRef.current = null;
        setDisclosureToggleSettling(false);
        disclosureSettleFrameRef.current = null;
        disclosureSettleSecondFrameRef.current = null;
      });
    });
  }, [props.listRef, transitionEndFollow]);

  const suspendEndScrollMaintenanceForDisclosure = useCallback((anchorKey: string | null) => {
    disclosureAnchorKeyRef.current = anchorKey;
    setDisclosureToggleSettling(true);
  }, []);

  // Start the quiet-frame countdown after React has committed the disclosure.
  // Every measured item-size change restarts it, so end maintenance cannot
  // wake between the data mutation and LegendList's final layout correction.
  useLayoutEffect(() => {
    if (disclosureAnchorKeyRef.current !== null) {
      settleDisclosureAfterLayout();
    }
  }, [
    expandedTurnIds,
    collapsedTurnIds,
    expandedWorkGroups,
    expandedWorkRows,
    expandedReasoningMessageIds,
    settleDisclosureAfterLayout,
  ]);

  const handleItemSizeChanged = useCallback(() => {
    if (disclosureAnchorKeyRef.current !== null) {
      settleDisclosureAfterLayout();
    }
  }, [settleDisclosureAfterLayout]);

  const shouldRestoreVisibleContentPosition = useCallback((entry: RenderedFeedEntry) => {
    const disclosureAnchorKey = disclosureAnchorKeyRef.current;
    return disclosureAnchorKey === null || entry.id === disclosureAnchorKey;
  }, []);

  const maintainVisibleContentPosition = useMemo(
    () => ({
      data: true,
      size: true,
      shouldRestorePosition: shouldRestoreVisibleContentPosition,
    }),
    [shouldRestoreVisibleContentPosition],
  );

  const onCopyWorkRow = useCallback((rowId: string, value: string) => {
    copyTextWithHaptic(value, {
      target: "thread-work-row",
      feedback: "selection",
    });
    setInteractionState((current) => ({ ...current, copiedRowId: rowId }));
    if (copyFeedbackTimeoutRef.current) {
      clearTimeout(copyFeedbackTimeoutRef.current);
    }
    copyFeedbackTimeoutRef.current = setTimeout(() => {
      setInteractionState((current) =>
        current.copiedRowId === rowId ? { ...current, copiedRowId: null } : current,
      );
      copyFeedbackTimeoutRef.current = null;
    }, 1200);
  }, []);

  const onToggleWorkGroup = useCallback(
    (groupId: string, anchorKey: string) => {
      suspendEndScrollMaintenanceForDisclosure(anchorKey);
      setInteractionState((current) => ({
        ...current,
        expandedWorkGroups: {
          ...current.expandedWorkGroups,
          [groupId]: !(current.expandedWorkGroups[groupId] ?? false),
        },
      }));
    },
    [suspendEndScrollMaintenanceForDisclosure],
  );

  const onToggleWorkRow = useCallback(
    (rowId: string, anchorKey: string) => {
      suspendEndScrollMaintenanceForDisclosure(anchorKey);
      setInteractionState((current) => ({
        ...current,
        expandedWorkRows: {
          ...current.expandedWorkRows,
          [rowId]: !(current.expandedWorkRows[rowId] ?? false),
        },
      }));
    },
    [suspendEndScrollMaintenanceForDisclosure],
  );

  const onToggleTurnFold = useCallback(
    (turnId: TurnId, open: boolean) => {
      suspendEndScrollMaintenanceForDisclosure(`turn-fold:${turnId}`);
      setInteractionState((current) => {
        const expanded = new Set(current.expandedTurnIds);
        const collapsed = new Set(current.collapsedTurnIds);
        if (open) {
          expanded.delete(turnId);
          collapsed.add(turnId);
        } else {
          expanded.add(turnId);
          collapsed.delete(turnId);
        }
        return { ...current, expandedTurnIds: expanded, collapsedTurnIds: collapsed };
      });
    },
    [suspendEndScrollMaintenanceForDisclosure],
  );

  const onToggleAgentChatter = useCallback(
    (groupId: string, expanded: boolean) => {
      suspendEndScrollMaintenanceForDisclosure(`agent-chatter:${groupId}`);
      setInteractionState((current) => ({
        ...current,
        agentChatterOverrides: { ...current.agentChatterOverrides, [groupId]: expanded },
      }));
    },
    [suspendEndScrollMaintenanceForDisclosure],
  );

  const onJumpToLastUserMessage = useCallback(() => {
    if (lastUserMessageIndex < 0) {
      return;
    }
    void Haptics.selectionAsync();
    // Leave follow first or maintainScrollAtEnd pulls the list straight back down.
    setEndFollow(false);
    void props.listRef.current
      ?.scrollToIndex({
        index: lastUserMessageIndex,
        viewPosition: 0,
        viewOffset: anchorTopInset + CHAT_LIST_ANCHOR_OFFSET,
        animated: true,
      })
      .catch(() => undefined);
  }, [anchorTopInset, lastUserMessageIndex, props.listRef, setEndFollow]);

  const onToggleReasoning = useCallback(
    (messageId: string) => {
      // Reasoning details use their own row within the expanded activity history.
      suspendEndScrollMaintenanceForDisclosure(messageId);
      setInteractionState((current) => {
        const next = new Set(current.expandedReasoningMessageIds);
        if (next.has(messageId)) {
          next.delete(messageId);
        } else {
          next.add(messageId);
        }
        return { ...current, expandedReasoningMessageIds: next };
      });
    },
    [suspendEndScrollMaintenanceForDisclosure],
  );

  const onPressPreview = useCallback((source: FilePreviewSource) => {
    setExpandedFile((current) => current ?? source);
  }, []);
  const onPressVideo = useCallback(
    (attachment: ChatFileAttachment, sourceIdentifier: string) => {
      setExpandedVideo(
        (current) =>
          current ??
          attachmentVideoPreviewSource(props.environmentId, attachment, sourceIdentifier),
      );
    },
    [props.environmentId],
  );

  // Rows whose height is known before they ever render. Without this, every
  // row above the viewport is assumed to be estimatedItemSize tall, and
  // scrolling up through unmeasured content corrects each row's height as it
  // mounts — the feed visibly jumps. Fixed sizes make the small chrome rows
  // exact; message rows stay undefined and use LegendList's per-type running
  // average once one of their type has been measured.
  const getFixedItemSize = useCallback(
    (entry: RenderedFeedEntry) => {
      if (entry.type === "html-render") {
        return htmlRenderRowHeight(htmlRenderFrameHeight(entry.render, windowWidth));
      }
      if (workRowSizing.fixedRowHeight === undefined) {
        return undefined;
      }
      switch (entry.type) {
        case "message":
          // A collapsed reasoning row is the same chrome as a work toggle.
          return entry.message.role === "reasoning" && !expandedReasoningMessageIds.has(entry.id)
            ? WORK_GROUP_TOGGLE_HEIGHT
            : undefined;
        case "turn-fold":
          return TURN_FOLD_HEIGHT;
        case "work-toggle":
          // A live thought wraps up to four lines, so that row measures itself.
          return entry.thought ? undefined : WORK_GROUP_TOGGLE_HEIGHT;
        case "thinking":
          return WORK_GROUP_TOGGLE_HEIGHT;
        case "activity-group":
          if (isDividerActivityGroup(entry)) {
            return undefined;
          }
          // Expanded rows append a variable detail block — fall back to
          // measurement for those groups.
          return entry.activities.some((activity) => expandedWorkRows[activity.id])
            ? undefined
            : collapsedWorkLogHeight(entry.activities);
        default:
          return undefined;
      }
    },
    [expandedReasoningMessageIds, expandedWorkRows, workRowSizing.fixedRowHeight],
  );

  // Disclosures can mount existing offscreen rows as well as new work rows.
  // Fade those in after movement; never retain removed rows over replacements.
  const renderItem = useCallback(
    (info: { item: RenderedFeedEntry; index: number }) => (
      <Animated.View
        key={info.item.id}
        // Rows inside an open agent-chatter group hang off a thin rule.
        className={
          chatterMemberIds.has(info.item.id)
            ? "ml-1.5 border-l border-border-subtle pl-3"
            : undefined
        }
        entering={disclosureToggleSettling ? THREAD_FEED_DISCLOSURE_ENTER_TRANSITION : undefined}
      >
        <ThreadMediaVisibility>
          {renderFeedEntry(info, {
            environmentId: props.environmentId,
            threadId: props.threadId,
            dispatchingMessageId: props.dispatchingMessageId,
            undeliveredMessages: props.undeliveredMessages,
            onEditPendingMessage: props.onEditPendingMessage,
            copiedRowId,
            expandedWorkRows,
            expandedReasoningMessageIds,
            workRowSizing,
            workGroupScrollPositions,
            terminalAssistantMessageIds,
            unsettledTurnId,
            isWorking: props.activeWorkStartedAt !== null,
            onCopyWorkRow,
            onToggleWorkGroup,
            onToggleWorkRow,
            onToggleTurnFold,
            onToggleAgentChatter,
            onToggleReasoning,
            onPressPreview,
            onPressVideo,
            markdownLinkHandlers,
            renderMarkdownImage,
            renderViewedImage,
            iconSubtleColor,
            screenColor,
            userBubbleColor,
            markdownStyles,
            reviewCommentColors,
            reviewCommentBubbleWidth,
            themeAppearance,
            userBubbleMaxWidth,
            markdownContentWidth,
            skills: props.skills,
            workspaceRoot: props.workspaceRoot,
            onUseArtifactTemplate: props.onUseArtifactTemplate,
          })}
          {props.worktreeSetup && info.index === setupAnchorIndex ? (
            <WorktreeSetupCard key={props.threadId} {...props.worktreeSetup} />
          ) : props.setupWorkingStartedAt && info.index === setupAnchorIndex ? (
            <WorktreeWorkingHeader startedAt={props.setupWorkingStartedAt} />
          ) : null}
        </ThreadMediaVisibility>
      </Animated.View>
    ),
    [
      chatterMemberIds,
      props.worktreeSetup,
      props.setupWorkingStartedAt,
      props.threadId,
      setupAnchorIndex,
      props.dispatchingMessageId,
      props.undeliveredMessages,
      props.onEditPendingMessage,
      copiedRowId,
      disclosureToggleSettling,
      expandedWorkRows,
      expandedReasoningMessageIds,
      workRowSizing,
      workGroupScrollPositions,
      terminalAssistantMessageIds,
      unsettledTurnId,
      props.activeWorkStartedAt,
      iconSubtleColor,
      screenColor,
      userBubbleColor,
      markdownStyles,
      reviewCommentColors,
      reviewCommentBubbleWidth,
      themeAppearance,
      userBubbleMaxWidth,
      markdownContentWidth,
      onCopyWorkRow,
      markdownLinkHandlers,
      onPressPreview,
      onPressVideo,
      onToggleAgentChatter,
      onToggleReasoning,
      onToggleTurnFold,
      onToggleWorkGroup,
      onToggleWorkRow,
      props.environmentId,
      props.onUseArtifactTemplate,
      props.skills,
      props.workspaceRoot,
      renderMarkdownImage,
      renderViewedImage,
    ],
  );

  if (props.contentPresentation.kind === "unavailable" && props.queuedMessages.length === 0) {
    return (
      <ThreadFeedPlaceholder
        title={props.contentPresentation.title}
        detail={props.contentPresentation.detail}
        topInset={topContentInset}
        bottomInset={bottomContentInset}
        horizontalPadding={horizontalPadding}
      />
    );
  }

  return (
    <PresentationSource identifier={fileShareSourceIdentifier} style={{ flex: 1 }}>
      <View className="flex-1" onLayout={handleViewportLayout}>
        <View className="flex-1">
          <KeyboardAwareLegendList
            ref={props.listRef}
            // The empty↔filled key remounts the list when messages first
            // arrive. LegendList's maintainScrollAtEnd calls scrollToEnd(),
            // which is blind to UIKit's adjustedContentInset — inserting into
            // an already-attached list under a transparent header can pin
            // short content at offset 0 (one header-height too high). A fresh
            // mount positions during attach, where UIKit applies the inset.
            key={listMountKey}
            style={{ flex: 1 }}
            // RN 0.81+ drops touches inside the contentInset area
            // (facebook/react-native#54123); the anchored end space after a send
            // is pure inset, so without this the blank region can't be scrolled.
            applyWorkaroundForContentInsetHitTestBug
            contentInsetAdjustmentBehavior={usesNativeAutomaticInsets ? "automatic" : "never"}
            automaticallyAdjustsScrollIndicatorInsets={usesNativeAutomaticInsets}
            {...(usesNativeAutomaticInsets
              ? {
                  // Do NOT pass a manual `contentInset` here. Like the Home
                  // ScrollView, we rely purely on `contentInsetAdjustmentBehavior:
                  // "automatic"` so UIKit derives the top inset from the transparent
                  // header. A manual contentInset (which LegendList consumes into its
                  // own layout math) collapses the scroll view's adjustedContentInset
                  // top to 0, leaving the iOS 26/27 scroll-edge effect no region to
                  // render into — which is why the header blur was missing on threads.
                  scrollIndicatorInsets: { top: 0, left: 0, right: 0, bottom: 0 },
                }
              : { scrollIndicatorInsets: { top: topContentInset, bottom: 0 } })}
            {...(anchoredEndSpace ? { anchoredEndSpace } : {})}
            contentInsetEndAdjustment={props.contentInsetEndAdjustment}
            // ViewCode patched @legendapp/list 3.3.5 with start/static inset adjustments; the
            // upstream 3.9.0 the merge brought has no such props until that patch is ported.
            // Android: the composer overlay only exists as the keyboard
            // integration's animated bottom padding, which the list's scroll
            // math cannot see until the inset reports above land — and those
            // arrive via runOnJS, racing the remounted list's one-shot initial
            // scroll-at-end. Seed the estimated overlay height as a declarative
            // contentInset floor: LegendList consumes it in JS math only
            // (Android's ScrollView has no native contentInset prop) and the
            // first reported override REPLACES it instead of adding to it.
            // Not on iOS: there the prop would reach UIKit and inset natively
            // on top of the animated padding.
            {...(initialContentInset ? { contentInset: initialContentInset } : {})}
            // The keyboard integration's offset math (end pinning, max scroll)
            // must add the same UIKit-added extra, or its keyboard-open end
            // targets land one safe-area short of the true resting offset.
            adjustedInsetCompensation={usesNativeAutomaticInsets ? insets.bottom : 0}
            freeze={props.freeze}
            // Follow the measured end immediately. Animating toward an estimated
            // end races row measurement when a pending message is acknowledged.
            maintainScrollAtEnd={
              disclosureToggleSettling || !endFollowEnabled
                ? false
                : {
                    animated: false,
                    on: {
                      dataChange: true,
                      itemLayout: true,
                      layout: true,
                    },
                  }
            }
            maintainVisibleContentPosition={
              endFollowEnabled && !disclosureToggleSettling ? false : maintainVisibleContentPosition
            }
            data={renderedFeed}
            extraData={listAppearanceData}
            renderItem={renderItem}
            viewabilityConfig={THREAD_MEDIA_VIEWABILITY_CONFIG}
            onViewableItemsChanged={handleViewableItemsChanged}
            keyExtractor={(entry) => entry.id}
            getItemType={getFeedItemType}
            getFixedItemSize={getFixedItemSize}
            // Virtualized rows must move with their measurements. Native layout
            // transitions can retain stale positions during sync, even at duration 0.
            onItemSizeChanged={handleItemSizeChanged}
            // Measure rows well before they scroll into view so estimate→actual
            // corrections land offscreen instead of under the user's finger.
            drawDistance={500}
            keyboardShouldPersistTaps="always"
            keyboardDismissMode="none"
            keyboardLiftBehavior="whenAtEnd"
            // Seed the list's scroll math with the real viewport before its own
            // onLayout: the empty→filled remount can then tell at mount that
            // short content underflows the viewport and skip programmatic
            // positioning entirely (any offset write during screen attach races
            // UIKit's adjustedContentInset application and lands high or low).
            {...(viewportHeight > 0 && viewportWidth > 0
              ? { estimatedListSize: { height: viewportHeight, width: viewportWidth } }
              : {})}
            // RN's native scrollTo command clamps targets to a floor of
            // -contentInset.top using the RAW inset — under automatic insets the
            // header inset only exists in adjustedContentInset, so scrolls to
            // negative offsets (content top below the transparent header) get
            // clamped to 0. This prop disables that clamp; UIKit still bounces
            // user overscroll back to the adjusted rest position.
            scrollToOverflowEnabled
            estimatedItemSize={180}
            // Chat-style bottom alignment: when a thread is shorter than the
            // viewport, pad above the content so messages rest just above the
            // composer instead of under the header. No effect on threads that
            // overflow the viewport (the padding clamps to zero).
            alignItemsAtEnd
            initialScrollAtEnd
            onScroll={handleScroll}
            onScrollBeginDrag={handleScrollBeginDrag}
            onScrollEndDrag={handleScrollEndDrag}
            onMomentumScrollBegin={handleMomentumScrollBegin}
            onMomentumScrollEnd={handleMomentumScrollEnd}
            scrollEventThrottle={16}
            ListHeaderComponent={
              <>
                {usesNativeAutomaticInsets ? null : <View style={{ height: topContentInset }} />}
                {setupAnchorIndex < 0 && props.worktreeSetup ? (
                  <WorktreeSetupCard key={props.threadId} {...props.worktreeSetup} />
                ) : null}
                {props.loadEarlier != null ? (
                  <LoadEarlierTurnsButton
                    environmentId={props.environmentId}
                    loading={props.loadEarlier.loading}
                    onLoadEarlier={props.loadEarlier.onLoadEarlier}
                  />
                ) : null}
              </>
            }
            contentContainerStyle={{
              paddingTop: 12,
              paddingHorizontal: contentHorizontalPadding,
            }}
          />
        </View>
        {showLastMessageChip ? (
          // The composer lives in a KeyboardStickyView, so the chip needs the
          // same translation or the keyboard covers it.
          <KeyboardStickyView
            enabled={props.lastMessageChipFollowsKeyboard ?? false}
            pointerEvents="box-none"
            style={StyleSheet.absoluteFill}
            offset={{ closed: 0, opened: 0 }}
          >
            <Animated.View
              pointerEvents="box-none"
              className="absolute inset-x-0 z-10 items-center"
              style={{ bottom: props.lastMessageChipBottomInset ?? bottomContentInset }}
              entering={LAST_MESSAGE_CHIP_ENTERING}
              exiting={LAST_MESSAGE_CHIP_EXITING}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Your last message"
                accessibilityHint="Scrolls up to the last message you sent."
                onPress={onJumpToLastUserMessage}
                className="h-8 flex-row items-center gap-1.5 rounded-full border border-border bg-glass-fallback px-3 shadow-md shadow-black/10 active:opacity-70"
              >
                <SymbolView
                  name="arrow.up"
                  size={12}
                  tintColor={iconSubtleColor}
                  type="monochrome"
                />
                <Text className="text-xs font-t3-medium text-foreground">Your last message</Text>
              </Pressable>
            </Animated.View>
          </KeyboardStickyView>
        ) : null}
        {presentedFeed.length === 0 &&
        !props.worktreeSetup &&
        props.activeWorkStartedAt === null &&
        props.contentPresentation.kind === "ready" ? (
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <ThreadFeedPlaceholder
              title="No conversation yet"
              detail="Ask the agent to inspect the repo, run a command, or continue the active thread."
              topInset={topContentInset}
              bottomInset={bottomContentInset}
              horizontalPadding={horizontalPadding}
            />
          </View>
        ) : null}
        <VideoPreviewModal source={expandedVideo} onRequestClose={() => setExpandedVideo(null)} />
        <FilePreviewModal source={expandedFile} onRequestClose={() => setExpandedFile(null)} />
      </View>
    </PresentationSource>
  );
});
