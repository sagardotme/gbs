const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

test('chat receives explicit off flags for unset features without changing the site config', async () => {
    const config = {
        quick_upload_button: null,
        terms_enabled: null,
        support_audio: true,
        enable_auto_registration: false,
        enable_cuepoints: 'unexpected',
        cover_photo: '/cover.jpg'
    };
    const code = ts.transpileModule(fs.readFileSync('src/services/user.ts', 'utf8'), {
        compilerOptions: {module: ts.ModuleKind.CommonJS, experimentalDecorators: true}
    }).outputText;
    const decorator = () => () => {};
    const context = {
        exports: {},
        window: {},
        require: name => name === 'aurelia-framework'
            ? {autoinject: decorator, singleton: decorator, noView: decorator, computedFrom: decorator}
            : {}
    };
    vm.runInNewContext(code, context);
    const user = Object.create(context.exports.User.prototype);
    user.api = {call_server: async () => ({config})};

    await user.readConfiguration();

    const flags = context.window.__tol_site_config;
    assert.equal(flags.quick_upload_button, false);
    assert.equal(flags.terms_enabled, false);
    assert.equal(flags.enable_books, false);
    assert.equal(flags.support_audio, true);
    assert.equal(flags.enable_auto_registration, false);
    assert.ok(!Object.hasOwn(flags, 'enable_cuepoints'));
    assert.ok(!Object.hasOwn(flags, 'cover_photo'));
    assert.equal(user.config.quick_upload_button, null);
});
