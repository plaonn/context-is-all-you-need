import { AppRegistry, Text, View, useWindowDimensions } from "react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MapScreen } from "../client/map";

const client = new QueryClient();
const colors = {
  surface0: "#ffffff",
  surface1: "#f4f4f6",
  surface2: "#e8e8ec",
  foreground: "#18181b",
  foregroundMuted: "#63636b",
  border: "#c9c9d0",
  accent: "#2563c9",
  statusWarning: "#b45d00",
  statusDanger: "#c0262d",
  statusSuccess: "#18794e",
};

function App() {
  const compact = useWindowDimensions().width < 700;
  const props = {
    theme: { colors },
    host: { id: "preview" },
    // `?android`: the platform whose system Back the screen takes.
    layout: {
      compact,
      platform:
        (globalThis as any).location.search === "?android" ? "android" : "web",
    },
  } as unknown as Parameters<typeof MapScreen>[0];
  return (
    <QueryClientProvider client={client}>
      <View style={{ flex: 1, backgroundColor: colors.surface0 }}>
        <Text style={{ padding: 8, fontSize: 12, color: colors.statusWarning }}>
          Preview · illustrative fixture data
        </Text>
        <MapScreen {...props} />
      </View>
    </QueryClientProvider>
  );
}
AppRegistry.registerComponent("preview", () => App);
AppRegistry.runApplication("preview", {
  rootTag: (globalThis as any).document.getElementById("root"),
});
