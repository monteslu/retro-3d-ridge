# Ridge

**One fox, seven amber crystals, eleven systems.** Cross the river, climb the hills and rotate the camera to find the crystals hidden by the orchard. Each version runs its own game code and sound on the target system.

Ridge began with [Benj Edwards’ BX3D demo for the NES](https://www.bxfoundry.com/bx3d/). Seeing Benj rotate a 3D landscape on the NES inspired us to try the technique across eleven retro systems.

[Original eight cartridges](https://github.com/monteslu/retro-3d-ridge/releases/latest/download/Ridge-ROMs.zip) · [Gameplay recordings](https://github.com/monteslu/retro-3d-ridge/releases/latest) · [How the camera works](#how-the-camera-works) · [Quick start](#build-with-romdev) · [romdev.org](https://romdev.org/) · [Join the romdev Discord](https://discord.gg/y7fBeNWBrX)

## Sega Master System

[![Ridge on Master System](screenshots/sms/start.png)](screenshots/sms/) [![Quarter turn](screenshots/sms/orbit.png)](screenshots/sms/) [![Crossing the river](screenshots/sms/water.png)](screenshots/sms/)

[Download the SMS cartridge](downloads/Ridge-sms.sms?raw=1) · [Watch the seven-crystal run with sound](downloads/Ridge-sms.mp4?raw=1) · [Controls and cartridge layout](#master-system)

## Original Game Boy and Amiga 500

| Game Boy · 64 views | Amiga 500 · 32 views |
|:--:|:--:|
| [<img src="screenshots/gb/start.png" width="320" alt="Four-shade Game Boy valley">](screenshots/gb/) | [<img src="screenshots/amiga/start.png" width="360" height="287" alt="The fox on the Amiga hillside">](screenshots/amiga/) |
| [Download Game Boy ROM](downloads/Ridge-gb.gb?raw=1) · [Watch with sound](downloads/Ridge-gb.mp4?raw=1) | [Download Amiga disk](downloads/Ridge-amiga.adf?raw=1) · [Watch with sound](downloads/Ridge-amiga.mp4?raw=1) |

Both ports completed all seven pickups in romdev. Choose a screenshot to see the jump, quarter turn, river crossing and finish. These two builds use the source checkout below with romdevtools 0.170.0. The built-in Ridge generator in that release covers the original eight systems.

## Original eight systems

| NES | Super NES | Genesis | Game Boy Color |
|:--:|:--:|:--:|:--:|
| [![NES gameplay](screenshots/nes/start.png)](screenshots/nes/) | [![Super NES fox jumping above the river](screenshots/snes/jump.png)](screenshots/snes/) | [![Genesis fox on the ridge after collecting all seven crystals](screenshots/genesis/orbit.png)](screenshots/genesis/) | [![Game Boy Color gameplay](screenshots/gbc/start.png)](screenshots/gbc/) |

| Atari 2600 | Atari 7800 | Commodore 64 | PC Engine |
|:--:|:--:|:--:|:--:|
| [![Atari 2600 gameplay](screenshots/atari2600/start.png)](screenshots/atari2600/) | [![Atari 7800 gameplay](screenshots/atari7800/start.png)](screenshots/atari7800/) | [![Commodore 64 gameplay](screenshots/c64/start.png)](screenshots/c64/) | [![PC Engine gameplay](screenshots/pce/start.png)](screenshots/pce/) |

Select a platform screenshot above to see jumping, wading and the completed collection. These are emulator captures from the same valley. Physical consoles and flash cartridges have not been tested.

## [Ridge 1.0.2 · River Walk](https://github.com/monteslu/retro-3d-ridge/releases/tag/v1.0.2)

Follow the bend in the river as the camera turns. On Super NES, six palettes now match the grass along the bank to the surrounding hillside, reducing the square patches at the water’s edge.

| Super NES · Wading | Super NES · Quarter turn | Genesis · Crossing the ridge |
|:--:|:--:|:--:|
| [![The fox wades across a river bend](screenshots/snes/water.png)](screenshots/snes/water.png) | [![The same crossing after a quarter turn](screenshots/snes/orbit.png)](screenshots/snes/orbit.png) | [![The fox jumps beside the river on Genesis](screenshots/genesis/jump.png)](screenshots/genesis/jump.png) |

Hear *River Walk* on both sound chips. The [Super NES recording (43 seconds)](https://github.com/monteslu/retro-3d-ridge/releases/download/v1.0.2/Ridge-snes.mp4) features softer pickup chimes and a steady beat through camera turns. The [Genesis recording (32 seconds)](https://github.com/monteslu/retro-3d-ridge/releases/download/v1.0.2/Ridge-genesis.mp4) uses six channels of YM2612 FM synthesis.

## Build with romdev

[romdev](https://romdev.org/) includes the compilers, assemblers and emulators. With Node.js 24 or newer, start the server from any directory.

```sh
npx romdevtools
```

Leave it running and paste this into your coding agent. You can generate Ridge without cloning this repository.

> Follow https://romdev.org/llms.txt to connect to my running romdev server. Generate Ridge for NES in a new folder, play it, rotate the camera and show me a screenshot. Tell me where you saved the ROM.

[Agent setup](https://romdev.org/llms.txt) · [Supported systems](https://romdev.org/systems.html) · [How romdev turns 3D landscapes into tiles](https://romdev.org/features.html#scene3d)

<details>
<summary>See the tool calls for generating Ridge</summary>

Ridge requires romdevtools 0.168.0 or newer. Use a fresh absolute output directory on the machine running romdev.

```js
const game = await encodeArt({
  stage: "scene3d", sceneMode: "ridge", intent: "homebrew",
  platform: "nes", outputDir: "/tmp/my-first-ridge"
})
await loadMedia(game.loadMedia)
await frame({op: "stepAndShot", frames: 150, inline: true})
await input({op: "sequence", steps: [
  {frames: 60, input: {ports: [{b: true}]}},
  {frames: 8, input: {ports: [{}]}}
]})
await frame({op: "screenshot", inline: true})
```

These are tool calls in agent pseudocode. Read `game.controls` before trying a different target. Change the generated native source and call `build(game.build)` to assemble it again. Load the returned `outputPath` to play your edit. For terrain changes, modify `.ridge/orchard.js` in the exported directory and run `node .ridge/bake.js ../new-valley` there. This writes another project using the templates in `.ridge`. Use a fresh destination so you can compare your changes.

</details>

### Rebuild from this repository

After cloning this repository, run these commands in its root directory to build the NES and SNES versions and test all eleven systems.

```sh
npm install
npm run build -- nes
npm run build -- snes
npm run build -- gb
npm run build -- sms
npm run build -- amiga
npm test
```

The NES command writes `build/Ridge-nes.nes` and an editable project in `build/nes/`. Use any target ID in the table below. Run `npm run build` without a target to build all eleven. The next build regenerates the contents of `build/`, so keep edits in `src/`.

To run from a romdev source checkout instead, install its workspace dependencies and point `ROMDEVTOOLS_DIR` at the absolute path to its `packages/romdevtools` directory. The runner uses the tool registry in process, one emulator at a time. To use a running local romdev server with the same filesystem, set `ROMDEV_URL=http://127.0.0.1:7331` for the build and playback commands.

## How the camera works

1. [The orchard](src/orchard.js) samples a height field, a winding river and tree canopies. A depth buffer records which surface is closest from each camera angle. Try changing the bends in `river(z)` and rebuilding one system.
2. [The projection tables](src/world.js) place each walkable cell of the 32 × 32 grid on screen. Depth samples mark the parts of the fox hidden by the hillside or a tree. The [fox model](src/art.js) supplies directional poses for several platforms.
3. Each generator converts the views to the target’s palettes, tile patterns or playfield data. The cartridge stores those views and projections. During play it selects a camera angle, follows the player, checks slopes and pickups and draws the visible parts of the fox. The waterline covers his feet until he jumps.
4. On SNES and Genesis, the [shoreline filter](src/shore.js) measures how much of each pixel is underwater before reducing the scene to 16-color tiles. Two blue-green shades soften the riverbanks. Reflections use valley coordinates so they rotate with the water.
5. Finite angles and coarse masks have visible tradeoffs. Steep banks can show steps, and a tree edge can hide several pixels at once. The table gives measured emulator timing while holding the turn control.

| Target and generator | Video hardware or cartridge | Views | Frames/view | Full turn | Frames/step |
|---|---|---:|---:|---:|---:|
| [`nes`](src/nes.js) | MMC5 | 60 | 4 | 3.99 s | 8 |
| [`snes`](src/snes.js) | Super FX | 60 | 3 | 3.00 s | 16 |
| [`genesis`](src/genesis.js) | 68000 + VDP | 64 | 5 | 5.34 s | 8 |
| [`sms`](src/sms.js) | Sega mapper, Mode 4 VDP | 64 | 6 | 6.41 s | 8 |
| [`gb`](src/gb.js) | MBC5, DMG tilemaps | 64 | 5 | 5.36 s | 8 |
| [`amiga`](src/amiga.js) | PAL A500, Copper and blitter | 32 | 8–9 | 5.66 s | 16 |
| [`gbc`](src/gbc.js) | MBC5 | 64 | 4 | 4.29 s | 8 |
| [`atari2600`](src/atari2600.js) | 3F + TIA | 16 | 15 | 4.01 s | 16 |
| [`atari7800`](src/atari7800.js) | SOUPER | 30 | 8 | 4.00 s | 16 |
| [`c64`](src/c64.js) | EasyFlash | 60 | 3 | 3.59 s | 8 |
| [`pce`](src/pce.js) | HuCard | 60 | 3 | 3.01 s | 8 |

## Controls and implementation

### Master System

Walk with the D-pad, jump with Button 1 and hold Button 2 to turn. Hold Left with Button 2 to reverse the orbit. Press both buttons together to restart. In romdev the two buttons map to RetroPad B and A respectively.

The [generator](src/sms.js) stores a 768 × 512 landscape for each angle in its own 16 KiB Sega mapper bank. The [Z80 game](src/sms.c) follows the fox through a 256 × 192 viewport. As the camera scrolls, the VDP wraps the tilemap and the Z80 replaces the incoming rows and columns. An eight-pixel left border hides partially fetched tiles. It keeps 256 terrain patterns in VRAM and reuses them with horizontal and vertical flips. Each turn loads 48 angle-specific tiles and a second tilemap over six vertical blanks. The VDP then switches maps. Separate depth masks for the two halves of the fox let trees cover him as he moves. The PSG plays music, jump sounds and crystal chimes.

Run `node scripts/build.js sms --verify` to build the 2 MiB cartridge and check all seven pickups. Run `node scripts/play.js sms` to test both orbits, scrolling, jumping, cover, water and restart. Add `--video` to record the route. Use this repository's build script to include the view banks after romdev compiles the fixed game code. Tested in Genesis Plus GX through romdev. Physical hardware is untested.

### Original Game Boy

D-pad moves, A jumps, B turns, Select reverses and Start resets. MBC5 selects the view bank. The SM83 keeps 128 shared four-shade patterns and streams 112 angle-specific patterns to the inactive addressing window. Each of four vertical blanks carries 192 map bytes. During horizontal blanks, four bytes at a time replace the hidden tile patterns. The display switches both together on frame five. [Handheld code](src/gbc.asm)

### Amiga 500

Use the second joystick port (RetroPad 0). Move with the stick, tap fire to jump, hold fire with left or right to orbit and use fire with down to reset. Allow 1,600 PAL frames from cold boot in PUAE. The 68000 expands ten-bit indices into 1,024 planar tile patterns, the blitter copies a scrolling viewport and the Copper swaps display pages. Paula plays the melody and effects. [Game code](src/amiga.c) · [Tile expansion](src/amiga.s)

After building, run `node scripts/play.js gb` or `node scripts/play.js amiga` to test the full turn and every move on the pickup route and refresh the screenshots. Add `--video` for the shorter gameplay recording. The downloadable Amiga video uses 5:4 display metadata for the emulator’s wide pixels.

### NES

D-pad moves, A jumps, B turns, Left+B reverses, Start resets.

MMC5 extended attributes let each background cell choose a palette and pattern bank. The camera streams a window across a 768 × 512 map. [Native code](src/nes-main.s) · [Gameplay with sound](https://github.com/monteslu/retro-3d-ridge/releases/latest/download/Ridge-nes.mp4)

### Super NES

D-pad moves, A jumps, B or R turns, L reverses, Start resets.

The Super FX chip interpolates the fox’s position. DMA fills an inactive tilemap, then swaps in 128 high-detail tiles to preserve edges. Six shoreline palettes follow the light on the grass. The [SPC700 score](src/snes-music.js) runs independently of the camera, with a separate voice for pickups. [Native code](src/snes.asm) · [Gameplay with sound](https://github.com/monteslu/retro-3d-ridge/releases/latest/download/Ridge-snes.mp4)

### Genesis

D-pad walk, A/C rotate, B jump, Start restart. RetroPad y/b/a correspond to A/B/C. Collect seven gems.

The VDP fills a second set of patterns and latches scrolling and the map together. Four palettes separate foliage, water, banks and characters. The YM2612 plays a six-channel FM arrangement of River Walk. [Native code](src/genesis.c) · [Gameplay with sound](https://github.com/monteslu/retro-3d-ridge/releases/latest/download/Ridge-genesis.mp4)

### Game Boy Color

D-pad walk, A jump, B/Select rotate, Start restart. Collect seven gems.

MBC5 selects the view. Transfers fill alternate VRAM banks and tilemaps. The fox uses hand-drawn 16 × 24 poses. [Native code](src/gbc.asm) · [Gameplay with sound](https://github.com/monteslu/retro-3d-ridge/releases/latest/download/Ridge-gbc.mp4)

### Atari 2600

Joystick moves, Fire jumps, Fire + Left/Right turns, Reset restarts. Only the nearest remaining crystal is shown.

A 3F cartridge feeds a scanline-timed playfield. The camera follows vertically. One player sprite draws the fox and the second marks the nearest remaining crystal. Select 3F manually if your emulator does not recognize the 88 KiB image. [Native code](src/atari2600.asm) · [Gameplay with sound](https://github.com/monteslu/retro-3d-ridge/releases/latest/download/Ridge-atari2600.mp4)

### Atari 7800

D-pad moves, A jumps, B turns, Left+B reverses, A+B resets.

MARIA reads alternating display lists from cartridge RAM. The game uses 512 RAM tiles and another 256 patterns in fixed ROM. Use an emulator with SOUPER support. [Native code](src/atari7800.s) · [Gameplay with sound](https://github.com/monteslu/retro-3d-ridge/releases/latest/download/Ridge-atari7800.mp4)

### Commodore 64

Joystick port 2 moves, Fire (B) jumps, Fire + Down rotates, add Left to reverse. After seven crystals, Fire + Up resets.

The 6510 switches ROM banks and updates two VIC-II screen pages. A shared 256-character set draws the hills. Use joystick port 2. [Native code](src/c64.s) · [Gameplay with sound](https://github.com/monteslu/retro-3d-ridge/releases/latest/download/Ridge-c64.mp4)

### PC Engine

D-pad moves, I (A) jumps, II (B) rotates, Left + II reverses rotation. Run resets. Collect seven crystals.

The HuC6280 maps view data from the HuCard and transfers a new tilemap to the inactive part of video memory. [Native code](src/pce.s) · [Gameplay with sound](https://github.com/monteslu/retro-3d-ridge/releases/latest/download/Ridge-pce.mp4)

See [the shared 6502 logic](src/c64-pce.s) for C64 and PC Engine. On NES, [scrolling](src/nes-scroll.s) and [character drawing](src/nes-actors.s) are separate modules.

## Check a build

`npm test` rebuilds every target and compares SHA-256 hashes with [systems.json](systems.json). It plays a 107-step route with controller input, verifies all seven pickups in RAM or the Genesis sprite table and saves a finish screenshot per system. To check just one original cartridge, run `node scripts/build.js nes --verify`. A deliberate edit will change the reference hash.

## License

Ridge’s original source code and game assets are available under the [MIT license](LICENSE).
