import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { view, heights, points, cell } from "./world.js";
import { colors, gradient, actors } from "./gba.js";

// The N64 bakes its views like the other cartridges. Each angle is the
// GBA's 512 x 344 gradient picture, stored whole as an 8-bit colour-indexed
// texture after the boot payload, with the same projection and depth masks
// for the fox. The cartridge streams the current angle into RDRAM by PI DMA,
// and the RDP copies the visible window to the screen.
export const VIEWS = 128, WIDTH = 512, HEIGHT = 344, ZOOM = 1.34;
const SPOTS = WIDTH * HEIGHT, SLOT = SPOTS + 1024 * 48, POSES = 0x101000, PLACES = 0x161000, FIRST = 0x1e1000;
// One angle: the picture, then 1024 big-endian mask records of twelve
// words, one bit for every two rows of the fox hidden by scenery. Screen
// places for every angle go in a separate table the console keeps in RDRAM,
// so it can start loading the rows around the fox before an angle arrives.
function angle(a, places, steady) {
  const samples = {}, { project } = view(a, VIEWS, true, null, samples, steady ? 1 : ZOOM, steady);
  const out = Buffer.alloc(SLOT);
  for (let y = 0; y < HEIGHT; y++)
    for (let x = 0; x < WIDTH; x++) out[y * WIDTH + x] = gradient(samples.light, x, y);
  project.forEach((s, i) => {
    if (!s) return;
    const x = Math.round((s.x * 2) / 3), y = Math.round((s.y * 43) / 64);
    places.writeUInt32BE(x | (y << 10) | (s.size << 20), 4 * (a * 1024 + i));
    const off = SPOTS + 48 * i;
    const t = (a * 2 * Math.PI) / VIEWS;
    const z = Math.sin(t) * ((i % 32) - 16) + Math.cos(t) * ((i >> 5) - 16) + (samples.depthScale * heights[i]) / 12;
    for (let col = 0; col < 12; col++) {
      let mask = 0;
      for (let h = 0; h < 32; h++) {
        const rise = h * 3 + 1;
        const at = (s.y - rise) * 3072 + 2 * s.x + col * 6 - 33;
        const limit = z + 0.77 + rise * samples.clipSlope;
        let hits = 0;
        for (let dy = -3072; dy <= 3072; dy += 3072)
          for (let dx = -2; dx <= 2; dx += 2) if (samples.depth[at + dx + dy] > limit) hits++;
        if (hits >= 5) mask |= 1 << h;
      }
      out.writeUInt32BE(mask >>> 0, off + col * 4);
    }
  });
  return out;
}
// Poses for 16 sprite sizes, 3 actions and 8 directions, as palette indices.
function data(steady) {
  const poses = actors(), places = Buffer.alloc(FIRST - PLACES);
  if (poses.length > PLACES - POSES || VIEWS * 4096 > places.length) throw Error("N64 tables overflow");
  const out = Buffer.alloc(FIRST - POSES + VIEWS * SLOT);
  poses.copy(out, 0);
  for (let a = 0; a < VIEWS; a++) angle(a, places, steady).copy(out, FIRST - POSES + a * SLOT);
  places.copy(out, PLACES - POSES);
  return out;
}
// The GBA's BGR555 palette as RGBA 5551 for the RDP's lookup table.
function tlut() {
  return Array.from({ length: 256 }, (_, i) => {
    const v = colors.readUInt16LE(2 * i);
    return ((v & 31) << 11) | (((v >> 5) & 31) << 6) | (((v >> 10) & 31) << 1) | 1;
  });
}
const array = (type, name, values) => "static const " + type + " " + name + "[]={" + values.join(",") + "};\n";
// Start from romdev's console helper, which boots on flash carts: VI setup,
// controller reads and an RSP program that passes a list to the RDP. Add
// calls to fill that list from cached memory and present at vertical blank.
const rdp = `
#define DL_WORDS ((0x002C0000u - DL_ADDR) / 4 - 16)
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
/* Wait until the RDP has finished the list. */
void rdp_wait(void)
{
    int i;
    for (i = 0; i < 8000000 && !(SP(SP_STATUS) & 1u); i++) { }
    for (i = 0; i < 8000000 && (DP(3) & 0x160u); i++) { }
}
/* Hand the frame to the vertical blank interrupt, which shows it once
   flip_every blanks have passed since the last frame, so the picture
   changes without tearing. Drawing waits until the swap, because the other
   buffer is still on screen until then. */
volatile unsigned int flip_to, vblanks, flipped_at, flip_every = 1;
void rdp_present(void)
{
    int i;
    rdp_wait();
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
function cartridge(rom, steady) {
  if (rom.length !== 0x101000 || rom.readUInt32BE(8) !== 0x80000400 || !rom.includes(forwarder, 0x1000))
    throw Error("N64 image is not a flat 1 MiB romdev payload with the RSP forwarder");
  const boot = Buffer.from(readFileSync(new URL("src/platforms/n64/boot/compat.ipl3", romdevRoot())));
  if (createHash("sha256").update(boot).digest("hex") !== "f522db2e31a701f82597f399e76d55c9487760d015aff9d90176b463ae39a068")
    throw Error("Unexpected N64 boot block");
  boot.write((steady ? "RIDGE STEADY" : "RIDGE").padEnd(20), 0x20, 20, "ascii");
  boot.write(steady ? "NRGS" : "NRGE", 0x3b, 4, "ascii");
  return Buffer.concat([boot, rom.subarray(0x1000), data(steady)]);
}
// The steady version bakes every angle with the camera at the low height
// and without the lens that enlarges the middle of the map, so trees keep
// their shape as the camera turns. See src/n64steady.js.
export function makeProject(steady = false) {
  const defs =
    "#define VIEWS " + VIEWS + "\n#define WIDTH " + WIDTH + "\n#define HEIGHT " + HEIGHT +
    "\n#define SLOT " + SLOT + "\n#define SPOTS " + SPOTS + "\n#define POSES " + POSES +
    "\n#define PLACES " + PLACES + "\n#define FIRST " + FIRST + "\n" + (steady ? "#define TOP 0\n" : "") +
    array("unsigned char", "height", heights) +
    array("int", "gems", points.map(cell)) +
    "static const unsigned short tlut[256] __attribute__((aligned(8)))={" + tlut().join(",") + "};\n";
  return {
    language: "c",
    ext: "z64",
    files: { "n64.h": lle("n64.h") },
    sources: {
      "main.c": defs + readFileSync("src/n64.c", "utf8"),
      "n64.c": '__asm__(".set arch=vr4300");\n' + lle("n64.c") + rdp,
    },
    pack: (rom) => cartridge(rom, steady),
  };
}
