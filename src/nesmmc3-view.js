// Draw one camera view for the MMC3 and EverDrive N8 builds. Without MMC5 extended attributes, each
// 16 x 16 block shares a palette and each half of the map shares 256 tiles.
import { parentPort, workerData } from "node:worker_threads";
import { render, heights } from "./orchard.js";
import { covered } from "./nes.js";

const WIDTH = 768,
  COLUMNS = 96,
  HALF = 3072;
const rgb = {
  0x09: [24, 60, 0], 0x1a: [0, 124, 20], 0x2a: [76, 208, 32],
  0x39: [204, 236, 140], 0x11: [8, 76, 196], 0x21: [76, 154, 236],
  0x31: [168, 204, 236], 0x2c: [56, 180, 204],
};
const colors = (...ids) => ids.map((id) => rgb[id]);
// Shade, sunlit grass, water and riverbank. The bank ink is chosen with the
// MMC5 version's colors, then matched to a palette that grass can share.
const palettes = [
  colors(0x09, 0x09, 0x1a, 0x2a),
  colors(0x09, 0x1a, 0x2a, 0x39),
  colors(0x09, 0x11, 0x21, 0x31),
  colors(0x09, 0x1a, 0x2a, 0x21),
];
const ideal = [...palettes.slice(0, 3), colors(0x09, 0x2a, 0x2c, 0x21)];
const difference = (a, b) =>
  (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
// nearest[palette][ideal palette][ink], using only the three opaque inks.
const nearest = palettes.map((palette) =>
  ideal.map((inks) =>
    inks.map((color) => {
      let ink = 0,
        least = 1e9;
      for (let i = 3; i >= 0; i--) {
        const d = difference(palette[i], color);
        if (d < least) ((least = d), (ink = i));
      }
      return ink;
    }),
  ),
);
const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

// Shade every 8 x 8 cell with the palette that suits it best on its own.
function shade(light, coverage) {
  const inks = [],
    choice = [];
  for (let j = 0; j < 2 * HALF; j++) {
    const start = (j % COLUMNS) * 8 + Math.floor(j / COLUMNS) * 8 * WIDTH;
    let water = 0,
      sum = 0,
      high = 0;
    for (let k = 0; k < 64; k++) {
      const i = start + (k >> 3) * WIDTH + (k % 8);
      water += coverage[i];
      sum += light[i];
      high = Math.max(high, light[i]);
    }
    const pal = water === 256 ? 2 : water ? 3 : sum > 173 && high > 3.12 ? 1 : 0;
    const raw = new Uint8Array(64);
    for (let k = 0; k < 64; k++) {
      const x = k % 8,
        y = k >> 3,
        i = start + y * WIDTH + x,
        l = light[i],
        t = (bayer[(y % 4) * 4 + (x % 4)] + 0.5) / 16;
      if (pal === 3) {
        const area =
          4 * coverage[i] +
          coverage[i % WIDTH ? i - 1 : i] +
          coverage[i % WIDTH !== WIDTH - 1 ? i + 1 : i] +
          (coverage[i - WIDTH] ?? coverage[i]) +
          (coverage[i + WIDTH] ?? coverage[i]);
        raw[k] =
          area >= 26 ? 3
          : area >= 7 ? 2
          : t > Math.min(1, Math.max(0.1, l / 3)) ? 0
          : 1;
        continue;
      }
      const value =
        pal === 2 ? 2 + (-l - 1.3) * 0.93
        : pal === 0 ? (l < 2 ? 1 + l * 0.5 : l)
        : l < 2 ? l * 0.5
        : l < 3 ? l - 1
        : 2 + (l - 3) * 0.52;
      raw[k] = Math.max(1, Math.min(3, Math.floor(value + t)));
    }
    inks.push(raw);
    choice.push(pal);
  }
  return { inks, choice };
}

// Count the walkable cells from which the camera can show each tile, so the
// shared tiles favor scenery that players see.
function visibility(bank) {
  const weight = new Float32Array(2 * HALF);
  let at = 12288;
  for (let c = 0; c < 1024; c++) {
    if (heights[c] === 255) continue;
    const x = bank[at] | ((bank[at + 2] & 3) << 8),
      y = bank[at + 1] | (((bank[at + 2] >> 2) & 1) << 8);
    at += 6;
    const left = Math.max(0, Math.min(511, x - 128)),
      top = Math.max(16, Math.min(244, y - 132));
    const lastRow = Math.min(63, (top + 248) >> 3),
      lastColumn = Math.min(95, (left + 274) >> 3);
    for (let r = Math.max(0, (top - 10) >> 3); r <= lastRow; r++)
      for (let q = Math.max(0, (left - 19) >> 3); q <= lastColumn; q++)
        weight[r * COLUMNS + q]++;
  }
  return weight;
}

// Give each 16 x 16 block the palette with the smallest color error.
function blockPalettes({ inks, choice }, bank) {
  const pixels = [];
  for (let r = 0; r < 32; r++)
    for (let c = 0; c < 48; c++) {
      const block = [0, 1, 96, 97].map((k) => r * 192 + c * 2 + k);
      let best = 0,
        least = 1e18;
      for (let p = 0; p < 4; p++) {
        let error = 0;
        for (const j of block)
          for (let k = 0; k < 64; k++) {
            const ink = inks[j][k];
            error += difference(
              ideal[choice[j]][ink],
              palettes[p][nearest[p][choice[j]][ink]],
            );
          }
        if (error < least) ((least = error), (best = p));
      }
      bank[6144 + r * 48 + c] = best;
      for (const j of block)
        pixels[j] = Uint8Array.from(inks[j], (ink) => nearest[best][choice[j]][ink]);
    }
  return pixels;
}

// Compare tiles by pixel and by the average shade of 2 x 2, 4 x 4 and 8 x 8
// areas. The averages let similar dither patterns match.
const FEATURES = 85;
function features(raw) {
  const f = new Float32Array(FEATURES);
  for (let k = 0; k < 64; k++) {
    const x = k % 8,
      y = k >> 3;
    f[k] = raw[k];
    f[64 + 4 * (y >> 1) + (x >> 1)] += raw[k] * 0.39;
    f[80 + 2 * (y >> 2) + (x >> 2)] += raw[k] * 0.125;
    f[84] += raw[k] * 0.04;
  }
  return f;
}
function distance(a, b, limit) {
  let sum = 0;
  for (let k = 0; k < FEATURES && sum < limit; k++) {
    const d = a[k] - b[k];
    sum += d * d;
  }
  return sum;
}

// Reduce half a map to 256 tiles with weighted k-means clustering.
function shareTiles(half, pixels, weight, bank, chr) {
  const unique = new Map();
  for (let j = half * HALF; j < (half + 1) * HALF; j++) {
    const id = pixels[j].join("");
    if (!unique.has(id)) unique.set(id, { raw: pixels[j], weight: 0, cells: [] });
    const tile = unique.get(id);
    tile.weight += weight[j] ? Math.sqrt(weight[j]) : 1e-4;
    tile.cells.push(j);
  }
  const tiles = [...unique.values()];
  for (const tile of tiles) tile.features = features(tile.raw);

  // Start with the most visible tile, then add whichever is worst served.
  let centers = [],
    pick = tiles.reduce((b, t, i) => (t.weight > tiles[b].weight ? i : b), 0);
  const nearestCenter = new Float32Array(tiles.length).fill(1e9),
    assigned = new Int32Array(tiles.length);
  while (centers.length < Math.min(256, tiles.length)) {
    centers.push(Uint8Array.from(tiles[pick].raw));
    const from = tiles[pick].features;
    let worst = -1;
    pick = 0;
    for (let i = 0; i < tiles.length; i++) {
      const d = distance(tiles[i].features, from, nearestCenter[i]);
      if (d < nearestCenter[i]) nearestCenter[i] = d;
      const error = nearestCenter[i] * tiles[i].weight;
      if (error > worst) ((worst = error), (pick = i));
    }
  }
  const rounds = 14;
  for (let round = 0; round < rounds; round++) {
    const shapes = centers.map(features),
      errors = [];
    for (let i = 0; i < tiles.length; i++) {
      let best = assigned[i],
        least = distance(tiles[i].features, shapes[best] ?? shapes[0], 1e9);
      for (let c = 0; c < centers.length; c++) {
        const d = distance(tiles[i].features, shapes[c], least);
        if (d < least) ((least = d), (best = c));
      }
      assigned[i] = best;
      errors.push([least * tiles[i].weight, i]);
    }
    if (round === rounds - 1) break;
    errors.sort((a, b) => b[0] - a[0]);
    const sums = centers.map(() => new Float64Array(65));
    tiles.forEach((tile, i) => {
      const sum = sums[assigned[i]];
      for (let k = 0; k < 64; k++) sum[k] += tile.raw[k] * tile.weight;
      sum[64] += tile.weight;
    });
    // An unused center takes over the tile with the largest error.
    centers = sums.map((sum) =>
      sum[64]
        ? Uint8Array.from({ length: 64 }, (_, k) => Math.round(sum[k] / sum[64]))
        : Uint8Array.from(tiles[errors.shift()[1]].raw),
    );
  }
  centers.forEach((center, i) => {
    for (let k = 0; k < 64; k++)
      for (let plane = 0; plane < 2; plane++)
        chr[half * 4096 + i * 16 + plane * 8 + (k >> 3)] |=
          ((center[k] >> plane) & 1) << (7 - (k % 8));
  });
  tiles.forEach((tile, i) => tile.cells.forEach((j) => (bank[j] = assigned[i])));
}

parentPort.on("message", (n) => {
  const { orbit } = workerData,
    aerial = n >= orbit;
  const bank = Buffer.alloc(16384),
    chr = Buffer.alloc(8192),
    coverage = new Uint8Array(WIDTH * 512);
  const angle = aerial ? 0 : (n * 60) / orbit;
  const light = render(angle, bank, true, coverage, null, aerial, covered);
  const weight = visibility(bank),
    pixels = blockPalettes(shade(light, coverage), bank);
  for (let half = 0; half < 2; half++) shareTiles(half, pixels, weight, bank, chr);
  parentPort.postMessage({ n, bank, chr });
});
