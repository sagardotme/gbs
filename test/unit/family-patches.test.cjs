const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const warnings = [];
const framework = {
  autoinject: target => target || (t => t),
  singleton: () => target => target,
  computedFrom: () => () => {}, inject: () => target => target
};
function load(path, name, globals = {}) {
  const source = fs.readFileSync(path, 'utf8');
  const compiled = ts.transpileModule(source, {compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020,
    experimentalDecorators: true, emitDecoratorMetadata: false
  }}).outputText;
  const context = {exports: {}, require: mod => {
    if (mod === 'aurelia-framework') return framework;
    if (mod === 'toastr') return {warning: msg => warnings.push(msg)};
    return {};
  }, console, ...globals};
  vm.runInNewContext(compiled, context);
  return context.exports[name];
}
const MemberEdit = load('src/members/member-edit.ts', 'MemberEdit');
const MemberPicker = load('src/members/member-picker.ts', 'MemberPicker');
const Divorce = load('src/members/divorce.ts', 'Divorce');
const StoryWindow = load('src/stories/story_window.ts', 'StoryWindow');

function makeEditor(parents = {}, ids = {}) {
  const editor = Object.create(MemberEdit.prototype);
  const calls = [], events = [], dialogs = [];
  editor.member = {member_info: {id: 10, gender:'M', ...ids}, family_connections:{parents, spouses:[]}};
  editor.member_info_orig = {...editor.member.member_info};
  editor.api = {call_server_post: (path,data) => {calls.push({path,data}); return Promise.resolve({});}};
  editor.i18n = {tr:key=>key};
  editor.eventAggregator = {publish: (key,data) => events.push({key,data})};
  editor.memberList = {members:{member_list:[]}, get_member_by_id: id=>Promise.resolve({id,gender:'F'})};
  editor.dialog = {open: settings => {dialogs.push(settings); return {whenClosed(fn) {dialogs.callback=fn;}};}};
  return {editor,calls,events,dialogs};
}

test('first and second parents use correct slots; third is blocked including hidden parents', () => {
  warnings.length=0;
  const {editor,dialogs,events}=makeEditor();
  editor.find_parent({},'M');
  assert.equal(dialogs[0].model.gender,'M');
  assert.equal(dialogs[0].model.excluded.has(10),true);
  editor.member.family_connections.parents.pa={id:1};
  editor.member.member_info.father_id=1;
  editor.memberList.members.member_list=[{id:2,gender:'M'}];
  editor.find_parent({},'M');
  assert.equal(dialogs[1].model.excluded.has(1),true);
  dialogs.callback({output:{member_id:2}});
  assert.equal(editor.member.member_info.father2_id,2);
  assert.equal(events[0].data.parent_num,2);
  assert.equal(events[0].data.parent.id,2);
  editor.member.member_info.father2_id=null;
  editor.member.member_info.mother_id=2;
  editor.find_parent({},'F');
  assert.equal(dialogs.length,2);
  assert.equal(warnings.at(-1),'members.two-parents-already');
});

test('Ctrl or Cmd removes the actual last matching parent and updates both model and aliases', async () => {
  for (const key of ['ctrlKey','metaKey']) {
    const one=makeEditor({pa:{id:1},par1:{id:1}},{father_id:1});
    await one.editor.find_parent({[key]:true},'M');
    assert.equal(one.calls[0].data.who,'pa');
    assert.equal(one.editor.member.member_info.father_id,null);
    assert.equal(one.editor.member_info_orig.father_id,null);
    assert.equal(one.editor.member.family_connections.parents.par1,null);
    const two=makeEditor({ma:{id:1},ma2:{id:2},par1:{id:1},par2:{id:2}},{mother_id:1,mother2_id:2});
    await two.editor.find_parent({[key]:true},'F');
    assert.equal(two.calls[0].data.who,'ma2');
    assert.equal(two.editor.member.member_info.mother2_id,null);
    assert.equal(two.editor.member.family_connections.parents.par1.id,1);
    assert.equal(two.editor.member.family_connections.parents.par2,null);
  }
});

test('failed parent removal leaves the original relationship untouched', async () => {
  const {editor}=makeEditor({pa:{id:1}},{father_id:1});
  editor.api.call_server_post=()=>Promise.resolve({error:'failure'});
  await editor.find_parent({ctrlKey:true},'M');
  assert.equal(editor.member.member_info.father_id,1);
  assert.equal(editor.member.family_connections.parents.pa.id,1);
});

test('spouse picker includes all genders and rejects missing gender before saving', async () => {
  const {editor,dialogs}=makeEditor();
  editor.find_spouse({});
  assert.equal(dialogs[0].model.gender,'');
  assert.equal(dialogs[0].model.excluded.has(10),true);
  editor.memberList.get_member_by_id=id=>Promise.resolve({id,gender:''});
  dialogs.callback({output:{member_id:20}});
  await Promise.resolve();
  assert.equal(editor.member.member_info.spouse_id,undefined);
  editor.memberList.get_member_by_id=id=>Promise.resolve({id,gender:'M'});
  dialogs.callback({output:{member_id:20}});
  await Promise.resolve();
  assert.equal(editor.member.member_info.spouse_id,20);
});

test('new spouse can be used before the shared member list refreshes', async () => {
  const {editor,dialogs,events}=makeEditor();
  editor.find_spouse({});
  editor.memberList.get_member_by_id=()=>Promise.resolve(undefined);
  dialogs.callback({output:{member_id:21,new_member:{member_info:{id:21,gender:'F',first_name:'New',last_name:'Member'}}}});
  await Promise.resolve();
  assert.equal(editor.member.member_info.spouse_id,21);
  assert.equal(events[0].data.spouse.name,'New Member');
});

test('new spouse requires an explicit gender without filtering the existing members', async () => {
  const picker=Object.create(MemberPicker.prototype), calls=[];
  Object.assign(picker,{filter:'Name',what:'spouse',gender:'',new_spouse_gender:'',api:{call_server:(url,data)=>{calls.push({url,data});return Promise.resolve(url==='members/member_by_name'?{member_ids:[]}:{member_id:20,member:{}})}},dialogController:{ok(){}}});
  await picker.create_new_member();
  assert.equal(calls.length,0);
  picker.new_spouse_gender='F';
  await picker.create_new_member();
  assert.equal(calls[1].data.gender,'F');
});

test('invalid child parents cancel divorce before looking up a spouse', async () => {
  const dialog=Object.create(Divorce.prototype), calls=[];
  dialog.dialogController={cancel:()=>calls.push('cancel')};
  dialog.member_list={get_member_by_id:id=>{calls.push(id);return Promise.resolve({parent_ids:[1]});}};
  await dialog.activate({member_id:1,mem_id:5,who:'child'});
  assert.equal(calls.join(','),'5,cancel');
});

test('missing spouse cancels divorce without dereferencing missing data', async () => {
  const dialog=Object.create(Divorce.prototype), calls=[];
  dialog.dialogController={cancel:()=>calls.push('cancel')};
  dialog.member_list={get_member_by_id:id=>Promise.resolve(id===1?{first_name:'Name'}:undefined)};
  await dialog.activate({member_id:1,mem_id:2,who:'spouse'});
  assert.equal(calls.join(','),'cancel');
});

test('story editor interface follows the active locale without changing story language', () => {
  const window=Object.create(StoryWindow.prototype);
  window.froala_config={};window.theme={locale:'en',froala_key:()=>''};window.user={user_name:''};window.hide_images=()=>false;
  window.activate({story:{story_text:'',name:'',source:''},edit:true});
  assert.equal(window.froala_config.language,'en');
  const hebrewStory={story_text:'',name:'',source:'',language:'he'};
  window.activate({story:hebrewStory,edit:true});
  assert.equal(window.froala_config.language,'en');
  assert.equal(hebrewStory.language,'he');
  window.theme.locale='he';
  const story={story_text:'',name:'',source:'',language:'en'};
  window.activate({story,edit:true});
  assert.equal(window.froala_config.language,'he');
  assert.equal(story.language,'en');
  window.activate({story:{story_text:'',name:'',source:''},edit:true});
  assert.equal(window.froala_config.language,'he');
});
