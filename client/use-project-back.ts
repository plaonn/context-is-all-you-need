import * as sdk from "@getpaseo/plugin/client";
import { useEffect, useRef } from "react";
import { BackHandler } from "react-native";
import { holdBack } from "./back-press";

// Hosts after 0.19.2 have this; SDK 0.18.2 does not declare it. A scope is held
// only while its screen is the open route, which is how this screen knows that
// it is in front. Without it, Back is left to the app.
const useActionScope = (
  sdk as {
    useActionScope?: (
      name: string,
      options: { active: boolean },
    ) => object | null;
  }
).useActionScope;

/** On Android, the system Back press leaves the focused project first. */
export function useProjectBack(
  platform: string,
  focused: boolean,
  onBack: () => void,
): void {
  const scope = useActionScope?.("project", {
    active: platform === "android" && focused,
  });
  const inFront = !!scope;
  const latest = useRef(onBack);
  latest.current = onBack;
  // Subscribes once per stay: Android asks the newest listener first, so
  // renewing this one would take Back from a sheet or sidebar opened over it.
  useEffect(
    () => holdBack(inFront, BackHandler, () => latest.current()),
    [inFront],
  );
}
