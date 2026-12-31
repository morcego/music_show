import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

// Intercept the native boundary in an isolated Node process, even on macOS.
for (const args of [["list"], ["tracks", 'Чапаті "2027" · A']]) {
  test(args[0] + " passes the operation and playlist arguments to library.applescript", () => {
    const output = execFileSync(process.execPath, ["--input-type=module", "-e", `
      import cp from "node:child_process";
      import { syncBuiltinESMExports } from "node:module";
      import { basename } from "node:path";
      Object.defineProperty(process, "platform", { value: "darwin" });
      cp.execFile = (file, [script, ...args], options, callback) => {
        callback(null, {stdout: JSON.stringify([file, basename(script), ...args])});
      };
      syncBuiltinESMExports();
      await import("./cli.mjs");
    `, "cli.mjs", ...args], {cwd: import.meta.dirname, encoding: "utf8"});
    assert.deepEqual(JSON.parse(output), ["/usr/bin/osascript", "library.applescript", ...args]);
  });
}
