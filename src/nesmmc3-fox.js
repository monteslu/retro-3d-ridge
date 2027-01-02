// Pack the fox for MMC3: three poses, 16 sizes and five directions. Repeated
// and mirrored tiles are stored once, then grouped into 1 KiB sprite banks.
import { art } from "./art.js";

const BANK = 64; // tiles in 1 KiB
const SHARED = 36; // free tiles in the bank that is always visible
const key = (tile) => tile.toString("hex");

function mirror(tile) {
  const out = Buffer.alloc(16);
  for (let i = 0; i < 16; i++)
    for (let bit = 0; bit < 8; bit++) out[i] |= ((tile[i] >> bit) & 1) << (7 - bit);
  return out;
}

export function packFox() {
  const chr = Buffer.alloc(524288);
  art(chr);
  const ids = new Map(),
    tiles = [],
    frames = [];
  for (let f = 0; f < 240; f++) {
    // Diagonal directions are not drawn in this version.
    if ((f % 5) % 2) {
      frames.push([]);
      continue;
    }
    const base = (1 + (f >> 2)) * 64 + 15 * (f % 4),
      frame = [];
    for (let t = 0; t < 15; t++) {
      const tile = chr.subarray((base + t) * 16, (base + t) * 16 + 16);
      if (!tile.some(Boolean)) frame.push(null);
      else if (ids.has(key(tile))) frame.push([ids.get(key(tile)), 0]);
      else if (ids.has(key(mirror(tile)))) frame.push([ids.get(key(mirror(tile))), 1]);
      else {
        ids.set(key(tile), tiles.length);
        frame.push([tiles.length, 0]);
        tiles.push(Buffer.from(tile));
      }
    }
    frames.push(frame);
  }
  const used = (frame) => [...new Set(frame.filter(Boolean).map((t) => t[0]))];
  const uses = tiles.map(() => 0);
  for (const frame of frames) for (const t of used(frame)) uses[t]++;
  const common = uses
    .map((count, i) => [count, i])
    .sort((a, b) => b[0] - a[0])
    .slice(0, SHARED)
    .map((x) => x[1]);
  const shared = new Set(common);
  const need = frames.map((frame) => used(frame).filter((t) => !shared.has(t)));
  // A frame can reach three banks. Try 60 repeatable random orders and keep
  // the arrangement that needs the fewest banks.
  let best;
  for (let run = 0; run < 60; run++) {
    const result = arrange(need, run);
    if (!best || result.banks.length < best.banks.length) best = result;
  }
  return { chr, tiles, frames, common, ...best };
}

function arrange(need, run) {
  let seed = run * 7919 + 1;
  const random = () =>
    (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const banks = [],
    sel = [],
    left = new Set(need.keys());
  while (left.size) {
    // Place the frame that adds the fewest new tiles to the existing banks.
    let pick,
      plan,
      cost = 1e9;
    for (const f of left) {
      const rest = new Set(need[f]),
        chosen = [];
      while (chosen.length < 3 && rest.size) {
        let most = 0,
          at = -1;
        banks.forEach((bank, i) => {
          if (chosen.includes(i)) return;
          let hits = 0;
          for (const t of rest) if (bank.has(t)) hits++;
          if (hits > most) ((most = hits), (at = i));
        });
        if (at < 0) break;
        chosen.push(at);
        for (const t of banks[at]) rest.delete(t);
      }
      let room = chosen.reduce((sum, i) => sum + BANK - banks[i].size, 0);
      while (room < rest.size && chosen.length < 3) {
        let most = 0,
          at = -1;
        banks.forEach((bank, i) => {
          if (!chosen.includes(i) && BANK - bank.size > most)
            ((most = BANK - bank.size), (at = i));
        });
        if (at < 0) break;
        chosen.push(at);
        room += most;
      }
      const score =
        (room < rest.size ? 1000 : 0) +
        rest.size -
        need[f].length * 0.3 +
        random() * (run ? 2 : 0);
      if (score < cost) ((cost = score), (pick = f), (plan = { chosen, rest, room }));
    }
    let { chosen, rest, room } = plan;
    if (room < rest.size) {
      if (chosen.length === 3) {
        chosen = chosen.slice(0, 2);
        rest = new Set(need[pick].filter((t) => !chosen.some((i) => banks[i].has(t))));
      }
      banks.push(new Set());
      chosen = [...chosen, banks.length - 1];
    }
    for (const t of rest) {
      const bank = chosen.find((i) => banks[i].size < BANK);
      if (bank === undefined) throw Error("The fox does not fit its sprite banks");
      banks[bank].add(t);
    }
    sel[pick] = chosen;
    left.delete(pick);
  }
  return { banks, sel };
}
