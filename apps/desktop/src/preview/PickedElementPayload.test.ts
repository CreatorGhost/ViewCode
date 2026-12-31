import { describe, expect, it } from "vite-plus/test";

import { isPreviewAnnotationPayload } from "./PickedElementPayload.ts";

function validPayload(overrides?: Record<string, unknown>): Record<string, unknown> {
  return {
    pageUrl: "https://example.com/",
    pageTitle: "Example",
    tagName: "button",
    selector: "button.submit",
    htmlPreview: "<button>Save</button>",
    componentName: "SubmitButton",
    source: {
      functionName: "SubmitButton",
      fileName: "/repo/src/Button.tsx",
      lineNumber: 12,
      columnNumber: 5,
    },
    stack: [
      {
        functionName: "SubmitButton",
        fileName: "/repo/src/Button.tsx",
        lineNumber: 12,
        columnNumber: 5,
      },
    ],
    styles: ".submit { color: white; }",
    pickedAt: "2026-05-03T18:00:00.000Z",
    ...overrides,
  };
}

function validAnnotation(overrides?: Record<string, unknown>): Record<string, unknown> {
  return {
    id: "annotation_1",
    pageUrl: "https://example.com/",
    pageTitle: "Example",
    comment: "Make this clearer",
    elements: [
      {
        id: "element_1",
        element: validPayload(),
        rect: { x: 10, y: 20, width: 100, height: 40 },
      },
    ],
    regions: [{ id: "region_1", rect: { x: 5, y: 6, width: 20, height: 30 } }],
    strokes: [
      {
        id: "stroke_1",
        color: "#7c3aed",
        width: 4,
        points: [
          { x: 10, y: 10 },
          { x: 20, y: 20 },
        ],
        bounds: { x: 6, y: 6, width: 18, height: 18 },
      },
    ],
    styleChanges: [
      {
        targetId: "element_1",
        selector: "button.submit",
        property: "opacity",
        previousValue: "1",
        value: "0.5",
      },
    ],
    screenshot: null,
    createdAt: "2026-06-11T00:00:00.000Z",
    ...overrides,
  };
}

describe("isPreviewAnnotationPayload", () => {
  it("rejects screenshots supplied by the guest preload", () => {
    expect(isPreviewAnnotationPayload(validAnnotation({ screenshot: { dataUrl: "bad" } }))).toBe(
      false,
    );
  });

  it("accepts numbered pins and bounds what the guest says was spoken", () => {
    const withRegion = (region: object) =>
      validAnnotation({
        regions: [{ id: "region_1", rect: { x: 0, y: 0, width: 5, height: 5 }, ...region }],
      });
    expect(isPreviewAnnotationPayload(withRegion({}))).toBe(true);
    expect(isPreviewAnnotationPayload(withRegion({ pin: 2, said: "this gap" }))).toBe(true);
    expect(isPreviewAnnotationPayload(withRegion({ pin: 0 }))).toBe(false);
    expect(isPreviewAnnotationPayload(withRegion({ pin: "1" }))).toBe(false);
    expect(isPreviewAnnotationPayload(withRegion({ said: "x".repeat(201) }))).toBe(false);
    expect(isPreviewAnnotationPayload(withRegion({ said: undefined }))).toBe(false);
  });
});
