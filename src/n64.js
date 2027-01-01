import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { heights, points, cell, fox } from "./world.js";
import { terrain, forest, surface } from "./orchard.js";

// The N64 draws the valley as a real mesh. The generator samples the shared
// height field on the walking grid, so every cell centre is a vertex, and
// bakes the orchard's lighting, tree shadows and river ripples into the
// vertex colours. The game projects it and sends RDP triangles each frame.
const GRID = 45, SPAN = 22, STEP = 1, RIM = 22.6;
// Heights are flatter than the horizontal scale in the shared projection.
export const LIFT = 0.72;
const unit = (v) => Math.round(v * 256);
const rgb = ([r, g, b]) =>
  "0x" + [r, g, b, 255].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
function ramp(stops, t) {
  t = Math.max(0, Math.min(1, t)) * (stops.length - 1);
  const n = Math.min(stops.length - 2, Math.floor(t));
  return stops[n].map((c, k) => c + (stops[n + 1][k] - c) * (t - n));
}
const land = [[16, 43, 49], [18, 78, 65], [27, 112, 76], [57, 147, 79], [110, 183, 74], [175, 217, 87], [239, 244, 145]];
const water = [[13, 55, 115], [23, 100, 164], [32, 158, 202], [64, 202, 222], [174, 242, 247]];
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
// Average the light samples around a vertex. Grass and water keep separate
// means so a shoreline vertex blends two colours instead of averaging light.
function shade(x, z) {
  const { size, scale, middle, height, light, reflections } = surface;
  const ci = middle + x * scale, cj = middle + z * scale, r = 6;
  let grass = 0, wet = 0, lit = 0, ripple = 0;
  for (let j = Math.round(cj) - r; j <= Math.round(cj) + r; j++)
    for (let i = Math.round(ci) - r; i <= Math.round(ci) + r; i++) {
      if (i < 0 || j < 0 || i >= size || j >= size) { wet++; ripple += 1.2; continue; }
      const k = j * size + i;
      if (height[k]) { grass++; lit += light[k]; }
      else { wet++; ripple += reflections[k]; }
    }
  const green = ramp(land, grass ? (lit / grass) * 13 / 63 : 0.4);
  const blue = ramp(water, wet ? (16 * ripple / wet - 1) / 39 : 0.5);
  const t = wet / (grass + wet);
  return terrain(x, z) > 0 ? mix(green, blue, t * t) : mix(blue, green, (1 - t) * 0.5);
}
function ground() {
  const y = [], color = [];
  for (let j = 0; j < GRID; j++)
    for (let i = 0; i < GRID; i++) {
      // Grid rows run along the N64's +z, which is the orchard's -z.
      const x = -SPAN + i * STEP, z = SPAN - j * STEP;
      y.push(unit(terrain(x, -z) * LIFT));
      color.push(rgb(shade(x, -z)));
    }
  // Blocks of 2 x 2 cells for distant ground: one quad on the corner
  // vertices, with the same row, column and bounding sphere layout.
  const blocks = [];
  const inside = (c, r) => c + 1 < GRID && r + 1 < GRID && Math.hypot(-SPAN + (c + 0.5) * STEP, SPAN - (r + 0.5) * STEP) < RIM;
  for (let j = 0; j + 2 < GRID; j += 2)
    for (let i = 0; i + 2 < GRID; i += 2) {
      if (!(inside(i, j) || inside(i + 1, j) || inside(i, j + 1) || inside(i + 1, j + 1))) continue;
      let top = -1e9, low = 1e9;
      for (let r = j; r <= j + 2; r++)
        for (let c = i; c <= i + 2; c++) { top = Math.max(top, y[r * GRID + c]); low = Math.min(low, y[r * GRID + c]); }
      const half = Math.hypot(STEP, STEP, (top - low) / 512);
      blocks.push(j, i, unit(-SPAN + (i + 1) * STEP) >> 4, (top + low) >> 5, unit(SPAN - (j + 1) * STEP) >> 4, Math.ceil(unit(half) / 16));
    }
  // Groups of 2 x 2 blocks for the farthest ground, with their bounding
  // sphere and the indices of their blocks (-1 where a block is missing).
  const index = new Map();
  for (let n = 0; n < blocks.length / 6; n++) index.set(blocks[6 * n] * 64 + blocks[6 * n + 1], n);
  const groups = [];
  for (let j = 0; j + 2 < GRID; j += 4)
    for (let i = 0; i + 2 < GRID; i += 4) {
      const kids = [[j, i], [j, i + 2], [j + 2, i], [j + 2, i + 2]].map(([r, c]) => index.get(r * 64 + c) ?? -1);
      if (kids.every((k) => k < 0)) continue;
      let top = -1e9, low = 1e9;
      for (let r = j; r <= Math.min(j + 4, GRID - 1); r++)
        for (let c = i; c <= Math.min(i + 4, GRID - 1); c++) { top = Math.max(top, y[r * GRID + c]); low = Math.min(low, y[r * GRID + c]); }
      const half = Math.hypot(2 * STEP, 2 * STEP, (top - low) / 512);
      groups.push(j, i, unit(-SPAN + (i + 2) * STEP) >> 4, (top + low) >> 5, unit(SPAN - (j + 2) * STEP) >> 4, Math.ceil(unit(half) / 16), ...kids);
    }
  return { y, color, blocks, groups };
}
// Fox poses from the shared model as 24 x 40 RGBA 5551 textures. The game
// draws them as texture rectangles, so the fox always faces the camera.
const foxColors = [0x211832, 0x70313d, 0xc23e22, 0xec5518, 0xf98021, 0xffb241, 0xffdf9b, 0xfaf6e6];
function texel(c, alpha) {
  const r = c >> 16, g = (c >> 8) & 255, b = c & 255;
  return ((r >> 3) << 11) | ((g >> 3) << 6) | ((b >> 3) << 1) | alpha;
}
function poses() {
  const out = [];
  for (let a = 0; a < 3; a++)
    for (let d = 0; d < 8; d++) {
      const pose = fox(15, a, d);
      out.push(Array.from(pose, (v, i) => {
        if (!v) return 0;
        const x = i % 24, y = (i / 24) | 0;
        const ink =
          v === 1 ? 0
          : v === 3 ? (pose[i + 24] === 1 ? 6 : 7)
          : pose[i + 24] === 1 ? 2
          : pose[i - 24] === 1 ? 4
          : x < 10 && y < 18 ? 4 : 3;
        return texel(foxColors[ink], 1);
      }));
    }
  return out;
}
const array = (type, name, values) => "static const " + type + " " + name + "[]={" + values.join(",") + "};\n";
// Start from romdev's console helper, which boots on flash carts: VI setup,
// controller reads and an RSP program that passes a list to the RDP. Add
// calls to fill that list from cached memory and present at vertical blank.
const rdp = `
#define DL_WORDS ((0x00380000u - DL_ADDR) / 4 - 16)
void rdp_begin(void)
{
    dl = (volatile unsigned int *)(0x80000000u | DL_ADDR);
    dl_count = 0;
}
unsigned int rdp_room(void) { return DL_WORDS - dl_count; }
void rdp_cmd(unsigned int w0, unsigned int w1) { if (dl_count + 2 <= DL_WORDS) dl_w(w0, w1); }
unsigned int *rdp_words(unsigned int n)
{
    unsigned int *p;
    if (dl_count + n > DL_WORDS) return 0;
    p = (unsigned int *)dl + dl_count;
    dl_count += n;
    return p;
}
unsigned int rdp_target(void) { return back_buffer; }
/* Write the list back from the data cache, then let the RSP pass it on. */
void rdp_run(void)
{
    unsigned int a, end;
    dl_w((G_RDPFULLSYNC << 24), 0);
    dl_w((G_ENDDL << 24), 0);
    end = (0x80000000u | DL_ADDR) + dl_count * 4;
    for (a = 0x80000000u | DL_ADDR; a < end; a += 16)
        __asm__ volatile (".set push\\n\\t.set mips3\\n\\tcache 0x15, 0(%0)\\n\\t.set pop" : : "r"(a));
    {
        volatile unsigned int *task = (volatile unsigned int *)0xA4000FC0u;
        unsigned int bytes = (unsigned int)(end - (0x80000000u | DL_ADDR));
        task[0] = 1; task[1] = 0; task[2] = 0; task[3] = 0;
        task[4] = (unsigned int)task_code & 0x1FFFFFFFu;
        task[5] = sizeof(task_code);
        task[6] = (unsigned int)task_format & 0x1FFFFFFFu;
        task[7] = sizeof(task_format);
        task[8] = 0; task[9] = 0x400; task[10] = 0; task[11] = 0;
        task[12] = DL_ADDR; task[13] = bytes; task[14] = 0; task[15] = 0;
    }
    SP_PC = 0;
    SP(SP_STATUS) = 0x00105;
}
/* Wait for the RDP, then hand the frame to the vertical blank interrupt,
   which shows it once two blanks have passed since the last frame, so the
   picture changes at a steady 30 Hz without tearing. Drawing waits until
   the swap, because the other buffer is still on screen until then. */
volatile unsigned int flip_to, vblanks, flipped_at;
void rdp_present(void)
{
    int i;
    for (i = 0; i < 8000000 && !(SP(SP_STATUS) & 1u); i++) { }
    for (i = 0; i < 8000000 && (DP(3) & 0x160u); i++) { }
    flip_to = back_buffer;
    for (i = 0; i < 8000000 && flip_to; i++) { }
    if (flip_to) {   /* no interrupt came: swap anyway */
        VI(1) = back_buffer;
        flip_to = 0;
    }
    back_buffer = back_buffer == FB_ADDR ? FB_ALT : FB_ADDR;
}
`;
const romdevRoot = () => process.env.ROMDEVTOOLS_DIR
  ? pathToFileURL(resolve(process.env.ROMDEVTOOLS_DIR) + "/")
  : new URL("./", import.meta.resolve("romdevtools/package.json"));
const lle = (name) => readFileSync(new URL("src/platforms/n64/lib/c/lle/" + name, romdevRoot()), "utf8");
// The cartridge boots through romdev's copy of libdragon's NTSC compatible
// IPL3 (see its LICENSE-libdragon.md). It loads the same 1 MiB payload.
const forwarder = Buffer.from("8c080ff08c090ff4240a0005408a5800010948212529fff840884000408948000000000d", "hex");
function cartridge(rom) {
  if (rom.length !== 0x101000 || rom.readUInt32BE(8) !== 0x80000400 || !rom.includes(forwarder, 0x1000))
    throw Error("N64 image is not a flat 1 MiB romdev payload with the RSP forwarder");
  const boot = Buffer.from(readFileSync(new URL("src/platforms/n64/boot/compat.ipl3", romdevRoot())));
  if (createHash("sha256").update(boot).digest("hex") !== "f522db2e31a701f82597f399e76d55c9487760d015aff9d90176b463ae39a068")
    throw Error("Unexpected N64 boot block");
  boot.write("RIDGE".padEnd(20), 0x20, 20, "ascii");
  boot.write("NRGE", 0x3b, 4, "ascii");
  return Buffer.concat([boot, rom.subarray(0x1000)]);
}
export function makeProject() {
  const mesh = ground();
  const trees = forest.flatMap(([x, z, r, h]) => [unit(x), unit(-z), unit(r), unit(h * LIFT)]);
  const defs =
    "#define GRID " + GRID + "\n#define SPAN " + SPAN + "\n#define GROUPS " + mesh.groups.length / 10 +
    "\n#define BLOCKS " + mesh.blocks.length / 6 + "\n#define TREES " + forest.length + "\n" +
    array("unsigned char", "height", heights) +
    array("int", "gems", points.map(cell)) +
    array("short", "ground", mesh.y) +
    array("unsigned", "shades", mesh.color) +
    array("short", "blocks", mesh.blocks) +
    array("short", "groups", mesh.groups) +
    array("short", "trees", trees) +
    "static const unsigned short poses[24][960] __attribute__((aligned(8)))={" +
    poses().map((t) => "{" + t.join(",") + "}").join(",") + "};\n";
  return {
    language: "c",
    ext: "z64",
    files: { "n64.h": lle("n64.h") },
    sources: {
      "main.c": defs + readFileSync("src/n64.c", "utf8"),
      "n64.c": '__asm__(".set arch=vr4300");\n' + lle("n64.c") + rdp,
    },
    pack: cartridge,
  };
}
