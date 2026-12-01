import { autoinject } from 'aurelia-framework';
import { Theme } from '../services/theme';

@autoinject()
export class MemberFaces {
    members = [];

    constructor(public theme: Theme) { }

    activate(members) {
        this.members = members;
    }
}
