// A second Nintendo 64 version: the same game and cartridge layout, with
// views baked from a camera that stays at one height and a projection
// without the edge squeeze, so trees keep their shape as the camera turns.
import { makeProject as n64 } from "./n64.js";
export const makeProject = () => n64(true);
