/* -*- coding: utf-8 -*-
 *
 * Copyright (C) 2012-2018 OUI Technology Ltd.
 * Copyright (C) 2019-2026 Tomáš Cerha <cerha@truecode.cz>
 *
 * This program is free software; you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation; either version 2 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program.  If not, see <http://www.gnu.org/licenses/>.
 */

"use strict";


window.lcg = {
}


lcg.KeyHandler = class {
    _keycodes = {
        8:  'Backspace',
        10: 'Enter',
        13: 'Enter',
        27: 'Escape',
        32: 'Space',
        33: 'PageUp',
        34: 'PageDown',
        35: 'End',
        36: 'Home',
        37: 'Left',
        39: 'Right',
        38: 'Up',
        40: 'Down'
    }

    constructor() {
        this._keymap = this._define_keymap()
    }

    _define_keymap() {
        return {}
    }

    _event_key(event) {
        let code = event.which
        let key = undefined
        if (code >= 65 && code <= 90) {
            key = String.fromCharCode(code).toLowerCase()
        } else {
            key = this._keycodes[code]
        }
        if (key) {
            if (event.shiftKey) {
                key = 'Shift-' + key
            }
            if (event.altKey) {
                key = 'Alt-' + key
            }
            if (event.ctrlKey) {
                key = 'Ctrl-' + key
            }
        }
        return key
    }

    _on_key_down(event) {
        let command = this._keymap[this._event_key(event)]
        if (command) {
            // Returning false doesn't work here for some reason...
            event.preventDefault()
            event.stopPropagation()
            // The command handlers work with jQuery objects (as do the mouse
            // event handlers, which pass them the same elements).
            command.bind(this)(event, $(event.target))
        }
    }

    _set_focus(element) {
        if (element) {
            setTimeout(() => element.focus(), 0)
        }
    }

}

lcg.Widget = class extends lcg.KeyHandler {
    /* Generic base class for all LCG JavaScript widgets.
     *
     * Constructor arguments:
     *
     *   element -- The root element of the widget as a string (HTML element id),
     *     DOM element or a jQuery object.
     *
     */
    constructor(element) {
        super()
        this.element = this._element(element)
        for (let e of this.element) {
            e._lcg_widget_instance = this
        }
    }

    _element(element) {
        if (element instanceof jQuery) {
            return element
        } else if (typeof element === 'string') {
            return $('#' + $.escapeSelector(element))
        } else {
            return $(element)
        }
    }

    _get_object_by_name(name) {
        let namespaces = name.split(".")
        let last_name = namespaces.pop()
        let context = window
        for (const x of namespaces) {
            context = context[x]
        }
        return context[last_name]
    }

    _ajax(settings, callback, failure) {
        function wrap(func) {
            // Errors in asynchronous callbacks are silently ignored.
            // This wrapper will at least log the error to the console.
            return function() {
                try {
                    return func.apply(this, arguments)
                } catch (e) {
                    console.log(e)
                }
                return undefined
            }
        }
        if (settings.form) {
            // Make AJAX call similar to submission of given form.
            let data = settings.form.serializeArray()
            for (let param in settings.data) {
                if (settings.data.hasOwnProperty(param)) {
                    let item = data.find(item => item.name === param)
                    if (item !== undefined) {
                        item.value = settings.data[param]
                    } else {
                        data.push({name: param, value: settings.data[param]})
                    }
                }
            }
            settings.url ||= settings.form.attr('action')
            settings.method ||= settings.form.attr('method')
            settings.data = data
        }
        document.body.style.cursor = "wait"
        let result = $.ajax(settings).always(() => document.body.style.cursor = "default")
        if (callback) {
            result = result.done(wrap(callback))
        }
        if (failure) {
            result = result.fail(wrap(failure))
        }
        return result
    }
}

lcg.Button = class extends lcg.Widget {
    /* LCG JavaScript Button widget.
     *
     * Constructor arguments:
     *
     *   element -- The root element of the widget as a string (HTML element id),
     *     DOM element or a jQuery object.
     *   callback -- The JavaScript function to be called on item invocation.
     *     May be passed also as a string (function of given name will be
     *     looked up in the current JavaScript name space).  The callback
     *     function will be called with the Button widget instance
     *     as the first argument.
     */
    constructor(element, callback) {
        super(element)
        if (typeof callback === 'string') {
            callback = this._get_object_by_name(callback)
        }
        if (callback) {
            this.element.find('button').on('click', event => {
                callback(this)
                return false
            })
        }
    }

}

lcg.Menu = class extends lcg.Widget {
    /* Generic base class for several other menu-like widgets.
     *
     * Constructor arguments:
     *
     *   element -- The root element of the widget as a string (HTML element id),
     *     DOM element or a jQuery object.
     *
     * The menu structure is traversed on instance creation and connections
     * between the hierarchical items are initialized, ARIA roles are assigned
     * to HTML elements and event handling is established.
     *
     * Accessibility is supported through automatically managed ARIA roles
     * and states and handling keyboard menu traversal.
     *
     */

    // Note: This is a static property (read through 'this.constructor') rather
    // than an instance field, so that a derived class override already applies
    // in _init_menu() below.  Instance fields of a derived class are only
    // initialized after the base class constructor returns.
    static _MANAGE_TABINDEX = true

    constructor(element) {
        super(element)
        // A menu hidden from assistive technologies must not be reachable by the
        // keyboard either.  Such a menu duplicates another part of the page (as
        // Wiking's submenu duplicates the dropdown of the current main menu item),
        // so leaving it in the tab order would make the user traverse the same
        // items twice.  It remains fully operable by mouse.
        this._hidden = this.element.closest('[aria-hidden="true"]').length !== 0
        this._init_menu(this.element.find('ul').first())
    }

    _init_menu(ul) {
        // The selected item is tracked here rather than by the attribute
        // 'aria-activedescendant'.  The menus move the browser focus to the
        // items themselves (roving tabindex), so the attribute would have no
        // meaning for assistive technologies, while it was harmful in WebKit:
        // VoiceOver didn't see the contents of Notebook pages under the widget
        // root element bearing the attribute.
        this._selected = null
        // Go through the menu and assign aria roles and key bindings.
        this.items = this._init_items(ul, null)
        // Set the active item.
        let selected = this._initially_selected_item()
        if (selected) {
            this._select_item(selected)
        }
    }

    _init_items(ul, parent) {
        let items = []
        let base_id
        if (parent) {
            base_id = parent.attr('id')
        } else {
            base_id = this.element.attr('id') + '-item'
        }
        for (let li of ul.children('li')) {
            $(li).attr('role', 'presentation')
            let item = $(li).children('a').first()
            let prev = (items.length === 0 ? null : items[items.length - 1])
            item.attr('id', base_id + '.' + (items.length + 1))
            this._init_item(item, prev, parent)
            items.push(item)
        }
        return items
    }

    _init_item(item, prev, parent) {
        item.attr('aria-selected', 'false')
        item.on('keydown', this._on_key_down.bind(this))
        item.on('click', event => this._on_item_click(event, item))
        if (this.constructor._MANAGE_TABINDEX || this._hidden) {
            item.attr('tabindex', '-1')
        }
        item[0]._lcg_menu_item_data = {
            prev: prev,
            next: null,
            parent: parent,
            submenu: null,
            menu: this,
        }
        if (prev) {
            this._data(prev).next = item
        }
    }

    _data(item) {
        return item[0]._lcg_menu_item_data
    }

    _initially_selected_item() {
        let item
        if (this.items.length !== 0) {
            let current = this.element.find('a.current').first()
            if (current.length) {
                item = current
            } else {
                item = this.items[0]
            }
        } else {
            item = null
        }
        return item
    }

    _selected_item() {
        return this._selected
    }

    _select_item(item) {
        let previously_selected_item = this._selected_item()
        this._selected = item
        // The previous item is deselected first, as it may be the same as the
        // newly selected item.
        if (item.attr('aria-selected') !== undefined) {
            // Note: Derived classes (Wiking's MainMenu) may unset
            // 'aria-selected' because they are using ARIA roles which
            // don't support the aria-selected attribute.  So we
            // manipulate this attribute only when already set.
            if (previously_selected_item) {
                previously_selected_item.attr('aria-selected', 'false')
            }
            item.attr('aria-selected', 'true')
        }
        if (this.constructor._MANAGE_TABINDEX && !this._hidden) {
            if (previously_selected_item) {
                previously_selected_item.attr('tabindex', '-1')
            }
            item.attr('tabindex', '0')
        }
    }

    _expand_item(item) {
        return false
    }

    _on_item_click(event, item) {
        this._cmd_activate(event, item)
        return false
    }

    _cmd_prev(event, item) {
        this._set_focus(this._data(item).prev)
    }

    _cmd_next(event, item) {
        this._set_focus(this._data(item).next)
    }

    _cmd_activate(event, item) {
        return
    }

    focus() {
        let item = this._selected_item()
        if (item) {
            this._expand_item(item)
            this._set_focus(item)
        }
    }

}

lcg.Notebook = class extends lcg.Menu {
    /* Notebook widget with tabs.
     *
     * This is the Javascript counterpart of the Python class `lcg.Notebook'.
     * The notebook has tabs at the top and there is a content page belonging to
     * each tab.  Switching the tabs switches the visible content below the tab
     * switcher.  There may be multiple instances on one page.
     *
     */
    static _activation_callbacks = {}
    static _COOKIE = 'lcg_last_notebook_tab'

    constructor(element) {
        super(element)
    }

    _define_keymap() {
        return {
            'Left': this._cmd_prev,
            'Right': this._cmd_next,
            'Enter': this._cmd_activate,
            'Space': this._cmd_activate
        }
    }

    _initially_selected_item() {
        // The selected item set in the python code (marked as 'current' in HTML)
        // has the highest precedence.
        let current = this.element.find('.notebook-switcher li a.current').first()
        //this._current_location_selected_item(),
        //this._last_saved_selected_item(),
        //this.items[0])
        if (current.length !== 0) {
            return current
        }
        return (this._current_location_selected_item() || // the tab may be referenced by anchor.
                this._last_saved_selected_item() || // the most recently selected tab.
                this.items[0]) // finally the first item is used with the lowest precedence.
    }

    _init_items(ul, parent) {
        ul.attr('role', 'tablist')
        return super._init_items(ul, parent)
    }

    _init_item(item, prev, parent) {
        super._init_item(item, prev, parent)
        item.attr('role', 'tab')
        let href = item.attr('href') // The href always contains the '#', in MSIE 8 it is even a full asolute URI.
        let page = $(href.substr(href.indexOf('#')))
        item[0]._lcg_notebook_page = page
        page[0]._lcg_notebook_item = item
        // Hide only the page's own heading, not the headings nested in its content.
        page.find('h1,h2,h3,h4,h5,h6').first().hide()
        page.hide()
        page.addClass('notebook-page')
        page.attr('role', 'tabpanel')
        // Make the page focusable, so that tab activation can move the focus
        // into the page (see _cmd_activate()).
        page.attr('tabindex', '0')
        if (!page.attr('id')) {
            page.attr('id', item.attr('id') + '-tabpanel')
        }
        item.attr('aria-controls', page.attr('id'))
    }

    _current_location_selected_item() {
        // Get the selected item if the anchor is part of the current location.
        let match = self.location.href.match('#.+')
        if (match) {
            // The id may contain dots, so it can't be used as a selector.
            let target = document.getElementById(self.location.href.split('#', 2)[1])
            if (target && this.element[0].contains(target)) {
                // The positional id of a section belongs to an element directly inside it.
                return target._lcg_notebook_item || target.parentElement._lcg_notebook_item
            }
        }
    }

    _last_saved_selected_item() {
        /* Get the selected item saved most recently in a browser cookie.
         *
         * We remember the last tab only for one notebook (the one which was
         * last switched) to avoid polution of cookies with too many values).
         *
         * The HTML class should identify a particular Notebook widget and
         * should not change across requests, while its id is unique on a page,
         * but may not identify a particulat widget and may change across
         * requests.  So we use the class as a part of cookie value.
         *
         */
        let cls = this.element.attr('class')
        if (cls) {
            let cookie = lcg.cookies.get(lcg.Notebook._COOKIE)
            if (cookie) {
                let parts = cookie.split(':', 2)
                if (parts[0] === cls) {
                    let page = this.element.find('#' + parts[1])
                    if (page.length && page[0]._lcg_notebook_item) {
                        return page[0]._lcg_notebook_item
                    }
                }
            }
        }
        return null
    }

    _select_item(item) {
        let i, callback, repeat
        let previously_selected_item = this._selected_item()
        super._select_item(item)
        if (!previously_selected_item || previously_selected_item[0] !== item[0]) {
            if (previously_selected_item) {
                previously_selected_item.removeClass('current')
                previously_selected_item[0]._lcg_notebook_page.hide()
            }
            item.addClass('current')
            let page = item[0]._lcg_notebook_page
            let cls = this.element.attr('class')
            if (cls) {
                let cookie = cls + ':' + page.attr('id')
                lcg.cookies.set(lcg.Notebook._COOKIE, cookie)
            }
            page.show()
            let callbacks = lcg.Notebook._activation_callbacks[page.attr('id')]
            if (callbacks) {
                for (let i = callbacks.length - 1; i >= 0; i--) {
                    // Process in reverse to be able to simply remove callbacks
                    // which are not to be repeated.
                    callback = callbacks[i][0]
                    repeat = callbacks[i][1]
                    callback()
                    if (!repeat) {
                        callbacks.splice(i, 1) // Remove the callback.
                    }
                }
            }
        }
    }

    _cmd_activate(event, item) {
        this._select_item(item)
        this._set_focus(item[0]._lcg_notebook_page)
    }

}


lcg.Notebook.on_activation = function (page, callback, repeat) {
    /* Register a callback to be called on notebook tab activation.
     *
     * Arguments:
     *   page -- notebook page DOM element -- the div enclosing the
     *     notebook page contents
     *   callback -- javascript function to be called when the page is activated.
     *     The callbacked is always called once for the initally active tab in the
     *     notebook and then on each tab switch for the newly activated tab.
     *   repeat -- if true, the callback will be repeated on each activation, if
     *     false (by default), the callback will be called just once, when given
     *     tab is activated for the first time.
     *
     * Note: This is a class method, not an instance method, because the Notebook
     * instance often doesn't exist yet, when the caller needs to register a
     * callback.  The instance is created when the whole notebook contents (all
     * tabs and pages) is available, while the registration is typically done by
     * the objects which appear inside the notebook pages.
     *
     */
    if (repeat === undefined) {
        repeat = false
    }
    let callbacks = lcg.Notebook._activation_callbacks[page.attr('id')]
    if (!callbacks) {
        callbacks = []
        lcg.Notebook._activation_callbacks[page.attr('id')] = callbacks
    }
    callbacks.push([callback, repeat])
}


lcg.FoldableTree = class extends lcg.Menu {
    /* Foldable tree widget
     *
     * This is the Javascript counterpart of the Python class
     * `lcg.FoldableTree'.
     */

    constructor(element, toggle_button_tooltip) {
        super(element)
        this._expanded = false
        $(this.element).attr('role', 'tree')
        if (this._foldable && toggle_button_tooltip) {
            let button = $(`<button class="toggle-menu-expansion" title="${toggle_button_tooltip}">`)
                .on('click', this._on_toggle_full_expansion.bind(this))
            if (this._hidden) {
                button.attr('tabindex', '-1')
            }
            $(this.element).find('ul').first().append(button)
        }
    }

    _define_keymap() {
        // Arrow keys are duplicated with Ctrl-Shift- to get them accessible to VoiceOver
        // users as VO doesn't pass single arrow keypresses to the application.
        return {
            'Up': this._cmd_up,
            'Ctrl-Shift-Up': this._cmd_up,
            'Down': this._cmd_down,
            'Ctrl-Shift-Down': this._cmd_down,
            'Shift-Up': this._cmd_prev,
            'Shift-Down': this._cmd_next,
            'Shift-Right': this._cmd_expand,
            'Shift-Left': this._cmd_collapse,
            'Right': this._cmd_expand,
            'Ctrl-Shift-Right': this._cmd_expand,
            'Left': this._cmd_collapse,
            'Ctrl-Shift-Left': this._cmd_collapse,
            'Escape': this._cmd_quit,
            'Enter': this._cmd_activate,
            'Space': this._cmd_activate
        }
    }

    _init_menu(ul) {
        this._foldable = false
        super._init_menu(ul)
    }

    _init_items(ul, parent) {
        ul.attr('role', 'group')
        return super._init_items(ul, parent)
    }

    _init_item(item, prev, parent) {
        super._init_item(item, prev, parent)
        item.attr('role', 'treeitem')
        let icon = item.find('.icon')
        if (icon.length) {
            icon.attr('role', 'presentation')
        }
        let label = item.find('.label')
        if (label.length) {
            // Needed for VoiceOver to read the labels after adding the icon span
            // inside the a tag (because of MSIE as described in widgets.py...).
            let label_id = item.attr('id') + '-label'
            label.attr('id', label_id)
            item.attr('aria-labelledby', label_id)
        }
        let li = item.closest('li')
        // Append hierarchical submenu if found.
        let submenu = li.find('ul').first()
        if (submenu.length) {
            if (li.hasClass('foldable')) {
                if (!submenu.attr('id')) {
                    submenu.attr('id', item.attr('id') + '-submenu')
                }
                item.attr('aria-controls', submenu.attr('id'))
                let expander = li.find('.expander').first()
                expander.attr('aria-controls', submenu.attr('id'))
                expander.on('click', event => this._on_expander_click(event, item))
                // The expander is an ARIA button, so it must also react to Enter
                // and Space.  Without it, the submenu can only be expanded by
                // mouse, which locks out keyboard and screen reader users.
                expander.on('keydown', event => {
                    let key = this._event_key(event)
                    if (key === 'Enter' || key === 'Space') {
                        event.preventDefault()
                        event.stopPropagation()
                        this._on_expander_click(event, item)
                    }
                })
                this._update_item(item, li.hasClass('expanded'))
                this._foldable = true
            }
            this._data(item).submenu = this._init_items(submenu, item)
        }
    }

    _update_item(item, expanded) {
        let li = item.closest('li')
        let submenu = li.find('ul').first()
        let expander = li.find('.expander').first()
        let label = expander.attr(expanded ? 'data-collapse-label' : 'data-expand-label')
        if (expanded) {
            li.removeClass('collapsed')
            li.addClass('expanded')
        } else {
            li.removeClass('expanded')
            li.addClass('collapsed')
        }
        submenu.attr('aria-hidden', expanded ? 'false' : 'true')
        item.attr('aria-expanded', expanded ? 'true' : 'false')

        expander.attr('aria-expanded', expanded ? 'true' : 'false')
        expander.attr('title', label)
        expander.find('.label').html(label)
    }

    _expand_item(item) {
        let expanded = false
        if (item.closest('li').hasClass('collapsed')) {
            this._update_item(item, true)
            expanded = true
        }
        if (this._data(item).parent) {
            this._expand_item(this._data(item).parent)
        }
        return expanded
    }

    _collapse_item(item) {
        if (item.closest('li').hasClass('expanded')) {
            this._update_item(item, false)
            return true
        }
        return false
    }

    _toggle_expansion(item) {
        if (item.closest('li').hasClass('collapsed')) {
            this._expand_item(item)
        } else {
            this._collapse_item(item)
        }
    }

    _expand_recursively(item, expand) {
        if (expand) {
            this._expand_item(item)
        } else {
            this._collapse_item(item)
        }
        const data = this._data(item)
        if (data.submenu) {
            this._expand_recursively(data.submenu[0], expand)
        }
        if (data.next) {
            this._expand_recursively(data.next, expand)
        }
    }

    _next_item(item) {
        // Recursively find the next item in sequence by traversing the hierarchy.
        let next
        const data = this._data(item)
        if (data.next) {
            next = data.next
        } else if (data.parent && this._data(data.parent).menu === this) {
            next = this._next_item(data.parent)
        }
        return next
    }

    _cmd_up(event, item) {
        let target = null
        const data = this._data(item)
        if (data.prev) {
            target = data.prev
            if (this._data(target).submenu && data.prev.closest('li').hasClass('expanded')) {
                let submenu = this._data(target).submenu
                target = submenu[submenu.length-1]
            }
        } else {
            target = data.parent
        }
        this._set_focus(target)
    }

    _cmd_down(event, item) {
        let target = null
        const data = this._data(item)
        if (data.submenu && item.closest('li').hasClass('expanded')) {
            target = this._data(item).submenu[0]
        } else {
            target = this._next_item(item)
        }
        this._set_focus(target)
    }

    _cmd_expand(event, item) {
        const data = this._data(item)
        if (!this._expand_item(item) && data.submenu) {
            this._set_focus(data.submenu[0])
        }
    }

    _cmd_collapse(event, item) {
        if (!this._collapse_item(item)) {
            this._set_focus(this._data(item).parent)
        }
    }

    _cmd_activate(event, item) {
        self.location = item.attr('href')
    }

    _cmd_quit(event, item) {
        // Leave the menu.  Where the focus goes depends on the page layout, so
        // the applications are supposed to override this method (Wiking moves
        // the focus to the main heading of the page).
        return
    }

    _on_toggle_full_expansion(event) {
        this._expanded = !this._expanded
        this._expand_recursively(this.items[0], this._expanded)
        let b = $(this.element).find('button.toggle-menu-expansion')
        if (this._expanded) {
            b.addClass('expanded')
        } else {
            b.removeClass('expanded')
        }
    }

    _on_item_click(event, item) {
        if ($(event.target).closest('.label').length === 0) {
            // Clicked outside the label => clicked on the expansion triangle.
            this._toggle_expansion(item)
            return false
        }
        return super._on_item_click(event, item)
    }

    _on_expander_click(event, item) {
        this._toggle_expansion(item)
        return false
    }

}


lcg.PopupMenuBase = class extends lcg.Menu {

    constructor(element) {
        super(element)
        this._ignore_next_click = false
        // Tab is handled for the whole menu element, so that it works on menu
        // items as well as on the close button.
        this.element.on('keydown', this._on_tab.bind(this))
    }

    _on_tab(event) {
        // Close the menu on Tab and let the browser move the focus from the
        // element invoking the menu to the next (or previous on Shift-Tab)
        // element in the sequential navigation order (as recommended by
        // WAI-ARIA Authoring Practices for menu buttons).  The menu is in the
        // document body while popped up, so the browser would move the focus
        // to an unrelated place otherwise.
        if (event.key === 'Tab' && lcg.popup_menu === this) {
            let element = this._popup_element
            this.dismiss(false)
            if (element) {
                // Focus synchronously before the browser's default action.
                element.focus()
            }
        }
    }

    _define_keymap() {
        return {
            'Up': this._cmd_prev,
            'Down': this._cmd_next,
            'Enter': this._cmd_activate,
            'Space': this._cmd_activate,
            'Escape': this._cmd_quit
        }
    }

    _cmd_quit(event, item) {
        this.dismiss()
    }

    _on_click(event) {
        let outside = $(event.target).closest('div')[0] !== this.element[0]
        if (this._ignore_next_click && !outside) {
            // The first click is the one which pops the menu up.
            this._ignore_next_click = false
            return
        }
        this.dismiss()
        if (outside) {
            return false
        }
    }

    _on_touchend(event) {
        if (!this._touch_moved) {
            let element = $(event.target)
            // Detect touch outside the menu div:
            if (element.closest('div')[0] !== this.element[0]
                || element.closest('.close-menu').length) {
                this.dismiss()
            } else {
                this._cmd_activate(event, element.closest('a'))
            }
            return false
        }
    }

    popup(element, x, y, direction, selected_item_index) {
        let active_menu = lcg.popup_menu
        if (active_menu) {
            active_menu.dismiss()
            if (active_menu === this) {
                return
            }
        }
        lcg.popup_menu = this
        this._popup_element = element
        let menu = this.element
        let selected_item
        if (selected_item_index !== undefined && selected_item_index !== null
            && selected_item_index !== -1) {
            selected_item = $(menu.find('ul').children()[selected_item_index]).find('a')
        } else {
            selected_item = menu.find('li.active a').first()
        }
        this._select_item(selected_item)
        menu.attr('style', 'display: none') // Force consistent initial state
        // The menu is moved to the document body while popped up, so that it
        // is not clipped by any of its ancestors, such as a scrollable wrapper
        // of a wide table or an element with a CSS mask.  It is positioned
        // relative to the viewport (see the CSS) and the position is updated to
        // follow the invoking element when the page or any of its parts is
        // scrolled.  The placeholder marks the original location of the menu
        // to which it is returned in 'dismiss()'.
        // The 'aria-owns' attribute of the original parent keeps the menu at its
        // original place in the accessibility tree, so that the reading order
        // of screen readers is not affected.
        this._placeholder = $(document.createComment('popup-menu')).insertBefore(menu)
        if (menu.attr('id')) {
            this._placeholder.parent().attr('aria-owns', menu.attr('id'))
        }
        menu.appendTo(document.body)
        let position = (y) => {
            let rect = element ? element[0].getBoundingClientRect() : {left: 0, top: 0}
            return {left: rect.left + x + 'px', top: rect.top + y + 'px'}
        }
        menu.css(position(y))
        if (direction === 'up') {
            let total_height = menu.height()
            let css_height = menu.height()
            y -= total_height
            menu.css({height: 0, display: 'block', overflowY: 'hidden'})
            menu.animate({
                height: css_height + 'px',
                top: position(y).top,
            }, {
                duration: 200,
                done: () => {
                    menu.css({overflowY: 'auto'})
                    this._set_focus(selected_item)
                },
            })
        } else {
            menu.slideToggle(200, () => this._set_focus(selected_item))
        }
        this._on_touchstart_handler = (e) => { this._touch_moved = false }
        this._on_touchmove_handler = (e) => { this._touch_moved = true }
        this._on_touchend_handler = this._on_touchend.bind(this)
        this._on_click_handler = this._on_click.bind(this)
        this._on_scroll_handler = () => menu.css(position(y))

        // Capture the scroll events of all scrollable elements (they don't bubble).
        window.addEventListener('scroll', this._on_scroll_handler, true)
        $(document).on('touchstart', this._on_touchstart_handler)
        $(document).on('touchmove', this._on_touchmove_handler)
        $(document).on('touchend', this._on_touchend_handler)
        $(document).on('click', this._on_click_handler)
        if (element) {
            element.attr('aria-expanded', 'true')
        }
    }

    dismiss(restore_focus = true) {
        window.removeEventListener('scroll', this._on_scroll_handler, true)
        $(document).off('touchstart', this._on_touchstart_handler)
        $(document).off('touchmove', this._on_touchmove_handler)
        $(document).off('touchend', this._on_touchend_handler)
        $(document).off('click', this._on_click_handler)
        this.element.hide()
        if (this._placeholder) {
            this._placeholder.parent().removeAttr('aria-owns')
            this._placeholder.replaceWith(this.element)
            this._placeholder = null
        }
        lcg.popup_menu = null
        let element = this._popup_element
        if (element) {
            element.attr('aria-expanded', 'false')
            if (restore_focus) {
                this._set_focus(element)
            }
        }
    }

}

lcg.popup_menu = null


lcg.PopupMenu = class extends lcg.PopupMenuBase {
    /* Popup menu widget.
     *
     * Constructor arguments:
     *
     *   element -- The root element of the widget as a string (HTML element id),
     *     DOM element or a jQuery object.
     *   items -- array of menu items as objects with the following attributes:
     *     label -- item title (string)
     *     tooltip -- item description/tooltip (string, optional)
     *     uri -- URI where the item points to (string, optional)
     *     enabled -- if present and false, the item will be disabled
     *       (inactive)
     *     callback -- The JavaScript function to be called on item invocation.
     *       May be passed also as a string (function of given name will be
     *       looked up in the current JavaScript name space).    The callback
     *       function will be called with the element on which the menu was
     *       invoked as the first argument.  Additional arguments may be
     *       optionally specified by 'callback_args'.
     *     callback_args -- Array of additional arguments to pass to the
     *       callback function
     *     icon -- CSS class name of item's icon (string, optional)
     *     cls -- CSS class name to be used for the item (string, optional)
     *   close_button_label -- if defined, the menu will have a close button
     *     with given label.  The close button is displayed at the top right
     *     corner, but comes as the last item in sequential navigation.  It
     *     is actually most needed for screen reader users on touch screen
     *     devices, such as iOS VoiceOver, where there is no other easilly
     *     discoverable way to close the menu (activating the PopupMenuCtrl
     *     again actually does it, but the user would have to go back through
     *     the menu items).
     *
     * You will typically supply either uri or callback, but both can be used
     * as well.
     *
     * This is the Javascript counterpart of the Python class
     * `lcg.PopupMenu'.
     *
     * The widget is initially created as hidden and must be invoked (popped up)
     * by calling the method 'popup()'.  Morover, the element is initially empty.
     * The menu is created and initialized only when needed (when first invoked).
     * This reduces the browser resource usage (DOM elements and their event
     * handlers) as well as page initialization overhead, so many menus can be
     * present on one page.  If needed the method 'create()' may be called to
     * create and initialize the menu HTML elements explicitly.
     */

    constructor(element, items, close_button_label) {
        super(element)
        this.items = items
        this._close_button_label = close_button_label
    }

    update(items) {
        this.items = items
        if (this.element.children().length) {
            this.element.children().off()
            this.element.empty()
        }
    }

    create() {
        /* Create and initialize menu HTML elements.
         *
         * You normally don't need to call this method explicitly.  It is called
         * automatically when needed internally.  You may need to call it
         * explicitly for example to be able to manipupate menu items from
         * JavaScript before menu invocation.  See class documentation for
         * more details about delayed menu creation.  The method does nothing
         * if the the menu was already created before.
         */
        if (this.element.children().length !== 0) {
            return
        }
        var ul = $('<ul role="menu">')
        this.element.html(ul)
        if (this.items.some(item => item.icon)) {
            this.element.addClass('with-icons')
        }

        // The ul must be to root element of the menu, because otherwise the
        // close button would be considered as another menu item by screen
        // readers and item count would be announced incorrectly.
        ul.attr('aria-label', this.element.attr('aria-label'))
        this.element.removeAttr('aria-label')
        let label_class = 'label'
        for (let spec of this.items) {
            let item = $(`<a href="${spec.uri || '#'}"><span class="label">${spec.label}</span></a>`)
            let li = $('<li>').append(item)
            if (spec.tooltip) {
                item.attr('title', spec.tooltip)
            }
            item[0]._lcg_popup_menu_item_spec = spec
            if (spec.enabled === undefined || spec.enabled) {
                li.addClass('active')
            }
            if (spec.icon) {
                item.prepend(`<span class="icon ${spec.icon}"></span>`)
            }
            if (spec.cls) {
                li.addClass(spec.cls)
            }
            ul.append(li)
        }
        let close = this._close_button_label;
        if (close) {
            this.element.append(
                $(`<a href="#" title="${close}" class="close-menu" role="button">${close}</a>`)
                    .on('click', e => { this.dismiss(); return false }))
        }
        this._init_menu(ul)
    }

    _init_item(item, prev, parent) {
        super._init_item(item, prev, parent)
        item.attr('role', 'menuitem')
    }

    _on_key_down(event) {
        this.element.addClass('keyboard-navigated')
        super._on_key_down(event)
    }

    _on_item_click(event, item) {
        if (item.closest('li').hasClass('active')) {
            this.dismiss()
            let result = this._run_callback(event, item)
            let uri = item[0]._lcg_popup_menu_item_spec.uri
            if (uri && result !== false) {
                // If the item has a uri, the link has an href and we want to
                // let the browser perform its default event processing.  This
                // way the browser may apply its configuration and for example
                // open a link in a new tab when Ctrl is pressed on Linux/Windows
                // or Cmd on Mac.
                // TODO: "return true" should work in jQuery, but does not!
                // "self.location = uri" doesn't respect the browser!
                self.location = uri;
            }
        }
        return false
    }

    _cmd_activate(event, item) {
        if (item.closest('li').hasClass('active')) {
            this.dismiss()
            // The same as for a click (see '_on_item_click()').  The event
            // propagation is always stopped by the key handler, so it can't
            // tell whether the callback wanted to prevent following the uri.
            let result = this._run_callback(event, item)
            let uri = item[0]._lcg_popup_menu_item_spec.uri
            if (uri && result !== false) {
                self.location = uri
            }
        }
    }

    _run_callback(event, item) {
        let spec = item[0]._lcg_popup_menu_item_spec
        let callback = spec.callback
        if (callback) {
            if (typeof callback === 'string') {
                callback = this._get_object_by_name(callback)
            }
            let args = [event, this._popup_element]
            if (spec.callback_args) {
                args = args.concat(spec.callback_args)
            }
            return callback.apply(this, args)
        }
    }

    popup(event, element, selected_item_index) {
        /* Arguments:
         *   event -- JavaScript event triggering the popup -- either a mouse
         *     action catched by 'contextmenu' handler or mouse/keyboard action
         *     catched by 'click' handler.
         *   element -- HTML element that invoked the menu from the UI.  The
         *     menu will appear above this element.  If undefined, the element
         *     is obtained from the given event.
         *   selected_item_index (optional) -- index of the menu item to be
         *     initially selected
         */
        if (event) {
            // Prevent also the browser's own context menu on right click.
            event.preventDefault()
            event.stopPropagation()
        }
        if (element === undefined) {
            element = $(event.target)
        }
        let menu = this.element
        if (menu.children().length === 0) {
            this.create()
        }
        let offset = element.offset()
        let bottom = $(window).scrollTop() + $(window).height()
        let menu_height = menu.height()
        let direction, x, y
        if (offset.top + element.height() + menu_height > bottom && offset.top > menu_height) {
            direction = 'up'
        } else {
            direction = 'down'
        }
        if (event && (event.detail === 1 || event.type === 'contextmenu')) {
            // Math.min limits the pointer position to the boundary of the
            // element invoking the menu, because VoiceOver emits click events
            // with a wrong position and the menu would be placed radiculously.
            x = Math.min(event.pageX - offset.left, element.width())
            y = Math.min(event.pageY - offset.top, element.height())
            menu.removeClass('keyboard-navigated')
        } else {
            x = 0
            y = direction === 'up' ? 0 : element.height()
            menu.addClass('keyboard-navigated')
        }
        //let correction = offset.relativeTo(element.offsetParent.offset())
        //x += correction.left
        //y += correction.top
        if (offset.left + x + menu.width() > $(window).width() + window.pageXOffset) {
            x -= menu.width()
        }
        this._ignore_next_click = event && event.which !== 1
        super.popup(element, x, y, direction, selected_item_index)
    }

}


lcg.PopupMenuCtrl = class extends lcg.Widget {
    /* Control for invocation of a popup menu.
     *
     * Constructor arguments:
     *
     *   element -- The root element of the widget as a string (HTML element id),
     *     DOM element or a jQuery object.
     *   selector -- optional CSS selector string to find the HTML element
     *     on which the 'contextmenu' event (right click) should be handled
     *     by popping the menu up.  The selector is searched up in the DOM
     *     treee so the element must be the parent of the PopupMenuCtrl
     *     widget.  If undefined, no context menu event is handled.
     *
     * This is the Javascript counterpart of the Python class
     * `lcg.PopupMenuCtrl'.
     *
     */

    constructor(element, selector) {
        super(element)
        let menu = lcg.widget_instance(this.element.find('.popup-menu-widget'))
        let ctrl = this.element.find('.invoke-menu')
        ctrl.on('click', e => menu.popup(e, ctrl))
        ctrl.on('keydown', this._on_key_down.bind(this))
        ctrl.find('.popup-arrow').on('click', e => menu.popup(e, ctrl))
        ctrl.attr('role', 'button')
        ctrl.attr('aria-haspopup', 'true')
        ctrl.attr('aria-expanded', 'false')
        ctrl.attr('aria-controls', menu.element.attr('id'))
        if (selector) {
            this.element.closest(selector).on('contextmenu', e => menu.popup(e, ctrl))
        }
        this._menu = menu
    }

    _define_keymap() {
        return {
            'Enter': this._cmd_activate,
            'Space': this._cmd_activate
        }
    }

    _cmd_activate(event, element) {
        this._menu.popup(undefined, element)
    }

}


lcg.Dropdown = class extends lcg.Widget {
    /* Button displaying its content in a dropdown panel.
     *
     * This is the JavaScript counterpart of the Python class 'lcg.Dropdown'.
     * See its documentation for the description of the widget behavior.
     *
     */

    constructor(element, menu) {
        // menu -- if true, the dropdown is presented as a menu (see the
        //   Python class).
        super(element)
        this._button = this.element.children('.dropdown-toggle')
        this._dropdown = this.element.children('.dropdown-panel')
        this._type_ahead_text = ''
        this._type_ahead_timeout = null
        if (menu) {
            this._button.attr('aria-haspopup', 'menu')
            this._dropdown.attr('role', 'menu')
            this._links().attr('role', 'menuitem')
        }
        this._button.on('click', event => {
            // The event propagates to the document to collapse the other dropdowns.
            // The keyboard invoked click (Enter/Space) has no mouse click count.
            this.toggle(event.detail === 0)
        })
        this.element.on('keydown', this._on_key_down.bind(this))
        // Collapse when a link is activated (it may be handled in place).
        this._dropdown.on('click', 'a[href]', event => this.collapse())
        // Only one link is in the Tab order (the arrows move between them), so
        // that Tab leaves the dropdown instead of passing through all links.
        this._dropdown.on('focusin', 'a[href]', event => this._set_tab_stop(event.currentTarget))
        this.element.on('focusout', event => {
            // Collapse when the keyboard focus leaves the widget.
            if (event.relatedTarget && !this.element[0].contains(event.relatedTarget)) {
                this.collapse()
            }
        })
        let on_document_click = (event) => {
            if (!document.contains(this.element[0])) {
                // The widget was removed (such as when the content is reloaded).
                $(document).off('click', on_document_click)
            } else if (!this.element[0].contains(event.target)) {
                this.collapse()
            }
        }
        $(document).on('click', on_document_click)
        this.collapse()
        if (this.element[0].id && window.location.hash === '#focus-' + this.element[0].id) {
            // The page was loaded by a link from this dropdown, so the user
            // continues from here.  The fragment has served its purpose, so it
            // is removed from the URL.
            history.replaceState(history.state, '',
                                 window.location.pathname + window.location.search)
            lcg.landing.focus(this._button[0], lcg.Landing.CONTROL)
        }
    }

    _on_key_down(event) {
        let key = this._event_key(event)
        let target = event.target
        if (key === 'Escape' && this.expanded()) {
            this.collapse()
            this._button.focus()
        } else if (target === this._button[0]) {
            // Alt+Down works as in a select box (when the application
            // uses the arrows on the button otherwise).
            if (key !== 'Down' && key !== 'Alt-Down') {
                return
            }
            if (!this.expanded()) {
                this.expand(true)
            }
            if (!this._dropdown[0].contains(document.activeElement)) {
                this._links().first().focus()
            }
        } else if (this.expanded() && $(target).is('a') && key === 'Space') {
            // Activate the link by Space as well as by Enter (as a menu item).
            target.click()
        } else if (this.expanded() && $(target).is('a') && event.key.length === 1 &&
                   !event.ctrlKey && !event.altKey && !event.metaKey) {
            let link = this._type_ahead(target, event.key)
            if (link) {
                link.focus()
            }
        } else if (this.expanded() && $(target).is('a')) {
            let link = this._link_in_direction(target, key)
            if (link === undefined) {
                return
            }
            if (link) {
                link.focus()
            }
        } else {
            return
        }
        event.preventDefault()
        event.stopPropagation()
    }

    _links() {
        return this._dropdown.find('a[href]')
    }

    _current_link() {
        return this._links().filter('[aria-current]:not([aria-current="false"])')[0]
    }

    _set_tab_stop(link) {
        // Make given link the only link of the dropdown in the Tab order.
        this._links().attr('tabindex', '-1')
        $(link).removeAttr('tabindex')
    }

    _group(link) {
        // Return the group of given link (the panel when it is not in a group).
        return $(link).closest('[role="group"], .dropdown-panel')[0]
    }

    _type_ahead(link, char) {
        // Return the link to move the focus to from 'link' when 'char' is typed.
        // The characters typed in a quick succession are accumulated and the
        // link beginning with them is searched from 'link' on (the search for a
        // new text starts after it).  Repeating the same character cycles
        // through the links beginning with it.  Return null if none matches.
        clearTimeout(this._type_ahead_timeout)
        this._type_ahead_timeout = setTimeout(() => { this._type_ahead_text = '' }, 1000)
        let text = this._type_ahead_text + char.toLocaleLowerCase()
        this._type_ahead_text = text
        let repeated = [...text].every(c => c === text[0])
        let prefix = repeated ? text[0] : text
        let links = this._links().get()
        let start = links.indexOf(link) + (repeated ? 1 : 0)
        return (links.slice(start).concat(links.slice(0, start)).find(
            a => $(a).text().trim().toLocaleLowerCase().startsWith(prefix)) || null)
    }

    _link_in_direction(link, key) {
        // Return the element to move the focus to from 'link' by given key.
        // Return the button when moving up from the first row, null when there
        // is no link in given direction and undefined for unhandled keys.  The
        // up/down arrows move by rows within the group of 'link' and from its
        // first/last row to the first link of the previous/next group.
        let links = this._links().get()
        let index = links.indexOf(link)
        let group = this._group(link)
        let in_group = links.filter(a => this._group(a) === group)
        let rect = link.getBoundingClientRect()
        let center = (r) => r.left + r.width / 2
        let closest = (candidates) => {
            // Return the closest link horizontally in the closest row.
            if (candidates.length === 0) {
                return null
            }
            let distance = (r) => Math.abs(r.top - rect.top)
            let rects = candidates.map(a => [a, a.getBoundingClientRect()])
            let min_distance = Math.min(...rects.map(([a, r]) => distance(r)))
            return rects.filter(([a, r]) => distance(r) - min_distance < rect.height / 2)
                .sort(([a1, r1], [a2, r2]) => (Math.abs(center(r1) - center(rect)) -
                                               Math.abs(center(r2) - center(rect))))[0][0]
        }
        switch (key) {
        case 'Right':
            return links[index + 1] || null
        case 'Left':
            return links[index - 1] || null
        case 'Home':
            return links[0]
        case 'End':
            return links[links.length - 1]
        case 'Down':
            return (closest(in_group.filter(a => (a.getBoundingClientRect().top >
                                                  rect.top + rect.height / 2))) ||
                    links.slice(index + 1).find(a => this._group(a) !== group) ||
                    null)
        case 'Up': {
            let previous = links.slice(0, index).reverse().find(a => this._group(a) !== group)
            return (closest(in_group.filter(a => (a.getBoundingClientRect().top <
                                                  rect.top - rect.height / 2))) ||
                    (previous && links.find(a => this._group(a) === this._group(previous))) ||
                    this._button[0])
        }
        }
        return undefined
    }

    expanded() {
        return this.element.hasClass('expanded')
    }

    expand(focus_current) {
        // Expand the dropdown.  If 'focus_current' is true, the focus is moved
        // to the current link (when invoked from keyboard), so that the user
        // continues from there.  Doing so on mouse click would display the
        // keyboard focus indication unexpectedly.
        let dropdown = this._dropdown
        this.element.removeClass('collapsed').addClass('expanded')
        this._button.attr('aria-expanded', 'true')
        // Shift the dropdown to the left when it doesn't fit the window.
        dropdown.css({left: '', maxHeight: '', overflowY: ''})
        this.element.removeClass('upward')
        let margin = 8
        let rect = dropdown[0].getBoundingClientRect()
        let overflow = rect.right - (document.documentElement.clientWidth - margin)
        if (overflow > 0) {
            dropdown.css('left', -Math.max(0, Math.min(overflow, rect.left - margin)) + 'px')
        }
        // Display the dropdown above the button when it doesn't fit below it
        // and there is more space above.  Make it scrollable when it doesn't
        // fit either way.
        let button = this._button[0].getBoundingClientRect()
        let below = document.documentElement.clientHeight - button.bottom - margin
        let above = button.top - margin
        if (rect.height > below && above > below) {
            this.element.addClass('upward')
        }
        let space = Math.max(above, below)
        if (rect.height > (this.element.hasClass('upward') ? above : below)) {
            dropdown.css({maxHeight: Math.max(space, 0) + 'px', overflowY: 'auto'})
        }
        // Scroll the current link into view in a long scrollable dropdown.
        let current = this._current_link()
        this._set_tab_stop(current || this._links()[0])
        if (current) {
            dropdown.scrollTop(current.offsetTop - dropdown.height() / 2)
            if (focus_current) {
                current.focus({preventScroll: true})
            }
        }
    }

    collapse() {
        this.element.removeClass('expanded').addClass('collapsed')
        this._button.attr('aria-expanded', 'false')
    }

    set_current(link) {
        // Mark given link (DOM element or jQuery object) as the current one.
        this._links().removeAttr('aria-current')
        $(link).attr('aria-current', 'true')
    }

    toggle(focus_current) {
        if (this.expanded()) {
            this.collapse()
        } else {
            this.expand(focus_current)
        }
    }

}


lcg.DropdownSelection = class extends lcg.Dropdown {
    /* Dropdown for selecting one of the choices by links.
     *
     * This is the JavaScript counterpart of the Python class
     * 'lcg.DropdownSelection'.  The links are followed as ordinary links
     * unless a callback is set by 'on_select()'.
     *
     */

    constructor(element) {
        super(element)
        this._on_select_callback = null
        this._dropdown.on('click', 'a[href]', this._on_link_click.bind(this))
    }

    _on_link_click(event) {
        if (this._on_select_callback) {
            let link = event.currentTarget
            this.set_current(link)
            this._button.focus()
            this._on_select_callback(link)
            return false
        }
    }

    on_select(callback) {
        /* Handle the selection by given function instead of following the links.
         *
         * The function is called with the selected link (DOM element) as the
         * argument after it is made the current choice.
         */
        this._on_select_callback = callback
    }

    set_current(link) {
        // Mark given link as the current choice and display it in the button.
        super.set_current(link)
        this._button.find('.value').text($(link).text())
    }

}


lcg.Tooltip = class extends lcg.Widget {
    // Tooltip widget with asynchronlusly loaded content.
    // The content returned by the URL passed to constructor can be either an image or html
    // TODO: The class should be probably derived from lcg.Widget.

    constructor(url, x, y) {
        // url -- The URL from which the tooltip content should be loaded
        super($())
        this._abort = false
        this._ajax({
            url: url,
            method: 'GET',
        }, (response, status, xhr) => {
            if (this._abort) {
                return
            }
            let div = this.element = $(`<div class="tooltip-widget">`)
            let content_type = xhr.getResponseHeader('Content-Type')
            if (content_type === 'text/html') {
                div.html(response)
            } else if (content_type.substring(0, 6) === 'image/') {
                // The AJAX request was redundant in this case (the image will
                // be loaded again by the browser for the new img tag) but
                // there's no better way to tell automatically what the URL
                // points to and thanks to browser caching it should not
                // normally be a serious problem.
                div.append(`<img src="${url}" border="0" style="vertical-align: middle">`)
            } else {
                return
            }
            $(document.body).append(div)
            div.css({
                // Show a little on right to avoid onmouseout and infinite loop.
                left: (x + 20) + 'px',
                top: y + 'px',
                position: 'fixed',
                display: 'block',
            })

        })
    }

    remove() {
        this.element.remove()
        this._abort = true
    }

}


lcg.CollapsibleWidget = class extends lcg.Widget {
    /* Abstract base class for CollapsibleSection and CollapsiblePane.
     *
     * The content can be collapsed or expanded.  When collapsed, only
     * the title is displayed.  The title may be clicked to toggle the
     * content expansion state.  The title also contains a focusable control
     * (ARIA button), which toggles the expansion state from keyboard.
     *
     */

    constructor(element, collapsed) {
        super(element)
        let heading = this._heading = this._collapsible_heading()
        let control = this._control = this._collapsible_control(heading)
        let content = this._content = this._collapsible_content()
        heading.append('<span class="icon">')
        if (collapsed) {
            this.element.addClass('collapsed')
            content.hide()
        } else {
            this.element.addClass('expanded')
        }
        heading.on('click', e => {
            this.toggle()
            return false
        })
        control.on('keydown', this._on_key_down.bind(this))
        if (!content.attr('id')) {
            content.attr('id', this.element.attr('id') + '-collapsible-content')
        }
        control.attr('aria-expanded', collapsed ? 'false' : 'true')
        control.attr('aria-controls', content.attr('id'))
    }

    _define_keymap() {
        return {
            'Enter': this.toggle,
            'Space': this.toggle
        }
    }

    _collapsible_heading() {
        // Return the element toggling the expansion state when clicked.
    }

    _collapsible_control(heading) {
        // Return the focusable element inside heading (or heading itself).
        return heading
    }

    _collapsible_content() {
    }

    expanded() {
        return this.element.hasClass('expanded')
    }

    expand() {
        this.element.removeClass('collapsed')
        this.element.addClass('expanded')
        this._control.attr('aria-expanded', 'true')
        this._content.slideDown(200)
    }

    collapse() {
        this.element.removeClass('expanded')
        this.element.addClass('collapsed')
        this._control.attr('aria-expanded', 'false')
        this._content.slideUp(200)
    }

    toggle() {
        if (this.element.hasClass('collapsed')) {
            this.expand()
        } else {
            this.collapse()
        }
    }

}

lcg.CollapsibleSection = class extends lcg.CollapsibleWidget {
    /* Collapsible section widget.
     *
     * This is the Javascript counterpart of the Python class `lcg.CollapsibleSection'.
     */

    _collapsible_heading() {
        let heading = this.element.find('h1,h2,h3,h4,h5,h6,h7,h8').first()
        heading.addClass('collapsible-section-heading')
        return heading
    }

    _collapsible_control(heading) {
        // The heading itself must keep its role (for navigation by headings),
        // so the control is a link inside it.  The backref link is reused if
        // present, as links can not be nested.
        let control = heading.find('a.backref').first()
        if (!control.length) {
            control = heading.wrapInner('<a>').children('a').first()
        }
        control.attr('href', '#')
        control.attr('role', 'button')
        return control
    }

    _collapsible_content() {
        return this.element.find('div.section-content').first()
    }

}


lcg.CollapsiblePane = class extends lcg.CollapsibleWidget {
    /* Collapsible pane widget.
     *
     * This is the Javascript counterpart of the Python class `lcg.CollapsiblePane'.
     */

    _collapsible_heading() {
        return this.element.find('.pane-title').find('a')
    }

    _collapsible_content() {
        return this.element.find('.pane-content').first()
    }

}


lcg.AudioPositionSlider = class extends lcg.KeyHandler {
    /* Make the progress bar of a jPlayer based player a keyboard operable slider.
     *
     * The progress bar gets the ARIA 'slider' role, so that it is focusable,
     * assistive technologies announce the current playback position and the
     * user can move to any position within the current track: the arrow keys
     * move by a few seconds, PageUp/PageDown by a minute and Home/End to the
     * beginning/end.  Mouse and touch operation remains handled by jPlayer.
     *
     * Constructor arguments:
     *
     *   element -- The progress bar element as a jQuery object (usually the
     *     element with the class 'jp-progress').
     *   player -- The jPlayer instance element as a jQuery object.
     *
     */
    _STEP = 5 // Seconds
    _PAGE_STEP = 60 // Seconds

    constructor(element, player) {
        super()
        const _ = lcg.gettext('lcg')
        this._slider = element
        this._player = player
        this._value_text = _("%(position)s of %(duration)s")
        element.attr({
            'role': 'slider',
            'tabindex': 0,
            'aria-label': _("Playback position"),
            'aria-valuemin': 0
        })
        element.on('keydown', this._on_key_down.bind(this))
        element.on('focus', event => this._update())
        let events = ['setmedia', 'loadedmetadata', 'durationchange', 'timeupdate']
        player.bind(events.map(name => $.jPlayer.event[name]).join(' '),
                    this._on_player_update.bind(this))
        this._update()
    }

    _define_keymap() {
        return {
            'Left': function (event) { this._move(-this._STEP) },
            'Down': function (event) { this._move(-this._STEP) },
            'Right': function (event) { this._move(this._STEP) },
            'Up': function (event) { this._move(this._STEP) },
            'PageDown': function (event) { this._move(-this._PAGE_STEP) },
            'PageUp': function (event) { this._move(this._PAGE_STEP) },
            'Home': function (event) { this._seek(0) },
            'End': function (event) { this._seek(Infinity) }
        }
    }

    _status() {
        return this._player.data('jPlayer').status
    }

    _move(offset) {
        this._seek(this._status().currentTime + offset)
    }

    _seek(time) {
        let status = this._status()
        if (status.duration) {
            // Seeking to the very end would finish the playback (and possibly
            // start the next track), which is not what the user expects from
            // moving the slider, so stay a moment before the end.
            time = Math.max(0, Math.min(time, status.duration - 1))
            this._player.jPlayer(status.paused ? 'pause' : 'play', time)
            this._update(time)
        }
    }

    _on_player_update(event) {
        // Avoid announcing the steadily changing value of the focused slider
        // during playback.  The value is updated on the user's actions then.
        if (!(this._slider.is(':focus') && !event.jPlayer.status.paused)) {
            this._update()
        }
    }

    _update(time) {
        let status = this._status()
        let duration = Math.floor(status.duration || 0)
        let position = Math.min(Math.floor(time === undefined ? status.currentTime : time),
                                duration)
        let text = $.jPlayer.convertTime(position)
        if (duration) {
            text = this._value_text.replace('%(position)s', text)
                .replace('%(duration)s', $.jPlayer.convertTime(duration))
        }
        this._slider.attr({
            'aria-valuemax': duration,
            'aria-valuenow': position,
            'aria-valuetext': text
        })
    }

}


lcg.AudioPlayer = class extends lcg.Widget {

    constructor(elements, swf_uri) {
        super(elements)
        this._volume = 0.8
        this._player = this.element.find('.jp-player')
        this._player.jPlayer({
            volumechange: this._on_player_volume_change.bind(this),
            play: this._on_player_play.bind(this),
            pause: this._on_player_pause.bind(this),
            timeupdate: this._on_player_time_update.bind(this),
            swfPath: swf_uri || undefined,
            supplied: "mp3",
            wmode: "window",
            useStateClassSkin: true,
            autoBlur: false,
            smoothPlayBar: true,
            keyEnabled: true,
            remainingDuration: true,
            captureDuration: false,
            toggleDuration: true,
            volume: this._volume
        })
        new lcg.AudioPositionSlider(this.element.find('.jp-progress'), this._player)
        this.element.find('.jp-volume-bar-value').html(Math.round(100 * this._volume) + '%')
        let play_button = this.element.find('button.play-pause')
        this._play_label = play_button.attr('title')
        this._pause_label = play_button.attr('data-pause-label')
        this._remaining_label = this.element.find('.jp-duration').attr('title')
        this._duration_label = this.element.find('.jp-duration').attr('data-duration-label')
        this._bind('play-pause', this._play_pause)
        this._bind('fast-forward', this._skip, true)
        this._bind('rewind', this._skip, false)
        this._bind('volume-up', this._change_volume, true)
        this._bind('volume-down', this._change_volume, false)
        this.element.find('.jp-duration').on('click', this._on_toggle_duration.bind(this))
        play_button.on('keydown', this._on_key_down.bind(this))
    }

    _bind(name, handler, arg) {
        this.element.find('button.' + name).on('click', event => {
            handler.bind(this)(arg)
            $(event.target).focus()
            return false
        })
    }

    _define_keymap() {
        return {
            'Space': function (event, button) { this._play_pause() },
            'Left': function (event, button) { this._skip(false) },
            'Right': function (event, button) { this._skip(true) },
            'Up': function (event, button) { this._change_volume(true) },
            'Down': function (event, button) { this._change_volume(false) },
            'Ctrl-Shift-Left': function (event, button) { this._skip(false) },
            'Ctrl-Shift-Right': function (event, button) { this._skip(true) },
            'Ctrl-Shift-Up': function (event, button) { this._change_volume(true) },
            'Ctrl-Shift-Down': function (event, button) { this._change_volume(false) }
        }
    }

    _play_pause() {
        let status = this._player.data('jPlayer').status
        let action = (status.paused ? 'play' : 'pause')
        this._player.jPlayer(action)
    }

    _seek(time, play) {
        let command = (play ? 'play' : 'pause')
        this._player.jPlayer(command, time)
    }

    _skip(forward) {
        let player = this._player
        let status = player.data('jPlayer').status
        let position = status.currentTime
        let duration = status.duration
        let playing = !status.paused
        if (position !== null && duration !== null) {
            let skip = Math.max(Math.min(duration / 20, 30), 3) // Seconds
            position += skip * (forward ? 1 : -1)
            if (position > duration) {
                return
            }
            if (position < 0) {
                position = 0
            }
            this._seek(position, playing)
        }
    }

    _change_volume(up) {
        let player = this._player
        if (up && this._volume < 1) {
            this._volume = Math.min(this._volume + 0.05, 1)
            player.jPlayer('volume', this._volume)
        }
        if (!up && this._volume > 0) {
            this._volume = Math.max(this._volume - 0.05, 0)
            player.jPlayer('volume', this._volume)
        }
    }

    _on_player_volume_change(event) {
        this._volume = event.jPlayer.options.volume
        this.element.find('.jp-volume-bar-value').html(Math.round(100 * this._volume) + '%')
    }

    _set_play_button_label(label) {
        let button = this.element.find('button.play-pause')
        button.attr('title', label)
        button.find('span').html(label)
    }

    _on_player_play(event) {
        this._set_play_button_label(this._pause_label)
    }

    _on_player_pause(event) {
        this._set_play_button_label(this._play_label)
    }

    _on_toggle_duration(event) {
        let label
        if (this._player.data('jPlayer').options.remainingDuration) {
            label = this._remaining_label
        } else {
            label = this._duration_label
        }
        this.element.find('.jp-duration').attr('title', label)
        this.element.find('.duration-label').html(label)
    }

    _on_player_time_update(event) {
        let status = event.jPlayer.status
    }

    _absolute_uri(uri) {
        let origin = window.location.origin
        if (!origin) {
            // Fix for some older browsers (such as MSIE <= 8)...
            origin = window.location.protocol + "//" + window.location.hostname
            if (window.location.port && window.location.port !== 80) {
                origin += ':' + window.location.port
            }
        }
        if (uri.indexOf(origin) !== 0) {
            uri = origin + uri
        }
        return uri
    }

    _load_if_needed(uri) {
        let status = this._player.data('jPlayer').status
        if (status.media.mp3 !== this._absolute_uri(uri)) {
            this.load(uri)
        }
    }

    _media_type(uri) {
        let ext = uri.split('.').pop().toLowerCase()
        if (ext === 'mp3') {
            return {type: 'mp3', media: 'audio/mpeg'}
        } else if (ext === 'ogg' || ext === 'oga') {
            return {type: 'oga', media: 'audio/ogg codecs="vorbis"'}
        } else if (ext === 'wav' || ext === 'wave') {
            return {type: 'wav', media: 'audio/wav codecs="1"'}
        } else if (ext === 'aac' || ext === 'm4a') {
            return {type: 'aac', media: 'audio/mp4 codecs="mp4a.40.2"'}
        } else {
            return undefined
        }
    }

    _can_play_audio(uri) {
        let type = this._media_type(uri)
        if (!type) {
            return false
        }
        let audio = this.element.find('audio')
        if (audio.length) {
            // If the browser supports the <audio> tag, jPlayer will use it and
            // we can get the media support information from its API.
            return !!(audio.canPlayType && audio.canPlayType(type.media).replace(/no/, ''))
        } else if (!this.element.find('.jp-no-solution').visible()) {
            // The div 'jp-no-solution' made visible by jPlayer if Flash is unavailable
            // so the above condition means that the Flash fallback will be used and
            // thus we return true only for formats known to be supported by Flash.
            return (type.type == 'mp3' || type.type == 'aac')
        } else {
            return false
        }
    }

    load(uri) {
        this._player.jPlayer('setMedia', {
            mp3: uri
        })
    }

    play() {
        this._player.jPlayer('play')
    }

    bind_audio_control(element_id, uri) {
        if (this._can_play_audio(uri)) {
            // Only bind the player to the control if it is capable of playing
            // given media type.  Otherwise leave the original HTML element
            // untouched.  Suppose that it already provides some fallback
            // functionality (such as download).
            let element = this._element(element_id)
            element.on('click', event => {
                this._load_if_needed(uri)
                this._play_pause()
                return false
            })
            element.on('keydown', event => {
                this._load_if_needed(uri)
                this._on_key_down(event)
            })
        }
    }

}

lcg.Cookies = class {

    constructor(path, domain) {
        this.path = path || '/'
        this.domain = domain || null
    }

    set(name, value, days) {
        let cookie = (name +'='+ encodeURIComponent(String(value)) + '; ' +
                      'SameSite=Lax; ' +
                      'Path=' + escape(this.path))
        if (days) {
            let date = new Date()
            date.setTime(date.getTime() + (days*24*60*60*1000))
            cookie += '; Expires=' + date.toGMTString()
        }
        if (this.domain) {
            cookie += '; Domain=' + escape(this.domain)
        }

        document.cookie = cookie
    }

    get(name) {
        return document.cookie.split('; ').reduce((r, v) => {
            const parts = v.split('=')
            return parts[0] === name ? decodeURIComponent(parts[1]) : r
        }, '')
    }

    clear(name) {
        this.set(name, '', -1)
    }

    clearAll() {
        for (let name of document.cookie.split(';').map(s => s.split('=')[0].trim())) {
            this.clear(name)
        }
    }

}

lcg.cookies = new lcg.Cookies()

lcg.dedent = function (str) {
    return ('' + str).replace(/\n\s+/g, '');
}

lcg.widget_instance = function (element) {
    /* Return a JavaScript widget instance for given DOM element or null.
     *
     * If given DOM element has an associated JavaScript widget instance,
     * return this instance or return null if the element doesn't belong to a
     * JavaScript widget.
     *
     */
    if (element instanceof jQuery) {
        element = element[0]
    } else if (typeof element === 'string') {
        element = document.getElementById(element)
    }
    if (element && element._lcg_widget_instance) {
        return element._lcg_widget_instance
    }
    return null
}

lcg.Landing = class {
    /* Coordinate the initial focus and the announcements on page load.
     *
     * Screen reader users "land" on the page at the element which receives
     * the focus after the page is loaded.  Several parts of the page may want
     * to decide where it is (the main heading, a form control which reloaded
     * the page, a field with the 'autofocus' attribute) and what the screen
     * reader should announce (messages, the number of found records).  If
     * each of them moved the focus or filled a live region on its own, the
     * result would depend on their timing, and VoiceOver in Safari ignores
     * both the focus moved and the live regions changed before it finishes
     * processing the loaded page.
     *
     * So the parts of the page only register their wishes here and the page
     * lands once, after a delay:
     *
     *   - The focus candidates are registered by 'focus()' with a priority.
     *     The element with the 'autofocus' attribute is a candidate with the
     *     priority 'lcg.Landing.AUTOFOCUS'.  The candidate of the highest
     *     priority is focused (the first registered one of equal priorities).
     *
     *   - The messages to announce are registered by 'announce()' and the
     *     elements marked by the attribute 'data-lcg-announce' are collected
     *     on landing (its value 'alert' marks important messages, such as
     *     errors, which go first).  They are attached to the focused element
     *     as its description ('aria-describedby'), so the screen reader
     *     announces them together with the focused element, regardless of
     *     whether it reads the page automatically.  The original description
     *     is restored when the focus moves to another element (not when only
     *     the window loses focus, such as for a dialog of the browser).
     *
     *   - The content loaded asynchronously on page load may postpone the
     *     landing by 'defer()' to register its candidates and messages.
     *
     * The focus is not moved when the user moved it before landing.  The
     * messages are then announced through the live region, as well as when
     * there is no candidate to focus.
     *
     * After landing, 'focus()' moves the focus immediately (for content loaded
     * later, which was not deferred) and 'announce()' announces through the
     * live region, which is used for all changes of the page content after
     * landing.  The live regions exist from the start, as screen readers
     * ignore the live regions inserted with their content.
     *
     * Use the shared instance 'lcg.landing'.
     *
     */

    // Conventional priorities of focus candidates (any numbers may be used).
    static DEFAULT = 0  // Generic default, such as the main heading.
    static CONTENT = 10  // Content-specific place, such as a found record.
    static CONTROL = 20  // The form control which reloaded the page.
    static AUTOFOCUS = 30  // The element with the 'autofocus' attribute.

    // VoiceOver in Safari ignores the focus moved and live regions changed
    // before it finishes processing the loaded page.
    _DELAY = 500  // Milliseconds.
    // The longest time to wait for deferred content (see 'defer()').
    _MAX_DEFER = 3000  // Milliseconds.
    // The live region is cleared and filled after this delay, so that the
    // same message is announced again if repeated.
    _LIVE_REGION_DELAY = 100  // Milliseconds.

    constructor() {
        this._candidates = []
        this._messages = []
        this._deferred = []
        this._landed = false
        this._regions = null
        this._queue = {status: [], alert: []}
        this._counter = 0
        // The user pressing Tab before landing would start from the top of the
        // page and the focus would then stay there (moved by the user), so
        // such a Tab lands at once and its default action continues from the
        // landed element.  Registered right away, as the initialization
        // below only runs after the document is ready.  Only when a candidate
        // is registered already, as the focus would otherwise be moved by the
        // candidates registered after landing.
        this._early_tab = event => {
            if (event.key === 'Tab' && !event.ctrlKey && !event.altKey && !event.metaKey
                && !this._landed && this._candidates.length) {
                this._init_regions()
                this._land(true)
            }
        }
        document.addEventListener('keydown', this._early_tab, true)
        // Only the user's own input counts as moving the focus before landing.
        // VoiceOver in Safari may focus the first element of the page on load
        // by itself (when the keyboard focus follows its cursor), which must
        // not prevent landing.
        this._user_input = false
        for (let type of ['keydown', 'mousedown', 'pointerdown', 'touchstart']) {
            document.addEventListener(type, () => { this._user_input = true },
                                      {capture: true, once: true})
        }
        $(() => this._init())
    }

    _init_regions() {
        if (!this._regions) {
            this._regions = {
                status: this._hidden_element('role', 'status'),
                alert: this._hidden_element('role', 'alert'),
            }
        }
    }

    async _init() {
        this._init_regions()
        await new Promise(resolve => setTimeout(resolve, this._DELAY))
        await Promise.race([
            Promise.allSettled(this._deferred),
            new Promise(resolve => setTimeout(resolve, this._MAX_DEFER - this._DELAY)),
        ])
        document.removeEventListener('keydown', this._early_tab, true)
        if (!this._landed) {
            this._land()
        }
    }

    _hidden_element(...attr) {
        // Return a new element present only for assistive technologies.
        return $('<div class="lcg-assistive">').attr(...attr).css({
            position: 'absolute', width: '1px', height: '1px', overflow: 'hidden',
            clip: 'rect(0 0 0 0)', 'white-space': 'nowrap',
        }).appendTo(document.body)
    }

    _land(early = false) {
        // If 'early', the Tab key moves the focus on right after landing, so
        // the messages are announced through the live region rather than as
        // the description of the landed element.
        this._landed = true
        let autofocus = document.querySelector('[autofocus]')
        if (autofocus) {
            this._candidates.push({element: autofocus, priority: lcg.Landing.AUTOFOCUS})
        }
        let target = null
        let priority = null
        for (let candidate of this._candidates) {
            let element = this._resolve(candidate.element)
            if (element && document.contains(element)
                && (target === null || candidate.priority > priority)) {
                target = element
                priority = candidate.priority
            }
        }
        let messages = [
            ...[...document.querySelectorAll('[data-lcg-announce]')].map(element => ({
                message: element, alert: element.dataset.lcgAnnounce === 'alert',
            })),
            ...this._messages,
        ]
        messages.sort((a, b) => b.alert - a.alert) // Stable, keeps the order otherwise.
        let active = document.activeElement
        // The browser focuses the 'autofocus' element itself, so that doesn't
        // count as the user's move.  Neither does the target focused already,
        // as the browser also focuses the target of the URL fragment when it
        // becomes focusable (such as the found record of a list), nor any
        // focus moved without the user's input (see the constructor).
        if (target && (!active || active === document.body || active === autofocus
                       || active === target || !this._user_input)) {
            if (active) {
                // Focus the target (even if focused already) after attaching
                // the messages for the screen reader to announce them.
                active.blur()
            }
            if (messages.length && !early) {
                this._describe(target, messages.map(m => m.message))
            }
            this._focus(target)
            if (early) {
                for (let m of messages) {
                    this._announce(m.message, m.alert)
                }
            }
        } else {
            for (let m of messages) {
                this._announce(m.message, m.alert)
            }
        }
    }

    _resolve(element) {
        if (typeof element === 'function') {
            element = element()
        }
        if (element instanceof jQuery) {
            element = element[0]
        } else if (typeof element === 'string') {
            element = document.getElementById(element)
        }
        return element || null
    }

    _describe(target, messages) {
        // Attach given messages (strings or DOM elements) to the target
        // element's description until it loses focus.
        let created = []
        let ids = messages.map(message => {
            if (typeof message === 'string') {
                message = this._hidden_element('class', 'lcg-assistive').text(message)[0]
                created.push(message)
            }
            if (!message.id) {
                message.id = 'lcg-announcement-' + ++this._counter
            }
            return message.id
        })
        let original = target.getAttribute('aria-describedby')
        target.setAttribute('aria-describedby', [original, ...ids].filter(x => x).join(' '))
        // The element also loses focus when the whole window does, such as
        // when the browser opens its own dialog (Safari offers to save the
        // password after submitting a login form) or the user switches to
        // another application.  The element remains active then and receives
        // the focus back when the window does, so the description is kept for
        // the screen reader to announce the messages on return.
        let restore = () => {
            if (document.activeElement === target) {
                target.addEventListener('blur', restore, {once: true})
                return
            }
            if (original) {
                target.setAttribute('aria-describedby', original)
            } else {
                target.removeAttribute('aria-describedby')
            }
            created.forEach(element => element.remove())
        }
        target.addEventListener('blur', restore, {once: true})
    }

    _focus(element) {
        // The page is only scrolled when the element is not entirely visible
        // in the window.  The focus indication is suppressed until the user
        // interacts with the page by the CSS class 'initial-focus' (see
        // lcg-widgets.css), as a focused element on a freshly opened page
        // looks odd to sighted users.  ':focus-visible' alone doesn't ensure
        // that, because browsers also take the last user interaction into
        // account, so opening the page from the keyboard makes even the
        // scripted focus count as keyboard induced.
        let rect = element.getBoundingClientRect()
        let visible = rect.top >= 0 && rect.bottom <= document.documentElement.clientHeight
        let reveal = () => element.classList.remove('initial-focus')
        element.classList.add('initial-focus')
        element.addEventListener('blur', reveal, {once: true})
        document.addEventListener('keydown', reveal, {once: true})
        element.focus({preventScroll: visible})
    }

    _announce(message, alert) {
        // Announce through the live region.  The messages announced shortly
        // after each other are announced together.
        let kind = alert ? 'alert' : 'status'
        let queue = this._queue[kind]
        queue.push(typeof message === 'string' ? message : message.textContent.trim())
        if (queue.length === 1) {
            let region = this._regions[kind]
            region.text('')
            setTimeout(() => {
                region.text(queue.join(' '))
                queue.length = 0
            }, this._LIVE_REGION_DELAY)
        }
    }

    focus(element, priority = lcg.Landing.DEFAULT) {
        /* Register given element as a candidate for the initial focus.
         *
         * Arguments:
         *
         *   element -- DOM element, jQuery object, HTML element id or a
         *     function returning any of these or null.  The function is
         *     called on landing, so it may decide according to the state of
         *     the page at that time (when it returns null, the candidate is
         *     ignored).
         *   priority -- Number, see the class constants for the conventions.
         *
         * After landing, the element is focused immediately (if given).
         *
         */
        if (this._landed) {
            element = this._resolve(element)
            if (element) {
                this._focus(element)
            }
        } else {
            this._candidates.push({element, priority})
        }
    }

    announce(message, alert = false) {
        /* Announce given message to screen reader users.
         *
         * Arguments:
         *
         *   message -- String or DOM element (or jQuery object) containing the
         *     message.  When the element is displayed in the page, it is
         *     preferred to a string, as the message is then attached to the
         *     focused element on landing without creating a hidden copy which
         *     the screen reader would read once more when reading the page.
         *   alert -- True for important messages, such as errors.
         *
         */
        if (message instanceof jQuery) {
            message = message[0]
        }
        if (!message) {
            return
        }
        if (this._landed) {
            this._announce(message, alert)
        } else {
            this._messages.push({message, alert})
        }
    }

    defer(promise) {
        /* Postpone landing until given promise is settled.
         *
         * Used by the content loaded asynchronously on page load, which wants
         * to register its focus candidates and messages.  Landing doesn't wait
         * longer than '_MAX_DEFER' milliseconds since page load.  The promise
         * must be registered before the initial delay passes, typically when
         * the asynchronous request is sent on page load.
         *
         */
        this._deferred.push(promise)
    }

}

lcg.landing = new lcg.Landing()


lcg.copy_to_clipboard = function (text) {
    /* Copy given text to the system clipboard.
     *
     * Returns a promise, which is rejected when the text can't be copied.
     * Applications displaying the pages in an embedded browser without access
     * to the clipboard may replace this function by their own implementation.
     *
     */
    function copy_selection() {
        // The Clipboard API is not available on pages served by plain HTTP.
        const focused = document.activeElement
        const field = document.createElement('textarea')
        field.value = text
        field.readOnly = true
        field.style.position = 'fixed'
        field.style.opacity = '0'
        document.body.append(field)
        field.select()
        const success = document.execCommand('copy')
        field.remove()
        focused?.focus({preventScroll: true})
        if (!success) {
            throw new Error("Copying to clipboard failed")
        }
    }
    if (navigator.clipboard) {
        return navigator.clipboard.writeText(text).catch(copy_selection)
    }
    return new Promise(resolve => resolve(copy_selection()))
}


lcg.SectionLinks = class {
    /* Handle the buttons copying the URL of a section or page to the clipboard.
     *
     * The buttons are created by the Python class 'lcg.HtmlExporter' with the
     * argument 'section_links'.  The events are handled for the whole document,
     * so one shared instance serves all buttons, including those added later.
     *
     */

    _CONFIRMATION_TIME = 2000  // Milliseconds.

    constructor() {
        document.addEventListener('click', event => {
            const button = event.target.closest?.('button.section-link')
            if (button) {
                this._copy(button)
            }
        })
    }

    _copy(button) {
        const _ = lcg.gettext('lcg')
        // The URI may be relative to the current page.
        lcg.copy_to_clipboard(new URL(button.dataset.uri, document.baseURI).href).then(
            () => this._confirm(button, 'ok-icon', _("Link copied"), false),
            () => this._confirm(button, 'remove-icon', _("The link could not be copied"), true),
        )
    }

    _confirm(button, icon, message, alert) {
        const element = button.querySelector('.icon')
        element.className = 'icon ' + icon
        button.classList.add('confirmed')
        lcg.landing.announce(message, alert)
        clearTimeout(button._lcg_confirmation)
        button._lcg_confirmation = setTimeout(() => {
            element.className = 'icon link-icon'
            button.classList.remove('confirmed')
        }, this._CONFIRMATION_TIME)
    }

}

lcg.section_links = new lcg.SectionLinks()


// Use the page language (set by the server as the <html> 'lang' attribute) so
// that JavaScript UI strings are translated consistently with the page content,
// falling back to the browser language when the attribute is not present.
lcg.lang = (document.documentElement.lang || navigator.language || 'en').split('-')[0]
lcg.catalogs = {}

lcg.gettext = function (domain) {
    /* Return a gettext-like function for translating UI strings to the current page language.
     *
     * Usage (where 'domain' is the name of the gettext domain of the application):
     * const _ = lcg.gettext(domain)
     * console.log(_("Hello"))
     * console.log(_.pgettext("kings", "Crown"))
     * console.log(_.ngettext("1 file", "%d files", 2))
     *
     * The translations are read from the catalog embedded in the page by the
     * server (see LCG's HtmlExporter._head).  Untranslated strings (as well as
     * all strings when the installation provides no catalog for the current
     * language) are returned unchanged.
     *
     */
    function locale_data(data) {
        /* Convert locale data produced by pojson 0.7 to the format expected by Jed.
         * See https://pypi.org/project/pojson/
         */
        const meta = data[''] || {}
        const result = {'': {
            'domain': domain,
            'lang': lcg.lang,
            'plural_forms': meta['Plural-Forms'] || 'nplurals=2; plural=(n != 1);'
        }}
        for (const [key, value] of Object.entries(data)) {
            if (key !== '') {
                result[key] = value.slice(1)
            }
        }
        return result
    }

    if (!(domain in lcg.catalogs)) {
        // The catalog is embedded in the page rather than loaded asynchronously,
        // so that the translations are available immediately.  The scripts
        // typically translate their UI strings during page load, so anything
        // loaded asynchronously would come too late.  The catalogs only contain
        // the strings used by the JavaScript code, so they are small.
        const script = document.querySelector(`script[type="application/json"][data-gettext="${domain}"]`)
        // The catalog is intentionally left undefined when unavailable (an
        // untranslated language or an application which ships no catalog for
        // the domain).  The translation functions below then simply return the
        // original strings.  An "empty" Jed instance can not be used for that,
        // as it raises an error on any translation attempt.
        lcg.catalogs[domain] = script ? new Jed({
            'domain': domain,
            'locale_data': {[domain]: locale_data(JSON.parse(script.textContent))},
        }) : null
    }

    function translate(msgid) {
        return lcg.catalogs[domain]?.gettext(msgid) ?? msgid
    }
    translate.pgettext = function(context, msgid) {
        return lcg.catalogs[domain]?.pgettext(context, msgid) ?? msgid
    }
    translate.ngettext = function(singular, plural, n) {
        let catalog = lcg.catalogs[domain]
        if (catalog) {
            return catalog.ngettext(singular, plural, n)
        } else {
            return (n === 1 ? singular : plural)
        }
    }
    return translate
}
