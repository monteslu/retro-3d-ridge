// Use romdev's registered tools to play the built media and capture native frames.
import {server} from "./server.js";
import {resolve,join} from "node:path";
import {pathToFileURL} from "node:url";
import {mkdir,readFile} from "node:fs/promises";
import assert from "node:assert/strict";
import {route,cell,points,heights} from "../src/world.js";
import systems from "../systems.json" with {type:"json"};
const platform=process.argv[2], amiga=platform==="amiga", info=systems[platform];
if (!["gb","amiga","sms"].includes(platform)) throw Error("Choose gb, amiga, or sms");
const tools=process.env.ROMDEVTOOLS_DIR ? pathToFileURL(resolve(process.env.ROMDEVTOOLS_DIR)+"/") : new URL("./",import.meta.resolve("romdevtools/package.json"));
const {buildToolRegistry,runTool}=await import(new URL("src/http/tool-registry.js",tools));
const {clearHost}=await import(new URL("src/mcp/state.js",tools));
const key="ridge-"+platform, http=server(key), registry=http?null:buildToolRegistry(key);
const out=resolve("screenshots",platform);
await mkdir(out,{recursive:true});
async function call(name,args){
 if(http)return http(name,args);
 const r=await runTool(registry.get(name),args,key);
 if(!r.ok)throw Error(r.error);
 return r.result;
}
const step=(frames,...keys)=>({frames,input:{ports:[Object.fromEntries(keys.map(k=>[k,true]))]}});
const seq=(...steps)=>call("input",{op:"sequence",steps});
async function state(){
 return (await call("memory",{op:"read",region:"system_ram",offset:platform==="sms"?256:amiga?0x30000:16,length:16,inline:true})).hex;
}
async function shot(name){
 console.log(name,await state());

 await call("frame",{op:"screenshot",path:join(out,name+".png")});
}
async function play(){
 await call("loadMedia",{platform,path:resolve("build/Ridge-"+platform+"."+info.format)});
 await seq(step(amiga?1600:150));
 if(platform==="sms")return playSMS();
 if(process.argv.includes("--video")){
   const path=resolve("build/Ridge-"+platform+".mp4");
   const walk=route().slice(0,36).flatMap(dir=>amiga?[step(5,dir),step(15)]:[step(8,dir)]);
   const steps=[step(32),step(amiga?277:318,...(amiga?["b","right"]:["b"])),step(30),
     step(6,amiga?"b":"a"),step(amiga?60:28),...walk,step(28),
     step(amiga?270:320,...(amiga?["b","left"]:["select"])),step(32)];
   const result=await call("frame",{op:"video",steps,frames:steps.reduce((a,b)=>a+b.frames,0),
     path,video:{scale:amiga?1:4,crf:16,preset:"veryfast"}});
   console.log(path,JSON.stringify(result).slice(0,550),await state());
   return;
 }
 await shot("start");
 const jump=amiga?"b":"a";
 await seq(step(amiga?27:10,jump));
 await shot("jump");
 await seq(step(60));
 const turn=amiga?["b","right"]:["b"];
 const yaw=async()=>parseInt((await state()).slice(amiga?8:4,amiga?12:6),16);
 let angle=0;
 const changes=[];
 for(let i=1;changes.length<info.views&&i<500;i++){
   await seq(step(1,...turn));
   const y=await yaw();
   if(y!==angle){
     assert.equal(y,(angle+1)%info.views);
     angle=y;changes.push(i);
     if(y===info.views/4)await shot("orbit");
   }
 }
 console.log("angle changes",changes);
 assert.equal(changes.length,info.views);
 await seq(...(amiga?[step(30,"b","down"),step(16)]:[step(24)]));
 assert.equal(await yaw(),0);
 let expected=cell(points[0]);
 for(const [i,dir] of route().entries()){
   expected+=({up:-32,down:32,left:-1,right:1})[dir];
   await seq(...(amiga?[step(5,dir),step(15)]:[step(8,dir)]));
   const b=Buffer.from(await state(),"hex");
   const at=amiga?b.readUInt16BE(0):b.readUInt16LE(0);
   assert.equal(at,expected,"move "+i+" "+dir+" "+b.toString("hex"));
   if(i===18){assert.equal(heights[at],0);await shot("water");}
 }
 await seq(step(32));
 assert.equal(Buffer.from(await state(),"hex")[3],127);
 await shot("finish");
}
try {await play();} finally {if(http)await http("host",{op:"shutdown"});else await clearHost(key);}

async function playSMS(){
 const ram=async()=>Buffer.from(await state(),"hex");
 const walk=route();
 if(process.argv.includes("--video")){
   const steps=[step(36),step(8,"b"),step(24),step(384,"a"),step(16)];
   for(const [i,dir] of walk.entries()){
     if(i===19)steps.push(step(10),step(8,"b"),step(24));
     if(i===65)steps.push(step(384,"a","left"),step(12));
     steps.push(step(8,dir));
   }
   steps.push(step(75));
   const video=await call("frame",{op:"video",steps,frames:steps.reduce((n,s)=>n+s.frames,0),
     path:resolve("build/Ridge-sms.mp4"),video:{scale:4,crf:15,preset:"veryfast"}});
   console.log(video.path,video.duration,video.audio?.peak);
   assert.equal(video.audio.silent,false);
   assert.equal((await ram())[1],127);
   return;
 }
 // On a settled frame, check the VDP's wrapping viewport against the
 // source map, including partially visible tiles on the far edges.
 const cart=await readFile(resolve("build/Ridge-sms.sms"));
 async function checkCamera(){
   const b=await ram(),angle=b[0],at=b.readUInt16LE(2);
   const x=b.readUInt16LE(8),y=b.readUInt16LE(10);
   const loc=66*16384+angle*8192+at*2;
   assert.equal(x,Math.max(0,Math.min(511,cart.readUInt16LE(loc)-132)));
   assert.equal(y,Math.max(0,Math.min(319,cart.readUInt16LE(loc+2048)-108)));
   const read=async(region,offset,length)=>Buffer.from((await call("memory",
     {op:"read",region,offset,length,inline:true})).hex,"hex");
   const regs=await read("sms_vdp_regs",0,11);
   const map=await read("sms_vram",(regs[2]&2)?0x3800:0x3000,1792);
   const base=(angle+2)*16384+1536;
   for(let row=y>>3;row<=((y+191)>>3);row++){
     for(let col=(x>>3)+1;col<=((x+255)>>3);col++){
       const u=((col*8-x-regs[8])&255)>>3;
       const v=((row*8-y+regs[9]+224)%224)>>3;
       assert.equal(map.readUInt16LE(v*64+u*2),cart.readUInt16LE(base+row*192+col*2),
         "camera angle "+angle+" map tile "+col+","+row);
     }
   }
 }
 await checkCamera();
 await shot("start");
 for(const reverse of [false,true]){
   for(let i=1;i<=64;i++){
     await seq(step(6,...(reverse?["a","left"]:["a"])));
     assert.equal((await ram())[0],(reverse?64-i:i)%64);
     if(i===16&&!reverse){await seq(step(2));await checkCamera();await shot("orbit");}
   }
   await seq(step(8));
 }
 await seq(step(12,"b"));
 assert.ok((await ram())[4]>0);
 await shot("jump");
 await seq(step(20));
 let expected=cell(points[0]),covered=false;
 for(const [i,dir] of walk.entries()){
   expected+=({up:-32,down:32,left:-1,right:1})[dir];
   await seq(step(8,dir));
   const b=await ram();
   assert.equal(b.readUInt16LE(2),expected,"move "+i);
   if(i%10===0 || i===18){await seq(step(2));await checkCamera();}
   if(i===18){
     assert.equal(b[6],1);
     await shot("water");
   }
   if(!covered&&(b[7]&74)===2){
     covered=true;
     await shot("cover");
   }
 }
 assert.ok(covered);
 await seq(step(60));
 assert.equal((await ram())[1],127);
 await shot("finish");
 await seq(step(8,"a","b"),step(24));
 const b=await ram();
 assert.equal(b.readUInt16LE(2),cell(points[0]));
 assert.equal(b[1],0);
 console.log("SMS both orbits, jump, cover, water, all pickups and reset passed");
}
