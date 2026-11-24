import { readFileSync } from "node:fs";
import { join } from "node:path";

let icon: string|undefined;
export function documentBrand(){
  icon ??= readFileSync(join(process.env.GK_BRANDING_DIR??join(__dirname,"../../../business/public/branding"),
    "goods-keeping-icon.png")).toString("base64");
  return '<div style="display:flex;align-items:center;gap:6px;margin:8px 0 0;font-size:8pt;color:#445570">'+
    '<img alt="" width="24" height="24" src="data:image/png;base64,'+icon+'">Generated with Goods Keeping</div>';
}
