import {makeProject as handheld} from "./gbc.js";
import {quantize} from "./ridge-tiles.js";

// One 224-pattern dictionary for the entire orbit. A view change needs
// only 768 map bytes. Reserve patterns 0–31 for sprites in the same bank.
export function makeProject() {
  const tiles=[];
  return handheld({
    add(light) {
      for(let y=0;y<192;y+=8)for(let x=0;x<256;x+=8){
        const t=new Uint8Array(64);
        for(let j=0;j<64;j++){
          const start=Math.floor((y+(j>>3))*512/192)*768+(x+(j&7))*3;
          let v=0;
          for(let a=0;a<3;a++)for(let b=0;b<3;b++){
            const l=light[start+a*768+b];
            v+=l<0?Math.max(0,3.7+l*0.95):Math.max(0,2.94-l*0.69);
          }
          t[j]=Math.round(16*v/9);
        }
        tiles.push(t);
      }
    },
    encode(data) {
      const patterns=Buffer.alloc(3584);
      quantize(tiles,224).forEach((tile,i)=>{
        for(let j=0;j<64;j++){
          const shade=Math.min(3,Math.round(tile[j]/16));
          for(let plane=0;plane<2;plane++)
            patterns[i*16+(j>>3)*2+plane]|=((shade>>plane)&1)<<(7-(j&7));
        }
      });
      tiles.forEach((t,i)=>data[Math.floor(i/768)*16384+i%768]=32+t.id);
      return patterns;
    },
  });
}
