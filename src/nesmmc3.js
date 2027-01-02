// The NES build for flash carts that lack MMC5 extended attributes. MMC3 holds
// 29 orbit views and one overhead view in 512 KiB of PRG and 256 KiB of CHR.
import { readFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { Worker } from "node:worker_threads";
import { heights, points, cell } from "./orchard.js";
import { packFox } from "./nesmmc3-fox.js";

const sourceFile = (name) => readFileSync(new URL(name, import.meta.url), "utf8");
const ORBIT = 29,
  VIEWS = 30;
const UI = 8 * VIEWS; // 1 KiB CHR bank with the crystals, HUD and shared fox tiles
const FOX_IDS = 0x1e00, // offset of the fox tables in every 16 KiB view bank
  FOX_BANKS = FOX_IDS + 15 * 240;

// Clustering the tiles is slow, so draw several views at once.
function renderViews() {
  const views = [];
  let next = 0;
  const work = () =>
    new Promise((done, fail) => {
      const worker = new Worker(new URL("./nesmmc3-view.js", import.meta.url), {
        workerData: { orbit: ORBIT },
      });
      const assign = () => {
        if (next < VIEWS) worker.postMessage(next++);
        else worker.terminate().then(done, fail);
      };
      worker.on("error", fail);
      worker.on("message", ({ n, bank, chr }) => {
        views[n] = { bank, chr };
        assign();
      });
      assign();
    });
  const count = Math.max(1, Math.min(6, availableParallelism() - 1));
  return Promise.all(Array.from({ length: count }, work)).then(() => views);
}

export async function makeProject() {
  const prg = Buffer.alloc(524288, 255),
    chr = Buffer.alloc(262144);
  const views = await renderViews(),
    fox = packFox();

  // The first 28 tiles hold the crystals and HUD. The fox's most shared tiles
  // fill the rest of that bank, and its other banks follow.
  const common = new Map(fox.common.map((tile, i) => [tile, 28 + i]));
  fox.chr.copy(chr, UI * 1024, 0, 28 * 16);
  for (const [tile, slot] of common) fox.tiles[tile].copy(chr, UI * 1024 + slot * 16);
  const banks = fox.banks.map((bank) => [...bank]);
  if (UI + 1 + banks.length > 256) throw Error("The fox does not fit in CHR ROM");
  banks.forEach((tiles, b) =>
    tiles.forEach((tile, i) => fox.tiles[tile].copy(chr, (UI + 1 + b) * 1024 + i * 16)),
  );

  const ids = Buffer.alloc(15 * 240),
    flips = Buffer.alloc(2 * 240),
    selected = Buffer.alloc(3 * 240);
  fox.frames.forEach((frame, f) => {
    for (let i = 0; i < 3; i++) selected[240 * i + f] = UI + 1 + (fox.sel[f][i] ?? 0);
    frame.forEach((entry, t) => {
      if (!entry) return;
      const [tile, flipped] = entry;
      let id = common.get(tile);
      if (id === undefined) {
        const i = fox.sel[f].findIndex((b) => fox.banks[b].has(tile));
        if (i < 0) throw Error("A fox tile is missing from its banks");
        id = 64 * (i + 1) + banks[fox.sel[f][i]].indexOf(tile);
      }
      ids[240 * t + f] = id;
      if (flipped) flips[240 * (t >> 3) + f] |= 1 << (t & 7);
    });
  });
  views.forEach((view, n) => {
    prg.set(view.bank, n * 16384);
    chr.set(view.chr, n * 8192);
    ids.copy(prg, n * 16384 + FOX_IDS);
    selected.copy(prg, n * 16384 + FOX_BANKS);
  });

  const sections = [
    ["HEADER", 0, 16],
    ["MAPS", 0x8000, 0x7c000],
    ["AUX", 0xc000, 8192],
    ["FIXED", 0xe000, 8186],
    ["VECTORS", 0xfffa, 6],
    ["CHR", 0, 262144],
  ];
  const cfg =
    "MEMORY {\n" +
    sections
      .map(([name, start, size]) => `${name}:start=${start},size=${size},file=%O,fill=yes;\n`)
      .join("") +
    "}\nSEGMENTS {\n" +
    sections
      .map(([name]) => `${name}:load=${name},type=ro${name === "FIXED" ? ",align=256" : ""};\n`)
      .join("") +
    "}\n";

  // Each walkable cell has six bytes of position and depth data.
  let next = 0xb000;
  const addresses = Array.from(heights, (h) => (h === 255 ? 0 : (next += 6) - 6));
  const tables = {
    heights: [...heights],
    lowTable: addresses.map((a) => a & 255),
    highTable: addresses.map((a) => a >> 8),
    foxFlip: [...flips],
    directions: Array.from({ length: VIEWS }, (_, i) =>
      i < ORBIT ? 4 * Math.round((i * 8) / ORBIT) : 0,
    ),
  };
  let asm =
    '.segment "HEADER"\n.byte $4e,$45,$53,$1a,32,32,$40,0,0,0,0,0,0,0,0,0\n' +
    '.segment "MAPS"\n.incbin "maps.bin"\n.segment "CHR"\n.incbin "tiles.chr"\n' +
    '.segment "FIXED"\n';
  for (const [name, values] of Object.entries(tables)) {
    asm += name + ":\n";
    for (let i = 0; i < values.length; i += 32)
      asm += ".byte " + values.slice(i, i + 32).join(",") + "\n";
  }
  const spots = points.slice(1).map(cell);
  asm +=
    `spawn=${cell(points[0])}\nORBIT=${ORBIT}\nVIEWS=${VIEWS}\nUI=${UI}\n` +
    `foxIds=${0x8000 + FOX_IDS}\nfoxBanks=${0x8000 + FOX_BANKS}\n` +
    `spotlo: .byte ${spots.map((c) => c & 255)}\nspothi: .byte ${spots.map((c) => c >> 8)}\n`;
  for (const name of ["main", "scroll", "actors"])
    asm += sourceFile(`./nesmmc3-${name}.s`) + "\n";
  return {
    files: { "maps.bin": prg.subarray(0, 0x7c000), "tiles.chr": chr },
    asm,
    cfg,
    ext: "nes",
    views: ORBIT,
  };
}
