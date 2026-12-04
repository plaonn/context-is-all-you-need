import {
  type PluginClientContext,
  type PluginSidebarItemProps,
} from "@getpaseo/plugin/client";
import { SidebarRow } from "@getpaseo/plugin/client/ui";
import { MapScreen, MapSettings } from "./client/map";
function Item({ currentScreen, openScreen }: PluginSidebarItemProps) {
  return (
    <SidebarRow
      icon="Network"
      active={currentScreen?.screenId === "map"}
      onPress={() => openScreen({ screenId: "map" })}
    />
  );
}
export default function contribute(client: PluginClientContext) {
  client.addScreen({ id: "map", title: "Idea map", Component: MapScreen });
  client.addSidebarHeaderItem({
    id: "map",
    title: "Idea map",
    Component: Item,
  });
  client.addSettingsScreen({
    id: "settings",
    title: "Idea map",
    icon: "Network",
    Component: MapSettings,
  });
  return () => {};
}
