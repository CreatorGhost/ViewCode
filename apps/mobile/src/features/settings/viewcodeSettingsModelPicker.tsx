import { LegendList } from "@legendapp/list/react-native";
import type { ProviderOptionSelection } from "@t3tools/contracts/model";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import { getProviderOptionCurrentLabel } from "@t3tools/shared/model";
import { foldSearchText } from "@t3tools/shared/path";
import { useGT } from "gt-react-native";
import { useState } from "react";
import { Platform, View } from "react-native";

import { AppText as Text } from "../../components/ui/AppText";
import { EmptyState } from "../../components/ui/EmptyState";
import { ListChoiceRow } from "../../components/ui/ListChoiceRow";
import { ProviderIcon } from "../../components/ProviderIcon";
import { cn } from "../../lib/cn";
import type { ModelOption, ProviderGroup } from "../../lib/modelOptions";
import {
  applyProviderOptionSelection,
  resolveProviderOptionDescriptors,
} from "../../lib/providerOptions";
import { NativeScrollView } from "../../native/NativeScrollViewMarker";
import { PullRequestSearchSheet } from "../pull-requests/PullRequestSearchSheet";
import { SettingsSection } from "./components/SettingsSection";
import { SettingsSelectRow } from "./components/SettingsSelectRow";
import { SettingsSwitchRow } from "./components/SettingsSwitchRow";

type Row =
  | { readonly kind: "heading"; readonly key: string; readonly group: ProviderGroup }
  | {
      readonly kind: "model";
      readonly key: string;
      readonly option: ModelOption;
      readonly first: boolean;
      readonly last: boolean;
    };

/**
 * ViewCode: picks the model a setting saves. Upstream reuses its thread model picker here, but
 * ViewCode's picker stages a chat's model and its handoff, so settings get this plain list.
 */
export function ViewCodeSettingsModelPicker(props: {
  readonly providerGroups: ReadonlyArray<ProviderGroup>;
  readonly selectedModel: ModelSelection | null;
  /** The choice that saves no model, for settings that have one. */
  readonly noModel?: {
    readonly label: string;
    readonly selected: boolean;
    readonly onSelect: () => void;
  };
  readonly onSelectModel: (option: ModelOption) => void;
  readonly onUpdateOptionSelections: (options: ReadonlyArray<ProviderOptionSelection>) => void;
}) {
  const gt = useGT();
  const [query, setQuery] = useState("");
  const needle = foldSearchText(query.trim());
  const isSelected = (option: ModelOption) =>
    props.selectedModel !== null &&
    option.selection.instanceId === props.selectedModel.instanceId &&
    option.selection.model === props.selectedModel.model;
  const rows = props.providerGroups.flatMap((group): Row[] => {
    const models = group.models.filter(
      (option) =>
        isSelected(option) ||
        (option.isHidden !== true &&
          foldSearchText(`${option.label} ${option.slug} ${option.providerLabel}`).includes(
            needle,
          )),
    );
    if (models.length === 0) return [];
    return [
      { kind: "heading", key: `provider:${group.providerKey}`, group },
      ...models.map((option, index) => ({
        kind: "model" as const,
        key: option.key,
        option,
        first: index === 0,
        last: index === models.length - 1,
      })),
    ];
  });
  const selected = props.providerGroups
    .flatMap((group) => group.models)
    .find((option) => isSelected(option));
  const descriptors = resolveProviderOptionDescriptors({
    capabilities: selected?.capabilities,
    selections: props.selectedModel?.options,
  });
  const change = (id: string, value: string | boolean) => {
    const next = applyProviderOptionSelection(descriptors, { id, value });
    if (next !== null) props.onUpdateOptionSelections(next);
  };

  return (
    <PullRequestSearchSheet
      title={gt`Choose a model`}
      placeholder={gt`Search models`}
      closeAccessibilityLabel={gt`Close models`}
      clearAccessibilityLabel={gt`Clear model search`}
      query={query}
      onQueryChange={setQuery}
    >
      {({ paddingBottom }) => (
        <LegendList
          renderScrollComponent={NativeScrollView}
          data={rows}
          keyExtractor={(row) => row.key}
          extraData={props.selectedModel}
          estimatedItemSize={56}
          className="flex-1"
          contentInsetAdjustmentBehavior="automatic"
          automaticallyAdjustKeyboardInsets={Platform.OS === "ios"}
          keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom }}
          ListHeaderComponent={
            <View className="gap-4">
              {props.noModel ? (
                <SettingsSection>
                  <ListChoiceRow
                    label={props.noModel.label}
                    selected={props.noModel.selected}
                    onPress={props.noModel.onSelect}
                  />
                </SettingsSection>
              ) : null}
              {selected && descriptors.length > 0 ? (
                <SettingsSection separated title={selected.label}>
                  {descriptors.map((descriptor) =>
                    descriptor.type === "boolean" ? (
                      <SettingsSwitchRow
                        key={descriptor.id}
                        label={descriptor.label}
                        value={descriptor.currentValue === true}
                        onValueChange={(value) => change(descriptor.id, value)}
                      />
                    ) : (
                      <SettingsSelectRow
                        key={descriptor.id}
                        label={descriptor.label}
                        value={getProviderOptionCurrentLabel(descriptor) ?? ""}
                        actions={descriptor.options.map((option) => ({
                          id: option.id,
                          title: option.label,
                          state: descriptor.currentValue === option.id ? "on" : "off",
                        }))}
                        onSelect={(id) => change(descriptor.id, id)}
                      />
                    ),
                  )}
                </SettingsSection>
              ) : null}
            </View>
          }
          renderItem={({ item }) =>
            item.kind === "heading" ? (
              <View className="flex-row items-center gap-2 px-2 pb-2 pt-5">
                <ProviderIcon provider={item.group.models[0]?.providerDriver} size={16} />
                <Text className="min-w-0 flex-1 text-sm text-foreground-muted" numberOfLines={1}>
                  {item.group.providerLabel}
                </Text>
              </View>
            ) : (
              <View
                className={cn(
                  "overflow-hidden",
                  item.first && "rounded-t-2xl",
                  item.last && "rounded-b-2xl",
                )}
              >
                <ListChoiceRow
                  label={item.option.label}
                  {...(item.option.notice ? { description: item.option.notice } : {})}
                  selected={isSelected(item.option)}
                  separated={!item.first}
                  disabled={item.option.isUnavailable === true && !isSelected(item.option)}
                  onPress={() => props.onSelectModel(item.option)}
                />
              </View>
            )
          }
          ListEmptyComponent={
            <EmptyState
              title={gt`No models match`}
              detail={gt`Try another name.`}
              variant="plain"
            />
          }
        />
      )}
    </PullRequestSearchSheet>
  );
}
