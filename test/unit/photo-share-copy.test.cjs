const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const logs = [];
const framework = {autoinject: () => target => target, singleton: () => target => target,
  noView: () => target => target, computedFrom: () => () => {}};
const loc = {origin:'https://tol.life', host:'tol.life', pathname:'/jf/aurelia', hash:''};
const absolute = (value, base=loc.origin) => new URL(value,base).href;
let copied = [];
function load(path,name) {
  const code=ts.transpileModule(fs.readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,
    target:ts.ScriptTarget.ES2018,experimentalDecorators:true,emitDecoratorMetadata:false}}).outputText;
  const context={exports:{},URL,location:loc,document:{title:''},setTimeout:()=>0,console:{log(){},warn(){}},require:mod=>{
    if(mod==='aurelia-framework')return framework;
    if(mod==='toastr')return {info:x=>logs.push(['info',x]),error:x=>logs.push(['error',x]),success:x=>logs.push(['success',x])};
    if(mod.endsWith('share-url'))return {absolute_share_url:absolute};
    if(mod.endsWith('dom_utils'))return {copy_link_to_clipboard:text=>{copied.push(text);return Promise.resolve(true)}};
    if(mod.endsWith('environment'))return {default:{baseURL:'https://tol.life'}};
    return {};
  }};
  vm.runInNewContext(code,context);return context.exports[name];
}
const Misc=load('src/services/misc.ts','Misc');
const FullSizePhoto=load('src/photos/full-size-photo.ts','FullSizePhoto');
const UserMode=load('src/user/user-mode.ts','UserMode');
const tick=()=>new Promise(resolve=>setImmediate(resolve));

function makeMisc(){
  const m=Object.create(Misc.prototype), pending=[];
  Object.assign(m,{_url_shortcut:null,url_shortcut_target:null,url_shortcut_loading:false,shortcut_request_id:0,
    api:{call_server_post:(path,data)=>new Promise((resolve,reject)=>pending.push({path,data,resolve,reject}))}});
  return {m,pending};
}

test('switching photos clears stale shortcuts and ignores out-of-order responses',async()=>{
  const {m,pending}=makeMisc();
  m.url_shortcut='https://tol.life/jf/aurelia#/photos/1/*';
  m.url_shortcut='https://tol.life/jf/aurelia#/photos/2/*';
  assert.equal(m.url_shortcut,null);assert.equal(m.url_shortcut_loading,true);
  pending[0].resolve({shortcut:'/jf?key=old&preview=2'});await tick();
  assert.equal(m.url_shortcut,null);
  pending[1].resolve({shortcut:'/jf?key=new&preview=2'});await tick();
  assert.equal(m.url_shortcut,'https://tol.life/jf?key=new&preview=2');
  assert.equal(m.url_shortcut_loading,false);
  m.url_shortcut=null;assert.equal(m.url_shortcut,null);
});

test('failed or invalid shortcut can be retried without copying a stale link',async()=>{
  const {m,pending}=makeMisc();const target='https://tol.life/jf/aurelia#/photos/1/*';
  m.url_shortcut=target;pending[0].resolve({error:'failed'});await tick();
  assert.equal(m.url_shortcut,null);assert.equal(m.url_shortcut_loading,false);
  m.url_shortcut=target;assert.equal(pending.length,2);
  pending[1].resolve({shortcut:'/jf?key=ok&preview=2'});await tick();
  assert.equal(m.url_shortcut,'https://tol.life/jf?key=ok&preview=2');
});

test('photo link icon copies current versioned shortcut, not raw hash or previous photo',async()=>{
  logs.length=0;copied=[];const {m,pending}=makeMisc();
  const photo=Object.create(FullSizePhoto.prototype), selected=[];
  Object.assign(photo,{misc:m,slide:{photo_id:1,side:'front',front:{photo_id:1,src:'https://tol.life/1.jpg'}},
    slide_list:[1,2],list_of_ids:true,router:{generate:(_,{id})=>`#/photos/${id}/*?pop_full_photo=true`},
    user:{set_photo_link:(...args)=>selected.push(args)},i18n:{tr:key=>key}});
  photo.update_active_photo_share_url();
  photo.copy_photo_url({stopPropagation(){}});
  assert.deepEqual(copied,[]);assert.equal(logs.at(-1)[0],'info');
  pending[0].resolve({shortcut:'/jf?key=one&preview=2'});await tick();
  photo.copy_photo_url({stopPropagation(){}});await tick();
  assert.equal(copied[0],'https://tol.life/jf?key=one&preview=2');assert.equal(selected[0][1],1);
  photo.slide={photo_id:2,side:'front',front:{photo_id:2,src:'https://tol.life/2.jpg'}};
  photo.update_active_photo_share_url();photo.copy_photo_url({stopPropagation(){}});
  assert.equal(copied.length,1);
  pending[1].resolve({shortcut:'/jf?key=two&preview=2'});await tick();
  photo.copy_photo_url({stopPropagation(){}});await tick();
  assert.equal(copied[1],'https://tol.life/jf?key=two&preview=2');assert.equal(selected[1][1],2);
});

test('header copy actually copies the prepared link on the click',async()=>{
  logs.length=0;copied=[];const mode=Object.create(UserMode.prototype);
  mode.current_url='https://tol.life/jf?key=one&preview=2';mode.i18n={tr:key=>key};mode.misc={active_photo_share_url:null};
  mode.notify_link_copied();await tick();
  assert.equal(copied[0],mode.current_url);assert.equal(logs.at(-1)[0],'success');
  mode.current_url=null;mode.notify_link_copied();assert.equal(copied.length,1);assert.equal(logs.at(-1)[0],'info');
});

test('header copy never uses the previous photo when the new link is loading',async()=>{
  logs.length=0;copied=[];const mode=Object.create(UserMode.prototype);
  mode.current_url='https://tol.life/jf?key=old&preview=2';mode.i18n={tr:key=>key};
  mode.misc={active_photo_share_url:'photo2',url_shortcut_target:'photo1',url_shortcut:mode.current_url};
  mode.notify_link_copied();assert.equal(copied.length,0);assert.equal(logs.at(-1)[0],'info');
  mode.misc.url_shortcut_target='photo2';mode.misc.url_shortcut='https://tol.life/jf?key=new&preview=2';
  mode.notify_link_copied();await tick();assert.equal(copied[0],'https://tol.life/jf?key=new&preview=2');
});

test('late header shortcut response cannot replace a newer photo',async()=>{
  const mode=Object.create(UserMode.prototype),pending=[];
  Object.assign(mode,{share_request_id:0,i18n:{tr:key=>key},misc:{active_photo_share_url:'photo1',url_shortcut_target:null,url_shortcut:null},
    api:{call_server_post:()=>new Promise(resolve=>pending.push(resolve))}});
  mode.calc_current_info();mode.misc.active_photo_share_url='photo2';mode.calc_current_info();
  pending[1]({shortcut:'/jf?key=new&preview=2'});await tick();
  pending[0]({shortcut:'/jf?key=old&preview=2'});await tick();
  assert.equal(mode.current_url,'https://tol.life/jf?key=new&preview=2');
});
