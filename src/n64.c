// Ridge for Nintendo 64 consoles and flash carts. The R4300 projects the
// valley each frame and writes native RDP triangles with Gouraud shading
// and a Z-buffer, so hills and canopies hide the fox pixel by pixel. An RSP
// program passes the list to the RDP. The Audio Interface plays River Walk.
#include "n64.h"
// The VR4300 interlocks loads, coprocessor moves and FPU compares, so let
// the assembler leave out the delay-slot nops that MIPS I code would need.
__asm__(".set arch=vr4300");
void rdp_begin(void);
void rdp_cmd(unsigned w0, unsigned w1);
unsigned *rdp_words(unsigned n);
unsigned rdp_target(void);
void rdp_run(void);
void rdp_present(void);

// romdev reads RDRAM as little-endian words, so flip the byte address within
// each word. Tests then find the same layout as the GBA build.
#define STATE(i) (((volatile unsigned char *)0xA0380000u)[(i) ^ 3])
#define ZBUF 0x00256000u
#define START 498
#define NEAR 0.5f
#define FOCAL 220.0f

typedef struct {
  float x, y, z, r, g, b, a;
} V;
static float ex, ey, ez, fx, fy, fz, rx, rz, ux, uy, uz;
static int octant;

// Sine of an angle in 1/256 turns, interpolated from the helper's table.
static float sine(float turn256) {
  int i = (int)turn256;
  float f = turn256 - (float)i;
  if (f < 0) {
    f += 1;
    i--;
  }
  float a = n64_sin(FIX(i)) / 65536.0f, b = n64_sin(FIX(i + 1)) / 65536.0f;
  return a + (b - a) * f;
}
// Convert with one instruction. The FPU rounds toward zero (set at boot),
// so this truncates like a C cast without changing the rounding mode each
// time, which costs MIPS I code a pair of control register moves.
static inline int ftoi(float x) {
  union {
    float f;
    int i;
  } u;
  __asm__("cvt.w.s %0, %1" : "=f"(u.f) : "f"(x));
  return u.i;
}
static int floor_int(float v) {
  int i = ftoi(v);
  return i - (v < (float)i);
}
// Clamp before converting: an out-of-range float conversion traps.
static int s1616(float f) {
  if (f >= 32767.0f)
    return 0x7fffffff;
  if (f <= -32767.0f)
    return -0x7fffffff;
  return ftoi(f * 65536.0f);
}
static float depth_of(float x, float y, float z) {
  return (x - ex) * fx + (y - ey) * fy + (z - ez) * fz;
}
// Project a world point and fade its colour toward the haze by distance.
static int project(float x, float y, float z, unsigned c, V *v) {
  float dx = x - ex, dy = y - ey, dz = z - ez;
  float d = dx * fx + dy * fy + dz * fz;
  if (d < NEAR)
    return 0;
  float k = FOCAL / d;
  v->x = 160.0f + (dx * rx + dz * rz) * k;
  v->y = 120.0f - (dx * ux + dy * uy + dz * uz) * k;
  if (v->x < -1500.0f || v->x > 1800.0f || v->y < -1500.0f || v->y > 1700.0f)
    return 0;
  v->z = 32767.0f * (1.0f - NEAR / d);
  float t = (d - 28.0f) / 62.0f;
  t = t < 0 ? 0 : t > 0.9f ? 0.9f : t;
  float r = c >> 24, g = (c >> 16) & 255, b = (c >> 8) & 255;
  v->r = r + (186.0f - r) * t;
  v->g = g + (228.0f - g) * t;
  v->b = b + (236.0f - b) * t;
  v->a = c & 255;
  return 1;
}
// One shaded, Z-buffered RDP triangle. The edge and attribute setup
// follows the RDP's own layout: three edges walked from the top vertex,
// then RGBA and depth with their x and edge slopes, in s15.16.
static unsigned drawn;
static inline float fabs_(float v) { return v < 0 ? -v : v; }
// The general version clamps every value, for slivers whose slopes could
// leave the s15.16 range.
static void __attribute__((noinline)) tri_slow(const V *a, const V *b, const V *c) {
  const V *t;
  if (a->y > b->y) { t = a; a = b; b = t; }
  if (b->y > c->y) { t = b; b = c; c = t; }
  if (a->y > b->y) { t = a; a = b; b = t; }
  int q1 = floor_int(a->y * 4), q2 = floor_int(b->y * 4), q3 = floor_int(c->y * 4);
  float y1 = q1 * 0.25f, y2 = q2 * 0.25f, y3 = q3 * 0.25f;
  float hx = c->x - a->x, hy = y3 - y1, mx = b->x - a->x, my = y2 - y1;
  float lx = c->x - b->x, ly = y3 - y2;
  float nz = hx * my - hy * mx;
  if (nz > -0.01f && nz < 0.01f)
    return;
  unsigned *w = rdp_words(28);
  if (!w)
    return;
  float attr = -1.0f / nz, ky = hy * attr, kmy = my * attr, kx = hx * attr,
        kmx = mx * attr;
  float ish = hy > 0.001f ? hx / hy : 0, ism = my > 0.001f ? mx / my : 0,
        isl = ly > 0.001f ? lx / ly : 0;
  float top = (float)floor_int(y1) - y1;
  w[0] = (0xCDu << 24) | ((nz < 0) << 23) | (q3 & 0x3fff);
  w[1] = ((q2 & 0x3fff) << 16) | (q1 & 0x3fff);
  w[2] = s1616(b->x);
  w[3] = s1616(isl);
  w[4] = s1616(a->x + top * ish);
  w[5] = s1616(ish);
  w[6] = s1616(a->x + top * ism);
  w[7] = s1616(ism);
  int base[4], ddx[4], dde[4], ddy[4];
  const float *pa = &a->r, *pb = &b->r, *pc = &c->r;
  int solid = a->a == 255.0f && b->a == 255.0f && c->a == 255.0f;
  for (int i = 0; i < 5; i++) {
    if (i == 3 && solid) {
      base[3] = 255 << 16;
      ddx[3] = dde[3] = ddy[3] = 0;
      continue;
    }
    float m = i < 4 ? pb[i] - pa[i] : b->z - a->z,
          h = i < 4 ? pc[i] - pa[i] : c->z - a->z;
    float dx = ky * m - kmy * h, dy = kmx * h - kx * m,
          de = dy + dx * ish, v = (i < 4 ? pa[i] : a->z) + top * de;
    if (i == 4) {
      w[24] = s1616(v);
      w[25] = s1616(dx);
      w[26] = s1616(de);
      w[27] = s1616(dy);
    } else {
      base[i] = s1616(v);
      ddx[i] = s1616(dx);
      dde[i] = s1616(de);
      ddy[i] = s1616(dy);
    }
  }
  w[8] = (base[0] & 0xffff0000u) | ((unsigned)base[1] >> 16);
  w[9] = (base[2] & 0xffff0000u) | ((unsigned)base[3] >> 16);
  w[10] = (ddx[0] & 0xffff0000u) | ((unsigned)ddx[1] >> 16);
  w[11] = (ddx[2] & 0xffff0000u) | ((unsigned)ddx[3] >> 16);
  w[12] = (base[0] << 16) | (base[1] & 0xffff);
  w[13] = (base[2] << 16) | (base[3] & 0xffff);
  w[14] = (ddx[0] << 16) | (ddx[1] & 0xffff);
  w[15] = (ddx[2] << 16) | (ddx[3] & 0xffff);
  w[16] = (dde[0] & 0xffff0000u) | ((unsigned)dde[1] >> 16);
  w[17] = (dde[2] & 0xffff0000u) | ((unsigned)dde[3] >> 16);
  w[18] = (ddy[0] & 0xffff0000u) | ((unsigned)ddy[1] >> 16);
  w[19] = (ddy[2] & 0xffff0000u) | ((unsigned)ddy[3] >> 16);
  w[20] = (dde[0] << 16) | (dde[1] & 0xffff);
  w[21] = (dde[2] << 16) | (dde[3] & 0xffff);
  w[22] = (ddy[0] << 16) | (ddy[1] & 0xffff);
  w[23] = (ddy[2] << 16) | (ddy[3] & 0xffff);
}
// Write one shade channel's s15.16 values as the halfwords the RDP reads:
// integer parts, then fractions, for the base, x, edge and y slopes.
static inline void put(unsigned short *h, int o, int base, int dx, int de, int dy) {
  h[16 + o] = base >> 16;
  h[24 + o] = base;
  h[20 + o] = dx >> 16;
  h[28 + o] = dx;
  h[32 + o] = de >> 16;
  h[40 + o] = de;
  h[36 + o] = dy >> 16;
  h[44 + o] = dy;
}
#define FIX16(v) ftoi((v) * 65536.0f)
#define CHANNEL(o, va, vb, vc)                                          \
  do {                                                                  \
    float m_ = (vb) - (va), h_ = (vc) - (va);                           \
    float dx_ = ky * m_ - kmy * h_, dy_ = kmx * h_ - kx * m_,           \
          de_ = dy_ + dx_ * ish;                                        \
    put(h, o, FIX16((va) + top * de_), FIX16(dx_), FIX16(de_), FIX16(dy_)); \
  } while (0)
// One shaded, Z-buffered RDP triangle. The edge and attribute setup
// follows the RDP's own layout: three edges walked from the top vertex,
// then RGBA and depth with their x and edge slopes, in s15.16. Each value
// is stored as soon as it is known, so the 16 single-precision registers
// of the o32 FPU hold the shared terms without spilling.
static void tri(const V *a, const V *b, const V *c, int cull) {
  float cross = (b->x - a->x) * (c->y - a->y) - (b->y - a->y) * (c->x - a->x);
  if (cull ? cross <= 1.0f : cross > -1.0f && cross < 1.0f)
    return;
  // Skip triangles entirely outside the screen before any setup.
  if ((a->x < 0 && b->x < 0 && c->x < 0) || (a->x > 320 && b->x > 320 && c->x > 320) ||
      (a->y < 0 && b->y < 0 && c->y < 0) || (a->y > 240 && b->y > 240 && c->y > 240))
    return;
  const V *t;
  if (a->y > b->y) { t = a; a = b; b = t; }
  if (b->y > c->y) { t = b; b = c; c = t; }
  if (a->y > b->y) { t = a; a = b; b = t; }
  int q1 = floor_int(a->y * 4), q2 = floor_int(b->y * 4), q3 = floor_int(c->y * 4);
  if (q1 == q3)
    return;
  float y1 = q1 * 0.25f, hy = q3 * 0.25f - y1, my = q2 * 0.25f - y1;
  float hx = c->x - a->x, mx = b->x - a->x;
  float nz = hx * my - hy * mx;
  if (nz > -0.5f && nz < 0.5f)
    return;
  float attr = -1.0f / nz, ky = hy * attr, kmy = my * attr, kx = hx * attr,
        kmx = mx * attr, ish = hx / hy;
  // Slopes of an attribute with spread d stay below d times this bound.
  float sx = fabs_(ky) + fabs_(kmy), sy = fabs_(kx) + fabs_(kmx), se = sy + sx * fabs_(ish);
  float zs = fabs_(b->z - a->z) + fabs_(c->z - a->z);
  if (se < sx) se = sx;
  if (se * 512.0f > 30000.0f || se * zs > 30000.0f || a->z + se * zs > 32700.0f) {
    tri_slow(a, b, c);
    return;
  }
  unsigned *w = rdp_words(28);
  if (!w)
    return;
  drawn++;
  float ly = hy - my, ism = my != 0 ? mx / my : 0, isl = ly != 0 ? (c->x - b->x) / ly : 0;
  float top = (float)floor_int(y1) - y1;
  w[0] = (0xCDu << 24) | ((nz < 0) << 23) | (q3 & 0x3fff);
  w[1] = ((q2 & 0x3fff) << 16) | (q1 & 0x3fff);
  w[2] = FIX16(b->x);
  w[3] = s1616(isl);
  w[4] = FIX16(a->x + top * ish);
  w[5] = s1616(ish);
  w[6] = FIX16(a->x + top * ism);
  w[7] = s1616(ism);
  unsigned short *h = (unsigned short *)w;
  CHANNEL(0, a->r, b->r, c->r);
  CHANNEL(1, a->g, b->g, c->g);
  CHANNEL(2, a->b, b->b, c->b);
  if (a->a == 255.0f && b->a == 255.0f && c->a == 255.0f)
    put(h, 3, 255 << 16, 0, 0, 0);
  else
    CHANNEL(3, a->a, b->a, c->a);
  float mz = b->z - a->z, hz_ = c->z - a->z;
  float dxz = ky * mz - kmy * hz_, dyz = kmx * hz_ - kx * mz, dez = dyz + dxz * ish;
  w[24] = FIX16(a->z + top * dez);
  w[25] = FIX16(dxz);
  w[26] = FIX16(dez);
  w[27] = FIX16(dyz);
}
static float floor_at(float x, float z) {
  float u = x + SPAN, w = SPAN - z;
  int i = floor_int(u), j = floor_int(w);
  if (i < 0 || j < 0 || i >= GRID - 1 || j >= GRID - 1)
    return 0;
  float fu = u - i, fw = w - j;
  const short *g = ground + j * GRID + i;
  float a = g[0] + (g[1] - g[0]) * fu, b = g[GRID] + (g[GRID + 1] - g[GRID]) * fu;
  return (a + (b - a) * fw) / 256.0f;
}
static void spot(int i, float *x, float *z) {
  *x = (float)((i & 31) - 16);
  *z = (float)(16 - (i >> 5));
}
// Spend the opposite side of the orbit high above the valley, like the
// baked views on the other systems, and keep the fox near the centre.
static void camera(int yaw, float tx, float ty, float tz) {
  float s = sine(yaw), lift = s * s * s * s;
  float pitch = -(25.0f + 22.0f * lift), turn = -2.0f * yaw;
  float dist = 12.5f + 4.0f * lift, cp = sine(pitch + 64), sp = sine(pitch),
        cy = sine(turn + 64), sy = sine(turn);
  fx = sy * cp;
  fy = sp;
  fz = cy * cp;
  rx = cy;
  rz = -sy;
  ux = -sy * sp;
  uy = cp;
  uz = -cy * sp;
  ex = tx * 0.8f - fx * dist;
  ey = ty + 0.8f - fy * dist;
  ez = tz * 0.8f - fz * dist;
  octant = ((yaw + 8) >> 4) & 7;
}
// Skip a run whose bounding sphere lies outside the 320 x 240 view.
static int outside(float x, float y, float z, float rad) {
  x -= ex;
  y -= ey;
  z -= ez;
  float d = x * fx + y * fy + z * fz, side = x * rx + z * rz,
        high = x * ux + y * uy + z * uz;
  if (d < -rad)
    return 1;
  if (side < 0)
    side = -side;
  if (high < 0)
    high = -high;
  return side * 0.809f - d * 0.588f > rad || high * 0.878f - d * 0.479f > rad;
}
static int hidden(const short *r) {
  return outside(r[3] / 16.0f, r[4] / 16.0f, r[5] / 16.0f, r[6] / 16.0f * 1.2f);
}

// Trees: a lit hexagonal canopy (a point below, two rings and a point on
// top) over a trunk drawn as one camera-facing quad. Built at boot.
#define TREE_VERTS 14
#define TREE_TRIS 24
static float tree_xyz[TREES][TREE_VERTS][3];
static unsigned tree_rgb[TREES][TREE_VERTS];
static unsigned char tree_tri[TREE_TRIS][3], tree_far[12][3];
static unsigned lit(unsigned c, float nx, float ny, float nz) {
  float l = nx * -0.55f + ny * 0.75f + nz * 0.37f, k = 0.5f + 0.6f * (l > 0 ? l : 0);
  float r = (c >> 24) * k, g = ((c >> 16) & 255) * k, b = ((c >> 8) & 255) * k;
  return ((unsigned)(r > 255 ? 255 : r) << 24) | ((unsigned)(g > 255 ? 255 : g) << 16) |
         ((unsigned)(b > 255 ? 255 : b) << 8) | 255;
}
static void trees_build(void) {
  int n = 0;
  // Vertex 0 is below, 1..6 the wide ring, 7..12 the upper ring, 13 the top.
  for (int k = 0; k < 6; k++) {
    int k1 = (k + 1) % 6;
    tree_tri[n][0] = 0, tree_tri[n][1] = 1 + k, tree_tri[n++][2] = 1 + k1;
    tree_tri[n][0] = 1 + k, tree_tri[n][1] = 7 + k1, tree_tri[n++][2] = 1 + k1;
    tree_tri[n][0] = 1 + k, tree_tri[n][1] = 7 + k, tree_tri[n++][2] = 7 + k1;
    tree_tri[n][0] = 7 + k, tree_tri[n][1] = 13, tree_tri[n++][2] = 7 + k1;
  }
  for (int t = 0; t < TREES; t++) {
    const short *s = trees + 4 * t;
    float x = s[0] / 256.0f, z = s[1] / 256.0f, r = s[2] / 256.0f, y = s[3] / 256.0f;
    float (*p)[3] = tree_xyz[t];
    unsigned *c = tree_rgb[t];
    p[0][0] = x, p[0][1] = y + 0.55f * r, p[0][2] = z;
    c[0] = lit(0x103428ffu, 0, -1, 0);
    for (int k = 0; k < 6; k++) {
      float cs = sine(k * 256 / 6.0f + 64), sn = sine(k * 256 / 6.0f);
      p[1 + k][0] = x + r * cs, p[1 + k][1] = y + 1.25f * r, p[1 + k][2] = z + r * sn;
      c[1 + k] = lit(0x287442ffu, cs, 0.1f, sn);
      p[7 + k][0] = x + 0.62f * r * cs, p[7 + k][1] = y + 1.95f * r, p[7 + k][2] = z + 0.62f * r * sn;
      c[7 + k] = lit(0x6fb24cffu, cs, 0.8f, sn);
    }
    p[13][0] = x, p[13][1] = y + 2.3f * r, p[13][2] = z;
    c[13] = lit(0x96cd52ffu, 0, 1, 0);
  }
  // Wind every triangle so (b - a) x (c - a) faces away from the trunk axis,
  // which projects clockwise on screen when the face can be seen.
  for (int i = 0; i < TREE_TRIS; i++) {
    float *a = tree_xyz[0][tree_tri[i][0]], *b = tree_xyz[0][tree_tri[i][1]],
          *c = tree_xyz[0][tree_tri[i][2]];
    float e1[3] = {b[0] - a[0], b[1] - a[1], b[2] - a[2]},
          e2[3] = {c[0] - a[0], c[1] - a[1], c[2] - a[2]};
    float n[3] = {e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2],
                  e1[0] * e2[1] - e1[1] * e2[0]};
    float out[3] = {(a[0] + b[0] + c[0]) / 3 - trees[0] / 256.0f,
                    (a[1] + b[1] + c[1]) / 3 - tree_xyz[0][0][1] - 0.9f * trees[2] / 256.0f,
                    (a[2] + b[2] + c[2]) / 3 - trees[1] / 256.0f};
    if (n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0) {
      unsigned char k = tree_tri[i][1];
      tree_tri[i][1] = tree_tri[i][2];
      tree_tri[i][2] = k;
    }
  }
  // The distant canopy keeps the lower faces and joins the wide ring
  // straight to the top, with the upper ring's winding.
  for (int i = 0; i < 6; i++)
    for (int j = 0; j < 3; j++) {
      unsigned char up = tree_tri[4 * i + 3][j];
      tree_far[i][j] = tree_tri[4 * i][j];
      tree_far[6 + i][j] = up >= 7 && up < 13 ? up - 6 : up;
    }
}
// Ground vertices are projected once per frame, when a visible run uses them.
static V grid_v[GRID * GRID];
static unsigned grid_seen[GRID * GRID], frame_id;
static unsigned char grid_ok[GRID * GRID];
static V *grid(int k) {
  if (grid_seen[k] != frame_id) {
    grid_seen[k] = frame_id;
    grid_ok[k] = project((float)(k % GRID - SPAN), ground[k] / 256.0f,
                         (float)(SPAN - k / GRID), shades[k], grid_v + k);
  }
  return grid_ok[k] ? grid_v + k : 0;
}
static void cell(V *a, V *b, V *c, V *d) {
  if (a && b && c)
    tri(a, b, c, 1);
  if (a && c && d)
    tri(a, c, d, 1);
}
// Ground near the fox uses every grid vertex. Blocks of 2 x 2 cells
// farther away draw one quad on their corners, and groups of 2 x 2 blocks
// farther still draw one quad on theirs. Where two levels meet, the finer
// block drops a midpoint or the coarser group adds one, so no crack opens.
#define DETAIL 6.0f
#define FAR 13.0f
static float fox_x, fox_z;
static int beyond(float x, float z, float r) {
  return (x - fox_x) * (x - fox_x) + (z - fox_z) * (z - fox_z) >= r * r;
}
// 0 for a fine block, 1 for a coarse block, 2 inside a far group or outside.
static int level(int row, int col) {
  if (row < 0 || col < 0 || row + 2 >= GRID || col + 2 >= GRID)
    return 2;
  if (beyond((float)((col & ~3) + 2 - SPAN), (float)(SPAN - (row & ~3) - 2), FAR))
    return 2;
  return beyond((float)(col + 1 - SPAN), (float)(SPAN - row - 1), DETAIL);
}
// Fan around a centre vertex. The ring lists corners and midpoints in
// steps of `step` cells; bit i of `skip` leaves ring point i out.
static void fan(int k, int step, int skip) {
  static const signed char ring[8][2] = {{0, 0}, {1, 0}, {2, 0}, {2, 1},
                                         {2, 2}, {1, 2}, {0, 2}, {0, 1}};
  V *mid = grid(k + step * (GRID + 1)), *edge[9];
  if (!mid)
    return;
  int m = 0;
  for (int i = 0; i < 8; i++)
    if (!(skip & (1 << i)))
      edge[m++] = grid(k + step * (ring[i][1] * GRID + ring[i][0]));
  edge[m] = edge[0];
  for (int i = 0; i < m; i++)
    if (edge[i] && edge[i + 1])
      tri(mid, edge[i], edge[i + 1], 1);
}
static void block(int n) {
  const short *r = blocks + 6 * n;
  float cx = r[2] / 16.0f, cz = r[4] / 16.0f;
  if (outside(cx, r[3] / 16.0f, cz, r[5] / 16.0f * 1.2f))
    return;
  int row = r[0], col = r[1], k = row * GRID + col;
  if (beyond(cx, cz, DETAIL)) {
    cell(grid(k), grid(k + 2), grid(k + 2 * GRID + 2), grid(k + 2 * GRID));
    return;
  }
  // Midpoints 1, 3, 5 and 7 lie on the sides shared with the block above
  // (z + 2), to the right (x + 2), below and to the left.
  fan(k, 1, (level(row - 2, col) > 0) << 1 | (level(row, col + 2) > 0) << 3 |
                (level(row + 2, col) > 0) << 5 | (level(row, col - 2) > 0) << 7);
}
static void valley(float px, float pz) {
  fox_x = px;
  fox_z = pz;
  frame_id++;
  for (int n = 0; n < GROUPS; n++) {
    const short *g = groups + 10 * n;
    float cx = g[2] / 16.0f, cz = g[4] / 16.0f;
    if (outside(cx, g[3] / 16.0f, cz, g[5] / 16.0f * 1.2f))
      continue;
    int row = g[0], col = g[1];
    if (!beyond(cx, cz, FAR)) {
      for (int i = 6; i < 10; i++)
        if (g[i] >= 0)
          block(g[i]);
      continue;
    }
    int skip = (level(row - 2, col) == 2 && level(row - 2, col + 2) == 2) << 1 |
               (level(row, col + 4) == 2 && level(row + 2, col + 4) == 2) << 3 |
               (level(row + 4, col) == 2 && level(row + 4, col + 2) == 2) << 5 |
               (level(row, col - 2) == 2 && level(row + 2, col - 2) == 2) << 7;
    int k = row * GRID + col;
    if (skip == 0xaa)
      cell(grid(k), grid(k + 4), grid(k + 4 * GRID + 4), grid(k + 4 * GRID));
    else
      fan(k, 2, skip);
  }
  for (int t = 0; t < TREES; t++) {
    V v[TREE_VERTS], foot[4];
    int ok[TREE_VERTS];
    const short *s = trees + 4 * t;
    float x = s[0] / 256.0f, z = s[1] / 256.0f, r = s[2] / 256.0f, y = s[3] / 256.0f,
          w = 0.15f * r;
    if (outside(x, y + 1.2f * r, z, 1.4f * r))
      continue;
    if (project(x - rx * w, y - 0.2f, z - rz * w, 0x341e18ffu, foot) &&
        project(x + rx * w, y - 0.2f, z + rz * w, 0x341e18ffu, foot + 1) &&
        project(x + rx * w, y + 0.6f * r, z + rz * w, 0x5a3127ffu, foot + 2) &&
        project(x - rx * w, y + 0.6f * r, z - rz * w, 0x5a3127ffu, foot + 3)) {
      tri(foot + 3, foot + 2, foot + 1, 0);
      tri(foot + 3, foot + 1, foot, 0);
    }
    // Distant trees leave out the upper ring: a point below, the wide ring
    // and the top, half the triangles.
    int simple = beyond(x, z, 11.0f);
    for (int i = 0; i < TREE_VERTS; i++)
      ok[i] = simple && i >= 7 && i < 13
                  ? 0
                  : project(tree_xyz[t][i][0], tree_xyz[t][i][1], tree_xyz[t][i][2],
                            tree_rgb[t][i], v + i);
    for (int i = 0; i < (simple ? 12 : TREE_TRIS); i++) {
      const unsigned char *k = simple ? tree_far[i] : tree_tri[i];
      if (ok[k[0]] && ok[k[1]] && ok[k[2]])
        tri(v + k[0], v + k[1], v + k[2], 1);
    }

  }
}
// An amber octahedron with a fixed shade per facet.
static void crystal(float x, float y, float z, float size, float spin) {
  static const unsigned top[4] = {0xffcd46ffu, 0xffe27affu, 0xf0a83affu, 0xffd760ffu},
                        low[4] = {0xd6701affu, 0xa75520ffu, 0xc0601cffu, 0x8a4418ffu};
  V ring[4], up, down;
  for (int i = 0; i < 4; i++)
    if (!project(x + size * sine(spin + 64 * i + 64), y + size,
                 z + size * sine(spin + 64 * i), 0xffb513ffu, ring + i))
      return;
  if (!project(x, y + 2.5f * size, z, 0xfffadcffu, &up) || !project(x, y, z, 0x783416ffu, &down))
    return;
  for (int i = 0; i < 4; i++) {
    V a = ring[i], b = ring[(i + 1) & 3];
    a.r = b.r = top[i] >> 24, a.g = b.g = (top[i] >> 16) & 255, a.b = b.b = (top[i] >> 8) & 255;
    tri(&a, &up, &b, 0);
    a.r = b.r = low[i] >> 24, a.g = b.g = (low[i] >> 16) & 255, a.b = b.b = (low[i] >> 8) & 255;
    tri(&b, &down, &a, 0);
  }
}
static void disc(float x, float y, float z, float radius, unsigned c, int dent) {
  V mid, rim[13];
  int ok[13];
  if (!project(x, dent ? y : y + 0.06f, z, c, &mid))
    return;
  for (int i = 0; i <= 12; i++) {
    float px = x + radius * sine(i * 256 / 12.0f + 64), pz = z + radius * sine(i * 256 / 12.0f);
    ok[i] = project(px, dent ? y : floor_at(px, pz) + 0.06f, pz, c, rim + i);
  }
  for (int i = 0; i < 12; i++)
    if (ok[i] && ok[i + 1] && !(dent && (i + dent) % 3 == 0))
      tri(&mid, rim + i, rim + i + 1, 0);
}
// RDP state. One-cycle modes without dithering. The blender passes the
// shaded colour for solid surfaces and mixes by shade alpha for blending.
static void sync(void) { rdp_cmd(0xE7000000u, 0); }
static void fill_mode(void) {
  sync();
  rdp_cmd(0xEF300000u, 0);
}
static void shade_mode(unsigned blender) {
  sync();
  rdp_cmd(0xEF000CF0u, blender);
  rdp_cmd(0xFCFFFFFFu, 0xFFFE793Cu);
}
// The fox is a texture rectangle at one depth, so the Z-buffer still clips
// him against trees and hillsides in front. Wading trims his feet.
static void fox_sprite(const unsigned short *pose, float x, float y, float z, int wet) {
  V feet, mid;
  if (!project(x, y, z, 0, &feet) ||
      !project(x - fx * 0.6f, y + 0.9f - fy * 0.6f, z - fz * 0.6f, 0, &mid))
    return;
  float s = FOCAL * 0.05f / depth_of(x, y, z);
  if (s < 0.05f)
    return;
  float left = feet.x - 12 * s, top = feet.y - 40 * s, right = left + 24 * s,
        bottom = top + (wet ? 34 : 40) * s, s0 = 0, t0 = 0;
  if (left < 0) {
    s0 = -left / s;
    left = 0;
  }
  if (top < 0) {
    t0 = -top / s;
    top = 0;
  }
  if (right > 320)
    right = 320;
  if (bottom > 240)
    bottom = 240;
  if (right <= left || bottom <= top || s0 >= 24 || t0 >= 40)
    return;
  sync();
  rdp_cmd(0xEF000CF0u, 0x0F0A4235u);  // prim depth, alpha compare
  rdp_cmd(0xFCFFFFFFu, 0xFFFCF279u);  // texel colour and alpha
  rdp_cmd(0xF9000000u, 0x00000080u);  // alpha threshold
  rdp_cmd(0xEE000000u, (unsigned)((int)mid.z & 0x7fff) << 16);
  rdp_cmd(0xFD100017u, (unsigned)pose & 0x1fffffffu);  // 24 texels, 16 bit
  rdp_cmd(0xF5100C00u, 0x07080200u);
  rdp_cmd(0xE6000000u, 0);
  rdp_cmd(0xF4000000u, 0x0705C09Cu);  // load 24 x 40
  sync();
  rdp_cmd(0xF5100C00u, 0x00080200u);
  rdp_cmd(0xF2000000u, 0x0005C09Cu);
  unsigned xh = (unsigned)(left * 4), yh = (unsigned)(top * 4), xl = (unsigned)(right * 4),
           yl = (unsigned)(bottom * 4), step = (unsigned)(1024.0f / s);
  rdp_cmd(0xE4000000u | (xl << 12) | yl, (xh << 12) | yh);
  rdp_cmd(((unsigned)(s0 * 32) << 16) | (unsigned)(t0 * 32), (step << 16) | step);
}
static const int bounce[] = {0, 1, 2, 2, 2, 1, 0, -1, -2, -2, -2, -1};
static void scene(int yaw, int pos, int from, int walk, int face, int lift,
                  int score, int time) {
  float ax, az, bx, bz;
  spot(from, &ax, &az);
  spot(pos, &bx, &bz);
  float x = bx + (ax - bx) * walk / 8, z = bz + (az - bz) * walk / 8, y = floor_at(x, z);
  int wet = height[walk > 4 ? from : pos] == 0;
  camera(yaw, x, y, z);
  rdp_begin();
  sync();
  rdp_cmd(0xFF100000u | 319, rdp_target());
  rdp_cmd(0xFE000000u, ZBUF);
  rdp_cmd(0xED000000u, (320 << 14) | (240 << 2));
  fill_mode();
  rdp_cmd(0xFF100000u | 319, ZBUF);
  rdp_cmd(0xF7000000u, 0xFFFCFFFCu);
  rdp_cmd(0xF6000000u | (319 << 14) | (239 << 2), 0);
  sync();
  rdp_cmd(0xFF100000u | 319, rdp_target());
  // Sky and far water in bands of the fill colour.
  float level = fx * fx + fz * fz;
  int hor = level > 0.0001f ? (int)(120.0f - FOCAL * (ux * fx + uz * fz) / level) : 0;
  hor = hor < 0 ? 0 : hor > 240 ? 240 : hor;
  for (int i = 0; i < 8; i++) {
    int y0 = hor * i / 8, y1 = hor * (i + 1) / 8;
    n64_rect(0, y0, 320, y1 - y0, RGB(70 + 116 * i / 7, 138 + 90 * i / 7, 206 + 30 * i / 7));
  }
  // The lake around the island, from haze at the horizon to deep water.
  for (int i = 0; i < 8; i++) {
    int y0 = hor + (240 - hor) * i / 8, y1 = hor + (240 - hor) * (i + 1) / 8;
    n64_rect(0, y0, 320, y1 - y0, RGB(150 - 110 * i / 7, 205 - 90 * i / 7, 226 - 50 * i / 7));
  }
  shade_mode(0x0F0A4230u);  // Z compare and update, colour passes through
  valley(x, z);
  for (int i = 1; i <= 7; i++) {
    float gx, gz;
    if (score & (1 << (i - 1)))
      continue;
    spot(gems[i], &gx, &gz);
    crystal(gx, floor_at(gx, gz) + 0.35f + bounce[(time + i * 3) % 12] * 0.04f, gz, 0.3f,
            time * 6.0f + i * 37);
  }
  if (score == 127)
    for (int i = 0; i < 7; i++) {
      float t = time * 3.0f + i * 256 / 7.0f;
      crystal(x + 1.1f * sine(t + 64), y + 1.9f + bounce[(i + time) % 12] * 0.05f,
              z + 1.1f * sine(t), 0.13f, time * 8.0f);
    }
  int action = lift ? 2 : walk > 0 && walk < 7;
  fox_sprite(poses[action * 8 + ((face - octant) & 7)], x,
             y + lift * 0.06f + (walk >= 3 && walk <= 5 ? 0.04f : 0) + 0.02f, z, wet && !lift);
  // Shadow and ripples blend over the ground: Z compare, no update.
  shade_mode(0x00504250u);
  if (wet && !lift) {
    disc(x, 0.03f, z, 0.5f + (time % 6) * 0.04f, 0xe6faffa0u, 1 + time % 3);
    disc(x, 0.03f, z, 0.3f, 0x1764a480u, 0);
  } else
    disc(x, y, z, 0.42f, 0x0a181470u, 0);
  // Seven crystals across the top of the screen, in fill spans.
  fill_mode();
  for (int i = 0; i < 7; i++) {
    int cx = 30 + i * 13, cy = 24, got = score & (1 << i);
    unsigned short edge = got ? RGB(255, 180, 19) : RGB(24, 79, 106),
                   inside = got ? RGB(255, 235, 105) : RGB(36, 132, 150);
    n64_tri2d(cx, cy - 6, cx + 5, cy, cx - 5, cy, edge);
    n64_tri2d(cx - 5, cy, cx + 5, cy, cx, cy + 6, edge);
    n64_tri2d(cx, cy - 4, cx + 3, cy, cx - 3, cy, inside);
  }
  rdp_run();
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
// count vertical blanks and show a finished frame every second blank.
extern volatile unsigned flip_to, vblanks, flipped_at;
#define VI_ORIGIN (*(volatile unsigned *)0xA4400004u)
#define VI_CURRENT (*(volatile unsigned *)0xA4400010u)
void rcp_irq(void) {
  unsigned pending = MI_INTR_BITS;
  if (pending & 4u) {
    AI[3] = 0;
    fill();
  }
  if (pending & 8u) {
    VI_CURRENT = 0;
    vblanks++;
    if (flip_to && vblanks - flipped_at >= 2) {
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
// Point the general exception vector at irq_entry and take only AI and
// VI interrupts. The vector is written uncached, then dropped from the caches.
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
  MI_MASK = 0x05A5;  // AI and VI on; SP, SI, PI and DP off
  fill();
  unsigned s;
  __asm__ volatile("mfc0 %0, $12" : "=r"(s));
  s = (s & ~0x0440FF06u) | 0x20000401u;  // no BEV, EXL, ERL or FR; IM2 and IE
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
// The CP0 counter runs at half the CPU clock, 46.875 MHz.
static unsigned count(void) {
  unsigned c;
  __asm__ volatile("mfc0 %0, $9" : "=r"(c));
  return c;
}
int main(void) {
  fpu();
  n64_init();
  trees_build();
  audio_start();
  int yaw = 0, pos = START, from = START, walk = 0, face = 0, score = 0, hop = 0,
      t = 0, fx = 0;
  const int delta[] = {32, 33, 1, -31, -32, -33, -1, 31};
  // Game logic runs in 30 Hz ticks measured by the CP0 counter (half the
  // 93.75 MHz clock), so play keeps its speed when drawing takes longer.
  unsigned last = count(), owed = 0, frames = 0;
  for (;;) {
    unsigned now = count(), k = n64_pad();
    owed += now - last;
    last = now;
    int ticks = owed / 1562500u;
    if (ticks > 4)
      ticks = 4;
    owed = owed > ticks * 1562500u ? owed - ticks * 1562500u : 0;
    for (int tick = 0; tick < ticks; tick++) {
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
        hop = 16;
      if (k & (PAD_B | PAD_R | PAD_L | PAD_Z))
        yaw = (yaw + ((k & (PAD_L | PAD_Z | PAD_LEFT)) ? 127 : 1)) & 127;
      else if (!walk && (k & 0x0f00)) {
        int d = (k & PAD_RIGHT)  ? ((k & PAD_UP)     ? 3
                                    : (k & PAD_DOWN) ? 1
                                                     : 2)
                : (k & PAD_LEFT) ? ((k & PAD_UP)     ? 5
                                    : (k & PAD_DOWN) ? 7
                                                     : 6)
                : (k & PAD_UP)   ? 4
                                 : 0;
        face = (d + ((yaw + 8) >> 4)) & 7;
        int next = pos + delta[face], s = height[next] - height[pos];
        if (height[next] != 255 && s <= (hop ? 39 : 14) && s >= -40) {
          from = pos;
          pos = next;
          walk = 8;
        }
      }
      if (walk)
        walk -= 2;
      for (int i = 0; i < 7; i++)
        if (!walk && pos == gems[i + 1] && !(score & (1 << i))) {
          score |= 1 << i;
          fx = 12;
        }
      irq(0);
      cue(fx, jumping);
      irq(1);
    }
    irq(0);
    fill();
    irq(1);
    scene(yaw, pos, from, walk, face, hop * (16 - hop) >> 2, score, t);
    rdp_present();
    STATE(0) = yaw;
    STATE(1) = score;
    STATE(2) = pos;
    STATE(3) = pos >> 8;
    STATE(4) = hop;
    STATE(5) = height[pos];
    STATE(7) = t;
    // Frames drawn and triangles in the last one, for frame rate tests.
    STATE(8) = ++frames;
    STATE(10) = drawn;
    STATE(11) = drawn >> 8;
    drawn = 0;
  }
}
