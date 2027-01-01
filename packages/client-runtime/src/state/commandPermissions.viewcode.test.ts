import {
  AuthAccessWriteScope,
  AuthOrchestrationOperateScope,
  AuthOrchestrationReadScope,
  AuthProvidersManageScope,
  AuthSettingsWriteScope,
} from "@t3tools/contracts/auth";
import { WS_METHODS } from "@t3tools/contracts/rpc";
import { describe, it } from "@effect/vitest";

import * as Story from "../../testkit/story/Story.ts";

const { Commands } = Story;

// ViewCode's own mutations are guarded like upstream's: each needs its scope on the destination
// environment, another environment's grant does not count, and a revoked grant is rechecked.
const VIEWCODE_MUTATIONS = [
  [WS_METHODS.agentsStop, AuthOrchestrationOperateScope],
  [WS_METHODS.agentsResume, AuthOrchestrationOperateScope],
  [WS_METHODS.agentsDiscard, AuthOrchestrationOperateScope],
  [WS_METHODS.usageResumeCancel, AuthOrchestrationOperateScope],
  [WS_METHODS.usageResumeNow, AuthOrchestrationOperateScope],
  [WS_METHODS.rockbotOpen, AuthOrchestrationOperateScope],
  [WS_METHODS.providerAccountAdd, AuthSettingsWriteScope],
  [WS_METHODS.providerAccountPrepareSignIn, AuthProvidersManageScope],
  [WS_METHODS.viewcodeRelaySetupStart, AuthAccessWriteScope],
  [WS_METHODS.viewcodeRelaySetupCancel, AuthAccessWriteScope],
  [WS_METHODS.viewcodeRelaySetupContinue, AuthAccessWriteScope],
  [WS_METHODS.viewcodeRelaySetupChooseAccount, AuthAccessWriteScope],
  [WS_METHODS.viewcodeRelayRemove, AuthAccessWriteScope],
  [WS_METHODS.pullRequestsStartReview, AuthOrchestrationOperateScope],
  [WS_METHODS.reviewStartFixThread, AuthOrchestrationOperateScope],
  [WS_METHODS.reviewStartLocal, AuthOrchestrationOperateScope],
  [WS_METHODS.reviewPostFindings, AuthOrchestrationOperateScope],
  [WS_METHODS.reviewRateFinding, AuthOrchestrationOperateScope],
  [WS_METHODS.reviewUndoFixes, AuthOrchestrationOperateScope],
  [WS_METHODS.reviewLearnStyle, AuthOrchestrationOperateScope],
  [WS_METHODS.reviewForgetLearnedStyle, AuthOrchestrationOperateScope],
  [WS_METHODS.reviewLearnSkill, AuthOrchestrationOperateScope],
  [WS_METHODS.reviewEditSkill, AuthOrchestrationOperateScope],
  [WS_METHODS.reviewForgetSkill, AuthOrchestrationOperateScope],
  [WS_METHODS.voiceModelsDownload, AuthOrchestrationOperateScope],
  [WS_METHODS.voiceModelsCancel, AuthOrchestrationOperateScope],
  [WS_METHODS.voiceModelsRemove, AuthOrchestrationOperateScope],
  [WS_METHODS.pushRegister, AuthOrchestrationReadScope],
  [WS_METHODS.pushUnregister, AuthOrchestrationReadScope],
  // Answering a secret request acts in the thread, as answering its other requests does.
  [WS_METHODS.secretsAnswerRequest, AuthOrchestrationOperateScope],
] as const;

describe("ViewCode command permissions", () => {
  it.effect("guards each ViewCode mutation by its destination grant", () => {
    const target = Commands.host("target", { label: "Target Host" });
    const other = Commands.host("other", { label: "Other Host" });
    return Story.make({ name: "viewcode-command-permissions", hosts: [target, other] })(
      Commands.connect(target),
      Commands.connect(other),
      ...VIEWCODE_MUTATIONS.flatMap(([method, scope]) => [
        Commands.grant(other, [scope]),
        Commands.grant(target, []),
        Commands.expectDenied(target, method, { requiredPermission: scope }),
        Commands.grant(target, [scope]),
        Commands.expectAllowed(target, method),
        Commands.grant(target, []),
        Commands.expectDenied(target, method, { requiredPermission: scope }),
        Commands.expectAllowed(other, method),
      ]),
    );
  });
});
