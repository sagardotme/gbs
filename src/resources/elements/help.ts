import { bindable, bindingMode } from 'aurelia-framework';

// The "?" popovers were retired: site help is the chat assistant
// (static/chat/tol-help-chat.js). The bindables are kept so every
// existing <help topic="..."> tag still binds; the element renders
// nothing and makes no help/get_help server calls.
export class HelpCustomElement {
    @bindable topic;
    @bindable position = 'top';
    @bindable({ defaultBindingMode: bindingMode.twoWay }) params;
    @bindable icon = 'question';
}
