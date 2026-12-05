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
  const label: Record<Badge, string> = {
    Error: "오류",
    "Approval needed": "승인",
    "Decision needed": "결정",
    "Review needed": "검토",
    Running: "실행",
    Done: "완료",
    Idle: "쉼",
  };
  return (
    <View
      accessibilityLabel={value}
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
