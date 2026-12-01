const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const source = fs.readFileSync('src/videos/annotate-video.ts', 'utf8');
const output = ts.transpileModule(source, {compilerOptions: {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2018,
  experimentalDecorators: true, emitDecoratorMetadata: false
}}).outputText;
const framework = {autoinject: () => target => target, singleton: () => target => target, computedFrom: () => () => {}};
const context = {exports: {}, require: name => name === 'aurelia-framework' ? framework : {}, console};
vm.runInNewContext(output, context);
const AnnotateVideo = context.exports.AnnotateVideo;

test('new video discussion uses the video story ID and opens the returned room', async () => {
  const video = Object.create(AnnotateVideo.prototype);
  const requests = [];
  video.video_story = {story_id: 273};
  video.i18n = {tr: () => 'Comments'};
  video.api = {call_server: (url, data) => { requests.push({url, data}); return Promise.resolve({chatroom_id: 456}); }};
  video.create_chatroom();
  await Promise.resolve();
  assert.equal(requests[0].url, 'chats/add_chatroom');
  assert.equal(requests[0].data.story_id, 273);
  assert.equal(video.chatroom_id, 456);
});

test('existing video discussion is loaded from the story', async () => {
  const video = Object.create(AnnotateVideo.prototype);
  Object.assign(video, {
    cuepoints_enabled: false, user: {set_photo_link() {}},
    api: {call_server_post: () => Promise.resolve({video_id: 1, cue_points: [], members: [], video_story: {story_id: 273, chatroom_id: 456}})},
    init_selected_topics() {}, init_photographer() {}
  });
  await video.get_video_info(1);
  assert.equal(video.chatroom_id, 456);
});

test('deleting a discussion disconnects the video story; unsaved stories do not create rooms', () => {
  const video = Object.create(AnnotateVideo.prototype);
  const requests = [];
  video.api = {
    call_server: (...args) => requests.push(args),
    call_server_post: (...args) => requests.push(args)
  };
  video.video_story = {story_id: 'new'};
  video.create_chatroom();
  assert.equal(requests.length, 0);
  video.video_story = {story_id: 273};
  video.chatroom_id = 456;
  video.chatroom_deleted();
  assert.equal(requests[0][0], 'chats/chatroom_deleted');
  assert.equal(requests[0][1].story_id, 273);
  assert.equal(video.chatroom_id, null);
});
