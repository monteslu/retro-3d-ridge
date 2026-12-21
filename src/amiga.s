.text
.globl expand
| Agnus scatters each 16x4 tile into four interleaved bitplanes.
| The next pair of pointers is prepared while the previous DMA runs.
expand:
 movea.l 4(%sp),%a0
 movem.l %d2-%d4/%a2-%a4,-(%sp)
 lea atlas,%a1
 lea 0x1002,%a2
 lea 0xdff000,%a4
 move.w #0x09f0,0x40(%a4)
 clr.w 0x42(%a4)
 move.l #-1,0x44(%a4)
 clr.w 0x64(%a4)
 move.w #48,0x66(%a4)
 move.w #1025,%d4
 moveq #63,%d2
1:
 moveq #23,%d3
2:
 move.w (%a0)+,%d0
 lea (%a1,%d0.w),%a3
3:
 btst #6,2(%a4)
 bne 3b
 move.l %a3,0x50(%a4)
 move.l %a2,0x54(%a4)
 move.w %d4,0x58(%a4)
 addq.l #2,%a2
 dbra %d3,2b
 lea 752(%a2),%a2
 dbra %d2,1b
4:
 btst #6,2(%a4)
 bne 4b
 movem.l (%sp)+,%d2-%d4/%a2-%a4
 rts
