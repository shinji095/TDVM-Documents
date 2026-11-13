import { el } from '../dom';
import { t } from '../../i18n';
export interface WorldRosterEntry { id:string;name:string;subtitle:string;portrait:string|null;rarity?:string;onSelect:()=>void }
export type WorldRosterData = Record<'cities'|'heroes'|'missionaries'|'merchants',WorldRosterEntry[]>;
const tabs=[['cities','Thành'],['heroes','Anh hùng'],['missionaries','Giáo sĩ'],['merchants','Thương nhân']] as const;
let serial=0;
export class WorldRoster {
  readonly element=el('section',{className:'world-roster',attrs:{'aria-label':t('Lực lượng trên bản đồ')}});
  private list=el('div',{className:'world-roster-list',attrs:{role:'tabpanel',tabindex:'0'}});
  private data:WorldRosterData={cities:[],heroes:[],missionaries:[],merchants:[]};
  private active:keyof WorldRosterData='heroes';
  private buttons:HTMLButtonElement[]=[];
  private id=++serial;
  constructor(){
    const bar=el('div',{className:'world-roster-tabs',attrs:{role:'tablist','aria-label':t('Quản lý bản đồ')}});
    tabs.forEach(([key,label],index)=>{const button=el('button',{text:t(label),attrs:{role:'tab',id:`world-roster-${this.id}-${key}`,'aria-controls':`world-roster-panel-${this.id}`}});
      button.onclick=()=>{this.active=key;this.render();};
      button.onkeydown=e=>{const next=e.key==='ArrowRight'?(index+1)%tabs.length:e.key==='ArrowLeft'?(index+tabs.length-1)%tabs.length:e.key==='Home'?0:e.key==='End'?tabs.length-1:-1;if(next<0)return;e.preventDefault();this.active=tabs[next][0];this.render();this.buttons[next].focus();};
      this.buttons.push(button);bar.appendChild(button);
    });
    this.list.id=`world-roster-panel-${this.id}`;this.element.append(bar,this.list);this.render();
  }
  setData(data:WorldRosterData){this.data=data;this.render();}
  private render(){
    const focus=this.list.contains(document.activeElement)?(document.activeElement as HTMLElement).dataset.rosterId:null,scroll=this.list.scrollTop;
    tabs.forEach(([key],i)=>{this.buttons[i].setAttribute('aria-selected',String(key===this.active));this.buttons[i].tabIndex=key===this.active?0:-1;});
    this.list.setAttribute('aria-labelledby',`world-roster-${this.id}-${this.active}`);this.list.replaceChildren();
    for(const entry of this.data[this.active]){const row=el('button',{className:'world-roster-row',attrs:{'data-roster-id':entry.id,title:t('Định vị {0}',entry.name)}});
      if(entry.portrait)row.appendChild(el('img',{attrs:{src:entry.portrait,alt:'',loading:'lazy'}}));
      else row.appendChild(el('span',{className:'world-roster-seal',text:this.active==='cities'?'⌂':'♙',attrs:{'aria-hidden':'true'}}));
      const info=el('span');info.append(el('strong',{text:entry.name,className:entry.rarity?`rarity-${entry.rarity.toLowerCase()}`:''}),el('small',{text:entry.subtitle}));row.append(info,el('span',{className:'world-roster-locate',text:'⌖',attrs:{'aria-hidden':'true'}}));row.onclick=entry.onSelect;this.list.appendChild(row);
    }
    if(!this.data[this.active].length)this.list.appendChild(el('p',{className:'unit-subtitle',text:t('Chưa có đối tượng trong nhóm này.')}));
    this.list.scrollTop=scroll;
    if(focus)this.list.querySelector<HTMLElement>(`[data-roster-id="${CSS.escape(focus)}"]`)?.focus({preventScroll:true});
  }
  destroy(){this.buttons.forEach(b=>{b.onclick=null;b.onkeydown=null;});this.element.remove();this.data={cities:[],heroes:[],missionaries:[],merchants:[]};}
}
