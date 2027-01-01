// oxlint-disable effecttsgo/node-builtin-import -- a read of this folder's own files, no Effect runtime.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import { describe, expect, it } from "vite-plus/test";

const read = (file: string) =>
  NodeFS.readFileSync(NodePath.join(import.meta.dirname, file), "utf8");

// Motion ported from J3 Code lives in upstream-owned files. A merge that takes upstream's copy
// drops it without a type error: the image just stops flying and the buttons pop again.
describe("motion ported from J3 Code", () => {
  it("fades a new attachment in once and holds back its upload label", () => {
    const strip = read("ComposerAttachmentStrip.tsx");
    expect(strip).toContain('!ready && "starting:scale-95 starting:opacity-0"');
    expect(strip).toContain("transition-opacity delay-500 duration-150 starting:opacity-0");
  });

  it("flies the expanded image out of its thumbnail and back", () => {
    const dialog = read("ExpandedImageDialog.tsx");
    expect(dialog).toContain("createImageFlight(");
    expect(dialog).toContain("const close = () => flight.leave(finishClose);");
    expect(dialog).toContain("flight.arrive(viewport)");
    expect(dialog.match(/data-media-chrome=""/g)).toHaveLength(3);
    expect(read("ZoomableImage.tsx")).toContain("onFitted(viewportRef.current)");
    const styles = read("../ui/dialog-styles.ts");
    expect(styles).toContain("data-image-flight:data-starting-style:opacity-100");
    expect(styles).toContain(
      "[&[data-image-flight=waiting]_[data-media-chrome]]:starting:opacity-0",
    );
  });

  it("fades Send, Stop and each new glyph in from slightly smaller", () => {
    const actions = read("ComposerPrimaryActions.tsx");
    expect(actions.match(/starting:scale-85 starting:opacity-0/g)).toHaveLength(2);
    expect(actions).toContain("key={glyphKey}");
    expect(actions).toContain("starting:scale-60 starting:opacity-0");
  });

  it("tells sidebar rows which draft the microphone is writing into", () => {
    const voice = read("../../speech/voiceInputSession.ts");
    expect(voice).toContain("export function useVoiceOwnerDictating(ownerKey: string): boolean");
    expect(voice).toContain("for (const listener of dictationListeners) listener();");
    // Unsent draft rows are keyed by draft id, the owner key their composer dictates under.
    const sidebar = read("../Sidebar.tsx");
    expect(sidebar).toContain("const isDictating = useRowDictating(draftId);");
    expect(sidebar).toContain('data-testid="sidebar-draft-dictation-indicator"');
  });
});
