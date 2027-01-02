import { scoreOffset } from "./targets.js";
// Camera and waterline checks common to the cartridge ports.
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { route } from "../src/world.js";
export async function river({ platform, info, step, seq, call, out, video }) {
  const md = platform === "genesis",
    nes = platform === "nes" || platform === "nesmmc3";
  const turn = platform === "c64" ? ["b", "down"] : [md ? "a" : "b"],
    jump = md || platform === "c64" ? "b" : "a";
  const circle = info.views * info.framesPerView;
  // Keep the fox clear of the foreground tree in the orbit still.
  const fraction = ["atari5200", "gametank", "nes", "nesmmc3", "atari7800", "lynx", "gba"].includes(platform)
    ? 0.75
    : 0.25;
  const orbitFrames = Math.round(info.views * fraction) * info.framesPerView;
  const walk = route().map((d) => step(info.stepFrames, d));
  const shot = (name) =>
    call("frame", { op: "screenshot", path: resolve(out, name + ".png") });
  const mem = async (region, offset, length) =>
    Buffer.from(
      (
        await call("memory", {
          op: "read",
          region,
          offset,
          length,
          inline: true,
        })
      ).hex,
      "hex",
    );
  async function complete() {
    if (!md) {
      const offset = scoreOffset[platform];
      assert.equal((await mem("system_ram", offset, 1))[0], 127);
      return;
    }
    const sat = await mem("video_ram", 0xf800, 640),
      icons = [];
    for (let i = 0; i < sat.length; i += 8) {
      icons.push(sat.readUInt16LE(i + 4) & 2047);
      if (!(sat.readUInt16LE(i + 2) & 127)) break;
    }
    assert.deepEqual(icons.slice(-7), Array(7).fill(1167));
  }
  if (video) {
    const steps = [
      step(28),
      step(circle, ...turn),
      step(20),
      ...(platform === "nes" ? [
        step(5, "select"), step(54), step(4, "b"), step(38),
        step(4, "b"), step(35), step(5, "select"), step(20),
      ] : platform === "nesmmc3" ? [
        step(5, "select"), step(90), step(5, "select"), step(20),
      ] : []),
      ...walk.slice(0, 19),
      step(20),
      step(12, jump),
      step(42),
      step(circle, ...turn),
      step(16),
      ...walk.slice(19),
      step(72),
    ];
    const result = await call("frame", {
      op: "video",
      path: resolve("build/Ridge-" + platform + ".mp4"),
      steps,
      frames: steps.reduce((n, s) => n + s.frames, 0),
      video: {
        scale:
          platform.startsWith("mac")
            ? 1
            : platform === "gbc" || platform === "lynx"
              ? 5
              : 3,
        crf: 15,
        preset: "veryfast",
      },
    });
    console.log(platform, result.duration, result.audio?.peak);
    assert.equal(result.audio.silent, false);
  } else {
    await shot("start");
    if (nes) {
      const checkView = async (index, ...keys) => {
        await seq(step(4, ...keys), step(16));
        assert.equal((await mem("system_ram", 2, 1))[0], index);
      };
      const overhead = info.views;
      await checkView(overhead, "select");
      await shot("aerial");
      if (info.aerialViews === 3) {
        await checkView(overhead + 1, "b");
        await shot("aerial-east");
        await checkView(overhead + 2, "b");
        await shot("aerial-west");
        await checkView(overhead, "b");
        await checkView(overhead + 2, "left", "b");
      } else {
        // One overhead view: B must leave the camera where it is.
        await checkView(overhead, "b");
        await checkView(overhead, "left", "b");
      }
      await checkView(0, "select");
    }
    await seq(...walk.slice(0, 19), step(20));
    if (platform === "lynx")
      assert.equal((await mem("system_ram", 0x92, 1))[0], 0);
    if (platform === "gametank")
      assert.equal((await mem("system_ram", 0x1f, 1))[0], 0);
    if (platform === "atari5200") assert.equal((await mem("system_ram", 0x47, 1))[0], 1);
    await shot("water");
    await seq(step(12, jump));
    if (platform === "lynx")
      assert.ok((await mem("system_ram", 0x91, 1))[0] > 0);
    if (platform === "gametank")
      assert.ok((await mem("system_ram", 0x1e, 1))[0] > 0);
    if (platform === "atari5200") assert.ok((await mem("system_ram", 0x45, 1))[0] > 0);
    await shot("jump");
    await seq(step(42), step(orbitFrames, ...turn), step(12));
    await shot("orbit");
    await seq(
      step(circle - orbitFrames, ...turn),
      step(16),
    );
    if (nes) assert.equal((await mem("system_ram", 2, 1))[0], 0);
    await seq(
      ...walk.slice(19),
      step(72),
    );
    await shot("finish");
  }
  await complete();
  // Check an intermediate angle too. A full turn alone cannot tell a
  // stationary camera from a working reverse control.
  if (!video && ["gametank", "msx", "msx2", "mac", "maccolor", "gba"].includes(platform)) {
    const isMac = platform.startsWith("mac"),
      msx = platform.startsWith("msx");
    const base = isMac ? 0x20001 : scoreOffset[platform] - 1;
    const angle = async () => (await mem("system_ram", base, 1))[0];
    assert.equal(await angle(), 0);
    await seq(step(circle / 4, "left", "b"), step(24));
    assert.equal(await angle(), (info.views * 3) / 4);
    await seq(step((circle * 3) / 4, "left", "b"), step(24));
    assert.equal(await angle(), 0);
    await seq(msx ? step(16, "a", "b") : step(16, "start"), step(48));
    assert.equal((await mem("system_ram", scoreOffset[platform], 1))[0], 0);
    const cell = await mem("system_ram", isMac ? 0x2000a : base + 2, 2);
    assert.equal(isMac ? cell.readUInt16BE() : cell.readUInt16LE(), 498);
  }
  if (platform === "atari5200" && !video) {
    const state = () => mem("system_ram", 0x40, 4);
    assert.equal((await state())[0], 0);
    for (let i = info.views - 1; i >= 0; i--) {
      await seq(step(info.framesPerView, "left", "b"));
      assert.equal((await state())[0], i);
    }
    await seq(step(10, "a", "b"), step(20));
    assert.deepEqual([...(await state())], [0, 242, 1, 0]);
  }
  if (platform === "lynx" && !video) {
    const angle = async () => (await mem("system_ram", 0x80, 1))[0];
    assert.equal(await angle(), 0);
    for (let i = info.views - 1; i >= 0; i--) {
      await seq(step(info.framesPerView, "left", "b"));
      assert.equal(await angle(), i);
    }
    await seq(step(10, "a", "b"), step(20));
    assert.deepEqual([...(await mem("system_ram", 0x80, 4))], [0, 0, 0xf2, 1]);
  }
  console.log(platform, "all seven crystals");
}
