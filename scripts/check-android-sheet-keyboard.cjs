const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");
const filename = "src/bottom-sheet/AndroidSheetKeyboardBridge.tsx";

for (const sheetFilename of [
  "src/screens/CustomersScreen.tsx",
  "src/modules/clients/components/CustomerEditSheet.tsx",
]) {
  const source = fs.readFileSync(sheetFilename, "utf8");
  assert.match(
    source,
    /AndroidSheetKeyboardBridge/,
    `${sheetFilename} must use the Android first-focus keyboard bridge`,
  );
}

// Native boundaries are simulated; the bridge's actual worklet runs unchanged.
function mount(platform = "android") {
  const state = {
    value: { status: 1, height: 0, target: 492, heightWithinContainer: 0 },
  };
  state.get = () => state.value;
  state.set = (update) => {
    state.value = typeof update === "function" ? update(state.value) : update;
  };
  let handlers = {};
  let reaction;
  const keyboardListeners = {};
  const shared = (value) => ({ value });
  const deps = {
    react: {
      useEffect: (effect) => effect(),
    },
    "react-native": {
      Platform: { OS: platform },
      Keyboard: {
        addListener: (name, listener) => {
          keyboardListeners[name] = listener;
          return { remove: () => delete keyboardListeners[name] };
        },
      },
    },
    "@gorhom/bottom-sheet": {
      KEYBOARD_STATUS: { UNDETERMINED: 0, SHOWN: 1, HIDDEN: 2 },
      useBottomSheetInternal: () => ({ animatedKeyboardState: state }),
    },
    "react-native-reanimated": {
      runOnUI:
        (worklet) =>
        (...args) =>
          worklet(...args),
      useSharedValue: shared,
      // Like Reanimated: the reaction also gets what it saw the last time.
      useAnimatedReaction: (prepare, react) => {
        let previous = null;
        reaction = () => {
          const next = prepare();
          react(next, previous);
          previous = { native: next.native, keyboard: { ...next.keyboard } };
        };
      },
    },
    "react-native-keyboard-controller": {
      KeyboardController: {
        isVisible: () => false,
        state: () => ({ height: 0 }),
      },
      useGenericKeyboardHandler: (value) => {
        handlers = value;
      },
    },
  };
  if (fs.existsSync(filename)) {
    const code = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.React,
      },
    }).outputText;
    const module = { exports: {} };
    vm.runInNewContext(code, {
      module,
      exports: module.exports,
      require: (name) => {
        assert.ok(deps[name], `Unexpected dependency ${name}`);
        return deps[name];
      },
    });
    module.exports.AndroidSheetKeyboardBridge();
  }
  return {
    state,
    event: (name, height) => {
      handlers[name]?.({
        height,
        duration: 250,
        target: 492,
        progress: height ? 1 : 0,
      });
      reaction?.();
    },
    keyboard: (name, height) => {
      keyboardListeners[name]?.({ endCoordinates: { height } });
      reaction?.();
    },
    flush: () => reaction?.(),
  };
}

const first = mount();
first.event("onEnd", 302);
assert.equal(
  first.state.value.height,
  302,
  "First Android show with RN height=0 must use native IME height",
);
first.state.value.height = 0;
first.flush();
assert.equal(
  first.state.value.height,
  302,
  "A late zero-height RN event must not undo the correction",
);
first.state.value.height = 320;
first.flush();
assert.equal(
  first.state.value.height,
  320,
  "Valid RN measurements must remain untouched",
);
first.event("onStart", 0);
first.state.value = { ...first.state.value, status: 2, height: 0 };
first.flush();
assert.equal(
  first.state.value.status,
  2,
  "Dismissal must not reopen the sheet",
);
assert.equal(first.state.value.height, 0);

const jsKeyboardEvent = mount();
jsKeyboardEvent.state.value = { ...jsKeyboardEvent.state.value, height: 0 };
jsKeyboardEvent.keyboard("keyboardDidShow", 304);
assert.equal(
  jsKeyboardEvent.state.value.height,
  304,
  "RN keyboardDidShow fallback must repair the first zero-height event",
);

const delayedFocus = mount();
delayedFocus.state.value.target = undefined;
delayedFocus.event("onEnd", 302);
assert.equal(
  delayedFocus.state.value.height,
  0,
  "Unrelated inputs must not lift this sheet",
);
delayedFocus.state.value.target = 492;
delayedFocus.flush();
assert.equal(
  delayedFocus.state.value.height,
  302,
  "Native show arriving before focus must be replayed",
);
// The keyboard's event was lost (sheet opened over an open keyboard, or came
// back to with its input still focused): the native height must still lift it.
for (const status of [0, 2]) {
  const lost = mount();
  lost.state.value = { status, height: 0, target: 492, heightWithinContainer: 0 };
  lost.event("onStart", 302);
  assert.equal(lost.state.value.status, 1, "A lost keyboard event must be supplied");
  assert.equal(lost.state.value.height, 302);
}
const hiddenStaysHidden = mount();
hiddenStaysHidden.state.value = { status: 2, height: 302, target: 492, heightWithinContainer: 0 };
hiddenStaysHidden.event("onStart", 0);
assert.equal(hiddenStaysHidden.state.value.status, 2, "A hidden keyboard must stay hidden");

// The sheet's own "hidden" can arrive before the native one: it must stand.
const hideRace = mount();
hideRace.event("onEnd", 302);
hideRace.state.value = { ...hideRace.state.value, status: 2 };
hideRace.flush();
assert.equal(hideRace.state.value.status, 2, "A JS 'hidden' racing the native one must not be undone");
hideRace.event("onStart", 0);
assert.equal(hideRace.state.value.status, 2);

// The sheet's "hidden" was lost: the native one brings it down.
const lostHide = mount();
lostHide.event("onEnd", 302);
lostHide.event("onStart", 0);
assert.equal(lostHide.state.value.status, 2, "A lost keyboard 'hidden' must be supplied");

const ios = mount("ios");
ios.event("onEnd", 302);
assert.equal(ios.state.value.height, 0, "iOS behavior must remain unchanged");
console.log(
  "Android keyboard bridge: first show, late zero event, delayed focus, valid height, hide and iOS checks passed",
);
