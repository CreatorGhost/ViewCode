import {
  SourceControlProviderError,
  SourceControlProviderKind,
} from "@t3tools/contracts/sourceControl";
import * as SourceControlProvider from "@t3tools/source-control-core/server/SourceControlProvider";
import { normalizeGitRemoteUrl } from "@t3tools/shared/git";
import * as Effect from "effect/Effect";
import * as GitHubSshAlias from "./GitHubSshAlias.ts";
import * as GitHubAccountRouting from "./GitHubAccountRouting.ts";
import * as GitHubSourceControlProvider from "./GitHubSourceControlProvider.ts";
import {
  gitHubApiHostForRemote,
  parseGitHubRepositorySelector,
  parsePullRequestReference,
} from "./gitHubRepositoryResolution.ts";

export const make = Effect.gen(function* () {
  const provider = yield* GitHubSourceControlProvider.make;
  const route = yield* GitHubAccountRouting.make;
  const canonicalRemote = yield* GitHubSshAlias.make;
  const routed = Effect.fn("GitHubRoutedSourceControlProvider.routed")(function* <
    A,
    I extends {
      readonly cwd: string;
      readonly context?: SourceControlProvider.SourceControlProviderContext;
      readonly repository?: string;
      readonly reference?: string;
    },
  >(
    original: I,
    operation: string,
    use: (input: I) => Effect.Effect<A, SourceControlProviderError>,
  ) {
    const context = original.context;
    const remote =
      context === undefined ? undefined : yield* canonicalRemote(context.remoteUrl, original.cwd);
    const apiHost = remote === undefined ? undefined : gitHubApiHostForRemote(remote);
    const input =
      context === undefined || remote === undefined || apiHost === null || apiHost === undefined
        ? original
        : {
            ...original,
            context: {
              ...context,
              remoteUrl: remote,
              provider: { ...context.provider, baseUrl: `https://${apiHost}` },
            },
          };
    const effect = use(input);
    // A remote that does not name GitHub (an Enterprise server discovery claimed because gh is
    // signed in there) is read on the host its context carries, as the wrapped provider does.
    const host =
      apiHost ??
      (context === undefined
        ? "github.com"
        : (URL.parse(context.provider.baseUrl)?.host.toLowerCase() ?? "github.com"));
    const reference =
      input.reference === undefined ? null : parsePullRequestReference(input.reference);
    const normalized = remote === undefined ? null : normalizeGitRemoteUrl(remote);
    const locator =
      reference?.kind === "url"
        ? reference.locator
        : input.repository === undefined
          ? normalized === null
            ? null
            : parseGitHubRepositorySelector(normalized.slice(normalized.indexOf("/") + 1), host)
          : parseGitHubRepositorySelector(input.repository, host);
    if (locator === null) return yield* effect;
    return yield* route(
      { cwd: input.cwd, host: locator.host, repository: `${locator.owner}/${locator.name}` },
      effect,
    ).pipe(
      Effect.mapError((cause) =>
        cause._tag === "SourceControlProviderError"
          ? cause
          : new SourceControlProviderError({
              provider: SourceControlProviderKind.make("github"),
              operation,
              cwd: input.cwd,
              detail: cause.message,
              cause,
            }),
      ),
    );
  });

  return SourceControlProvider.SourceControlProvider.of({
    ...provider,
    listChangeRequests: Effect.fn("GitHubRoutedSourceControlProvider.listChangeRequests")(
      function* (input) {
        return yield* routed(input, "listChangeRequests", provider.listChangeRequests);
      },
    ),
    getChangeRequest: Effect.fn("GitHubRoutedSourceControlProvider.getChangeRequest")(
      function* (input) {
        return yield* routed(input, "getChangeRequest", provider.getChangeRequest);
      },
    ),
    createChangeRequest: Effect.fn("GitHubRoutedSourceControlProvider.createChangeRequest")(
      function* (input) {
        return yield* routed(input, "createChangeRequest", provider.createChangeRequest);
      },
    ),
    getRepositoryCloneUrls: Effect.fn("GitHubRoutedSourceControlProvider.getRepositoryCloneUrls")(
      function* (input) {
        return yield* routed(input, "getRepositoryCloneUrls", provider.getRepositoryCloneUrls);
      },
    ),
    getDefaultBranch: Effect.fn("GitHubRoutedSourceControlProvider.getDefaultBranch")(
      function* (input) {
        return yield* routed(input, "getDefaultBranch", provider.getDefaultBranch);
      },
    ),
    checkoutChangeRequest: Effect.fn("GitHubRoutedSourceControlProvider.checkoutChangeRequest")(
      function* (input) {
        return yield* routed(input, "checkoutChangeRequest", provider.checkoutChangeRequest);
      },
    ),
  });
});
