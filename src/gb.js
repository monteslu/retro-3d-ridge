import {makeProject as handheld} from "./gbc.js";
import {quantize} from "./ridge-tiles.js";
import {match,joinEdges} from "./fit.js";
import {heights} from "./world.js";

// LCDC bit 4 selects $8000 or $9000 for tiles below 128. Indices
// 128–255 always select $8800. Leave $8000–80ff free for the actors.
function pack(tile,bytes,at){
  for(let j=0;j<64;j++){
    const shade=Math.min(3,Math.round(tile[j]/16));
    for(let plane=0;plane<2;plane++)
      bytes[at+(j>>3)*2+plane]|=((shade>>plane)&1)<<(7-(j&7));
  }
}
// The screen's pixels are square, so both axes shrink to one third and trees
// stay round. The world is then 170 lines tall and its last row partly unused.
const ROWS=22, CELLS=ROWS*32;
// Heights, in world pixels, where scenery may hide the shadow, feet, torso and
// head. The program tests bits 0, 1, 3 and 6, or the ones above during a jump.
const rises=[4,12,24,36,44,52,60,72];
function cover(p,i,n,{depth,depthScale,clipSlope}){
  const t=2*Math.PI*n/64;
  const z=Math.sin(t)*(i%32-16)+Math.cos(t)*((i>>5)-16)+depthScale*heights[i]/12;
  let mask=0;
  rises.forEach((rise,bit)=>{
    let hits=0;
    for(const v of [-4,0,4])for(const u of [-4,0,4]){
      const x=p.x+u;
      if(x>=0&&x<768&&depth[(p.y-rise+v)*3072+2*x]>z+0.77+rise*clipSlope)hits++;
    }
    if(hits>=5)mask|=1<<bit;
  });
  return mask;
}
export function makeProject() {
  const tiles=[];
  const shade=v=>Math.max(0,Math.min(3,Math.round(v/16)));
  return handheld({
    cover,
    add(light) {
      for(let y=0;y<ROWS*8;y+=8)for(let x=0;x<256;x+=8){
        const t=new Uint8Array(64);
        for(let j=0;j<64;j++){
          const start=Math.min(509,(y+(j>>3))*3)*768+(x+(j&7))*3;
          let wet=0,w=0,land=0;
          for(let a=0;a<3;a++)for(let b=0;b<3;b++){
            const l=light[start+a*768+b];
            if(l<0){wet++;w-=l;}else land+=l;
          }
          // Dark channels, silver ripples, and a narrow bright bank.
          const v=wet>=5?Math.min(3,4.15-1.22*w/wet):
            Math.max(0,2.85-0.66*land/(9-wet)-0.22*wet);
          const q=Math.round(16*v);
          t[j]=Math.round((q+3*16*shade(q))/4);
        }
        tiles.push(t);
      }
    },
    encode(data) {
      const patterns=Buffer.alloc(2048);
      const shared=quantize(tiles,128).map(t=>t.map(v=>16*shade(v)));
      shared.forEach((t,i)=>pack(t,patterns,i*16));
      for(let n=0;n<64;n++){
        const frame=tiles.slice(n*CELLS,(n+1)*CELLS),base=n*16384;
        const stat=frame.map(t=>match(t,shared)),table=shared.slice();
        // Greedily fit the worst represented contour. A chosen pattern
        // also replaces every other tile it represents more accurately.
        for(let k=0;k<112;k++){
          let worst=0;
          for(let i=1;i<CELLS;i++)if(stat[i].error>stat[worst].error)worst=i;
          const t=frame[worst].map(v=>16*shade(v));
          table.push(t);
          pack(t,data,base+768+k*16);
          for(let i=0;i<CELLS;i++){
            const hit=match(frame[i],[t],stat[i].error);
            if(hit.id===0)stat[i]={id:k+128,error:hit.error};
          }
        }
        stat.forEach(({id},i)=>frame[i].id=id);
        joinEdges(frame,table,32);
        frame.forEach(({id},i)=>data[base+i]=id<128?128+id:id-112);
      }
      return patterns;
    },
  });
}
