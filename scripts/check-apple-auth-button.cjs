const assert = require("node:assert/strict");
const fs = require("node:fs");
// Sizes in styles are wrapped in ms() (scaled to the screen): compare the drawn numbers.
{ const read = fs.readFileSync; fs.readFileSync = (...args) => { const out = read(...args); return typeof out === "string" ? out.replace(/\bms\((\d+(?:\.\d+)?)\)/g, "$1") : out; }; }
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const filePath = (...parts) => path.join(root, ...parts);
const read = (...parts) => fs.readFileSync(filePath(...parts), "utf8");

assert.equal(
  fs.existsSync(filePath("src", "components", "AppleAuthButton.tsx")),
  true,
  "Apple auth must be extracted into a reusable component",
);
const button = read("src", "components", "AppleAuthButton.tsx");
const phoneAuth = read("src", "screens", "PhoneAuthScreen.tsx");
const uz = read("src", "i18n", "translations", "uz.ts");
const ru = read("src", "i18n", "translations", "ru.ts");

assert.match(
  button,
  /logo-apple/,
  "Apple auth component must show the Apple brand icon",
);
assert.match(
  button,
  /Pressable/,
  "Apple auth component must expose a custom pressable design",
);
assert.match(
  button,
  /fontSize:\s*15/,
  "Apple auth label must use a compact design-system font size",
);
assert.match(
  button,
  /auth\.appleSigningIn/,
  "Apple loading state must use a localized accessibility label",
);
assert.doesNotMatch(
  button,
  /AppleAuthenticationButton/,
  "Apple auth component must not lock the visual label to the native button",
);

assert.match(phoneAuth, /import \{ AppleAuthButton \} from "\.\.\/components\/AppleAuthButton";/);
assert.match(phoneAuth, /variant="signIn"/);
assert.match(phoneAuth, /loading=\{appleLoading\}/);
assert.doesNotMatch(phoneAuth, /AppleAuthentication\.AppleAuthenticationButton/);

assert.match(uz, /appleSigningIn:/);
assert.match(uz, /appleSignIn:/);
assert.match(uz, /appleSignUp:/);
assert.match(ru, /appleSigningIn:/);
assert.match(ru, /appleSignIn:/);
assert.match(ru, /appleSignUp:/);

console.log("Apple auth button consistency and localization checks passed");
