// Ridge for Nintendo 64 consoles and flash carts. Like the other cartridge
// ports, the N64 draws baked views: the generator renders every camera angle
// from the shared orchard, and during play the console only picks an angle,
// follows the fox, checks slopes and pickups and draws the visible parts of
// the fox. Each angle is a 512 x 344 colour-indexed picture with the fox
// projection and depth masks. The PI streams angles from the cartridge into
// RDRAM, the RDP copies the visible window through a palette, and the CPU
// adds the fox, crystals and HUD. The Audio Interface plays River Walk.
#include "n64.h"
// The VR4300 interlocks loads, coprocessor moves and FPU compares, so let
// the assembler leave out the delay-slot nops that MIPS I code would need.
__asm__(".set arch=vr4300");
void rdp_begin(void);
void rdp_cmd(unsigned w0, unsigned w1);
unsigned rdp_target(void);
void rdp_run(void);
void rdp_wait(void);
void rdp_present(void);

// romdev reads RDRAM as little-endian words, so flip the byte address within
// each word. Tests then find the same layout as the GBA build.
#define STATE(i) (((volatile unsigned char *)0xA0380000u)[(i) ^ 3])
#define START 498
// Screen place of every cell in every angle, kept in RDRAM: x in bits 0-9,
// y in bits 10-19 and the fox sprite size in bits 20-23.
#define PLACE_ADDR 0x000C0000u
#define POSE_ADDR 0x00180000u
static inline unsigned place(int v, int c) {
  return ((const unsigned *)(0x80000000u | PLACE_ADDR))[v * 1024 + c];
}
#define PX(p) ((int)((p) & 1023))
#define PY(p) ((int)(((p) >> 10) & 1023))
#define PSIZE(p) ((int)((p) >> 20))

// The PI copies angles from the cartridge in two queues of jobs: urgent
// ones for what the next frame shows and later ones for the rest. Its
// interrupt starts the next job, urgent first, so copies follow each other
// without the game waiting, and a job for an angle that has since been
// replaced is dropped. A finished job sets its flag.
#define PI ((volatile unsigned *)0xA4600000u)
#define JOBS 64
typedef struct {
  unsigned dram, cart, bytes;
  volatile unsigned *flag;
  int slot, gen;
} Job;
static Job urgent[JOBS], later[JOBS], current;
static volatile unsigned urgent_in, urgent_out, later_in, later_out, busy, turning;
static void irq(int on);
static void pi_copy(unsigned dram, unsigned cart, unsigned bytes) {
  while (PI[4] & 3)
    ;
  PI[0] = dram;
  PI[1] = 0x10000000u | cart;
  PI[3] = bytes - 1;
  while (PI[4] & 3)
    ;
}
#ifdef SLOW_PI
// Test mode: hold the bus as long as a real cartridge, about 5 MB/s, would
// need. The CP0 timer interrupt ends each copy at that time.
static unsigned bus_free, copied;
static unsigned now_count(void) {
  unsigned c;
  __asm__ volatile("mfc0 %0, $9" : "=r"(c));
  return c;
}
#endif
#define DONE(f) ((f) != 0)

// Three RDRAM slots hold angles: the one on screen, the one before it and
// the next one in the direction of the turn. A new angle loads the masks the
// frame needs and the rows around the fox first, then all masks and the
// rest of the rows, so the camera can move on as soon as the view is there.
#define SLOTS 3
#define SLOT_ADDR(i) (0x002C0000u + (i) * 0x38000u)
static struct {
  int view, gen, top, bottom, cells;
  volatile unsigned window, masks, below, above, cell_done[9];
  short cell[9];
} slot[SLOTS] = {{-1}, {-1}, {-1}};

static void pi_kick(void) {
  if (busy)
    return;
  for (;;) {
    Job *j;
    int hurry = urgent_out != urgent_in;
    if (hurry)
      j = urgent + (urgent_out++ & (JOBS - 1));
    else if (!turning && later_out != later_in)
      j = later + (later_out++ & (JOBS - 1));
    else
      return;
    if (j->gen != slot[j->slot].gen)
      continue;
    current = *j;
    busy = 1 + hurry;
    PI[0] = j->dram;
    PI[1] = 0x10000000u | j->cart;
    PI[3] = j->bytes - 1;
#ifdef SLOW_PI
    bus_free = now_count() + 2000 + j->bytes * 9375 / 1000;
    copied = 0;
    __asm__ volatile("mtc0 %0, $11" : : "r"(bus_free));
#endif
    return;
  }
}
// From the interrupt handler, when the PI finishes a copy.
static void pi_done(void) {
#ifdef SLOW_PI
  if (!copied || (int)(now_count() - bus_free) < 0)
    return;
#endif
  if (busy && current.gen == slot[current.slot].gen)
    *current.flag = 1;
  busy = 0;
  pi_kick();
}
static void kick(void) {
  irq(0);
  pi_kick();
  irq(1);
}
static void add(int hurry, int s, unsigned off, unsigned cart, unsigned bytes,
                volatile unsigned *flag) {
  irq(0);
  Job *j = hurry ? urgent + (urgent_in & (JOBS - 1)) : later + (later_in & (JOBS - 1));
  j->dram = SLOT_ADDR(s) + off;
  j->cart = cart + off;
  j->bytes = bytes;
  j->flag = flag;
  j->slot = s;
  j->gen = slot[s].gen;
  if (hurry)
    urgent_in++;
  else
    later_in++;
  pi_kick();
  irq(1);
}
static int slot_of(int v) {
  for (int i = 0; i < SLOTS; i++)
    if (slot[i].view == v)
      return i;
  return -1;
}
static int apart(int a, int b) {
  int d = (a - b) & (VIEWS - 1);
  return d > VIEWS / 2 ? VIEWS - d : d;
}
// The top rows of each picture hold the compressed far shore, where the
// shared lens leaves streaks, so the window starts below them. The steady
// version has no lens and shows its pictures from the top.
#ifndef TOP
#define TOP 20
#endif
static int scroll_y(int y) { return y < 140 + TOP ? TOP : y > HEIGHT - 100 ? HEIGHT - 240 : y - 140; }
static int rows_ready(int s, int y0, int y1) {
  int top = slot[s].top, bottom = slot[s].bottom;
  if (!DONE(slot[s].window))
    return 0;
  if (DONE(slot[s].below))
    bottom = HEIGHT;
  if (DONE(slot[s].above))
    top = 0;
  return top <= y0 && y1 <= bottom;
}
static int mask_ready(int s, int c) {
  if (DONE(slot[s].masks))
    return 1;
  for (int i = 0; i < slot[s].cells; i++)
    if (slot[s].cell[i] == c)
      return DONE(slot[s].cell_done[i]);
  return 0;
}
static void load(int s, int v, int pos, int from) {
  unsigned cart = FIRST + v * SLOT;
  irq(0);
  slot[s].gen++;
  slot[s].view = v;
  slot[s].cells = 0;
  slot[s].window = slot[s].masks = slot[s].below = slot[s].above = 0;
  irq(1);
  int list[9] = {pos, from};
  for (int i = 1; i <= 7; i++)
    list[i + 1] = gems[i];
  for (int i = 0; i < 9; i++) {
    int c = list[i], seen = 0;
    for (int k = 0; k < slot[s].cells; k++)
      seen |= slot[s].cell[k] == c;
    if (seen)
      continue;
    int n = slot[s].cells++;
    slot[s].cell[n] = c;
    slot[s].cell_done[n] = 0;
    add(1, s, SPOTS + 48 * c, cart, 48, slot[s].cell_done + n);
  }
  int a = scroll_y(PY(place(v, pos))), b = scroll_y(PY(place(v, from)));
  int top = (a < b ? a : b) - 8, bottom = (a > b ? a : b) + 248;
  top = top < 0 ? 0 : top;
  bottom = bottom > HEIGHT ? HEIGHT : bottom;
  slot[s].top = top;
  slot[s].bottom = bottom;
  add(1, s, top * WIDTH, cart, (bottom - top) * WIDTH, &slot[s].window);
  add(0, s, SPOTS, cart, 1024 * 48, &slot[s].masks);
  if (bottom < HEIGHT)
    add(0, s, bottom * WIDTH, cart, (HEIGHT - bottom) * WIDTH, &slot[s].below);
  else
    slot[s].below = 1;
  if (top > 0)
    add(0, s, 0, cart, top * WIDTH, &slot[s].above);
  else
    slot[s].above = 1;
}
// The slot to reuse for a new angle: not the one on screen, and holding the
// angle farthest from it.
static int victim(int shown) {
  int best = 0, worst = -1;
  for (int i = 0; i < SLOTS; i++) {
    if (slot[i].view == shown)
      continue;
    int d = slot[i].view < 0 ? VIEWS : apart(slot[i].view, shown);
    if (d > worst) {
      worst = d;
      best = i;
    }
  }
  return best;
}
// Start the next angle once nothing urgent is waiting.
static void prefetch(int v, int shown, int pos, int from) {
  if (slot_of(v) < 0 && urgent_in == urgent_out && busy != 2)
    load(victim(shown), v, pos, from);
}
// The slot holding angle v, loading it if needed and waiting until the rows
// in [y0, y0 + 240) and the masks of the fox and the crystals are there.
static int need(int v, int y0, int pos, int from, int c) {
  int s = slot_of(v);
  if (s < 0) {
    s = victim(-2);
    load(s, v, pos, from);
  }
  while (!rows_ready(s, y0, y0 + 240) || !mask_ready(s, c))
    kick();
  for (int i = 1; i <= 7; i++)
    while (!mask_ready(s, gems[i]))
      kick();
  return s;
}
static int ready(int v) {
  int s = slot_of(v);
  return s >= 0 && DONE(slot[s].window);
}

// The background: the RDP copies 64 x 32 blocks of the angle's picture
// through the palette, four pixels per cycle.
static void sync(void) { rdp_cmd(0xE7000000u, 0); }
// The palette the RDP reads. The water ramp (entries 64 to 103) shifts by a
// step or two in a slow travelling wave, so the river shimmers.
static unsigned short live[256] __attribute__((aligned(8)));
static void shimmer(int time) {
  static const signed char wave[16] = {0, 1, 1, 2, 2, 2, 1, 1, 0, -1, -1, -2, -2, -2, -1, -1};
  volatile unsigned short *out = (volatile unsigned short *)((unsigned)live | 0xA0000000u);
  for (int i = 0; i < 256; i++) {
    int c = i;
    if (i >= 64 && i < 104) {
      c = i + wave[(i * 3 + (time >> 2)) & 15];
      c = c < 64 ? 64 : c > 103 ? 103 : c;
    }
    out[i] = tlut[c];
  }
}
static void background(unsigned image, int sx, int sy) {
  rdp_begin();
  sync();
  rdp_cmd(0xFF100000u | 319, rdp_target());
  rdp_cmd(0xED000000u, (320 << 14) | (240 << 2));
  rdp_cmd(0xEF208000u, 0);                             // copy mode, palette on
  rdp_cmd(0xFD100000u, (unsigned)live & 0x1fffffffu);  // palette as 16-bit texels
  rdp_cmd(0xE8000000u, 0);
  rdp_cmd(0xF5000100u, 0x07000000u);                   // tile 7 at TMEM 0x800
  rdp_cmd(0xE6000000u, 0);
  rdp_cmd(0xF0000000u, 0x07000000u | (1020u << 12));   // load 256 entries
  rdp_cmd(0xFD480000u | (WIDTH - 1), image);           // CI8 picture
  rdp_cmd(0xE8000000u, 0);
  rdp_cmd(0xF5481000u, 0x07000000u);                   // tile 7: CI8, 8 words a row
  rdp_cmd(0xE8000000u, 0);
  rdp_cmd(0xF5481000u, 0);                             // tile 0, palette 0
  for (int y = 0; y < 240; y += 32)
    for (int x = 0; x < 320; x += 64) {
      int h = y + 32 > 240 ? 240 - y : 32;
      unsigned s = sx + x, t = sy + y;
      rdp_cmd(0xE6000000u, 0);
      rdp_cmd(0xF4000000u | (s << 14) | (t << 2),
              0x07000000u | ((s + 63) << 14) | ((t + h - 1) << 2));
      rdp_cmd(0xE8000000u, 0);
      rdp_cmd(0xF2000000u | (s << 14) | (t << 2), ((s + 63) << 14) | ((t + h - 1) << 2));
      rdp_cmd(0xE4000000u | ((x + 63) << 14) | ((y + h - 1) << 2), (x << 14) | (y << 2));
      rdp_cmd((s << 21) | (t << 5), 0x10000400u);  // 4 texels a step in copy mode
    }
  rdp_run();
}

// Sprites go straight into the finished frame, as on the GBA.
static volatile unsigned short *screen;
static inline void dot(int x, int y, int c) {
  if ((unsigned)x >= 320 || (unsigned)y >= 240)
    return;
  screen[y * 320 + x] = tlut[c];
}
static void crystal(int x, int y, int lit, int small) {
  int r = small ? 3 : 5;
  for (int j = -r; j <= r; j++) {
    int w = r - (j < 0 ? -j : j);
    for (int i = -w; i <= w; i++) {
      int color = i == -w || i == w ? 192
                  : !lit            ? 18
                  : i + j < -2      ? 205
                  : j > 1           ? 202
                  : i < 0           ? 204
                                    : 203;
      dot(x + i, y + j, color);
    }
  }
}
static const int bounce[] = {0, 1, 2, 2, 2, 1, 0, -1, -2, -2, -2, -1};
typedef struct {
  unsigned mask[12];
} Mask;
static void paint(int yaw, int pos, int from, int walk, int face, int lift,
                  int score, int time) {
  int v = yaw >> 1, octant = ((yaw + 16) >> 5) & 7;
  unsigned a = place(v, from), b = place(v, pos), p = walk > 4 ? a : b;
  int x = PX(b) + (((PX(a) - PX(b)) * walk) >> 3),
      y = PY(b) + (((PY(a) - PY(b)) * walk) >> 3);
  int sx = x < 160 ? 0 : x > WIDTH - 160 ? WIDTH - 320 : x - 160, sy = scroll_y(y);
  int s = need(v, sy, pos, from, walk > 4 ? from : pos);
  unsigned base = SLOT_ADDR(s);
  const Mask *masks = (const Mask *)((0xA0000000u | base) + SPOTS),
             *mp = masks + (walk > 4 ? from : pos);
  screen = (volatile unsigned short *)(0xA0000000u | rdp_target());
  shimmer(time);
  background(base, sx, sy);
  rdp_wait();
  for (int i = 1; i <= 7; i++) {
    unsigned g = place(v, gems[i]);
    if (!(score & (1 << (i - 1))) && !(masks[gems[i]].mask[6] & 7))
      crystal(PX(g) - sx, PY(g) - sy - 7 + bounce[(time + i * 3) % 12], 1, 0);
  }
  int wet = height[walk > 4 ? from : pos] == 0;
  int action = lift ? 2 : walk > 0 && walk < 7;
  const unsigned char *sprite = (const unsigned char *)(0x80000000u | POSE_ADDR) +
                                ((PSIZE(p) * 3 + action) * 8 + ((face - octant) & 7)) * 960;
  x -= sx;
  y -= sy;
  if (!(mp->mask[6] & 1)) {
    if (wet) {
      int w = 8 + time % 6;
      for (int i = -w; i <= w; i++) {
        int h = (w * w - i * i) >> 6;
        if ((i + time) % 7)
          dot(x + i, y + h, 207);
        if ((i - time) % 5)
          dot(x + i, y - h, 96);
      }
    } else {
      for (int j = -2; j <= 1; j++)
        for (int i = -8; i <= 8; i++)
          if (i * i + 12 * j * j < 62)
            dot(x + i, y + j, 7);
    }
  }
  int foot = y - lift + (wet && !lift ? 6 : 0) - (walk >= 3 && walk <= 5);
  for (int j = 0; j < 40; j++) {
    int dy = foot - 40 + j, rise = y - dy;
    if (wet && dy >= y)
      break;
    for (int i = 0; i < 24; i++) {
      int c = sprite[j * 24 + i];
      if (c && !(mp->mask[i >> 1] & (1u << ((rise >> 1) & 31))))
        dot(x - 12 + i, dy, c);
    }
  }
  for (int i = 0; i < 7; i++)
    crystal(24 + i * 10, 18, score & (1 << i), 1);
  if (score == 127)
    for (int i = 0; i < 7; i++)
      crystal(x + 15 * (i - 3), y - 49 + (i - 3) * (i - 3) + bounce[(i + time) % 12], 1, 1);
}
// River Walk on the Audio Interface: a 25% pulse lead, a 50% pulse answer,
// a rounded bass from the GBA wave table and a short noise hat. The music
// advances by samples, so the tune keeps time if a frame runs long.
#define AI ((volatile unsigned *)0xA4500000u)
#define RATE 15998
typedef struct {
  unsigned phase, step;
  int level, fade, left;
} Voice;
static Voice lead, answer, bass, hat;
static unsigned noise = 0x7fff, clock, beat;
static unsigned hz(int n, int wave) { return (wave ? 65536u : 131072u) / (2048 - n); }
static void play(Voice *v, unsigned freq, int volume, int fade, int length) {
  v->step = freq * 268467u;
  // Game Boy style envelopes: one volume step every fade/64 seconds.
  v->level = volume << 16;
  v->fade = fade ? (64 << 16) / (fade * RATE) : 0;
  v->left = length;
}
static void note(int k) {
  static const unsigned short notes[] = {1046, 1155, 1252, 1379, 1449,
                                         1547, 1602, 1650, 1714, 1750,
                                         1797, 1825, 1849, 1881};
  static const unsigned char tune[] = {
      8, 0, 10, 11, 0, 10, 8, 6, 5, 0, 6, 8, 7, 0, 5, 0, 8, 0, 10, 11, 12, 11,
      10, 8, 6, 8, 7, 5, 6, 0, 0, 0, 10, 11, 12, 0, 11, 10, 8, 6, 8, 0, 11, 8,
      10, 7, 5, 0, 6, 0, 8, 10, 8, 6, 5, 0, 7, 0, 10, 7, 8, 0, 0, 0};
  static const unsigned short low[] = {1547, 1452, 1297, 1379, 1547, 1452,
                                       1297, 1379, 1602, 1297, 1547, 1379,
                                       1452, 1297, 1379, 1547};
  if (k < 0) {
    play(&lead, hz(notes[-k], 0), 7, 2, 0);
    return;
  }
  if (tune[k])
    play(&lead, hz(notes[tune[k]], 0), 6, 2, 0);
  if (!(k & 3))
    play(&bass, hz(low[k >> 2], 1), 4, 0, RATE * 144 / 256);
  if ((k & 3) == 2)
    play(&answer, hz(notes[5 + ((k >> 2) & 3)], 0), 3, 2, 0);
  if ((k & 7) == 6)
    play(&hat, 0, 2, 1, RATE * 10 / 256);
}
static int voice(Voice *v, int duty, const unsigned char *wave) {
  if (v->level <= 0)
    return 0;
  if (v->left && !--v->left) {
    v->level = 0;
    return 0;
  }
  int out;
  v->phase += v->step;
  if (wave)
    out = (wave[v->phase >> 27] - 8) * 2;
  else
    out = (v->phase >> 30) < (unsigned)duty ? 8 : -8;
  out = out * (v->level >> 16);
  v->level -= v->fade;
  return out;
}
// Start a pickup or jump note. Called once per game tick.
static void cue(int pickup, int hop) {
  if (pickup == 12 || pickup == 9 || pickup == 6 || hop)
    note(hop ? -9 : pickup == 12 ? -8 : pickup == 9 ? -10 : -12);
}
// The Audio Interface raises an interrupt as each 25 ms buffer starts, and
// the handler queues the next one, so drawing never decides when the music
// is fed. Four buffers rotate through the AI's two-entry queue.
#define MI_INTR_BITS (*(volatile unsigned *)0xA4300008u)
#define MI_MASK (*(volatile unsigned *)0xA430000Cu)
#define CHUNK 400
static void fill(void) {
  static short buffers[4][CHUNK * 2] __attribute__((aligned(16)));
  static const unsigned char wave[32] = {14, 15, 15, 14, 13, 11, 9, 8, 9, 10, 11,
                                         12, 12, 13, 14, 15, 1, 2, 1, 2, 3, 4,
                                         5, 6, 7, 6, 5, 4, 3, 2, 1, 1};
  static unsigned slot;
  while (!(AI[3] & 0x80000000u)) {
    volatile short *out = (volatile short *)((unsigned)buffers[slot] | 0xA0000000u);
    for (int i = 0; i < CHUNK; i++) {
      if (clock++ % 3200 == 0)
        note(beat++ & 63);
      int a = voice(&lead, 1, 0), b = voice(&answer, 2, 0),
          c = voice(&bass, 0, wave), d = 0;
      if (hat.level > 0) {
        noise = (noise >> 1) | (((noise ^ (noise >> 1)) & 1) << 14);
        d = (noise & 1 ? 8 : -8) * (hat.level >> 16);
        hat.level -= hat.fade;
        if (hat.left && !--hat.left)
          hat.level = 0;
      }
      *out++ = (a * 3 + b * 2 + c * 3 + d * 2) * 32;
      *out++ = (a * 2 + b * 3 + c * 3 + d * 2) * 32;
    }
    AI[0] = ((unsigned)buffers[slot]) & 0x1FFFFFFFu;
    AI[1] = sizeof buffers[slot];
    slot = (slot + 1) & 3;
  }
}
// Called from the exception vector for every RCP interrupt: queue audio,
// start the next cartridge copy, count vertical blanks and show each finished frame at the next blank.
extern volatile unsigned flip_to, vblanks, flipped_at, flip_every;
#define VI_ORIGIN (*(volatile unsigned *)0xA4400004u)
#define VI_CURRENT (*(volatile unsigned *)0xA4400010u)
void rcp_irq(void) {
  unsigned pending = MI_INTR_BITS;
  if (pending & 4u) {
    AI[3] = 0;
    fill();
  }
#ifdef SLOW_PI
  unsigned cause;
  __asm__ volatile("mfc0 %0, $13" : "=r"(cause));
  if (cause & 0x8000u) {
    __asm__ volatile("mtc0 %0, $11" : : "r"(bus_free - 1));
    pi_done();
  }
  if (pending & 0x10u) {
    PI[4] = 2;
    copied = 1;
    pi_done();
  }
#else
  if (pending & 0x10u) {
    PI[4] = 2;
    pi_done();
  }
#endif
  if (pending & 8u) {
    VI_CURRENT = 0;
    vblanks++;
    if (flip_to && vblanks - flipped_at >= flip_every) {
      VI_ORIGIN = flip_to;
      flipped_at = vblanks;
      flip_to = 0;
    }
  }
}
// Save the registers C may change, call the handler and return. Any other
// exception stops here, which is easier to see than a corrupted frame.
__asm__(".text\n"
        ".globl irq_entry\n"
        ".set push\n.set noreorder\n.set noat\n.set mips3\n"
        "irq_entry:\n"
        "  addiu $sp, $sp, -112\n"
        "  sw $1, 16($sp)\n  sw $2, 20($sp)\n  sw $3, 24($sp)\n  sw $4, 28($sp)\n"
        "  sw $5, 32($sp)\n  sw $6, 36($sp)\n  sw $7, 40($sp)\n  sw $8, 44($sp)\n"
        "  sw $9, 48($sp)\n  sw $10, 52($sp)\n  sw $11, 56($sp)\n  sw $12, 60($sp)\n"
        "  sw $13, 64($sp)\n  sw $14, 68($sp)\n  sw $15, 72($sp)\n  sw $24, 76($sp)\n"
        "  sw $25, 80($sp)\n  sw $31, 84($sp)\n"
        "  mfhi $26\n  sw $26, 88($sp)\n  mflo $26\n  sw $26, 92($sp)\n"
        "  mfc0 $26, $13\n  andi $26, $26, 0x7c\n"
        "1: bnez $26, 1b\n  nop\n"
        "  jal rcp_irq\n  nop\n"
        "  lw $26, 88($sp)\n  mthi $26\n  lw $26, 92($sp)\n  mtlo $26\n"
        "  lw $1, 16($sp)\n  lw $2, 20($sp)\n  lw $3, 24($sp)\n  lw $4, 28($sp)\n"
        "  lw $5, 32($sp)\n  lw $6, 36($sp)\n  lw $7, 40($sp)\n  lw $8, 44($sp)\n"
        "  lw $9, 48($sp)\n  lw $10, 52($sp)\n  lw $11, 56($sp)\n  lw $12, 60($sp)\n"
        "  lw $13, 64($sp)\n  lw $14, 68($sp)\n  lw $15, 72($sp)\n  lw $24, 76($sp)\n"
        "  lw $25, 80($sp)\n  lw $31, 84($sp)\n"
        "  addiu $sp, $sp, 112\n"
        "  eret\n  nop\n"
        ".set pop\n");
void irq_entry(void);
static void irq(int on) {
  unsigned s;
  __asm__ volatile("mfc0 %0, $12" : "=r"(s));
  s = on ? s | 1u : s & ~1u;
  __asm__ volatile("mtc0 %0, $12\n\tnop\n\tnop" : : "r"(s));
}
// Point the general exception vector at irq_entry and take only AI, VI
// and PI interrupts. The vector is written uncached, then dropped from the caches.
static void audio_start(void) {
  unsigned e = (unsigned)irq_entry, v = 0x80000180u;
  __asm__ volatile(".set push\n\t.set mips3\n\tcache 0x15, 0(%0)\n\t.set pop" : : "r"(v));
  volatile unsigned *w = (volatile unsigned *)0xA0000180u;
  w[0] = 0x3C1A0000u | (e >> 16);     // lui k0, hi
  w[1] = 0x375A0000u | (e & 0xffff);  // ori k0, k0, lo
  w[2] = 0x03400008u;                 // jr k0
  w[3] = 0;
  __asm__ volatile(".set push\n\t.set mips3\n\tcache 0x10, 0(%0)\n\t.set pop" : : "r"(v));
  AI[4] = 3042;
  AI[5] = 15;
  AI[2] = 1;
  AI[3] = 0;
  PI[4] = 2;  // drop the interrupt left by the boot copies
  MI_MASK = 0x06A5;  // AI, VI and PI on; SP, SI and DP off
  fill();
  unsigned s;
  __asm__ volatile("mfc0 %0, $12" : "=r"(s));
  s = (s & ~0x0440FF06u) | 0x20000401u;  // no BEV, EXL, ERL or FR; IM2 and IE
#ifdef SLOW_PI
  s |= 0x8000u;  // and the timer
#endif
  __asm__ volatile("mtc0 %0, $12\n\tnop\n\tnop" : : "r"(s));
}
// Enable the FPU with o32 register pairs, round toward zero and flush
// denormals, so float setup never raises an exception the bare boot
// cannot handle.
static void fpu(void) {
  unsigned s;
  __asm__ volatile("mfc0 %0, $12" : "=r"(s));
  s = (s | 0x20000000u) & ~0x04000000u;
  __asm__ volatile("mtc0 %0, $12\n\tnop\n\tnop" : : "r"(s));
  __asm__ volatile("ctc1 %0, $31" : : "r"(0x01000001u));
}
int main(void) {
  fpu();
  n64_init();
  // Show the palette as baked: no VI gamma, which would wash it out.
  *(volatile unsigned *)0xA4400000u = 0x3202;
  pi_copy(POSE_ADDR, POSES, PLACES - POSES);
  pi_copy(PLACE_ADDR, PLACES, FIRST - PLACES);
  audio_start();
  // Logic runs once per vertical blank at 60 Hz, at the GBA's speed: a step
  // takes 8 frames, a jump 32 and a full turn 256 frames over 128 angles.
  int yaw = 0, pos = START, from = START, walk = 0, face = 0, score = 0, hop = 0,
      t = 0, fx = 0, turn = 1;
  const int delta[] = {32, 33, 1, -31, -32, -33, -1, 31};
  unsigned last = vblanks, frames = 0;
  for (;;) {
    unsigned now = vblanks, k = n64_pad();
    int steps = now - last;
    last = now;
    if (steps < 1)
      steps = 1;
    if (steps > 4)
      steps = 4;
    for (int n = 0; n < steps; n++) {
      t++;
      if (k & PAD_START) {
        pos = from = START;
        walk = yaw = face = score = hop = fx = 0;
      }
      if (hop)
        hop--;
      if (fx)
        fx--;
      int jumping = (k & PAD_A) && !hop;
      if (jumping)
        hop = 32;
      // While the camera turns, the bus carries only what the next angle
      // shows; the rest of each angle loads once it stops.
      turning = (k & (PAD_B | PAD_R | PAD_L | PAD_Z)) != 0;
      if (turning) {
        // The camera only moves on to an angle that has arrived from the
        // cartridge, so a slow PI slows the turn and never the frame rate.
        turn = (k & (PAD_L | PAD_Z | PAD_LEFT)) ? -1 : 1;
        int next = (yaw + turn) & 255;
        if ((next >> 1) == (yaw >> 1) || ready(next >> 1))
          yaw = next;
        else
          prefetch(next >> 1, yaw >> 1, pos, from);
      } else if (!walk && (k & 0x0f00)) {
        int d = (k & PAD_RIGHT)  ? ((k & PAD_UP)     ? 3
                                    : (k & PAD_DOWN) ? 1
                                                     : 2)
                : (k & PAD_LEFT) ? ((k & PAD_UP)     ? 5
                                    : (k & PAD_DOWN) ? 7
                                                     : 6)
                : (k & PAD_UP)   ? 4
                                 : 0;
        face = (d + ((yaw + 16) >> 5)) & 7;
        int next = pos + delta[face], s = height[next] - height[pos];
        if (height[next] != 255 && s <= (hop ? 39 : 14) && s >= -40) {
          from = pos;
          pos = next;
          walk = 8;
        }
      }
      if (walk)
        walk--;
      for (int i = 0; i < 7; i++)
        if (!walk && pos == gems[i + 1] && !(score & (1 << i))) {
          score |= 1 << i;
          fx = 24;
        }
      irq(0);
      cue(fx == 24 ? 12 : fx == 18 ? 9 : fx == 12 ? 6 : 0, jumping);
      irq(1);
    }
    irq(0);
    fill();
    pi_kick();
    irq(1);
    paint(yaw, pos, from, walk, face, (hop * (32 - hop)) >> 4, score, t >> 1);
    // Load the next angle in the direction of the last turn.
    prefetch(((yaw >> 1) + turn) & (VIEWS - 1), yaw >> 1, pos, from);
    rdp_present();
    STATE(0) = yaw >> 1;
    STATE(1) = score;
    STATE(2) = pos;
    STATE(3) = pos >> 8;
    STATE(4) = hop;
    STATE(5) = height[pos];
    STATE(6) = steps;
    STATE(7) = t >> 1;
    STATE(8) = ++frames;
  }
}
