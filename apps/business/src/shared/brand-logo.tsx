import Image from "next/image";

export const branding = {
  name: "Goods Keeping",
  logo: "/branding/goods-keeping-logo.png",
  icon: "/branding/goods-keeping-icon.png",
} as const;

export function BrandLogo({variant="full",className="",decorative=false,priority=false}:{
  variant?:"full"|"icon";className?:string;decorative?:boolean;priority?:boolean;
}){
  const icon=variant==="icon";
  return <Image src={icon?branding.icon:branding.logo} alt={decorative?"":branding.name}
    width={icon?192:1312} height={icon?192:1199} className={className}
    priority={priority} unoptimized style={{objectFit:"contain"}}/>;
}
