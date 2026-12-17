import { expect, it } from "vite-plus/test";

import { render } from "../../test/render";
import "../index.css";

import ChatMarkdown from "./ChatMarkdown";

it("copies a quote inside a callout with the callout, not with a copy button of its own", async () => {
  await using screen = await render(
    <ChatMarkdown cwd="/tmp/project" text={"> [!TIP]\n> > inner one\n> >\n> > inner two"} />,
  );
  await expect.element(screen.getByText("inner one")).toBeVisible();
  const callout = screen.container.querySelector("[data-markdown-alert]");
  expect(callout?.querySelector("blockquote")).not.toBeNull();
  // A copy wrapper between the callout and its quote drops the callout from a copied selection.
  expect(callout?.querySelector("[data-copyable-quote]")).toBeNull();
});
