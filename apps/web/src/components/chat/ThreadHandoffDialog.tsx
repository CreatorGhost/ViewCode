import { useAtomValue } from "@effect/atom-react";
import { managedCapabilityDenial } from "@t3tools/client-runtime/contract-labels";
import { linkBatchFailureLabel, linkWithMintedCode } from "@t3tools/client-runtime/link-batch";
import { defaultHandoffTarget } from "@t3tools/client-runtime/state/peerLinks";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { AuthAccessWriteScope } from "@t3tools/contracts/auth";
import type { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { viewCodeThreadState } from "@t3tools/client-runtime/viewcodeThreadAtoms";
import * as Option from "effect/Option";
import * as Result from "effect/Result";
import { Link } from "@tanstack/react-router";
import { T, useGT, useMessages } from "gt-react";
import { useRef, useState } from "react";

import { useOwnerWindow } from "~/lib/ownerWindow";
import { useEnvironmentLabel } from "~/state/environments";
import { useManagedPolicy } from "~/state/managedPolicy";
import { peerLinkEnvironment, useLinkableMachines } from "~/state/peerLinks";
import { mintPairingCodeOn } from "~/state/peerPairingCode";
import { useEnvironmentQuery } from "~/state/query";
import { useEnvironmentScope } from "~/state/session";
import {
  openThreadHandoffDialog,
  threadHandoffDialog,
  threadHandoffEnvironment,
} from "~/state/threadHandoff";
import { useEnvironmentThread } from "~/state/threads";
import { useAtomCommand } from "~/state/use-atom-command";
import { openConnectDeviceDialog } from "../connectPhone/ConnectPhoneDialog";
import { DialogWindow } from "../DialogWindow";
import { stackedThreadToast, toastManager } from "../ui/toast";
import {
  chatHasAttachments,
  HANDOFF_LINK_ACCESS,
  handoffLinkBlock,
  handoffLinkBlockLabel,
  handoffTiles,
  revealMainWindowFrom,
} from "./ThreadHandoffDialog.logic";
import { type HandoffLinkStop, ThreadHandoffDialogView } from "./ThreadHandoffDialogView";
import { useHandoffProject } from "./useHandoffProject";

export function ThreadHandoffDialogHost() {
  const request = useAtomValue(threadHandoffDialog.atom);
  if (request === null) return null;
  const close = () => threadHandoffDialog.close(request);
  return (
    <DialogWindow key={request.id} onWindowClosed={close}>
      <ThreadHandoffDialog
        threadRef={request.threadRef}
        initialTarget={request.target ?? null}
        onClose={close}
      />
    </DialogWindow>
  );
}

function ThreadHandoffDialog({
  threadRef,
  initialTarget,
  onClose,
}: {
  readonly threadRef: ScopedThreadRef;
  readonly initialTarget: EnvironmentId | null;
  readonly onClose: () => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const view = useOwnerWindow();
  const sourceLabel = useEnvironmentLabel(threadRef.environmentId) ?? gt`this computer`;
  const targets = useEnvironmentQuery(
    threadHandoffEnvironment.options({
      environmentId: threadRef.environmentId,
      input: { threadId: threadRef.threadId },
    }),
  );
  const machines = useLinkableMachines(threadRef.environmentId, true);
  const leavesAttachments = chatHasAttachments(
    Option.getOrNull(
      viewCodeThreadState(useEnvironmentThread(threadRef.environmentId, threadRef.threadId)).data,
    )?.messages ?? [],
  );
  const start = useAtomCommand(threadHandoffEnvironment.start, { reportFailure: false });
  const link = useAtomCommand(peerLinkEnvironment.link, { reportFailure: false });
  const canLink = useAtomValue(peerLinkEnvironment.link.permissionAtom(threadRef.environmentId));
  const [picked, setPicked] = useState<EnvironmentId | null>(initialTarget);
  const [linking, setLinking] = useState<{
    readonly environmentId: EnvironmentId;
    readonly busy: boolean;
    readonly error: string | null;
  } | null>(null);
  const options = targets.data?.options ?? [];
  const tiles = handoffTiles(options, machines);
  const chosen = defaultHandoffTarget(options, picked);
  const selected = tiles.find(
    (tile) => tile.environmentId === (picked ?? chosen?.environmentId ?? null),
  );
  const needsProject = chosen?.projectSelectionRequired === true;
  const project = useHandoffProject(
    threadRef,
    chosen?.environmentId,
    needsProject,
    false,
    chosen?.projectChoices,
  );
  const toLink = tiles.find(
    (tile) => linking !== null && tile.environmentId === linking.environmentId,
  )?.unlinked;
  const canMint = useEnvironmentScope(toLink?.environmentId ?? null, AuthAccessWriteScope);
  // The link is a pairing code created on the other computer, which its policy can refuse.
  const policyDenial = managedCapabilityDenial(
    useManagedPolicy(toLink?.environmentId),
    "remoteClients",
    m,
  );
  // A ref, not state: two clicks in one frame both read the same state.
  const linkInFlight = useRef(false);

  const settingsLink = (
    <Link
      to="/settings/connections"
      hash="linked-environments"
      className="underline"
      onClick={() => {
        revealMainWindowFrom(view, window);
        onClose();
      }}
    >
      <T>Open Linked environments</T>
    </Link>
  );

  // The move outlasts the dialog: the thread's own notice shows how it goes.
  const move = (target: { environmentId: EnvironmentId; label: string }, projectId?: ProjectId) => {
    onClose();
    void start({
      environmentId: threadRef.environmentId,
      input: {
        threadId: threadRef.threadId,
        environmentId: target.environmentId,
        ...(projectId === undefined ? {} : { projectId }),
      },
    }).then((result) => {
      if (result._tag !== "Failure" || isAtomCommandInterrupted(result)) return;
      const error = squashAtomCommandFailure(result);
      // A computer linked a moment ago was never asked which project the chat lands in:
      // the dialog comes back with it picked and that question showing.
      if (
        projectId === undefined &&
        typeof error === "object" &&
        error !== null &&
        "reason" in error &&
        error.reason === "project_required"
      ) {
        openThreadHandoffDialog(threadRef, target.environmentId);
        return;
      }
      toastManager.add(
        stackedThreadToast({
          type: "error",
          title: gt`Could not move the chat to ${{ machine: target.label }}`,
          ...(error instanceof Error ? { description: error.message } : {}),
        }),
      );
    });
  };

  // Runs only from "Allow and move": the one place a link is granted from this dialog.
  const allowAndMove = async () => {
    if (toLink == null || linking === null || linking.busy || linkInFlight.current) return;
    linkInFlight.current = true;
    setLinking({ ...linking, busy: true, error: null });
    const outcome = await linkWithMintedCode({
      machine: toLink,
      access: HANDOFF_LINK_ACCESS,
      mint: mintPairingCodeOn,
      link: async (input) => {
        const result = await link({ environmentId: threadRef.environmentId, input });
        return result._tag === "Success"
          ? Result.succeed(result.value)
          : Result.fail(squashAtomCommandFailure(result));
      },
    });
    linkInFlight.current = false;
    if (outcome.kind === "failed") {
      setLinking({
        ...linking,
        busy: false,
        error: outcome.detail ?? linkBatchFailureLabel(outcome.failure, m),
      });
      return;
    }
    targets.refresh();
    move(toLink);
  };

  const block = toLink == null ? null : handoffLinkBlock({ canLink, canMint, machine: toLink });
  const stop: HandoffLinkStop | null =
    policyDenial !== undefined
      ? { kind: "policy", message: policyDenial }
      : block !== null
        ? { kind: "manual", message: `${handoffLinkBlockLabel(block, m)}.`, settings: settingsLink }
        : null;

  return (
    <ThreadHandoffDialogView
      source={sourceLabel}
      loading={targets.data === null && targets.error === null}
      error={targets.data === null ? targets.error : null}
      tiles={tiles}
      selected={selected?.environmentId ?? null}
      onSelect={(tile) => {
        if (tile.unlinked !== null) {
          setLinking({ environmentId: tile.environmentId, busy: false, error: null });
        } else setPicked(tile.environmentId);
      }}
      onAdd={() => {
        // The connect dialog lives in the main window only.
        revealMainWindowFrom(view, window);
        onClose();
        openConnectDeviceDialog({ device: "computer", direction: "join" });
      }}
      detail={
        selected?.option == null ? null : (
          <>
            {selected.option.reason === null ? null : (
              <p className="text-muted-foreground text-xs">
                {selected.option.reason}{" "}
                {selected.status === "expired" || selected.status === "read-only"
                  ? settingsLink
                  : null}
              </p>
            )}
            {selected.environmentId === chosen?.environmentId ? (
              <>
                {project.picker}
                <p className="text-muted-foreground text-xs">
                  <T>
                    Moves the chat and its code, unpushed commits and uncommitted changes included.
                    This copy becomes read-only.
                  </T>
                </p>
                {leavesAttachments ? (
                  <p className="text-muted-foreground text-xs">
                    <T>Images and files stay on this computer.</T>
                  </p>
                ) : null}
              </>
            ) : null}
          </>
        )
      }
      primaryLabel={
        project.clone
          ? gt`Add project and move`
          : chosen === undefined
            ? gt`Move chat`
            : gt`Move to ${{ machine: chosen.label }}`
      }
      primaryDisabled={
        chosen === undefined ||
        selected?.environmentId !== chosen.environmentId ||
        (needsProject && !project.projectId && !project.clone)
      }
      onPrimary={() => {
        if (chosen === undefined) return;
        if (project.clone) project.clone((projectId) => move(chosen, projectId));
        else move(chosen, project.projectId);
      }}
      confirm={
        linking === null || toLink == null
          ? null
          : {
              target: toLink.label,
              stop,
              busy: linking.busy,
              error: linking.error,
              onAllow: () => void allowAndMove(),
              onBack: () => setLinking(null),
            }
      }
      onClose={onClose}
    />
  );
}
