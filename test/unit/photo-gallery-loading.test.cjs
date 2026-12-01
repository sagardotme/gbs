const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const source = fs.readFileSync(path.join(__dirname, '../../src/photos/photos.ts'), 'utf8');
const output = ts.transpileModule(source, {compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2018,
    experimentalDecorators: true,
    emitDecoratorMetadata: false
}}).outputText;
const framework = {
    autoinject: () => target => target,
    singleton: () => target => target,
    computedFrom: () => () => {}
};
const context = {
    exports: {},
    require: name => name === 'aurelia-framework' ? framework : {},
    console: {warn: () => {}, log: () => {}}
};
vm.runInNewContext(output, context);
const Photos = context.exports.Photos;

function makeGallery(result, order = 'random-order') {
    const gallery = Object.create(Photos.prototype);
    const requests = [];
    Object.assign(gallery, {
        params: {selected_order_option: order, last_photo_id: null, last_photo_date: null},
        photo_limit: 2, photo_query_token: 1, photo_page: 1, photo_page_loading: false,
        photo_has_more: true, photo_render_limit: order === 'random-order' ? 2 : 9999,
        all_photo_records_loaded: false, photo_load_failed: false,
        loaded_photo_pages: new Set(), loaded_photo_ids: new Set(), selected_photos: new Set(),
        photo_list: [], total_photos: 0, theme: {rtltr: 'ltr'},
        api: {call_server_post: (url, request) => {
            requests.push({url, request});
            return Promise.resolve(result);
        }}
    });
    gallery.scroll_area = {querySelectorAll: () => ({length: gallery.photo_render_limit})};
    return {gallery, requests};
}

test('random gallery fetches all records once and reveals them without another request', async () => {
    const items = [1, 2, 3].map(photo_id => ({photo_id, title: 'Photo'}));
    const {gallery, requests} = makeGallery({photo_list: items, total_photos: 3});
    await gallery.load_photo_page(1, true, 1);
    assert.equal(requests.length, 1);
    assert.equal(requests[0].request.limit, Number.MAX_SAFE_INTEGER);
    assert.equal(requests[0].request.full_photo_records, true);
    assert.equal(gallery.photo_list.length, 3);
    assert.equal(gallery.all_photo_records_loaded, true);
    assert.equal(gallery.photo_has_more, false);
    let refreshes = 0;
    gallery.refresh_scroll_observer = () => { refreshes++; };
    gallery.load_next_photo_page_if_needed();
    assert.equal(gallery.photo_render_limit, 3);
    assert.equal(refreshes, 1);
    assert.equal(requests.length, 1);
});

test('an incomplete full-list response is reported and does not replace the existing list', async () => {
    const {gallery} = makeGallery({photo_list: [{photo_id: 1, title: 'Photo'}], total_photos: 3});
    gallery.photo_list = [{photo_id: 99}];
    await gallery.load_photo_page(1, true, 1);
    assert.equal(gallery.photo_load_failed, true);
    assert.equal(gallery.all_photo_records_loaded, false);
    assert.equal(gallery.photo_list[0].photo_id, 99);
});

test('a filtered list with no more visible matches does not repeatedly expand', () => {
    const {gallery, requests} = makeGallery({photo_list: [], total_photos: 0});
    gallery.photo_list = [{photo_id: 1}, {photo_id: 2}, {photo_id: 3}];
    gallery.all_photo_records_loaded = true;
    gallery.scroll_area = {querySelectorAll: () => ({length: 1})};
    gallery.load_next_photo_page_if_needed();
    assert.equal(gallery.photo_render_limit, 2);
    assert.equal(requests.length, 0);
});

test('manual sort modes retain their existing page-sized request', async () => {
    const {gallery, requests} = makeGallery({photo_list: [{photo_id: 1, title: 'Photo'}], total_photos: 1}, 'upload-time-order');
    await gallery.load_photo_page(1, true, 1);
    assert.equal(requests[0].request.limit, 2);
    assert.equal(requests[0].request.full_photo_records, undefined);
    assert.equal(gallery.all_photo_records_loaded, false);
    assert.equal(gallery.photo_render_limit, 9999);
});

test('a response from an older query does not replace the current gallery', async () => {
    const {gallery} = makeGallery(null);
    let finish;
    gallery.api.call_server_post = () => new Promise(resolve => { finish = resolve; });
    gallery.photo_list = [{photo_id: 99}];
    const request = gallery.load_photo_page(1, true, 1);
    gallery.photo_query_token = 2;
    finish({photo_list: [{photo_id: 1, title: 'Old'}], total_photos: 1});
    await request;
    assert.equal(gallery.photo_list[0].photo_id, 99);
    assert.equal(gallery.all_photo_records_loaded, false);
});
