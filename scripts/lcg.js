"use strict";window.lcg={}
lcg.KeyHandler=class{_keycodes={8:'Backspace',10:'Enter',13:'Enter',27:'Escape',32:'Space',33:'PageUp',34:'PageDown',35:'End',36:'Home',37:'Left',39:'Right',38:'Up',40:'Down'}
constructor(){this._keymap=this._define_keymap()}
_define_keymap(){return{}}
_event_key(event){let code=event.which
let key=undefined
if(code>=65&&code<=90){key=String.fromCharCode(code).toLowerCase()}else{key=this._keycodes[code]}
if(key){if(event.shiftKey){key='Shift-'+key}
if(event.altKey){key='Alt-'+key}
if(event.ctrlKey){key='Ctrl-'+key}}
return key}
_on_key_down(event){let command=this._keymap[this._event_key(event)]
if(command){event.preventDefault()
event.stopPropagation()
command.bind(this)(event,$(event.target))}}
_set_focus(element){if(element){setTimeout(()=>element.focus(),0)}}}
lcg.Widget=class extends lcg.KeyHandler{constructor(element){super()
this.element=this._element(element)
for(let e of this.element){e._lcg_widget_instance=this}}
_element(element){if(element instanceof jQuery){return element}else if(typeof element==='string'){return $('#'+$.escapeSelector(element))}else{return $(element)}}
_get_object_by_name(name){let namespaces=name.split(".")
let last_name=namespaces.pop()
let context=window
for(const x of namespaces){context=context[x]}
return context[last_name]}
_ajax(settings,callback,failure){function wrap(func){return function(){try{return func.apply(this,arguments)}catch(e){console.log(e)}
return undefined}}
if(settings.form){let data=settings.form.serializeArray()
for(let param in settings.data){if(settings.data.hasOwnProperty(param)){let item=data.find(item=>item.name===param)
if(item!==undefined){item.value=settings.data[param]}else{data.push({name:param,value:settings.data[param]})}}}
settings.url||=settings.form.attr('action')
settings.method||=settings.form.attr('method')
settings.data=data}
document.body.style.cursor="wait"
let result=$.ajax(settings).always(()=>document.body.style.cursor="default")
if(callback){result=result.done(wrap(callback))}
if(failure){result=result.fail(wrap(failure))}
return result}}
lcg.Button=class extends lcg.Widget{constructor(element,callback){super(element)
if(typeof callback==='string'){callback=this._get_object_by_name(callback)}
if(callback){this.element.find('button').on('click',event=>{callback(this)
return false})}}}
lcg.Menu=class extends lcg.Widget{static _MANAGE_TABINDEX=true
constructor(element){super(element)
this._hidden=this.element.closest('[aria-hidden="true"]').length!==0
this._init_menu(this.element.find('ul').first())}
_init_menu(ul){this._selected=null
this.items=this._init_items(ul,null)
let selected=this._initially_selected_item()
if(selected){this._select_item(selected)}}
_init_items(ul,parent){let items=[]
let base_id
if(parent){base_id=parent.attr('id')}else{base_id=this.element.attr('id')+'-item'}
for(let li of ul.children('li')){$(li).attr('role','presentation')
let item=$(li).children('a').first()
let prev=(items.length===0?null:items[items.length-1])
item.attr('id',base_id+'.'+(items.length+1))
this._init_item(item,prev,parent)
items.push(item)}
return items}
_init_item(item,prev,parent){item.attr('aria-selected','false')
item.on('keydown',this._on_key_down.bind(this))
item.on('click',event=>this._on_item_click(event,item))
if(this.constructor._MANAGE_TABINDEX||this._hidden){item.attr('tabindex','-1')}
item[0]._lcg_menu_item_data={prev:prev,next:null,parent:parent,submenu:null,menu:this,}
if(prev){this._data(prev).next=item}}
_data(item){return item[0]._lcg_menu_item_data}
_initially_selected_item(){let item
if(this.items.length!==0){let current=this.element.find('a.current').first()
if(current.length){item=current}else{item=this.items[0]}}else{item=null}
return item}
_selected_item(){return this._selected}
_select_item(item){let previously_selected_item=this._selected_item()
this._selected=item
if(item.attr('aria-selected')!==undefined){if(previously_selected_item){previously_selected_item.attr('aria-selected','false')}
item.attr('aria-selected','true')}
if(this.constructor._MANAGE_TABINDEX&&!this._hidden){if(previously_selected_item){previously_selected_item.attr('tabindex','-1')}
item.attr('tabindex','0')}}
_expand_item(item){return false}
_on_item_click(event,item){this._cmd_activate(event,item)
return false}
_cmd_prev(event,item){this._set_focus(this._data(item).prev)}
_cmd_next(event,item){this._set_focus(this._data(item).next)}
_cmd_activate(event,item){return}
focus(){let item=this._selected_item()
if(item){this._expand_item(item)
this._set_focus(item)}}}
lcg.Notebook=class extends lcg.Menu{static _activation_callbacks={}
static _COOKIE='lcg_last_notebook_tab'
constructor(element){super(element)}
_define_keymap(){return{'Left':this._cmd_prev,'Right':this._cmd_next,'Enter':this._cmd_activate,'Space':this._cmd_activate}}
_initially_selected_item(){let current=this.element.find('.notebook-switcher li a.current').first()
if(current.length!==0){return current}
return(this._current_location_selected_item()||this._last_saved_selected_item()||this.items[0])}
_init_items(ul,parent){ul.attr('role','tablist')
return super._init_items(ul,parent)}
_init_item(item,prev,parent){super._init_item(item,prev,parent)
item.attr('role','tab')
let href=item.attr('href')
let page=$(href.substr(href.indexOf('#')))
item[0]._lcg_notebook_page=page
page[0]._lcg_notebook_item=item
page.find('h1,h2,h3,h4,h5,h6').first().hide()
page.hide()
page.addClass('notebook-page')
page.attr('role','tabpanel')
page.attr('tabindex','0')
if(!page.attr('id')){page.attr('id',item.attr('id')+'-tabpanel')}
item.attr('aria-controls',page.attr('id'))}
_current_location_selected_item(){let match=self.location.href.match('#.+')
if(match){let target=document.getElementById(self.location.href.split('#',2)[1])
if(target&&this.element[0].contains(target)){return target._lcg_notebook_item||target.parentElement._lcg_notebook_item}}}
_last_saved_selected_item(){let cls=this.element.attr('class')
if(cls){let cookie=lcg.cookies.get(lcg.Notebook._COOKIE)
if(cookie){let parts=cookie.split(':',2)
if(parts[0]===cls){let page=this.element.find('#'+parts[1])
if(page.length&&page[0]._lcg_notebook_item){return page[0]._lcg_notebook_item}}}}
return null}
_select_item(item){let i,callback,repeat
let previously_selected_item=this._selected_item()
super._select_item(item)
if(!previously_selected_item||previously_selected_item[0]!==item[0]){if(previously_selected_item){previously_selected_item.removeClass('current')
previously_selected_item[0]._lcg_notebook_page.hide()}
item.addClass('current')
let page=item[0]._lcg_notebook_page
let cls=this.element.attr('class')
if(cls){let cookie=cls+':'+page.attr('id')
lcg.cookies.set(lcg.Notebook._COOKIE,cookie)}
page.show()
let callbacks=lcg.Notebook._activation_callbacks[page.attr('id')]
if(callbacks){for(let i=callbacks.length-1;i>=0;i--){callback=callbacks[i][0]
repeat=callbacks[i][1]
callback()
if(!repeat){callbacks.splice(i,1)}}}}}
_cmd_activate(event,item){this._select_item(item)
this._set_focus(item[0]._lcg_notebook_page)}}
lcg.Notebook.on_activation=function(page,callback,repeat){if(repeat===undefined){repeat=false}
let callbacks=lcg.Notebook._activation_callbacks[page.attr('id')]
if(!callbacks){callbacks=[]
lcg.Notebook._activation_callbacks[page.attr('id')]=callbacks}
callbacks.push([callback,repeat])}
lcg.FoldableTree=class extends lcg.Menu{constructor(element,toggle_button_tooltip){super(element)
this._expanded=false
$(this.element).attr('role','tree')
if(this._foldable&&toggle_button_tooltip){let button=$(`<button class="toggle-menu-expansion" title="${toggle_button_tooltip}">`).on('click',this._on_toggle_full_expansion.bind(this))
if(this._hidden){button.attr('tabindex','-1')}
$(this.element).find('ul').first().append(button)}}
_define_keymap(){return{'Up':this._cmd_up,'Ctrl-Shift-Up':this._cmd_up,'Down':this._cmd_down,'Ctrl-Shift-Down':this._cmd_down,'Shift-Up':this._cmd_prev,'Shift-Down':this._cmd_next,'Shift-Right':this._cmd_expand,'Shift-Left':this._cmd_collapse,'Right':this._cmd_expand,'Ctrl-Shift-Right':this._cmd_expand,'Left':this._cmd_collapse,'Ctrl-Shift-Left':this._cmd_collapse,'Escape':this._cmd_quit,'Enter':this._cmd_activate,'Space':this._cmd_activate}}
_init_menu(ul){this._foldable=false
super._init_menu(ul)}
_init_items(ul,parent){ul.attr('role','group')
return super._init_items(ul,parent)}
_init_item(item,prev,parent){super._init_item(item,prev,parent)
item.attr('role','treeitem')
let icon=item.find('.icon')
if(icon.length){icon.attr('role','presentation')}
let label=item.find('.label')
if(label.length){let label_id=item.attr('id')+'-label'
label.attr('id',label_id)
item.attr('aria-labelledby',label_id)}
let li=item.closest('li')
let submenu=li.find('ul').first()
if(submenu.length){if(li.hasClass('foldable')){if(!submenu.attr('id')){submenu.attr('id',item.attr('id')+'-submenu')}
item.attr('aria-controls',submenu.attr('id'))
let expander=li.find('.expander').first()
expander.attr('aria-controls',submenu.attr('id'))
expander.on('click',event=>this._on_expander_click(event,item))
expander.on('keydown',event=>{let key=this._event_key(event)
if(key==='Enter'||key==='Space'){event.preventDefault()
event.stopPropagation()
this._on_expander_click(event,item)}})
this._update_item(item,li.hasClass('expanded'))
this._foldable=true}
this._data(item).submenu=this._init_items(submenu,item)}}
_update_item(item,expanded){let li=item.closest('li')
let submenu=li.find('ul').first()
let expander=li.find('.expander').first()
let label=expander.attr(expanded?'data-collapse-label':'data-expand-label')
if(expanded){li.removeClass('collapsed')
li.addClass('expanded')}else{li.removeClass('expanded')
li.addClass('collapsed')}
submenu.attr('aria-hidden',expanded?'false':'true')
item.attr('aria-expanded',expanded?'true':'false')
expander.attr('aria-expanded',expanded?'true':'false')
expander.attr('title',label)
expander.find('.label').html(label)}
_expand_item(item){let expanded=false
if(item.closest('li').hasClass('collapsed')){this._update_item(item,true)
expanded=true}
if(this._data(item).parent){this._expand_item(this._data(item).parent)}
return expanded}
_collapse_item(item){if(item.closest('li').hasClass('expanded')){this._update_item(item,false)
return true}
return false}
_toggle_expansion(item){if(item.closest('li').hasClass('collapsed')){this._expand_item(item)}else{this._collapse_item(item)}}
_expand_recursively(item,expand){if(expand){this._expand_item(item)}else{this._collapse_item(item)}
const data=this._data(item)
if(data.submenu){this._expand_recursively(data.submenu[0],expand)}
if(data.next){this._expand_recursively(data.next,expand)}}
_next_item(item){let next
const data=this._data(item)
if(data.next){next=data.next}else if(data.parent&&this._data(data.parent).menu===this){next=this._next_item(data.parent)}
return next}
_cmd_up(event,item){let target=null
const data=this._data(item)
if(data.prev){target=data.prev
if(this._data(target).submenu&&data.prev.closest('li').hasClass('expanded')){let submenu=this._data(target).submenu
target=submenu[submenu.length-1]}}else{target=data.parent}
this._set_focus(target)}
_cmd_down(event,item){let target=null
const data=this._data(item)
if(data.submenu&&item.closest('li').hasClass('expanded')){target=this._data(item).submenu[0]}else{target=this._next_item(item)}
this._set_focus(target)}
_cmd_expand(event,item){const data=this._data(item)
if(!this._expand_item(item)&&data.submenu){this._set_focus(data.submenu[0])}}
_cmd_collapse(event,item){if(!this._collapse_item(item)){this._set_focus(this._data(item).parent)}}
_cmd_activate(event,item){self.location=item.attr('href')}
_cmd_quit(event,item){return}
_on_toggle_full_expansion(event){this._expanded=!this._expanded
this._expand_recursively(this.items[0],this._expanded)
let b=$(this.element).find('button.toggle-menu-expansion')
if(this._expanded){b.addClass('expanded')}else{b.removeClass('expanded')}}
_on_item_click(event,item){if($(event.target).closest('.label').length===0){this._toggle_expansion(item)
return false}
return super._on_item_click(event,item)}
_on_expander_click(event,item){this._toggle_expansion(item)
return false}}
lcg.PopupMenuBase=class extends lcg.Menu{constructor(element){super(element)
this._ignore_next_click=false
this.element.on('keydown',this._on_tab.bind(this))}
_on_tab(event){if(event.key==='Tab'&&lcg.popup_menu===this){let element=this._popup_element
this.dismiss(false)
if(element){element.focus()}}}
_define_keymap(){return{'Up':this._cmd_prev,'Down':this._cmd_next,'Enter':this._cmd_activate,'Space':this._cmd_activate,'Escape':this._cmd_quit}}
_cmd_quit(event,item){this.dismiss()}
_on_click(event){let outside=$(event.target).closest('div')[0]!==this.element[0]
if(this._ignore_next_click&&!outside){this._ignore_next_click=false
return}
this.dismiss()
if(outside){return false}}
_on_touchend(event){if(!this._touch_moved){let element=$(event.target)
if(element.closest('div')[0]!==this.element[0]||element.closest('.close-menu').length){this.dismiss()}else{this._cmd_activate(event,element.closest('a'))}
return false}}
popup(element,x,y,direction,selected_item_index){let active_menu=lcg.popup_menu
if(active_menu){active_menu.dismiss()
if(active_menu===this){return}}
lcg.popup_menu=this
this._popup_element=element
let menu=this.element
let selected_item
if(selected_item_index!==undefined&&selected_item_index!==null&&selected_item_index!==-1){selected_item=$(menu.find('ul').children()[selected_item_index]).find('a')}else{selected_item=menu.find('li.active a').first()}
this._select_item(selected_item)
menu.attr('style','display: none')
this._placeholder=$(document.createComment('popup-menu')).insertBefore(menu)
if(menu.attr('id')){this._placeholder.parent().attr('aria-owns',menu.attr('id'))}
menu.appendTo(document.body)
let position=(y)=>{let rect=element?element[0].getBoundingClientRect():{left:0,top:0}
return{left:rect.left+x+'px',top:rect.top+y+'px'}}
menu.css(position(y))
if(direction==='up'){let total_height=menu.height()
let css_height=menu.height()
y-=total_height
menu.css({height:0,display:'block',overflowY:'hidden'})
menu.animate({height:css_height+'px',top:position(y).top,},{duration:200,done:()=>{menu.css({overflowY:'auto'})
this._set_focus(selected_item)},})}else{menu.slideToggle(200,()=>this._set_focus(selected_item))}
this._on_touchstart_handler=(e)=>{this._touch_moved=false}
this._on_touchmove_handler=(e)=>{this._touch_moved=true}
this._on_touchend_handler=this._on_touchend.bind(this)
this._on_click_handler=this._on_click.bind(this)
this._on_scroll_handler=()=>menu.css(position(y))
window.addEventListener('scroll',this._on_scroll_handler,true)
$(document).on('touchstart',this._on_touchstart_handler)
$(document).on('touchmove',this._on_touchmove_handler)
$(document).on('touchend',this._on_touchend_handler)
$(document).on('click',this._on_click_handler)
if(element){element.attr('aria-expanded','true')}}
dismiss(restore_focus=true){window.removeEventListener('scroll',this._on_scroll_handler,true)
$(document).off('touchstart',this._on_touchstart_handler)
$(document).off('touchmove',this._on_touchmove_handler)
$(document).off('touchend',this._on_touchend_handler)
$(document).off('click',this._on_click_handler)
this.element.hide()
if(this._placeholder){this._placeholder.parent().removeAttr('aria-owns')
this._placeholder.replaceWith(this.element)
this._placeholder=null}
lcg.popup_menu=null
let element=this._popup_element
if(element){element.attr('aria-expanded','false')
if(restore_focus){this._set_focus(element)}}}}
lcg.popup_menu=null
lcg.PopupMenu=class extends lcg.PopupMenuBase{constructor(element,items,close_button_label){super(element)
this.items=items
this._close_button_label=close_button_label}
update(items){this.items=items
if(this.element.children().length){this.element.children().off()
this.element.empty()}}
create(){if(this.element.children().length!==0){return}
var ul=$('<ul role="menu">')
this.element.html(ul)
if(this.items.some(item=>item.icon)){this.element.addClass('with-icons')}
ul.attr('aria-label',this.element.attr('aria-label'))
this.element.removeAttr('aria-label')
let label_class='label'
for(let spec of this.items){let item=$(`<a href="${spec.uri || '#'}"><span class="label">${spec.label}</span></a>`)
let li=$('<li>').append(item)
if(spec.tooltip){item.attr('title',spec.tooltip)}
item[0]._lcg_popup_menu_item_spec=spec
if(spec.enabled===undefined||spec.enabled){li.addClass('active')}
if(spec.icon){item.prepend(`<span class="icon ${spec.icon}"></span>`)}
if(spec.cls){li.addClass(spec.cls)}
ul.append(li)}
let close=this._close_button_label;if(close){this.element.append($(`<a href="#" title="${close}" class="close-menu" role="button">${close}</a>`).on('click',e=>{this.dismiss();return false}))}
this._init_menu(ul)}
_init_item(item,prev,parent){super._init_item(item,prev,parent)
item.attr('role','menuitem')}
_on_key_down(event){this.element.addClass('keyboard-navigated')
super._on_key_down(event)}
_on_item_click(event,item){if(item.closest('li').hasClass('active')){this.dismiss()
let result=this._run_callback(event,item)
let uri=item[0]._lcg_popup_menu_item_spec.uri
if(uri&&result!==false){self.location=uri;}}
return false}
_cmd_activate(event,item){if(item.closest('li').hasClass('active')){this.dismiss()
let result=this._run_callback(event,item)
let uri=item[0]._lcg_popup_menu_item_spec.uri
if(uri&&result!==false){self.location=uri}}}
_run_callback(event,item){let spec=item[0]._lcg_popup_menu_item_spec
let callback=spec.callback
if(callback){if(typeof callback==='string'){callback=this._get_object_by_name(callback)}
let args=[event,this._popup_element]
if(spec.callback_args){args=args.concat(spec.callback_args)}
return callback.apply(this,args)}}
popup(event,element,selected_item_index){if(event){event.preventDefault()
event.stopPropagation()}
if(element===undefined){element=$(event.target)}
let menu=this.element
if(menu.children().length===0){this.create()}
let offset=element.offset()
let bottom=$(window).scrollTop()+$(window).height()
let menu_height=menu.height()
let direction,x,y
if(offset.top+element.height()+menu_height>bottom&&offset.top>menu_height){direction='up'}else{direction='down'}
if(event&&(event.detail===1||event.type==='contextmenu')){x=Math.min(event.pageX-offset.left,element.width())
y=Math.min(event.pageY-offset.top,element.height())
menu.removeClass('keyboard-navigated')}else{x=0
y=direction==='up'?0:element.height()
menu.addClass('keyboard-navigated')}
if(offset.left+x+menu.width()>$(window).width()+window.pageXOffset){x-=menu.width()}
this._ignore_next_click=event&&event.which!==1
super.popup(element,x,y,direction,selected_item_index)}}
lcg.PopupMenuCtrl=class extends lcg.Widget{constructor(element,selector){super(element)
let menu=lcg.widget_instance(this.element.find('.popup-menu-widget'))
let ctrl=this.element.find('.invoke-menu')
ctrl.on('click',e=>menu.popup(e,ctrl))
ctrl.on('keydown',this._on_key_down.bind(this))
ctrl.find('.popup-arrow').on('click',e=>menu.popup(e,ctrl))
ctrl.attr('role','button')
ctrl.attr('aria-haspopup','true')
ctrl.attr('aria-expanded','false')
ctrl.attr('aria-controls',menu.element.attr('id'))
if(selector){this.element.closest(selector).on('contextmenu',e=>menu.popup(e,ctrl))}
this._menu=menu}
_define_keymap(){return{'Enter':this._cmd_activate,'Space':this._cmd_activate}}
_cmd_activate(event,element){this._menu.popup(undefined,element)}}
lcg.Dropdown=class extends lcg.Widget{constructor(element,menu){super(element)
this._button=this.element.children('.dropdown-toggle')
this._dropdown=this.element.children('.dropdown-panel')
this._type_ahead_text=''
this._type_ahead_timeout=null
if(menu){this._button.attr('aria-haspopup','menu')
this._dropdown.attr('role','menu')
this._links().attr('role','menuitem')}
this._button.on('click',event=>{this.toggle(event.detail===0)})
this.element.on('keydown',this._on_key_down.bind(this))
this._dropdown.on('click','a[href]',event=>this.collapse())
this._dropdown.on('focusin','a[href]',event=>this._set_tab_stop(event.currentTarget))
this.element.on('focusout',event=>{if(event.relatedTarget&&!this.element[0].contains(event.relatedTarget)){this.collapse()}})
let on_document_click=(event)=>{if(!document.contains(this.element[0])){$(document).off('click',on_document_click)}else if(!this.element[0].contains(event.target)){this.collapse()}}
$(document).on('click',on_document_click)
this.collapse()
if(this.element[0].id&&window.location.hash==='#focus-'+this.element[0].id){history.replaceState(history.state,'',window.location.pathname+window.location.search)
lcg.landing.focus(this._button[0],lcg.Landing.CONTROL)}}
_on_key_down(event){let key=this._event_key(event)
let target=event.target
if(key==='Escape'&&this.expanded()){this.collapse()
this._button.focus()}else if(target===this._button[0]){if(key!=='Down'&&key!=='Alt-Down'){return}
if(!this.expanded()){this.expand(true)}
if(!this._dropdown[0].contains(document.activeElement)){this._links().first().focus()}}else if(this.expanded()&&$(target).is('a')&&key==='Space'){target.click()}else if(this.expanded()&&$(target).is('a')&&event.key.length===1&&!event.ctrlKey&&!event.altKey&&!event.metaKey){let link=this._type_ahead(target,event.key)
if(link){link.focus()}}else if(this.expanded()&&$(target).is('a')){let link=this._link_in_direction(target,key)
if(link===undefined){return}
if(link){link.focus()}}else{return}
event.preventDefault()
event.stopPropagation()}
_links(){return this._dropdown.find('a[href]')}
_current_link(){return this._links().filter('[aria-current]:not([aria-current="false"])')[0]}
_set_tab_stop(link){this._links().attr('tabindex','-1')
$(link).removeAttr('tabindex')}
_group(link){return $(link).closest('[role="group"], .dropdown-panel')[0]}
_type_ahead(link,char){clearTimeout(this._type_ahead_timeout)
this._type_ahead_timeout=setTimeout(()=>{this._type_ahead_text=''},1000)
let text=this._type_ahead_text+char.toLocaleLowerCase()
this._type_ahead_text=text
let repeated=[...text].every(c=>c===text[0])
let prefix=repeated?text[0]:text
let links=this._links().get()
let start=links.indexOf(link)+(repeated?1:0)
return(links.slice(start).concat(links.slice(0,start)).find(a=>$(a).text().trim().toLocaleLowerCase().startsWith(prefix))||null)}
_link_in_direction(link,key){let links=this._links().get()
let index=links.indexOf(link)
let group=this._group(link)
let in_group=links.filter(a=>this._group(a)===group)
let rect=link.getBoundingClientRect()
let center=(r)=>r.left+r.width/2
let closest=(candidates)=>{if(candidates.length===0){return null}
let distance=(r)=>Math.abs(r.top-rect.top)
let rects=candidates.map(a=>[a,a.getBoundingClientRect()])
let min_distance=Math.min(...rects.map(([a,r])=>distance(r)))
return rects.filter(([a,r])=>distance(r)-min_distance<rect.height/2).sort(([a1,r1],[a2,r2])=>(Math.abs(center(r1)-center(rect))-
Math.abs(center(r2)-center(rect))))[0][0]}
switch(key){case'Right':return links[index+1]||null
case'Left':return links[index-1]||null
case'Home':return links[0]
case'End':return links[links.length-1]
case'Down':return(closest(in_group.filter(a=>(a.getBoundingClientRect().top>rect.top+rect.height/2)))||links.slice(index+1).find(a=>this._group(a)!==group)||null)
case'Up':{let previous=links.slice(0,index).reverse().find(a=>this._group(a)!==group)
return(closest(in_group.filter(a=>(a.getBoundingClientRect().top<rect.top-rect.height/2)))||(previous&&links.find(a=>this._group(a)===this._group(previous)))||this._button[0])}}
return undefined}
expanded(){return this.element.hasClass('expanded')}
expand(focus_current){let dropdown=this._dropdown
this.element.removeClass('collapsed').addClass('expanded')
this._button.attr('aria-expanded','true')
dropdown.css({left:'',maxHeight:'',overflowY:''})
this.element.removeClass('upward')
let margin=8
let rect=dropdown[0].getBoundingClientRect()
let overflow=rect.right-(document.documentElement.clientWidth-margin)
if(overflow>0){dropdown.css('left',-Math.max(0,Math.min(overflow,rect.left-margin))+'px')}
let button=this._button[0].getBoundingClientRect()
let below=document.documentElement.clientHeight-button.bottom-margin
let above=button.top-margin
if(rect.height>below&&above>below){this.element.addClass('upward')}
let space=Math.max(above,below)
if(rect.height>(this.element.hasClass('upward')?above:below)){dropdown.css({maxHeight:Math.max(space,0)+'px',overflowY:'auto'})}
let current=this._current_link()
this._set_tab_stop(current||this._links()[0])
if(current){dropdown.scrollTop(current.offsetTop-dropdown.height()/2)
if(focus_current){current.focus({preventScroll:true})}}}
collapse(){this.element.removeClass('expanded').addClass('collapsed')
this._button.attr('aria-expanded','false')}
set_current(link){this._links().removeAttr('aria-current')
$(link).attr('aria-current','true')}
toggle(focus_current){if(this.expanded()){this.collapse()}else{this.expand(focus_current)}}}
lcg.DropdownSelection=class extends lcg.Dropdown{constructor(element){super(element)
this._on_select_callback=null
this._dropdown.on('click','a[href]',this._on_link_click.bind(this))}
_on_link_click(event){if(this._on_select_callback){let link=event.currentTarget
this.set_current(link)
this._button.focus()
this._on_select_callback(link)
return false}}
on_select(callback){this._on_select_callback=callback}
set_current(link){super.set_current(link)
this._button.find('.value').text($(link).text())}}
lcg.Tooltip=class extends lcg.Widget{constructor(url,x,y){super($())
this._abort=false
this._ajax({url:url,method:'GET',},(response,status,xhr)=>{if(this._abort){return}
let div=this.element=$(`<div class="tooltip-widget">`)
let content_type=xhr.getResponseHeader('Content-Type')
if(content_type==='text/html'){div.html(response)}else if(content_type.substring(0,6)==='image/'){div.append(`<img src="${url}" border="0" style="vertical-align: middle">`)}else{return}
$(document.body).append(div)
div.css({left:(x+20)+'px',top:y+'px',position:'fixed',display:'block',})})}
remove(){this.element.remove()
this._abort=true}}
lcg.CollapsibleWidget=class extends lcg.Widget{constructor(element,collapsed){super(element)
let heading=this._heading=this._collapsible_heading()
let control=this._control=this._collapsible_control(heading)
let content=this._content=this._collapsible_content()
heading.append('<span class="icon">')
if(collapsed){this.element.addClass('collapsed')
content.hide()}else{this.element.addClass('expanded')}
heading.on('click',e=>{this.toggle()
return false})
control.on('keydown',this._on_key_down.bind(this))
if(!content.attr('id')){content.attr('id',this.element.attr('id')+'-collapsible-content')}
control.attr('aria-expanded',collapsed?'false':'true')
control.attr('aria-controls',content.attr('id'))}
_define_keymap(){return{'Enter':this.toggle,'Space':this.toggle}}
_collapsible_heading(){}
_collapsible_control(heading){return heading}
_collapsible_content(){}
expanded(){return this.element.hasClass('expanded')}
expand(){this.element.removeClass('collapsed')
this.element.addClass('expanded')
this._control.attr('aria-expanded','true')
this._content.slideDown(200)}
collapse(){this.element.removeClass('expanded')
this.element.addClass('collapsed')
this._control.attr('aria-expanded','false')
this._content.slideUp(200)}
toggle(){if(this.element.hasClass('collapsed')){this.expand()}else{this.collapse()}}}
lcg.CollapsibleSection=class extends lcg.CollapsibleWidget{_collapsible_heading(){let heading=this.element.find('h1,h2,h3,h4,h5,h6,h7,h8').first()
heading.addClass('collapsible-section-heading')
return heading}
_collapsible_control(heading){let control=heading.find('a.backref').first()
if(!control.length){control=heading.wrapInner('<a>').children('a').first()}
control.attr('href','#')
control.attr('role','button')
return control}
_collapsible_content(){return this.element.find('div.section-content').first()}}
lcg.CollapsiblePane=class extends lcg.CollapsibleWidget{_collapsible_heading(){return this.element.find('.pane-title').find('a')}
_collapsible_content(){return this.element.find('.pane-content').first()}}
lcg.AudioPositionSlider=class extends lcg.KeyHandler{_STEP=5
_PAGE_STEP=60
constructor(element,player){super()
const _=lcg.gettext('lcg')
this._slider=element
this._player=player
this._value_text=_("%(position)s of %(duration)s")
element.attr({'role':'slider','tabindex':0,'aria-label':_("Playback position"),'aria-valuemin':0})
element.on('keydown',this._on_key_down.bind(this))
element.on('focus',event=>this._update())
let events=['setmedia','loadedmetadata','durationchange','timeupdate']
player.bind(events.map(name=>$.jPlayer.event[name]).join(' '),this._on_player_update.bind(this))
this._update()}
_define_keymap(){return{'Left':function(event){this._move(-this._STEP)},'Down':function(event){this._move(-this._STEP)},'Right':function(event){this._move(this._STEP)},'Up':function(event){this._move(this._STEP)},'PageDown':function(event){this._move(-this._PAGE_STEP)},'PageUp':function(event){this._move(this._PAGE_STEP)},'Home':function(event){this._seek(0)},'End':function(event){this._seek(Infinity)}}}
_status(){return this._player.data('jPlayer').status}
_move(offset){this._seek(this._status().currentTime+offset)}
_seek(time){let status=this._status()
if(status.duration){time=Math.max(0,Math.min(time,status.duration-1))
this._player.jPlayer(status.paused?'pause':'play',time)
this._update(time)}}
_on_player_update(event){if(!(this._slider.is(':focus')&&!event.jPlayer.status.paused)){this._update()}}
_update(time){let status=this._status()
let duration=Math.floor(status.duration||0)
let position=Math.min(Math.floor(time===undefined?status.currentTime:time),duration)
let text=$.jPlayer.convertTime(position)
if(duration){text=this._value_text.replace('%(position)s',text).replace('%(duration)s',$.jPlayer.convertTime(duration))}
this._slider.attr({'aria-valuemax':duration,'aria-valuenow':position,'aria-valuetext':text})}}
lcg.AudioPlayer=class extends lcg.Widget{constructor(elements,swf_uri){super(elements)
this._volume=0.8
this._player=this.element.find('.jp-player')
this._player.jPlayer({volumechange:this._on_player_volume_change.bind(this),play:this._on_player_play.bind(this),pause:this._on_player_pause.bind(this),timeupdate:this._on_player_time_update.bind(this),swfPath:swf_uri||undefined,supplied:"mp3",wmode:"window",useStateClassSkin:true,autoBlur:false,smoothPlayBar:true,keyEnabled:true,remainingDuration:true,captureDuration:false,toggleDuration:true,volume:this._volume})
new lcg.AudioPositionSlider(this.element.find('.jp-progress'),this._player)
this.element.find('.jp-volume-bar-value').html(Math.round(100*this._volume)+'%')
let play_button=this.element.find('button.play-pause')
this._play_label=play_button.attr('title')
this._pause_label=play_button.attr('data-pause-label')
this._remaining_label=this.element.find('.jp-duration').attr('title')
this._duration_label=this.element.find('.jp-duration').attr('data-duration-label')
this._bind('play-pause',this._play_pause)
this._bind('fast-forward',this._skip,true)
this._bind('rewind',this._skip,false)
this._bind('volume-up',this._change_volume,true)
this._bind('volume-down',this._change_volume,false)
this.element.find('.jp-duration').on('click',this._on_toggle_duration.bind(this))
play_button.on('keydown',this._on_key_down.bind(this))}
_bind(name,handler,arg){this.element.find('button.'+name).on('click',event=>{handler.bind(this)(arg)
$(event.target).focus()
return false})}
_define_keymap(){return{'Space':function(event,button){this._play_pause()},'Left':function(event,button){this._skip(false)},'Right':function(event,button){this._skip(true)},'Up':function(event,button){this._change_volume(true)},'Down':function(event,button){this._change_volume(false)},'Ctrl-Shift-Left':function(event,button){this._skip(false)},'Ctrl-Shift-Right':function(event,button){this._skip(true)},'Ctrl-Shift-Up':function(event,button){this._change_volume(true)},'Ctrl-Shift-Down':function(event,button){this._change_volume(false)}}}
_play_pause(){let status=this._player.data('jPlayer').status
let action=(status.paused?'play':'pause')
this._player.jPlayer(action)}
_seek(time,play){let command=(play?'play':'pause')
this._player.jPlayer(command,time)}
_skip(forward){let player=this._player
let status=player.data('jPlayer').status
let position=status.currentTime
let duration=status.duration
let playing=!status.paused
if(position!==null&&duration!==null){let skip=Math.max(Math.min(duration/20,30),3)
position+=skip*(forward?1:-1)
if(position>duration){return}
if(position<0){position=0}
this._seek(position,playing)}}
_change_volume(up){let player=this._player
if(up&&this._volume<1){this._volume=Math.min(this._volume+0.05,1)
player.jPlayer('volume',this._volume)}
if(!up&&this._volume>0){this._volume=Math.max(this._volume-0.05,0)
player.jPlayer('volume',this._volume)}}
_on_player_volume_change(event){this._volume=event.jPlayer.options.volume
this.element.find('.jp-volume-bar-value').html(Math.round(100*this._volume)+'%')}
_set_play_button_label(label){let button=this.element.find('button.play-pause')
button.attr('title',label)
button.find('span').html(label)}
_on_player_play(event){this._set_play_button_label(this._pause_label)}
_on_player_pause(event){this._set_play_button_label(this._play_label)}
_on_toggle_duration(event){let label
if(this._player.data('jPlayer').options.remainingDuration){label=this._remaining_label}else{label=this._duration_label}
this.element.find('.jp-duration').attr('title',label)
this.element.find('.duration-label').html(label)}
_on_player_time_update(event){let status=event.jPlayer.status}
_absolute_uri(uri){let origin=window.location.origin
if(!origin){origin=window.location.protocol+"//"+window.location.hostname
if(window.location.port&&window.location.port!==80){origin+=':'+window.location.port}}
if(uri.indexOf(origin)!==0){uri=origin+uri}
return uri}
_load_if_needed(uri){let status=this._player.data('jPlayer').status
if(status.media.mp3!==this._absolute_uri(uri)){this.load(uri)}}
_media_type(uri){let ext=uri.split('.').pop().toLowerCase()
if(ext==='mp3'){return{type:'mp3',media:'audio/mpeg'}}else if(ext==='ogg'||ext==='oga'){return{type:'oga',media:'audio/ogg codecs="vorbis"'}}else if(ext==='wav'||ext==='wave'){return{type:'wav',media:'audio/wav codecs="1"'}}else if(ext==='aac'||ext==='m4a'){return{type:'aac',media:'audio/mp4 codecs="mp4a.40.2"'}}else{return undefined}}
_can_play_audio(uri){let type=this._media_type(uri)
if(!type){return false}
let audio=this.element.find('audio')
if(audio.length){return!!(audio.canPlayType&&audio.canPlayType(type.media).replace(/no/,''))}else if(!this.element.find('.jp-no-solution').visible()){return(type.type=='mp3'||type.type=='aac')}else{return false}}
load(uri){this._player.jPlayer('setMedia',{mp3:uri})}
play(){this._player.jPlayer('play')}
bind_audio_control(element_id,uri){if(this._can_play_audio(uri)){let element=this._element(element_id)
element.on('click',event=>{this._load_if_needed(uri)
this._play_pause()
return false})
element.on('keydown',event=>{this._load_if_needed(uri)
this._on_key_down(event)})}}}
lcg.Cookies=class{constructor(path,domain){this.path=path||'/'
this.domain=domain||null}
set(name,value,days){let cookie=(name+'='+encodeURIComponent(String(value))+'; '+'SameSite=Lax; '+'Path='+escape(this.path))
if(days){let date=new Date()
date.setTime(date.getTime()+(days*24*60*60*1000))
cookie+='; Expires='+date.toGMTString()}
if(this.domain){cookie+='; Domain='+escape(this.domain)}
document.cookie=cookie}
get(name){return document.cookie.split('; ').reduce((r,v)=>{const parts=v.split('=')
return parts[0]===name?decodeURIComponent(parts[1]):r},'')}
clear(name){this.set(name,'',-1)}
clearAll(){for(let name of document.cookie.split(';').map(s=>s.split('=')[0].trim())){this.clear(name)}}}
lcg.cookies=new lcg.Cookies()
lcg.dedent=function(str){return(''+str).replace(/\n\s+/g,'');}
lcg.widget_instance=function(element){if(element instanceof jQuery){element=element[0]}else if(typeof element==='string'){element=document.getElementById(element)}
if(element&&element._lcg_widget_instance){return element._lcg_widget_instance}
return null}
lcg.Landing=class{static DEFAULT=0
static CONTENT=10
static CONTROL=20
static AUTOFOCUS=30
_DELAY=500
_MAX_DEFER=3000
_LIVE_REGION_DELAY=100
constructor(){this._candidates=[]
this._messages=[]
this._deferred=[]
this._landed=false
this._regions=null
this._queue={status:[],alert:[]}
this._counter=0
this._early_tab=event=>{if(event.key==='Tab'&&!event.ctrlKey&&!event.altKey&&!event.metaKey&&!this._landed&&this._candidates.length){this._init_regions()
this._land(true)}}
document.addEventListener('keydown',this._early_tab,true)
this._user_input=false
for(let type of['keydown','mousedown','pointerdown','touchstart']){document.addEventListener(type,()=>{this._user_input=true},{capture:true,once:true})}
$(()=>this._init())}
_init_regions(){if(!this._regions){this._regions={status:this._hidden_element('role','status'),alert:this._hidden_element('role','alert'),}}}
async _init(){this._init_regions()
await new Promise(resolve=>setTimeout(resolve,this._DELAY))
await Promise.race([Promise.allSettled(this._deferred),new Promise(resolve=>setTimeout(resolve,this._MAX_DEFER-this._DELAY)),])
document.removeEventListener('keydown',this._early_tab,true)
if(!this._landed){this._land()}}
_hidden_element(...attr){return $('<div class="lcg-assistive">').attr(...attr).css({position:'absolute',width:'1px',height:'1px',overflow:'hidden',clip:'rect(0 0 0 0)','white-space':'nowrap',}).appendTo(document.body)}
_land(early=false){this._landed=true
let autofocus=document.querySelector('[autofocus]')
if(autofocus){this._candidates.push({element:autofocus,priority:lcg.Landing.AUTOFOCUS})}
let target=null
let priority=null
for(let candidate of this._candidates){let element=this._resolve(candidate.element)
if(element&&document.contains(element)&&(target===null||candidate.priority>priority)){target=element
priority=candidate.priority}}
let messages=[...[...document.querySelectorAll('[data-lcg-announce]')].map(element=>({message:element,alert:element.dataset.lcgAnnounce==='alert',})),...this._messages,]
messages.sort((a,b)=>b.alert-a.alert)
let active=document.activeElement
if(target&&(!active||active===document.body||active===autofocus||active===target||!this._user_input)){if(active){active.blur()}
if(messages.length&&!early){this._describe(target,messages.map(m=>m.message))}
this._focus(target)
if(early){for(let m of messages){this._announce(m.message,m.alert)}}}else{for(let m of messages){this._announce(m.message,m.alert)}}}
_resolve(element){if(typeof element==='function'){element=element()}
if(element instanceof jQuery){element=element[0]}else if(typeof element==='string'){element=document.getElementById(element)}
return element||null}
_describe(target,messages){let created=[]
let ids=messages.map(message=>{if(typeof message==='string'){message=this._hidden_element('class','lcg-assistive').text(message)[0]
created.push(message)}
if(!message.id){message.id='lcg-announcement-'+ ++this._counter}
return message.id})
let original=target.getAttribute('aria-describedby')
target.setAttribute('aria-describedby',[original,...ids].filter(x=>x).join(' '))
let restore=()=>{if(document.activeElement===target){target.addEventListener('blur',restore,{once:true})
return}
if(original){target.setAttribute('aria-describedby',original)}else{target.removeAttribute('aria-describedby')}
created.forEach(element=>element.remove())}
target.addEventListener('blur',restore,{once:true})}
_focus(element){let rect=element.getBoundingClientRect()
let visible=rect.top>=0&&rect.bottom<=document.documentElement.clientHeight
let reveal=()=>element.classList.remove('initial-focus')
element.classList.add('initial-focus')
element.addEventListener('blur',reveal,{once:true})
document.addEventListener('keydown',reveal,{once:true})
element.focus({preventScroll:visible})}
_announce(message,alert){let kind=alert?'alert':'status'
let queue=this._queue[kind]
queue.push(typeof message==='string'?message:message.textContent.trim())
if(queue.length===1){let region=this._regions[kind]
region.text('')
setTimeout(()=>{region.text(queue.join(' '))
queue.length=0},this._LIVE_REGION_DELAY)}}
focus(element,priority=lcg.Landing.DEFAULT){if(this._landed){element=this._resolve(element)
if(element){this._focus(element)}}else{this._candidates.push({element,priority})}}
announce(message,alert=false){if(message instanceof jQuery){message=message[0]}
if(!message){return}
if(this._landed){this._announce(message,alert)}else{this._messages.push({message,alert})}}
defer(promise){this._deferred.push(promise)}}
lcg.landing=new lcg.Landing()
lcg.copy_to_clipboard=function(text){function copy_selection(){const focused=document.activeElement
const field=document.createElement('textarea')
field.value=text
field.readOnly=true
field.style.position='fixed'
field.style.opacity='0'
document.body.append(field)
field.select()
const success=document.execCommand('copy')
field.remove()
focused?.focus({preventScroll:true})
if(!success){throw new Error("Copying to clipboard failed")}}
if(navigator.clipboard){return navigator.clipboard.writeText(text).catch(copy_selection)}
return new Promise(resolve=>resolve(copy_selection()))}
lcg.SectionLinks=class{_CONFIRMATION_TIME=2000
constructor(){document.addEventListener('click',event=>{const button=event.target.closest?.('button.section-link')
if(button){this._copy(button)}})}
_copy(button){const _=lcg.gettext('lcg')
lcg.copy_to_clipboard(new URL(button.dataset.uri,document.baseURI).href).then(()=>this._confirm(button,'ok-icon',_("Link copied"),false),()=>this._confirm(button,'remove-icon',_("The link could not be copied"),true),)}
_confirm(button,icon,message,alert){const element=button.querySelector('.icon')
element.className='icon '+icon
button.classList.add('confirmed')
lcg.landing.announce(message,alert)
clearTimeout(button._lcg_confirmation)
button._lcg_confirmation=setTimeout(()=>{element.className='icon link-icon'
button.classList.remove('confirmed')},this._CONFIRMATION_TIME)}}
lcg.section_links=new lcg.SectionLinks()
lcg.lang=(document.documentElement.lang||navigator.language||'en').split('-')[0]
lcg.catalogs={}
lcg.gettext=function(domain){function locale_data(data){const meta=data['']||{}
const result={'':{'domain':domain,'lang':lcg.lang,'plural_forms':meta['Plural-Forms']||'nplurals=2; plural=(n != 1);'}}
for(const[key,value]of Object.entries(data)){if(key!==''){result[key]=value.slice(1)}}
return result}
if(!(domain in lcg.catalogs)){const script=document.querySelector(`script[type="application/json"][data-gettext="${domain}"]`)
lcg.catalogs[domain]=script?new Jed({'domain':domain,'locale_data':{[domain]:locale_data(JSON.parse(script.textContent))},}):null}
function translate(msgid){return lcg.catalogs[domain]?.gettext(msgid)??msgid}
translate.pgettext=function(context,msgid){return lcg.catalogs[domain]?.pgettext(context,msgid)??msgid}
translate.ngettext=function(singular,plural,n){let catalog=lcg.catalogs[domain]
if(catalog){return catalog.ngettext(singular,plural,n)}else{return(n===1?singular:plural)}}
return translate}