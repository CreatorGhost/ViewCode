import type { ComponentProps } from "react";

import { ThemedSwitch } from "../../../components/ThemedSwitch";
import { SettingsControlRow } from "./SettingsControlRow";

export function SettingsSwitchRow(
  props: Omit<ComponentProps<typeof SettingsControlRow>, "children"> & {
    /** Null when the selected environments disagree; the switch then shows off. */
    readonly value: boolean | null;
    readonly onValueChange: (value: boolean) => void;
  },
) {
  return (
    <SettingsControlRow
      disabled={props.disabled}
      icon={props.icon}
      label={props.label}
      subtitle={props.subtitle}
    >
      <ThemedSwitch
        style={{ alignSelf: "center" }}
        accessibilityLabel={props.label}
        disabled={props.disabled}
        onValueChange={props.onValueChange}
        value={props.value === true}
      />
    </SettingsControlRow>
  );
}
