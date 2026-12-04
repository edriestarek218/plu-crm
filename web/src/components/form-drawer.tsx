"use client";
import { useRef } from "react";
import { X } from "lucide-react";

export function FormDrawer({label,children}:{label:string;children:React.ReactNode}) {
  const dialog=useRef<HTMLDialogElement>(null);
  function mayClose() {
    return !dialog.current?.querySelector("form[data-dirty=true]") || window.confirm("Close this form? Your draft will stay here until you leave this page.");
  }
  return <>
    <button type="button" className="primary" onClick={()=>dialog.current?.showModal()}>{label}</button>
    <dialog ref={dialog} className="form-drawer" aria-label={label} onCancel={event=>{if(!mayClose()) event.preventDefault()}}>
      <div className="dialog-head"><h2>{label}</h2><button type="button" aria-label="Close" onClick={()=>{if(mayClose()) dialog.current?.close()}}><X/></button></div>
      {children}
    </dialog>
  </>;
}
