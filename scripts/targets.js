// Both MSX generations use blueMSX. Select the BIOS explicitly so a
// V9938 feature cannot silently slip into a test of the TMS9918 build.
export function target(id) {
  if (id === "gametank") return { platform: id, boot: 200 };
  // The N64 build uses romdev's console helper, not its HLE renderer.
  // Play it on the accurate renderers, which run the cartridge's own RSP code.
  if (id === "n64")
    return {
      platform: "n64",
      boot: 150,
      build: { options: ["-DROMDEV_N64_LLE"] },
      load: {
        coreOptions: {
          "parallel-n64-gfxplugin": "angrylion",
          "parallel-n64-rspplugin": "cxd4",
        },
      },
    };
  if (id === "msx" || id === "msx2") {
    const model = id === "msx" ? "MSX" : "MSX2";
    return {
      platform: "msx",
      boot: 300,
      build: { crt0: ".module empty\n" },
      load: { coreOptions: { bluemsx_msxtype: model + " - C-BIOS" } },
    };
  }
  return {
    platform: id === "maccolor" ? "mac" : id,
    boot: id === "amiga" ? 1600 : id === "c64" ? 250 : 150,
  };
}
export const scoreOffset = {
  atari5200: 67,
  gametank: 0x21,
  sms: 257,
  gg: 257,
  gba: 0x3f001,
  n64: 0x380001,
  nes: 4,
  snes: 12,
  gbc: 19,
  gb: 19,
  amiga: 0x30003,
  atari7800: 150,
  lynx: 129,
  atari2600: 6,
  c64: 67,
  pce: 67,
  msx: 0xc001,
  msx2: 1,
  mac: 0x20009,
  maccolor: 0x20009,
};
