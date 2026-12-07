// ViewCode's RPC layer needs its own services; tests that build it but never call them use these.
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import * as ViewCodeAgentMessaging from "../agents/AgentMessagingV2.ts";
import * as ViewCodeComputerUseService from "../computerUse/ComputerUseService.ts";
import * as ViewCodeLearnedReviewStyles from "../review/LearnedReviewStyles.ts";
import * as ViewCodeProjectReviewSkill from "../review/ProjectReviewSkill.ts";
import * as ViewCodePullRequestAgentReview from "../pullRequest/PullRequestAgentReview.ts";
import * as ViewCodePushNotifications from "../notifications/PushNotifications.ts";
import * as ViewCodeReviewFindingRatings from "../review/ReviewFindingRatings.ts";
import * as ViewCodeReviewFindingsPoster from "../review/ReviewFindingsPoster.ts";
import * as ViewCodeReviewFixThread from "../review/ReviewFixThread.ts";
import * as ViewCodeRockBotService from "../rockbot/RockBotService.ts";
import * as ViewCodeTailscaleAccess from "../environment/TailscaleAccess.ts";
import * as ViewCodeUsageResume from "../agents/UsageResume.ts";
import * as ViewCodeRelayLayers from "../server/viewcodeRelayLayers.ts";
import * as ViewCodeRelaySetup from "../relay/ViewCodeRelaySetup.ts";
import * as ViewCodeVoiceModelStore from "../voiceModels/VoiceModelStore.ts";

export const layerUnusedViewCodeRpcServices = Layer.mergeAll(
  Layer.mock(ViewCodeAgentMessaging.AgentMessaging)({}),
  Layer.mock(ViewCodeComputerUseService.ComputerUseService)({}),
  Layer.mock(ViewCodeLearnedReviewStyles.LearnedReviewStyles)({}),
  Layer.mock(ViewCodeProjectReviewSkill.ProjectReviewSkill)({}),
  Layer.mock(ViewCodePullRequestAgentReview.PullRequestAgentReview)({}),
  Layer.mock(ViewCodePushNotifications.PushNotifications)({}),
  Layer.mock(ViewCodeReviewFindingRatings.ReviewFindingRatings)({}),
  Layer.mock(ViewCodeReviewFindingsPoster.ReviewFindingsPoster)({}),
  Layer.mock(ViewCodeReviewFixThread.ReviewFixThread)({}),
  Layer.mock(ViewCodeRockBotService.RockBotService)({}),
  Layer.mock(ViewCodeTailscaleAccess.TailscaleAccess)({ blockReason: Effect.succeed(null) }),
  Layer.mock(ViewCodeUsageResume.UsageResume)({}),
  Layer.mock(ViewCodeRelayLayers.ViewCodeRelayRuntime)({}),
  Layer.mock(ViewCodeRelaySetup.ViewCodeRelaySetup)({}),
  Layer.mock(ViewCodeVoiceModelStore.VoiceModelStore)({}),
);
