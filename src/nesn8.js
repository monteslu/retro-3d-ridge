// The MMC5 build for the original EverDrive N8: 40 orbit views, one overhead
// view and the full fox in 512 KiB of PRG and 512 KiB of CHR. It avoids
// extended attributes and keeps the background on so the cart counts lines.
import { readFileSync } from "node:fs";
import { heights, points, cell } from "./orchard.js";
import { art } from "./art.js";
import { renderViews } from "./nes-views.js";

const sourceFile = (name) => readFileSync(new URL(name, import.meta.url), "utf8");
const ORBIT = 40,
  VIEWS = 41;
const PRG_BANK = 8192,
  MAP_BANKS = 62;
const UI = 8 * VIEWS, // 1 KiB CHR bank with the crystals and HUD
  FOX = 512 - 180; // the fox fills the last 180 KiB

export async function makeProject() {
  if (UI + 1 > FOX) throw Error("The views do not fit in CHR ROM");
  const prg = Buffer.alloc(MAP_BANKS * PRG_BANK, 255),
    chr = Buffer.alloc(524288),
    drawn = Buffer.alloc(524288);

  // Pack 16 sizes x 8 poses x 5 facings, 18 tiles each, without gaps.
  art(drawn, true);
  drawn.copy(chr, UI * 1024, 0, 1024);
  for (let size = 0; size < 16; size++)
    for (let pose = 0; pose < 8; pose++)
      for (let facing = 0; facing < 5; facing++) {
        const bank = 256 + size * 16 + pose * 2 + (facing > 2),
          from = (bank * 64 + 18 * (facing % 3)) * 16,
          frame = (size * 8 + pose) * 5 + facing;
        drawn.copy(chr, FOX * 1024 + frame * 288, from, from + 288);
      }

  // Two views share three 8 KiB banks: a map, both projections, a map.
  (await renderViews(ORBIT, VIEWS)).forEach((view, n) => {
    const first = (n >> 1) * 3,
      odd = n & 1;
    prg.set(view.bank.subarray(0, 7680), (first + 2 * odd) * PRG_BANK);
    prg.set(view.bank.subarray(12288), (first + 1) * PRG_BANK + 4096 * odd);
    chr.set(view.chr, n * 8192);
  });

  const sections = [
    ["HEADER", 0, 16],
    ["MAPS", 0x8000, MAP_BANKS * PRG_BANK],
    ["AUX", 0xc000, 8192],
    ["FIXED", 0xe000, 8186],
    ["VECTORS", 0xfffa, 6],
    ["CHR", 0, 524288],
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
  let next = 0xa000;
  const addresses = Array.from(heights, (h) => (h === 255 ? 0 : (next += 6) - 6));
  if (next > 0xb000) throw Error("The projection data does not fit in 4 KiB");
  const tables = {
    heights: [...heights],
    lowTable: addresses.map((a) => a & 255),
    highTable: addresses.map((a) => a >> 8),
    directions: Array.from({ length: VIEWS }, (_, i) =>
      i < ORBIT ? 4 * Math.round((i * 8) / ORBIT) : 0,
    ),
  };
  let asm =
    '.segment "HEADER"\n.byte $4e,$45,$53,$1a,32,64,$50,0,0,0,0,0,0,0,0,0\n' +
    '.segment "MAPS"\n.incbin "maps.bin"\n.segment "CHR"\n.incbin "tiles.chr"\n' +
    '.segment "FIXED"\n';
  for (const [name, values] of Object.entries(tables)) {
    asm += name + ":\n";
    for (let i = 0; i < values.length; i += 32)
      asm += ".byte " + values.slice(i, i + 32).join(",") + "\n";
  }
  const spots = points.slice(1).map(cell);
  asm +=
    `spawn=${cell(points[0])}\nORBIT=${ORBIT}\nVIEWS=${VIEWS}\nUI=${UI}\nFOX=${FOX}\n` +
    `spotlo: .byte ${spots.map((c) => c & 255)}\nspothi: .byte ${spots.map((c) => c >> 8)}\n`;
  for (const name of ["main", "scroll", "actors"])
    asm += sourceFile(`./nesn8-${name}.s`) + "\n";
  return { files: { "maps.bin": prg, "tiles.chr": chr }, asm, cfg, ext: "nes", views: ORBIT };
}
