import { MenuView } from "@react-native-menu/menu";
import { useGT } from "gt-react-native";
import type { ReactElement } from "react";
import { Platform, View, type PressableProps, type StyleProp, type ViewStyle } from "react-native";

import { SymbolView } from "./AppSymbol";
import { ControlPillMenu } from "./ControlPill";

export function MediaActionsMenu(props: {
  // Structural: ViewCode's `lib/mediaActions` and upstream's `state/mediaActions` both feed it.
  readonly media: {
    readonly title: string | undefined;
    readonly actions: ReadonlyArray<{
      readonly id: string;
      readonly title: string;
      readonly run: () => void;
      readonly disabled?: boolean;
    }>;
  };
  readonly inModal?: boolean;
  readonly openOnLongPress?: boolean;
  readonly children?: ReactElement<PressableProps> | ReactElement;
  readonly style?: StyleProp<ViewStyle>;
}) {
  const gt = useGT();
  if (props.media.actions.length === 0) return props.children ?? null;
  // Android's normal anchored menu lives in the app-root portal, behind native modals.
  const nativeAndroidMenu = props.inModal && Platform.OS === "android";
  const Menu = nativeAndroidMenu ? MenuView : ControlPillMenu;
  return (
    <Menu
      title={props.media.title}
      style={props.style}
      shouldOpenOnLongPress={props.openOnLongPress ?? props.children !== undefined}
      actions={props.media.actions.map(({ id, title, disabled }) => ({
        id,
        title,
        attributes: { disabled: disabled ?? false },
      }))}
      onPressAction={({ nativeEvent }) => {
        props.media.actions.find(({ id }) => id === nativeEvent.event)?.run();
      }}
    >
      {props.children ?? (
        <View
          accessible
          accessibilityRole="button"
          accessibilityLabel={gt`Media actions`}
          className="min-h-[44px] min-w-[44px] items-center justify-center rounded-md bg-black/60 android:min-h-[48px] android:min-w-[48px]"
        >
          <SymbolView name="ellipsis" size={20} tintColor="#ffffff" type="monochrome" />
        </View>
      )}
    </Menu>
  );
}
