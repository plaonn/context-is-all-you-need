import { Icon } from "@getpaseo/plugin/client/ui";
import { useTranslation } from "@getpaseo/plugin/client";
import { messages } from "./strings";
import { BadgeChip } from "./badge";
import type { Pin, Pins } from "./layout";
import {
  fitCenter,
  separate,
  pin,
  integrate,
  radial,
  type Point,
} from "./physics";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  PanResponder,
  Pressable,
  Text,
  View,
  type LayoutChangeEvent,
} from "react-native";
import type { PluginScreenProps } from "@getpaseo/plugin/client";
import type { TreeNode } from "./view-model";
import { badgeOrder, type Badge } from "./projection";
type GraphNode = TreeNode & {
  status: string;
  detail?: string;
  badge?: Badge;
  dots?: Badge[];
  /** Changed since the user last left this project. */
  changed?: boolean;
  /** Work node whose branch has commits on no remote (inferred from git). */
  local?: boolean;
  /** Project node: how many nodes are marked changed. */
  changedCount?: number;
};
const sessions = new Map<string, Record<string, Point>>();
const viewports = new Map<
  string,
  { offset: { x: number; y: number }; scale: number }
>();
export function Graph({
  project,
  nodes,
  selected,
  onSelect,
  colors,
  counts,
  onAll,
  onAdd,
  pins,
  layoutReady,
  layoutUnavailable,
  onPin,
}: {
  project: string;
  nodes: GraphNode[];
  selected: string | null;
  onSelect: (id: string) => void;
  colors: PluginScreenProps["theme"]["colors"];
  counts: Record<string, string>;
  onAll: () => void;
  onAdd: () => void;
  pins: Pins;
  layoutReady: boolean;
  layoutUnavailable: boolean;
  onPin: (id: string, position: Pin) => void;
}) {
  const { t } = useTranslation(messages);
  const urgentRank = Math.min(
    ...nodes.flatMap((n) => n.dots ?? []).map((b) => badgeOrder.indexOf(b)),
    badgeOrder.length,
  );
  const rootId = nodes.find((n) => n.status === "project")?.id;
  const [positions, setPositions] = useState<Record<string, Point>>(() => ({
    ...sessions.get(project),
  }));
  const [size, setSize] = useState({ width: 700, height: 540 });
  const [offset, setOffset] = useState(
    () => viewports.get(project)?.offset ?? { x: 0, y: 0 },
  );
  const [scale, setScale] = useState(() => viewports.get(project)?.scale ?? 1);
  useEffect(() => {
    viewports.set(project, { offset, scale });
  }, [project, offset, scale]);
  const scaleRef = useRef(scale);
  scaleRef.current = scale;
  const offsetRef = useRef(offset);
  offsetRef.current = offset;
  const start = useRef({ x: 0, y: 0 });
  const [heat, setHeat] = useState(0);
  const [settled, setSettled] = useState(0);
  const autoFit = useRef(true);
  const selectRef = useRef(onSelect);
  selectRef.current = onSelect;
  const pinSignature = JSON.stringify(pins);
  // Stored pins apply before physics runs; other nodes stay automatic.
  useEffect(() => {
    if (!layoutReady) return;
    setPositions((old) => {
      const next: Record<string, Point> = {};
      nodes.forEach((n, i) => {
        if (n.status === "project") {
          next[n.id] = pin({ x: 350, y: 260, vx: 0, vy: 0 }, 350, 260);
          return;
        }
        const radius = n.id.startsWith("agent:")
          ? 380
          : n.id.startsWith("ws:")
            ? 280
            : 180;
        const point = old[n.id] ??
          sessions.get(project)?.[n.id] ?? {
            x: 350 + Math.cos(i * 2.4) * radius,
            y: 260 + Math.sin(i * 2.4) * radius,
            vx: 0,
            vy: 0,
          };
        const saved = pins[n.id];
        next[n.id] = saved ? pin(point, saved.x, saved.y) : point;
      });
      return next;
    });
    setHeat((h) => h + 1);
  }, [
    project,
    nodes.map((n) => n.id + ":" + n.parent).join("|"),
    layoutReady,
    pinSignature,
  ]);
  const centered = useRef<string | null>(null);
  useEffect(() => {
    if (!selected) {
      centered.current = null;
      return;
    }
    if (
      centered.current !== selected + ":" + size.width + ":" + size.height &&
      positions[selected]
    ) {
      centered.current = selected + ":" + size.width + ":" + size.height;
      setOffset({
        x: size.width / 2 - positions[selected].x * scaleRef.current,
        y: size.height / 2 - positions[selected].y * scaleRef.current,
      });
    }
  }, [selected, positions, size.width, size.height]);
  useEffect(() => {
    if (!layoutReady) return;
    let alpha = 1,
      handle: ReturnType<typeof setTimeout>;
    let cancelled = false;
    const tick = () => {
      if (cancelled) return;
      if (alpha < 0.025) {
        setSettled((n) => n + 1);
        return;
      }
      setPositions((old) => {
        const next = Object.fromEntries(
          Object.entries(old).map(([k, v]) => [k, { ...v }]),
        );
        const arr = nodes.map((n) => next[n.id]).filter(Boolean);
        for (let i = 0; i < arr.length; i++) {
          const a = arr[i];
          for (let j = i + 1; j < arr.length; j++) {
            const b = arr[j],
              dx = a.x - b.x,
              dy = a.y - b.y,
              d2 = Math.max(100, dx * dx + dy * dy),
              f = (1800 * alpha) / d2 / Math.sqrt(d2);
            a.vx += dx * f;
            a.vy += dy * f;
            b.vx -= dx * f;
            b.vy -= dy * f;
            separate(
              a,
              b,
              alpha,
              nodes[i]?.status === "project",
              nodes[j]?.status === "project",
            );
          }
        }
        for (const n of nodes) {
          const a = next[n.id],
            b = n.parent ? next[n.parent] : undefined;
          if (a && b) {
            const dx = b.x - a.x,
              dy = b.y - a.y,
              d = Math.max(1, Math.hypot(dx, dy)),
              f = ((d - 240) * 0.007 * alpha) / d;
            a.vx += dx * f;
            a.vy += dy * f;
            b.vx -= dx * f;
            b.vy -= dy * f;
          }
        }
        const root = rootId ? next[rootId] : undefined;
        if (root)
          for (const n of nodes) {
            const p = next[n.id];
            if (p && n.id !== rootId) {
              const radius = n.id.startsWith("agent:")
                ? 380
                : n.id.startsWith("ws:")
                  ? 280
                  : 180;
              const parent = n.parent ? next[n.parent] : undefined;
              if (parent && n.parent !== rootId && p.fx === undefined) {
                const dx = parent.x - root.x,
                  dy = parent.y - root.y,
                  d = Math.max(1, Math.hypot(dx, dy));
                p.vx += (root.x + (dx / d) * radius - p.x) * 0.008 * alpha;
                p.vy += (root.y + (dy / d) * radius - p.y) * 0.008 * alpha;
              }
              radial(p, root, radius, alpha);
            }
          }
        for (const a of arr) integrate(a);
        sessions.set(project, next);
        return next;
      });
      alpha *= 0.94;
      handle = setTimeout(tick, 32);
    };
    tick();
    return () => {
      cancelled = true;
      clearTimeout(handle);
    };
  }, [
    heat,
    project,
    nodes.map((n) => n.id + ":" + n.parent).join("|"),
    layoutReady,
  ]);
  useEffect(() => {
    if (!settled || !autoFit.current || selected || !measured.current) return;
    const root = rootId ? positions[rootId] : undefined;
    if (!root) return;
    const frame = fitCenter(
      Object.values(positions),
      root,
      size.width,
      size.height,
    );
    autoFit.current = false;
    setScale(frame.scale);
    setOffset({ x: frame.x, y: frame.y });
  }, [settled, selected, size.width, size.height]);
  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          autoFit.current = false;
          start.current = offsetRef.current;
        },
        onPanResponderMove: (_, g) =>
          setOffset({ x: start.current.x + g.dx, y: start.current.y + g.dy }),
      }),
    [],
  );
  const measured = useRef(false);
  const layout = (e: LayoutChangeEvent) => {
    measured.current = true;
    setSize(e.nativeEvent.layout);
  };
  return (
    <View
      style={{
        flex: 1,
        minHeight: 440,
        overflow: "hidden",
      }}
      onLayout={layout}
    >
      <View
        style={{
          position: "absolute",
          top: 12,
          left: 12,
          zIndex: 10,
          flexDirection: "row",
          gap: 4,
          padding: 5,
          borderRadius: 12,
          backgroundColor: colors.surface1,
          borderWidth: 1,
          borderColor: colors.border,
        }}
      >
        {[
          { icon: "LayoutGrid", label: t("all"), onPress: onAll },
          { icon: "Plus", label: t("add"), onPress: onAdd },
          {
            icon: "ZoomIn",
            label: t("zoomIn"),
            onPress: () => {
              autoFit.current = false;
              setScale((s) => Math.min(2, s * 1.25));
            },
          },
          {
            icon: "ZoomOut",
            label: t("zoomOut"),
            onPress: () => {
              autoFit.current = false;
              setScale((s) => Math.max(0.2, s / 1.25));
            },
          },
          {
            icon: "Maximize",
            label: t("fit"),
            onPress: () => {
              const root = rootId ? positions[rootId] : undefined;
              if (root) {
                const frame = fitCenter(
                  Object.values(positions),
                  root,
                  size.width,
                  size.height,
                );
                setScale(frame.scale);
                setOffset({ x: frame.x, y: frame.y });
              }
            },
          },
        ].map((x) => (
          <Pressable
            key={x.icon}
            accessibilityRole="button"
            accessibilityLabel={x.label}
            onPress={x.onPress}
            style={{ padding: 7 }}
          >
            <Icon name={x.icon} size={18} color={colors.foreground} />
          </Pressable>
        ))}
      </View>
      {layoutUnavailable && (
        <Text
          style={{
            position: "absolute",
            left: 12,
            bottom: 8,
            zIndex: 10,
            fontSize: 11,
            color: colors.foregroundMuted,
          }}
        >
          {t("layoutUnavailable")}
        </Text>
      )}
      <View style={{ flex: 1 }} {...pan.panHandlers}>
        <View
          style={{
            position: "absolute",
            left: offset.x,
            top: offset.y,
            transformOrigin: "0 0",
            transform: [{ scale }],
          }}
        >
          {nodes.flatMap((n) => {
            const end = positions[n.id],
              start = n.parent ? positions[n.parent] : undefined;
            if (!end || !start) return [];
            const roots = nodes
              .filter((x) => x.parent === rootId && !x.id.startsWith("ws:"))
              .map((x) => x.id);
            let branch = n;
            const seen = new Set<string>();
            while (
              branch.parent &&
              branch.parent !== rootId &&
              !seen.has(branch.id)
            ) {
              seen.add(branch.id);
              branch = nodes.find((x) => x.id === branch.parent) ?? branch;
              if (seen.has(branch.id)) break;
            }
            const palette = [
              colors.foreground,
              colors.statusWarning,
              colors.statusDanger,
              colors.accent,
              colors.statusSuccess,
            ];
            const color =
              palette[Math.max(0, roots.indexOf(branch.id)) % palette.length];
            const isRoot = n.parent === rootId;
            const width = isRoot ? 3 : n.id.startsWith("ws:") ? 1.5 : 2;
            const dx = end.x - start.x,
              dy = end.y - start.y;
            const control = {
              x: (start.x + end.x) / 2 - dy * 0.15,
              y: (start.y + end.y) / 2 + dx * 0.15,
            };
            const point = (u: number) => ({
              x:
                (1 - u) * (1 - u) * start.x +
                2 * (1 - u) * u * control.x +
                u * u * end.x,
              y:
                (1 - u) * (1 - u) * start.y +
                2 * (1 - u) * u * control.y +
                u * u * end.y,
            });
            return Array.from({ length: 12 }, (_, i) => {
              if (n.status === "unlinked workspace" && i % 2) return null;
              const a = point(i / 12),
                b = point((i + 1) / 12);
              return (
                <View
                  key={`${n.id}-${i}`}
                  pointerEvents="none"
                  style={{
                    position: "absolute",
                    left: a.x,
                    top: a.y,
                    width: Math.hypot(b.x - a.x, b.y - a.y) + 1,
                    height: width,
                    backgroundColor: color,
                    transformOrigin: "0 0",
                    transform: [
                      { rotate: `${Math.atan2(b.y - a.y, b.x - a.x)}rad` },
                    ],
                  }}
                />
              );
            });
          })}
          {nodes.map(
            (n) =>
              positions[n.id] && (
                <GraphItem
                  key={n.id}
                  node={n}
                  point={positions[n.id]}
                  scaleRef={scaleRef}
                  setPositions={setPositions}
                  onSelect={() => selectRef.current(n.id)}
                  savePosition={(position) => onPin(n.id, position)}
                  reheat={() => {
                    autoFit.current = false;
                    setHeat((h) => h + 1);
                  }}
                  selected={selected === n.id}
                  colors={colors}
                  counts={counts[n.id] ?? ""}
                  urgentRank={urgentRank}
                  branchColor={(() => {
                    const roots = nodes
                      .filter(
                        (x) => x.parent === rootId && !x.id.startsWith("ws:"),
                      )
                      .map((x) => x.id);
                    let x = n;
                    const seen = new Set<string>();
                    while (x.parent && x.parent !== rootId && !seen.has(x.id)) {
                      seen.add(x.id);
                      x = nodes.find((z) => z.id === x.parent) ?? x;
                    }
                    return [
                      colors.foreground,
                      colors.statusWarning,
                      colors.statusDanger,
                      colors.accent,
                      colors.statusSuccess,
                    ][Math.max(0, roots.indexOf(x.id)) % 5];
                  })()}
                />
              ),
          )}
        </View>
      </View>
    </View>
  );
}
function GraphItem({
  node,
  point,
  scaleRef,
  setPositions,
  onSelect,
  reheat,
  savePosition,
  selected,
  colors,
  counts,
  branchColor,
  urgentRank,
}: {
  node: GraphNode;
  point: Point;
  scaleRef: React.RefObject<number>;
  setPositions: React.Dispatch<React.SetStateAction<Record<string, Point>>>;
  onSelect: () => void;
  reheat: () => void;
  savePosition: (position: Pin) => void;
  selected: boolean;
  colors: PluginScreenProps["theme"]["colors"];
  counts: string;
  branchColor: string;
  urgentRank: number;
}) {
  const current = useRef(point);
  current.current = point;
  const base = useRef(point);
  const moved = useRef(false);
  const dragged = useRef<Pin>(point);
  const callback = useRef({ onSelect, reheat, savePosition });
  callback.current = { onSelect, reheat, savePosition };
  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          base.current = current.current;
          moved.current = false;
        },
        onPanResponderMove: (_, g) => {
          if (node.status === "project") return;
          if (Math.abs(g.dx) + Math.abs(g.dy) > 2) moved.current = true;
          if (!moved.current) return;
          const x = base.current.x + g.dx / scaleRef.current,
            y = base.current.y + g.dy / scaleRef.current;
          dragged.current = { x, y };
          setPositions((old) => ({
            ...old,
            [node.id]: pin(old[node.id], x, y),
          }));
        },
        onPanResponderRelease: () => {
          if (moved.current) {
            callback.current.savePosition(dragged.current);
            callback.current.reheat();
          } else callback.current.onSelect();
        },
      }),
    [node.id, setPositions, scaleRef],
  );
  const { t } = useTranslation(messages);
  const isProject = node.status === "project",
    isWork = node.id.startsWith("ws:");
  const dot = (b: Badge) =>
    b === "Error"
      ? colors.statusDanger
      : b === "Approval needed" ||
          b === "Decision needed" ||
          b === "Review needed"
        ? colors.statusWarning
        : b === "Running"
          ? colors.accent
          : b === "Done"
            ? colors.statusSuccess
            : colors.foregroundMuted;
  const urgent =
    urgentRank <= badgeOrder.indexOf("Review needed") &&
    node.dots?.some((b) => badgeOrder.indexOf(b) === urgentRank);
  return (
    <View
      {...responder.panHandlers}
      accessible
      accessibilityRole="button"
      accessibilityLabel={[
        node.title,
        node.changed ? t("changed") : "",
        node.local ? t("local") : "",
        node.changedCount ? `${node.changedCount} ${t("changedCount")}` : "",
      ]
        .filter(Boolean)
        .join(", ")}
      style={{
        position: "absolute",
        left: point.x - (isProject ? 110 : 65),
        top: point.y - (isProject ? 50 : 18),
        width: isProject ? 220 : 130,
        minHeight: isProject ? 100 : 36,
        padding: isProject ? 16 : 7,
        borderRadius: isProject ? 50 : isWork ? 24 : 0,
        borderWidth: isProject ? 2 : isWork ? 1 : 0,
        borderColor: isProject
          ? colors.accent
          : isWork
            ? branchColor
            : colors.surface0,
        backgroundColor: isProject
          ? colors.surface1
          : isWork
            ? colors.surface1
            : colors.surface0,
        opacity: ["done", "dropped"].includes(node.status) ? 0.45 : 1,
        ...(urgent
          ? {
              shadowColor: colors.statusWarning,
              shadowOpacity: 0.6,
              shadowRadius: 10,
              elevation: 4,
            }
          : {}),
        ...(selected
          ? { borderBottomWidth: 2, borderBottomColor: branchColor }
          : {}),
      }}
    >
      {node.changed && (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            top: -4,
            right: -4,
            width: 10,
            height: 10,
            borderRadius: 5,
            backgroundColor: colors.accent,
            borderWidth: 2,
            borderColor: colors.surface0,
          }}
        />
      )}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
        {isProject && node.badge && (
          <BadgeChip value={node.badge} colors={colors} />
        )}
        {isWork &&
          (node.dots ?? (node.badge ? [node.badge] : [])).map((b, i) => (
            <View
              key={i}
              style={{
                width: 8,
                height: 8,
                borderRadius: 4,
                backgroundColor: dot(b),
              }}
            />
          ))}
        <Text
          selectable={false}
          numberOfLines={2}
          style={{
            color: isProject || isWork ? colors.foreground : branchColor,
            fontWeight: isProject ? "700" : "500",
            fontSize: isProject ? 19 : 13,
            flex: 1,
          }}
        >
          {node.title}
        </Text>
      </View>
      {!isProject && !isWork && node.status !== "active" && (
        <Text style={{ color: colors.foregroundMuted, fontSize: 10 }}>
          {node.status === "idea" ||
          node.status === "blocked" ||
          node.status === "done" ||
          node.status === "dropped"
            ? t(node.status)
            : node.status}
        </Text>
      )}
      {isWork && node.local && (
        // Outlined, because git only lets the plugin infer it (R10).
        <View
          style={{
            alignSelf: "flex-start",
            marginTop: 3,
            paddingHorizontal: 5,
            borderRadius: 6,
            borderWidth: 1,
            borderColor: colors.statusWarning,
          }}
        >
          <Text style={{ color: colors.statusWarning, fontSize: 10 }}>
            {t("local")}
          </Text>
        </View>
      )}
      {isProject && (
        <Text
          numberOfLines={2}
          style={{ color: colors.foregroundMuted, fontSize: 10 }}
        >
          {node.detail}
        </Text>
      )}
      {isProject && !!node.changedCount && (
        <Text style={{ color: colors.accent, fontSize: 11, fontWeight: "600" }}>
          {node.changedCount} {t("changedCount")}
        </Text>
      )}
    </View>
  );
}
