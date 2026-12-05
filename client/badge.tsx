import { useTranslation } from "@getpaseo/plugin/client";
import { messages } from "./strings";
import { Text, View } from "react-native";
import type { PluginScreenProps } from "@getpaseo/plugin/client";
import type { Badge } from "./projection";
export function BadgeChip({
  value,
  colors,
}: {
  value: Badge;
  colors: PluginScreenProps["theme"]["colors"];
}) {
  const color: Record<Badge, string> = {
    Error: colors.statusDanger,
    "Approval needed": colors.statusWarning,
    "Decision needed": colors.statusWarning,
    "Review needed": colors.statusWarning,
    Running: colors.accent,
    Done: colors.statusSuccess,
    Idle: colors.foregroundMuted,
  };
  const { t } = useTranslation(messages);
  const label: Record<Badge, string> = {
    Error: t("error"),
    "Approval needed": t("approval"),
    "Decision needed": t("decision"),
    "Review needed": t("review"),
    Running: t("running"),
    Done: t("done"),
    Idle: t("idle"),
  };
  return (
    <View
      accessibilityLabel={label[value]}
      style={{ flexDirection: "row", alignItems: "center", marginRight: 6 }}
    >
      <View
        style={{
          width: 9,
          height: 9,
          borderRadius: value === "Approval needed" ? 1 : 5,
          backgroundColor:
            value === "Decision needed" ? colors.surface0 : color[value],
          borderWidth: value === "Decision needed" ? 2 : 0,
          borderColor: color[value],
          opacity: value === "Review needed" ? 0.5 : 1,
          marginRight: 3,
        }}
      />
      <Text style={{ color: color[value], fontSize: 10 }}>{label[value]}</Text>
    </View>
  );
}
