import { autoinject } from 'aurelia-framework';
import { Theme } from '../services/theme';

@autoinject()
export class ArticleFaces {
    articles = [];

    constructor(public theme: Theme) { }

    activate(articles) {
        this.articles = articles;
    }
}
