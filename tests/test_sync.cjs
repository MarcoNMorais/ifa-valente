const fs = require('fs');
const vm = require('vm');
const assert = require('assert');
const source = fs.readFileSync('CIS/enhancements.js','utf8').split("$('#filaTable').addEventListener")[0];
const clone = x => JSON.parse(JSON.stringify(x));
const initial = {pacientes:[{id:'1',nome:'Um'},{id:'2',nome:'Dois'}],procedimentos:[],codigos:[],locais:[],users:[],logs:[]};
let server=clone(initial), revision=1, offline=false, writes=0;
function createClient() {
 const nodes=new Map();
 let editing=false;
 const node=k=>{if(!nodes.has(k)) nodes.set(k,{style:{},className:'',classList:{add(){},remove(){},contains(){return k==='#dashboard'&&!editing}},prepend(){},textContent:'',value:''});return nodes.get(k);};
 const ctx={document:{createElement:()=>node('panel')},$:node,window:{addEventListener(){}},
   currentUser:{role:'regulador'},CIS_API_BASE:'/api/cis',serverSyncReady:true,serverSaveTimer:null,
   data:clone(initial), normalizeUsers:x=>x, normalizePacientes:x=>x,
   statePayload(){return clone(ctx.data);},applyStatePayload(data){ctx.data=clone(data);},
   renderAll(){},toast(){},setInterval(){},setTimeout(){},clearTimeout(){},
   persistLocalOnly(){},persistAll(){},scheduleServerSave(){},saveStateToServer(){},save(){},login(){},logout(){},initDataStorage(){},
   fetch:async(path,options={})=>{
    if(offline) throw new Error('Rede indisponível');
    if(path.endsWith('/revisao')) return {ok:true,json:async()=>({ok:true,revision:String(revision)})};
    if(path.endsWith('/dados')) return {ok:true,json:async()=>({ok:true,data:clone(server),revision:String(revision)})};
    if(path.endsWith('/salvar')){
     if(options.headers['If-Match']!==String(revision))return {ok:false,status:409,json:async()=>({erro:'Conflito'})};
     server=JSON.parse(options.body);revision++;writes++;
     return {ok:true,json:async()=>({revision:String(revision),users:[]})};
    }
    throw Error('Endpoint inesperado');
   }};
 ctx.setEditing=value=>{editing=value;};vm.createContext(ctx);vm.runInContext(source,ctx);
 vm.runInContext("cisRevision='1'; cisSetBase();",ctx);
 return ctx;
}
(async()=>{
 const a=createClient(),b=createClient();
 a.data.pacientes[0].nome='Um alterado';a.persistAll();assert.equal(await a.saveStateToServer(),true);
 b.data.pacientes[1].nome='Dois alterado';b.persistAll();assert.equal(await b.saveStateToServer(),true);
 assert.deepStrictEqual(server.pacientes.map(p=>p.nome),['Um alterado','Dois alterado']);
 a.setEditing(true);await a.cisRefresh();assert.equal(a.data.pacientes[1].nome,'Dois');
 a.setEditing(false);await a.cisRefresh();assert.equal(a.data.pacientes[1].nome,'Dois alterado');
 const previous=clone(server);a.data.pacientes[0].nome='Alteração A';a.persistAll();assert.equal(await a.saveStateToServer(),true);
 b.data.pacientes[0].nome='Alteração B';b.persistAll();assert.equal(await b.saveStateToServer(),false);
 assert.equal(server.pacientes[0].nome,'Alteração A');assert.equal(b.data.pacientes[0].nome,'Alteração B');
 assert.match(b.$('#cisSync').textContent,/NÃO SALVO/);await b.cisRefresh();assert.equal(b.data.pacientes[0].nome,'Alteração B');
 const count=writes;assert.equal(await b.saveStateToServer(),false);assert.equal(writes,count);
 const c=createClient();vm.runInContext(`cisRevision='${revision}';`,c);c.data=clone(server);vm.runInContext('cisSetBase()',c);
 c.data.pacientes[1].nome='Pendente offline';c.persistAll();offline=true;assert.equal(await c.saveStateToServer(),false);assert.equal(c.data.pacientes[1].nome,'Pendente offline');offline=false;
 assert.equal(await c.saveStateToServer(),true);assert.equal(server.pacientes[1].nome,'Pendente offline');
 console.log('Dois usuários: conciliação, atualização, conflito e recuperação após falha de rede passaram.');
})().catch(error=>{console.error(error);process.exitCode=1;});
