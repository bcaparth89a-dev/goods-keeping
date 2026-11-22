"use client";

import { useEffect,useId,useRef,useState,type InputHTMLAttributes,type KeyboardEvent } from "react";

type Option={value:string;detail?:string};
type Labels={title:string;loading:string;empty:string;error:string};
export function SmartField({options,labels,loading,failed,onText,onActive,onChange,onBlur,onFocus,...props}:InputHTMLAttributes<HTMLInputElement>&{
  options:Option[];labels:Labels;loading?:boolean;failed?:boolean;onText:(value:string)=>void;onActive?:(value:boolean)=>void;
}){
  const id=useId();
  const field=useRef<HTMLInputElement>(null),popup=useRef<HTMLDivElement>(null);
  const [opened,setOpened]=useState(false);
  const [active,setActive]=useState(-1);
  const [term,setTerm]=useState("");
  const visible=opened&&term.trim().length>=2;
  const display=[...new Map(options.map(item=>[item.value,item])).values()].slice(0,12);
  useEffect(()=>{
    const menu=popup.current,input=field.current;
    if(!menu||!input)return;
    if(!visible){if(menu.matches(":popover-open"))menu.hidePopover();return;}
    function position(){
      if(!menu||!input)return;
      const rect=input.getBoundingClientRect(),width=Math.min(Math.max(rect.width,240),innerWidth-16);
      const below=innerHeight-rect.bottom-6, above=rect.top-6;
      const downward=below>=160||below>=above;
      menu.style.width=width+"px";
      menu.style.left=Math.min(Math.max(rect.left,8),innerWidth-width-8)+"px";
      menu.style.top=downward?rect.bottom+4+"px":"auto";
      menu.style.bottom=downward?"auto":innerHeight-rect.top+4+"px";
      menu.style.maxHeight=Math.max(32,Math.min(220,downward?below:above))+"px";
    }
    position();
    if(!menu.matches(":popover-open"))menu.showPopover();
    window.addEventListener("scroll",position,true);
    window.addEventListener("resize",position);
    return()=>{window.removeEventListener("scroll",position,true);window.removeEventListener("resize",position);};
  },[visible]);
  function close(){setOpened(false);setActive(-1);onActive?.(false);}
  function pick(value:string){
    const input=field.current;
    if(input){
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value")?.set?.call(input,value);
      input.dispatchEvent(new Event("input",{bubbles:true}));
    }
    setTerm(value);onText(value);close();
  }
  function keys(event:KeyboardEvent<HTMLInputElement>){
    props.onKeyDown?.(event);
    if(event.defaultPrevented||event.nativeEvent.isComposing||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return;
    const key=event.key;
    if(key==="Escape"&&visible){event.preventDefault();event.stopPropagation();close();}
    if((key==="ArrowDown"||key==="ArrowUp")&&visible&&display.length){
      event.preventDefault();
      const next=key==="ArrowDown"?(active+1)%display.length:active<=0?display.length-1:active-1;
      setActive(next);document.getElementById(id+"-"+next)?.scrollIntoView({block:"nearest"});
    }
    if(key==="Enter"&&visible&&display[active]){event.preventDefault();pick(display[active].value);}
  }
  return <>
    <input {...props} ref={field} autoComplete={props.autoComplete??"off"} role="combobox" aria-autocomplete="list" aria-expanded={visible}
      aria-label={props["aria-label"]??(props.id||props["aria-labelledby"]?undefined:labels.title)}
      aria-controls={visible?id:undefined} aria-activedescendant={visible&&display[active]?id+"-"+active:undefined} onKeyDown={keys}
      onFocus={event=>{setTerm(event.currentTarget.value);onText(event.currentTarget.value);setOpened(true);onActive?.(true);onFocus?.(event);}}
      onChange={event=>{setTerm(event.target.value);onText(event.target.value);setOpened(true);setActive(-1);onActive?.(true);onChange?.(event);}}
      onBlur={event=>{close();onBlur?.(event);}}/>
    <div ref={popup} popover="manual" className="fixed inset-auto m-0 overflow-auto rounded-md border border-blue-100 bg-white p-1 text-sm text-[#123d63] shadow-lg print:hidden">
      <ul id={id} role="listbox" aria-label={labels.title}>
        {display.map((item,i)=><li key={item.value} id={id+"-"+i} role="option" aria-selected={i===active}
          className={"cursor-pointer rounded px-2 py-1.5 "+(i===active?"bg-blue-100":"hover:bg-blue-50")}
          onMouseDown={e=>e.preventDefault()} onClick={()=>pick(item.value)}>
          <span>{item.value}</span>{item.detail&&<span className="ms-2 text-xs text-slate-600">{item.detail}</span>}
        </li>)}
      </ul>
      {!display.length&&<p role="status" className="p-2 text-xs">{failed?labels.error:loading?labels.loading:labels.empty}</p>}
    </div>
  </>;
}

export function moveResults(event:KeyboardEvent<HTMLElement>,root:HTMLElement|null){
  if(event.nativeEvent.isComposing||event.defaultPrevented||!root)return;
  const nodes=[...root.querySelectorAll<HTMLElement>("[data-search-result]")];
  const index=nodes.indexOf(document.activeElement as HTMLElement);
  if(event.key==="ArrowDown"&&nodes.length){event.preventDefault();nodes[(index+1)%nodes.length].focus();}
  if(event.key==="ArrowUp"&&nodes.length){event.preventDefault();(index<=0?nodes.at(-1):nodes[index-1])?.focus();}
}
