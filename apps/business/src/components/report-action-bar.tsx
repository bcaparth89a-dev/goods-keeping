import { Download,Eye,FileSpreadsheet } from "lucide-react";

export function ReportActionBar({preview,pdf,excel,exporting=false,disabled=false}:{
  preview:()=>void;pdf?:()=>void;excel:()=>void;exporting?:boolean;disabled?:boolean;
}){
  return <div className="flex flex-wrap gap-2 print:hidden" aria-label="Report actions" role="group">
    <button className="entry-button" type="button" onClick={preview} disabled={exporting}><Eye size={16} aria-hidden/>View / print report</button>
    {pdf&&<button className="entry-button" type="button" onClick={pdf} disabled={disabled||exporting}>
      <Download size={16} aria-hidden/>{exporting?"Generating PDF…":"Download PDF"}</button>}
    <button className="entry-button" type="button" onClick={excel} disabled={disabled||exporting}><FileSpreadsheet size={16} aria-hidden/>Download Excel</button>
  </div>;
}
