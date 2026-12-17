// Use romdev's registered tools to play the built media and capture native frames.
import {resolve,join} from "node:path";
import {pathToFileURL} from "node:url";
import {mkdir} from "node:fs/promises";
import assert from "node:assert/strict";
import {route,cell,points,heights} from "../src/world.js";
import systems from "../systems.json" with {type:"json"};
const platform=process.argv[2], amiga=platform==="amiga", info=systems[platform];
if (!["gb","amiga"].includes(platform)) throw Error("Choose gb or amiga");
const tools=process.env.ROMDEVTOOLS_DIR ? pathToFileURL(resolve(process.env.ROMDEVTOOLS_DIR)+"/") : new URL("./",import.meta.resolve("romdevtools/package.json"));
const {buildToolRegistry,runTool}=await import(new URL("src/http/tool-registry.js",tools));
const {clearHost}=await import(new URL("src/mcp/state.js",tools));
const key="ridge-"+platform, registry=buildToolRegistry(key);
const out=resolve("screenshots",platform);
await mkdir(out,{recursive:true});
async function call(name,args){
 const r=await runTool(registry.get(name),args,key);
 if(!r.ok)throw Error(r.error);
 return r.result;
}
const step=(frames,...keys)=>({frames,input:{ports:[Object.fromEntries(keys.map(k=>[k,true]))]}});
const seq=(...steps)=>call("input",{op:"sequence",steps});
async function state(){
 return (await call("memory",{op:"read",region:"system_ram",offset:amiga?0x30000:16,length:16,inline:true})).hex;
}
async function shot(name){
 console.log(name,await state());

 await call("frame",{op:"screenshot",path:join(out,name+".png")});
}
async function play(){
 await call("loadMedia",{platform,path:resolve("build/Ridge-"+platform+"."+info.format)});
 await seq(step(amiga?1600:150));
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
try {await play();} finally {await clearHost(key);}
