import { assert, it } from "@effect/vitest";
import * as Option from "effect/Option";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";

import * as AzureDevOpsSourceControlProvider from "./AzureDevOpsSourceControlProvider.ts";

// ViewCode: Azure DevOps also signs in with a personal access token that `az account show` cannot
// see, so reporting signed out would lock token users out of every Azure DevOps action.
it("leaves a missing `az login` unverified, since a token may sign Azure DevOps in instead", () => {
  const auth = AzureDevOpsSourceControlProvider.discovery.parseAuth({
    exitCode: ChildProcessSpawner.ExitCode(1),
    stdout: "",
    stderr: "ERROR: Please run 'az login' to setup account.\n",
  });

  assert.strictEqual(auth.status, "unknown");
  assert.match(Option.getOrThrow(auth.detail), /az devops login/);
});
