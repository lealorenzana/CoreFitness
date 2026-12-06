import { useEffect, useState, type ReactNode, type CSSProperties } from 'react';

export default function CataloguePhoto({src,alt,index=0,fallback}:{src:string|null;alt:string;index?:number;fallback:ReactNode}) {
  const [failed,setFailed]=useState(false);
  const [edge,setEdge]=useState<string>();
  useEffect(()=>{
    if(!src)return;
    let alive=true;
    // Read a CORS-safe copy. The displayed photo still works if its host disallows canvas access.
    const sample=new Image();
    sample.crossOrigin='anonymous';
    sample.onload=()=>{
      try {
        const canvas=document.createElement('canvas');canvas.width=canvas.height=12;
        const ctx=canvas.getContext('2d');if(!ctx)return;
        ctx.drawImage(sample,0,0,12,12);
        const pixels=ctx.getImageData(0,0,12,12).data;
        const colors=new Map<string,{count:number;r:number;g:number;b:number}>();
        for(let y=0;y<12;y++)for(let x=0;x<12;x++)if(x===0||y===0||x===11||y===11){
          const i=(y*12+x)*4;if(pixels[i+3]<200)continue;
          const r=pixels[i],g=pixels[i+1],b=pixels[i+2];
          const key=[r,g,b].map(n=>Math.round(n/24)).join(',');
          const c=colors.get(key)??{count:0,r:0,g:0,b:0};
          c.count++;c.r+=r;c.g+=g;c.b+=b;colors.set(key,c);
        }
        const common=[...colors.values()].sort((a,b)=>b.count-a.count)[0];
        if(alive&&common)setEdge(`rgb(${Math.round(common.r/common.count)},${Math.round(common.g/common.count)},${Math.round(common.b/common.count)})`);
      }catch{/* Cross-origin photos retain the soft image extension below. */}
    };
    sample.src=src;
    return()=>{alive=false;};
  },[src]);
  return <span className="sr-product-image" data-tint={index%4} data-photo={!!src&&!failed} style={edge?{'--sr-photo-edge':edge} as CSSProperties:undefined}>{src&&!failed?<><img className="sr-photo-extension" src={src} alt="" aria-hidden loading="lazy"/><img className="sr-photo-main" src={src} alt={alt} onError={()=>setFailed(true)} loading="lazy"/></>:fallback}</span>;
}
