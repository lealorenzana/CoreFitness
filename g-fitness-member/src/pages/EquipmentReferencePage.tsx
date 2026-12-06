import { createElement, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Armchair, Barbell, Bicycle, CheckCircle, Gear, ImageSquare, MagnifyingGlass, MapPin, PersonSimpleRun, SlidersHorizontal, Wrench, X, type Icon } from '@phosphor-icons/react';
import { Page } from '../components/ui/page';
import { SkeletonList } from '../components/ui/Skeleton';
import CataloguePhoto from '../components/ui/CataloguePhoto';
import { CameraButton } from '../components/ui/CameraCapture';
import { openPhoto } from '../components/ui/PhotoViewer';
import { Field, TextArea } from '../components/ui/Field';
import { toast } from '../components/ui/Toast';
import { errorMessage } from '../utils/errorMessage';
import { CATEGORY_WORDS, STATUS_WORDS, listEquipment, myOpenReports, reportEquipment, type EquipmentItem, type EquipmentStatus } from '../lib/api/equipment';
import './shop-reference.css';
import './equipment-reference.css';

function kindIcon(words:string):Icon {
  if(/bike|cycle/i.test(words))return Bicycle;
  if(/cardio|tread|row|run/i.test(words))return PersonSimpleRun;
  if(/bench|rack/i.test(words))return Armchair;
  if(/free|weight|dumb|barbell|plate|kettle/i.test(words))return Barbell;
  return Gear;
}
const categoryName=(i:EquipmentItem)=>CATEGORY_WORDS[i.category]??i.category;
function EquipmentPhoto({item,index=0}:{item:EquipmentItem;index?:number}) {
  return <CataloguePhoto src={item.photoUrl} alt={item.name} index={index} fallback={createElement(kindIcon(`${item.category} ${item.name}`),{size:58,weight:'duotone','aria-hidden':true})}/>;
}

/** The Shop catalogue layout, with the gym's equipment details and existing reporting API. */
export default function EquipmentReferencePage() {
  const navigate=useNavigate();
  const [params,setParams]=useSearchParams();
  const [items,setItems]=useState<EquipmentItem[]|null>();
  const [reported,setReported]=useState<Set<string>>(new Set());
  const [query,setQuery]=useState(''),[category,setCategory]=useState('All');
  const [filters,setFilters]=useState(false),[status,setStatus]=useState<EquipmentStatus|'all'>('all');
  const [note,setNote]=useState(''),[photo,setPhoto]=useState<File|null>(null),[busy,setBusy]=useState(false),[reportError,setReportError]=useState('');
  const sending=useRef(false);
  const photoUrl=useMemo(()=>photo?URL.createObjectURL(photo):null,[photo]);
  useEffect(()=>()=>{if(photoUrl)URL.revokeObjectURL(photoUrl);},[photoUrl]);
  const load=useCallback(async()=>{
    setItems(undefined);
    try {const [list,mine]=await Promise.all([listEquipment(),myOpenReports()]);setItems(list);setReported(mine);}
    catch {setItems(null);}
  },[]);
  useEffect(()=>{void load();},[load]);
  const selectedId=params.get('item'),showReports=params.get('show')==='reports',reporting=params.get('report')==='1';
  const item=items?.find(i=>i.id===selectedId);
  useEffect(()=>{document.querySelector('main')?.scrollTo({top:0});},[selectedId,reporting]);
  const changeParams=(edit:(p:URLSearchParams)=>void,replace=false)=>{const p=new URLSearchParams(params);edit(p);setParams(p,{replace});};
  const open=(id:string)=>{setNote('');setPhoto(null);setReportError('');changeParams(p=>{p.set('item',id);p.delete('report');});};
  const closeDetails=()=>{
    if(window.history.state?.idx>0)navigate(-1);
    else changeParams(p=>{p.delete('item');p.delete('report');},true);
  };
  const goBack=()=>{if(window.history.state?.idx>0)navigate(-1);else navigate('/member/more');};
  const startReport=()=>{setReportError('');changeParams(p=>p.set('report','1'));};
  const attach=(file:File)=>{
    if(!['image/jpeg','image/png','image/webp'].includes(file.type)){setReportError('Choose a JPG, PNG or WebP photo.');return;}
    setReportError('');setPhoto(file);
  };
  const send=async()=>{
    if(!item||sending.current||reported.has(item.id)||note.trim().length<3)return;
    const id=item.id;sending.current=true;setBusy(true);setReportError('');
    try {await reportEquipment(id,note.trim(),photo);setReported(s=>new Set(s).add(id));setNote('');setPhoto(null);toast.success('Thanks. The front desk has it.');}
    catch(e){setReportError(errorMessage(e,'The report could not be sent. Try again.'));}
    finally{sending.current=false;setBusy(false);}
  };
  const header=(title:string,detail=false)=><header className="sr-detail-header eqr-header"><button type="button" className="sr-icon" aria-label={detail?'Back to equipment':'Back'} onClick={detail?closeDetails:goBack}><ArrowLeft size={19}/></button><h1>{title}</h1>{!detail?<button type="button" className="sr-icon" aria-label={showReports?'Show all equipment':`Your open reports, ${reported.size}`} aria-pressed={showReports} onClick={()=>changeParams(p=>{if(showReports)p.delete('show');else p.set('show','reports');})}><Wrench size={18}/>{reported.size>0&&<b>{reported.size}</b>}</button>:!reporting&&selectedId&&!reported.has(selectedId)?<button type="button" className="eqr-report-shortcut" aria-label="Report equipment problem" onClick={startReport}><Wrench size={15}/>Report</button>:<span/>}</header>;
  if(items===undefined)return <Page className="shop-reference eq-reference">{header('Equipment')}<SkeletonList count={4}/></Page>;
  if(items===null)return <Page className="shop-reference eq-reference">{header('Equipment')}<p className="sr-message" role="alert">The equipment list could not be loaded.</p><button className="sr-primary" onClick={()=>void load()}>Try again</button></Page>;
  if(selectedId&&!item)return <Page className="shop-reference eq-reference">{header('Equipment details',true)}<p className="sr-message">This equipment is no longer on your gym’s list.</p></Page>;
  if(item)return <Page className={`shop-reference eq-reference sr-detail ${reporting?'eqr-reporting':''}`}>
    {header(reporting?(reported.has(item.id)?'Report sent':'Report a problem'):'Equipment details',true)}
    <button type="button" className="sr-detail-photo eqr-detail-photo" disabled={!item.photoUrl} aria-label={`View photo of ${item.name}`} onClick={()=>{if(item.photoUrl)openPhoto(item.photoUrl,item.name);}}><EquipmentPhoto key={item.id} item={item}/>{item.photoUrl&&<span className="eqr-zoom">View photo</span>}</button>
    <div className="sr-detail-title"><div><h2>{item.name}</h2><p>{categoryName(item)}</p></div><span className="eqr-status" data-status={item.status}>{STATUS_WORDS[item.status]}</span></div>
    {!reporting&&<><dl className="eqr-facts" data-equipment-facts><div><dt>How many</dt><dd>{item.quantity}</dd></div><div><dt>Where</dt><dd>{item.locationNote||'Ask the front desk'}</dd></div></dl>
    {item.notes&&<section className="sr-description"><h3>About this equipment</h3><p>{item.notes}</p></section>}
    {item.exercises.length>0&&<section className="eqr-exercises"><h3>Exercises that use it</h3><div>{item.exercises.map(e=><span key={e.id}><Barbell size={14}/>{e.name}</span>)}</div></section>}</>}
    {reported.has(item.id)?<section className="eqr-reported" data-reported><CheckCircle size={22}/><div><h3>Report sent to the front desk</h3><p>You have an open report for this equipment. You will be notified when it is fixed.</p></div></section>:reporting?<form className="eqr-report" onSubmit={e=>{e.preventDefault();void send();}}>
      <div><h3>What needs attention?</h3><p>Describe the problem and where it is on the equipment. The front desk will review your report.</p></div>
      <Field label="What is wrong" hint="Please include at least 3 characters."><TextArea aria-label="What is wrong" value={note} maxLength={500} minLength={3} rows={4} required disabled={busy} onChange={e=>setNote(e.target.value)} placeholder="For example, the seat pin is stuck"/></Field>
      <small className="eqr-character-count">{note.length}/500</small>
      <div className="eqr-attachments" data-report-photo>{photoUrl&&<img src={photoUrl} alt="The photo you added"/>}<label className="eqr-upload"><ImageSquare size={17}/>{photo?'Change photo':'Upload a photo'}<input type="file" accept="image/jpeg,image/png,image/webp" aria-label="Photo of the problem" disabled={busy} onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)attach(f);}}/></label><CameraButton title="Photo of the problem" onFile={attach} className="eqr-upload" disabled={busy}/>{photo&&<button type="button" disabled={busy} onClick={()=>setPhoto(null)}>Remove photo</button>}</div>
      <p className="sr-message">Photo optional. If the equipment feels unsafe, stop using it and tell the front desk.</p>
      {reportError&&<p className="eqr-error" role="alert">{reportError}</p>}
      <button className="sr-primary" disabled={busy||note.trim().length<3}>{busy?'Sending report…':'Send report'}<ArrowRight size={16}/></button>
      <button type="button" className="sr-text-link" disabled={busy} onClick={()=>changeParams(p=>p.delete('report'),true)}>Cancel report</button>
    </form>:<div className="eqr-report-cta"><p>Something wrong with this equipment?</p><button type="button" className="sr-primary" onClick={startReport}><Wrench size={17}/>Report a problem</button></div>}
  </Page>;
  const categories=[...new Set(items.map(i=>i.category))];
  const q=query.trim().toLowerCase();
  const filtered=items.filter(i=>(category==='All'||i.category===category)&&(status==='all'||i.status===status)&&(!showReports||reported.has(i.id))&&[i.name,categoryName(i),i.locationNote??'',i.notes??'',...i.exercises.map(e=>e.name)].some(s=>s.toLowerCase().includes(q)));
  const home=!q&&category==='All'&&status==='all'&&!showReports;
  const featured=[...items.filter(i=>i.status==='available'),...items.filter(i=>i.status!=='available')].slice(0,3);
  return <Page className="shop-reference eq-reference">
    {header('Equipment')}
    <p className="eqr-intro">Explore your gym’s equipment, see the details and report a problem.</p>
    <div className="sr-search-row"><label><MagnifyingGlass size={17}/><input type="search" aria-label="Search equipment" placeholder="Search equipment or exercises…" value={query} onChange={e=>setQuery(e.target.value)}/>{query&&<button type="button" className="eqr-clear" aria-label="Clear the search" onClick={()=>setQuery('')}><X size={15}/></button>}</label><button type="button" className="sr-icon" aria-label="Equipment filters" aria-expanded={filters} onClick={()=>setFilters(v=>!v)}><SlidersHorizontal size={19}/>{status!=='all'&&<b>1</b>}</button></div>
    {filters&&<section className="sr-filters"><label>Equipment status<select aria-label="Equipment status" value={status} onChange={e=>setStatus(e.target.value as EquipmentStatus|'all')}><option value="all">All statuses</option>{(['available','repair','soon'] as const).map(s=><option key={s} value={s}>{STATUS_WORDS[s]}</option>)}</select></label></section>}
    {!home&&<div className="sr-category-tabs" data-equipment-kinds role="group" aria-label="Equipment categories">{['All',...categories].map(c=><button key={c} aria-pressed={category===c} onClick={()=>setCategory(c)}>{CATEGORY_WORDS[c]??c}</button>)}</div>}
    {home&&featured.length>0&&<div className="sr-featured" data-count={featured.length}><button type="button" className="sr-featured-main" onClick={()=>open(featured[0].id)}><EquipmentPhoto item={featured[0]}/><span><small>On your gym floor</small><strong>{featured[0].name}</strong><b>View equipment <ArrowRight size={12}/></b></span></button>{featured.length>1&&<div>{featured.slice(1).map((i,n)=><button key={i.id} className="sr-featured-small" onClick={()=>open(i.id)}><EquipmentPhoto item={i} index={n+1}/><span>{i.name}<b>{STATUS_WORDS[i.status]}</b></span></button>)}</div>}</div>}
    {home&&categories.length>0&&<section><div className="sr-section-head"><h2>Category</h2><button onClick={()=>{setFilters(true);}}>Filters <SlidersHorizontal size={12}/></button></div><div className="sr-category-icons eqr-categories">{categories.map(c=><button key={c} onClick={()=>setCategory(c)}><span>{createElement(kindIcon(c),{size:22,weight:'duotone','aria-hidden':true})}</span><small>{CATEGORY_WORDS[c]??c}</small></button>)}</div></section>}
    <section><div className="sr-section-head"><h2>{showReports?'Your open reports':category==='All'?'Equipment at your gym':CATEGORY_WORDS[category]??category}</h2><span className="eqr-result-count" aria-live="polite">{filtered.length} {filtered.length===1?'item':'items'}</span></div>
      {filtered.length?<div className="sr-products">{filtered.map((i,n)=><button key={i.id} type="button" className="sr-product eqr-product" data-equipment-item={i.name} aria-label={`View ${i.name}`} onClick={()=>open(i.id)}><span className="sr-product-photo"><EquipmentPhoto item={i} index={n}/><span className="eqr-image-status eqr-status" data-status={i.status}>{STATUS_WORDS[i.status]}</span><span className="eqr-quantity">×{i.quantity}</span>{reported.has(i.id)&&<span className="eqr-report-tag"><CheckCircle size={12}/>Reported</span>}</span><span className="sr-product-name">{i.name}</span><small>{categoryName(i)}</small>{i.locationNote&&<span className="eqr-location"><MapPin size={12}/>{i.locationNote}</span>}{i.exercises.length>0&&<span className="sr-stock">{i.exercises.length} {i.exercises.length===1?'exercise':'exercises'}</span>}</button>)}</div>:<div className="eqr-empty" data-equipment-none><Gear size={32}/><h3>{items.length===0?'No equipment listed yet':showReports?'No matching open reports':'No equipment matches'}</h3><p>{items.length===0?'Your gym has not added its equipment list yet. Ask the front desk for help.':showReports?'Equipment you report appears here while the front desk reviews it.':'Try another name, exercise, location or category.'}</p>{items.length>0&&(q||category!=='All'||status!=='all')&&<button className="sr-text-link" onClick={()=>{setQuery('');setCategory('All');setStatus('all');}}>Clear filters</button>}</div>}
    </section>
    {items.length>0&&<p className="eqr-bottom-note"><Wrench size={15}/>Tap any equipment to view its details or report a problem.</p>}
  </Page>;
}
