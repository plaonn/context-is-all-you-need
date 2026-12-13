/** The part of React Native's `BackHandler` this needs; a host may lack it. */
export type BackSource = {
  addEventListener?: (
    event: "hardwareBackPress",
    handler: () => boolean,
  ) => { remove(): void };
};

/**
 * Takes Android's system Back for as long as the returned cleanup is not called.
 * Does nothing, leaving Back to the app, unless `hold` is true and the host has
 * the API.
 */
export function holdBack(
  hold: boolean,
  source: BackSource | undefined,
  onBack: () => void,
): (() => void) | undefined {
  if (!hold || !source?.addEventListener) return;
  const subscription = source.addEventListener("hardwareBackPress", () => {
    onBack();
    return true;
  });
  return () => subscription.remove();
}
