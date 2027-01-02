import {display} from "./display.js";
import {target} from "./targets.js";
// Use romdev's registered tools to play the built media and capture native frames.
import {server} from "./server.js";
import {resolve,join} from "node:path";
import {pathToFileURL} from "node:url";
import {mkdir,readFile} from "node:fs/promises";
import assert from "node:assert/strict";
import {route,cell,points,heights} from "../src/world.js";
import systems from "../systems.json" with {type:"json"};
const platform=process.argv[2], amiga=platform==="amiga", info=systems[platform];
const riverPorts=["atari5200","gametank","msx","msx2","mac","maccolor","gba","nes","nesmmc3","nesn8","snes","genesis","gbc","c64","atari7800","pce","lynx"];
if (!["gb","amiga","atari2600","sms","gg",...riverPorts].includes(platform)) throw Error("Unsupported playback target "+platform);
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
 return (await call("memory",{op:"read",region:"system_ram",offset:["sms","gg"].includes(platform)?256:amiga?0x30000:platform==="atari2600"?0:16,length:16,inline:true})).hex;
}
async function shot(name){
 console.log(name,await state());

 await call("frame",{op:"screenshot",path:join(out,name+".png")});
}
async function play2600(){
 const ram=async()=>Buffer.from(await state(),"hex");
 const quarter=info.views*info.framesPerView/4;
 const moves=route();
 if(process.argv.includes("--video")){
   const steps=[step(18),...moves.slice(0,3).map(d=>step(16,d)),step(4),
     step(4*quarter,"b","right"),step(7),step(9,"b"),step(35)];
   // Rotate the stick axes after each quarter turn to follow the same route.
   const compass=["down","right","up","left"];
   let turns=0;
   for(const [i,dir] of moves.entries()){
     if(i<3)continue;
     if([15,36,62,88].includes(i)){
       steps.push(step(6),step(quarter,"b","left"),step(6));
       turns++;
     }
     if(i===48 || i===80)steps.push(step(9,"b"),step(32));
     steps.push(step(16,compass[(compass.indexOf(dir)+turns)%4]));
   }
   steps.push(step(65));
   const result=await call("frame",{op:"video",steps,frames:steps.reduce((n,s)=>n+s.frames,0),
     path:resolve("build/Ridge-atari2600-native.mp4"),video:{scale:4,crf:15,preset:"veryfast"}});
   assert.equal(result.audio.silent,false);
   assert.equal((await ram())[6],127);
   console.log(result.path,result.duration,"all seven crystals");
   return;
 }
 await shot("start");
 for(const dir of ["right","left"]){
   for(let i=1;i<=info.views;i++){
     await seq(step(info.framesPerView,"b",dir));
     if(dir==="right" && i===info.views/4)await shot("orbit");
     assert.equal((await ram())[0],(dir==="right"?i:info.views-i)%info.views);
   }
   await seq(step(4));
 }
 await seq(step(32,"down"),step(32,"left"));
 assert.equal((await ram())[3],0);
 await shot("water");
 await seq(step(18,"b"));
 assert.ok((await ram())[4]>0);
 await shot("jump");
 await seq(step(32),step(4,"start"),step(30));
 let expected=cell(points[0]);
 assert.equal((await ram()).readUInt16LE(1),expected);
 for(const dir of moves){
   expected+=({up:-32,down:32,left:-1,right:1})[dir];
   await seq(step(info.stepFrames,dir));
   const b=await ram();
   assert.equal(b.readUInt16LE(1),expected);
   assert.equal(b[3],heights[expected]);
 }
 await seq(step(60));
 assert.equal((await ram())[6],127);
 await shot("finish");
}
async function play(){
 const machine=target(platform);
 await call("loadMedia",{platform:machine.platform,...machine.load,path:resolve("build/Ridge-"+platform+"."+info.format)});
 await seq(step(machine.boot));
 if(platform==="atari2600")return play2600();
 if(["sms","gg"].includes(platform))return playSMS();
 if(riverPorts.includes(platform)){
   const {river}=await import("./river.js");
   return river({platform,info,step,seq,call,out,video:process.argv.includes("--video")});
 }
 if(process.argv.includes("--video")){
   const path=resolve("build/Ridge-"+platform+".mp4");
   const walk=route().slice(0,36).flatMap(dir=>amiga?[step(5,dir),step(15)]:[step(8,dir)]);
   const steps=[step(32),step(amiga?128:318,...(amiga?["b","right"]:["b"])),step(30),
     step(6,amiga?"b":"a"),step(amiga?60:28),...walk,step(28),
     step(amiga?128:320,...(amiga?["b","left"]:["select"])),step(32)];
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
try {await play(); display(platform,out,process.argv.includes("--video"));} finally {if(http)await http("host",{op:"shutdown"});else await clearHost(key);}

async function playSMS(){
 const ram=async()=>Buffer.from(await state(),"hex");
 const walk=route();
 const orbit=info.views*info.framesPerView;
 if(process.argv.includes("--video")){
   const steps=[step(36),step(8,"b"),step(24),step(orbit,"a"),step(16)];
   for(const [i,dir] of walk.entries()){
     if(i===19)steps.push(step(10),step(8,"b"),step(24));
     if(i===65)steps.push(step(orbit,"a","left"),step(12));
     steps.push(step(8,dir));
   }
   steps.push(step(75));
   const video=await call("frame",{op:"video",steps,frames:steps.reduce((n,s)=>n+s.frames,0),
     path:resolve("build/Ridge-"+platform+".mp4"),video:{scale:4,crf:15,preset:"veryfast"}});
   console.log(video.path,video.duration,video.audio?.peak);
   assert.equal(video.audio.silent,false);
   assert.equal((await ram())[1],127);
   return;
 }
 // On a settled frame, check the VDP's wrapping viewport against the
 // source map, including partially visible tiles on the far edges.
 const cart=await readFile(resolve("build/Ridge-"+platform+"."+info.format));
 async function checkCamera(){
   const b=await ram(),angle=b[0],at=b.readUInt16LE(2);
   const x=b.readUInt16LE(8),y=b.readUInt16LE(10);
   const loc=(info.views+2)*16384+angle*8192+at*2;
   assert.equal(x,Math.max(0,Math.min(511,cart.readUInt16LE(loc)-132)));
   assert.equal(y,Math.max(0,Math.min(319,cart.readUInt16LE(loc+2048)-108)));
   const read=async(region,offset,length)=>Buffer.from((await call("memory",
     {op:"read",region,offset,length,inline:true})).hex,"hex");
   const regs=platform==="gg"?[,,(angle&1)?255:253,,,,,,b[12],b[13]]:await read("sms_vdp_regs",0,11);
   const map=await read(platform==="gg"?"gg_vram":"sms_vram",(regs[2]&2)?0x3800:0x3000,1792);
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
   // Check at short intervals without issuing a separate request for
   // every frame on a shared server. The RAM frame counter catches stalls.
   const turn=reverse?["a","left"]:["a"];
   for(let i=0;i<info.views;){
     const n=i===0?1:Math.min(8-i%8,info.views-i);
     const before=await ram();
     await seq(step(info.framesPerView*n,...turn));
     const b=await ram();
     i+=n;
     assert.equal((b[5]-before[5])&255,info.framesPerView*n);
     assert.equal(b[0],(reverse?info.views-i:i)%info.views);
     if(i%(info.views/4)===0){
       await seq(step(2));
       await checkCamera();
       if(i===info.views/4&&!reverse)await shot("orbit");
     }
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
 console.log(platform,"both orbits, jump, cover, water, all pickups and reset passed");
}
