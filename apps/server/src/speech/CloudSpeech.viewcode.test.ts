import * as NodeUtil from "node:util";
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { it } from "@effect/vitest";
import { CloudSpeechError, DEFAULT_SPEECH_TRANSCRIPTION_OPTIONS } from "@t3tools/contracts/speech";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import { expect, vi } from "vite-plus/test";
import * as SecretResolverLayer from "../secrets/SecretResolver.ts";
import * as ServerSettings from "../serverSettings.ts";
import * as CloudSpeech from "./CloudSpeech.ts";

const encodeError = Schema.encodeUnknownEffect(CloudSpeechError);

// ViewCode adds Deepgram dictation to upstream's cloud speech adapters. Its request is unlike the
// others: options in the query, a `Token` key, the recording as the raw body.
it.effect("sends Deepgram the raw recording with a Token key and reads its transcript", () =>
  Effect.gen(function* () {
    const transcript = (text: string) =>
      Response.json({ results: { channels: [{ alternatives: [{ transcript: text }] }] } });
    const upstream = vi.fn<typeof fetch>(async () => transcript("hello Deepgram"));
    const service = yield* CloudSpeech.CloudSpeech.pipe(
      Effect.provide(
        CloudSpeech.layer.pipe(
          Layer.provide(SecretResolverLayer.layer),
          Layer.provide(NodeCrypto.layerSecureRandom),
          Layer.provide(NodeServices.layer),
          Layer.provide(FetchHttpClient.layer),
          Layer.provide(ServerSettings.ServerSettingsService.layerTest()),
        ),
      ),
    );
    const words = Array.from({ length: 99 }, (_, index) => `word${index}`);
    const transcribe = (speechLanguage: string, encoding?: "m4a") =>
      service
        .transcribe(
          "deepgram",
          encoding
            ? new TextEncoder().encode("....ftypM4A ...")
            : new Uint8Array(new Float32Array([0, 0.5]).buffer),
          {
            ...DEFAULT_SPEECH_TRANSCRIPTION_OPTIONS,
            speechLanguage,
            speechCustomWords: ["T3 Code", ...words].map((term) => ({ term, aliases: [] })),
            speechHints: ["Server"],
          },
          undefined,
          encoding,
        )
        .pipe(Effect.provideService(FetchHttpClient.Fetch, upstream));
    yield* service.setKey("openai", Redacted.make("other"));
    expect(yield* Effect.flip(transcribe("en"))).toMatchObject({ reason: "missing-key" });
    expect(upstream).not.toHaveBeenCalled();
    yield* service.setKey("deepgram", Redacted.make("deepgram-fixture"));
    expect((yield* service.configured()).deepgram).toBe(true);

    expect(yield* transcribe("en")).toBe("hello Deepgram");
    const [target, init] = upstream.mock.calls[0]!;
    const url = new URL(String(target));
    expect(url.origin + url.pathname).toBe("https://api.deepgram.com/v1/listen");
    expect(url.searchParams.get("model")).toBe("nova-3");
    expect(url.searchParams.get("smart_format")).toBe("true");
    expect(url.searchParams.get("language")).toBe("en");
    expect(url.searchParams.has("detect_language")).toBe(false);
    expect(url.searchParams.getAll("keyterm")).toEqual([
      "Server",
      "T3 Code",
      ...words.slice(0, 48),
    ]);
    expect(url.href).not.toContain("deepgram-fixture");
    expect(init?.redirect).toBe("error");
    const headers = new Headers(init?.headers);
    expect(headers.get("authorization")).toBe("Token deepgram-fixture");
    expect(headers.get("content-type")).toBe("audio/wav");
    const wav = Buffer.from(yield* Effect.promise(() => new Response(init?.body).arrayBuffer()));
    expect(wav.toString("ascii", 0, 4)).toBe("RIFF");
    expect(wav.readInt16LE(46)).toBe(16384);

    yield* transcribe("auto", "m4a");
    const [detected, compressed] = upstream.mock.calls[1]!;
    expect(new URL(String(detected)).searchParams.get("detect_language")).toBe("true");
    expect(new URL(String(detected)).searchParams.has("language")).toBe(false);
    expect(new Headers(compressed?.headers).get("content-type")).toBe("audio/mp4");

    // Silence comes back as an empty transcript, or as no channel at all.
    upstream.mockResolvedValueOnce(transcript(""));
    expect(yield* transcribe("en")).toBe("");
    upstream.mockResolvedValueOnce(Response.json({ results: { channels: [] } }));
    expect(yield* transcribe("en")).toBe("");

    for (const [status, reason] of [
      [401, "rejected-key"],
      [402, "rejected-key"],
      [429, "rate-limit"],
      [500, "unavailable"],
    ] as const) {
      upstream.mockResolvedValueOnce(
        Response.json({ err_code: "FIXTURE", err_msg: "provider diagnostic" }, { status }),
      );
      const failure = yield* Effect.flip(transcribe("en"));
      expect(failure).toMatchObject({ provider: "deepgram", reason });
      expect(failure.message).not.toContain("provider diagnostic");
    }
    for (const body of [
      new Response("<html>gateway</html>", { headers: { "content-type": "text/html" } }),
      Response.json({ text: "another provider's shape" }),
    ]) {
      upstream.mockResolvedValueOnce(body);
      expect(yield* Effect.flip(transcribe("en"))).toMatchObject({
        provider: "deepgram",
        reason: "unavailable",
      });
    }
    // The key reaches Deepgram's header and nothing a failure carries, prints or encodes.
    upstream.mockRejectedValueOnce(new TypeError("fetch failed"));
    const failed = yield* Effect.flip(transcribe("en"));
    const printed = `${NodeUtil.inspect(failed, { depth: 12 })} ${JSON.stringify(failed)} ${JSON.stringify(
      yield* encodeError(failed),
    )}`;
    expect(printed).not.toContain("deepgram-fixture");
  }),
);
