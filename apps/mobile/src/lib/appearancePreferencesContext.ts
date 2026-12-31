import { createContext, use } from "react";

import type { ThemeDefinition } from "@t3tools/shared/themePalettes";

import type { AndroidNavigationStyle } from "./androidNavigationStyle";
import type { ResolvedAppearance } from "./appearancePreferences";
import type { MobileFontFamilies, MobileFontId, MobileMonoFontId } from "./fontFamilies";
import type { readSystemColorPalettes } from "./materialYouPalette";
import type {
  MobileThemeAppearance,
  MobileThemeId,
  MobileThemeIds,
  MobileThemeMode,
  MobileThemeVariables,
} from "./mobileTheme";

export interface AppearancePreferencesContextValue {
  /** Effective values with base-size derivation applied. Use this for rendering. */
  readonly appearance: ResolvedAppearance;
  readonly themeId: MobileThemeId;
  readonly themeIds: MobileThemeIds;
  /** Themes the user added on this device. */
  readonly customThemes: ReadonlyArray<ThemeDefinition>;
  /**
   * Adds or replaces a theme, and with `select` uses it where it has a palette. Rejects when the
   * theme could not be stored; the list is then as it was.
   */
  readonly saveCustomTheme: (
    theme: ThemeDefinition,
    options: { readonly select: boolean },
  ) => Promise<void>;
  readonly removeCustomTheme: (theme: ThemeDefinition) => void;
  readonly themeMode: MobileThemeMode;
  readonly androidNavigationStyle: AndroidNavigationStyle;
  readonly setAndroidNavigationStyle: (value: AndroidNavigationStyle) => void;
  readonly themeAppearance: MobileThemeAppearance;
  readonly systemColorsAvailable: boolean;
  readonly systemColorsActive: boolean;
  readonly themeVariables: MobileThemeVariables;
  readonly themeVariablesByAppearance: Readonly<
    Record<MobileThemeAppearance, MobileThemeVariables>
  >;
  readonly systemColorPalettes: ReturnType<typeof readSystemColorPalettes>;
  readonly isReady: boolean;
  readonly setThemeIdForAppearance: (
    appearance: MobileThemeAppearance,
    value: MobileThemeId,
  ) => void;
  readonly setThemeIdForBothAppearances: (value: MobileThemeId) => void;
  /** Both appearances, or only its own for a one-appearance theme. */
  readonly selectTheme: (value: MobileThemeId) => void;
  readonly setThemeMode: (value: MobileThemeMode) => void;
  readonly setBaseFontSize: (value: number) => void;
  readonly fontId: MobileFontId;
  readonly fontFamilies: MobileFontFamilies;
  readonly setFontId: (value: MobileFontId) => void;
  readonly monoFontId: MobileMonoFontId;
  readonly monoFontFamily: string;
  readonly setMonoFontId: (value: MobileMonoFontId) => void;
  /** Pass null to clear the override and follow the base font size. */
  readonly setTerminalFontSize: (value: number | null) => void;
  /** Pass null to clear the override and follow the base font size. */
  readonly setCodeFontSize: (value: number | null) => void;
  readonly setCodeWordBreak: (value: boolean) => void;
  readonly mathRenderingEnabled: boolean;
  readonly setMathRenderingEnabled: (value: boolean) => void;
}

export const AppearancePreferencesContext = createContext<AppearancePreferencesContextValue | null>(
  null,
);

export function useAppearancePreferences(): AppearancePreferencesContextValue {
  const context = use(AppearancePreferencesContext);
  if (!context) {
    throw new Error("useAppearancePreferences must be used within AppearancePreferencesProvider");
  }
  return context;
}
