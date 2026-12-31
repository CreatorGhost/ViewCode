import { settlePromise, squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import { TriangleAlertIcon } from "lucide-react";
import { type ReactNode, useState } from "react";

import {
  desktopNetworkAccessStateAtom,
  refreshDesktopNetworkAccessState,
} from "~/state/desktopNetworkAccess";
import { usePrimaryEnvironmentId } from "~/state/environments";
import { useEnvironmentQuery } from "~/state/query";
import { describeTailscaleBlock, useTailscaleBlock } from "~/state/tailscaleAccess";
import { Alert, AlertDescription } from "../ui/alert";
import { Button } from "../ui/button";
import { Spinner } from "../ui/spinner";
import { type ConnectDevice, type PhoneEndpoint, resolveTailscaleView } from "./connectPhone.logic";

/**
 * The Tailscale tab. One button turns on Tailscale Serve (the same switch as
 * Settings → Connections) and the app restarts once; the QR then uses the
 * machine's tailnet HTTPS address. Only offered where the desktop found the CLI.
 */
export function TailscalePhone({
  device = "phone",
  renderQr,
  onBeforeRestart,
}: {
  readonly device?: ConnectDevice;
  readonly renderQr: (endpoint: PhoneEndpoint) => ReactNode;
  /** Called just before the restart, to leave a note for the relaunched app. */
  readonly onBeforeRestart: () => void;
}) {
  const network = useEnvironmentQuery(desktopNetworkAccessStateAtom).data;
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const tailscaleBlock = useTailscaleBlock(usePrimaryEnvironmentId());

  if (tailscaleBlock !== null) {
    return (
      <Alert variant="warning">
        <TriangleAlertIcon />
        <AlertDescription>
          {describeTailscaleBlock(tailscaleBlock)} Use Quick connect or Same Wi-Fi instead.
        </AlertDescription>
      </Alert>
    );
  }
  if (!network) {
    return (
      <div className="flex justify-center py-8">
        <Spinner />
      </div>
    );
  }
  const view = resolveTailscaleView({
    serveEnabled: network.serverExposureState.tailscaleServeEnabled,
    endpoints: network.advertisedEndpoints,
  });
  if (view.kind === "ready") return renderQr(view.endpoint);

  const turnOn = async () => {
    const bridge = window.desktopBridge;
    if (!bridge) return;
    setPending(true);
    setError(null);
    onBeforeRestart();
    const operation = await settlePromise(async () => {
      await bridge.setTailscaleServeEnabled({ enabled: true });
      refreshDesktopNetworkAccessState();
    });

    setPending(false);

    if (operation._tag === "Failure") {
      const cause = squashAtomCommandFailure(operation);
      setError(cause instanceof Error ? cause.message : "Could not turn on Tailscale.");
    }
  };

  return (
    <div className="space-y-3">
      {view.kind === "unavailable" ? (
        <Alert variant="warning">
          <TriangleAlertIcon />
          <AlertDescription>
            Tailscale is on in ViewCode but gave no address. Open Tailscale, sign in and connect,
            then try again.
          </AlertDescription>
        </Alert>
      ) : (
        <p className="text-sm">
          {device === "phone"
            ? "Reach this computer from your phone over your tailnet. ViewCode turns on Tailscale HTTPS and restarts once, then shows a code to scan."
            : "Reach this computer from another one on your tailnet. ViewCode turns on Tailscale HTTPS and restarts once, then shows a link to copy."}
        </p>
      )}
      {error ? (
        <Alert variant="error">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      {view.kind === "unavailable" ? (
        <Button variant="outline" onClick={refreshDesktopNetworkAccessState}>
          Try again
        </Button>
      ) : (
        <Button disabled={pending} onClick={() => void turnOn()}>
          {pending ? <Spinner size="sm" /> : null}
          Turn on Tailscale
        </Button>
      )}
    </div>
  );
}
