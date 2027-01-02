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
bgLo=$50
bgHi=$51
botLo=$52
proj=$53
line1=$54
fdir=$55
nextStage=$56
showMask=$58
stage=$57
nmiFlag=$59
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
 lda #$40
 sta $4017
 jsr wait2
 jsr wait2
 stx nt
 stx strip
 stx stage
 ; Four 8 KB program banks and eight 1 KB graphics banks.
 lda #3
 sta $5100
 sta $5101
 lda #$fe
 sta $5116
 lda #$ff
 sta $5117
 ; Plain name tables, stacked vertically, with no split or extended attributes.
 stx $5104
 stx $5200
 stx bgLo
 stx bgHi
 stx showMask
 lda #$50
 sta $5105
 lda #1
 sta $5130
 lda #<UI
 sta $5124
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
 lda #1
 sta nextStage
 lda #200
 sta line1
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
 ; Two views share three banks. The middle one holds both projections.
 lda view
 lsr
 sta tmp
 lda #0
 ror
 lsr
 lsr
 lsr
 sta proj
 lda tmp
 asl
 adc tmp
 ora #128
 tax
 inx
 stx $5115
 dex
 lda proj
 beq :+
 inx
 inx
: stx $5114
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
 jsr palettes
 jsr dma
 jsr commit
 ; Keep the background on all frame. Some MMC5 carts count lines only then.
 lda #$18
 sta showMask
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
 lda #1
 sta $5130
 lda pose
 sta $5125
 clc
 adc #1
 sta $5126
 lda bgHi
 sta $5130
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
 txa
 pha
 lda #1
 sta nmiFlag
 lda nextStage
 sta stage
 ldx bgLo
 jsr topBanks
 bit $2002
 lda showCtl
 sta $2000
 lda showX
 sta $2005
 lda showY
 sta $2005
 lda showMask
 sta $2001
 lda line1
 sta $5203
 lda #$80
 sta $5204
 lda $5204
 pla
 tax
 pla
 rti
topBanks:
 lda bgHi
 sta $5130
 ; Real MMC5 ignores the second set with 8x8 sprites. Write it first.
 stx $5128
 inx
 stx $5129
 inx
 stx $512a
 inx
 stx $512b
 ldx bgLo
 stx $5120
 inx
 stx $5121
 inx
 stx $5122
 inx
 stx $5123
 rts
; The interrupt arrives at the start of a line. Cycle counts include its
; seven-cycle entry. PPUMASK writes end on cycle 93, near dot 290.
.align 256
irq:
 pha
 txa
 pha
 tya
 pha
 lda $5204
 ldx stage
 nop
 dex
 beq split
 inc $38
 lda #$10
 nop
 nop
 nop
 nop
sync:
 .repeat 21
 nop
 .endrepeat
 sta $2001
 jmp irqDone
; Arrive one line early to leave time for the second bank set.
; The lower tile banks and the wrapped address all change in one hblank:
; banks between dots 241 and 333, the address between dots 257 and 327.
split:
 lda #231
 sta $5203
 lda #2
 sta stage
 lda showV
 sta $2006
 ldy showCol
 .repeat 43
 nop
 .endrepeat
 .repeat 7
 nop
 .endrepeat
 bit $00
 ldx botLo
 stx $5128
 inx
 stx $5129
 inx
 stx $512a
 inx
 stx $512b
 ldx botLo
 lda botLo
 inx
 sta $5120
 stx $5121
 inx
 stx $5122
 sty $2006
 inx
 stx $5123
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
