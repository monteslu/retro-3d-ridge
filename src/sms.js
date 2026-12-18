import { readFile } from "node:fs/promises";
import { view, heights, points, cell } from "./world.js";
import { handheldActors } from "./gbc.js";
import { quantize } from "./ridge-tiles.js";

const flips = [0, 7, 56, 63];
function writePattern(data, off, t) {
  for (let j = 0; j < 64; j++)
    for (let b = 0; b < 4; b++)
      data[off + (j >> 3) * 4 + b] |= ((t[j] >> b) & 1) << (7 - (j & 7));
}
function sample(light, i) {
  const a = new Uint8Array(64);
  let gx = 0,
    gy = 0;
  for (let j = 0; j < 64; j++) {
    const x = (i % 96) * 8 + (j & 7),
      y = Math.floor(i / 96) * 8 + (j >> 3);
    const off = Math.min(y, 510) * 768 + Math.min(x, 766);
    let wet = 0,
      w = 0,
      l = 0;
    for (let yy = 0; yy < 2; yy++)
      for (let xx = 0; xx < 2; xx++) {
        const v = light[off + 768 * yy + xx];
        if (v < 0) {
          wet++;
          w -= v;
        } else l += v;
      }
    const value =
      wet >= 2
        ? Math.min(4, Math.max(0, 0.65 + (w / wet) * 1.3))
        : Math.min(15, Math.max(5, 5.3 + (l / (4 - wet)) * 1.93 + 0.28 * wet));
    // Soft quantization at transitions preserves the broad reflected light.
    const dither = (x ^ y) & 1 ? 0.17 : -0.17;
    a[j] = Math.round(value + dither);
    gx += a[j] * ((j & 7) - 3.5);
    gy += a[j] * ((j >> 3) - 3.5);
  }
  const flip = (gx < 0 ? 7 : 0) | (gy < 0 ? 56 : 0);
  return {
    a,
    water: a.some((v) => v <= 4),
    land: a.some((v) => v > 4),
    seed: a.map((_, j) => a[j ^ flip]),
    err: Infinity,
  };
}
function fit(t, pattern, id) {
  for (let k = 0; k < 4; k++) {
    let e = 0,
      f = flips[k];
    for (let j = 0; j < 64; j++) {
      const x = t.a[j],
        y = pattern[j ^ f];
      const edge = (j & 7) === 0 || (j & 7) === 7 || j < 8 || j >= 56;
      e += ((x <= 4 != y <= 4 ? 88 : 0) + (x - y) ** 2) * (edge ? 2 : 1);
      if (e >= t.err) break;
    }
    if (e < t.err) {
      t.err = e;
      t.word = id | (k << 9);
    }
    if (!e) break;
  }
}
function terrain(data) {
  const frames = [];
  for (let n = 0; n < 64; n++) {
    const { light, project } = view(n, 64, true);
    const base = 66 * 16384 + n * 8192;
    for (let i = 0; i < 1024; i++) {
      const p = project[i];
      if (!p) continue;
      data.writeUInt16LE(p.x, base + 2 * i);
      data.writeUInt16LE(p.y, base + 2048 + 2 * i);
      data[base + 4096 + i] = p.masks[1];
      data[base + 5120 + i] = p.masks[0];
      data[base + 6144 + i] = p.masks[2];
    }
    frames.push(Array.from({ length: 96 * 64 }, (_, i) => sample(light, i)));
  }
  const groups = [[], [], []];
  for (const frame of frames.filter((_, i) => !(i % 4)))
    for (const { seed } of frame) {
      const wet = seed.some((v) => v <= 4);
      groups[wet ? (seed.some((v) => v > 4) ? 1 : 0) : 2].push(seed);
    }
  // A learned atlas can omit a solid shade. Preserve a complete ramp so
  // large shadows and pools never repeat a contour in place of flat color.
  const shared = Array.from({ length: 16 }, (_, i) =>
    new Uint8Array(64).fill(i),
  );
  for (let i = 0; i < 15; i++)
    if (i !== 4)
      shared.push(
        Uint8Array.from({ length: 64 }, (_, j) => i + ((j ^ (j >> 3)) & 1)),
      );
  shared.push(...groups.flatMap((g, i) => quantize(g, [23, 81, 122][i])));
  shared.forEach((p, k) => writePattern(data, 98 * 16384 + 32 * k, p));
  for (const [n, frame] of frames.entries()) {
    const base = (n + 2) * 16384;
    for (const t of frame)
      for (let j = 0; j < shared.length && t.err; j++) {
        // Exclude pure ground patterns from water and vice versa.
        if (j >= 30 && j < 53 && !t.water) continue;
        if (j >= 134 && !t.land) continue;
        fit(t, shared[j], j);
      }
    // Preserve small features that would otherwise be averaged away.
    for (let j = 0; j < 48; j++) {
      const p = frame.reduce((a, b) => (a.err > b.err ? a : b)).a;
      writePattern(data, base + 32 * j, p);
      for (const t of frame) if (t.err) fit(t, p, 256 + (n & 1) * 48 + j);
    }

    frame.forEach((t, i) => data.writeUInt16LE(t.word, base + 1536 + 2 * i));
  }
}
export async function makeProject() {
  const banks = Buffer.alloc(2 << 20);
  terrain(banks);
  const art = handheldActors(),
    actors = Buffer.alloc(32 * 258);
  for (let i = 0; i < 258; i++) {
    const p = Uint8Array.from({ length: 64 }, (_, j) => {
      const at = 16 * Math.min(i, 256) + 2 * (j >> 3),
        b = 7 - (j & 7);
      const c = ((art[at] >> b) & 1) | (((art[at + 1] >> b) & 1) << 1);
      return i === 257
        ? [0, 1, 6, 6][c]
        : i === 256
          ? [0, 1, 4, 3][c]
          : i % 8 >= 6 && i >= 128
            ? [0, 1, 5, 3][c]
            : c;
    });
    writePattern(actors, 32 * i, p);
  }
  const table = (name, a) =>
    "const unsigned char " + name + "[]={" + Array.from(a).join(",") + "};\n";
  const defs =
    table("poses", actors) +
    table("height", heights) +
    "const unsigned int spots[]={" +
    points.map(cell).join(",") +
    "};\n";
  return {
    language: "c",
    sources: {
      "main.c":
        defs + (await readFile(new URL("sms.c", import.meta.url), "utf8")),
    },
    ext: "sms",
    pack(code) {
      // romdev builds the two fixed 16 KiB pages, then we attach the Sega
      // mapper's read-only view banks. Preserve its 32 KiB BIOS checksum.
      if (
        code.length !== 32768 ||
        code.toString("ascii", 32752, 32760) !== "TMR SEGA"
      )
        throw Error("Unexpected SMS fixed bank layout");
      banks.set(code);
      return banks;
    },
  };
}
