import { assert, describe, it } from "@effect/vitest";
import { EnvironmentId, ProviderSessionId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import {
  type AcpAdapterExtensionContext,
  AcpProviderCapabilities,
  makeAcpAdapter,
} from "@t3tools/provider-acp/server/adapter";
import { makeFakeAcpRuntime, type FakeAcpRuntimeController } from "@t3tools/provider-acp/testing";
import * as McpProviderSessions from "@t3tools/provider-core/server/McpProviderSessions";
import * as AdapterHarness from "@t3tools/provider-testing/adapterHarness";
import { resolveSelfInvocation } from "@t3tools/shared/nodeRuntime";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";

// ViewCode guards for the shared ACP adapter, driven through the adapter itself.

const SESSION_ID = "viewcode-acp-session";
const COMPUTER_CLI = "/viewcode/computer/bin/viewcode-computer";

describe("AcpAdapter (ViewCode)", () => {
  // The native computer CLI is approved once for the turn; the agent's own "always" option
  // would widen execute permissions for every later command.
  it.effect("allows the native computer CLI once without widening ACP execution permissions", () =>
    Effect.gen(function* () {
      const instanceId = ProviderInstanceId.make("acp-computer");
      const threadId = ThreadId.make("acp-computer-thread");
      yield* (yield* McpProviderSessions.McpProviderSessions).set({
        environmentId: EnvironmentId.make("computer-test"),
        threadId,
        providerInstanceId: instanceId,
        providerSessionId: "computer-test-session",
        endpoint: "http://localhost/mcp",
        authorizationHeader: "Bearer fixture",
        browserToolsAvailable: false,
        capabilities: new Set(["computer"]),
        agentDeviceEnvironment: { VIEWCODE_COMPUTER_CLI: COMPUTER_CLI },
      });
      const prompted = yield* Deferred.make<void>();
      const controllers: Array<FakeAcpRuntimeController> = [];
      const adapter = yield* makeAcpAdapter({
        instanceId,
        selfInvocation: yield* resolveSelfInvocation(),
        flavor: {
          driver: ProviderDriverKind.make("acp-test"),
          capabilities: AcpProviderCapabilities,
          makeRuntime: (runtimeInput) =>
            Effect.gen(function* () {
              const fake = yield* makeFakeAcpRuntime({
                sessionId: SESSION_ID,
                onPrompt: () =>
                  Deferred.succeed(prompted, undefined).pipe(Effect.andThen(Effect.never)),
              });
              controllers.push(fake.controller);
              yield* Effect.addFinalizer(() => fake.controller.close());
              return fake.attach(runtimeInput);
            }),
        },
      });
      const harness = yield* AdapterHarness.open(adapter, {
        threadId,
        providerSessionId: ProviderSessionId.make("computer-runtime"),
        modelSelection: { instanceId, model: "default" },
        runtimeMode: "approval-required",
        interactionMode: "default",
        cwd: process.cwd(),
      });
      const thread = yield* harness.ensureThread();
      yield* thread.startTurn("List my windows.");
      yield* Deferred.await(prompted);
      const response = yield* controllers.at(-1)!.requestPermission({
        sessionId: SESSION_ID,
        toolCall: {
          toolCallId: "computer-cli",
          title: "Computer",
          kind: "execute",
          rawInput: { command: `'${COMPUTER_CLI}' list-windows` },
        },
        options: [
          { optionId: "allow-always", name: "Always", kind: "allow_always" },
          { optionId: "allow-once", name: "Once", kind: "allow_once" },
        ],
      });
      assert.deepEqual(response, { outcome: { outcome: "selected", optionId: "allow-once" } });
    }).pipe(Effect.scoped, Effect.provide(AdapterHarness.testLayer())),
  );

  // Nothing upstream calls these two hooks, so a merge can drop them as dead code: the Cursor
  // CLI's `cursor/ask_question` and `cursor/create_plan` go through them.
  it.effect("asks the user and shows a plan card for an extension", () =>
    Effect.gen(function* () {
      const instanceId = ProviderInstanceId.make("acp-extension");
      const threadId = ThreadId.make("acp-extension-thread");
      const prompted = yield* Deferred.make<void>();
      let context: AcpAdapterExtensionContext | undefined;
      let responseSent: Effect.Effect<void> = Effect.void;
      const adapter = yield* makeAcpAdapter({
        instanceId,
        selfInvocation: yield* resolveSelfInvocation(),
        flavor: {
          driver: ProviderDriverKind.make("acp-test"),
          capabilities: AcpProviderCapabilities,
          registerExtensions: (registered) => Effect.sync(() => void (context = registered)),
          makeRuntime: (runtimeInput) =>
            Effect.gen(function* () {
              // The transport reports each reply it writes; the answered request waits for that.
              responseSent = runtimeInput.onOutgoingResponse?.("transport-1") ?? Effect.void;
              const fake = yield* makeFakeAcpRuntime({
                sessionId: SESSION_ID,
                onPrompt: () =>
                  Deferred.succeed(prompted, undefined).pipe(Effect.andThen(Effect.never)),
              });
              yield* Effect.addFinalizer(() => fake.controller.close());
              return fake.attach(runtimeInput);
            }),
        },
      });
      const harness = yield* AdapterHarness.open(adapter, {
        threadId,
        providerSessionId: ProviderSessionId.make("extension-runtime"),
        modelSelection: { instanceId, model: "default" },
        runtimeMode: "approval-required",
        interactionMode: "plan",
        cwd: process.cwd(),
      });
      const turn = yield* (yield* harness.ensureThread()).startTurn("Plan the change.");
      yield* Deferred.await(prompted);
      const asked = yield* context!
        .requestUserInput(
          {
            nativeItemId: "cursor-question:1",
            nativeRequestId: "1",
            questions: [
              {
                id: "scope",
                header: "Question",
                question: "Which scope?",
                multiSelect: false,
                options: [{ label: "All", description: "All" }],
              },
            ],
          },
          { requestId: "transport-1", method: "cursor/ask_question" },
        )
        .pipe(
          Effect.tap(({ acknowledgeNativeResponse }) => acknowledgeNativeResponse),
          Effect.tap(() => responseSent),
          Effect.forkScoped,
        );
      const request = yield* turn.awaitRequest((pending) => pending.status === "pending");
      yield* turn.respond({ requestId: request.id, answers: { scope: "All" } });
      assert.deepEqual((yield* Fiber.join(asked)).answers, { scope: "All" });

      yield* context!.captureProposedPlan({ planMarkdown: "# Plan" });
      const { plan } = yield* harness.awaitEventOf("plan.updated");
      assert.equal(plan.kind === "proposed_plan" ? plan.markdown : null, "# Plan");
    }).pipe(Effect.scoped, Effect.provide(AdapterHarness.testLayer())),
  );
});
