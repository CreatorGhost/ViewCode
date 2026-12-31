import { viewcodeProductPolicy } from "@t3tools/shared/viewcodeProductPolicy";
import { createFileRoute, redirect } from "@tanstack/react-router";

import { WrappedPage } from "../components/wrapped/WrappedPage";
import { markWrappedOpened } from "../state/wrappedNotice";

export const Route = createFileRoute("/wrapped")({
  // ViewCode: the recap is T3 Code's, down to its logo and rankings against T3 Code's users.
  beforeLoad: () => {
    if (!viewcodeProductPolicy.upstreamPromotions) throw redirect({ to: "/", replace: true });
  },
  onEnter: markWrappedOpened,
  component: WrappedPage,
});
