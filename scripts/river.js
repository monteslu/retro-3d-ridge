// Camera and waterline checks common to the cartridge ports.
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { route } from "../src/world.js";
export async function river({ platform, info, step, seq, call, out, video }) {
  const md = platform === "genesis";
  const turn = platform === "c64" ? ["b", "down"] : [md ? "a" : "b"],
    jump = md || platform === "c64" ? "b" : "a";
  const circle = info.views * info.framesPerView;
  // Keep the fox clear of the foreground tree in the orbit still.
  const fraction = ["nes", "atari7800", "lynx"].includes(platform)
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
      const offset = {
        nes: 4,
        snes: 12,
        gbc: 19,
        c64: 67,
        pce: 67,
        atari7800: 150,
        lynx: 129,
      }[platform];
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
        scale: platform === "gbc" || platform === "lynx" ? 5 : 3,
        crf: 15,
        preset: "veryfast",
      },
    });
    console.log(platform, result.duration, result.audio?.peak);
    assert.equal(result.audio.silent, false);
  } else {
    await shot("start");
    await seq(...walk.slice(0, 19), step(20));
    if (platform === "lynx") assert.equal((await mem("system_ram", 0x92, 1))[0], 0);
    await shot("water");
    await seq(step(12, jump));
    if (platform === "lynx") assert.ok((await mem("system_ram", 0x91, 1))[0] > 0);
    await shot("jump");
    await seq(step(42), step(orbitFrames, ...turn), step(12));
    await shot("orbit");
    await seq(
      step(circle - orbitFrames, ...turn),
      step(16),
      ...walk.slice(19),
      step(72),
    );
    await shot("finish");
  }
  await complete();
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
