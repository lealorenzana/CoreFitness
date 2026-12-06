import { useCallback, useEffect, useState, type ReactNode, type CSSProperties } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Barbell, Check, Drop, Heart, MagnifyingGlass, Minus, Plus, SlidersHorizontal, ShoppingBag, Storefront, TShirt } from '@phosphor-icons/react';
import { Page } from '../components/ui/page';
import Avatar from '../components/ui/Avatar';
import { SkeletonList } from '../components/ui/Skeleton';
import ShopCheckout from '../components/shop/ShopCheckout';
import MyShopOrders from '../components/shop/MyShopOrders';
import { supabase } from '../lib/supabaseClient';
import { getMyProfile } from '../lib/api/profiles';
import { myCoachPicks, myShopOrders, shopSettings, type CoachPick, type ShopOrder, type ShopSettings } from '../lib/api/shop';
import { waitForPayment } from '../lib/api/paymongo';
import { toast } from '../components/ui/Toast';
import './shop-reference.css';

type Product = { id:string;name:string;category:string;description:string|null;price:number;photo:string|null;availability:'in_stock'|'low'|'sold_out' };
const peso=(n:number)=>`₱${n.toLocaleString('en-PH',{maximumFractionDigits:2})}`;
function CategoryIcon({category,size=22}:{category:string;size?:number}) {
  const Icon=/drink|water|protein|supplement/i.test(category)?Drop:/gear|apparel|towel|shirt/i.test(category)?TShirt:/equipment|glove|strap/i.test(category)?Barbell:Storefront;
  return <Icon size={size} weight="duotone" aria-hidden/>;
}
function ProductImage({product:p,index=0}:{product:Product;index?:number}) {
  const [failed,setFailed]=useState(false);
  const [edge,setEdge]=useState<string>();
  useEffect(()=>{
    if(!p.photo)return;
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
    sample.src=p.photo;
    return()=>{alive=false;};
  },[p.photo]);
  return <span className="sr-product-image" data-tint={index%4} data-photo={!!p.photo&&!failed} style={edge?{'--sr-photo-edge':edge} as CSSProperties:undefined}>{p.photo&&!failed?<><img className="sr-photo-extension" src={p.photo} alt="" aria-hidden loading="lazy"/><img className="sr-photo-main" src={p.photo} alt={p.name} onError={()=>setFailed(true)} loading="lazy"/></>:<CategoryIcon category={p.category} size={58}/>}</span>;
}

/** The gym's existing shop API and checkout, presented as a photo-led storefront. */
export default function ShopReferencePage() {
  const navigate=useNavigate();
  const [params,setParams]=useSearchParams();
  const [products,setProducts]=useState<Product[]>([]),[settings,setSettings]=useState<ShopSettings|null>(null);
  const [orders,setOrders]=useState<ShopOrder[]|null>([]),[picks,setPicks]=useState<CoachPick[]>([]);
  const [profile,setProfile]=useState<{name:string;photo:string|null}>({name:'Member',photo:null});
  const [loading,setLoading]=useState(true),[error,setError]=useState(false),[basket,setBasket]=useState<Record<string,number>>({});
  const [saved,setSaved]=useState<Set<string>>(new Set()),[query,setQuery]=useState(''),[category,setCategory]=useState('All');
  const [filters,setFilters]=useState(false),[availableOnly,setAvailableOnly]=useState(false),[savedOnly,setSavedOnly]=useState(false),[sort,setSort]=useState('default');
  const view=params.get('view')??'home',productId=params.get('product');
  const ordering=!!settings&&settings.mode!=='showcase';
  const load=useCallback(async()=>{
    setLoading(true);setError(false);
    try {
      const [catalog,s,o,p]=await Promise.all([supabase.rpc('shop_catalog'),shopSettings(),myShopOrders(),myCoachPicks()]);
      if(catalog.error)throw catalog.error;
      setProducts(((catalog.data??[]) as Record<string,unknown>[]).map(r=>({id:String(r.id),name:String(r.name),category:String(r.category||'Other'),description:r.description as string|null,price:Number(r.price),photo:r.photo_url as string|null,availability:r.availability as Product['availability']})));
      setSettings(s);setOrders(o);setPicks(p);
    } catch {setError(true);}finally{setLoading(false);}
  },[]);
  useEffect(()=>{void load();void getMyProfile().then(p=>{if(p)setProfile({name:p.first_name||'Member',photo:p.photo_url});}).catch(()=>{});},[load]);
  useEffect(()=>waitForPayment(state=>{if(state==='paid'){toast.success('Paid. Pick it up at the front desk.');void load();}else if(state==='slow')toast.error('Payment is not confirmed yet. Your order updates once it is confirmed.');}),[load]);
  useEffect(()=>{document.querySelector('main')?.scrollTo({top:0});},[view,productId]);
  const go=(next:string,id?:string)=>{const p=new URLSearchParams();if(next!=='home')p.set('view',next);if(id)p.set('product',id);setParams(p);};
  const categories=[...new Set(products.map(p=>p.category))];
  const product=products.find(p=>p.id===productId);
  const qty=(id:string,n:number)=>setBasket(b=>({...b,[id]:Math.max(0,Math.min(20,n))}));
  const lines=products.filter(p=>(basket[p.id]??0)>0).map(p=>({product_id:p.id,name:p.name,price:p.price,qty:basket[p.id]}));
  const count=lines.reduce((n,l)=>n+l.qty,0),total=lines.reduce((n,l)=>n+l.price*l.qty,0);
  const favorite=(id:string)=>setSaved(s=>{const n=new Set(s);if(n.has(id))n.delete(id);else n.add(id);return n;});
  const filtered=products.filter(p=>(category==='All'||p.category===category)&&(!availableOnly||p.availability!=='sold_out')&&(!savedOnly||saved.has(p.id))&&`${p.name} ${p.category} ${p.description??''}`.toLowerCase().includes(query.trim().toLowerCase()));
  if(sort==='low')filtered.sort((a,b)=>a.price-b.price);else if(sort==='high')filtered.sort((a,b)=>b.price-a.price);
  const featured=products.filter(p=>p.availability!=='sold_out').slice(0,3);
  const picked=picks.map(p=>({pick:p,product:products.find(i=>i.id===p.product_id)})).filter((p):p is {pick:CoachPick;product:Product}=>!!p.product);
  const back=()=>{if(window.history.state?.idx>0)navigate(-1);else go('home');};
  const cartButton=<button type="button" className="sr-icon" aria-label={`Basket, ${count} items`} onClick={()=>go('basket')}><ShoppingBag size={19}/>{count>0&&<b>{count}</b>}</button>;
  const header=(title:string,action?:ReactNode)=><header className="sr-detail-header"><button type="button" className="sr-icon" aria-label="Back" onClick={back}><ArrowLeft size={19}/></button><h1>{title}</h1>{action||<span/>}</header>;
  const quantity=(p:Product)=><div className="sr-quantity"><button type="button" aria-label={`One fewer ${p.name}`} disabled={!basket[p.id]} onClick={()=>qty(p.id,(basket[p.id]??0)-1)}><Minus size={13}/></button><span aria-live="polite">{basket[p.id]??0}</span><button type="button" aria-label={`One more ${p.name}`} disabled={p.availability==='sold_out'||(basket[p.id]??0)>=20} onClick={()=>qty(p.id,(basket[p.id]??0)+1)}><Plus size={13}/></button></div>;
  const card=(p:Product,index:number)=><article className="sr-product" key={p.id}>
    <div className="sr-product-photo"><button type="button" className="sr-product-open" aria-label={`View ${p.name}`} onClick={()=>go('detail',p.id)}><ProductImage key={p.id} product={p} index={index}/></button><button type="button" className="sr-heart" aria-label={`${saved.has(p.id)?'Unsave':'Save'} ${p.name} for this visit`} aria-pressed={saved.has(p.id)} onClick={()=>favorite(p.id)}><Heart size={17} weight={saved.has(p.id)?'fill':'regular'}/></button><span className="sr-price-pill">{peso(p.price)}</span></div>
    <button type="button" className="sr-product-name" onClick={()=>go('detail',p.id)}>{p.name}</button><small>{p.category}</small><span className="sr-stock" data-out={p.availability==='sold_out'}>{p.availability==='sold_out'?'Sold out':p.availability==='low'?'Only a few left':ordering?'Pick up at the desk':'Pay at the front desk'}</span>
  </article>;

  if(loading)return <Page className="shop-reference"><h1 className="sr-page-title">Shop</h1><SkeletonList count={4}/></Page>;
  if(error)return <Page className="shop-reference">{header('Shop')}<p className="sr-message" role="alert">The shop could not be loaded.</p><button className="sr-primary" onClick={()=>void load()}>Try again</button></Page>;
  if(settings&&!settings.on)return <Page className="shop-reference">{header('Shop')}<p className="sr-message">Your gym does not show its shop in the app. Ask at the front desk.</p></Page>;
  if(view==='detail'&&product){const p=product;return <Page className="shop-reference sr-detail">{header('Details',ordering ? cartButton : undefined)}
    <div className="sr-detail-photo"><ProductImage key={p.id} product={p}/><button className="sr-heart" aria-label={`${saved.has(p.id)?'Unsave':'Save'} ${p.name} for this visit`} aria-pressed={saved.has(p.id)} onClick={()=>favorite(p.id)}><Heart size={21} weight={saved.has(p.id)?'fill':'regular'}/></button></div>
    <div className="sr-detail-title"><div><h2>{p.name}</h2><p>{p.category}</p></div>{ordering&&quantity(p)}</div>
    <section className="sr-description"><h3>Description</h3><p>{p.description||'Ask the front desk for more information about this product.'}</p></section>
    {picked.filter(x=>x.product.id===p.id).map(x=><p className="sr-message" key={x.pick.product_id}><Check size={14}/> {x.pick.coach||'Your coach'} recommends this.{x.pick.note&&` ${x.pick.note}`}</p>)}
    <p className="sr-stock" data-out={p.availability==='sold_out'}>{p.availability==='sold_out'?'Sold out':p.availability==='low'?'Only a few left': 'Available at the front desk'}</p>
    <div className="sr-detail-action"><strong>{peso(p.price)}</strong>{ordering?<button className="sr-primary" disabled={p.availability==='sold_out'||(basket[p.id]??0)>=20} onClick={()=>{qty(p.id,(basket[p.id]??0)+1);toast.success('Added to your basket');}}><ShoppingBag size={16}/>Add to basket</button>:<span>Pay at the front desk</span>}</div>
    {ordering&&count>0&&<button className="sr-text-link" onClick={()=>go('basket')}>Review basket · {peso(total)} <ArrowRight size={14}/></button>}
  </Page>;}
  if(view==='basket')return <Page className="shop-reference">{header('Your basket')}{!ordering?<p className="sr-message">This gym takes purchases at the front desk.</p>:lines.length===0?<><p className="sr-message">Your basket is empty.</p><button className="sr-primary" onClick={()=>go('home')}>Explore products</button></>:<>
    {lines.map(l=>{const p=products.find(p=>p.id===l.product_id)!;return <div className="sr-basket-line" key={l.product_id}><ProductImage product={p}/><div><strong>{l.name}</strong><small>{peso(l.price)} each</small>{quantity(p)}</div><b>{peso(l.price*l.qty)}</b></div>;})}
    <div className="sr-total"><span>Total</span><strong data-shop-total>{peso(total)}</strong></div>
    {settings&&<ShopCheckout {...{ open: true, onClose: () => go('home') }} basket={lines} settings={settings} onPlaced={()=>{setBasket({});go('orders');void load();}}/>}
  </>}</Page>;
  if(view==='history')return <Page className="shop-reference">{header('Order history')}{orders===null?<p className="sr-message">Your orders could not be loaded. Try again.</p>:orders.length===0?<p className="sr-message">You have no shop orders yet.</p>:orders.map(o=><article className="sr-order-record" key={o.id}><small>{new Date(o.created_at).toLocaleDateString('en-PH',{month:'short',day:'numeric',year:'numeric'})} · {o.status.replaceAll('_',' ')}</small><h2>{o.items.map(i=>`${i.qty} × ${i.name}`).join(', ')}</h2><strong>{peso(Number(o.total))}</strong>{o.close_note&&<p>{o.close_note}</p>}</article>)}</Page>;
  if(view==='orders')return <Page className="shop-reference">{header('Your orders')}{orders===null?<p className="sr-message">Your orders could not be loaded. Try again.</p>:orders.length===0?<p className="sr-message">You have no shop orders yet.</p>:settings?<MyShopOrders orders={orders} cancelPaid={settings.cancel_paid} onChanged={()=>void load()}/>:<p className="sr-message">Purchases are handled at the front desk.</p>}<button className="sr-text-link" onClick={()=>go('history')}>Order history <ArrowRight size={14}/></button></Page>;
  const home=view==='home'&&!query&&!savedOnly&&category==='All';
  return <Page className="shop-reference">
    <header className="sr-home-header"><Link to="/member/profile" className="sr-greeting"><Avatar name={profile.name} photoUrl={profile.photo} size={30} zoom={false}/><span>Hey, {profile.name}</span></Link><button type="button" className="sr-icon" aria-label="Your shop orders" onClick={()=>go('orders')}><Storefront size={18}/></button>{ordering&&cartButton}</header>
    <div className="sr-search-row"><label><MagnifyingGlass size={17}/><input type="search" placeholder="Search products…" aria-label="Search products" value={query} onChange={e=>setQuery(e.target.value)}/></label><button type="button" className="sr-icon" aria-label="Product filters" aria-expanded={filters} onClick={()=>setFilters(v=>!v)}><SlidersHorizontal size={19}/></button></div>
    {filters&&<section className="sr-filters" aria-label="Product filters"><label><input type="checkbox" checked={availableOnly} onChange={e=>setAvailableOnly(e.target.checked)}/>Available only</label><label><input type="checkbox" checked={savedOnly} onChange={e=>setSavedOnly(e.target.checked)}/>Saved this visit</label><label>Sort<select aria-label="Sort products" value={sort} onChange={e=>setSort(e.target.value)}><option value="default">Default</option><option value="low">Price: low to high</option><option value="high">Price: high to low</option></select></label></section>}
    {!home&&<div className="sr-category-tabs" role="group" aria-label="Product categories">{['All',...categories].map(c=><button key={c} aria-pressed={category===c} onClick={()=>setCategory(c)}>{c}</button>)}</div>}
    {home&&featured.length>0&&<div className="sr-featured" data-count={featured.length}><button type="button" className="sr-featured-main" onClick={()=>go('detail',featured[0].id)}><ProductImage product={featured[0]} index={0}/><span><small>At your gym</small><strong>Gear up for<br/>your next session</strong><b>Shop now <ArrowRight size={12}/></b></span></button>{featured.length>1&&<div>{featured.slice(1).map((p,i)=><button key={p.id} className="sr-featured-small" onClick={()=>go('detail',p.id)}><ProductImage product={p} index={i+1}/><span>{p.name}<b>{peso(p.price)}</b></span></button>)}</div>}</div>}
    {home&&categories.length>0&&<section><div className="sr-section-head"><h2>Category</h2><button onClick={()=>go('browse')}>See all <ArrowRight size={12}/></button></div><div className="sr-category-icons">{categories.map(c=><button key={c} onClick={()=>{setCategory(c);go('browse');}}><span><CategoryIcon category={c}/></span><small>{c}</small></button>)}</div></section>}
    {home&&picked.length>0&&<section><div className="sr-section-head"><h2>Your coach recommends</h2></div><div className="sr-products">{picked.slice(0,2).map((x,i)=>card(x.product,i))}</div></section>}
    <section><div className="sr-section-head"><h2>{home?'Products at your gym':category==='All'?'All products':category}</h2>{home&&<button onClick={()=>go('browse')}>See all <ArrowRight size={12}/></button>}</div>{filtered.length?<div className="sr-products">{filtered.map(card)}</div>:<p className="sr-message">{products.length?'No products match. Try a different search or filter.':'Nothing listed yet. Ask the front desk what is available.'}</p>}</section>
    {ordering&&count>0&&<button className="sr-basket-bar" onClick={()=>go('basket')}><ShoppingBag size={17}/><span>{count} items · {peso(total)}</span>Review basket <ArrowRight size={16}/></button>}
  </Page>;
}
