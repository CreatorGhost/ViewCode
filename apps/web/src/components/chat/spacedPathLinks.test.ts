import type { Root } from "hast";
import { describe, expect, it } from "vite-plus/test";

import { linkSpacedPathText } from "./spacedPathLinks";

const paragraph = (value: string, tagName = "p"): Root => ({
  type: "root",
  children: [{ type: "element", tagName, properties: {}, children: [{ type: "text", value }] }],
});

describe("linkSpacedPathText", () => {
  it("links a local path with spaces that markdown left as text", () => {
    const tree = paragraph("Done: [clip.mp4](/Users/me/dev/Vox style/out/clip.mp4). Next.");
    linkSpacedPathText(tree);
    expect(tree.children[0]).toMatchObject({
      children: [
        { type: "text", value: "Done: " },
        {
          tagName: "a",
          properties: { href: "/Users/me/dev/Vox style/out/clip.mp4" },
          children: [{ type: "text", value: "clip.mp4" }],
        },
        { type: "text", value: ". Next." },
      ],
    });
  });

  it("leaves code, URLs and paths without spaces alone", () => {
    for (const [value, tag] of [
      ["[a](/Users/me/Vox style/a.mp4)", "code"],
      ["[a](https://example.com/a b)", "p"],
      ["[a](/Users/me/a.mp4)", "p"],
    ] as const) {
      const tree = paragraph(value, tag);
      linkSpacedPathText(tree);
      expect(tree.children[0]).toMatchObject({ children: [{ type: "text", value }] });
    }
  });
});
