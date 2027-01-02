; MMC5 display code. Map row 32 always sits on name-table row 0, so one
; interrupt changes the tile banks and fixes the vertical wrap.
.segment "AUX"
address:
 ldy ty
 clc
 lda lineLow,y
 adc tx
 sta ptr
 lda lineHigh,y
 adc #0
 sta ptr+1
 rts
lineLow:
 .repeat 64,i
 .byte <($8000+96*i)
 .endrepeat
lineHigh:
 .repeat 64,i
 .byte >($8000+96*i)
 .endrepeat
metaLow:
 .repeat 32,i
 .byte <($9800+48*i)
 .endrepeat
metaHigh:
 .repeat 32,i
 .byte >($9800+48*i)
 .endrepeat
nextrow:
 clc
 lda ptr
 adc #96
 sta ptr
 bcc :+
 inc ptr+1
: rts
; First map column and row held in the name table.
origin:
 clc
 lda xcam
 adc #7
 sta colLow
 lda camHigh
 adc #0
 lsr
 ror colLow
 lsr colLow
 lsr colLow
 clc
 lda ycam
 adc #7
 lsr
 lsr
 lsr
 sec
 sbc #1
 sta rowLow
 rts
; Build the hidden page, 192 bytes per vblank.
redraw:
 lda nt
 eor #2
 sta nt
 asl
 asl
 ora #$20
 sta target
 jsr origin
 lda #0
 sta krow
 sta dest
 sta aj
step4:
 lda #0
 sta base
rowloop:
 lda krow
 cmp #30
 beq attrfill
 clc
 adc #2
 cmp rowLow
 bcs :+
 adc #30
: sta ty
 lda colLow
 sta tx
 jsr address
 lda colLow
 and #31
 ora base
 tax
 ldy #0
: lda (ptr),y
 sta $300,x
 inx
 txa
 and #31
 bne :+
 txa
 sec
 sbc #32
 tax
: iny
 cpy #32
 bne :--
 inc krow
 clc
 lda base
 adc #32
 sta base
 cmp #192
 bne rowloop
 ; Spread the palette work across the uploads.
 jsr attrRow
 inc aj
 jsr attrRow
 inc aj
 jsr attrRow
 inc aj
 jsr send
 jmp step4
attrfill:
 rts
palettes:
 ; Drawing the sprites reuses dest, so work out the address again.
 lda nt
 asl
 asl
 ora #$23
 sta $2006
 lda #$c0
 sta $2006
 .repeat 64,i
 lda $400+i
 sta $2007
 .endrepeat
 rts
send:
 jsr wait
 lda target
 sta $2006
 lda dest
 sta $2006
 .repeat 192,i
 lda $300+i
 sta $2007
 .endrepeat
 jsr rescroll
 clc
 lda dest
 adc #192
 sta dest
 bcc :+
 inc target
: rts
rescroll:
 lda showCtl
 sta $2000
 lda showX
 sta $2005
 lda showY
 sta $2005
 rts

; Palette shadow: aj = 16-pixel row 0-14, ai = 16-pixel column 0-15.
setattr:
 sta tmp
 lda aj
 lsr
 asl
 asl
 asl
 sta strip2
 lda ai
 lsr
 ora strip2
 tax
 lda aj
 and #1
 asl
 sta strip2
 lda ai
 and #1
 ora strip2
 tay
 lda keep4,y
 and $400,x
 sta $400,x
 tya
 asl
 asl
 ora tmp
 tay
 lda quad,y
 ora $400,x
 sta $400,x
 rts
keep4: .byte $fc,$f3,$cf,$3f
quad: .byte 0,1,2,3,0,4,8,12,0,16,32,48,0,64,128,192
; Map metarow for name-table metarow aj.
metarow:
 lda rowLow
 clc
 adc #1
 lsr
 sta strip2
 ldy aj
 iny
 cpy strip2
 bcs :+
 tya
 adc #15
 tay
: lda metaLow,y
 sta ptr
 lda metaHigh,y
 sta ptr+1
 rts
attrRow:
 jsr metarow
 lda colLow
 lsr
 sta mcol
 lda #16
 sta mcount
: ldy mcol
 tya
 and #15
 sta ai
 lda (ptr),y
 jsr setattr
 inc mcol
 dec mcount
 bne :-
 rts

aim:
 lda px
 sec
 sbc #128
 sta tx
 lda px+1
 sbc #0
 bcs :+
 lda #0
 sta tx
: cmp #2
 bcc :+
 lda #255
 sta tx
 lda #1
: sta goalHigh
 lda py
 sec
 sbc #132
 sta ty
 lda py+1
 sbc #0
 beq :+
 lda #16
 bcc sety
 lda #244
 bne sety
: lda ty
 cmp #16
 bcs :+
 lda #16
: cmp #244
 bcc sety
 lda #244
sety:
 sta ty
 rts
track:
 jsr aim
 lda #0
 sta strip
 ; Keep a margin while the character is away from the map edges.
 lda tx
 sec
 sbc xcam
 sta tmp
 lda goalHigh
 sbc camHigh
 beq ahead
 cmp #255
 bne keep
 lda tmp
 cmp #229
 bcs steady
 clc
 lda tx
 adc #27
 sta tx
 bcc keep
 inc goalHigh
 jmp keep
ahead:
 lda tmp
 cmp #27
 bcc steady
 sec
 lda tx
 sbc #27
 sta tx
 bcs keep
 dec goalHigh
 jmp keep
steady:
 lda xcam
 sta tx
 lda camHigh
 sta goalHigh
keep:
 ldx #1
deadzone:
 lda tx,x
 cmp low,x
 beq limited
 bcc limited
 cmp edge,x
 bcs limited
 lda tx,x
 cmp xcam,x
 bcc less
 sec
 sbc xcam,x
 cmp margin,x
 bcc stay
 lda tx,x
 sec
 sbc margin,x
 jmp limited
less:
 lda xcam,x
 sec
 sbc tx,x
 cmp margin,x
 bcc stay
 lda tx,x
 clc
 adc margin,x
 jmp limited
stay:
 lda xcam,x
limited:
 sta tx,x

 lda timer
 and #1
 beq prioritizeX
 jsr yfirst
 lda strip
 bne stationary
 jmp xfirst
prioritizeX:
 jsr xfirst
 lda strip
 bne stationary
 jmp yfirst
stationary:
 rts
margin: .byte 27,18
low: .byte 0,16
edge: .byte 255,244
xfirst:
 ldx #4
xstep:
 lda xcam
 cmp tx
 lda camHigh
 sbc goalHigh
 bcc east
 lda xcam
 eor tx
 bne west
 lda camHigh
 cmp goalHigh
 beq done
 jmp west
east:
 inc xcam
 bne :+
 inc camHigh
: lda xcam
 and #7
 cmp #1
 beq eaststrip
 dex
 bne xstep
 rts
west:
 lda xcam
 bne :+
 dec camHigh
: dec xcam
 lda xcam
 and #7
 beq weststrip
 dex
 bne xstep
done:
 rts
eaststrip:
 jsr origin
 lda colLow
 clc
 adc #31
 bne col
weststrip:
 jsr origin
 lda colLow
col:
 sta tx
 sta mcol
 and #31
 sta idx
 lda rowLow
 sta ty
 jsr address
 ldx rowLow
 dex
 dex
 bpl :+
 ldx #29
: ldy #0
 lda #30
 sta row
: lda (ptr),y
 sta $700,x
 jsr nextrow
 inx
 cpx #30
 bcc :+
 ldx #0
: dec row
 bne :--
 lda #1
 sta strip
 lsr mcol
 bcc noattr
 lda mcol
 and #15
 sta ai
 lda #0
 sta aj
: jsr metarow
 ldy mcol
 lda (ptr),y
 jsr setattr
 inc aj
 lda aj
 cmp #15
 bne :-
 lda #1
 sta attrs
 rts
noattr:
 lda #0
 sta attrs
 rts
yfirst:
 ldx #3
: lda ty
 cmp ycam
 beq done
 bcc north
 inc ycam
 lda ycam
 and #7
 cmp #1
 beq southstrip
 dex
 bne :-
 rts
north:
 dec ycam
 lda ycam
 and #7
 beq northstrip
 dex
 bne :-
 rts
southstrip:
 jsr origin
 lda rowLow
 clc
 adc #29
 bne horizon
northstrip:
 jsr origin
 lda rowLow
horizon:
 sta ty
 sta mcount
 sec
 sbc #2
 bcs :+
 adc #30
: cmp #30
 bcc :+
 sbc #30
: sta idx
 lda colLow
 sta tx
 jsr address
 lda colLow
 and #31
 tax
 ldy #0
: lda (ptr),y
 sta $700,x
 inx
 txa
 and #31
 tax
 iny
 cpy #32
 bne :-
 lda #2
 sta strip
 lda mcount
 lsr
 bcs noattr
 lda idx
 lsr
 sta aj
 jsr attrRow
 lda #1
 sta attrs
 rts
patch:
 lda nt
 asl
 asl
 ora #$20
 sta target
 lda strip
 bne :+
 rts
: cmp #2
 bne :+
 jmp doRow
: lda #$8c
 sta $2000
 lda target
 sta $2006
 lda idx
 sta $2006
 .repeat 30,i
 lda $700+i
 sta $2007
 .endrepeat
 lda attrs
 bne :+
 rts
:
 lda idx
 lsr
 lsr
 tax
 clc
 adc #$c0
 tay
 lda target
 ora #3
 sta target
 .repeat 8,i
 lda target
 sta $2006
 sty $2006
 lda $400+8*i,x
 sta $2007
 .if i<7
 tya
 clc
 adc #8
 tay
 .endif
 .endrepeat
patched:
 rts
doRow:
 lda #$88
 sta $2000
 lda idx
 lsr
 lsr
 lsr
 ora target
 sta $2006
 lda idx
 asl
 asl
 asl
 asl
 asl
 sta $2006
 .repeat 32,i
 lda $700+i
 sta $2007
 .endrepeat
 lda attrs
 bne :+
 rts
:
 lda target
 ora #3
 sta $2006
 lda idx
 lsr
 lsr
 asl
 asl
 asl
 tax
 ora #$c0
 sta $2006
 .repeat 8,i
 lda $400+i,x
 sta $2007
 .endrepeat
 rts
; Show the current camera: banks, scroll and interrupt lines.
commit:
 lda xcam
 sta showX
 lsr
 lsr
 lsr
 sta showCol
 sec
 lda ycam
 sbc #16
 sta showY
 lda nt
 ora #$88
 sta showCtl
 lda nt
 asl
 asl
 sta showV
 ; Each view has 4 KB of tiles for each half of the map.
 lda view
 lsr
 lsr
 lsr
 lsr
 lsr
 sta bgHi
 lda view
 asl
 asl
 asl
 sta bgLo
 ora #4
 sta botLo
 ; Split at line 256-ycam. Near the bottom guard, only stop the picture.
 ldx #1
 lda #254
 sec
 sbc ycam
 cmp #229
 bcc :+
 inx
 adc #0        ; carry set: plus 1
 cmp #231
 bcc :+
 lda #231
: sta line1
 sta $5203
 stx nextStage
 stx stage
 ldx bgLo
 jsr topBanks
 jmp rescroll
