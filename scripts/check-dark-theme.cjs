const assert = require("node:assert/strict");
const fs = require("node:fs");

const dark = fs.readFileSync("src/theme/dark.ts", "utf8");

assert.match(dark, /background:\s*"#1A1A1A"/);
assert.match(dark, /surface:\s*"#242424"/);
assert.match(dark, /surfaceElevated:\s*"#2B2B2B"/);
assert.match(dark, /inputBackground:\s*"#303030"/);
assert.match(dark, /border:\s*"#383838"/);
assert.doesNotMatch(dark, /background:\s*"#07111F"/);
assert.doesNotMatch(dark, /surface:\s*"#0D1B2E"/);

console.log("Dark theme palette contract passed");
