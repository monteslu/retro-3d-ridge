// Match the intended display shape of non-square console pixels. Use the
// native romdev captures as input and leave their audio and timing intact.
import { execFileSync } from "node:child_process";
import { readdirSync, renameSync } from "node:fs";
import { join } from "node:path";

export function display(id, dir, video) {
  if (!["atari2600", "amiga", "gb", "n64"].includes(id)) return;
  const filters = {
    atari2600: "scale=" + (video ? "960:720" : "320:240") + ":flags=neighbor,setsar=1",
    amiga: "crop=640:200:40:18,scale=" + (video ? "960:720" : "320:240") + ":flags=neighbor,setsar=1",
    n64: "scale=" + (video ? "960:720" : "320:240") + ":flags=neighbor,setsar=1",
    gb: "format=rgb24,lutrgb=r=16+140*val/255:g=46+142*val/255:b=31+34*val/255,format=" +
      (video ? "yuv420p" : "rgb24"),
  };
  const stem = "build/Ridge-" + id;
  const input = video ? [stem + (id === "atari2600" ? "-native" : "") + ".mp4"]
    : readdirSync(dir).filter(f => f.endsWith(".png")).map(f => join(dir, f));
  for (const file of input) {
    const tmp = stem + (video ? "-display.mp4" : "-display.png");
    execFileSync("ffmpeg", ["-v", "error", "-y", "-threads", "2", "-i", file,
      "-vf", filters[id], "-threads", "2", ...(video ?
        ["-c:v", "libx264", "-crf", "15", "-preset", "veryfast", "-c:a", "copy", "-movflags", "+faststart"] : []), tmp]);
    renameSync(tmp, video ? stem + ".mp4" : file);
  }
}
