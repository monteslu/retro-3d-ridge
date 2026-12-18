import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
import systems from "../systems.json" with { type: "json" };
import { server } from "./server.js";
import { route } from "../src/world.js";

const [platform = "all", flag] = process.argv.slice(2);
if (platform === "all") {
  // Release each emulator and asset compiler before moving on to the next system.
  for (const id of Object.keys(systems)) {
    const child = spawnSync(
      process.execPath,
      [process.argv[1], id, ...(flag ? [flag] : [])],
      { stdio: "inherit" },
    );
    if (child.status !== 0) process.exit(child.status ?? 1);
  }
} else {
  if (!Object.hasOwn(systems, platform))
    throw Error("Choose all or " + Object.keys(systems).join(", "));
  const romdev = process.env.ROMDEVTOOLS_DIR
    ? pathToFileURL(resolve(process.env.ROMDEVTOOLS_DIR) + "/")
    : new URL("./", import.meta.resolve("romdevtools/package.json"));
  const { buildToolRegistry, runTool } = await import(
    new URL("src/http/tool-registry.js", romdev)
  );
  const { clearHost } = await import(new URL("src/mcp/state.js", romdev));
  const { makeProject } = await import("../src/" + platform + ".js");
  const {
    asm,
    cfg,
    files,
    ext,
    pack,
    sources,
    language = "asm",
  } = await makeProject();
  const out = resolve("build", platform);
  await mkdir(out, { recursive: true });
  const layout = {
    atari2600: null,
    atari7800: "scene-souper.cfg",
    nes: "scene-mmc5.cfg",
    pce: "scene-hucard.cfg",
    c64: "scene-easyflash.cfg",
  };
  const project = {
    ...files,
    ...(sources ?? { [cfg ? "main.s" : "main.asm"]: asm }),
  };
  if (cfg) project[layout[platform]] = cfg;
  for (const [name, data] of Object.entries(project))
    await writeFile(join(out, name), data);
  const session = "ridge-" + platform,
    http = server(session),
    registry = http ? null : buildToolRegistry(session);
  const call = async (name, args) => {
    if (http) return http(name, args);
    const r = await runTool(registry.get(name), args, session);
    if (!r.ok) throw Error(r.error);
    return r.result;
  };
  try {
    const path = resolve("build", "Ridge-" + platform + "." + ext);
    const built = await call("build", {
      platform,
      language,
      output: "project",
      path: out,
      outputPath: path,
    });
    if (!built.ok) throw Error(built.log);
    if (pack) {
      const { readFile } = await import("node:fs/promises");
      await writeFile(path, pack(await readFile(path)));
    }
    console.log(path);
    if (flag === "--verify") {
      const { readFile } = await import("node:fs/promises");
      assert.equal(
        createHash("sha256")
          .update(await readFile(path))
          .digest("hex"),
        systems[platform].sha256,
        "cartridge changed",
      );
      await call("loadMedia", { platform, path });
      const step = (frames, pad = {}) => ({ frames, input: { ports: [pad] } });
      await call("input", {
        op: "sequence",
        steps: [
          step(platform === "amiga" ? 1600 : platform === "c64" ? 250 : 150),
          ...route().flatMap((dir) =>
            platform === "amiga" ? [step(5,{[dir]:true}),step(15)] :
            step(systems[platform].stepFrames, { [dir]: true }),
          ),
          step(24),
        ],
      });
      const memory = async (region, offset, length) =>
        Buffer.from(
          (await call("memory", { op: "read", region, offset, length, inline: true })).hex,
          "hex",
        );
      if (platform === "genesis") {
        // Read the seven HUD gems at the end of the sprite attribute table.
        const vram = await memory("video_ram", 0xf800, 640);
        const patterns = [];
        for (let i = 0; i < vram.length; i += 8) {
          patterns.push(vram.readUInt16LE(i + 4) & 2047);
          if (!(vram.readUInt16LE(i + 2) & 127)) break;
        }
        assert.deepEqual(patterns.slice(-7), Array(7).fill(1167));
      } else {
        const offset = {
          sms: 257,
          nes: 4,
          snes: 12,
          gbc: 19,
          gb: 19,
          amiga: 0x30003,
          atari7800: 150,
          lynx: 129,
          atari2600: 6,
          c64: 67,
          pce: 67,
        }[platform];
        assert.equal((await memory("system_ram", offset, 1))[0], 127);
      }
      await call("frame", {
        op: "screenshot",
        path: resolve("build", platform + "-finish.png"),
      });
      console.log(platform, "verified SHA-256 and all seven pickups");
    }
  } finally {
    if (http) {
      if (flag === "--verify") await http("host", { op: "shutdown" });
    } else await clearHost(session);
  }
}
