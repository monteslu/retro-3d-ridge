.segment "FIXED"
pos=$00
view=$02
pad=$03
found=$04
walk=$05
jump=$06
facing=$07
xcam=$08
ycam=$09
px=$0c
py=$0e
prev=$10
ptr=$12
dest=$14
strip=$17
idx=$18
tx=$19
ty=$1a
tmp=$1b
row=$1c
target=$1d
old=$1e
timer=$1f
scale=$20
clip=$21
slot=$22
flip=$23
obj=$24
pose=$25
phase=$26
effect=$27
last=$28
step=$29
hidden=$2a
wading=$3b
groundView=$2d
gait=$2e
camHigh=$32
goalHigh=$33
nt=$40
colLow=$41
rowLow=$42
krow=$43
base=$44
aj=$45
ai=$46
strip2=$47
mcol=$48
mcount=$49
attrs=$4a
showCtl=$4b
showX=$4c
showY=$4d
showCol=$4e
showV=$4f
bank0=$50
bank1=$51
bank2=$52
bank3=$53
gap1=$54
gap2=$55
nextStage=$56
stage=$57
sel=$58
nmiFlag=$59
foxBank=$5a
rowY=$5d
colX=$5e
held=$61
palette:
.byte $09,$09,$1a,$2a, $0f,$1a,$2a,$39, $0f,$11,$21,$31, $0f,$1a,$2a,$21
.byte $09,$0f,$16,$30, $0f,$07,$28,$30, $0f,$0f,$12,$30, $0f,$11,$31,$30
reset:
 sei
 cld
 ldx #$ff
 txs
 inx
 stx $2000
 stx $2001
 stx $4010
 stx $37
 stx $38
 sta $E000
 lda #$40
 sta $4017
 jsr wait2
 jsr wait2
 stx nt
 stx strip
 stx stage
 ; PRG mode 0, CHR mode 0, name tables stacked vertically.
 lda #1
 sta $a000
 lda #2
 sta $8000
 lda #UI
 sta $8001
 sta foxBank
 sta foxBank+1
 sta foxBank+2
 lda #6
 sta sel
 sta $8000
 lda #$3f
 sta $2006
 stx $2006
: lda palette,x
 sta $2007
 inx
 cpx #32
 bne :-
 lda #1
 sta $4015
 lda #$88
 sta showCtl
 lda #2
 sta nextStage
 lda #222
 sta gap1
 lda $2002
 lda #$88
 sta $2000
 cli
start:
 ldx #$36
 lda #0
: sta $00,x
 dex
 bpl :-
 lda #<spawn
 sta pos
 lda #>spawn
 sta pos+1
refresh:
 lda view
 asl
 tay
 ldx #6
 stx sel
 stx $8000
 sty $8001
 iny
 inx
 stx sel
 stx $8000
 sty $8001
 lda #0
 sta walk
 sta strip
 jsr player
 jsr aim
 lda goalHigh
 sta camHigh
 lda tx
 sta xcam
 lda ty
 sta ycam
 jsr redraw
 jsr draw
 jsr wait
 jsr dma
 jsr commit
 lda #$10
 sta $2001
 jmp read
frame:
 jsr player
 jsr track
 jsr draw
 jsr wait
 jsr dma
 jsr patch
 jsr commit
read:
 jsr fanfare
 lda pad
 sta old
 lda #1
 sta $4016
 lsr
 sta $4016
 ldx #8
: lda $4016
 lsr
 rol pad
 dex
 bne :-
 inc timer
 lda pad
 eor old
 and pad
 sta tmp
 and #16
 beq :+
 jmp start
: lda tmp
 and #$20
 beq :+
 ldx view
 cpx #ORBIT
 bcc fly
 lda groundView
 jmp orient
fly:
 stx groundView
 lda #ORBIT
 .if VIEWS-ORBIT=3
 cpx #ORBIT/6
 bcc orient
 cpx #ORBIT*5/6
 bcs orient
 lda #ORBIT+1
 cpx #ORBIT/2
 bcc orient
 lda #ORBIT+2
 .endif
 jmp orient
: lda pad
 and #$40
 beq motion
 ldx view
 cpx #ORBIT
 bcc groundTurn
 lda tmp
 and #$40
 bne aerialStep
 jmp motion
aerialStep:
 lda pad
 and #2
 beq aerialRight
 dex
 cpx #ORBIT-1
 bne turned
 ldx #VIEWS-1
 bne turned
aerialRight:
 inx
 cpx #VIEWS
 bcc turned
 ldx #ORBIT
 bne turned
groundTurn:
 lda pad
 and #2
 beq clockwise
 dex
 bpl turned
 ldx #ORBIT-1
 bne turned
clockwise:
 inx
 cpx #ORBIT
 bcc turned
 ldx #0
turned:
 txa
orient:
 ldx view
 sta view
 lda facing
 clc
 adc directions,x
 sta facing
 lda view
 tax
 sec
 lda facing
 sbc directions,x
 and #31
 sta facing
 jmp refresh
motion:
 lda jump
 beq :+
 dec jump
 jmp running
: bit tmp
 bpl running
 lda #32
 sta jump
 lda #$86
 sta $4000
 lda #$a2
 sta $4001
 lda #$d8
 sta $4002
 lda #8
 sta $4003
running:
 lda walk
 beq :+
 dec walk
 jmp frame
: lda pad
 and #15
 bne :+
 jmp frame
: tax
 lda angles,x
 sta facing
 ldx view
 clc
 adc directions,x
 clc
 adc #2
 and #31
 lsr
 lsr
 tax
 lda delta,x
 sta step
 asl
 lda #0
 bcc :+
 lda #255
: tax
 clc
 lda pos
 adc step
 tay
 txa
 adc pos+1
 cmp #4
 bcs blocked
 ora #>heights
 sta ptr+1
 lda #0
 sta ptr
 lda (ptr),y
 cmp #255
 beq blocked
 sta tmp
 lda pos+1
 ora #>heights
 sta ptr+1
 ldy pos
 lda tmp
 sec
 sbc (ptr),y
 clc
 adc #40
 ldx jump
 beq :+
 cmp #80
 bcs blocked
 bcc take
: cmp #55
 bcs blocked
take:
 lda pos
 sta prev
 clc
 adc step
 sta pos
 lda pos+1
 sta prev+1
 ldx step
 bpl :+
 sbc #0
 jmp :++
: adc #0
: sta pos+1
 inc phase
 inc gait
 lda #7
 sta walk
 jsr collect
blocked:
 jmp frame
; Clockwise from down. Screen right corresponds to world angle 8 at view zero.
angles: .byte 0,8,24,0,0,4,28,0,16,12,20,16,0,0,0,0
delta: .byte 32,33,1,225,224,223,255,31
collect:
 ldx #6
: lda spotlo,x
 cmp pos
 bne skip
 lda spothi,x
 cmp pos+1
 bne skip
 lda bits,x
 and found
 bne skip
 lda found
 ora bits,x
 sta found
 lda #$89
 sta $4000
 lda #0
 sta $4001
 lda notes,x
 sta $4002
 lda #$18
 sta $4003
skip:
 dex
 bpl :-
 rts
notes: .byte 169,142,126,106,95,84,71
bits: .byte 1,2,4,8,16,32,64
dma:
 lda #0
 sta $2003
 lda #2
 sta $4014
 ldx #3
: stx $8000
 lda foxBank-3,x
 sta $8001
 inx
 cpx #6
 bne :-
 lda sel
 sta $8000
 rts
; The NMI rearms the picture, so a slow frame still shows correctly.
wait:
 lda #0
 sta nmiFlag
: lda nmiFlag
 beq :-
 rts
wait2:
 bit $2002
 bpl wait2
 rts
nmi:
 pha
 lda #1
 sta nmiFlag
 lda #0
 sta stage
 sta $8000
 lda bank0
 sta $8001
 lda #1
 sta $8000
 lda bank1
 sta $8001
 lda sel
 sta $8000
 bit $2002
 lda showCtl
 sta $2000
 lda showX
 sta $2005
 lda showY
 sta $2005
 lda #7
 sta $c000
 sta $c001
 sta $e000
 sta $e001
 pla
 rti
; Each interrupt arrives one line early and waits for the next hblank.
; Writes land about 285 dots into the line, give or take ten.
.align 256
irq:
 sta $e000
 pha
 txa
 pha
 tya
 pha
 ldx stage
 beq bgOn
 dex
 beq split
 inc $38
 lda #$10
 nop
 nop
 nop
 jmp sync
bgOn:
 lda gap1
 sta $c000
 sta $e001
 lda nextStage
 sta stage
 lda #$18
sync:
 .repeat 33
 nop
 .endrepeat
 sta $2001
 jmp irqDone
split:
 lda gap2
 sta $c000
 sta $e001
 lda #2
 sta stage
 lda #0
 sta $8000
 lda showV
 sta $2006
 ldy showCol
 ldx #1
 .repeat 18
 nop
 .endrepeat
 lda bank2
 sta $8001
 stx $8000
 sty $2006
 lda bank3
 sta $8001
 lda sel
 sta $8000
irqDone:
 pla
 tay
 pla
 tax
 pla
 rti
.segment "VECTORS"
.word nmi,reset,irq
.segment "FIXED"
fanfare:
 lda found
 cmp #127
 bne silent
 lda effect
 cmp #64
 bcs silent
 inc effect
 and #7
 bne silent
 lda effect
 lsr
 lsr
 lsr
 tax
 lda #$8a
 sta $4000
 lda #0
 sta $4001
 lda tune,x
 sta $4002
 lda #$18
 sta $4003
silent:
 rts
tune: .byte 169,134,112,84,112,84,67,56
