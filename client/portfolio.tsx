import { useState } from "react";
import { Pressable, Text, View, type LayoutChangeEvent } from "react-native";
import { useTranslation } from "@getpaseo/plugin/client";
import type { PluginScreenProps } from "@getpaseo/plugin/client";
import { messages } from "./strings";
import type { Badge } from "./projection";
import {
  branches,
  overviewLayout,
  cardHeight,
  type PortfolioFacts,
} from "./portfolio-model";

export type OverviewProject = {
  key: string;
  title: string;
  nodes: {
    id: string;
    parent: string | null;
    title: string;
    status: string;
  }[];
  /** One badge per work thread of the project, visible or not. */
  badges: Badge[];
};
type Colors = PluginScreenProps["theme"]["colors"];
type Open = (project: string, node?: string) => void;

export const needsOwner = (badges: Badge[]) =>
  badges.filter((b) =>
    ["Approval needed", "Decision needed", "Review needed"].includes(b),
  ).length;

export function Attention({
  badges,
  colors,
}: {
  badges: Badge[];
  colors: Colors;
}) {
  const { t } = useTranslation(messages);
  const waiting = needsOwner(badges),
    errors = badges.filter((b) => b === "Error").length;
  const chip = (label: string, color: string) => (
    <View
      style={{
        borderWidth: 1,
        borderColor: color,
        borderRadius: 10,
        paddingHorizontal: 7,
        paddingVertical: 1,
      }}
    >
      <Text style={{ color, fontSize: 11, fontWeight: "700" }}>{label}</Text>
    </View>
  );
  return (
    <View style={{ flexDirection: "row", gap: 4 }}>
      {waiting > 0 &&
        chip(`${waiting} ${t("needsYou")}`, colors.statusWarning)}
      {errors > 0 && chip(`${errors} ${t("error")}`, colors.statusDanger)}
    </View>
  );
}

export function Portfolio({
  projects,
  facts,
  colors,
  compact,
  onOpen,
}: {
  projects: OverviewProject[];
  facts: PortfolioFacts;
  colors: Colors;
  compact: boolean;
  onOpen: Open;
}) {
  const { t } = useTranslation(messages);
  const [width, setWidth] = useState(0);
  const trees = projects.map((p) =>
    branches(p.nodes, facts.tasks, compact ? 2 : 3),
  );
  const layout = overviewLayout(
    trees.map((tree) => tree.rows.map((row) => row.depth)),
    width,
  );
  const line = (key: string, style: object) => (
    <View
      key={key}
      pointerEvents="none"
      style={{
        position: "absolute",
        backgroundColor: colors.border,
        ...style,
      }}
    />
  );
  return (
    <View
      onLayout={(e: LayoutChangeEvent) =>
        setWidth(e.nativeEvent.layout.width)
      }
      style={{ height: width ? layout.height : 0, alignSelf: "stretch" }}
    >
      {width > 0 &&
        projects.map((project, i) => {
          const tree = trees[i],
            place = layout.projects[i];
          return (
            <View key={project.key}>
              {/* Each branch hangs from its parent card, or from the root. */}
              {tree.rows.flatMap((row, r) => {
                const parent = tree.rows.findIndex(
                  (x) => x.node.id === row.node.parent,
                );
                const from =
                  parent < 0
                    ? place.root
                    : place.rows[parent];
                const to = place.rows[r];
                const x = from.x + 12,
                  y = from.y + from.height,
                  middle = to.y + cardHeight / 2;
                return [
                  line(`v${row.node.id}`, {
                    left: x,
                    top: y,
                    width: 2,
                    height: middle - y,
                  }),
                  line(`h${row.node.id}`, {
                    left: x,
                    top: middle,
                    width: to.x - x,
                    height: 2,
                  }),
                ];
              })}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={project.title}
                onPress={() => onOpen(project.key)}
                style={{
                  position: "absolute",
                  left: place.root.x,
                  top: place.root.y,
                  width: place.root.width,
                  height: place.root.height,
                  padding: 12,
                  gap: 4,
                  borderRadius: 22,
                  borderWidth: 2,
                  borderColor: needsOwner(project.badges)
                    ? colors.statusWarning
                    : colors.accent,
                  backgroundColor: colors.surface1,
                }}
              >
                <View
                  style={{
                    flexDirection: "row",
                    justifyContent: "space-between",
                    alignItems: "center",
                  }}
                >
                  <Text
                    numberOfLines={1}
                    style={{
                      color: colors.foreground,
                      fontWeight: "700",
                      fontSize: 17,
                      flex: 1,
                    }}
                  >
                    {project.title}
                  </Text>
                  <Attention badges={project.badges} colors={colors} />
                </View>
                <Text
                  numberOfLines={2}
                  style={{ color: colors.foregroundMuted, fontSize: 12 }}
                >
                  {facts.goals[project.key] ?? t("noGoal")}
                </Text>
              </Pressable>
              {tree.rows.map((row, r) => {
                const state = facts.tasks[row.node.id],
                  at = place.rows[r];
                const color =
                  state === "in_review"
                    ? colors.statusWarning
                    : state
                      ? colors.accent
                      : colors.border;
                return (
                  <Pressable
                    key={row.node.id}
                    accessibilityRole="button"
                    accessibilityLabel={row.node.title}
                    onPress={() => onOpen(project.key, row.node.id)}
                    style={{
                      position: "absolute",
                      left: at.x,
                      top: at.y,
                      width: at.width,
                      height: at.height,
                      paddingHorizontal: 10,
                      justifyContent: "center",
                      borderRadius: 12,
                      borderWidth: state ? 2 : 1,
                      borderStyle: state ? "solid" : "dashed",
                      borderColor: color,
                      backgroundColor: colors.surface0,
                    }}
                  >
                    <Text
                      numberOfLines={state ? 1 : 2}
                      style={{
                        color: state
                          ? colors.foreground
                          : colors.foregroundMuted,
                        fontSize: 13,
                        fontWeight: state ? "600" : "400",
                      }}
                    >
                      {row.node.title}
                    </Text>
                    {state && (
                      <Text style={{ color, fontSize: 11 }}>
                        {t(state === "in_review" ? "inReview" : "inProgress")}
                      </Text>
                    )}
                  </Pressable>
                );
              })}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${project.title}: ${t("showAll")}`}
                onPress={() => onOpen(project.key)}
                style={{
                  position: "absolute",
                  left: place.footer.x,
                  top: place.footer.y,
                }}
              >
                <Text style={{ color: colors.foregroundMuted, fontSize: 12 }}>
                  {[
                    !tree.rows.length && t("nothingActive"),
                    tree.more && `+${tree.more} ${t("moreActive")}`,
                    tree.collapsed && `+${tree.collapsed} ${t("collapsed")}`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </Text>
              </Pressable>
            </View>
          );
        })}
    </View>
  );
}
