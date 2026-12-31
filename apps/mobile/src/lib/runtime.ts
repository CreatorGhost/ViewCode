import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as ManagedRuntime from "effect/ManagedRuntime";
import { layerRemoteHttpClient } from "@t3tools/client-runtime/rpc";
import * as Tracing from "../features/observability/tracing";
import * as NativeWebSocket from "../native/nativeWebSocket";
import * as Persistence from "../persistence/layer";
import { type FoundationHotModule, disposeOnFoundationReplace } from "./foundation-fast-refresh";
import { isProtectedDataAvailableSync, whenProtectedDataAvailable } from "./protectedData";
import { cryptoLayer } from "./cryptoLayer";
import { disabledRelayClientLayer } from "./viewcodeManagedRelay";
import { liveFetch } from "./liveFetch";

declare const module: { readonly hot?: FoundationHotModule } | undefined;

const layerHttpClient = layerRemoteHttpClient(liveFetch);

type RuntimeLayerSource =
  | typeof disabledRelayClientLayer
  | typeof NativeWebSocket.layer
  | typeof cryptoLayer
  | typeof layerHttpClient
  | typeof Persistence.layer
  | typeof Tracing.layer;

const layerRuntime = Layer.merge(disabledRelayClientLayer, NativeWebSocket.layer).pipe(
  Layer.provideMerge(cryptoLayer),
  Layer.provideMerge(layerHttpClient),
  Layer.provideMerge(Tracing.layer.pipe(Layer.provide(layerHttpClient))),
  Layer.provideMerge(Persistence.layer),
  // These layers read the keychain and the database while they build, and a
  // failed build is kept for the life of the process.
  Layer.provide(
    Layer.effectDiscard(
      Effect.suspend(() =>
        isProtectedDataAvailableSync() ? Effect.void : Effect.promise(whenProtectedDataAvailable),
      ),
    ),
  ),
);

export const runtime: ManagedRuntime.ManagedRuntime<
  Layer.Success<RuntimeLayerSource>,
  Layer.Error<RuntimeLayerSource>
> = ManagedRuntime.make(layerRuntime);

export const layer: Layer.Layer<
  Layer.Success<RuntimeLayerSource>,
  Layer.Error<RuntimeLayerSource>
> = Layer.effectContext(runtime.contextEffect);

/** The name ViewCode's connection platform used before upstream renamed it to `layer`. */
export const runtimeContextLayer = layer;

disposeOnFoundationReplace(typeof module === "undefined" ? undefined : module.hot, () =>
  runtime.dispose(),
);
