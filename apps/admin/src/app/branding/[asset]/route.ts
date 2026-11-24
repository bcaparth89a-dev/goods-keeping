import { readFile } from "node:fs/promises";
import { join } from "node:path";

const assets=["goods-keeping-logo.png","goods-keeping-icon.png"];
export const dynamic="force-static";
export const dynamicParams=false;
export function generateStaticParams(){return assets.map(asset=>({asset}));}

export async function GET(_request:Request,{params}:{params:Promise<{asset:string}>}){
  const {asset}=await params;
  if(!assets.includes(asset))return new Response(null,{status:404});
  const source=process.env.GK_BRANDING_DIR??join(process.cwd(),"../business/public/branding");
  return new Response(new Uint8Array(await readFile(join(source,asset))),{
    headers:{"Content-Type":"image/png","Cache-Control":"public, max-age=3600"},
  });
}
