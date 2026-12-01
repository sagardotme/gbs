import { autoinject } from 'aurelia-framework';
import { Router } from 'aurelia-router';
import { I18N } from 'aurelia-i18n';
import { MemberGateway } from '../services/gateway';
import { User } from "../services/user";
import { Misc } from '../services/misc';
import { EventAggregator } from 'aurelia-event-aggregator';
import { DialogService } from 'aurelia-dialog';
import { computedFrom } from 'aurelia-framework';
import { MemberPicker } from "./member-picker";
import { MemberList } from '../services/member_list';
import * as toastr from 'toastr';

@autoinject()
export class MemberEdit {
    user;
    eventAggregator;
    api;
    router;
    i18n;
    member;
    memberList;
    members;
    member_info_orig;
    life_story_orig;
    dialog;
    update_info = '';
    misc;
    date_of_birth_valid = "";
    date_of_death_valid = "";
    check_before_saving = false;

    constructor(user: User, eventAggregator: EventAggregator, api: MemberGateway, router: Router, i18n: I18N, dialog: DialogService, memberList: MemberList, misc: Misc) {
        this.user = user;
        this.eventAggregator = eventAggregator;
        this.api = api;
        this.router = router;
        this.i18n = i18n;
        this.misc = misc;
        this.eventAggregator.subscribe('EditModeChange', payload => { this.user = payload });
        this.eventAggregator.subscribe('EditorContentChanged', () => { this.handle_editor_changed() });
        this.dialog = dialog;
        this.memberList = memberList;
        this.memberList.getMemberList().then(members => {
            this.members = members;
        });
    }

    activate(model) {
        this.member = model.member;
        const m = this.member.member_info;
        this.member_info_orig = this.misc.deepClone(m);
        if (this.user.privileges.DATA_AUDITOR)
            m.approved = true;
        this.life_story_orig = this.member.story_info.story_text.slice();
        if (this.user.privileges.DATA_AUDITOR && m.updater_id) {
            let s = ' ' + this.i18n.tr('members.updated-on-date') + ' ';
            this.update_info = m.updater_name + s + m.update_time;
        } else {
            this.update_info = "";
        }
    }

    @computedFrom('member.member_info.first_name', 'member.member_info.last_name', 'member.member_info.former_last_name', 'member.member_info.former_first_name',
        'member.member_info.placeofbirth', 'member.member_info.place_of_death', 'member.member_info.nickname', 'member.member_info.mother_id', 'member.member_info.father_id',
        'member.member_info.date_of_birth.date', 'member.member_info.date_of_death.date', 'member.member_info.cause_of_death',
        'member.member_info.gender', 'member.story_info.life_story', 'member.member_info.visibility', 'member.member_info.approved', 'member.member_info.title',
        'member.member_info.spouse_id')
    get dirty_info() {
        let dirty = JSON.stringify(this.member.member_info) != JSON.stringify(this.member_info_orig);
        this.eventAggregator.publish('DirtyInfo', dirty);
        return dirty;
    }

    prev_member() {
        this.handle_member(this.member.member_info.id, 'prev');
    }

    next_member() {
        this.handle_member(this.member.member_info.id, 'next');
    }

    handle_member(member_id, direction) {
        if (this.dirty_info) return;
        let dif = direction == "next" ? +1 : -1;
        let member_idx = this.members.member_list.findIndex(mem => mem.id == member_id);
        let n = this.members.member_list.length;
        member_idx = (member_idx + n + dif) % n;
        member_id = this.members.member_list[member_idx].id;
        this.router.navigateToRoute('member-details', { id: member_id, keywords: "" });
    }

    cancel_edit_mode() {
        this.member.member_info = this.misc.deepClone(this.member_info_orig);
    }

    save_edited_data() {
        let data = { user_id: this.user.id };
        if (this.check_before_saving && ! this.dirty_info) {
            this.check_before_saving = false;
            return;
        }
        if (this.dirty_info) {
            if (this.member.member_info.last_name)
                this.member.member_info.last_name = this.member.member_info.last_name.trim();
            this.member.member_info.first_name = this.member.member_info.first_name.trim();
            data['member_info'] = this.member.member_info;
        } else {
            data['member_id'] = this.member.member_info.id;
        }
        let id = this.member.member_info.id;
        const new_member = ! id;
        this.api.call_server_post('members/save_member_info', data)
            .then(response => {
                this.member_info_orig = this.misc.deepClone(this.member.member_info);

                this.life_story_orig = this.member.story_info.story_text;
                this.member = this.misc.deepClone(this.member);
                if (new_member) this.router.navigateToRoute('members');
            });
    }

    toggle_gender() {
        if (this.member.member_info.gender == 'F') {
            this.member.member_info.gender = 'M'
        }
        else if (this.member.member_info.gender == 'M') {
            this.member.member_info.gender = 'F'
        }
        else {
            this.member.member_info.gender = 'F'
        }
    }

    gender_class(gender) {
        if (this.member.member_info.gender == gender) return "btn-primary";
        if (!this.member.member_info.gender) return "mandatory-missing";
        return "btn-default";
    }

    @computedFrom('member.member_info.gender')
    get gender_class_f() {
        return this.gender_class("F");
    }

    @computedFrom('member.member_info.gender')
    get gender_class_m() {
        return this.gender_class("M");
    }

    set_gender(gender) {
        this.member.member_info.gender = gender;
    }

    trim_first_name() {
        let old = this.member.member_info.first_name;
        this.member.member_info.first_name = this.member.member_info.first_name.trim();
        if (old != this.member.member_info.first_name)
            this.check_before_saving = true;
    }

    trim_last_name() {
        let old = this.member.member_info.last_name;
        this.member.member_info.last_name = this.member.member_info.last_name.trim();
        if (old != this.member.member_info.last_name)
            this.check_before_saving = true;
    }

    handle_editor_changed() {
        alert('editor content changed');
    }

    find_parent(event, parent_gender) {
        const parents = this.member.family_connections.parents || {};
        const info = this.member.member_info;
        const parentFields = {pa: 'father_id', ma: 'mother_id', pa2: 'father2_id', ma2: 'mother2_id'};
        const first = parent_gender == 'M' ? 'pa' : 'ma';
        const second = first + '2';
        if (event.ctrlKey || event.metaKey) {
            if (parents[second]) return this.remove_parent(parent_gender, 2);
            if (parents[first]) return this.remove_parent(parent_gender, 1);
            return;
        }
        if (Object.keys(parentFields).filter(slot => info[parentFields[slot]] || parents[slot]).length >= 2) {
            toastr.warning(this.i18n.tr('members.two-parents-already'));
            return;
        }
        const parent_num = (info[parentFields[first]] || parents[first]) ? 2 : 1;
        const excluded = new Set(Object.keys(parentFields)
            .map(slot => info[parentFields[slot]] || (parents[slot] && parents[slot].id)).filter(Boolean));
        excluded.add(this.member.member_info.id);
        this.dialog.open({
            viewModel: MemberPicker, model: { 
                gender: parent_gender,
                what: "parent",
                excluded: excluded,
                child_name: this.member.member_info.full_name, 
                child_id: this.member.member_info.id }, 
                lock: false,
                position: this.setup, 
                rejectOnCancel: false
        }).whenClosed(response => {
            if (response.wasCancelled || !response.output) return;
            let which_parent = parent_gender == 'M' ? 'father' : 'mother';
            if (parent_num == 2) which_parent += '2'
            const key = which_parent + '_id'
            this.member.member_info[key] = response.output.member_id;
            if (response.output.new_member) {
                let new_member = {
                    gender: parent_gender, 
                    id: this.member.member_info[key], 
                    name: response.output.new_member.name, 
                    facephotourl: response.output.new_member.face_url};
                this.memberList.add_member(new_member);
            }
            let parent = this.get_member_data(this.member.member_info[key]);
            this.eventAggregator.publish('ParentFound', {parent: parent, parent_num: parent_num});
        });
    }

    find_spouse(event) {
        if (!['M', 'F'].includes(this.member.member_info.gender)) {
            toastr.warning(this.i18n.tr('members.spouse-gender-missing'));
            return;
        }
        const spouses = this.member.family_connections.spouses.map(mem => mem.id);
        const spouse_set = new Set(spouses);
        spouse_set.add(this.member.member_info.id);
        this.dialog.open({
            viewModel: MemberPicker, model: { 
                gender: '',
                what: "spouse",
                excluded: spouse_set,
                child_name: this.member.member_info.full_name, 
                child_id: this.member.member_info.id }, 
                lock: false,
                position: this.setup, 
                rejectOnCancel: false
        }).whenClosed(response => {
            if (response.wasCancelled || !response.output) return;
            const newInfo = response.output.new_member && response.output.new_member.member_info;
            this.memberList.get_member_by_id(response.output.member_id)
            .then(spouse1 => {
                const spouse = spouse1 || (newInfo && Object.assign({}, newInfo, {
                    name: [newInfo.first_name, newInfo.last_name].filter(Boolean).join(' ')
                }));
                if (!spouse || !['M', 'F'].includes(spouse.gender)) {
                    toastr.warning(this.i18n.tr('members.spouse-gender-missing'));
                    return;
                }
                this.member.member_info.spouse_id = spouse.id;
                this.eventAggregator.publish('SpouseFound', {spouse: spouse});
            });
        });
    }


    remove_parent(parent_gender, parent_num) {
        let who = parent_gender == 'M' ? 'pa' : 'ma';
        if (parent_num == 2) who += '2';
        return this.api.call_server_post('members/remove_parent', {
            member_id: this.member.member_info.id, who: who
        }).then(response => {
            if (!response || response.error || response.user_error) return;
            const parents = this.member.family_connections.parents;
            parents[who] = null;
            const field = (parent_gender == 'M' ? 'father' : 'mother') + (parent_num == 2 ? '2' : '') + '_id';
            this.member.member_info[field] = null;
            if (this.member_info_orig) this.member_info_orig[field] = null;
            const remaining = ['pa', 'ma', 'pa2', 'ma2'].map(key => parents[key]).filter(Boolean);
            parents.par1 = remaining[0] || null;
            parents.par2 = remaining[1] || null;
        });
    }

    get_member_data(member_id) {
        let candidates = this.memberList.members.member_list.filter(member => member.id == member_id);
        if (candidates) {
            return candidates[0]
        }
        else {
            return {}
        }
    }

    @computedFrom('date_of_birth_valid', 'date_of_death_valid', "member.member_info.gender", "member.member_info.first_name", "member.member_info.visibility")
    get incomplete() {
        if (!this.member.member_info.visibility) return '';
        if (this.date_of_birth_valid != 'valid' || this.date_of_death_valid != 'valid' || (this.member.member_info.gender != "F" && this.member.member_info.gender != "M") || ! this.member.member_info.first_name)
            return "disabled"
        if (!this.member.member_info.gender) return "disabled";
        return ''
    }

    setup(modalContainer: Element, modalOverlay: Element) {
    }
    
}
