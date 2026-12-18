# Ridge

**One fox, seven amber crystals, seventeen systems.** Cross the river, climb the hills and rotate the camera to find the crystals hidden by the orchard. Each version runs its own game code and sound on the target system.

Ridge began with [Benj Edwards’ BX3D demo for the NES](https://www.bxfoundry.com/bx3d/). Seeing Benj rotate a 3D landscape on the NES inspired us to try the technique across seventeen retro systems.

[Watch the 10-system reel](downloads/Every-console-is-a-3D-console.mp4?raw=1) · [All games and videos](downloads/) · [GIFs](previews/) · [Screenshots](screenshots/) · [How the camera works](#how-the-camera-works) · [Quick start](#build-with-romdev) · [romdev.org](https://romdev.org/) · [Join the romdev Discord](https://discord.gg/y7fBeNWBrX)

## Five new ports

[Watch all five in 31 seconds](downloads/Ridge-five-ports.mp4?raw=1). Select a rotating preview to see its screenshots. Each gameplay recording includes a complete seven-crystal run.

| Game Gear | Game Boy Advance |
|:--:|:--:|
| [<img src="previews/gg.gif" width="320" alt="A full Game Gear turn">](screenshots/gg/) | [<img src="previews/gba.gif" width="360" alt="Game Boy Advance river valley">](screenshots/gba/) |
| [ROM](downloads/Ridge-gg.gg?raw=1) · [Video](downloads/Ridge-gg.mp4?raw=1) | [ROM](downloads/Ridge-gba.gba?raw=1) · [Video](downloads/Ridge-gba.mp4?raw=1) |

| MSX1 · TMS9918 | MSX2 · V9938 |
|:--:|:--:|
| [![MSX1 orbit](previews/msx.gif)](screenshots/msx/) | [![MSX2 orbit](previews/msx2.gif)](screenshots/msx2/) |
| [ROM](downloads/Ridge-msx.rom?raw=1) · [Video](downloads/Ridge-msx.mp4?raw=1) | [ROM](downloads/Ridge-msx2.rom?raw=1) · [Video](downloads/Ridge-msx2.mp4?raw=1) |

[<img src="previews/mac.gif" width="640" alt="Monochrome Macintosh II preview">](screenshots/mac/)

[Macintosh II preview](downloads/Ridge-mac.bin?raw=1) · [Video](downloads/Ridge-mac.mp4?raw=1) · [Setup](#macintosh-ii-preview)

The MacBinary file requires romdev’s Mini vMac preview. It loads directly into the emulator and plays a chime at each pickup. Finder and physical Macs are untested.

## Atari Lynx

[<img src="previews/lynx.gif" width="480" alt="A four-second camera turn around the fox on Atari Lynx">](screenshots/lynx/)

[Download the Lynx cartridge](downloads/Ridge-lynx.lnx?raw=1) · [Watch the full run with sound](downloads/Ridge-lynx.mp4?raw=1) · [Screenshots](screenshots/lynx/)

Walk with the D-pad, jump with **A** and hold **B** to turn. Hold **Left + B** to reverse and **A + B** to restart. Collect all seven crystals to see them circle the fox.

For the Lynx version, use this checkout and run `npm run build -- lynx --verify` after installing dependencies. The cartridge is written to `build/Ridge-lynx.lnx`.

## Sega Master System

[<img src="previews/sms.gif" width="512" alt="A full camera turn on Sega Master System">](screenshots/sms/)

[Download the SMS cartridge](downloads/Ridge-sms.sms?raw=1) · [Watch the seven-crystal run with sound](downloads/Ridge-sms.mp4?raw=1) · [Controls and cartridge layout](#master-system)

## Original Game Boy and Amiga 500

| Game Boy · 64 views | Amiga 500 · 32 views |
|:--:|:--:|
| [<img src="previews/gb.gif" width="320" alt="Four-shade Game Boy valley">](screenshots/gb/) | [<img src="previews/amiga.gif" width="360" alt="The fox on the Amiga hillside">](screenshots/amiga/) |
| [Download Game Boy ROM](downloads/Ridge-gb.gb?raw=1) · [Watch with sound](downloads/Ridge-gb.mp4?raw=1) | [Download Amiga disk](downloads/Ridge-amiga.adf?raw=1) · [Watch with sound](downloads/Ridge-amiga.mp4?raw=1) |

Both ports completed all seven pickups in romdev. Select a GIF to see the jump, quarter turn, river crossing and finish. These two builds use the source checkout below with romdevtools 0.170.0. The built-in Ridge generator in that release covers the original eight systems.

## Original eight systems

| NES | Super NES | Genesis | Game Boy Color |
|:--:|:--:|:--:|:--:|
| [![A full camera turn on NES](previews/nes.gif)](screenshots/nes/) | [![A full camera turn on Super NES](previews/snes.gif)](screenshots/snes/) | [![A full camera turn on Genesis](previews/genesis.gif)](screenshots/genesis/) | [![A full camera turn on Game Boy Color](previews/gbc.gif)](screenshots/gbc/) |

| Atari 2600 | Atari 7800 | Commodore 64 | PC Engine |
|:--:|:--:|:--:|:--:|
| [![A full camera turn on Atari 2600](previews/atari2600.gif)](screenshots/atari2600/) | [![A full camera turn on Atari 7800](previews/atari7800.gif)](screenshots/atari7800/) | [![A full camera turn on Commodore 64](previews/c64.gif)](screenshots/c64/) | [![A full camera turn on PC Engine](previews/pce.gif)](screenshots/pce/) |

Select a GIF above to see jumping, wading and the completed collection. These are emulator captures from the same valley. Physical consoles and flash cartridges have not been tested.

## Smoother riverbanks

These builds bring the Master System shoreline work to four more consoles. Each recording shows a full turn on land and another in the river, followed by the rest of the seven-crystal route.

| System | Cartridge | Gameplay with sound | Camera updates per second |
| --- | --- | --- | ---: |
| NES | [ROM](downloads/Ridge-nes.nes?raw=1) | [Video](downloads/Ridge-nes.mp4?raw=1) | ~15 |
| Genesis | [ROM](downloads/Ridge-genesis.bin?raw=1) | [Video](downloads/Ridge-genesis.mp4?raw=1) | ~12 |
| Super NES | [ROM](downloads/Ridge-snes.sfc?raw=1) | [Video](downloads/Ridge-snes.mp4?raw=1) | ~20 |
| Game Boy Color | [ROM](downloads/Ridge-gbc.gbc?raw=1) | [Video](downloads/Ridge-gbc.mp4?raw=1) | ~15 |

After building, run `node scripts/play.js nes` to refresh screenshots or `node scripts/play.js nes --video` to record the route in `build/`. The same commands work with any platform ID in [systems.json](systems.json).

To regenerate the looping previews, run `node scripts/previews.js` with FFmpeg on your path. The script uses the opening camera turn from each MP4 in `downloads/`.

## River Walk

Follow the bend in the river as the camera turns. On Super NES, six palettes now match the grass along the bank to the surrounding hillside, reducing the square patches at the water’s edge.

| Super NES · Wading | Super NES · Quarter turn | Genesis · Crossing the ridge |
|:--:|:--:|:--:|
| [![The fox wades across a river bend](screenshots/snes/water.png)](screenshots/snes/water.png) | [![The same crossing after a quarter turn](screenshots/snes/orbit.png)](screenshots/snes/orbit.png) | [![The fox jumps beside the river on Genesis](screenshots/genesis/jump.png)](screenshots/genesis/jump.png) |

Hear *River Walk* on both sound chips. The [Super NES recording](downloads/Ridge-snes.mp4?raw=1) features softer pickup chimes and a steady beat through camera turns. The [Genesis recording](downloads/Ridge-genesis.mp4?raw=1) uses six channels of YM2612 FM synthesis.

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

From the repository root, install the dependencies and build individual targets. The test suite verifies cartridge hashes and collects all seven crystals. It skips the optional [Mac preview](#macintosh-ii-preview) unless a plugin catalog or `RIDGE_MAC=1` is set.

```sh
npm install
npm run build -- nes
npm run build -- snes
npm run build -- gb
npm run build -- gg
npm run build -- gba
npm run build -- msx
npm run build -- msx2
npm run build -- sms
npm run build -- lynx
npm run build -- amiga
npm test
```

The NES command writes `build/Ridge-nes.nes` and an editable project in `build/nes/`. Use any target ID in the table below. Run `npm run build` without a target to build the same set as the test suite. The next build regenerates the contents of `build/`, so keep edits in `src/`.

To run from a romdev source checkout instead, install its workspace dependencies and point `ROMDEVTOOLS_DIR` at the absolute path to its `packages/romdevtools` directory. The runner uses the tool registry in process, one emulator at a time. To use a running local romdev server with the same filesystem, set `ROMDEV_URL=http://127.0.0.1:7331` for the build and playback commands.

## How the camera works

The cartridge ports bake camera views at build time. The [Mac preview](#macintosh-ii-preview) projects the terrain during play.

1. [The orchard](src/orchard.js) samples a height field, a winding river and tree canopies. A depth buffer records which surface is closest from each camera angle. Try changing the bends in `river(z)` and rebuilding one system.
2. [The projection tables](src/world.js) place each walkable cell of the 32 × 32 grid on screen. Depth samples mark the parts of the fox hidden by the hillside or a tree. The [fox model](src/art.js) supplies directional poses for several platforms.
3. Each generator converts the views to the target’s palettes, tile patterns or playfield data. The cartridge stores those views and projections. During play it selects a camera angle, follows the player, checks slopes and pickups and draws the visible parts of the fox. The waterline covers his feet until he jumps.
4. The generator samples several points inside each riverbank pixel to measure water coverage. On SNES and Genesis the [shoreline filter](src/shore.js) matches the shape of a bend and shades the grass and water separately. NES uses dedicated bank patterns and Game Boy Color uses intermediate blue-green shades. Reflections follow the landscape as the camera turns.
5. Finite angles and coarse masks have visible tradeoffs. Steep banks can show steps, and a tree edge can hide several pixels at once. The table gives measured emulator timing while holding the turn control.

| Target and generator | Video hardware or cartridge | Views | Frames/view | Full turn | Frames/step |
|---|---|---:|---:|---:|---:|
| [`gg`](src/gg.js) | Sega mapper, Game Gear VDP | 128 | 2 | 4.27 s | 8 |
| [`gba`](src/gba.js) | ARM7TDMI, Mode 4 | 128 | 2 | 4.29 s | 8 |
| [`msx`](src/msx.js) | ASCII16, TMS9918 | 60 | 4 | 4.01 s | 8 |
| [`msx2`](src/msx2.js) | ASCII16, V9938 | 60 | 4 | 4.01 s | 8 |
| [`mac`](src/mac.js) | 68k, Mini vMac preview | 40 | 8 | 5.33 s | 8 |
| [`nes`](src/nes.js) | MMC5 | 60 | 4 | 3.99 s | 8 |
| [`snes`](src/snes.js) | Super FX | 60 | 3 | 3.00 s | 16 |
| [`genesis`](src/genesis.js) | 68000 + VDP | 64 | 5 | 5.34 s | 8 |
| [`lynx`](src/lynx.js) | 512 KiB cartridge, Suzy and Mikey | 48 | 5 | 4.00 s | 10 |
| [`sms`](src/sms.js) | Sega mapper, Mode 4 VDP | 128 | 2 | 4.27 s | 8 |
| [`gb`](src/gb.js) | MBC5, DMG tilemaps | 64 | 5 | 5.36 s | 8 |
| [`amiga`](src/amiga.js) | PAL A500, Copper and blitter | 32 | 8–9 | 5.66 s | 16 |
| [`gbc`](src/gbc.js) | MBC5 | 64 | 4 | 4.29 s | 8 |
| [`atari2600`](src/atari2600.js) | 3F + TIA | 28 | 9 | 4.21 s | 16 |
| [`atari7800`](src/atari7800.js) | SOUPER | 30 | 8 | 4.00 s | 16 |
| [`c64`](src/c64.js) | EasyFlash | 60 | 3 | 3.59 s | 8 |
| [`pce`](src/pce.js) | HuCard | 60 | 3 | 3.01 s | 8 |

## Controls and implementation

### Game Gear

Move with the D-pad, jump with button 1 and turn with button 2. Hold Left with 2 to reverse or press both buttons to restart. [The handheld generator](src/gg.js) reframes the orchard for the 160 × 144 LCD and uses the Game Gear’s 12-bit palette. It shares [the Mode 4 renderer](src/sms.c) with Master System.

### Game Boy Advance

Move with the D-pad, jump with A, rotate with B or R, reverse with Left + B or L, and restart with Start. The [generator](src/gba.js) shares a library of 4 × 4 gradients across each group of four angles. An [ARM routine](src/gba-strip.s) in internal RAM expands four rows at a time into the hidden Mode 4 page. [The game](src/gba.c) flips pages every other frame. Twelve vertical depth masks let the fox pass behind the canopy as the camera turns.

### MSX1 and MSX2

Use joystick port 1. Move with the stick, jump with trigger A, rotate with B, reverse with Left + B and restart with both triggers. Both 1 MiB cartridges use ASCII16 banking. Choose ASCII16 manually if your emulator needs a mapper hint.

The [MSX1 version](src/msx.js) alternates two name tables in 16 KiB of video RAM and shares 254 patterns. The [MSX2 version](src/msx2.js) uses 190 common patterns plus 64 per angle, a programmable palette and separate pattern and color pages. [The Z80 game](src/msx.c) plays music on the PSG. The playback tests select the MSX and MSX2 C-BIOS profiles separately in blueMSX.

### Macintosh II preview

Use the virtual pad to walk, A to jump, B to rotate, Left + B to reverse and Start to reset. [The 68k program](src/mac.c) projects a heightfield during play. Each group of four neighboring samples selects one of [256 monochrome gradients](src/mac.js). The 512 × 320 landscape sits inside a 640 × 480 display.

This target requires the [romdev Macintosh preview plugin](https://github.com/monteslu/romdev/tree/main/plugins/mac). Follow its build instructions and keep the plugin environment variables set. From the Ridge checkout, point `ROMDEVTOOLS_DIR` at that romdev checkout’s absolute `packages/romdevtools` directory. Leave `ROMDEV_URL` unset for in-process playback. Run `node scripts/build.js mac --verify` and `node scripts/play.js mac`. The preview emulates a small subset of Toolbox calls without booting Mac OS.

### Lynx

The [generator](src/lynx.js) fits a shared library of 512 terrain patterns and another 128 for each camera angle. The [65SC02](src/lynx.s) reads five consecutive 2 KiB blocks on each turn. Those blocks hold the extra patterns, a 40 × 27 tilemap and projections for the walkable cells. Walking within a view reuses the data in RAM.

[Suzy](src/lynx-actors.inc) scales the fox and draws the crystals. Three depth masks clip the fox behind the trees, and wading hides the bottom three sprite rows. [Mikey](src/lynx-music.inc) runs the tune and sound effects on four channels. In romdev’s Handy emulator both the land and water turns took 240 frames at 60 Hz.

### Master System

Walk with the D-pad, jump with Button 1 and hold Button 2 to turn. Hold Left with Button 2 to reverse the orbit. Press both buttons together to restart. In romdev the two buttons map to RetroPad B and A respectively.

The [generator](src/sms.js) stores a 768 × 512 landscape for each angle in its own 16 KiB Sega mapper bank. The [Z80 game](src/sms.c) follows the fox through a 256 × 192 viewport. As the camera scrolls, the VDP wraps the tilemap and the Z80 replaces the incoming rows and columns. An eight-pixel left border hides partially fetched tiles. It keeps 256 terrain patterns in VRAM and reuses them with horizontal and vertical flips. The Z80 streams 48 angle-specific tiles and 25 map rows to the inactive page over two frames. It spaces writes 28 CPU cycles apart during active display and sends a faster burst during vertical blanking. The VDP switches maps alongside the sprite update. That gives about 30 camera updates per second with 128 angles per orbit. The generator fits shoreline tiles by the shape of the bank, then shades land and water separately. Two blue-green colors blend pixels along the waterline. This work happens when building the cartridge.

Separate depth masks for the two halves of the fox let trees cover him as he moves. The PSG plays music, jump sounds and crystal chimes.

Run `node scripts/build.js sms --verify` to build the 4 MiB cartridge and check all seven pickups. Run `node scripts/play.js sms` to test both orbits, scrolling, jumping, cover, water and restart. Add `--video` to record the route. Use this repository's build script to include the view banks after romdev compiles the fixed game code. Tested in Genesis Plus GX through romdev. Physical hardware is untested.

### Original Game Boy

D-pad moves, A jumps, B turns, Select reverses and Start resets. MBC5 selects the view bank. The SM83 keeps 128 shared four-shade patterns and streams 112 angle-specific patterns to the inactive addressing window. Each of four vertical blanks carries 192 map bytes. During horizontal blanks, four bytes at a time replace the hidden tile patterns. The display switches both together on frame five. [Handheld code](src/gbc.asm)

### Amiga 500

Use the second joystick port (RetroPad 0). Move with the stick, tap fire to jump, hold fire with left or right to orbit and use fire with down to reset. Allow 1,600 PAL frames from cold boot in PUAE. The 68000 expands ten-bit indices into 1,024 planar tile patterns, the blitter copies a scrolling viewport and the Copper swaps display pages. Paula plays the melody and effects. [Game code](src/amiga.c) · [Tile expansion](src/amiga.s)

After building, run `node scripts/play.js gb` or `node scripts/play.js amiga` to test the full turn and every move on the pickup route and refresh the screenshots. Add `--video` for the shorter gameplay recording. The downloadable Amiga video uses 5:4 display metadata for the emulator’s wide pixels.

### NES

D-pad moves, A jumps, B turns, Left+B reverses, Start resets.

MMC5 extended attributes let each background cell choose a palette and pattern bank. The camera streams a window across a 768 × 512 map. [Native code](src/nes-main.s) · [Gameplay with sound](downloads/Ridge-nes.mp4?raw=1)

### Super NES

D-pad moves, A jumps, B or R turns, L reverses, Start resets.

The Super FX chip interpolates the fox’s position. DMA fills an inactive tilemap, then swaps in 128 high-detail tiles to preserve edges. Six shoreline palettes follow the light on the grass. The [SPC700 score](src/snes-music.js) runs independently of the camera, with a separate voice for pickups. [Native code](src/snes.asm) · [Gameplay with sound](downloads/Ridge-snes.mp4?raw=1)

### Genesis

D-pad walk, A/C rotate, B jump, Start restart. RetroPad y/b/a correspond to A/B/C. Collect seven gems.

The VDP fills a second set of patterns and latches scrolling and the map together. Four palettes separate foliage, water, banks and characters. The YM2612 plays a six-channel FM arrangement of River Walk. [Native code](src/genesis.c) · [Gameplay with sound](downloads/Ridge-genesis.mp4?raw=1)

### Game Boy Color

D-pad walk, A jump, B/Select rotate, Start restart. Collect seven gems.

MBC5 selects the view. Transfers fill alternate VRAM banks and tilemaps. The fox uses hand-drawn 16 × 24 poses. [Native code](src/gbc.asm) · [Gameplay with sound](downloads/Ridge-gbc.mp4?raw=1)

### Atari 2600

Joystick moves, Fire jumps, Fire + Left/Right turns, Reset restarts. Only the nearest remaining crystal is shown.

Each 2 KiB terrain bank stores two camera angles. A shared lookup table skips blocked cells so each view’s position and visibility data fits in one additional bank. The 2600 uses its own low perspective on the shared height field. The generator projects the terrain and pine trees, checks foreground depth across the fox and bakes a mountain skyline for each heading. The TIA draws 40 columns by 84 terrain samples. Two scanlines per sample combine into a solid color or a shaded edge. The kernel changes the palette down the screen and rewrites the playfield halfway across each line.

The fox has three distance-based poses. Its shadow stays on the ground when it jumps. The second player sprite marks the nearest remaining crystal. Use `node scripts/play.js atari2600` after building to check both rotations, water, jumping, reset and all seven pickups. Add `--video` to capture a playthrough with turns along the route. The download crops the emulator border and scales the capture to 4:3.

 Select 3F manually if your emulator does not recognize the 94 KiB image. [Native code](src/atari2600.asm) · [Download ROM](downloads/Ridge-atari2600.bin?raw=1) · [Gameplay with sound](downloads/Ridge-atari2600.mp4?raw=1)

### Atari 7800

D-pad moves, A jumps, B turns, Left+B reverses, A+B resets.

MARIA reads alternating display lists from cartridge RAM. The game uses 512 RAM tiles and another 256 patterns in fixed ROM. Use an emulator with SOUPER support. [Native code](src/atari7800.s) · [Download cartridge](downloads/Ridge-atari7800.a78?raw=1) · [Gameplay with sound](downloads/Ridge-atari7800.mp4?raw=1)

### Commodore 64

Joystick port 2 moves, Fire (B) jumps, Fire + Down rotates, add Left to reverse. After seven crystals, Fire + Up resets.

The 6510 switches ROM banks and updates two VIC-II screen pages. A shared 256-character set draws the hills. Use joystick port 2. [Native code](src/c64.s) · [Download cartridge](downloads/Ridge-c64.crt?raw=1) · [Gameplay with sound](downloads/Ridge-c64.mp4?raw=1)

### PC Engine

D-pad moves, I (A) jumps, II (B) rotates, Left + II reverses rotation. Run resets. Collect seven crystals.

The HuC6280 maps view data from the HuCard and transfers a new tilemap to the inactive part of video memory. [Native code](src/pce.s) · [Download cartridge](downloads/Ridge-pce.pce?raw=1) · [Gameplay with sound](downloads/Ridge-pce.mp4?raw=1)

See [the shared 6502 logic](src/c64-pce.s) for C64 and PC Engine. On NES, [scrolling](src/nes-scroll.s) and [character drawing](src/nes-actors.s) are separate modules.

## Check a build

`npm test` rebuilds every target and compares SHA-256 hashes with [systems.json](systems.json). It plays a 107-step route with controller input, verifies all seven pickups in RAM or the Genesis sprite table and saves a finish screenshot per system. To check just one original cartridge, run `node scripts/build.js nes --verify`. A deliberate edit will change the reference hash.

## License

Ridge’s original source code and game assets are available under the [MIT license](LICENSE).
