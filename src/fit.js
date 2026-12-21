// Compare every candidate against the original pixels. Tile edges carry
// extra weight because discontinuities between neighbors form visible seams.
export function match(tile,atlas,best=Infinity,w=8) {
  let id=-1;
  for(let k=0;k<atlas.length;k++){
    const candidate=atlas[k];
    let sum=0;
    for(let i=0;i<64;i++){
      const d=tile[i]-candidate[i];
      sum+=d*d*(i%w===0||i%w===w-1||i<w||i>=64-w?2:1);
      if(sum>=best)break;
    }
    if(sum<best){id=k;best=sum;}
  }
  return {id,error:best};
}

// Penalize a seam when adjacent tiles invent an edge absent from the source.
// Optimize against a fixed set of neighbors, then sweep back the other way.
export function joinEdges(frame,table,width,w=8){
  for(const reverse of [false,true]){
    for(let k=0;k<frame.length;k++){
      const i=reverse?frame.length-1-k:k,t=frame[i];
      const target=Float32Array.from(t);
      function side(other,start,stride,delta){
        const src=frame[other],actual=table[src.id];
        for(let j=start,n=0;n<(stride===1?w:64/w);j+=stride,n++){
          const adj=j+delta;
          target[j]+=0.65*(actual[adj]-src[adj]);
        }
      }
      if(i%width)side(i-1,0,w,w-1);
      if(i%width!==width-1)side(i+1,w-1,w,1-w);
      if(i>=width)side(i-width,0,1,64-w);
      if(i+width<frame.length)side(i+width,64-w,1,w-64);
      t.id=match(target,table,Infinity,w).id;
    }
  }
}
