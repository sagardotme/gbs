const assert=require('node:assert/strict');
const fs=require('node:fs');
const test=require('node:test');
const vm=require('node:vm');
const ts=require('typescript');

function load(copyResult,clipboard){
  const output=ts.transpileModule(fs.readFileSync('src/services/dom_utils.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
  const removed=[];
  const document={body:{appendChild(el){el.parentNode=this},removeChild(el){removed.push(el);el.parentNode=null}},
    createElement(){return {style:{},select(){}}},execCommand(cmd){return cmd==='Copy'?copyResult:true}};
  const context={exports:{},document,navigator:{clipboard},Promise};vm.runInNewContext(output,context);
  return {api:context.exports,removed};
}

test('clipboard copy reports success and cleans up its input',async()=>{
  const {api,removed}=load(true);assert.equal(await api.copy_link_to_clipboard('https://tol.life/jf?key=1&preview=2'),true);assert.equal(removed.length,1);
});

test('clipboard API is used when the legacy copy command fails',async()=>{
  const values=[];const {api}=load(false,{writeText:text=>{values.push(text);return Promise.resolve()}});
  assert.equal(await api.copy_link_to_clipboard('a link'),true);assert.equal(values[0],'a link');
});

test('clipboard failure is reported instead of claiming success',async()=>{
  const {api}=load(false,{writeText:()=>Promise.reject(new Error('denied'))});
  assert.equal(await api.copy_link_to_clipboard('a link'),false);
});
