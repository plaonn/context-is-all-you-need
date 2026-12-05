import {
  type PluginClientContext,
  type PluginSidebarItemProps,
} from "@getpaseo/plugin/client";
import { SidebarRow } from "@getpaseo/plugin/client/ui";
import { messages } from "./client/strings";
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
  client.addScreen({
    id: "map",
    title: messages.message("map"),
    Component: MapScreen,
  });
  client.addSidebarHeaderItem({
    id: "map",
    title: messages.message("map"),
    Component: Item,
  });
  client.addSettingsScreen({
    id: "settings",
    title: messages.message("map"),
    icon: "Network",
    Component: MapSettings,
  });
  return () => {};
}
