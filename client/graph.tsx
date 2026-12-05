import { BadgeChip } from "./badge";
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
import type { Badge } from "./projection";
type GraphNode = TreeNode & { status: string; detail?: string; badge?: Badge };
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
}: {
  project: string;
  nodes: GraphNode[];
  selected: string | null;
  onSelect: (id: string) => void;
  colors: PluginScreenProps["theme"]["colors"];
  counts: Record<string, string>;
}) {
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
  const autoFit = useRef(!sessions.has(project));
  const selectRef = useRef(onSelect);
  selectRef.current = onSelect;
  useEffect(() => {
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
        next[n.id] = old[n.id] ??
          sessions.get(project)?.[n.id] ?? {
            x: 350 + Math.cos(i * 2.4) * radius,
            y: 260 + Math.sin(i * 2.4) * radius,
            vx: 0,
            vy: 0,
          };
      });
      return next;
    });
    setHeat((h) => h + 1);
  }, [project, nodes.map((n) => n.id + ":" + n.parent).join("|")]);
  const centered = useRef<string | null>(null);
  useEffect(() => {
    if (!selected) {
      centered.current = null;
      return;
    }
    if (centered.current !== selected && positions[selected]) {
      centered.current = selected;
      setOffset({
        x: size.width / 2 - positions[selected].x * scaleRef.current,
        y: size.height / 2 - positions[selected].y * scaleRef.current,
      });
    }
  }, [selected, positions, size.width, size.height]);
  useEffect(() => {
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
  }, [heat, project, nodes.map((n) => n.id + ":" + n.parent).join("|")]);
  useEffect(() => {
    if (!settled || !autoFit.current || selected) return;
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
  const layout = (e: LayoutChangeEvent) => setSize(e.nativeEvent.layout);
  return (
    <View
      style={{
        height: 560,
        borderWidth: 1,
        borderColor: colors.border,
        overflow: "hidden",
      }}
      onLayout={layout}
    >
      <View style={{ flexDirection: "row", gap: 15, padding: 8, zIndex: 5 }}>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            autoFit.current = false;
            setScale((s) => Math.min(2, s * 1.25));
          }}
        >
          <Text style={{ color: colors.foreground }}>Zoom in</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            autoFit.current = false;
            setScale((s) => Math.max(0.3, s / 1.25));
          }}
        >
          <Text style={{ color: colors.foreground }}>Zoom out</Text>
        </Pressable>
      </View>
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
          {nodes.map((n) => {
            const a = positions[n.id],
              b = n.parent ? positions[n.parent] : undefined;
            if (!a || !b) return null;
            const dx = a.x - b.x,
              dy = a.y - b.y;
            return (
              <View
                key={"edge-" + n.id}
                pointerEvents="none"
                style={{
                  position: "absolute",
                  left: b.x,
                  top: b.y,
                  width: Math.hypot(dx, dy),
                  height: 1,
                  ...(n.status === "unlinked workspace"
                    ? {
                        borderTopWidth: 1,
                        borderStyle: "dashed" as const,
                        borderColor: colors.foregroundMuted,
                      }
                    : { backgroundColor: colors.foregroundMuted }),
                  transformOrigin: "0 0",
                  transform: [{ rotate: `${Math.atan2(dy, dx)}rad` }],
                }}
              />
            );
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
                  savePosition={(point) => {
                    sessions.set(project, {
                      ...sessions.get(project),
                      [n.id]: point,
                    });
                  }}
                  reheat={() => {
                    autoFit.current = false;
                    setHeat((h) => h + 1);
                  }}
                  selected={selected === n.id}
                  colors={colors}
                  counts={counts[n.id] ?? ""}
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
}: {
  node: GraphNode;
  point: Point;
  scaleRef: React.RefObject<number>;
  setPositions: React.Dispatch<React.SetStateAction<Record<string, Point>>>;
  onSelect: () => void;
  reheat: () => void;
  savePosition: (point: Point) => void;
  selected: boolean;
  colors: PluginScreenProps["theme"]["colors"];
  counts: string;
}) {
  const current = useRef(point);
  current.current = point;
  const base = useRef(point);
  const moved = useRef(false);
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
          setPositions((old) => {
            const point = pin(old[node.id], x, y);
            callback.current.savePosition(point);
            return { ...old, [node.id]: point };
          });
        },
        onPanResponderRelease: () => {
          if (moved.current) callback.current.reheat();
          else callback.current.onSelect();
        },
      }),
    [node.id, setPositions, scaleRef],
  );
  return (
    <View
      {...responder.panHandlers}
      accessible
      accessibilityRole="button"
      accessibilityLabel={node.title}
      style={{
        position: "absolute",
        left: point.x - (node.status === "project" ? 115 : 65),
        top: point.y - (node.status === "project" ? 50 : 22),
        width: node.status === "project" ? 230 : 130,
        minHeight: node.status === "project" ? 100 : 44,
        padding: 5,
        borderRadius: 8,
        borderWidth: selected ? 2 : 1,
        borderColor: selected ? colors.foreground : colors.border,
        backgroundColor: colors.surface1,
        opacity: ["done", "dropped"].includes(node.status) ? 0.45 : 1,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        {node.badge && <BadgeChip value={node.badge} colors={colors} />}
        <Text
          selectable={false}
          numberOfLines={2}
          style={{
            color: colors.foreground,
            fontSize: node.status === "project" ? 20 : 12,
            fontWeight: node.status === "project" ? "700" : "400",
            flex: 1,
          }}
        >
          {node.title}
        </Text>
      </View>
      <Text
        selectable={false}
        style={{ color: colors.foregroundMuted, fontSize: 10 }}
      >
        {node.badge
          ? node.status === "project"
            ? "project"
            : node.status === "unlinked workspace"
              ? "unlinked workspace"
              : node.status === "workspace"
                ? "workspace"
                : "agent"
          : node.status}{" "}
        {counts}
      </Text>
      {node.detail ? (
        <Text
          selectable={false}
          numberOfLines={2}
          style={{ color: colors.foregroundMuted, fontSize: 10 }}
        >
          {node.detail}
        </Text>
      ) : null}
    </View>
  );
}
