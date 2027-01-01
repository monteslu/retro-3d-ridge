import { target, scoreOffset } from "./targets.js";
import { createHash } from "node:crypto";
import { mkdir, writeFile, readFile } from "node:fs/promises";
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
  const plugins = process.env.ROMDEV_PLUGIN_CATALOG
    ? JSON.parse(await readFile(process.env.ROMDEV_PLUGIN_CATALOG, "utf8"))
    : [];
  for (const id of Object.keys(systems)) {
    if (id === "atari5200" && !process.env.RIDGE_5200 && !plugins.some(p => p.platform === id)) {
      console.log("Skipping Atari 5200. See README for plugin setup.");
      continue;
    }
    if (id.startsWith("n64") && !process.env.RIDGE_N64) {
      console.log("Skipping N64. Its cartridge targets real hardware. See README.");
      continue;
    }
    if (id.startsWith("mac") && !plugins.some(p => p.platform === "mac") && !process.env.RIDGE_MAC) {
      console.log("Skipping optional Mac preview. See README for plugin setup.");
      continue;
    }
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
    atari5200: "scene-supercart.cfg",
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
    if (!r.ok) throw Error(r.result?.log || r.result?.logTail || r.error);
    return r.result;
  };
  try {
    const path = resolve("build", "Ridge-" + platform + "." + ext);
    const machine = target(platform);
    const built = await call("build", {
      platform: machine.platform,
      ...machine.build,
      language,
      // GameTank project discovery picks the 32 KiB EEPROM preset.
      ...(platform === "gametank"
        ? { output: "rom", sources: { "main.s": project["main.s"] }, linkerConfig: project["game.cfg"] }
        : { output: "project", path: out }),
      outputPath: path,
    });
    if (!built.ok) throw Error(built.log);
    if (pack) {
      await writeFile(path, pack(await readFile(path)));
    }
    console.log(path);
    if (flag === "--verify") {
      assert.equal(
        createHash("sha256")
          .update(await readFile(path))
          .digest("hex"),
        systems[platform].sha256,
        "cartridge changed",
      );
      await call("loadMedia", { platform: machine.platform, path, ...machine.load });
      const step = (frames, pad = {}) => ({ frames, input: { ports: [pad] } });
      await call("input", {
        op: "sequence",
        steps: [
          step(machine.boot),
          ...route().flatMap((dir) =>
            platform === "amiga" ? [step(5,{[dir]:true}),step(15)] :
            step(systems[platform].stepFrames, { [dir]: true }),
          ),
          step(platform.startsWith("mac") ? 48 : 24),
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
        const offset = scoreOffset[platform];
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
