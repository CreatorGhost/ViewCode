import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import { CommandId, MessageId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import * as ProviderAdapter from "@t3tools/provider-core/server/ProviderAdapter";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Stream from "effect/Stream";

import * as McpToolkitSupport from "../../testkit/McpToolkitSupport.ts";
import * as ServerConfig from "../config.ts";
import * as ManagedProjectFolders from "../project/ManagedProjectFolders.ts";
import * as ProjectService from "../project/ProjectService.ts";
import * as DocumentText from "../provider/DocumentText.ts";
import * as ProjectSetupScriptRunner from "../project/ProjectSetupScriptRunner.ts";
import type * as ServerSettings from "../serverSettings.ts";
import * as TextGeneration from "../textGeneration/TextGeneration.ts";
import * as GitVcsDriver from "../vcs/GitVcsDriver.ts";
import { layerTaskFoldersWithGit } from "../workspace/TaskFolders.testkit.ts";
import { CodexProviderCapabilities } from "./Adapters/CodexAdapterSupport.ts";
import * as EffectOutbox from "./EffectOutbox.ts";
import * as EffectWorker from "./EffectWorker.ts";
import * as ProviderAdapterRegistry from "./ProviderAdapterRegistry.ts";
import * as ThreadLaunch from "./ThreadLaunchService.ts";
import * as ThreadManagement from "./ThreadManagementService.ts";
import * as ThreadMessageIntake from "./ThreadMessageIntake.ts";

// ViewCode guards for thread launch: the goal and debug mode a launch carries, and the manual
// child a user starts from the UI, which ThreadMessageIntake prepares like an MCP launch and
// ThreadManagementService still refuses on a provider the project turned off.

const projectId = ProjectId.make("project:viewcode-launch");
const modelSelection = {
  instanceId: ProviderInstanceId.make("codex"),
  model: "gpt-5.1-codex",
} as const;

const makeFixture = (options: {
  readonly workspaceRoot: string;
  readonly runEffectWorker?: boolean;
  readonly openSession?: ProviderAdapter.ProviderAdapter["Service"]["openSession"];
  readonly runSetup?: ProjectSetupScriptRunner.ProjectSetupScriptRunner["Service"]["runForThread"];
  readonly settings?: Parameters<typeof ServerSettings.layerTest>[0];
}) => {
  const project = {
    id: projectId,
    title: "Project",
    workspaceRoot: options.workspaceRoot,
    repositoryIdentity: null,
    faviconPath: null,
    defaultModelSelection: modelSelection,
    defaultThreadEnvMode: null,
    scripts: [],
    trackedFolders: [],
    pinnedAt: null,
    archivedAt: null,
    createdAt: "2026-06-20T00:00:00.000Z",
    updatedAt: "2026-06-20T00:00:00.000Z",
    deletedAt: null,
  } as const;
  const setupCalls: Array<ProjectSetupScriptRunner.ProjectSetupScriptRunnerInput> = [];
  const adapter: ProviderAdapter.ProviderAdapter["Service"] = {
    instanceId: modelSelection.instanceId,
    driver: ProviderDriverKind.make("codex"),
    getCapabilities: () => Effect.succeed(CodexProviderCapabilities),
    planSelectionTransition: () => Effect.succeed({ type: "apply_on_next_turn" }),
    openSession:
      options.openSession ?? (() => Effect.die("provider execution is disabled in launch tests")),
  };
  const base = McpToolkitSupport.makeMcpTestBaseLayer({
    prefix: "viewcode-launch-test-",
    name: "viewcode-thread-launch",
    baseDir: options.workspaceRoot,
    runEffectWorker: options.runEffectWorker ?? false,
    ...(options.settings === undefined ? {} : { settings: options.settings }),
    adapterRegistry: ProviderAdapterRegistry.layerFromAdapters([adapter]),
  });
  const overrides = Layer.mergeAll(
    Layer.effect(
      ProjectService.ProjectService,
      Effect.map(ProjectService.ProjectService, (service) =>
        ProjectService.ProjectService.of({
          ...service,
          getById: (id) => Effect.succeed(id === projectId ? Option.some(project) : Option.none()),
          getByWorkspaceRoot: () => Effect.succeedSome(project),
        }),
      ),
    ),
    Layer.succeed(
      ProjectSetupScriptRunner.ProjectSetupScriptRunner,
      ProjectSetupScriptRunner.ProjectSetupScriptRunner.of({
        runForThread: (input) => {
          setupCalls.push(input);
          return options.runSetup?.(input) ?? Effect.succeed({ status: "no-script" as const });
        },
      }),
    ),
    Layer.effect(
      TextGeneration.TextGeneration,
      Effect.map(TextGeneration.TextGeneration, (service) =>
        TextGeneration.TextGeneration.of({
          ...service,
          generateThreadTitle: () => Effect.succeed({ title: "Generated title" }),
          generateBranchName: () => Effect.succeed({ branch: "generated-branch" }),
        }),
      ),
    ),
    layerTaskFoldersWithGit({
      workspaceRoot: options.workspaceRoot,
      trackedFolders: [],
      thread: null,
    }).pipe(Layer.orDie),
    Layer.effect(
      ManagedProjectFolders.ManagedProjectFolders,
      Effect.map(ManagedProjectFolders.ManagedProjectFolders, (service) =>
        ManagedProjectFolders.ManagedProjectFolders.of({
          ...service,
          scratchRoot: Effect.succeedNone,
          settledScratchRoot: Effect.succeedNone,
          isScratchProject: () => Effect.succeed(false),
          folderForThread: () => Effect.succeedNone,
          namedProjectsRoot: "/projects",
        }),
      ),
    ),
  ).pipe(Layer.provideMerge(base));
  return {
    setupCalls,
    layer: Layer.mergeAll(
      Layer.fresh(ThreadLaunch.layer).pipe(Layer.provideMerge(overrides)),
      EffectOutbox.layer.pipe(Layer.provide(overrides)),
      DocumentText.layer.pipe(Layer.provide(NodeServices.layer)),
    ),
  };
};

const withGitRepo = <A, E, R>(prefix: string, run: (repo: string) => Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const git = yield* GitVcsDriver.GitVcsDriver;
    const tmp = yield* fs.realPath(yield* fs.makeTempDirectoryScoped({ prefix }));
    const repo = path.join(tmp, "repo");
    yield* fs.makeDirectory(repo);
    for (const args of [
      ["init", "-b", "main"],
      ["config", "user.email", "launch@example.test"],
      ["config", "user.name", "Launch"],
      ["commit", "--allow-empty", "-m", "initial"],
    ]) {
      yield* git.execute({ operation: "viewcode-launch-test", cwd: repo, args });
    }
    return yield* run(repo);
  }).pipe(
    Effect.provide(
      GitVcsDriver.layer.pipe(
        Layer.provideMerge(ServerConfig.layerTest(process.cwd(), { prefix })),
        Layer.provideMerge(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer)),
      ),
    ),
    Effect.scoped,
  );

it.live("preserves ViewCode goal and debug mode before the first native message", () =>
  withGitRepo("viewcode-launch-goal-", (repo) =>
    Effect.gen(function* () {
      const launch = yield* ThreadLaunch.ThreadLaunchService;
      const threads = yield* ThreadManagement.ThreadManagementService;
      const goal = {
        objective: "Keep the existing UI",
        pausedAt: null,
        updatedAt: "2026-10-18T00:00:00.000Z",
      };
      const result = yield* launch.launch({
        commandId: CommandId.make("command:viewcode-context"),
        threadId: ThreadId.make("thread:viewcode-context"),
        projectId,
        title: "New thread",
        modelSelection,
        runtimeMode: "full-access",
        interactionMode: "default",
        workspaceStrategy: { type: "root" },
        initialMessage: {
          messageId: MessageId.make("command:viewcode-context:message"),
          text: "Continue",
          attachments: [],
        },
        createdBy: "user",
        creationSource: "web",
        viewcodeGoal: goal,
        debugMode: true,
      });
      const projection = yield* threads.getThreadProjection(result.threadId);
      assert.deepEqual(projection.thread.viewcodeGoal, goal);
      assert.isTrue(projection.thread.debugMode);
      assert.isTrue(projection.messages.some((message) => message.text === "Continue"));
    }).pipe(Effect.provide(makeFixture({ workspaceRoot: repo }).layer)),
  ),
);

it.live.each([
  { runEffectWorker: false, disconnect: false },
  { runEffectWorker: true, disconnect: false },
  { runEffectWorker: false, disconnect: true },
])(
  "prepares a manual child through public intake, worker=$runEffectWorker, disconnect=$disconnect",
  ({ runEffectWorker, disconnect }) =>
    withGitRepo("viewcode-manual-intake-", (repo) =>
      Effect.gen(function* () {
        const setupEntered = yield* Deferred.make<void>();
        const allowSetup = yield* Deferred.make<void>();
        const childOpened = yield* Deferred.make<ProviderAdapter.ProviderAdapterOpenSessionInput>();
        const fixture = makeFixture({
          workspaceRoot: repo,
          runEffectWorker,
          openSession: (input) =>
            (input.threadId.startsWith("thread:delegated-task:")
              ? Deferred.succeed(childOpened, input)
              : Effect.void
            ).pipe(
              Effect.andThen(
                new ProviderAdapter.ProviderAdapterOpenSessionError({
                  driver: ProviderDriverKind.make("codex"),
                  providerSessionId: input.providerSessionId,
                  cause: "Test stops at the native adapter boundary",
                }),
              ),
            ),
          runSetup: () =>
            Deferred.succeed(setupEntered, undefined).pipe(
              Effect.andThen(Deferred.await(allowSetup)),
              Effect.as({ status: "no-script" as const }),
            ),
        });
        yield* Effect.gen(function* () {
          const threads = yield* ThreadManagement.ThreadManagementService;
          const parentThreadId = ThreadId.make("thread:manual-launch-parent");
          yield* threads.dispatch({
            type: "thread.create",
            commandId: CommandId.make("manual-launch-parent"),
            threadId: parentThreadId,
            projectId,
            title: "Parent",
            modelSelection,
            runtimeMode: "full-access",
            interactionMode: "default",
            branch: "main",
            worktreePath: null,
            createdBy: "user",
            creationSource: "web",
          });
          yield* threads.dispatch({
            type: "message.dispatch",
            commandId: CommandId.make("manual-launch-parent-message"),
            threadId: parentThreadId,
            messageId: MessageId.make("manual-launch-parent-message"),
            text: "Work",
            attachments: [],
            dispatchMode: { type: "start_immediately" },
            createdBy: "user",
            creationSource: "web",
          });
          const run = (yield* threads.getThreadProjection(parentThreadId)).runs[0]!;
          const command = {
            type: "delegated_task.request" as const,
            viewcodeUserRequested: true,
            commandId: CommandId.make("manual-launch-child"),
            parentThreadId,
            parentRunId: run.id,
            parentNodeId: run.rootNodeId!,
            task: "Inspect safely",
            modelSelection,
            runtimeMode: "full-access" as const,
            interactionMode: "default" as const,
            workspaceStrategy: {
              type: "worktree" as const,
              baseRef: "main",
              startFromOrigin: false,
            },
            completionWake: "settled_only" as const,
            createdBy: "user" as const,
            creationSource: "web" as const,
          };
          const intake = ThreadMessageIntake.dispatchCommand(command, { managesProviders: true });
          if (disconnect) {
            const admitted = yield* Deferred.make<void>();
            const resume = yield* Deferred.make<void>();
            const request = yield* intake.pipe(
              Effect.provideService(ThreadManagement.ThreadManagementService, {
                ...threads,
                dispatch: (input) =>
                  threads.dispatch(input).pipe(
                    Effect.tap(() => Deferred.succeed(admitted, undefined)),
                    Effect.tap(() => Deferred.await(resume)),
                  ),
              }),
              Effect.forkScoped,
            );
            yield* Deferred.await(admitted);
            const interruption = yield* Fiber.interrupt(request).pipe(Effect.forkScoped);
            yield* Deferred.succeed(resume, undefined);
            yield* Fiber.join(interruption);
            // Preparation must survive admission even before the client retries.
            yield* Deferred.await(setupEntered);
          }
          const accepted = disconnect ? yield* threads.dispatch(command) : yield* intake;
          yield* Deferred.await(setupEntered);
          const childThreadId = (yield* threads.getThreadProjection(parentThreadId)).subagents[0]!
            .childThreadId!;
          const child = yield* threads.getThreadProjection(childThreadId);
          assert.isNotNull(child.thread.worktreePath);
          assert.notEqual(child.thread.worktreePath, repo);
          assert.equal(child.runs[0]?.status, "preparing");
          assert.isEmpty(child.checkpointScopes);
          assert.isFalse(yield* Deferred.isDone(childOpened));
          const duringSetup = yield* intake;
          assert.equal(duringSetup.sequence, accepted.sequence);
          assert.deepEqual(
            duringSetup.storedEvents.map(({ event }) => event.id),
            accepted.storedEvents.map(({ event }) => event.id),
          );
          assert.lengthOf(fixture.setupCalls, 1);
          yield* Deferred.succeed(allowSetup, undefined);
          yield* threads
            .streamStoredEventsFrom({ threadId: childThreadId, eventType: "run.updated" })
            .pipe(
              Stream.filter(
                (stored) =>
                  stored.event.type === "run.updated" && stored.event.payload.status === "starting",
              ),
              Stream.runHead,
            );
          const prepared = yield* threads.getThreadProjection(childThreadId);
          assert.equal(prepared.checkpointScopes[0]?.cwd, child.thread.worktreePath);
          if (runEffectWorker) {
            // Drain every queued effect: a capped drain could stop short of the open-session effect.
            yield* (yield* EffectWorker.OrchestrationEffectWorkerV2).drain();
            assert.isTrue(yield* Deferred.isDone(childOpened));
            assert.equal((yield* Deferred.await(childOpened)).threadId, childThreadId);
          }
          const retry = yield* intake;
          assert.equal(retry.sequence, accepted.sequence);
          assert.deepEqual(
            retry.storedEvents.map(({ event }) => event.id),
            accepted.storedEvents.map(({ event }) => event.id),
          );
          assert.lengthOf(fixture.setupCalls, 1);
          assert.lengthOf((yield* threads.getThreadProjection(childThreadId)).runs, 1);
        }).pipe(Effect.provide(fixture.layer));
      }),
    ),
);

it.live(
  "manual delegation still refuses a project-disabled provider at the dispatch chokepoint",
  () =>
    withGitRepo("viewcode-manual-disabled-", (repo) => {
      const disabled = ProviderInstanceId.make("codex_work");
      const fixture = makeFixture({
        workspaceRoot: repo,
        settings: {
          providerInstances: { [disabled]: { driver: "codex", enabled: true } },
          projectSettingsOverrides: {
            [projectId]: { providerInstances: { [disabled]: { enabled: false } } },
          },
        },
      });
      return Effect.gen(function* () {
        const threads = yield* ThreadManagement.ThreadManagementService;
        const parentThreadId = ThreadId.make("thread:manual-disabled-parent");
        yield* threads.dispatch({
          type: "thread.create",
          commandId: CommandId.make("manual-disabled-parent"),
          threadId: parentThreadId,
          projectId,
          title: "Parent",
          modelSelection,
          runtimeMode: "full-access",
          interactionMode: "default",
          branch: "main",
          worktreePath: null,
          createdBy: "user",
          creationSource: "web",
        });
        yield* threads.dispatch({
          type: "message.dispatch",
          commandId: CommandId.make("manual-disabled-parent-message"),
          threadId: parentThreadId,
          messageId: MessageId.make("manual-disabled-parent-message"),
          text: "Work",
          attachments: [],
          dispatchMode: { type: "start_immediately" },
          createdBy: "user",
          creationSource: "web",
        });
        const run = (yield* threads.getThreadProjection(parentThreadId)).runs[0]!;
        const error = yield* Effect.flip(
          ThreadMessageIntake.dispatchCommand(
            {
              type: "delegated_task.request",
              viewcodeUserRequested: true,
              commandId: CommandId.make("manual-disabled-child"),
              parentThreadId,
              parentRunId: run.id,
              parentNodeId: run.rootNodeId!,
              task: "Inspect",
              modelSelection: { instanceId: disabled, model: "gpt-5.1-codex" },
              runtimeMode: "full-access",
              interactionMode: "default",
              workspaceStrategy: { type: "worktree", baseRef: "main", startFromOrigin: false },
              completionWake: "settled_only",
              createdBy: "user",
              creationSource: "web",
            },
            { managesProviders: true },
          ),
        );
        assert.instanceOf(error, ThreadManagement.ThreadManagementProviderInstanceDisabledError);
        assert.isEmpty((yield* threads.getThreadProjection(parentThreadId)).subagents);
        assert.isEmpty(fixture.setupCalls);
      }).pipe(Effect.provide(fixture.layer));
    }),
);
