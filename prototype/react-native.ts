// react-native-web plus an Android-like Back stack that the preview can press:
// `__osBack()` asks the newest listener first and reports whether one consumed it.
// @ts-ignore: react-native-web ships no types here.
export * from "react-native-web";

const listeners: (() => boolean)[] = [];
export const BackHandler = {
  addEventListener(_event: string, handler: () => boolean) {
    listeners.push(handler);
    return { remove: () => listeners.splice(listeners.indexOf(handler), 1) };
  },
};
Object.assign(globalThis, {
  __osBack: () => [...listeners].reverse().some((listener) => listener()),
  __backListeners: () => listeners.length,
});
