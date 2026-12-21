// Extract one complete orbit from each recorded romdev playthrough.
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import systems from "../systems.json" with { type: "json" };

// First settled view in the opening turn, preview dimensions, palette size.
const previews = {
  atari5200: [30, 320, 240, 48],
  gametank: [31, 128, 128, 96],
  gg: [68, 160, 144, 48],
  gba: [28, 240, 160, 128],
  msx: [30, 256, 192, 64],
  msx2: [28, 256, 192, 64],
  mac: [30, 640, 480, 4],
  maccolor: [34, 640, 480, 128],
  lynx: [32, 160, 102, 48],
  sms: [68, 256, 192, 64],
  gb: [32, 160, 144, 4],
  amiga: [33, 320, 256, 48],
  nes: [28, 256, 224, 96],
  snes: [28, 256, 224, 96],
  genesis: [29, 256, 192, 48],
  gbc: [28, 160, 144, 32],
  atari2600: [62, 240, 180, 64],
  atari7800: [24, 256, 192, 64],
  c64: [27, 256, 192, 96],
  pce: [27, 256, 224, 48],
};

mkdirSync("previews/v2", { recursive: true });
for (const [id, [first, w, h, colors]] of Object.entries(previews)) {
  if (process.argv.length > 2 && !process.argv.slice(2).includes(id)) continue;
  const { views, framesPerView, fullTurnSeconds } = systems[id];
  // The Amiga blitter finishes at slightly variable intervals.
  const select =
    id === "amiga"
      ? [
          0, 9, 18, 27, 35, 43, 51, 59, 68, 77, 86, 95, 104, 113, 122, 131, 140,
          149, 158, 167, 176, 185, 194, 203, 212, 221, 230, 239, 248, 256, 265,
          274,
        ]
          .map((n) => "eq(n," + n + ")")
          .join("+")
      : "not(mod(n," + framesPerView + "))";
  // NES continues through the pause, three aerial views and return in river.js.
  const filters = [
    "trim=start_frame=" +
      first +
      ":end_frame=" +
      (first + views * framesPerView + (id === "nes" ? 184 : 0)),
    "select='" + select + "'",
    "settb=1/100,setpts=round(N*" + (100 * fullTurnSeconds) / views + ")",
    ...(id === "c64" ? ["crop=960:600:96:105:exact=1"] : []),
    ...(id === "msx" || id === "msx2" ? ["crop=768:576:24:72"] : []),
    "scale=" + w + ":" + h + ":flags=area,setsar=1",
    "split[a][b];[a]palettegen=max_colors=" +
      colors +
      ":reserve_transparent=0[p];[b][p]paletteuse=dither=none",
  ];
  execFileSync(
    "ffmpeg",
    [
      "-loglevel",
      "error",
      "-filter_complex_threads",
      "2",
      "-i",
      "downloads/Ridge-" + id + ".mp4",
      "-filter_complex",
      filters.join(","),
      "-an",
      "-fps_mode",
      "passthrough",
      "-enc_time_base",
      "1/100",
      "-loop",
      "0",
      "-final_delay",
      String(
        Math.round(100 * fullTurnSeconds) -
          Math.round((100 * fullTurnSeconds * (views - 1)) / views),
      ),
      "-y",
      id === "nes" ? "previews/v2/nes-orbit-aerial.gif" : "previews/v2/" + id + ".gif",
    ],
    { stdio: "inherit" },
  );
}
