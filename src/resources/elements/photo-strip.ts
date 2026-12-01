import { bindable, inject, DOM, bindingMode, computedFrom } from 'aurelia-framework';
import { EventAggregator } from 'aurelia-event-aggregator';
import { Theme } from '../../services/theme';
import { Misc } from '../../services/misc';

@inject(DOM.Element, EventAggregator, Theme, Misc)
export class PhotoStripCustomElement {
    @bindable({ defaultBindingMode: bindingMode.twoWay }) slides = [];
    @bindable source;
    @bindable ({ defaultBindingMode: bindingMode.twoWay }) height = 300;
    @bindable action_key = null;
    @bindable settings = { height: 300, arrows: false, slide_show: 0 };
    @bindable id = 0;
    @bindable fullscreen = false;
    @bindable ({ defaultBindingMode: bindingMode.twoWay }) move_to;
    @bindable ({ defaultBindingMode: bindingMode.twoWay }) restart;
    private loaded_source;
    private load_id = 0;
    private strip_attached = false;
    element;
    width;
    modified_slide = null;
    eventAggregator;
    slideShow;
    theme: Theme;
    misc: Misc;
    dragging = false;
    slideShowStopped = false;
    photo_strip_interact_setting = {
        interactable: { preventDefault: 'never' },
        action: {
            startAxis: 'x',
            lockAxis: 'x'
        }
    };

    // refs 
    slideList; // defined by element.ref in the html

    constructor(element, eventAggregator: EventAggregator, theme: Theme, misc: Misc) {
        this.element = element;
        this.eventAggregator = eventAggregator;
        this.theme = theme;
        this.misc = misc;
    }

    sourceChanged() {
        if (!this.strip_attached || this.source === this.loaded_source) return;
        this.loaded_source = this.source;
        const load_id = ++this.load_id;
        this.slides = [];
        if (!this.source) return;
        Promise.resolve(this.source).then(result => {
            if (load_id !== this.load_id || !this.strip_attached) return;
            const slides = result && Array.isArray(result.photo_list) ? result.photo_list : [];
            this.slides = slides.filter(Boolean).map(slide => {
                if (this.theme.rtltr === 'rtl' && slide.title && slide.title[0] !== '<') {
                    return {...slide, title: '<span dir="rtl">' + slide.title + '</span>'};
                }
                return slide;
            });
            requestAnimationFrame(() => {
                if (load_id !== this.load_id || !this.strip_attached) return;
                this.calculate_widths();
                this.shift_photos(0);
            });
        }).catch(error => console.warn('Unable to load photo strip', error));
    }

    attached() {
        const elementRect = this.element.getBoundingClientRect();
        const left = elementRect.left + window.scrollX;
        this.width = elementRect.width;
        this.strip_attached = true;
        if (! this.theme.is_desktop)
            this.height = Math.round(this.theme.height / 3);
        else this.height = 220;
        this.dispatch_height_change();
        this.sourceChanged();
        const n = this.settings.slide_show;
        if (n) this.slideShow = setInterval(() => this.auto_next_slide(), n * 10);
    }

    detached() {
        this.strip_attached = false;
        this.load_id++;
        this.loaded_source = undefined;
        if (this.slideShow) clearInterval(this.slideShow);
        this.slideShow = 0;
    }

    change_heights(new_height) {
        this.height = new_height;
        this.dispatch_height_change();
        this.calculate_widths();
    }

    drag_photos(event) {
        let { dx, dy, ctrlKey } = event.detail;
        if (Math.abs(dx) > Math.abs(dy)) {
            this.slideShowStopped = true;
        }
        if (ctrlKey) {
            this.slideShowStopped = false;
        }
        if (Math.abs(dx) > 2) {
            this.dragging = true;
            this.shift_photos(dx);
        }
    }

    set_slide_position(x) {
        let target = this.slideList;
        if (!target) return;
        target.style.left = '0px';
        target.style.transform = `translate3d(${x}px, 0, 0)`;
        target.setAttribute('data-x', `${x}`);
    }

    shift_photos(dx) {
        let target = this.slideList;
        if (!target) return;
        let parent = target.parentElement;
        // keep the dragged position in the data-x/data-y attributes
        let x = (parseFloat(target.getAttribute('data-x')) || 0) + dx;

        let min, max;

        // in left to right, you want to negative
        if (getComputedStyle(target).direction === 'ltr') {
            min = parent.clientWidth - target.clientWidth;
            max = 0;
            if (min > 0) {
                this.set_slide_position(min);
                return min;
            }

            // in right to left, you want to go positive
        } else {
            min = 0;
            max = target.clientWidth - parent.clientWidth;
        }

        // we keep sliding between the left and right side of the strip
        x = Math.min(Math.max(x, min), max);

        // translate the element without forcing layout on every touch move
        this.set_slide_position(x);
        return x;
    }

    async place_photos(x) {
        let target = this.slideList;
        for (let i = 0; i < 100; i++) {
            if(target) break;
            await this.misc.sleep(10);
            target = this.slideList;
        }
        if (!target) return;
        if (target && target.style) {
            this.set_slide_position(x);
            await this.misc.sleep(100);
            this.set_slide_position(x);
        }
    }

    dispatch_height_change() {
        let changeEvent = new CustomEvent('height_change', {
            detail: {
                new_height: this.height
            },
            bubbles: true
        });
        this.element.dispatchEvent(changeEvent);
    }

    next_slide() { //we are right to left...
        if (!this.dragging) {
            this.shift_photos(250)
        }
        this.slideShowStopped = true;
    }

    prev_slide() {
        if (!this.dragging) {
            this.shift_photos(-250);
        }
        this.slideShowStopped = true;
    }

    auto_next_slide() {
        let target = this.slideList;
        let dir = getComputedStyle(target).direction === 'ltr' ? -1 : +1;
        if (!this.slideShowStopped) {
            this.shift_photos(dir);
        }
    }

    calculate_widths() {
        for (let slide of this.slides) {
            if (!slide) {
                return false;
            }
            let r = this.height / slide.height;
            let w = Math.round(r * slide.width);
            let img = document.getElementById('img-' + slide.photo_id);
            if (img) {
                img.style.width = w + "px";
            }
        }
        return true;
    }

    calculate_covering_count(slides) {
        let container_width = this.theme.width;
        let width = 0;
        let n = 0;
        for (let slide of slides) {
            n += 1;
            if (!slide) {
                continue;
            }

            let r = this.height / slide.height;
            let w = Math.round(r * slide.width);
            width += w;
            if (width > container_width) return n;
        }
        return n;
    }


    get show_arrows() {
        return this.element.clientWidth < this.slideList.clientWidth;
    }

    on_click(event, slide) {
        if (this.dragging) {
            this.dragging = false;
            return;
        }
        event.stopPropagation();
        if (this.action_key) {
            let offset = this.shift_photos(0);
            this.eventAggregator.publish(this.action_key, { slide: slide, event: event, slide_list: this.slides, offset: offset });
        }
    }

    on_drag_start(event) {
        if (this.slideList) {
            this.slideList.classList.add("dragging");
        }
        this.dragging = false;
    }

    on_drag_end(event) {
        if (this.slideList) {
            this.slideList.classList.remove("dragging");
        }
    }

    goto_photo_table() {
        let photo_ids = this.slides
            .map(slide => slide.photo_id)
            .filter(photo_id => photo_id !== null && photo_id !== undefined && photo_id !== '');
        this.eventAggregator.publish('GOTO-PHOTO-PAGE', {photo_ids: photo_ids, sender: "photo-strip"});
    }

    @computedFrom('theme.height')
    get dummy () {
        if (! this.theme.is_desktop) {
            let height = Math.round(this.theme.height / 3);
            this.change_heights(height)
        }
        return "";
    }

    @computedFrom('move_to')
    get move_to_triggered() {
        if (! this.move_to) return;
        this.place_photos(this.move_to);
        this.move_to = null;
        return false;
    }

    @computedFrom('restart')
    get restart_triggered() {
       if (! this.restart) return;
       this.restart = 0;
       if (this.slideList) this.set_slide_position(0);
       return '';
    }
}
