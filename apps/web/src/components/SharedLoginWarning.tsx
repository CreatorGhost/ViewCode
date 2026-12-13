import { T, Var } from "gt-react";

import { cn } from "~/lib/utils";

/** ViewCode: accounts signed in to one login read the same usage; say so where it shows. */
export function SharedLoginWarning(props: {
  readonly displayName: string;
  readonly sharesLoginWith: ReadonlyArray<string> | undefined;
  readonly className?: string;
}) {
  if (!props.sharesLoginWith?.length) return null;
  return (
    <span data-shared-login-warning="" className={cn("text-warning-foreground", props.className)}>
      <T>
        <Var>{props.displayName}</Var> is signed in to the same account as{" "}
        <Var>{props.sharesLoginWith.join(", ")}</Var>, so they show the same usage. Sign one of them
        in with a different account in Settings → Providers.
      </T>
    </span>
  );
}
