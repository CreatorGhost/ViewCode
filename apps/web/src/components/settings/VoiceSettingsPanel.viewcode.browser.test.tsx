import { expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { render } from "../../../test/render";
import { __setClientSettingsForTests, getClientSettings } from "../../hooks/useSettings";
import { AppearanceSettingsPanel } from "./AppearanceSettingsPanel";
import { SettingsScopeProvider } from "./SettingsScopeContext";
import { VoiceSettingsPanel } from "./VoiceSettingsPanel";

it("opens on two cards of picture tiles and keeps every other setting under More", async () => {
  const previous = getClientSettings();
  using cleanup = new DisposableStack();
  cleanup.defer(() => __setClientSettingsForTests(previous));
  __setClientSettingsForTests({ ...previous, dictationEnabled: true });
  await using screen = await render(
    <SettingsScopeProvider search={{}} onChange={() => {}}>
      <VoiceSettingsPanel />
    </SettingsScopeProvider>,
  );
  await expect.element(screen.getByRole("heading", { name: "You talk" })).toBeVisible();
  await expect.element(screen.getByRole("heading", { name: "It talks" })).toBeVisible();
  const talk = screen.getByRole("group", { name: "Where your speech becomes text" });
  const listen = screen.getByRole("group", { name: "Where replies are read aloud" });
  // ViewCode's built-in dictation and reply speaker are the "On this computer" tiles.
  for (const tiles of [talk, listen])
    await expect
      .element(tiles.getByRole("button", { name: /On this computer/ }))
      .toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("button", { name: "Try it" }).elements()).toHaveLength(2);

  // Closed by default: the old rows are not on the page until asked for.
  expect(screen.getByText("Your dictionary").query()).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "More voice input settings" }));
  await expect.element(screen.getByText("Your dictionary")).toBeVisible();
  await expect.element(screen.getByRole("combobox", { name: "Transcribe with" })).toBeVisible();
  await userEvent.click(screen.getByRole("button", { name: "More read aloud settings" }));
  await expect.element(screen.getByRole("combobox", { name: "Read-aloud provider" })).toBeVisible();
  // Appearance no longer repeats these, so every one has to be here.
  for (const name of ["Read aloud engine", "Read aloud voice", "Read aloud speed", "Speak replies"])
    await expect.element(screen.getByRole("combobox", { name })).toBeVisible();
  await expect.element(screen.getByRole("button", { name: "Preview", exact: true })).toBeVisible();
  await expect.element(screen.getByText("Built-in speech model")).toBeVisible();

  // The card's switch turns voice input off, built-in dictation included.
  screen.getByRole("switch", { name: "Voice input" }).element().focus();
  await userEvent.keyboard(" ");
  await expect.poll(() => getClientSettings().dictationEnabled).toBe(false);
  await expect
    .element(talk.getByRole("button", { name: /On this computer/ }))
    .toHaveAttribute("aria-pressed", "false");
});

it("opens More when one of its settings is not the default", async () => {
  const previous = getClientSettings();
  using cleanup = new DisposableStack();
  cleanup.defer(() => __setClientSettingsForTests(previous));
  __setClientSettingsForTests({ ...previous, voiceShortcutMode: "hold", readAloudRate: 1.5 });
  await using screen = await render(
    <SettingsScopeProvider search={{}} onChange={() => {}}>
      <VoiceSettingsPanel />
    </SettingsScopeProvider>,
  );
  await expect
    .element(screen.getByRole("combobox", { name: "Dictation shortcut mode" }))
    .toBeVisible();
  await expect.element(screen.getByRole("combobox", { name: "Read aloud speed" })).toBeVisible();
});

it("turns built-in dictation off when Transcribe with picks Off", async () => {
  const previous = getClientSettings();
  using cleanup = new DisposableStack();
  cleanup.defer(() => __setClientSettingsForTests(previous));
  __setClientSettingsForTests({ ...previous, dictationEnabled: true });
  await using screen = await render(
    <SettingsScopeProvider search={{}} onChange={() => {}}>
      <VoiceSettingsPanel />
    </SettingsScopeProvider>,
  );
  await userEvent.click(screen.getByRole("button", { name: "More voice input settings" }));
  await userEvent.click(screen.getByRole("combobox", { name: "Transcribe with" }));
  await userEvent.click(screen.getByRole("option", { name: "Off" }));
  // Built-in dictation owns the microphone while on, so the choice did nothing before.
  await expect.poll(() => getClientSettings().dictationEnabled).toBe(false);
  await expect
    .element(
      screen
        .getByRole("group", { name: "Where your speech becomes text" })
        .getByRole("button", { name: /On this computer/ }),
    )
    .toHaveAttribute("aria-pressed", "false");
});

it("leaves voice settings to the Voice page", async () => {
  const previous = getClientSettings();
  using cleanup = new DisposableStack();
  cleanup.defer(() => __setClientSettingsForTests(previous));
  __setClientSettingsForTests({ ...previous, dictationEnabled: true });
  await using screen = await render(
    <SettingsScopeProvider search={{}} onChange={() => {}}>
      <AppearanceSettingsPanel />
    </SettingsScopeProvider>,
  );
  await expect.element(screen.getByRole("heading", { name: "Typography" })).toBeVisible();
  for (const name of ["Read aloud engine", "Read aloud voice", "Read aloud speed", "Speak replies"])
    expect(screen.getByRole("combobox", { name }).query()).toBeNull();
  expect(screen.getByRole("switch", { name: "Dictation" }).query()).toBeNull();
  expect(screen.getByRole("heading", { name: /Read aloud|Dictation/ }).query()).toBeNull();
  expect(screen.getByText(/speech model/i).query()).toBeNull();
});
