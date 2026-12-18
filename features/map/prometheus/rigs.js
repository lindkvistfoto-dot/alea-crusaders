// A geometry/clip format and a motion revision are separate. A new motion
// adapter can ship against the same immutable compressed mesh.
import {guardAttack,guardParry} from './guard-38.js';
import {weightTransfer} from './astrid-37.js';

export const duelRig=Object.freeze({
  revision:'astrid-37+guard-38',
  guardAttack,guardParry,
  source:new URL('./astrid-05.bin',import.meta.url),
  format:0x0504,
  animate:weightTransfer
});
