.macro foxTiles mirror
 .repeat 5,r
 .scope
 lda rowY
 cmp #8
 bcc next
 cmp #225
 bcs next
 .repeat 3,c
 .scope
 t=3*(4-r)+c*(1-mirror)+(2-c)*mirror
 lda hidden+c
 and #(1<<r)
 bne skip
 lda foxIds+240*t,y
 beq skip
 sta $279+12*r+4*c
 lda foxFlip+240*(t/8),y
 and #(1<<(t & 7))
 beq :+
 lda #64
:
 .if mirror
 eor #64
 .endif
 .if r=0
 ora #2
 .endif
 sta $27a+12*r+4*c
 lda colX+c
 sta $27b+12*r+4*c
 lda rowY
 sta $278+12*r+4*c
skip:
 .endscope
 .endrepeat
next:
 lda rowY
 sec
 sbc #8
 sta rowY
 .endscope
 .endrepeat
 rts
.endmacro
.segment "FIXED"
player:
 ldy pos
 lda pos+1
 jsr project
 lda walk
 beq positioned
 ldy prev
 lda prev+1
 jsr locate
 ldx #0
 lda (ptr),y
 jsr blend
 iny
 lda (ptr),y
 inx
 inx
 jsr blend
 lda walk
 cmp #5
 bcc positioned
 ldy #3
 jsr maskForHeight
positioned:
 rts
blend:
 sec
 sbc px,x
 sta tmp
 bpl :+
 eor #255
 clc
 adc #1
: sta row
 sty last
 ldy walk
 lda #4
: clc
 adc row
 dey
 bne :-
 lsr
 lsr
 lsr
 bit tmp
 bpl :+
 eor #255
 clc
 adc #1
: sta tmp
 clc
 adc px,x
 sta px,x
 lda px+1,x
 bit tmp
 bmi :+
 adc #0
 jmp :++
: sbc #0
: sta px+1,x
 ldy last
 rts
locate:
 ora #>lowTable
 sta dest+1
 lda #0
 sta dest
 lda (dest),y
 sta ptr
 lda dest+1
 clc
 adc #4
 sta dest+1
 lda (dest),y
 sta ptr+1
 ldy #0
 rts
project:
 jsr locate
 lda (ptr),y
 sta px
 iny
 lda (ptr),y
 sta py
 iny
 lda (ptr),y
 sta tmp
 and #3
 sta px+1
 lda tmp
 lsr
 lsr
 and #1
 sta py+1
 lda tmp
 lsr
 lsr
 lsr
 and #15
 sta scale
 iny
maskForHeight:
 lda (ptr),y
 sta hidden
 iny
 lda (ptr),y
 sta hidden+1
 and #1
 asl
 asl
 asl
 sta clip
 iny
 lda (ptr),y
 sta hidden+2
 rts
screen:
 sec
 lda px
 sbc xcam
 sta px
 lda px+1
 sbc camHigh
 bne outside
 lda py
 sec
 sbc ycam
 sta py
 lda py+1
 sbc #0
 bne outside
 lda py
 cmp #239
 bcs outside
 clc
 rts
outside:
 sec
 rts
draw:
 ldx #0
 lda #255
: sta $200,x
 inx
 bne :-
 ; Reserve the first OAM entries for the right guard. The PPU masks
 ; both sprite and tile output at the left guard through PPUMASK.
 ldx #0
 lda #0
 sta tmp
: lda tmp
 sta $200,x
 clc
 adc #8
 sta tmp
 lda #3
 sta $201,x
 lda #0
 sta $202,x
 lda #248
 sta $203,x
 inx
 inx
 inx
 inx
 cpx #120
 bne :-
 jsr player
 jsr screen
 bcs gems
 jsr fox
gems:
 lda #6
 sta obj
gemloop:
 ldx obj
 lda bits,x
 and found
 beq world
 txa
 asl
 asl
 asl
 clc
 adc #14
 sta px
 lda #22
 sta py
 bne show
world:
 ldy spotlo,x
 lda spothi,x
 jsr project
 lda clip
 cmp #8
 bcs skipgem
 jsr screen
 bcs skipgem
 lda px
 cmp #4
 bcc skipgem
 lda py
 cmp #21
 bcc skipgem
 cmp #236
 bcs skipgem
 lda timer
 lsr
 lsr
 lsr
 and #3
 tay
 lda py
 sec
 sbc bob,y
 sta py
show:
 lda obj
 asl
 asl
 clc
 adc #72
 tax
 lda py
 sec
 sbc #10
 sta $278,x
 lda #1
 sta $279,x
 sta $27a,x
 lda px
 sec
 sbc #4
 sta $27b,x
skipgem:
 dec obj
 bpl gemloop
 rts
bob: .byte 2,3,4,3
; Sample the same half-step as the depth mask. Height zero is the stream.
fox:
 lda #0
 sta wading
 lda walk
 cmp #5
 bcc current
 ldy prev
 lda prev+1
 jmp surface
current:
 ldy pos
 lda pos+1
surface:
 ora #>heights
 sta ptr+1
 lda #0
 sta ptr
 lda (ptr),y
 bne dry
 lda jump
 bne overWater
 inc wading
 lda clip
 bne immersed
 jsr ripples
immersed:
 ; Start drawing one tile lower, but keep the lower eight pixels submerged.
 clc
 lda py
 adc #8
 sta py
 ldx #2
: sec
 rol hidden,x
 dex
 bpl :-
 jmp overWater
dry:
 lda jump
 beq :+
 lda clip
 cmp #4
 bcs :+
 lda py
 sec
 sbc #6
 cmp #225
 bcs :+
 cmp #7
 bcc :+
 sta $2dc
 sta $2e0
 lda #2
 sta $2dd
 sta $2e1
 lda #0
 sta $2de
 lda #64
 sta $2e2
 lda px
 sta $2e3
 sec
 sbc #8
 sta $2df
overWater:
:
 lda #0
 sta flip
 ; Four drawn directions. A diagonal keeps the direction already held.
 lda facing
 lsr
 lsr
 tay
 lsr
 bcc cardinal
 tya
 sec
 sbc held
 and #7
 cmp #1
 beq keepHeld
 cmp #7
 beq keepHeld
 tya
 and #6
 tay
cardinal:
 sty held
keepHeld:
 lda held
 cmp #4
 bcc :+
 ldx #64
 stx flip
 eor #255
 clc
 adc #9
: tax
 ldy scale
 lda times15,y
 sta slot
 txa
 clc
 adc slot
 sta slot
 lda jump
 beq grounded
 tay
 lda py
 sec
 sbc arc,y
 sta py
 lda #10
 bne posed
grounded:
 lda walk
 beq posed
 ; Front and back views step with alternate feet.
 cpx #0
 beq :+
 cpx #4
 bne :++
: lda gait
 and #1
 beq :+
 lda flip
 eor #64
 sta flip
: lda walk
 cmp #4
 lda #0
 bcc posed
 lda #5
posed:
 clc
 adc slot
 sta slot
 ldx jump
 lda arc,x
 clc
 adc #4
 lsr
 lsr
 lsr
 tax
 beq :++
: lsr hidden
 lsr hidden+1
 lsr hidden+2
 dex
 bne :-
:
 ldy slot
 .repeat 3,i
 lda foxBanks+240*i,y
 sta foxBank+i
 .endrepeat
 lda px
 sec
 sbc #12
 sta colX
 clc
 adc #8
 sta colX+1
 adc #8
 sta colX+2
 lda py
 sec
 sbc #9
 sta rowY
 lda flip
 beq :+
 jmp drawMirror
:
 foxTiles 0
drawMirror:
 foxTiles 1
times15:
 .repeat 16,i
 .byte 15*i
 .endrepeat
arc: .byte 0,4,8,12,16,19,22,25,27,29,31,32,34,35,36,36,36,36,36,35,34,32,31,29,27,25,22,19,16,12,8,4,0

; Three asymmetric 8x8 sprites meet at the waterline. Priority behind the
; fox keeps the far side of the ripple out of the body.
ripples:
 lda timer
 lsr
 lsr
 lsr
 and #7
 tax
 lda rings,x
 sta tmp
 lda py
 sec
 sbc #5
 cmp #7
 bcc skipRing
 cmp #225
 bcs skipRing
 ldx #0
: sta $2ec,x
 pha
 lda tmp
 sta $2ed,x
 inc tmp
 lda #3
 sta $2ee,x
 txa
 asl
 clc
 adc px
 sec
 sbc #12
 sta $2ef,x
 pla
 inx
 inx
 inx
 inx
 cpx #12
 bne :-
skipRing:
 rts
rings: .byte 4,7,10,13,16,19,22,25
