import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
test('reprodução travada fica local e falha de armazenamento suspende downloads',async()=>{
 const nodes={},timers=[];const element=()=>({textContent:'',hidden:false,muted:false,currentTime:0,play(){return Promise.resolve()},pause(){}});
 const ctx={TVCaptionView:{attach(){}},document:{getElementById:id=>nodes[id]||(nodes[id]=element()),addEventListener(){},body:{classList:{add(){},remove(){}}}},navigator:{},indexedDB:{open(){return{}}},URL:{revokeObjectURL(){}},Date,setTimeout(fn,ms){if(ms===20000)timers.push(fn);return timers.length},clearTimeout(){},setInterval(){}};
 vm.createContext(ctx);vm.runInContext(await readFile(new URL('../public/player.js',import.meta.url),'utf8'),ctx);
 vm.runInContext("urls.set('id-1','blob:test');config.playlist=['id-1'];next()",ctx);assert.equal(nodes.video.src,'blob:test');await Promise.resolve();timers[0]();assert.equal(nodes.video.src,'blob:test');
 assert.equal(vm.runInContext("failures.has('id-1')",ctx),true);
 let downloads=0;
 ctx.fetch=async()=>{downloads++;return {ok:true,blob:async()=>({size:10})};};
 ctx.store=async()=>{throw Error('disco cheio');};
 const download=()=>vm.runInContext("downloadVideo({id:'novo',size:10,url:'/TV/media/novo'})",ctx);
 await assert.rejects(download(),/disco cheio/);
 assert.equal(await download(),null);
 assert.equal(downloads,1);
});

