import React, {Component, Suspense, lazy, useEffect, useId, useMemo, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {createRoot} from 'react-dom/client';
import {
  Bot,
  CheckCircle2,
  Database,
  FileClock,
  Info,
  KeyRound,
  Layers3,
  LogOut,
  PanelLeft,
  RefreshCw,
  Save,
  Search,
  Settings2,
  ShieldCheck,
  Waypoints,
  X,
} from 'lucide-react';
import '../static/app.css';
import {
  ApiError,
  activeLocale,
  confirmedWorkspaceReload,
  confirmedXyzReload,
  renderedLocales,
  requestJson,
  savedWorkspaceFromError,
  workspaceSaveFailurePhase,
  workspaceSaveStatus,
} from './api.js';
import {enqueueReplacement, ReplacementOffer} from './replacement-offer.jsx';

const loadSemanticCatalog=()=>import('./semantic.jsx').then(module=>({default:module.SemanticCatalog}));
const loadFederatedSources=()=>import('./federation.jsx').then(module=>({default:module.FederatedSources}));
const LAZY_AREA_LOADERS={semantic:loadSemanticCatalog,federation:loadFederatedSources};

let csrfToken=sessionStorage.getItem('mapp-csrf')||'';
const AUTH_REQUIRED_EVENT='mapp-auth-required';
const clearAuthentication=()=>{
 csrfToken='';
 sessionStorage.removeItem('mapp-csrf');
 window.dispatchEvent(new Event(AUTH_REQUIRED_EVENT));
};
const api=async(path,options={})=>{
 try{return await requestJson(path,options,{csrfToken})}
 catch(error){if(error?.status===401)clearAuthentication();throw error}
};
const waitForOperation=async response=>{
 if(!response?.operation)return response;
 let envelope=response,operation=response.operation;
 while(operation.status==='running'){
  await new Promise(resolve=>setTimeout(resolve,1500));
  envelope=await api(response.statusUrl||`/api/operations/${operation.id}`);
  operation=envelope.operation;
 }
 if(operation.status==='succeeded')return operation.result||{};
 const operationError=operation.error&&typeof operation.error==='object'?operation.error:{};
 const status=Number.isInteger(operationError.status)?operationError.status:422;
 const meta=operationError.meta||envelope.meta;
 throw new ApiError(operationError.userMessage||operationError.error||operationError.message||'Background operation failed.',{status,payload:{...operationError,operation,...(meta?{meta}:{})}});
};
const clone=x=>structuredClone(x);
const title=x=>x.replaceAll('_',' ').replace(/\b\w/g,c=>c.toUpperCase());
const HELP={
  'Key':'Stable identifier for this XYZ workspace. Keep it unique for the deployment.',
  'Database':'Named XYZ database connection. It must match a configured DBS_* connection.',
  'Locale name':'Human-readable name shown for this map locale.',
  'Scale units':'Units used by the map scale line.',
  'North':'Northern latitude of the permitted map extent, from -90 to 90.',
  'East':'Eastern longitude of the permitted map extent, from -180 to 180.',
  'South':'Southern latitude of the permitted map extent. It must be below North.',
  'West':'Western longitude of the permitted map extent, from -180 to 180.',
  'Latitude':'Initial map-centre latitude. It must fall inside the configured extent.',
  'Longitude':'Initial map-centre longitude. It must fall inside the configured extent.',
  'Zoom':'Initial map zoom level, from 0 to 30.',
  'Mask outside extent':'When enabled, XYZ visually masks areas outside the configured extent.',
  'Display name':'Human-readable layer name shown in the XYZ interface.',
  'Layer folder':'Navigation only. Layers with the same exact value share an XYZ layer-list drawer; folder position does not control map drawing order.',
  'Drawing order':'Layer z-index used for map rendering. Higher values draw above lower values, independently of the layer folder.',
  'Promote when shown':'When switched on, XYZ moves this layer above all other currently displayed layers each time it is shown.',
  'Format':'How XYZ loads and renders the layer. Database map layers normally use MVT.',
  'Visible initially':'Controls whether the layer is switched on when the workspace first loads.',
  'Tile URI':'URL template used to request raster tiles. It normally contains {z}, {x}, and {y}.',
  'Table':'Selectable PostgreSQL relation supplying this layer.',
  'Source relations':'Comma-separated, schema-qualified database tables or views read by this query, for example leeds.definitive_paths. Include every relation named in the SELECT.',
  'Geometry column':'PostGIS geometry column used to render the layer.',
  'SRID':'Spatial reference identifier reported by PostGIS. MVT layers require EPSG:3857.',
  'ID column':'Column used as the stable feature identifier. Values should be unique and non-null.',
  'Symbol':'Point-symbol shape used by the default layer style.',
  'Fill color':'Colour used inside point or polygon symbols.',
  'Fill opacity':'Transparency of the fill, from 0 (invisible) to 1 (opaque).',
  'Stroke color':'Colour used for feature outlines or line features.',
  'Stroke width':'Outline or line width in screen pixels, from 0 to 20.',
  'Stroke opacity':'Transparency of an outline or line, from 0 (invisible) to 1 (opaque).',
  'Line pattern':'OpenLayers line-dash pattern applied by XYZ.',
  'Icon scale':'Multiplier applied by XYZ to the built-in point symbol.',
  'Marker letter':'Single character drawn inside XYZ’s marker-letter symbol.',
  'Marker color':'Outer colour used by XYZ’s marker-color symbol.',
  'Dot color':'Inner dot colour used by XYZ’s marker-color symbol.',
  'SVG icon':'SVG file loaded from instance/public/svg and served by XYZ under /instance/svg.',
  'Show hover tooltip':'Shows an XYZ map tooltip when the pointer is over a feature.',
  'Hover field':'Database field displayed in the map tooltip. XYZ includes it in the rendered feature properties.',
  'Hover title':'Label used for the hover control in XYZ’s layer style panel.',
  'Dynamic hover query':'Queries the current value on every hover instead of using XYZ’s cached hover response.',
  'Title':'Label shown beside this value in the XYZ feature-information panel.',
  'Value source':'Choose whether XYZ reads a database column or evaluates one trusted SQL expression.',
  'Information type':'XYZ renderer used for this value. Validation checks that the database result has a compatible type and shape.',
  'Database column':'Database column returned for this feature-information entry.',
  'Result key':'Required result alias used by XYZ and infoj. It is not read as a database column in SQL-expression mode.',
  'SQL expression':'Trusted PostgreSQL expression evaluated instead of reading a database column.',
  'Inline':'Displays the title and value compactly on the same line when supported.',
  'Display':'Controls whether this entry is visible in feature information.',
  'Show symbol legend':'Shows the effective default map symbol and a label in XYZ’s layer Styling panel. This is optional.',
  'Legend label':'Text displayed beside the symbol in the layer legend.',
  'Keep information symbol synchronized':'Copies the static default/fallback map symbol into this geometry information entry whenever that symbology changes.',
  'Symbology mode':'Static uses one symbol. Data-driven categorized chooses a symbol from a configured list using a feature field.',
  'Category field':'Feature field whose value selects the categorized symbol.',
  'Count only features in viewport':'Scopes XYZ’s Filtering-panel count and generated ranges to the current map view. This is optional.',
  'Show viewport count beside layer name':'Shows the visible feature count in brackets beside this layer in XYZ. It refreshes after the map moves and only queries while the layer is visible.',
  'Count label':'Text displayed after the numeric feature count.',
  'Viewport count note':'XYZ workspace extension text preserved through Advanced JSON.'
};
function InfoLabel({label,help,generated=false}) { const text=help||HELP[label]||`Configure the ${label.toLowerCase()} value used by XYZ.`,[position,setPosition]=useState(null);const show=event=>{const rect=event.currentTarget.getBoundingClientRect(),width=260,left=Math.max(10,Math.min(window.innerWidth-width-10,rect.left+rect.width/2-width/2));setPosition({left,top:rect.bottom+8,width})};return <span className="field-label">{label}{generated&&<span className="generated-badge">Auto</span>}<span className="info-tip" tabIndex="0" aria-label={`${label}: ${text}`} onMouseEnter={show} onMouseLeave={()=>setPosition(null)} onFocus={show} onBlur={()=>setPosition(null)}><Info size={14} aria-hidden="true"/></span>{position&&createPortal(<span className="tooltip tooltip-portal" style={position} role="tooltip">{text}</span>,document.body)}</span> }
function Field({label,help,value,onChange,onBlur,type='text',options,min,max,step,readOnly,disabled=false,generated=false}) { return <label className={disabled?'field-disabled':''}><InfoLabel label={label} help={help} generated={generated}/>{options?<select aria-label={label} disabled={disabled} value={value??''} onChange={e=>onChange(e.target.value)} onBlur={onBlur}>{!options.includes(value)&&<option>{value}</option>}{options.map(x=><option key={x}>{x}</option>)}</select>:<input aria-label={label} disabled={disabled} type={type} value={value??''} min={min} max={max} step={step} readOnly={readOnly} onBlur={onBlur} onChange={e=>onChange(type==='number'?(e.target.value===''?'':Number(e.target.value)):e.target.value)}/>}</label> }
function JsonObjectEditor({label,value,onChange,disabled=false,help}){const serialized=JSON.stringify(value||{},null,2),[draft,setDraft]=useState(serialized),[error,setError]=useState('');useEffect(()=>{setDraft(serialized);setError('')},[serialized]);const edit=text=>{setDraft(text);try{const parsed=JSON.parse(text);if(!parsed||Array.isArray(parsed)||typeof parsed!=='object')throw new Error('Enter a JSON object.');setError('');onChange(parsed)}catch(err){setError(err.message)}};return <label className={`full expression-editor ${disabled?'field-disabled':''}`}><InfoLabel label={label} help={help}/><textarea disabled={disabled} rows="9" spellCheck="false" value={draft} onChange={event=>edit(event.target.value)}/>{error&&<small className="validation-hint">{error}</small>}</label>}
function Check({label,help,value,onChange,disabled=false}) { return <label className={`check ${disabled?'field-disabled':''}`}><input disabled={disabled} type="checkbox" checked={!!value} onChange={e=>onChange(e.target.checked)}/><span className="check-content"><InfoLabel label={label} help={help}/></span></label> }
const IconCatalog=React.createContext(null);
const ReportReplacement=React.createContext(result=>window.dispatchEvent(new CustomEvent('mapp-derived-layer-changed',{detail:result})));
export function SvgPicker({icons,value,onChange}) {
 const discovery=React.useContext(IconCatalog);
 const pickerId=useId();
 const labelId=`${pickerId}-label`,valueId=`${pickerId}-value`,searchId=`${pickerId}-search`,listboxId=`${pickerId}-listbox`;
 const containerRef=useRef(null),triggerRef=useRef(null),searchInputRef=useRef(null),optionRefs=useRef([]),composingRef=useRef(false);
 const [open,setOpen]=useState(false),[query,setQuery]=useState(''),[activeIndex,setActiveIndex]=useState(-1);
 const selected=icons.find(icon=>icon.url===value);
 const matches=useMemo(()=>icons.filter(icon=>`${icon.name} ${icon.filename}`.toLowerCase().includes(query.trim().toLowerCase())),[icons,query]);
 const resolvedActiveIndex=matches.length===0?-1:(activeIndex>=0&&activeIndex<matches.length?activeIndex:0);
 const activeOptionId=open&&resolvedActiveIndex>=0?`${listboxId}-option-${resolvedActiveIndex}`:undefined;
 const emptyMessage=discovery?.error?'No matching icons in the available list.':discovery?.loading&&!discovery.data?'Loading SVG icons…':icons.length?'No matching SVG icons.':'No SVG icons were found.';
 const closeMenu=({restoreFocus=false}={})=>{
  composingRef.current=false;
  setOpen(false);
  setQuery('');
  setActiveIndex(-1);
  if(restoreFocus)triggerRef.current?.focus();
 };
 const openMenu=(initialIndex)=>{
  const selectedIndex=icons.findIndex(icon=>icon.url===value);
  const fallbackIndex=selectedIndex>=0?selectedIndex:(icons.length?0:-1);
  setQuery('');
  setActiveIndex(typeof initialIndex==='number'?initialIndex:fallbackIndex);
  setOpen(true);
 };
 const choose=icon=>{
  onChange(icon.url);
  closeMenu({restoreFocus:true});
 };
 useEffect(()=>{
  if(open)searchInputRef.current?.focus();
 },[open]);
 useEffect(()=>{
  if(open&&resolvedActiveIndex>=0)optionRefs.current[resolvedActiveIndex]?.scrollIntoView?.({block:'nearest'});
 },[open,resolvedActiveIndex]);
 useEffect(()=>{
  if(!open)return undefined;
  const handleOutside=event=>{
   if(!containerRef.current?.contains(event.target))closeMenu({restoreFocus:false});
  };
  document.addEventListener('pointerdown',handleOutside);
  document.addEventListener('mousedown',handleOutside);
  return ()=>{
   document.removeEventListener('pointerdown',handleOutside);
   document.removeEventListener('mousedown',handleOutside);
  };
 },[open]);
 const handleBlur=event=>{
  if(open&&event.relatedTarget&&!containerRef.current?.contains(event.relatedTarget))closeMenu({restoreFocus:false});
 };
 const handleTriggerKeyDown=event=>{
  if(event.key==='ArrowDown'){
   event.preventDefault();
   if(!open)openMenu();
  }else if(event.key==='ArrowUp'){
   event.preventDefault();
   if(!open)openMenu(icons.length?icons.length-1:-1);
  }else if(event.key==='Escape'&&open){
   event.preventDefault();
   event.stopPropagation();
   closeMenu({restoreFocus:true});
  }
 };
 const handleQueryChange=event=>{
  const nextQuery=event.target.value;
  setQuery(nextQuery);
  const nextMatches=icons.filter(icon=>`${icon.name} ${icon.filename}`.toLowerCase().includes(nextQuery.trim().toLowerCase()));
  const selectedIndex=nextMatches.findIndex(icon=>icon.url===value);
  setActiveIndex(selectedIndex>=0?selectedIndex:(nextMatches.length?0:-1));
 };
 const handleSearchKeyDown=event=>{
  const isComposing=Boolean(composingRef.current||event.nativeEvent?.isComposing||event.isComposing||event.keyCode===229);
  if(isComposing)return;
  if(event.key==='ArrowDown'){
   event.preventDefault();
   if(matches.length)setActiveIndex(resolvedActiveIndex<0?0:(resolvedActiveIndex+1)%matches.length);
  }else if(event.key==='ArrowUp'){
   event.preventDefault();
   if(matches.length)setActiveIndex(resolvedActiveIndex<=0?matches.length-1:resolvedActiveIndex-1);
  }else if(event.key==='Home'&&!query&&matches.length){
   event.preventDefault();
   setActiveIndex(0);
  }else if(event.key==='End'&&!query&&matches.length){
   event.preventDefault();
   setActiveIndex(matches.length-1);
  }else if(event.key==='Enter'){
   event.preventDefault();
   if(resolvedActiveIndex>=0&&matches[resolvedActiveIndex])choose(matches[resolvedActiveIndex]);
  }else if(event.key==='Escape'){
   event.preventDefault();
   event.stopPropagation();
   closeMenu({restoreFocus:true});
  }else if(event.key==='Tab'&&event.shiftKey){
   event.preventDefault();
   closeMenu({restoreFocus:true});
  }
 };
 return <div className="svg-picker" ref={containerRef} onBlur={handleBlur}>
  <InfoLabel label="SVG icon"/>
  <span id={labelId} className="sr-only">SVG icon</span>
  <button ref={triggerRef} type="button" className="svg-picker-trigger" aria-haspopup="listbox" aria-expanded={open} aria-controls={open?listboxId:undefined} aria-labelledby={`${labelId} ${valueId}`} onClick={()=>open?closeMenu({restoreFocus:true}):openMenu()} onKeyDown={handleTriggerKeyDown}>{selected?<><img src={selected.url} alt=""/><span id={valueId}><strong>{selected.name}</strong><small>{selected.filename}</small></span></>:<span id={valueId} className="svg-placeholder">Choose an SVG icon</span>}<span className="svg-chevron" aria-hidden="true">⌄</span></button>
  {open&&<div className="svg-picker-menu">
   <label htmlFor={searchId} className="sr-only">Search SVG icons</label>
   <input ref={searchInputRef} id={searchId} type="search" role="combobox" aria-autocomplete="list" aria-expanded={open} aria-controls={listboxId} aria-activedescendant={activeOptionId} value={query} placeholder="Search SVG icons…" onChange={handleQueryChange} onCompositionStart={()=>{composingRef.current=true}} onCompositionEnd={()=>{composingRef.current=false}} onKeyDown={handleSearchKeyDown}/>
   <div id={listboxId} className="svg-picker-options" role="listbox" tabIndex={-1} aria-label="SVG icons">{matches.map((icon,index)=>{
    const isSelected=icon.url===value,isActive=index===resolvedActiveIndex;
    return <div key={icon.url} id={`${listboxId}-option-${index}`} ref={node=>{optionRefs.current[index]=node}} role="option" aria-selected={isSelected} className={`svg-picker-option${isSelected?' selected':''}${isActive?' active':''}`} onMouseEnter={()=>setActiveIndex(index)} onMouseDown={event=>event.preventDefault()} onClick={()=>choose(icon)}><img src={icon.url} alt=""/><span><strong>{icon.name}</strong><small>{icon.filename}</small></span>{isSelected&&<span className="svg-check" aria-hidden="true">✓</span>}</div>;
   })}</div>
   {matches.length===0&&<p className="svg-picker-empty" role="status">{emptyMessage}</p>}
  </div>}
 </div>;
}
const ICON_TYPES=['dot','target','triangle','square','diamond','semiCircle','circle','markerLetter','markerColor','Custom SVG'];
const INFO_TYPES=['text','textarea','html','link','numeric','integer','boolean','date','datetime','time','json','dataview','pills','image','images','documents','geometry','pin'];
const DASHES={'Solid':undefined,'Short dash':[5,4],'Long dash':[10,6],'Dotted':[1,4],'Dash dot':[8,4,1,4]};
const STYLE_ELEMENTS=[['labels','Label selector'],['label','Label toggle'],['hovers','Hover selector'],['hover','Hover toggle'],['themes','Theme selector'],['theme','Theme legend'],['icon_scaling','Icon scaling'],['opacitySlider','Opacity slider']];
const FILTER_OPTIONS={'None':null,'Automatic':true,'Text prefix':'like','Exact match':'match','Numeric range':'numeric','Integer range':'integer','Include values':'in','Exclude values':'ni','Date range':'date','Date/time range':'datetime','Boolean':'boolean','Null status':'null'};
const FILTER_OPTIONS_BY_INFO_TYPE={
 text:['None','Automatic','Text prefix','Exact match','Include values','Exclude values','Null status'],
 numeric:['None','Automatic','Numeric range','Exact match','Include values','Exclude values','Null status'],
 integer:['None','Automatic','Integer range','Exact match','Include values','Exclude values','Null status'],
 date:['None','Automatic','Date range','Exact match','Include values','Exclude values','Null status'],
 datetime:['None','Automatic','Date/time range','Exact match','Include values','Exclude values','Null status'],
 boolean:['None','Automatic','Boolean','Exact match','Null status'],
};
const filterOptionsFor=entry=>entry?.fieldfx?['None']:FILTER_OPTIONS_BY_INFO_TYPE[entry?.type||'text']||['None'];
const infoTypeForColumn=column=>/int/.test(column?.type||'')?'integer':/numeric|double|real|decimal/.test(column?.type||'')?'numeric':/bool/.test(column?.type||'')?'boolean':/timestamp/.test(column?.type||'')?'datetime':column?.type==='date'?'date':'text';
const inferGeometry=(table,format='mvt')=>table?.columns.find(column=>column.geometryType&&(format!=='mvt'||Number(column.srid)===3857))||table?.columns.find(column=>column.geometryType);
const inferId=table=>table?.columns.find(column=>!column.geometryType&&column.primaryKey)||table?.columns.find(column=>!column.geometryType&&column.unique&&!column.nullable)||table?.columns.find(column=>!column.geometryType&&!column.nullable&&/^(id|object_id|objectid|gid|fid|key|.*_id)$/i.test(column.name))||table?.columns.find(column=>!column.geometryType&&!column.nullable)||table?.columns.find(column=>!column.geometryType);
const standardInfoEntries=geom=>[{type:'geometry',display:true,field:geom,fieldfx:`ST_asGeoJSON(${geom})`},{type:'pin',label:'Location',display:true,field:'pin',fieldfx:`ARRAY[ST_X(ST_PointOnSurface(${geom})),ST_Y(ST_PointOnSurface(${geom}))]`}];
const generatedLayer=(table,format='mvt')=>{const geom=inferGeometry(table,format),id=inferId(table);return{geom,id}};
const layerKeyBase=name=>String(name||'Layer').normalize('NFKD').replace(/[^A-Za-z0-9\s_]/g,'').trim().replace(/\s+/g,'_')||'Layer';
const uniqueLayerKey=(name,occupied,current)=>{const base=layerKeyBase(name);if(base===current||!occupied.has(base))return base;let suffix=1;while(occupied.has(`${base}_${suffix}`)&&`${base}_${suffix}`!==current)suffix++;return`${base}_${suffix}`};
export function reconcileDerivedWorkspace(workspace,derived,columns,baseline=workspace){
 const {added,removed,changed}=derived.columnChanges;
 const relation=`derived_layers.${derived.name}`,byName=new Map(columns.map(column=>[column.name,column]));
 const affected=new Set([...removed,...changed]),next=clone(workspace);
 const summary={layers:0,added:0,removed:0,skipped:[],localeConflicts:[]};
 const namedLocales=renderedLocales(workspace).filter(([name])=>name!=='locale');
 // Named locales inherit default edits. Their raw overrides require focused review.
 for(const [key,layer] of Object.entries(next.locale?.layers||{})){
  if(layer?.table!==relation||Object.keys(layer.tables||{}).length)continue;
  const original=workspace.locale.layers[key];
  if(JSON.stringify(original)!==JSON.stringify(baseline?.locale?.layers?.[key])){
   summary.skipped.push(key);continue;
  }
  const conflicts=namedLocales.filter(([,locale])=>{
   const effective=locale.layers?.[key];
   return effective&&(effective.table!==relation||Object.keys(effective.tables||{}).length||
    (effective.dbs||workspace.dbs)!==(layer.dbs||workspace.dbs));
  });
  if(conflicts.length){
   summary.localeConflicts.push(...conflicts.map(([name])=>name+':'+key));continue;
  }
  const kept=(layer.infoj||[]).filter(entry=>entry?.fieldfx||!removed.includes(entry?.field));
  summary.removed+=(layer.infoj||[]).length-kept.length;
  for(const name of added){
   const column=byName.get(name);
   if(!column||column.geometryType||name===layer.qID||name===derived.idColumn||kept.some(entry=>entry?.field===name))continue;
   const fieldConflicts=namedLocales.filter(([,locale])=>(locale.layers?.[key]?.infoj||[]).some(entry=>entry?.field===name));
   if(fieldConflicts.length){
    for(const [localeName] of fieldConflicts){
     const conflict=localeName+':'+key;
     if(!summary.localeConflicts.includes(conflict))summary.localeConflicts.push(conflict);
    }
    continue;
   }
   kept.push({type:infoTypeForColumn(column),title:title(name),field:name,inline:true,display:true,_dashboard:{catalogField:true}});
   summary.added++;
  }
  if(layer.infoj||kept.length)layer.infoj=kept;
  for(const list of ['include','exclude'])if(Array.isArray(layer.filter?.[list]))layer.filter[list]=layer.filter[list].filter(field=>!removed.includes(field));
  if(removed.includes(layer.style?.hover?.field))delete layer.style.hover;
  const {theme}=effectiveTheme(layer.style||{});
  const fields=[theme?.field,...(theme?.fields||[]),...(theme?.categories||[]).map(category=>category?.field)];
  const inspect=[...new Set(fields.filter(field=>affected.has(field)))];
  if(inspect.length){
   const previous=layer._dashboard?.symbologyInspection;
   const priorFields=previous?.relation===relation?previous.fields||[]:[];
   layer._dashboard={...layer._dashboard,symbologyInspection:{fields:[...new Set([...priorFields,...inspect])],reason:'derived_schema_changed',relation}};
  }
  if(JSON.stringify(original)!==JSON.stringify(layer))summary.layers++;
 }
 return {workspace:summary.layers?next:workspace,summary};
}
function layerCatalogTable(layer,catalog,workspaceDb){
 const relations=[...new Set([layer?.table,...Object.values(layer?.tables||{})].filter(value=>typeof value==='string'&&value))];
 if(relations.length!==1)return undefined;
 return catalog.find(table=>table.dbs===(layer?.dbs||workspaceDb)&&`${table.schema}.${table.table}`===relations[0]);
}
export function geometryKind(layer,table){const selected=table?.columns.find(c=>c.name===layer.geom),specific=value=>value&&String(value).toUpperCase()!=='GEOMETRY',known=specific(selected?.geometryType)?selected:table?.columns.find(c=>specific(c.geometryType)),type=String(known?.geometryType||'').toUpperCase(),normal=layer.style?.default||{};if(type.includes('POINT'))return'point';if(type.includes('LINE'))return'line';if(type.includes('POLYGON'))return'polygon';if(normal.icon)return'point';if(normal.fillColor!==undefined||normal.fillOpacity!==undefined)return'polygon';if(normal.strokeColor!==undefined||normal.strokeWidth!==undefined||normal.lineDash!==undefined)return'line';return'polygon'}
function infoGeometryStyle(defaultStyle={}){const next=clone(defaultStyle);if(next.icon){next.fillColor=null;next.strokeColor=null}else if(!next.fillColor)next.fillColor=null;return next}
function iconDefaults(type,old={},icons=[]){if(type==='Custom SVG')return{url:icons[0]?.url||'',scale:old.scale||1};const shared={type,scale:old.scale||1};if(type==='circle')return{...shared,strokeColor:old.strokeColor||'#176b4d',strokeWidth:old.strokeWidth||2};if(type==='markerLetter')return{...shared,color:old.color||'#176b4d',letter:old.letter||'A'};if(type==='markerColor')return{...shared,colorMarker:old.colorMarker||'#176b4d',colorDot:old.colorDot||'#ffffff'};return{...shared,fillColor:old.fillColor||'#176b4d'}}
function IconSymbol({icon}){const type=icon.type||'dot',fill=icon.fillColor||'#ffffff',stroke=icon.strokeColor||'#333',width=icon.strokeWidth||1,scale=icon.scale||1;if(icon.url)return <img className="xyz-symbol custom-svg" style={{transform:`scale(${scale})`}} src={icon.url} alt="Custom SVG icon preview"/>;return <svg className="xyz-symbol" style={{transform:`scale(${scale})`}} viewBox="0 0 30 30" aria-label={`${type} symbol preview`}>{type==='dot'&&<><circle cx="16" cy="16" r="10" fill="#333" opacity=".35"/><circle cx="15" cy="15" r="10" fill={fill}/></>}{type==='target'&&<><circle cx="16" cy="15" r="10" fill="#333" opacity=".4"/><circle cx="15" cy="15" r="10" fill={fill}/><circle cx="15" cy="15" r="4" fill="#333" opacity=".35"/></>}{type==='triangle'&&<><polygon points="15,4 3,26 27,26" fill="#333" opacity=".35"/><polygon points="15,3 4,24 26,24" fill={fill}/></>}{type==='square'&&<><rect x="5" y="5" width="22" height="22" rx="1" fill="#333" opacity=".3"/><rect x="3" y="3" width="22" height="22" rx="1" fill={fill}/></>}{type==='diamond'&&<><polygon points="16,2 29,15 16,28 3,15" fill="#333" opacity=".3"/><polygon points="15,1 28,14 15,27 2,14" fill={fill}/></>}{type==='semiCircle'&&<><path d="M4 16a11 11 0 0 1 22 0z" fill="#333" opacity=".4"/><path d="M3 15a11 11 0 0 1 22 0z" fill={fill}/></>}{type==='circle'&&<circle cx="15" cy="15" r="10" stroke={stroke} strokeWidth={width} fill="#ffffff33"/>}{type==='markerLetter'&&<><path d="M15 2C8 2 5 7 5 12c0 7 10 16 10 16s10-9 10-16C25 7 22 2 15 2z" fill={icon.color||'#176b4d'}/><circle cx="15" cy="11" r="6" fill="#fff"/><text x="15" y="14" textAnchor="middle" fontSize="9" fontWeight="700" fill="#555">{String(icon.letter||'A').slice(0,1)}</text></>}{type==='markerColor'&&<><path d="M15 2C8 2 5 7 5 12c0 7 10 16 10 16s10-9 10-16C25 7 22 2 15 2z" fill={icon.colorMarker||'#176b4d'}/><circle cx="15" cy="11" r="6" fill="#fff" opacity=".85"/><circle cx="15" cy="11" r="3" fill={icon.colorDot||'#fff'}/></>}</svg>}
function StyleControls({title:heading,kind,value,onChange,icons,highlight=false,inherited={}}){if(Array.isArray(value?.icon))return <div className="subpanel"><h3>{heading}</h3><p className="muted style-note">This XYZ style contains multiple icons. It is preserved unchanged; edit it only in Advanced layer JSON.</p><IconSymbol icon={value.icon[0]||{type:'dot'}}/></div>;const set=(key,val)=>onChange({...value,[key]:val}),effective=highlight?{...inherited,...value}:value,dashName=Object.entries(DASHES).find(([,v])=>JSON.stringify(v)===JSON.stringify(effective.lineDash))?.[0]||'Solid';if(kind==='point'){const base=Array.isArray(inherited.icon)?inherited.icon[0]:inherited.icon||{},icon=value.icon||base||{type:'dot'},symbol=icon.url?'Custom SVG':icon.type||'dot',setIcon=(key,val)=>{const next={...icon,[key]:val};if(key!=='url')delete next.url;onChange({...value,icon:next})};return <div className="subpanel"><h3>{heading}</h3>{highlight&&<p className="muted style-note">Unset highlight values inherit the default symbology in XYZ.</p>}<div className="grid"><Field label="Symbol" value={symbol} options={ICON_TYPES} onChange={v=>onChange({...value,icon:iconDefaults(v,icon,icons)})}/>{symbol==='Custom SVG'&&<SvgPicker icons={icons} value={icon.url||''} onChange={v=>onChange({...value,icon:{url:v,scale:icon.scale||1}})}/>} {!['Custom SVG','circle','markerLetter','markerColor'].includes(symbol)&&<Field label="Fill color" type="color" value={icon.fillColor||'#176b4d'} onChange={v=>setIcon('fillColor',v)}/>} {symbol==='circle'&&<><Field label="Stroke color" type="color" value={icon.strokeColor||'#176b4d'} onChange={v=>setIcon('strokeColor',v)}/><Field label="Stroke width" type="number" min={0} max={20} step={.5} value={icon.strokeWidth??1} onChange={v=>setIcon('strokeWidth',v)}/></>}{symbol==='markerLetter'&&<><Field label="Marker color" type="color" value={icon.color||'#176b4d'} onChange={v=>setIcon('color',v)}/><Field label="Marker letter" value={icon.letter||'A'} onChange={v=>setIcon('letter',v.slice(0,1))}/></>}{symbol==='markerColor'&&<><Field label="Marker color" type="color" value={icon.colorMarker||'#176b4d'} onChange={v=>setIcon('colorMarker',v)}/><Field label="Dot color" type="color" value={icon.colorDot||'#ffffff'} onChange={v=>setIcon('colorDot',v)}/></>}<Field label={highlight?"Highlight scale":"Icon scale"} type="number" min={.1} max={10} step={.1} value={highlight?(value.highlightScale??value.scale??1):(icon.scale??1)} onChange={v=>highlight?onChange({...value,highlightScale:v,icon:{...icon}}):onChange({...value,icon:{...icon,scale:v}})}/></div></div>}return <div className="subpanel"><h3>{heading}</h3>{highlight&&<p className="muted style-note">These are the effective highlight values. Unset properties inherit from the default style in XYZ.</p>}<div className="grid">{kind==='polygon'&&<><Field label="Fill color" type="color" value={effective.fillColor||'#176b4d'} onChange={v=>set('fillColor',v)}/><Field label="Fill opacity" type="number" min={0} max={1} step={.05} value={effective.fillOpacity??.3} onChange={v=>set('fillOpacity',v)}/></>}<Field label="Stroke color" type="color" value={effective.strokeColor||'#0f5138'} onChange={v=>set('strokeColor',v)}/><Field label="Stroke opacity" type="number" min={0} max={1} step={.05} value={effective.strokeOpacity??1} onChange={v=>set('strokeOpacity',v)}/><Field label="Stroke width" type="number" min={0} max={20} step={.5} value={effective.strokeWidth??2} onChange={v=>set('strokeWidth',v)}/><Field label="Line pattern" value={dashName} options={Object.keys(DASHES)} onChange={v=>{const next={...value};DASHES[v]?next.lineDash=DASHES[v]:delete next.lineDash;onChange(next)}}/></div></div>}
function effectiveTheme(style={}){if(typeof style.theme==='string')return{key:style.theme,theme:style.themes?.[style.theme]};if(style.theme&&typeof style.theme==='object')return{key:null,theme:style.theme};return{key:null,theme:null}}
const CATEGORY_PALETTE=['#176b4d','#277da1','#f8961e','#d1495b'];
function categoryStyle(defaultStyle,kind,color){const next=clone(defaultStyle||{});if(kind==='point'){const icon=Array.isArray(next.icon)?clone(next.icon[0]||{}):clone(next.icon||{type:'dot'});icon.fillColor=color;next.icon=icon}else if(kind==='line')next.strokeColor=color;else next.fillColor=color;return next}
function graduatedRange(categories,index,comparison){if(categories.length===1)return'All numeric values';const value=categories[index]?.value,previous=categories[index-1]?.value;if(comparison==='greater_than')return index===0?`≥ ${value}`:index===categories.length-1?`< ${previous}`:`< ${previous} and ≥ ${value}`;return index===0?`≤ ${value}`:index===categories.length-1?`> ${previous}`:`> ${previous} and ≤ ${value}`}
const THEME_MODES={'Static':null,'Basic legend':'basic','Data-driven categorized':'categorized','Data-driven graduated':'graduated','Data-driven distributed':'distributed'};
function ThemeControls({layer,table,icons,setLayer}) {
 const style=layer.style||{},active=effectiveTheme(style),theme=active.theme,kind=geometryKind(layer,table),type=theme?.type||null,mode=Object.entries(THEME_MODES).find(([,value])=>value===type)?.[0]||'Static',columns=(table?.columns||[]).filter(column=>!column.geometryType),fields=[...new Set([...columns.map(column=>column.name),...(layer.infoj||[]).filter(entry=>entry.field&&!['geometry','pin'].includes(entry.type)).map(entry=>entry.field)])],numericFields=fields.filter(field=>{const column=columns.find(item=>item.name===field),entry=(layer.infoj||[]).find(item=>item.field===field);return /int|numeric|double|real|decimal/.test(column?.type||'')||['integer','numeric'].includes(entry?.type)}),categories=Array.isArray(theme?.categories)?theme.categories:[],namedKeys=Object.keys(style.themes||{});
 const commit=nextStyle=>{const next={...layer,style:nextStyle},dashboard={...(layer._dashboard||{})};delete dashboard.symbologyInspection;Object.keys(dashboard).length?next._dashboard=dashboard:delete next._dashboard;setLayer(next)},inspection=layer._dashboard?.symbologyInspection;
 const writeTheme=nextTheme=>{const nextStyle={...style};if(active.key)nextStyle.themes={...(style.themes||{}),[active.key]:nextTheme};else nextStyle.theme=nextTheme;if(Array.isArray(nextStyle.elements)&&!nextStyle.elements.includes('theme'))nextStyle.elements=[...nextStyle.elements,'theme'];commit(nextStyle)};
 const confirmReplace=nextMode=>!theme||type===THEME_MODES[nextMode]||window.confirm(`Switch from ${type||'static'} to ${nextMode}? Existing theme fields, categories, values, labels and symbol styles will be replaced and may be lost.`);
 const changeMode=nextMode=>{if(!confirmReplace(nextMode))return;const next={...style},nextType=THEME_MODES[nextMode];if(!nextType){if(active.key)delete next.themes[active.key];else delete next.theme;if(Array.isArray(next.elements))next.elements=next.elements.filter(key=>key!=='theme');commit(next);return}const field=(nextType==='graduated'?numericFields:fields)[0]||'';const created=nextType==='basic'?{type:'basic',label:layer.name||'Layer',style:clone(style.default||{})}:{type:nextType,title:`${layer.name||'Layer'} legend`,field:nextType==='distributed'?(layer.qID||field||'id'):field,categories:[],...(nextType==='graduated'?{graduated_breaks:'less_than'}:{})};if(active.key){next.themes={...(next.themes||{}),[active.key]:created};next.theme=active.key}else next.theme=created;if(Array.isArray(next.elements)&&!next.elements.includes('theme'))next.elements=[...next.elements,'theme'];commit(next)};
 const chooseNamed=key=>commit({...style,theme:key});
 const updateCategory=(index,key,value)=>{const next=clone(categories),category={...next[index],[key]:value};next[index]=category;writeTheme({...theme,categories:next})};
 const updateCategoryStyle=(index,value)=>{const next=clone(categories);next[index]={...next[index],style:value};writeTheme({...theme,categories:next})};
 const addCategory=()=>{const index=categories.length,category={label:`Class ${index+1}`,style:categoryStyle(style.default,kind,CATEGORY_PALETTE[index%CATEGORY_PALETTE.length])};if(type==='graduated')category.value=(index+1)*10;else if(type==='categorized')category.value=`Value ${index+1}`;if(type==='categorized'&&Array.isArray(theme.fields))category.field=theme.fields[0]||'';writeTheme({...theme,categories:[...categories,category]})};
 const categoryColour=category=>kind==='point'?(Array.isArray(category.style?.icon)?category.style.icon[0]?.fillColor:category.style?.icon?.fillColor):kind==='line'?category.style?.strokeColor:category.style?.fillColor,indistinctColours=categories.length>1&&new Set(categories.map(categoryColour).filter(Boolean)).size<2;
 const applyDistinctColours=()=>writeTheme({...theme,categories:categories.map((category,index)=>({...category,style:categoryStyle({...style.default,...category.style},kind,CATEGORY_PALETTE[index%CATEGORY_PALETTE.length])}))});
 const removeCategory=index=>writeTheme({...theme,categories:categories.filter((_,item)=>item!==index)});
 const moveCategory=(index,offset)=>{const target=index+offset;if(target<0||target>=categories.length)return;const next=clone(categories),[category]=next.splice(index,1);next.splice(target,0,category);writeTheme({...theme,categories:next})};
 const multiField=type==='categorized'&&Array.isArray(theme.fields),setMultiFields=selected=>{const nextFields=[...new Set(selected.filter(field=>fields.includes(field)))],fallback=nextFields[0]||'';writeTheme({...theme,fields:nextFields,field:undefined,categories:categories.map(category=>nextFields.includes(category.field)?category:{...category,field:fallback})})},toggleMulti=enabled=>{if(enabled){const first=theme.field||fields[0]||'';writeTheme({...theme,fields:first?[first]:[],field:undefined,categories:categories.map(category=>({...category,field:category.field||first}))})}else{const first=theme.fields?.[0]||fields[0]||'';writeTheme({...theme,field:first,fields:undefined,categories:categories.map(category=>{const next={...category};delete next.field;return next})})}};
 const categorizedValueKind=field=>{const column=columns.find(item=>item.name===field),entry=(layer.infoj||[]).find(item=>item.field===field),fieldType=`${column?.type||''} ${entry?.type||''}`.toLowerCase();return /bool/.test(fieldType)?'boolean':/int|numeric|double|real|decimal/.test(fieldType)?'number':'text'};
 const updateCategoryValue=(index,value,field=theme.field)=>updateCategory(index,'value',categorizedValueKind(field)==='number'?Number(value):categorizedValueKind(field)==='boolean'?value==='true':value);
 const fieldOptions=type==='graduated'?numericFields:fields;
 const compatibility=kind==='point'?'Point features require an icon. Fill and stroke vector styles do not draw a point by themselves.':kind==='line'?'Line features use stroke colour, width and pattern. Fill colours and point icons do not render the line.':'Polygon features use fill colour and may also use a stroke. Point icons do not render the polygon.';
 return <div className="subpanel categorized-theme-controls"><h3>Symbology mode</h3><p className="muted style-note">These controls follow XYZ’s real theme implementations. Switching mode replaces mode-specific fields, values, labels and styles, so an existing theme requires confirmation.</p><p className="symbology-compatibility"><strong>{kind[0].toUpperCase()+kind.slice(1)} layer:</strong> {compatibility} This applies to the fallback and every theme category.</p>{inspection&&<div className="symbology-inspection-warning"><strong>Derived-layer symbology needs inspection</strong><p>The derived schema changed field{inspection.fields.length===1?'':'s'} {inspection.fields.join(', ')}. Choose a valid field or deliberately update the theme before publishing.</p></div>}<div className="grid"><Field label="Symbology mode" value={mode} options={Object.keys(THEME_MODES)} onChange={changeMode}/>{active.key&&<Field label="Active named theme" value={active.key} options={namedKeys} onChange={chooseNamed}/>} {type&&type!=='basic'&&!(type==='categorized'&&multiField)&&<Field label={type==='distributed'?'Stable identity field':type==='categorized'?'Category field':'Theme field'} value={theme.field||''} options={fieldOptions} onChange={field=>writeTheme({...theme,field})}/>} {type==='graduated'&&<Field label="Break comparison" value={theme.graduated_breaks||'less_than'} options={['less_than','greater_than']} onChange={graduated_breaks=>writeTheme({...theme,graduated_breaks})}/>} {type==='categorized'&&<Check label="Compose icons from multiple fields" help="XYZ composes an array of icons, which is suitable for point geometry only." value={multiField} disabled={kind!=='point'&&!multiField} onChange={toggleMulti}/>} {multiField&&<div className="multi-field-picker"><InfoLabel label="Category fields" help="Choose every feature field that can contribute one icon layer to the final point symbol."/><div>{fields.map(field=><label className="check compact" key={field}><input type="checkbox" checked={(theme.fields||[]).includes(field)} onChange={event=>setMultiFields(event.target.checked?[...(theme.fields||[]),field]:(theme.fields||[]).filter(item=>item!==field))}/><span className="check-content">{field}</span></label>)}</div></div>}</div>{multiField&&kind!=='point'&&<div className="symbology-inspection-warning"><strong>Multi-field icons do not suit this geometry</strong><p>XYZ’s multi-field categorized mode produces icon styles for points. Turn it off or change the layer to point geometry.</p></div>}{type&&type!=='basic'&&<><div className="theme-category-editor">{categories.map((category,index)=>{const valueField=category.field||theme.field,valueKind=categorizedValueKind(valueField);return <div className="theme-category-card" key={index}><div className="theme-category-row">{type!=='distributed'&&<Field label={type==='graduated'?'Numeric break':'Exact value'} type={type==='graduated'||type==='categorized'&&valueKind==='number'?'number':'text'} options={type==='categorized'&&valueKind==='boolean'?['true','false']:undefined} step="any" value={valueKind==='boolean'?String(category.value??false):category.value??''} onChange={value=>type==='categorized'?updateCategoryValue(index,value,valueField):updateCategory(index,'value',value)}/>} {multiField&&<Field label="Category field" value={category.field||''} options={theme.fields||[]} onChange={value=>updateCategory(index,'field',value)}/>}<Field label="Legend label" value={category.label??''} onChange={value=>updateCategory(index,'label',value)}/><div className="theme-category-actions"><button type="button" disabled={index===0} onClick={()=>moveCategory(index,-1)} aria-label={`Move category ${index+1} up`}>↑</button><button type="button" disabled={index===categories.length-1} onClick={()=>moveCategory(index,1)} aria-label={`Move category ${index+1} down`}>↓</button><button type="button" className="danger" onClick={()=>removeCategory(index)} aria-label={`Remove category ${index+1}`}>Remove</button></div></div>{type==='graduated'&&<small className="graduated-range">XYZ effective range: {graduatedRange(categories,index,theme.graduated_breaks||'less_than')}</small>}<details className="theme-symbol-editor"><summary>Edit symbol or icon</summary><StyleControls title={`Class ${index+1} symbol`} kind={kind} icons={icons} value={category.style||{}} inherited={style.default||{}} onChange={value=>updateCategoryStyle(index,value)}/></details></div>})}</div><button type="button" onClick={addCategory}>Add legend category</button>{indistinctColours&&<div className="symbology-inspection-warning"><strong>Classes use the same effective colour</strong><p>XYZ will place features into classes, but they will look alike on the map.</p><button type="button" onClick={applyDistinctColours}>Apply distinct colours to classes</button></div>}{!theme.field&&!multiField&&<p className="validation-hint">Choose the feature field required by this XYZ theme.</p>}{multiField&&!(theme.fields||[]).length&&<p className="validation-hint">Enter at least one valid category field.</p>}{categories.length===0&&<p className="validation-hint">Add at least one styled legend category.</p>}{type==='categorized'&&layer.cluster&&<p className="muted">XYZ does not apply categorized styling to clusters containing more than one feature; the cluster style is used instead.</p>}{type==='distributed'&&<p className="muted">XYZ reuses this palette across unique feature identities and attempts not to repeat a style on intersecting features.</p>}{type==='graduated'&&<p className="muted">XYZ evaluates categories in their stored order. Keep breaks ascending for less_than or descending for greater_than. The final stored category is also XYZ’s catch-all when no break matches, so label it as the remaining range.</p>}</>}</div>;
}
function ThemeUsage({layer,table}) {
 const style=layer.style||{},active=effectiveTheme(style),theme=active.theme,kind=geometryKind(layer,table),dataDriven=theme&&theme.type!=='basic',categories=Array.isArray(theme?.categories)?theme.categories:[];
 if(!theme&&active.key)return <div className="subpanel theme-usage"><h3>Symbology use</h3><p className="validation-hint">Named theme “{active.key}” is selected but is not defined in style.themes. XYZ will not have a complete data-driven legend.</p></div>;
 if(!dataDriven)return <div className="subpanel theme-usage"><h3>Symbology use</h3><p><strong>Static symbology</strong> · one default symbol is used for the layer{theme?.type==='basic'?' and its basic legend':''}.</p></div>;
 const fields=[theme.field,...(theme.fields||[])].filter(Boolean),missing=fields.filter(field=>!(layer.infoj||[]).some(entry=>entry.field===field)&&!table?.columns?.some(column=>column.name===field));
 return <div className="subpanel theme-usage"><h3>Symbology use</h3><p><strong>Data-driven {theme.type} symbology</strong>{active.key?` · named theme “${active.key}”`:''}{fields.length?` · field${fields.length===1?'':'s'} ${fields.join(', ')}`:''} · {categories.length} legend {categories.length===1?'class':'classes'}.</p><p className="muted style-note">The default symbol is the fallback. Information-panel geometry swatches are static and can be synchronized to that fallback; the XYZ theme legend represents the data-driven classes.</p>{missing.length>0&&<p className="validation-hint">Theme field{missing.length===1?'':'s'} {missing.join(', ')} cannot be matched to the catalog or feature-information fields.</p>}{categories.length>0&&<div className="symbol-states theme-category-preview">{categories.slice(0,8).map((category,index)=><PreviewSymbol key={category.key??category.value??index} style={{...(category.style||style.default||{}),...(category.icon?{icon:category.icon}:{})}} kind={kind} label={String(category.label??category.value??category.key??`Class ${index+1}`)}/>)}</div>}{categories.length>8&&<small className="muted">Showing 8 of {categories.length} legend classes.</small>}</div>;
}
function Symbology({layer,table,icons,setLayer}){const kind=geometryKind(layer,table),style=layer.style||{},setState=(state,value)=>{const next={...style,[state]:value},updated={...layer,style:next},active=effectiveTheme(style);if(state==='default'){if(active.theme?.type==='basic'){const basic={...active.theme,style:clone(value)};if(active.key)next.themes={...(style.themes||{}),[active.key]:basic};else next.theme=basic}updated.infoj=(layer.infoj||[]).map(entry=>entry.type==='geometry'&&entry._dashboard?.styleFromLayerDefault?{...entry,style:infoGeometryStyle(value)}:entry)}setLayer(updated)};return <><ThemeControls layer={layer} table={table} icons={icons} setLayer={setLayer}/><ThemeUsage layer={layer} table={table}/><StyleControls title={effectiveTheme(style).theme?.type&&!['basic'].includes(effectiveTheme(style).theme.type)?'Default / fallback symbology':'Default symbology'} kind={kind} icons={icons} value={style.default||{}} onChange={v=>setState('default',v)}/><StyleControls title="Highlight symbology" kind={kind} icons={icons} value={style.highlight||{}} inherited={style.default||{}} onChange={v=>setState('highlight',v)} highlight/></>}
function BasicLegendControls({layer,setLayer}) {
 const style=layer.style||{},theme=style.theme,managed=!theme||typeof theme==='object'&&theme.type==='basic',enabled=managed&&theme?.type==='basic';
 const updateStyle=next=>setLayer({...layer,style:next});
 const toggle=checked=>{
  const next={...style};
  if(checked){
   next.theme={type:'basic',label:layer.name||'Layer',style:clone(style.default||{})};
   if(Array.isArray(next.elements)&&!next.elements.includes('theme'))next.elements=[...next.elements,'theme'];
  }else{
   delete next.theme;
   if(Array.isArray(next.elements))next.elements=next.elements.filter(key=>key!=='theme');
  }
  updateStyle(next);
 };
 if(!managed)return <><div className="subpanel"><h3>Layer symbol legend</h3><p className="muted style-note">The active theme controls this legend. Use the category controls above to edit each label and symbol; the default symbol is the fallback for unmatched features.</p></div><GeometrySwatchControls layer={layer} setLayer={setLayer}/></>;
 return <><div className="subpanel legend-panel-controls"><h3>Layer symbol legend</h3><p className="muted style-note">Optionally show the effective default map symbol in XYZ’s layer Styling panel. Default-symbol edits remain synchronized with this basic legend.</p><div className="grid"><Check label="Show symbol legend" value={enabled} onChange={toggle}/>{enabled&&<Field label="Legend label" value={theme.label||''} onChange={label=>updateStyle({...style,theme:{...theme,label}})}/>}</div></div><GeometrySwatchControls layer={layer} setLayer={setLayer}/></>;
}
function GeometrySwatchControls({layer,setLayer}) {
 const geometries=(layer.infoj||[]).map((entry,index)=>({entry,index})).filter(({entry})=>entry.type==='geometry');
 if(!geometries.length)return null;
 const toggle=(index,checked)=>{
  const infoj=clone(layer.infoj),entry=infoj[index],dashboard={...(entry._dashboard||{})};
  if(checked){entry.style=infoGeometryStyle(layer.style?.default||{});dashboard.styleFromLayerDefault=true;entry._dashboard=dashboard}
  else if(dashboard.styleFromLayerDefault){delete entry.style;delete dashboard.styleFromLayerDefault;Object.keys(dashboard).length?entry._dashboard=dashboard:delete entry._dashboard}
  setLayer({...layer,infoj});
 };
 return <div className="subpanel geometry-swatch-controls"><h3>Feature-information symbol</h3><p className="muted style-note">Choose whether each geometry swatch follows the layer’s static default/fallback symbol. This explicit synchronization prevents drift when symbology changes. Custom geometry styles remain independent until synchronization is enabled.</p><div className="grid">{geometries.map(({entry,index})=>{const managed=entry._dashboard?.styleFromLayerDefault===true,custom=entry.style!==undefined&&!managed,drift=managed&&JSON.stringify(entry.style)!==JSON.stringify(infoGeometryStyle(layer.style?.default||{}));return <div key={entry.key||entry.field||index}><Check label={`Keep information symbol synchronized: ${entry.label||entry.title||entry.field||`geometry ${index+1}`}`} value={managed} help={custom?'Enabling replaces the existing custom information style with the layer default/fallback symbol.':'Updates this information symbol whenever the default/fallback symbology changes.'} onChange={checked=>toggle(index,checked)}/>{drift&&<p className="validation-hint">This managed information symbol has drifted. Toggle synchronization off and on to repair it.</p>}</div>})}</div></div>;
}
function HoverControls({layer,columns,setLayer}) {
 const style=layer.style||{},hover=style.hover&&typeof style.hover==='object'?style.hover:{},enabled=!!style.hover;
 const update=next=>setLayer({...layer,style:{...style,hover:next}});
 const hoverControls=typeof style.hover==='string'
  ? <div className="subpanel"><h3>Feature hover tooltip</h3><p className="muted style-note">This layer references the named hover style “{style.hover}”. It is preserved unchanged; edit it only in Advanced layer JSON.</p></div>
  : <div className="subpanel"><h3>Feature hover tooltip</h3><div className="grid"><Check label="Show hover tooltip" value={enabled&&hover.display!==false} onChange={checked=>checked?update({display:true,field:hover.field||columns[0]?.name||'',title:hover.title||'Feature'}):setLayer({...layer,style:{...style,hover:undefined}})}/>{enabled&&<><Field label="Hover field" value={hover.field||''} options={columns.map(column=>column.name)} onChange={value=>update({...hover,field:value})}/><Field label="Hover title" value={hover.title||''} onChange={value=>update({...hover,title:value})}/><Check label="Dynamic hover query" value={hover.dynamic} onChange={value=>update({...hover,dynamic:value})}/></>}</div></div>;
 return <>{hoverControls}<FilterPanelControls layer={layer} setLayer={setLayer}/></>;
}
function StylePanelControls({layer,setLayer}){const style=layer.style||{},shown=style.hidden!==true,configured=Array.isArray(style.elements),elements=configured?style.elements:STYLE_ELEMENTS.map(([key])=>key),setStyle=next=>setLayer({...layer,style:next}),togglePanel=value=>{const next={...style};value?delete next.hidden:next.hidden=true;setStyle(next)},toggleElement=(key,enabled)=>{const next={...style},current=configured?[...elements]:STYLE_ELEMENTS.map(([name])=>name);if(enabled&&!current.includes(key)){const order=STYLE_ELEMENTS.map(([name])=>name),position=order.indexOf(key),before=current.findIndex(name=>order.indexOf(name)>position);before<0?current.push(key):current.splice(before,0,key)}else if(!enabled&&current.includes(key))current.splice(current.indexOf(key),1);next.elements=current;if(key==='opacitySlider'){if(enabled)next.opacitySlider=true;else delete next.opacitySlider}setStyle(next)};return <div className="subpanel style-panel-controls"><h3>XYZ Styling panel</h3><p className="muted style-note">Choose which interactive controls XYZ shows when this layer is expanded. A control also needs its matching style configuration; unknown custom element keys are preserved.</p><div className="grid"><Check label="Show Styling panel" value={shown} onChange={togglePanel}/>{STYLE_ELEMENTS.map(([key,label])=>{const configuredProperty=Object.hasOwn(style,key),available=shown&&(key==='opacitySlider'||configuredProperty),enabled=elements.includes(key)&&(key!=='opacitySlider'||configuredProperty);return <Check key={key} label={label} value={enabled} disabled={!available} help={!shown?'Enable the Styling panel before choosing its controls.':available?`Include ${key} in the ordered style.elements array.`:`Add style.${key} configuration before enabling this control.`} onChange={value=>toggleElement(key,value)}/>})}</div>{shown&&configured&&<p className="muted style-elements-order">Control order: {elements.join(' → ')||'no controls'}</p>}</div>}
const VIEWPORT_COUNT_PLUGIN='/instance/plugins/viewport-layer-count.mjs';
function FilterPanelControls({layer,setLayer}) {
 const filter=layer.filter&&typeof layer.filter==='object'?layer.filter:{};
 const setFilter=next=>setLayer({...layer,filter:next});
 const set=(key,value)=>{const next={...filter};value===undefined?delete next[key]:next[key]=value;setFilter(next)};
 const setHeaderCount=enabled=>{const plugins=Array.isArray(layer.plugins)?layer.plugins.filter(item=>item!==VIEWPORT_COUNT_PLUGIN):[];if(enabled)plugins.push(VIEWPORT_COUNT_PLUGIN);const next={...layer,plugins};if(enabled){next.viewport_layer_count=layer.viewport_layer_count||{};next.filter={...filter,viewport:true}}else{delete next.viewport_layer_count;if(!plugins.length)delete next.plugins}setLayer(next)};
 const optionFor=value=>{
  if(value===true)return 'Automatic';
  const type=typeof value==='string'?value:value?.type;
  return Object.entries(FILTER_OPTIONS).find(([,candidate])=>candidate===type)?.[0]||'None';
 };
 const setEntryFilter=(index,option)=>{
  const infoj=clone(layer.infoj||[]),entry={...infoj[index]},value=FILTER_OPTIONS[option];
  if(value===null)delete entry.filter;
  else if(value===true)entry.filter=true;
  else entry.filter=typeof entry.filter==='object'&&!Array.isArray(entry.filter)?{...entry.filter,type:value}:value;
  infoj[index]=entry;
  setLayer({...layer,infoj});
 };
 const compatible=(layer.infoj||[]).filter(entry=>entry.field&&!entry.skipEntry&&!entry.fieldfx&&filterOptionsFor(entry).length>1),createsPanel=filter.includeAll===true||compatible.some(entry=>entry.filter);
 const shown=filter.hidden!==true;
 return <div className="subpanel filter-panel-controls"><h3>XYZ Filtering panel and count</h3><p className="muted style-note">Filters are built from feature-information fields. Counts can appear inside this panel or directly beside the layer name.</p><div className="grid"><Check label="Show viewport count beside layer name" value={!!layer.viewport_layer_count} onChange={setHeaderCount}/><Check label="Show Filtering panel" value={shown} onChange={value=>set('hidden',value?undefined:true)}/><Check label="Offer all compatible fields" disabled={!shown} value={filter.includeAll===true} onChange={value=>set('includeAll',value||undefined)}/><Check label="Count only features in viewport" disabled={!shown} value={filter.viewport===true} onChange={value=>set('viewport',value||undefined)}/>{shown&&filter.viewport===true&&<Field label="Count label" value={filter.count_meta||''} onChange={value=>set('count_meta',value.trim()||undefined)}/>}</div>{filter.viewport_description&&<p className="muted">A viewport description is preserved in Advanced layer JSON, but pinned XYZ v4.23.4 does not visibly render it.</p>}{shown&&filter.viewport===true&&!createsPanel&&<p className="validation-hint">Choose an Interactive filter below, or enable “Offer all compatible fields”, so XYZ creates the Filtering-panel count. The layer-name count does not require this panel.</p>}{shown&&<div className="filter-field-list">{(layer.infoj||[]).map((entry,index)=>{const options=filterOptionsFor(entry),usable=!!entry.field&&!entry.skipEntry&&options.length>1;return <div className="filter-field-row" key={`${entry.field||entry.key||index}-${index}`}><span><strong>{entry.title||entry.label||entry.field||`Entry ${index+1}`}</strong><small>{entry.field||'No result field'} · {entry.type||'text'}{entry.fieldfx?' · calculated value':''}</small></span><Field label="Interactive filter" disabled={!usable} value={optionFor(entry.filter)} options={options} onChange={value=>setEntryFilter(index,value)}/>{entry.fieldfx&&<small className="validation-hint">Calculated values can appear in feature information, but XYZ filters need a real table column for SQL and min/max statistics.</small>}</div>})}</div>}{filter.default!==undefined&&<p className="muted">A fixed default filter is preserved in Advanced layer JSON and is applied in addition to interactive filters.</p>}</div>;
}
function PreviewSymbol({style,kind,label}) {
 let symbol;
 if(kind==='point'){
  const source=Array.isArray(style.icon)?style.icon[0]:style.icon||{type:'dot'},scale=(source.scale||1)*(style.scale||1)*(style.highlightScale||1);
  symbol=<IconSymbol icon={{...source,scale}}/>;
 }else if(kind==='line'){
  symbol=<svg className="xyz-vector-symbol" viewBox="0 0 100 50"><path d="M5 38 C25 5 65 45 95 12" fill="none" stroke={style.strokeColor||'#333'} strokeOpacity={style.strokeOpacity??1} strokeWidth={style.strokeWidth||1} strokeDasharray={style.lineDash?.join(' ')}/></svg>;
 }else{
  symbol=<svg className="xyz-vector-symbol" viewBox="0 0 100 55"><path d="M8 45 L22 8 62 15 92 42 48 50z" fill={style.fillColor||'none'} fillOpacity={style.fillOpacity??1} stroke={style.strokeColor||'none'} strokeOpacity={style.strokeOpacity??1} strokeWidth={style.strokeWidth||1} strokeDasharray={style.lineDash?.join(' ')}/></svg>;
 }
 return <div className="symbol-state">{symbol}<strong>{label}</strong></div>;
}
function Preview({layer,table}) { const normal=layer.style?.default||{},highlight=layer.style?.highlight&&typeof layer.style.highlight==='object'?{...normal,...layer.style.highlight}:null,kind=geometryKind(layer,table),theme=effectiveTheme(layer.style||{}).theme,categories=theme&&theme.type!=='basic'&&Array.isArray(theme.categories)?theme.categories:[],geometry=(layer.infoj||[]).find(entry=>entry.type==='geometry'&&entry.display!==false),geometryStyle=geometry?.style||normal;return <div className="layer-preview"><div className="symbol-preview"><strong className="preview-layer-name">{layer.name}</strong><div className={`symbol-states ${highlight?'has-highlight':''}`}><PreviewSymbol style={normal} kind={kind} label={categories.length?'Fallback':'Default'}/>{highlight&&<PreviewSymbol style={highlight} kind={kind} label="Highlighted"/>}</div><small className="muted">Effective XYZ symbology on a map-like background</small></div><div className="info-preview"><h3>Feature information preview</h3>{geometry&&<div className="info-geometry-preview"><PreviewSymbol style={geometryStyle} kind={kind} label={geometry.label||geometry.title||'Geometry'}/><span><strong>Selected geometry</strong><small>{geometry._dashboard?.styleFromLayerDefault?'Synchronized with fallback symbology':'Static information style'}</small></span></div>}{categories.length>0&&<div className="info-legend-preview"><h4>{theme.title||'Legend'}</h4>{categories.map((category,index)=><div className="info-legend-row" key={category.key??category.value??index}><PreviewSymbol style={{...(category.style||normal),...(category.icon?{icon:category.icon}:{})}} kind={kind} label=""/><span>{category.label??category.value??category.key??`Class ${index+1}`}</span></div>)}</div>}<dl>{(layer.infoj||[]).filter(e=>!['geometry','pin'].includes(e.type)&&e.display!==false).map((e,n)=>{const type=table?.columns.find(c=>c.name===e.field)?.type||'expression', example=/date|timestamp/.test(type)?'2026-07-16 12:00':/int|numeric|double|real/.test(type)?'123.45':/bool/.test(type)?'true':`Example ${e.field}`;return <div className="info-example" key={n}><dt>{e.title||e.label||e.field}</dt><dd>{example} · {type}</dd></div>})}</dl></div></div> }
function SearchField({label,value,onChange,placeholder}){
 return <label className="search-field"><span className="sr-only">{label}</span><Search size={16} aria-hidden="true"/><input aria-label={label} type="search" placeholder={placeholder} value={value} onChange={onChange}/></label>;
}
function PrimaryNavigation({children}){
 const ref=useRef(null);
 useEffect(()=>{
  const nav=ref.current;
  let active=true;
  const fit=()=>{
   if(!active)return;
   // Measure the full labels even when the previous layout hid them, so
   // expanding the available space restores them without a resize loop.
   nav.classList.remove('icons-only');
   const overflow=nav.scrollWidth>nav.clientWidth||[...nav.children].some(button=>button.scrollWidth>button.clientWidth);
   nav.classList.toggle('icons-only',overflow);
  };
  const observer=typeof ResizeObserver==='undefined'?null:new ResizeObserver(fit);
  observer?.observe(nav);
  fit();
  document.fonts?.ready.then(fit);
  return()=>{active=false;observer?.disconnect()};
 },[]);
 return <nav ref={ref} className="primary-nav" aria-label="Platform areas">{children}</nav>;
}

export function useDiscovery(path, collection, enabled=true) {
 const [state,setState]=useState({data:null,loading:true,error:'',lastSuccess:null});
 const request=useRef(0),pending=useRef(false);
 const invalidated=useRef(false),enabledRef=useRef(enabled);
 const mounted=useRef(true);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[]);
 enabledRef.current=enabled;
 const refresh=async()=>{
  if(pending.current)return;
  invalidated.current=false;
  pending.current=true;
  const id=++request.current;
  setState(old=>({...old,loading:true}));
  try{
   const data=await api(path);
   if(collection==='plugins' ? !data.plugins||typeof data.plugins!=='object' : !Array.isArray(data[collection]))throw new Error('Invalid discovery response.');
   if(request.current===id)setState({data,loading:false,error:'',lastSuccess:new Date()});
  }catch(error){
   if(request.current===id)setState(old=>({...old,loading:false,error:error.status?`Request failed (HTTP ${error.status}).`:'Discovery is unavailable.'}));
  }finally{if(request.current===id){pending.current=false;if(mounted.current&&invalidated.current&&enabledRef.current&&!document.hidden){invalidated.current=false;refresh()}}}
 };
 useEffect(()=>{
  const automatic=()=>{if(enabled&&!document.hidden)refresh()};
  const invalidate=()=>{if(pending.current)invalidated.current=true;else automatic()};
  automatic();
  const timer=setInterval(automatic,10000);
  document.addEventListener('visibilitychange',automatic);
  window.addEventListener('mapp-discovery-changed',invalidate);
  return()=>{clearInterval(timer);document.removeEventListener('visibilitychange',automatic);window.removeEventListener('mapp-discovery-changed',invalidate)};
 },[path,collection,enabled]);
 return {...state,refresh};
}
function IconDiscoveryNotice({discovery}){
 if(!discovery.error)return null;
 return <p role="status">SVG icon discovery failed. {discovery.data?'Showing the last successful icon list. ':''}{discovery.error} <button type="button" disabled={discovery.loading} onClick={discovery.refresh}>Retry icon discovery</button></p>;
}
export function Dashboard({openSecurity,openDerivedLayers,openSemantic,openFederation,onLogout=()=>{},derivedChange=null,activeArea="workspace",openWorkspace=()=>{},children}){
 const [ws,setWorkspace]=useState(null),[rev,setRev]=useState(),[selected,setSelected]=useState(),[selectedCatalog,setSelectedCatalog]=useState(),[selectedLocale,setSelectedLocale]=useState(),[dirty,setDirty]=useState(false),[activity,setActivity]=useState(null),[errors,setErrors]=useState([]),[status,setStatus]=useState(null),[search,setSearch]=useState(''),[catSearch,setCatSearch]=useState(''),[sidebarMode,setSidebarMode]=useState('layers'),[sidebarOpen,setSidebarOpen]=useState(false),[offers,setOffers]=useState([]);
 const [boundaryData,setBoundaryData]=useState(null);
 const [mobileQuery]=useState(()=>window.matchMedia?.('(max-width: 760px)'));
 const [mobileNav,setMobileNav]=useState(!!mobileQuery?.matches);
 const sidebarRef=useRef(null),sidebarCloseRef=useRef(null),sidebarTriggerRef=useRef(null);
 const wasDrawerOpen=useRef(false);
 const showNavigator=activeArea==='workspace'&&sidebarMode!=='catalog';
 const mobileDrawerOpen=mobileNav&&showNavigator&&sidebarOpen;
 useEffect(()=>{
  if(!mobileQuery)return;
  const onChange=event=>{
   if(event.matches&&sidebarRef.current?.contains(document.activeElement))sidebarTriggerRef.current?.focus();
   setMobileNav(event.matches);
  };
  mobileQuery.addEventListener('change',onChange);
  return()=>mobileQuery.removeEventListener('change',onChange);
 },[mobileQuery]);
 useEffect(()=>{
  if(!mobileNav||!showNavigator)setSidebarOpen(false);
 },[mobileNav,showNavigator]);
 useEffect(()=>{
  if(!mobileDrawerOpen)return;
  const onKeyDown=event=>{
   if(event.key==='Escape'&&!event.isComposing){event.preventDefault();setSidebarOpen(false)}
  };
  document.addEventListener('keydown',onKeyDown);
  return()=>document.removeEventListener('keydown',onKeyDown);
 },[mobileDrawerOpen]);
 React.useLayoutEffect(()=>{
  if(mobileDrawerOpen)sidebarCloseRef.current?.focus({preventScroll:true});
  else if(wasDrawerOpen.current&&showNavigator){
   if(mobileNav)sidebarTriggerRef.current?.focus();
   else if(document.activeElement===document.body)sidebarRef.current?.focus();
  }
  wasDrawerOpen.current=mobileDrawerOpen;
 },[mobileDrawerOpen,showNavigator,mobileNav]);
 const activityRef=useRef(null),busy=activity!==null,saving=activity==='saving',reloading=activity==='reloading';
 const beginActivity=next=>{if(activityRef.current)return false;activityRef.current=next;setActivity(next);return true};
 const endActivity=completed=>{if(activityRef.current!==completed)return;activityRef.current=null;setActivity(null)};
 const localeOptions=useMemo(()=>renderedLocales(ws),[ws]);
 const localeKey=localeOptions.some(([key])=>key===selectedLocale)?selectedLocale:'locale',loc=localeOptions.find(([key])=>key===localeKey)?.[1],layers=loc?.layers||{},namedReadOnly=localeKey!=='locale';
 const load=async(force=false)=>{if(activityRef.current||dirty&&!force&&!confirm('Discard unsaved changes?')||!beginActivity('loading'))return;if(!ws)setStatus(null);try{const x=await api('/api/workspace');setWs(x.workspace);setRev(x.revision);setSelectedLocale(activeLocale(x.workspace).key);setDirty(false);setSelected();setSelectedCatalog();setErrors([]);setStatus(null)}catch(e){const next=e.details||[{path:'server',message:e.message}];setErrors(next);setStatus({kind:'error',message:'Unable to load configuration.',errors:next})}finally{endActivity('loading')}};
 const tableDiscovery=useDiscovery('/api/catalog','tables',activeArea==='workspace'),iconDiscovery=useDiscovery('/api/icons','icons',activeArea==='workspace');
 const catalog=tableDiscovery.data?.tables||[],databases=tableDiscovery.data?.databases||[],icons=iconDiscovery.data?.icons||[];
 const pluginDiscovery=useDiscovery('/api/plugins','plugins',activeArea==='workspace');
 const pluginCatalogue=pluginDiscovery.data?.plugins||null;
 useEffect(()=>{load(true)},[]);
 const workspaceRef=useRef(null);
 const setWs=next=>{
  const value=typeof next==='function'?next(workspaceRef.current):next;
  workspaceRef.current=value;setWorkspace(value);
 };
 const observedGenerations=useRef(new Map());
 const receiveReplacement=(result,baseline=workspaceRef.current)=>{
  const profile=result?.semanticProfile;
  if(profile?.assetId&&Number.isInteger(profile.generation)){
   const histories=observedGenerations.current;
   const history=histories.get(profile.assetId)||{generations:new Set(),latest:null,manualGeneration:null};
   if(history.generations.has(profile.generation))return;
   history.generations.add(profile.generation);
   const latest=history.latest;
   if(latest&&latest.semanticProfile.generation>profile.generation){
    history.manualGeneration=latest.semanticProfile.generation;
    setOffers(current=>{
     const open=current.find(offer=>offer.result.semanticProfile?.assetId===profile.assetId);
     const review={...(open||{result:latest,baseline,firstGeneration:latest.semanticProfile.generation}),
      gap:true,lateResults:[...(open?.lateResults||[]),result],checkVersion:(open?.checkVersion||0)+1};
     return open?current.map(offer=>offer===open?review:offer):[...current,review];
    });
    return;
   }
   history.latest=result;
   histories.set(profile.assetId,history);
  }

  setOffers(previous=>enqueueReplacement(previous,result,baseline));
 };
 useEffect(()=>{
  const receive=event=>receiveReplacement(event.detail);
  window.addEventListener('mapp-derived-layer-changed',receive);
  return()=>window.removeEventListener('mapp-derived-layer-changed',receive);
 },[]);
 const workspaceLoaded=!!ws;
 useEffect(()=>{if(workspaceLoaded&&derivedChange?.derivedLayer)receiveReplacement(derivedChange.derivedLayer)},[derivedChange,workspaceLoaded]);
 useEffect(()=>{let active=true;setBoundaryData(null);if(ws)api(`/api/layers?locale=${encodeURIComponent(localeKey)}`).then(result=>{if(active)setBoundaryData(result)}).catch(()=>{});return()=>{active=false}},[localeKey,rev,offers]);
 const dismissOffer=offer=>setOffers(current=>current.filter(item=>item!==offer));
 const applyOffer=(offer,reviewedWorkspace,proposal)=>{
  const {assetId,generation}=offer.result.semanticProfile;
  const history=observedGenerations.current.get(assetId);
  if(history?.latest.semanticProfile.generation!==generation||history.manualGeneration===generation)return;
  if(activityRef.current||workspaceRef.current!==reviewedWorkspace){
   setStatus({kind:'pending',message:'The editor changed during verification. Review the current suggestions again.'});
   return;
  }
  setWs(proposal.workspace);setDirty(true);setErrors([]);
  setStatus({kind:'pending',message:'Suggested edits are in the workspace editor. Review them before saving.'});
  dismissOffer(offer);
 };
 useEffect(()=>{const fn=e=>{if(dirty){e.preventDefault();e.returnValue=''}};addEventListener('beforeunload',fn);return()=>removeEventListener('beforeunload',fn)},[dirty]);
 const update=fn=>{if(activityRef.current)return;setWs(old=>{const x=clone(old);fn(x);return x});setDirty(true);setErrors([]);setStatus(null)};
 const mutateWorkspace=fn=>update(fn);
 const mutate=fn=>update(x=>{let locale;if(localeKey==='locale'){x.locale??={layers:{}};locale=x.locale}else{locale=x.locales&&Object.hasOwn(x.locales,localeKey)?x.locales[localeKey]:undefined}if(!locale)throw new Error(`Unknown locale: ${localeKey}`);fn(x,locale)});
 const mutateLayers=fn=>mutate((x,locale)=>{locale.layers??={};fn(x,locale)});
 const setLayer=layer=>{
  if(activityRef.current||namedReadOnly)return;
  setWs(old=>({...old,locale:{...old.locale,layers:{...old.locale?.layers,[selected]:clone(layer)}}}));
  setDirty(true);setErrors([]);setStatus(null);
 }, table=layerCatalogTable(layers[selected],catalog,ws?.dbs);
 const renameLayer=displayName=>{const occupied=new Set([...(Object.keys(ws.locale?.layers||{})),...Object.values(ws.locales||{}).flatMap(locale=>Object.keys(locale.layers||{}))]);occupied.delete(selected);const nextKey=uniqueLayerKey(displayName,occupied,selected);if(nextKey===selected)return;mutateWorkspace(next=>{for(const locale of [next.locale,...Object.values(next.locales||{})]){if(!locale?.layers||!Object.hasOwn(locale.layers,selected))continue;locale.layers[nextKey]=locale.layers[selected];delete locale.layers[selected]}});setSelected(nextKey)};
 const validate=async()=>{if(!beginActivity('validating'))return;setErrors([]);setStatus({kind:'pending',message:'Validating workspace…'});try{const x=await api('/api/validate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({workspace:ws})});setErrors([]);setStatus({kind:'success',message:x.message||'Configuration is valid.'})}catch(e){const next=e.details||[{path:'server',message:e.message}];setErrors(next);setStatus({kind:'error',message:'Configuration is not valid.',errors:next})}finally{endActivity('validating')}};
 const save=async()=>{if(!beginActivity('saving'))return;setErrors([]);setStatus(workspaceSaveStatus('restarting'));try{const x=await api('/api/workspace',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({workspace:ws,revision:rev})});if(!confirmedWorkspaceReload(x))throw new ApiError('Workspace save returned without fingerprint-matched XYZ readiness.',{status:502,payload:x});setWs(x.workspace);setRev(x.revision);setDirty(false);setErrors([]);setStatus(workspaceSaveStatus('ready'))}catch(e){const saved=savedWorkspaceFromError(e);if(saved){setWs(saved.workspace);setRev(saved.revision);setDirty(saved.dirty)}const next=e.details||[{path:'server',message:e.message}];setErrors(next);setStatus(workspaceSaveStatus(workspaceSaveFailurePhase(e),next))}finally{endActivity('saving')}};
 const reloadXyz=async()=>{
  if(!beginActivity('reloading'))return;
  setErrors([]);
  setStatus({kind:'pending',message:'Reloading XYZ from the saved workspace…'});
  try{
   const result=await api('/api/xyz/reload',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({confirmed:true})});
   if(!confirmedXyzReload(result))throw new ApiError('Reload returned without confirmed readiness for the saved workspace.',{status:502,payload:result});
   setStatus({kind:'success',message:'XYZ reloaded and is ready for connections with the saved workspace.'});
  }catch(error){
   const next=error.details||[{path:'XYZ',message:error.payload?.operation?.error?.message||error.message}];
   setErrors(next);
   setStatus({kind:'error',message:'XYZ readiness could not be confirmed.',errors:next});
  }finally{endActivity('reloading')}
 };
 const addTable=t=>{if(namedReadOnly)return;const guessed=generatedLayer(t),geom=guessed.geom,id=guessed.id;if(!geom||Number(geom.srid)!==3857||!id)return;const kind=geometryKind({geom:geom.name},t),normal=kind==='point'?{icon:{type:'dot',fillColor:'#176b4d',scale:1}}:kind==='line'?{strokeColor:'#176b4d',strokeOpacity:1,strokeWidth:2}:{fillColor:'#176b4d',fillOpacity:.3,strokeColor:'#0f5138',strokeOpacity:1,strokeWidth:2},name=title(t.table),key=uniqueLayerKey(name,new Set(Object.keys(layers)));mutateLayers((x,l)=>l.layers[key]={name,display:true,format:'mvt',dbs:t.dbs,table:`${t.schema}.${t.table}`,geom:geom.name,srid:String(geom.srid),qID:id.name,_dashboard:{generated:{geom:true,qID:true,geometryInfo:true,pinInfo:true}},infoj:[...standardInfoEntries(geom.name),...t.columns.filter(c=>!c.geometryType).slice(0,8).map(c=>({type:/int/.test(c.type)?'integer':/numeric|double|real/.test(c.type)?'numeric':/bool/.test(c.type)?'boolean':'text',title:title(c.name),field:c.name,inline:true,display:true}))],style:{default:normal,highlight:kind==='point'?{highlightScale:1.4}:{strokeColor:'#e9b949',strokeWidth:3}}});setSelected(key);setSidebarMode('layers');setSidebarOpen(false)};
 if(!ws)return <div className="loading-shell" aria-live="polite" aria-atomic="true">{status?.kind==='error'?<div className="initial-load-error"><strong>{status.message}</strong>{status.errors?.length>0&&<ul>{status.errors.map((error,index)=><li key={index}>{error.path}: {error.message}</li>)}</ul>}<button disabled={busy} onClick={()=>load(true)}>Retry</button></div>:<p>Loading workspace…</p>}</div>;
 const layer=layers[selected],activityText=activity==='loading'?'Refreshing workspace…':activity==='validating'?'Validating…':saving?'Restarting XYZ…':reloading?'Reloading XYZ…':dirty?'Unsaved changes':'Saved';
 return <div className="app-shell">
  {showNavigator&&<a className="skip-link" href="#editor" inert={mobileDrawerOpen}>Skip to workspace editor</a>}
  <header className="app-header" inert={mobileDrawerOpen}>
   <button className="brand-lockup" disabled={busy} onClick={()=>{openWorkspace();setSelected();setSidebarMode('layers')}} aria-label="Open workspace settings">
    <span className="brand-mark" aria-hidden="true">M</span>
    <span><strong>MAPP</strong><small>Platform console</small></span>
   </button>
   <PrimaryNavigation>
    <button className={activeArea==='workspace'&&sidebarMode==='layers'?'active':''} aria-current={activeArea==='workspace'&&sidebarMode==='layers'?'page':undefined} aria-label="Workspace" title="Workspace" disabled={busy} onClick={()=>{openWorkspace();setSelected();setSidebarMode('layers')}}><Layers3 size={17} aria-hidden="true"/><span>Workspace</span></button>
    <button className={activeArea==='workspace'&&sidebarMode==='catalog'?'active':''} aria-current={activeArea==='workspace'&&sidebarMode==='catalog'?'page':undefined} aria-label="Source catalog" title="Source catalog" disabled={busy} onClick={()=>{openWorkspace();setSidebarMode('catalog')}}><Database size={17} aria-hidden="true"/><span>Sources</span></button>
    <button className={activeArea==='derived'?'active':''} aria-current={activeArea==='derived'?'page':undefined} aria-label="Derived layers" title="Derived layers" disabled={busy} onClick={()=>openDerivedLayers?.({})}><Waypoints size={17} aria-hidden="true"/><span>Derived layers</span></button>
    <button className={activeArea==='semantic'?'active':''} aria-current={activeArea==='semantic'?'page':undefined} aria-label="Semantic catalog" title="Semantic catalog" disabled={busy} onClick={openSemantic}><Database size={17} aria-hidden="true"/><span>Semantic catalog</span></button>
    <button className={activeArea==='federation'?'active':''} aria-current={activeArea==='federation'?'page':undefined} aria-label="Federated sources" title="Federated sources" disabled={busy} onClick={openFederation}><Database size={17} aria-hidden="true"/><span>Federated sources</span></button>
    <button className={activeArea==='security'?'active':''} aria-current={activeArea==='security'?'page':undefined} aria-label="Access & audit" title="Access & audit" disabled={busy} onClick={openSecurity}><ShieldCheck size={17} aria-hidden="true"/><span>Access &amp; audit</span></button>
   </PrimaryNavigation>
   <div className="account-actions">
     <div className="reload-actions" role="group" aria-label="Reload controls">
    <button type="button" className="header-reload" aria-label="Reload config" title="Reload saved configuration" disabled={busy} onClick={()=>load()}><RefreshCw size={17} aria-hidden="true"/><span>{activity==='loading'?'Reloading…':'Reload config'}</span></button>
      <button type="button" disabled={busy} className="reload-xyz-button" title="Reload XYZ using the saved workspace. Unsaved editor changes stay in the editor." onClick={reloadXyz}><RefreshCw size={17} aria-hidden="true"/>{reloading?'Reloading XYZ…':'Reload XYZ'}</button>
     </div>
    <span className={`save-state ${dirty?'dirty':'saved'}`}><span aria-hidden="true"></span>{activityText}</span>
    <button disabled={busy} className="icon-button inverse" aria-label="Logout" title="Logout" onClick={onLogout}><LogOut size={18} aria-hidden="true"/></button>
   </div>
  </header>
  <div className="status-region dashboard-status" aria-live="polite" aria-atomic="true" inert={mobileDrawerOpen}>
   {offers.length>0&&<div style={{maxHeight:'38vh',overflowY:'auto'}}>{offers.map(offer=><ReplacementOffer
    key={JSON.stringify([offer.result.name,offer.result.semanticProfile?.assetId,offer.result.semanticProfile?.generation])}
    api={api} offer={offer} workspace={ws} reconcile={reconcileDerivedWorkspace} busy={busy}
    dismiss={()=>dismissOffer(offer)} apply={(current,proposal)=>applyOffer(offer,current,proposal)}/>)}</div>}
   {status&&<div className={`status-bar ${status.kind}`}><div><strong>{status.message}</strong>{status.errors?.length>0&&<ul>{status.errors.map((error,index)=><li key={index}>{error.path}: {error.message}</li>)}</ul>}</div><button aria-label="Dismiss status" onClick={()=>setStatus(null)}><X size={17} aria-hidden="true"/></button></div>}
  </div>
  <main className={`dashboard-main ${sidebarMode==='catalog'?'source-catalog-main':''}`} hidden={activeArea!=='workspace'} aria-busy={busy} inert={busy||activeArea!=='workspace'}>
   {pluginDiscovery.error&&<p role="status" inert={mobileDrawerOpen}>Plugin discovery failed. {pluginDiscovery.data?'Showing the last successful plugin list. ':''}{pluginDiscovery.error} <button disabled={pluginDiscovery.loading} onClick={pluginDiscovery.refresh}>Retry plugin discovery</button></p>}
   {sidebarMode==='catalog'?<SourceCatalog discovery={tableDiscovery} iconDiscovery={iconDiscovery} catalog={catalog} selected={selectedCatalog} onSelect={setSelectedCatalog} search={catSearch} setSearch={setCatSearch} addTable={addTable} namedReadOnly={namedReadOnly} openDerivedLayers={openDerivedLayers}/>:<>
   <div className={`sidebar-scrim ${mobileDrawerOpen?'visible':''}`} aria-hidden="true" onClick={()=>setSidebarOpen(false)}/>
   <aside id="workspace-navigator" ref={sidebarRef} tabIndex={-1} className={`workspace-sidebar ${mobileDrawerOpen?'open':''}`} role={mobileNav?'dialog':undefined} aria-modal={mobileDrawerOpen?'true':undefined} aria-label="Workspace navigator" aria-hidden={mobileNav&&!sidebarOpen?'true':undefined} inert={mobileNav&&!sidebarOpen}>
    <div className="sidebar-context"><span className="eyebrow">Workspace</span><h2>{loc?.name||ws.key}</h2><p>{Object.keys(layers).length} configured layers · {localeKey==='locale'?'Default locale':localeKey}</p>{mobileNav&&<button ref={sidebarCloseRef} type="button" className="icon-button sidebar-close" aria-label="Close workspace navigator" onClick={()=>setSidebarOpen(false)}><X size={18} aria-hidden="true"/></button>}</div>
    <div className="sidebar-panel">
     <button className={`workspace-nav-item ${!selected?'active':''}`} aria-pressed={!selected} onClick={()=>{setSelected();if(mobileDrawerOpen)setSidebarOpen(false)}}><Settings2 size={17} aria-hidden="true"/><span><strong>Workspace settings</strong><small>Extent, view and locale defaults</small></span></button>
     <SearchField label="Filter configured layers" placeholder="Find a configured layer" value={search} onChange={event=>setSearch(event.target.value)}/>
     <LayerNavigation layers={layers} search={search} selected={selected} setSelected={key=>{setSelected(key);if(mobileDrawerOpen)setSidebarOpen(false)}}/>
     {Object.keys(layers).length===0&&<p className="sidebar-empty">No layers yet. Add a spatial table from the source catalog.</p>}
    </div>
   </aside>
   <section id="editor" className="editor-shell" tabIndex={-1} inert={mobileDrawerOpen}>
    <div className="workspace-commandbar">
     <button ref={sidebarTriggerRef} type="button" className="icon-button rail-trigger" aria-label="Workspace navigator" aria-controls="workspace-navigator" aria-expanded={mobileDrawerOpen} title={mobileDrawerOpen?'Close workspace navigator':'Open workspace navigator'} onClick={()=>setSidebarOpen(true)}><PanelLeft size={19} aria-hidden="true"/></button>
     <div className="editor-heading"><span className="eyebrow">{layer?'Layer editor':'Configuration'}</span><h1>{layer?.name||'Workspace settings'}</h1><p>{layer?`${layer.dbs||ws.dbs} · ${layer.table||'non-database layer'}`:'Map extent, locale and workspace defaults'}</p></div>
     <div className="workspace-actions">
      {localeOptions.length>1&&<label className="locale-control"><span>Locale</span><select disabled={busy} value={localeKey} onChange={event=>{setSelectedLocale(event.target.value);setSelected()}}>{localeOptions.map(([key,value])=><option value={key} key={key}>{value?.name||key}</option>)}</select></label>}
      <DerivedLayerHeaderMenu disabled={busy} openDerivedLayers={openDerivedLayers}/>
      <button disabled={busy} className="validate-button" onClick={validate}><CheckCircle2 size={17} aria-hidden="true"/>{activity==='validating'?'Validating…':'Validate'}</button>
      <button disabled={!dirty||busy} className="save-button" onClick={save}><Save size={17} aria-hidden="true"/>{saving?'Restarting XYZ…':'Save & reload XYZ'}</button>
     </div>
    </div>
    <div className="editor-scroll">{layer&&<IconDiscoveryNotice discovery={iconDiscovery}/>}{layer&&<BoundaryReport report={JSON.stringify(boundaryData?.layers?.[selected])===JSON.stringify(layer)?boundaryData?.boundaryReports?.[selected]:null}/>}{namedReadOnly&&<div className="status-bar locale-readonly"><div><strong>Effective named locale — read-only in the dashboard.</strong><p>XYZ composes this view from the default locale and its raw named override. Use config-cli or the API for focused JSON Pointer edits without flattening inheritance.</p></div></div>}{layer?(namedReadOnly?<EffectiveLayer layerKey={selected} layer={layer} table={table}/>:<IconCatalog.Provider value={iconDiscovery}><Layer workspace={ws} localeKey={localeKey} layerKey={selected} layer={layer} table={table} catalog={catalog} databases={databases} icons={icons} plugins={pluginCatalogue} workspaceDb={ws.dbs} setLayer={setLayer} renameLayer={renameLayer} remove={()=>{mutateLayers((x,l)=>delete l.layers[selected]);setSelected()}}/></IconCatalog.Provider>):<Workspace ws={ws} loc={loc} databases={databases} plugins={pluginCatalogue} mutate={mutate} mutateWorkspace={mutateWorkspace} localeReadOnly={namedReadOnly}/>}</div>
   </section>
  </>}
  </main>
  <ReportReplacement.Provider value={result=>receiveReplacement(result,ws)}>{children}</ReportReplacement.Provider>
 </div>
}
function SourceCatalog({discovery,iconDiscovery,catalog,selected,onSelect,search,setSearch,addTable,namedReadOnly,openDerivedLayers}){
 const [database,setDatabase]=useState(''),[sourceKind,setSourceKind]=useState('all');
 const visible=catalog.filter(table=>(!database||table.dbs===database)&&(sourceKind==='all'||(table.schema==='derived_layers')===(sourceKind==='derived'))&&`${table.dbs}.${table.schema}.${table.table}`.toLowerCase().includes(search.toLowerCase()));
 const table=catalog.find(item=>`${item.dbs}.${item.schema}.${item.table}`===selected);
 const {geom,id}=generatedLayer(table);
 const unavailable=namedReadOnly?'Switch to the default locale to add a layer.':!geom?'A geometry column is required. Select a spatial relation.':Number(geom.srid)!==3857?'Adding a vector tile layer requires an EPSG:3857 geometry column. Select a relation with a projected geometry.':!id?'A feature ID column is required. Select a relation with a non-geometry identifier.':'';
 return <section className="source-catalog-page" aria-label="Source catalog">
  <div className="form-head"><div><span className="eyebrow">Data sources</span><h1>Source catalog</h1><p>Find a relation, inspect its columns, then add it to your workspace.</p></div>{discovery.data&&<span>{visible.length} of {catalog.length} tables</span>}</div>
  <div role="status">
   {discovery.loading&&<p>{discovery.data?'Refreshing table catalog…':'Loading table catalog…'}</p>}
   {discovery.error&&<p>Table discovery failed. {discovery.error} {discovery.lastSuccess&&<>Showing last successful table discovery from {discovery.lastSuccess.toLocaleTimeString()}.</>}</p>}
   {discovery.lastSuccess&&!discovery.error&&<p>Last successful table discovery at {discovery.lastSuccess.toLocaleTimeString()}.</p>}
   <button type="button" disabled={discovery.loading} onClick={discovery.refresh}>{discovery.error?'Retry':'Refresh'} table discovery</button>
  </div>
  <IconDiscoveryNotice discovery={iconDiscovery}/>
  <div className="catalog-toolbar">
   <SearchField label="Filter database tables" placeholder="Search database, schema or table" value={search} onChange={event=>setSearch(event.target.value)}/>
   <label><span>Database</span><select value={database} onChange={event=>setDatabase(event.target.value)}><option value="">All databases</option>{[...new Set(catalog.map(table=>table.dbs))].sort().map(name=><option key={name}>{name}</option>)}</select></label>
   <label><span>Relations</span><select value={sourceKind} onChange={event=>setSourceKind(event.target.value)}><option value="all">All relations</option><option value="source">Source relations</option><option value="derived">Derived relations</option></select></label>
  </div>
  <div className="catalog-browser">
   <div className="catalog-list" aria-label="Database tables">{visible.map(item=>{const key=`${item.dbs}.${item.schema}.${item.table}`;return <button aria-pressed={selected===key} className={`catalog-item ${selected===key?'active':''}`} key={key} onClick={()=>onSelect(key)}><strong>{item.schema}.{item.table}</strong><small>{item.dbs} · {item.columns.length} columns · {item.columns.filter(column=>column.geometryType).map(column=>column.geometryType).join(', ')||'No geometry'}</small></button>})}{!visible.length&&discovery.data&&!discovery.error&&<p>{catalog.length?'No relations match these filters.':'No readable spatial relations were found. Check the map reader’s access to the spatial relation, then refresh table discovery.'}</p>}</div>
   <section className="catalog-detail" aria-label="Selected source">{table?<>
    <div className="form-head"><div><span className="eyebrow">{table.dbs}</span><h2>{table.schema}.{table.table}</h2></div><button disabled={!!unavailable} title={unavailable||undefined} onClick={()=>addTable(table)}>Add selected table as layer</button></div>
    {unavailable?<p>{unavailable}</p>:<p>Geometry: <code>{geom.name}</code>. Suggested feature ID: <code>{id.name}</code>. Check that this column identifies one feature.</p>}
    {table.schema==='derived_layers'&&<button onClick={()=>openDerivedLayers?.({name:table.table,action:'edit'})}>Edit derived definition</button>}
    <p className="muted">Column metadata only. Adding a layer creates an unsaved workspace edit.</p>
    <table className="source-columns"><thead><tr><th>Column</th><th>Type</th><th>Geometry / SRID</th></tr></thead><tbody>{table.columns.map(column=><tr key={column.name}><th scope="row">{column.name}</th><td>{column.type}</td><td>{column.geometryType?`${column.geometryType} · EPSG:${column.srid}`:'—'}</td></tr>)}</tbody></table>
   </>:<div className="catalog-empty"><Database size={32}/><h2>Select a source</h2><p>Its columns and available actions will appear here.</p></div>}</section>
  </div>
 </section>;
}
export function BoundaryReport({report}){
 return <section className="layer-section boundary-report" aria-label="Boundary behavior"><h2>Boundary behavior</h2>{report?<>
  <p><strong>Study boundary: {report.studyBoundary.status}.</strong> {report.studyBoundary.reason}</p>
  <p><strong>Feature selection: {report.featureSelection.status}.</strong> {report.featureSelection.description}</p>
  {report.featureSelection.platformScopes.map(item=><details key={item.relation}><summary>{item.relation}: configured map extent, whole intersecting features</summary><pre>{JSON.stringify(item.boundary,null,2)}</pre></details>)}
  <p><strong>Geometry clipping: {report.geometryClipping.status}.</strong> {report.geometryClipping.description}</p>
  <p><strong>Visual mask: {report.visualMask.status}.</strong> {report.visualMask.description}</p>
 </>:<p>Boundary behavior is unknown for this configuration. Save or reload to inspect current metadata. A drawn circle or layer name does not establish filtering or clipping.</p>}</section>;
}
function DerivedLayerHeaderMenu({disabled,openDerivedLayers}){
 const [items,setItems]=useState([]),[loading,setLoading]=useState(false),[error,setError]=useState('');
 const load=async()=>{if(loading)return;setLoading(true);setError('');try{const result=await api('/api/derived-layers');setItems(result.derivedLayers||[])}catch(err){setError(err.message)}finally{setLoading(false)}};
 useEffect(()=>{load()},[]);
 const choose=value=>{if(!value)return;const [action,...parts]=value.split(':');openDerivedLayers({action,name:parts.join(':')||null})};
 return <label className="header-derived-menu" title={error||undefined}><span className="field-label">Derived layers</span><select disabled={disabled||loading} value="" onChange={event=>choose(event.target.value)} aria-label="Create or edit a derived layer"><option value="" disabled>{loading?'Loading…':error?'Unable to load — open manager':'Choose action…'}</option><option value="create:">Create derived layer</option>{items.map(item=><option key={item.name} value={`edit:${item.name}`}>{item.name}</option>)}</select></label>
}
function LayerNavigation({layers,search,selected,setSelected}){const matches=Object.entries(layers).filter(([key,layer])=>`${key} ${layer.name||''} ${layer.group||''}`.toLowerCase().includes(search.toLowerCase())),ungrouped=matches.filter(([,layer])=>!layer.group),groups=new Map();matches.filter(([,layer])=>layer.group).forEach(entry=>{const group=entry[1].group;if(!groups.has(group))groups.set(group,[]);groups.get(group).push(entry)});const buttons=entries=>entries.map(([key,layer])=><button aria-pressed={key===selected} className={key===selected?'active':''} key={key} title={layer.name&&layer.name!==key?`Layer key: ${key}`:undefined} onClick={()=>setSelected(key)}>{layer.name||key}</button>);return <nav className="layer-navigation" aria-label="Configured layers">{buttons(ungrouped)}{[...groups].map(([group,entries])=><LayerFolder group={group} entries={entries} selected={selected} search={search} setSelected={setSelected} key={group}/>)}</nav>}
function LayerFolder({group,entries,selected,search,setSelected}){const containsSelected=entries.some(([key])=>key===selected),[open,setOpen]=useState(true);useEffect(()=>{if(search||containsSelected)setOpen(true)},[search,containsSelected]);return <details className="layer-folder" open={open} onToggle={event=>setOpen(event.currentTarget.open)}><summary><h3>{group}</h3><small>{entries.length}</small></summary><div>{entries.map(([key,layer])=><button aria-pressed={key===selected} className={key===selected?'active':''} key={key} title={layer.name&&layer.name!==key?`Layer key: ${key}`:undefined} onClick={()=>setSelected(key)}>{layer.name||key}</button>)}</div></details>}
function Workspace({ws,loc={},databases,plugins,mutate,mutateWorkspace,localeReadOnly=false}){const w=(key,v)=>mutateWorkspace(x=>x[key]=v),l=(key,v)=>mutate((x,l)=>l[key]=v),nested=(group,key,v)=>mutate((x,l)=>{l[group]??={};l[group][key]=v}),core=new Set(['name','extent','view','ScaleLine','layers']),extras=Object.fromEntries(Object.entries(loc).filter(([key])=>!core.has(key))),setExtras=value=>mutate((x,locale)=>{for(const key of Object.keys(locale))if(!core.has(key))delete locale[key];Object.assign(locale,value)}),replaceLocale=value=>mutate((x,locale)=>{for(const key of Object.keys(locale))if(!Object.hasOwn(value,key))delete locale[key];Object.assign(locale,value)});return <div className="panel"><div className="form-head"><div><h2>Workspace</h2><p>Map defaults shared by configured layers</p></div></div><div className="grid"><Field label="Key" value={ws.key} onChange={v=>w('key',v)}/><Field label="Database" value={ws.dbs} options={databases} onChange={v=>w('dbs',v)}/><Field disabled={localeReadOnly} label="Locale name" value={loc.name||''} onChange={v=>l('name',v)}/><Field disabled={localeReadOnly} label="Scale units" value={loc.ScaleLine||''} options={['metric','imperial']} onChange={v=>l('ScaleLine',v)}/>{[['North','extent','north',-90,90],['East','extent','east',-180,180],['South','extent','south',-90,90],['West','extent','west',-180,180],['Latitude','view','lat',-90,90],['Longitude','view','lng',-180,180],['Zoom','view','z',0,30]].map(([a,b,c,min,max])=><Field disabled={localeReadOnly} key={`${b}.${c}`} label={a} type="number" min={min} max={max} step="any" value={loc?.[b]?.[c]??''} onChange={v=>nested(b,c,v)}/>)}<Check disabled={localeReadOnly} label="Mask outside extent" value={loc.extent?.mask||false} onChange={v=>nested('extent','mask',v)}/></div>{!localeReadOnly&&<PluginControls scope="locale" target={loc} catalogue={plugins} onChange={replaceLocale}/>}<details className="layer-section advanced"><summary><span>Templates and advanced locale JSON</span><small>Optional XYZ configuration — empty until you add it</small></summary><div className="layer-section-body grid"><p className="muted full">Templates live at workspace level; dictionaries and locale plugins belong in Advanced locale JSON. Gazetteer setup belongs to an individual layer. <a href="/advanced-configuration.html" target="_blank" rel="noreferrer">Open the advanced-configuration guide</a>.</p><JsonObjectEditor label="Workspace templates JSON" value={ws.templates||{}} onChange={value=>w('templates',value)} help="Templates keyed by lookup name. Supports inline template text and provider-qualified src references plus XYZ query flags."/><JsonObjectEditor disabled={localeReadOnly} label="Advanced locale JSON" value={extras} onChange={setExtras} help="Locale properties outside name, extent, view, scale and layers. Consult the pinned server schema before adding a capability."/><p className="muted full">The schema accepts audited native v4.23.4 fields, bundled plugins, and compatible source-controlled external plugin manifests. Unsupported properties are rejected with their JSON path.</p></div></details></div>}
function EffectiveLayer({layerKey,layer,table}){return <div className="panel"><div className="form-head"><div><h2>{layer.name||layerKey}</h2><p>Effective XYZ layer composed from default and named locale values</p></div></div><Preview layer={layer} table={table}/><div className="subpanel advanced"><h3>Effective layer JSON</h3><p className="muted">Inspection only. Focused named-locale overrides are edited through config-cli or the configuration API.</p><pre>{JSON.stringify(layer,null,2)}</pre></div></div>}
function LayerSection({title:heading,summary,children,open=false,className='',sectionRef}){return <details ref={sectionRef} className={`layer-section ${className}`} open={open}><summary><span>{heading}</span><small>{summary}</small></summary><div className="layer-section-body">{children}</div></details>}
function PluginControls({scope,target,catalogue,onChange}) {
 const available=(catalogue?.external||[]).filter(plugin=>plugin.available&&plugin.scope?.includes(scope));
 if(!available.length)return null;
 const toggle=(plugin,enabled)=>{const next=clone(target),urls=new Set([plugin.entryUrl,...(plugin.aliases||[])]),sources=(next.plugins||[]).filter(url=>!urls.has(url));if(enabled){sources.push(plugin.entryUrl);next[plugin.configurationKey]??={}}else delete next[plugin.configurationKey];if(sources.length)next.plugins=sources;else delete next.plugins;if(scope==='locale'&&plugin.dispatch?.includes('sync')){let sync=[...(next.syncPlugins||[])];if(enabled&&!sync.includes(plugin.registrationKey))sync.push(plugin.registrationKey);if(!enabled)sync=sync.filter(key=>key!==plugin.registrationKey);if(sync.length)next.syncPlugins=sync;else delete next.syncPlugins}onChange(next)};
 const configure=(plugin,key,value)=>{const configuration={...(target[plugin.configurationKey]||{})};value===''?delete configuration[key]:configuration[key]=value;onChange({...target,[plugin.configurationKey]:configuration})};
 return <LayerSection title="External plugins" summary={`${available.length} trusted deployment plugin(s)`}><div className="layer-sections">{available.map(plugin=>{const enabled=[plugin.entryUrl,...(plugin.aliases||[])].some(url=>(target.plugins||[]).includes(url)),schema=plugin.configurationSchema?.properties||{};return <div className="subpanel" key={plugin.id}><h3>{plugin.name}</h3><p>{plugin.summary}</p><Check label="Enable plugin" value={enabled} onChange={value=>toggle(plugin,value)}/><small>v{plugin.version} · XYZ {plugin.xyzVersion} · {plugin.previewAssertions?.length||0} preview checks</small>{enabled&&<div className="grid">{Object.entries(schema).map(([key,field])=>field.type==='boolean'?<Check key={key} label={key} value={target[plugin.configurationKey]?.[key]??false} onChange={value=>configure(plugin,key,value)}/>:<Field key={key} label={key} help={field.description} type={['number','integer'].includes(field.type)?'number':'text'} min={field.minimum} max={field.maximum} value={target[plugin.configurationKey]?.[key]??''} onChange={value=>configure(plugin,key,value)}/>)}</div>}</div>})}<small>Catalogue {catalogue.fingerprint?.slice(0,12)} · trusted source-controlled JavaScript</small></div></LayerSection>;
}
function Layer({workspace,localeKey,layerKey,layer,table,catalog,databases,icons,plugins,workspaceDb,setLayer,renameLayer,remove}){
 const appearanceRef=useRef(null),styledLayer=['cluster','mvt','geojson','vector','wkt'].includes(layer.format)&&!layer.template;
 const activeDb=layer.dbs||workspaceDb,set=(k,v)=>{const next={...layer};v===''?delete next[k]:next[k]=v;setLayer(next)},available=catalog.filter(t=>t.dbs===activeDb),cols=table?.columns||[],geoms=cols.filter(c=>c.geometryType&&(layer.format!=='mvt'||c.srid===3857)),ids=cols.filter(c=>!c.geometryType),databaseLayer=['cluster','mvt','geojson','vector','wkt'].includes(layer.format)&&!layer.template&&!layer.features&&!layer.tables&&!layer.geoms,tileLayer=layer.format==='tiles',generated=layer._dashboard?.generated||{},clearAuto=(next,key)=>({...next,_dashboard:{...(next._dashboard||{}),generated:{...generated,[key]:false}}});
 const selectTable=v=>{const t=available.find(x=>`${x.schema}.${x.table}`===v),guessed=generatedLayer(t,layer.format),g=guessed.geom,id=guessed.id;setLayer({...layer,table:v,geom:g?.name||'',srid:String(g?.srid||''),qID:id?.name||'',infoj:g?[...standardInfoEntries(g.name),...(layer.infoj||[]).filter(entry=>!['geometry','pin'].includes(entry.type))]:layer.infoj,_dashboard:{...(layer._dashboard||{}),generated:{...generated,geom:true,qID:true,geometryInfo:true,pinInfo:true}}})};
 const selectDb=v=>{const t=catalog.find(x=>x.dbs===v),guessed=generatedLayer(t,layer.format),g=guessed.geom,id=guessed.id;setLayer({...layer,dbs:v,table:t?`${t.schema}.${t.table}`:'',geom:g?.name||'',srid:String(g?.srid||''),qID:id?.name||'',infoj:g?[...standardInfoEntries(g.name),...(layer.infoj||[]).filter(entry=>!['geometry','pin'].includes(entry.type))]:layer.infoj,_dashboard:{...(layer._dashboard||{}),generated:{geom:true,qID:true,geometryInfo:true,pinInfo:true}}})};
 return <div className="panel layer-editor"><div className="form-head"><div><h2>{layer.name||layerKey}</h2><p>{databaseLayer?`${activeDb} · ${layer.table}`:tileLayer?'Tile layer':'Advanced/external XYZ layer'}</p></div><div className="layer-heading-actions">{styledLayer&&<button type="button" onClick={()=>{appearanceRef.current.open=true;appearanceRef.current.scrollIntoView?.({block:'start',behavior:window.matchMedia?.('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})}}>Edit symbols and icons</button>}<button className="danger" onClick={remove}>Remove layer</button></div></div><div className="layer-section-list">
  <LayerSection title="Identity and display" summary="Name, folder, visibility and drawing order" open><div className="grid"><Field label="Display name" help="Human-readable name. On leaving this field, the internal key is regenerated with underscores, no special characters, and a numeric suffix when needed." value={layer.name} onChange={v=>set('name',v)} onBlur={()=>renameLayer(layer.name)}/><Field label="Layer folder" value={layer.group||''} onChange={v=>set('group',v.trim())}/><Field label="Drawing order" type="number" step="any" value={layer.zIndex??''} onChange={v=>set('zIndex',v)}/><Check label="Promote when shown" value={layer.promoteDisplay} onChange={v=>set('promoteDisplay',v)}/><Check label="Visible initially" value={layer.display} onChange={v=>set('display',v)}/></div></LayerSection>
  <LayerSection title="Data source" summary={databaseLayer?'Database relation, geometry and feature ID':tileLayer?'Tile request URL':'Preserved advanced XYZ source'} open><div className="grid"><Field label="Format" value={layer.format} options={['mvt','geojson','wkt','tiles']} onChange={v=>set('format',v)}/>{tileLayer&&<Field label="Tile URI" value={layer.URI} onChange={v=>set('URI',v)}/>} {databaseLayer&&<><Field label="Database" value={activeDb} options={databases} onChange={selectDb}/><Field label="Table" value={layer.table} options={available.map(t=>`${t.schema}.${t.table}`)} onChange={selectTable}/><Field label="Geometry column" generated={!!generated.geom} value={layer.geom} options={geoms.map(c=>c.name)} onChange={v=>{const g=geoms.find(c=>c.name===v);setLayer(clearAuto({...layer,geom:v,srid:String(g.srid),infoj:[...standardInfoEntries(v),...(layer.infoj||[]).filter(entry=>!['geometry','pin'].includes(entry.type))]},'geom'))}}/><Field label="SRID" value={layer.srid} readOnly onChange={()=>{}}/><Field label="ID column" generated={!!generated.qID} value={layer.qID} options={ids.map(c=>c.name)} onChange={v=>setLayer(clearAuto({...layer,qID:v},'qID'))}/></>}{!databaseLayer&&!tileLayer&&<p className="muted full">{layer.tables||layer.geoms?'This layer switches source tables or geometry by zoom level. Appearance controls below edit its symbols without changing those zoom rules.':'This source uses advanced XYZ configuration.'} Source settings remain available in Advanced layer JSON.</p>}</div></LayerSection>
  {styledLayer&&<><LayerSection sectionRef={appearanceRef} title="Appearance and legend" summary="Map symbols, data-driven themes and information preview" open><div className="layer-sections"><Preview layer={layer} table={table}/><Symbology layer={layer} table={table} icons={icons} setLayer={setLayer}/><BasicLegendControls layer={layer} setLayer={setLayer}/></div></LayerSection>
  <LayerSection title="Interaction" summary="Hover, filtering, counts and Styling panel"><div className="layer-sections"><HoverControls layer={layer} columns={ids} setLayer={setLayer}/><StylePanelControls layer={layer} setLayer={setLayer}/></div></LayerSection>
  <LayerSection title="Feature information" summary={`${(layer.infoj||[]).length} configured entries`}><div className="layer-sections"><InfoFields workspace={workspace} localeKey={localeKey} layerKey={layerKey} layer={layer} columns={ids} setLayer={setLayer}/></div></LayerSection></>}
  <PluginControls scope="layer" target={layer} catalogue={plugins} onChange={setLayer}/>
  <LayerSection title="Advanced layer JSON" summary="Audited pinned-XYZ properties" className="advanced"><p className="muted">For schema-advertised properties without dedicated controls. Unsupported keys are rejected on save.</p><textarea aria-label="Advanced layer JSON" value={JSON.stringify(layer,null,2)} onChange={e=>{try{setLayer(JSON.parse(e.target.value))}catch{}}}/></LayerSection>
 </div></div>
}
function InfoFields({workspace,localeKey,layerKey,layer,columns,setLayer}) {
 const [expanded,setExpanded]=useState(null),[tests,setTests]=useState({}),[testing,setTesting]=useState(null);
 const replace=(n,next)=>{const info=clone(layer.infoj||[]);info[n]=next;setLayer({...layer,infoj:info});setTests(old=>({...old,[n]:null}))};
 const update=(n,k,v)=>replace(n,{...(layer.infoj||[])[n],[k]:v});
 const updateTitle=(n,value)=>{const entry=(layer.infoj||[])[n],key=Object.hasOwn(entry,'title')||!Object.hasOwn(entry,'label')?'title':'label';update(n,key,value)};
 const remove=n=>setLayer({...layer,infoj:layer.infoj.filter((_,i)=>i!==n)});
 const alias=()=>{const used=new Set((layer.infoj||[]).map(entry=>entry.field));let key='calculated_value',i=2;while(used.has(key))key=`calculated_value_${i++}`;return key};
 const testExpression=async n=>{setTesting(n);setTests(old=>({...old,[n]:null}));try{const result=await api('/api/expression-test',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({workspace,locale:localeKey,layer:layerKey,index:n})});setTests(old=>({...old,[n]:{kind:'success',...result}}))}catch(error){setTests(old=>({...old,[n]:{kind:'error',message:error.details?.[0]?.message||error.message}}))}finally{setTesting(null)}};
 return <div className="subpanel"><h3>Feature information fields</h3><p className="muted infoj-note">Calculated values expand into a SQL editor where the expression can be tested against a live read-only sample before validation or save.</p>{(layer.infoj||[]).map((e,n)=>{const fixed=['geometry','pin'].includes(e.type),expression=fixed||Object.hasOwn(e,'fieldfx'),source=expression?'Calculated value':'Database column',open=expression&&expanded===n;return <div className={`info-row ${open?'expression-open':''}`} key={n}><Field label="Title" value={e.title??e.label??''} onChange={v=>updateTitle(n,v)}/><Field label="Information type" disabled={fixed} value={e.type||'text'} options={INFO_TYPES} onChange={v=>update(n,'type',v)}/><Field label="Value source" generated={fixed} disabled={fixed} help={fixed?'XYZ requires this system calculated value.':undefined} value={source} options={['Database column','Calculated value']} onChange={value=>{if(value==='Calculated value'){replace(n,{...e,field:alias(),fieldfx:''});setExpanded(n)}else{const next={...e,field:columns[0]?.name||''};delete next.fieldfx;replace(n,next);setTests(old=>({...old,[n]:null}));setExpanded(null)}}}/>{expression?<button type="button" className="expression-toggle" aria-expanded={open} onClick={()=>setExpanded(open?null:n)}>{open?'Hide calculation':'Edit calculation'} <span>{open?'▴':'▾'}</span></button>:<Field label="Database column" value={e.field||''} options={columns.map(c=>c.name)} onChange={v=>update(n,'field',v)}/>}<Check label="Inline" value={!!e.inline} onChange={v=>update(n,'inline',v)}/><Check label="Display" value={e.display!==false} onChange={v=>update(n,'display',v)}/><button className="remove-info" aria-label={`Remove ${e.title||e.label||e.field}`} onClick={()=>remove(n)}>×</button>{open&&<div className="expression-panel"><div className="expression-meta"><Field label="Result key" generated={fixed} value={e.field||''} onChange={v=>update(n,'field',v)}/><Field label="Information type" disabled={fixed} value={e.type||'text'} options={INFO_TYPES} onChange={v=>update(n,'type',v)}/></div><label className="expression-editor"><InfoLabel label="SQL expression" generated={fixed}/><textarea rows="5" spellCheck="false" value={e.fieldfx||''} onChange={event=>update(n,'fieldfx',event.target.value)} placeholder="e.g. concat(stop_name, ' — ', stop_id)::text"/></label><div className="expression-actions"><button type="button" className="test-expression" disabled={testing===n||!e.fieldfx?.trim()} onClick={()=>testExpression(n)}>{testing===n?'Testing…':'Test expression'}</button><span className="muted">Runs one read-only sample query with a 5 second timeout.</span></div>{tests[n]&&<div className={`expression-result ${tests[n].kind}`}><strong>{tests[n].kind==='success'?'Valid expression':'Expression failed'}</strong><span>{tests[n].message}</span>{tests[n].kind==='success'&&<><code>PostgreSQL: {tests[n].postgresType}</code><pre>{tests[n].sample===null?'No non-null sample':JSON.stringify(tests[n].sample,null,2)}</pre></>}</div>}</div>}</div>})}<button className="icon" onClick={()=>setLayer({...layer,infoj:[...(layer.infoj||[]),{type:'text',title:'Field',field:columns[0]?.name||'',inline:true,display:true}]})}>+ field</button></div>
}
function Login({onLogin}){
 const [password,setPassword]=useState(''),[error,setError]=useState(''),[submitting,setSubmitting]=useState(false);
 const passwordRef=useRef(null);
 const submit=async e=>{
  e.preventDefault();
  if(submitting)return;
  if(!password){setError('Administrator password is required.');passwordRef.current?.focus();return}
  setSubmitting(true);setError('');
  try{
   const result=await api('/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password})});
   csrfToken=result.csrfToken;sessionStorage.setItem('mapp-csrf',csrfToken);onLogin();
  }catch(err){
   setError(err.message);
   passwordRef.current?.focus();
  }finally{setSubmitting(false)}
 };
 return <main className="login-shell"><form className="panel login-panel" method="post" action="/api/auth/login" onSubmit={submit}><span className="brand-mark" aria-hidden="true">M</span><span className="eyebrow">MAPP Platform</span><h1>Administration console</h1><p>Sign in to manage the workspace, data lifecycles, and agent access.</p><label htmlFor="login-password"><span>Administrator password</span><input ref={passwordRef} id="login-password" name="password" autoFocus autoComplete="current-password" type="password" required aria-invalid={error?'true':undefined} aria-describedby={error?'login-password-error':undefined} value={password} onChange={e=>{setPassword(e.target.value);if(error)setError('')}}/></label>{error&&<div id="login-password-error" className="expression-result error" role="alert">{error}</div>}<button type="submit" disabled={submitting}>{submitting?'Signing in…':'Sign in'}</button></form></main>;
}
const DERIVED_ERROR_DEFAULTS={
 'derived_layer.query_invalid':{
  message:'The derived-layer query is not valid SQL.',
  action:'Correct the reported SQL problem, then submit the query again.',
 },
 'derived_layer.invalid_query':{
  message:'The derived-layer query is not valid SQL.',
  action:'Correct the reported SQL problem, then submit the query again.',
 },
 'derived_layer.query_not_allowed':{
  message:'The derived-layer query uses SQL that is outside the allowed read-only boundary.',
  action:'Use only schema-qualified source relations and approved PostgreSQL, PostGIS, and H3 operations.',
 },
 'derived_layer.query_too_expensive':{
  message:'The derived-layer query exceeds the compute safety limit.',
  action:'Reduce the reported intermediate work before submitting the query again.',
 },
 'derived_layer.background_failed':{
  message:'The background derived-layer operation failed before it completed.',
  action:'Review the technical details and operation status before deciding whether to retry.',
 },
 'derived_layer.operation_failed':{
  message:'The derived-layer operation ended without a confirmed result.',
  action:'Inspect the authoritative derived-layer catalog before retrying; the requested change may or may not have completed.',
 },
};
const derivedErrorPrimary=(err,payload={})=>{
 let message=payload.userMessage||DERIVED_ERROR_DEFAULTS[payload.code]?.message||payload.error||err.message||'The derived-layer operation failed.';
 const reasonSummary=(Array.isArray(payload.reasons)?payload.reasons:[]).map(reason=>typeof reason==='string'?reason:reason?.userMessage||reason?.message||reason?.detail).filter(Boolean).join('; ');
 for(const suffix of [payload.safeState,reasonSummary])if(typeof suffix==='string'&&suffix&&message.endsWith(suffix))message=message.slice(0,-suffix.length).trim();
 return message;
};
const derivedReason=reason=>{
 if(typeof reason==='string')return{message:reason};
 if(!reason||typeof reason!=='object')return null;
 const message=reason.userMessage||reason.message||reason.detail||reason.code;
 return message?{message:String(message),action:reason.suggestedAction}:null;
};
const derivedSafeState=(payload,operation)=>{
 if(payload.indeterminate===true||payload.stateUnchanged===false)return'';
 if(typeof payload.safeState==='string'&&payload.safeState.trim())return payload.safeState;
 if(payload.stateUnchanged!==true&&payload.blocked!==true)return'';
 return {
  create:'No derived layer was created by this request.',
  replace:'The existing derived layer remains active and unchanged.',
  convert:'The existing derived layer remains active in its original form.',
  refresh:'The existing materialized data remains active and unchanged.',
  drop:'Nothing was deleted.',
  delete:'Nothing was deleted.',
 }[operation]||'No database change was made.';
};
const derivedSuggestedAction=(payload,operation)=>{
 if(payload.code==='derived_layer.materialization_too_large'){
  if(operation==='refresh')return'Convert this materialized layer to an ordinary view, or reduce its output before refreshing again.';
  if(operation==='replace')return'Switch this definition to an ordinary view and save it again, or reduce its output.';
  if(operation==='convert')return'Keep this layer as an ordinary view, or reduce its output before converting it to a materialized view.';
 }
 return payload.suggestedAction||DERIVED_ERROR_DEFAULTS[payload.code]?.action||'';
};
function DerivedLayerErrorMessage({err,operation}){
 const payload=err.payload||{},effectiveOperation=operation||payload.operation;
 const reasons=(Array.isArray(payload.reasons)?payload.reasons:[]).map(derivedReason).filter(Boolean);
 const action=derivedSuggestedAction(payload,effectiveOperation),safeState=derivedSafeState(payload,effectiveOperation);
 const requestId=payload.requestId||payload.meta?.requestId,operationId=payload.operation?.id||payload.meta?.operationId;
 const technicalDetail=payload.technicalDetail||(payload.code==='derived_layer.background_failed'?(payload.message||payload.error):'');
 const probe=payload.probe||payload.queryPlanProbe||payload.materializationProbe;
 const consumers=Array.isArray(payload.consumerLabels)?payload.consumerLabels:[];
 const missingSources=Array.isArray(payload.missingSources)?payload.missingSources:[],extraSources=Array.isArray(payload.extraSources)?payload.extraSources:[];
 const hasDetails=payload.code||payload.category||requestId||operationId||probe||technicalDetail||payload.probeStage||payload.rolledBack!==undefined||payload.indeterminate===true||payload.declaredSources||payload.resolvedSources;
 return <div className="derived-error" role="alert"><strong>{derivedErrorPrimary(err,payload)}</strong>{reasons.length>0&&<div className="derived-error-section"><span>What went wrong</span><ul>{reasons.map((reason,index)=><li key={`${reason.message}-${index}`}>{reason.message}{reason.action&&<small>{reason.action}</small>}</li>)}</ul></div>}{missingSources.length>0&&<div className="derived-error-section"><span>Add to Source relations</span><p>{missingSources.join(', ')}</p></div>}{extraSources.length>0&&<div className="derived-error-section"><span>Remove from Source relations</span><p>{extraSources.join(', ')}</p></div>}{consumers.length>0&&<div className="derived-error-section"><span>Affected map layers</span><p>{consumers.join(', ')}</p></div>}{action&&<div className="derived-error-section"><span>How to fix it</span><p>{action}</p></div>}{safeState&&<p className="derived-error-state"><strong>Database state:</strong> {safeState}</p>}{hasDetails&&<details className="derived-error-details"><summary>Technical details</summary><dl>{payload.code&&<><dt>Error code</dt><dd><code>{payload.code}</code></dd></>}{payload.category&&<><dt>Category</dt><dd>{payload.category}</dd></>}{payload.indeterminate===true&&<><dt>Result status</dt><dd>Indeterminate</dd></>}{payload.probeStage&&<><dt>Probe stage</dt><dd>{payload.probeStage}</dd></>}{payload.rolledBack!==undefined&&<><dt>Rolled back</dt><dd>{payload.rolledBack?'Yes':'No'}</dd></>}{Array.isArray(payload.declaredSources)&&<><dt>Declared sources</dt><dd>{payload.declaredSources.join(', ')||'None'}</dd></>}{Array.isArray(payload.resolvedSources)&&<><dt>Resolved sources</dt><dd>{payload.resolvedSources.join(', ')||'None'}</dd></>}{requestId&&<><dt>Request ID</dt><dd><code>{requestId}</code></dd></>}{operationId&&<><dt>Operation ID</dt><dd><code>{operationId}</code></dd></>}</dl>{probe&&<><span>Probe</span><pre>{JSON.stringify(probe,null,2)}</pre></>}{technicalDetail&&<><span>Diagnostic detail</span><pre>{typeof technicalDetail==='string'?technicalDetail:JSON.stringify(technicalDetail,null,2)}</pre></>}</details>}</div>;
}
function derivedLayerError(err,operation){return <DerivedLayerErrorMessage err={err} operation={operation}/>}
function derivedSpatialScopeRequest(current={}){
 const locale=current.spatialScope?.locale;
 return {type:'workspace-map-extent',...(typeof locale==='string'&&locale?{locale}:{})};
}
function formattedDataSize(bytes){
 if(!Number.isFinite(bytes)||bytes<0)return '';
 const units=['B','KiB','MiB','GiB','TiB'];
 let value=bytes,index=0;
 while(value>=1024&&index<units.length-1){value/=1024;index+=1}
 return `${value.toFixed(value>=10||index===0?0:1)} ${units[index]}`;
}
function materializationEstimate(result){
 const probe=result?.materializationProbe;
 const estimated=formattedDataSize(probe?.estimatedBytes),actual=formattedDataSize(probe?.actualBytes);
 if(!estimated&&!actual)return '';
 const limit=formattedDataSize(probe?.maxEstimatedBytes);
 return [estimated&&`Planner-estimated materialized size: ${estimated}${limit?` (limit ${limit})`:''}.`,actual&&`Actual stored materialized size: ${actual}${limit?` (limit ${limit})`:''}.`].filter(Boolean).join(' ');
}
function queryPlanEstimate(result){
 const probe=result?.queryPlanProbe;
 if(!probe||typeof probe!=='object')return '';
 const parts=[];
 if(Number.isFinite(probe.estimatedFinalRows))parts.push(`${Math.round(probe.estimatedFinalRows).toLocaleString('en-US')} output rows`);
 if(Number.isFinite(probe.maxIntermediateRows))parts.push(`largest intermediate ${Math.round(probe.maxIntermediateRows).toLocaleString('en-US')} rows`);
 const bytes=formattedDataSize(probe.maxIntermediateBytes);
 if(bytes)parts.push(`${bytes} intermediate data`);
 if(!parts.length&&Number.isFinite(probe.estimatedTotalCost))parts.push(`cost ${Math.round(probe.estimatedTotalCost).toLocaleString('en-US')}`);
 return parts.length?`Planner-estimated query: ${parts.join(' · ')}.`:'';
}
function DerivedDraftStatus({draft}){
 if(!draft)return <small className="draft-state">Permanent relation</small>;
 if(draft.state==='adopted')return <small className="draft-state">Adopted · kept permanently</small>;
 if(draft.state!=='active')return null;
 return <small className="draft-state">Disposable draft · expires {draft.expiresAt ? new Date(draft.expiresAt).toLocaleString() : 'unknown'}{draft.lastCleanupReason&&<span> · Last check: {draft.lastCleanupReason.replaceAll('-',' ')}</span>}</small>;
}
function DraftCleanupStatus({status,error}){
 return <details className="draft-cleanup-status"><summary>Automatic draft cleanup{status?.cleanup?.workerRunning===true?' · running':status?.cleanup?.workerRunning===false?' · not running':''}</summary>
  <p>Unused disposable drafts are checked every {status?.cleanupIntervalSeconds||60} seconds and removed after expiry or rejection of their owning proposal. Published and permanent relations are retained.</p>
  <p className="muted">Live references, other pending proposals, active previews and database dependencies block deletion. Unverifiable state is retained for review.</p>
  {status?.cleanup?.lastCompletedAt&&<p>Last completed check: {new Date(status.cleanup.lastCompletedAt).toLocaleString()}</p>}
  {(error||status?.cleanup?.lastError)&&<p role="status">Cleanup status needs attention: {error||status.cleanup.lastError}. Relations are retained when checks cannot be completed.</p>}
  {status?.possiblyTruncated&&<p className="muted">Showing up to {status.limit} lifecycle records; the watcher continues in bounded batches.</p>}
 </details>;
}
function derivedLayerSuccess(result){
 const message=result?.userMessage
  ? `${result.userMessage}${result.suggestedAction?` ${result.suggestedAction}`:''}`
  : `derived_layers.${result.name} completed and passed its output checks.`;
 const estimates=[queryPlanEstimate(result),materializationEstimate(result)].filter(Boolean);
 return `${message}${estimates.length?` ${estimates.join(' ')}`:''}`;
}
export function derivedLayerFormDefinition(current){
 return {
  name:current.name,
  kind:current.kind,
  sources:current.sources.join(', '),
  idColumn:current.idColumn,
  geometryColumn:current.geometryColumn,
  description:current.description||'',
  query:current.query,
  spatialScope:derivedSpatialScopeRequest(current),
 };
}
function KnownConsumers({dependents}){
 return <div><h4>Known consumers</h4>
  <p>Coverage is partial. The platform checks configured workspace table and zoom references and declared managed sources. Other readers may exist.</p>
  {[['workspaceLayers','Workspace layers'],['derivedLayers','Derived layers']].map(([key,label])=><div key={key}><strong>{label}</strong>{dependents[key]?.length?<ul>{dependents[key].map(name=><li key={name}>{name}</li>)}</ul>:<p>None reported in this read.</p>}</div>)}
 </div>;
}
export function ReplacementReview({review,busy,cancel,confirm}){
 const {current,proposed,dependents}=review;
 const panel=useRef(null);
 const reviewId=useId();
 const previousSqlId=`${reviewId}-previous-sql`,proposedSqlId=`${reviewId}-proposed-sql`;
 useEffect(()=>{panel.current?.focus()},[review]);
 const sqlStyle={whiteSpace:'pre-wrap',overflowWrap:'anywhere',maxHeight:'18rem',overflow:'auto'};
 return <section aria-label="Review derived replacement" className="subpanel replacement-review" tabIndex={-1} ref={panel}>
  <h3>Replace derived_layers.{current.name} in place?</h3>
  <p>Published maps can return different values or fail on their next database read as soon as this replacement commits, before any workspace save or reload. PostgreSQL can block the swap when a database object depends on the relation.</p>
  <KnownConsumers dependents={dependents}/>
  <p>Kind: {current.kind} → {proposed.kind}</p>
  <dl>{[['Feature ID','idColumn'],['Geometry','geometryColumn'],['Source relations','sources'],['Description','description']].map(([label,key])=>{
   const show=value=>Array.isArray(value)?value.join(', '):value||'None';
   return <React.Fragment key={key}><dt>{label}</dt><dd>{show(current[key])} → {show(proposed[key])}</dd></React.Fragment>;
  })}<dt>Map extent locale</dt><dd>{current.spatialScope?`${current.spatialScope.locale||'Default locale'} ${JSON.stringify(current.spatialScope.envelopes||[])}`:'No stored map extent'} → {proposed.spatialScope?.locale||'Default locale'}. The server resolves its current extent at replacement.</dd></dl>
  <h4 id={previousSqlId}>Previous SQL</h4><pre role="region" aria-labelledby={previousSqlId} tabIndex={0} style={sqlStyle}><code>{current.query}</code></pre>
  <h4 id={proposedSqlId}>Proposed SQL</h4><pre role="region" aria-labelledby={proposedSqlId} tabIndex={0} style={sqlStyle}><code>{proposed.query}</code></pre>
  <button type="button" disabled={busy} onClick={cancel}>Back to definition</button>
  <button type="button" disabled={busy} onClick={confirm}>Confirm in-place replacement</button>
 </section>;
}
function readDerivedDefinition(name){
 const query=name==='drafts'||name==='capabilities'?'?definition=true':'';
 return api(`/api/derived-layers/${encodeURIComponent(name)}${query}`);
}
async function knownConsumers(name){
 const {dependencies}=await api('/api/dependencies');
 if(!Array.isArray(dependencies))throw new Error('Consumer information is unavailable. Retry the review.');
 const matching=dependencies.filter(row=>row.relation===`derived_layers.${name}`);
 return Object.fromEntries(['workspaceLayers','derivedLayers'].map(key=>[key,[...new Set(matching.flatMap(row=>row[key]))].sort()]));
}
export function DerivedLayers({close,active=true,initialName=null,initialAction='create',initialRequestKey=0,onChanged}){
 const reportReplacement=React.useContext(ReportReplacement);
 const blank={name:'',kind:'view',sources:'',idColumn:'',geometryColumn:'',description:'',query:'',spatialScope:{type:'workspace-map-extent'}};
 const [items,setItems]=useState([]),[capabilities,setCapabilities]=useState(null),[definition,setDefinition]=useState(blank),[editing,setEditing]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [draftStatus,setDraftStatus]=useState(null),[draftError,setDraftError]=useState(''),[derivedSearch,setDerivedSearch]=useState('');
 const [review,setReview]=useState(null);
 useEffect(()=>{if(!active)return;let mounted=true;const refresh=async()=>{try{const data=await api('/api/derived-layers/drafts');if(mounted){setDraftStatus(data);setDraftError('')}}catch(error){if(mounted)setDraftError(error.message)}};refresh();const timer=setInterval(refresh,60000);return()=>{mounted=false;clearInterval(timer)}},[active]);
 const load=async()=>{setError('');try{const [list,caps]=await Promise.all([api('/api/derived-layers'),api('/api/derived-layers/capabilities')]);setItems(list.derivedLayers||[]);setCapabilities(caps)}catch(err){setError(err.message)}};
 useEffect(()=>{if(active)load()},[active]);
 const offerView=async(err,{operation='create',item}={})=>{
  const payload=err.payload||{};
  if(payload.code!=='derived_layer.materialization_too_large'||payload.recommendedKind!=='view')return;
  const question=operation==='refresh'
   ? `Load derived_layers.${item.name} as an ordinary-view draft? The existing materialized layer will not change until you explicitly save the draft.`
   : 'Switch this form to an ordinary view?';
  if(!window.confirm(`${derivedErrorPrimary(err,payload)}\n\n${question}`))return;
  if(operation!=='refresh'){
   setDefinition(current=>({...current,kind:'view'}));
   return;
  }
  try{
   const current=(await readDerivedDefinition(item.name)).derivedLayer;
   setEditing(current.name);
   setDefinition({...derivedLayerFormDefinition(current),kind:'view'});
   setNotice(`Loaded derived_layers.${current.name} as an ordinary-view draft. Review it and select Save derived layer to convert it; the existing materialized layer is unchanged.`);
  }catch{
   setNotice(`The refresh was blocked and derived_layers.${item.name} is unchanged, but its conversion draft could not be loaded. Open Edit definition and choose view to review the conversion manually.`);
  }
 };
 const submit=async(payload,replacing)=>{
  setBusy(true);setReview(null);setError('');setNotice('Submitting the database operation…');
  try{
   const path=replacing?`/api/derived-layers/${payload.name}/replace`:'/api/derived-layers';
   const submitted=await api(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...payload,...(replacing?{confirmed:true}:{}),background:true})});
   const result=(await waitForOperation(submitted)).derivedLayer;
   setNotice(derivedLayerSuccess(result));
   window.dispatchEvent(new Event('mapp-discovery-changed'));
   if(replacing){setDefinition(derivedLayerFormDefinition(result));setEditing(result.name);(onChanged||reportReplacement)(result)}
   else{setDefinition(blank);setEditing(null)}
   await load();
  }catch(err){
   const operation=replacing?'replace':'create';
   setNotice('');setError(derivedLayerError(err,operation));await offerView(err,{operation});
  }finally{setBusy(false)}
 };
 const reviewReplacement=async(name,form)=>{
  setBusy(true);setReview(null);setNotice('');setError('');
  try{
   const [{derivedLayer:current},dependents]=await Promise.all([readDerivedDefinition(name),knownConsumers(name)]);
   if(current?.name!==name||typeof current.query!=='string'||!current.query.trim())throw new Error('The previous definition could not be read. Retry the review.');
   const proposedForm=form||{...derivedLayerFormDefinition(current),kind:current.kind==='materialized'?'view':'materialized'};
   const proposed={...proposedForm,sources:proposedForm.sources.split(',').map(value=>value.trim()).filter(Boolean)};
   setEditing(name);setDefinition(proposedForm);setReview({current,proposed,dependents});
  }catch(err){setError(`Unable to review replacement. ${err.message}`)}finally{setBusy(false)}
 };
 const save=event=>{
  event.preventDefault();
  if(busy||review)return;
  if(editing){reviewReplacement(editing,definition);return}
  submit({...definition,sources:definition.sources.split(',').map(value=>value.trim()).filter(Boolean)},false);
 };
 const edit=async item=>{setReview(null);setBusy(true);setError('');setNotice('');try{const current=(await readDerivedDefinition(item.name)).derivedLayer;setEditing(item.name);setDefinition(derivedLayerFormDefinition(current))}catch(err){setError(err.message)}finally{setBusy(false)}};
 const action=async(item,name)=>{if(!window.confirm(`${title(name)} derived_layers.${item.name}?`))return;setBusy(true);setError('');setNotice('');try{const submitted=await api(`/api/derived-layers/${item.name}/${name}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({confirmed:true,...(name==='refresh'?{background:true}:{})})}),response=await waitForOperation(submitted);if(name==='refresh')setNotice(derivedLayerSuccess(response.derivedLayer));if(name==='drop'){setEditing(null);setDefinition(blank)}window.dispatchEvent(new Event('mapp-discovery-changed'));await load()}catch(err){setError(derivedLayerError(err,name));await offerView(err,{operation:name,item})}finally{setBusy(false)}};

 const chooseAction=(item,value)=>{if(value==='edit')edit(item);else if(value==='refresh')action(item,'refresh');else if(value==='convert')reviewReplacement(item.name);else if(value==='delete')action(item,'drop')};
 useEffect(()=>{if(!initialName)return;if(initialAction==='delete')action({name:initialName},'drop');else edit({name:initialName})},[initialName,initialAction,initialRequestKey]);
 useEffect(()=>{if(!editing)return;const actions=document.querySelector('.derived-layer-form .form-head');if(!actions)return;const button=document.createElement('button');button.type='button';button.className='danger derived-edit-delete';button.textContent='Delete derived layer';button.disabled=busy;button.addEventListener('click',()=>action({name:editing},'drop'));actions.append(button);return()=>button.remove()},[editing,busy]);
 return <div className="management-page"><section className="panel security-panel derived-layer-panel" aria-label="Derived layers"><div className="form-head"><div><h2>Derived layers</h2><p>Managed read-only views in <code>derived_layers</code>. Add the resulting relation to the workspace separately.</p></div><button onClick={close}>Close</button></div>{capabilities&&<p className="muted">PostGIS {capabilities.extensions?.postgis||'unavailable'} · H3 {capabilities.h3Available?(capabilities.extensions?.h3||'available'):'unavailable'} · ordinary views update dynamically; materialized views refresh only on request.</p>}{error&&<div className="expression-result error" role={typeof error==='string'?'alert':undefined}>{error}</div>}{notice&&<div className="expression-result" role="status">{notice}</div>}{review&&<ReplacementReview review={review} busy={busy} cancel={()=>setReview(null)} confirm={()=>submit(review.proposed,true)}/>}<DraftCleanupStatus status={draftStatus} error={draftError}/><div className="derived-browser"><div className="derived-layer-list"><SearchField label="Find derived relation" placeholder="Find a derived relation" value={derivedSearch} onChange={event=>setDerivedSearch(event.target.value)}/>{items.filter(item=>item.name.toLowerCase().includes(derivedSearch.toLowerCase())).map(item=><div className="token-row" key={item.name}><span><strong>derived_layers.{item.name}</strong><small>{item.kind} · {item.sources.join(', ')}{item.refreshedAt?` · refreshed ${item.refreshedAt}`:''}</small><DerivedDraftStatus draft={draftStatus?.drafts?.find(draft=>draft.assetId===item.semanticProfile?.assetId&&draft.generation===item.semanticProfile?.generation)||item.draft}/></span><label className="derived-action-select"><span>Edit or delete</span><select disabled={busy||!!review} value="" aria-label={`Edit or delete derived_layers.${item.name}`} onChange={event=>chooseAction(item,event.target.value)}><option value="" disabled>Choose action…</option><option value="edit">Edit definition</option>{item.kind==='materialized'&&<option value="refresh">Refresh data</option>}<option value="convert">Convert to {item.kind==='materialized'?'view':'materialized'}</option><option value="delete">Delete derived layer</option></select></label></div>)}</div><form className="derived-layer-form" onSubmit={save}><fieldset disabled={busy||!!review} style={{display:'contents'}}><div className="form-head"><h3>{editing?`Edit derived_layers.${editing}`:'Create derived relation'}</h3>{editing&&<button type="button" onClick={()=>{setEditing(null);setDefinition(blank);setError('')}}>Cancel edit</button>}</div><div className="grid"><Field label="Name" disabled={!!editing} value={definition.name} onChange={value=>setDefinition({...definition,name:value})}/><Field label="Kind" value={definition.kind} options={['view','materialized']} onChange={value=>setDefinition({...definition,kind:value})}/><Field label="ID column" value={definition.idColumn} onChange={value=>setDefinition({...definition,idColumn:value})}/><Field label="Geometry column" value={definition.geometryColumn} onChange={value=>setDefinition({...definition,geometryColumn:value})}/><label className="full"><InfoLabel label="Source relations"/><input value={definition.sources} onChange={event=>setDefinition({...definition,sources:event.target.value})} placeholder="leeds.definitive_paths, reference.h3_cells"/></label><label className="full"><span className="field-label">Description</span><input value={definition.description} onChange={event=>setDefinition({...definition,description:event.target.value})}/></label><label className="full expression-editor"><span className="field-label">One read-only SELECT</span><textarea rows="12" spellCheck="false" value={definition.query} onChange={event=>setDefinition({...definition,query:event.target.value})} placeholder="SELECT … FROM schema.table_a JOIN schema.table_b ON …"/></label></div><p className="muted">The server retains final output intersecting the workspace map area at one zoom level out (z−1). Aggregates and window calculations still use the complete query input unless your SQL intentionally limits its source rows.</p><p className="muted">Every source must be schema-qualified and declared above. {editing&&'Save derived layer opens a review of the current SQL, proposed SQL and known consumers before confirmation.'}</p><button disabled={busy}>{busy?'Please wait…':editing?'Save derived layer':'Create derived relation'}</button></fieldset></form></div></section></div>
}
export const TOKEN_SCOPE_OPTIONS=[
 {id:'inspect',group:'Workspace',label:'Inspect workspace',help:'Read workspace, catalog, and derived-layer configuration.'},
 {id:'propose',group:'Workspace',label:'Propose workspace changes',help:'Check and create revision-bound workspace proposals.'},
 {id:'visual',group:'Workspace',label:'Run visual evidence',help:'Create proposal previews, screenshots, and visual tests.'},
 {id:'apply',group:'Workspace',label:'Apply workspace proposals',help:'Apply an explicitly reviewed workspace proposal.'},
 {id:'reload',group:'Workspace',label:'Reload XYZ',help:'Request and inspect an XYZ reload.'},
 {id:'derive',group:'Workspace',label:'Read derived layers',help:'Read managed derived relations and aggregate over them. Does not create or change one.'},
 {id:'derive:manage',group:'Workspace',label:'Manage derived layers',help:'Create, replace, refresh, and drop managed derived relations. Acts on the database directly, with no proposal to review first.'},
 {id:'semantic:inspect',group:'Semantic',label:'Inspect semantic catalog',help:'Read profiles, generated facts, curated meaning, history, and proposal evidence.'},
 {id:'semantic:source',group:'Semantic',label:'Sync semantic sources',help:'Discover and synchronize allowlisted PostgreSQL relation metadata without reading row values.'},
 {id:'semantic:generate',group:'Semantic',label:'Generate semantic drafts',help:'Send semantic metadata to Gemini and receive review-only proposal operations.'},
 {id:'semantic:data',group:'Semantic',label:'Send generation data context',help:'Opt in to bounded sample rows or data-derived statistics when generating with Gemini.'},
 {id:'semantic:propose',group:'Semantic',label:'Propose semantic changes',help:'Check, create, and decline curated semantic proposals.'},
 {id:'semantic:apply',group:'Semantic',label:'Apply semantic proposals',help:'Apply an explicitly reviewed curated semantic proposal.'},
 {id:'semantic:admin',group:'Semantic',label:'Administer semantic delivery',help:'Inspect delivery failures and explicitly retry retained events.'},
 {id:'federation:observe',group:'Federation',label:'Inspect federated sources',help:'Read the source registry, the defined group labels, each alias status, and the accepted evidence behind it.'},
 {id:'federation:register',group:'Federation',label:'Register and label federated sources',help:'Record intent to attach a source, and manage the group labels sources carry. Opens no connection and exposes nothing.'},
 {id:'federation:provision',group:'Federation',label:'Expose and retire federated sources',help:'Probe a source live, expose its allowed relations to the map reader, and withdraw them again. The only scope that can serve a third-party database.'},
];
export const TOKEN_ACCESS_PRESETS=[
 {id:'semantic-reader',label:'Semantic reader',scopes:['semantic:inspect'],help:'Read-only semantic catalog access.'},
 {id:'semantic-proposer',label:'Semantic proposal author',scopes:['semantic:inspect','semantic:propose'],help:'Read and propose curated meaning; cannot apply it.'},
 {id:'semantic-ai-author',label:'AI semantic author',scopes:['semantic:inspect','semantic:source','semantic:generate','semantic:data','semantic:propose'],help:'Sync allowlisted sources, optionally send bounded generation context, review Gemini drafts, and create proposals; cannot apply them.'},
 {id:'semantic-curator',label:'Semantic curator',scopes:['semantic:inspect','semantic:propose','semantic:apply'],help:'Read, propose, review, and apply curated meaning.'},
 {id:'semantic-operator',label:'Semantic delivery operator',scopes:['semantic:inspect','semantic:admin'],help:'Read profiles, diagnose delivery blockers, and retry retained events.'},
 {id:'semantic-administrator',label:'Semantic administrator',scopes:['semantic:inspect','semantic:source','semantic:generate','semantic:data','semantic:propose','semantic:apply','semantic:admin'],help:'All semantic source, catalog, generation, bounded data-context, curation, and delivery administration capabilities.'},
 {id:'federation-observer',label:'Federation observer',scopes:['federation:observe'],help:'Read the federated source registry and its evidence. Cannot register or expose anything.'},
 {id:'federation-operator',label:'Federation operator',scopes:['federation:observe','federation:register','federation:provision'],help:'Run the whole source lifecycle from the CLI: register, observe, provision, retire. Includes the only scope that can serve a third-party database.'},
 {id:'full',label:'Full platform operator',scopes:['full'],help:'Every bearer-token workspace, semantic and federation capability, including federation:provision, which can expose a third-party database through the platform. Credential, device-approval, and audit administration remains dashboard-session-only.'},
];
//: What an agent client may ask for. Deliberately not the CLI token scopes:
//: those are bearer-token capabilities, these are what an operator consents to
//: on the MCP authorization screen, and `full` and `admin` are never among them.
export const MCP_SCOPE_OPTIONS=[
 {id:'mcp:connect',label:'Connect',help:'Open an authorized MCP session. Advertised in protected-resource metadata as a discovery scope.'},
 {id:'inspect',label:'List tools',help:'Required for a tool to appear in tools/list at all. Without it an agent connects and sees nothing.'},
 {id:'derive',label:'Read derived layers',help:'Needed by layer_values to aggregate over a managed derived relation.'},
 {id:'semantic:inspect',label:'Read semantic catalog',help:'Needed by the semantic tools, and by layer_values to resolve the field it aggregates over.'},
 {id:'federation:observe',label:'Read federated sources',help:'Needed by federation_list, federation_show and federation_groups. Reveals which third-party databases this instance reads; it cannot expose or withdraw one, which is federation:provision.'},
 {id:'propose',label:'Agent may propose workspace changes',help:'Needed by proposals_check and proposals_create. Adds to the review queue; it applies nothing, and a person still decides. Not in the analysis presets: reading an instance and proposing to it are separate things to grant.'},
 {id:'semantic:propose',label:'Agent may propose semantic changes',help:'The same for curated meaning: needed by semantic_proposals_check. Proposes, never applies.'},
 {id:'visual',label:'Render review evidence',help:'Needed by the proposal preview tools. Renders a proposed change through a real browser and attaches the result to the proposal, so a person can see what it would look like before applying it. Renders only; it applies nothing.'},
 {id:'derive:manage',label:'Agent may build and remove derived layers',help:'Needed by derived_layers_create, _replace, _refresh and _drop. These change the database directly. Eligible operations can use standing approval for this client. Otherwise each request needs individual approval. Database dependency guards still apply.'},
 {id:'apply',label:'Agent may apply a reviewed proposal',help:'Needed by proposals_apply. Writes the proposed change to the workspace and reloads the map. Every apply asks you first, in this session, showing what it would change -- but it is the irreversible half of the loop, so grant it only to an agent you would let edit the workspace.'},
 {id:'semantic:apply',label:'Agent may apply a semantic proposal',help:'The same for curated meaning: needed by semantic_proposals_apply. Eligible requests can use standing approval.'},
 {id:'reload',label:'Agent may reload the map',help:'Needed by xyz_reload. Tells the tile service to pick up the workspace already on disk; it writes nothing and applies nothing. Useful when an apply committed but the reload was not observed. Eligible requests can use standing approval.'},
 {id:'semantic:source',label:'Read source relations',help:'Needed by semantic_source_relations. Lists the tables and views available to model, including ones no layer uses -- the database inventory rather than the configured workspace. Reads no rows from them. Left out of the presets so it is granted deliberately.'},
];
export const MCP_CLIENT_PRESETS=[
 {id:'analysis',label:'Read-only analysis (recommended)',scopes:['mcp:connect','inspect','derive','semantic:inspect'],help:'What the shipped tools need to read this instance: its layers, their data, and the meaning recorded for them. Deliberately excludes federation:observe, which discloses the third-party databases behind the platform rather than the platform itself.'},
 {id:'analysis-federated',label:'Read-only analysis, including sources',scopes:['mcp:connect','inspect','derive','semantic:inspect','federation:observe'],help:'The same, plus the federated source registry. Choose this when an agent needs to answer where data came from, not only what it says.'},
 {id:'authoring',label:'Read and propose',scopes:['mcp:connect','inspect','derive','semantic:inspect','propose','semantic:propose','visual'],help:'Everything the analysis preset reads, plus the ability to add to the review queue and render evidence for it. An agent with this can draft a change, have it checked and show you what it would look like -- but not apply it. Applying is a separate scope and a separate decision.'},
 {id:'authoring-apply',label:'Author and apply',scopes:['mcp:connect','inspect','derive','semantic:inspect','propose','semantic:propose','visual','apply','semantic:apply','reload'],help:'Everything in Author, plus the ability to apply a reviewed proposal and reload the map. Map proposal apply always requires individual approval. Eligible semantic apply and reload requests can use standing approval. Grant this to an agent you would let edit the workspace.'},
 {id:'authoring-derive',label:'Author, apply and build derived layers',scopes:['mcp:connect','inspect','derive','semantic:inspect','propose','semantic:propose','visual','apply','semantic:apply','reload','derive:manage'],help:'Everything in Author and apply, plus building and removing the derived relations layers read. The widest preset offered. Eligible derived changes can use standing approval. Map proposal apply always requires individual approval. Dependency guards still apply.'},
 {id:'discovery',label:'Connect and list only',scopes:['mcp:connect','inspect'],help:'Connects and lists tools, but every tool refuses. Useful to hand someone a connection before deciding what they may read.'},
];
//: Pinned rather than chosen by the client, because redirect URIs are matched
//: byte for byte with no loopback or port flexibility -- a client that picks its
//: own port cannot match what was registered.
export const MCP_CALLBACK_PORT=8484;
export const mcpRedirectUris=(port=MCP_CALLBACK_PORT)=>[`http://localhost:${port}/callback`,`http://127.0.0.1:${port}/callback`];

//: Built here, as one string, because this is the artefact the operator hands
//: over: a user who retypes it gets the byte-exact redirect URI wrong, or omits
//: the `oauth` object and the client falls back to dynamic registration, which
//: this server refuses.
export function mcpClientConfig({mcpUrl,clientId,scopes,port=MCP_CALLBACK_PORT,name='mapp'}){
 return JSON.stringify({mcpServers:{[name]:{type:'http',url:mcpUrl,oauth:{clientId,callbackPort:port,scopes:[...scopes].join(' ')}}}},null,2);
}
export const mcpClientCommand=({mcpUrl,clientId,port=MCP_CALLBACK_PORT,name='mapp'})=>
 `claude mcp add --transport http --client-id ${clientId} --callback-port ${port} ${name} ${mcpUrl}`;

export function mcpCodexConfig({mcpUrl,clientId,scopes,port=MCP_CALLBACK_PORT}){
 return `[mcp_servers.mapp]\nurl = ${JSON.stringify(mcpUrl)}\nscopes = ${JSON.stringify(scopes)}\n\n[mcp_servers.mapp.oauth]\nclient_id = ${JSON.stringify(clientId)}\ncallback_url = "http://127.0.0.1:${port}/callback"\ncallback_port = ${port}`;
}

function McpClientSetup({mcpUrl,clientId,scopes}){
 const [format,setFormat]=useState('claude');
 const codex=format==='codex',config={mcpUrl,clientId,scopes};
 return <>
  <div className="mcp-format-selector" role="group" aria-label="MCP configuration format">
   <button type="button" aria-pressed={!codex} onClick={()=>setFormat('claude')}>Claude</button>
   <button type="button" aria-pressed={codex} onClick={()=>setFormat('codex')}>Codex</button>
  </div>
  <p className="muted">{codex?'Merge this into .codex/config.toml in a trusted project, or ~/.codex/config.toml for all projects. Codex CLI and the Codex VS Code extension share this configuration. Then run the login command in the same environment as Codex.':'Merge this into your project’s .mcp.json for Claude Code, or use the command below. Open /mcp in Claude Code to sign in.'}</p>
  <CopyBlock key={`${format}-config`} label={codex?'Project .codex/config.toml':'Project .mcp.json'} ariaLabel="MCP client configuration" value={codex?mcpCodexConfig(config):mcpClientConfig(config)}/>
  <CopyBlock key={`${format}-command`} label={codex?'After saving, sign in':'Or one command'} ariaLabel="MCP client command" value={codex?`codex mcp login mapp --scopes ${scopes.join(',')}`:mcpClientCommand(config)}/>
 </>;
}

function CopyBlock({label,value,ariaLabel}){
 const [copied,setCopied]=useState(false),timer=useRef(null);
 useEffect(()=>()=>clearTimeout(timer.current),[]);
 const copy=async()=>{try{await navigator.clipboard.writeText(value);clearTimeout(timer.current);setCopied(true);timer.current=setTimeout(()=>setCopied(false),900)}catch{setCopied(false)}};
 return <div className="mcp-copy-block"><div className="mcp-copy-head"><strong>{label}</strong><button type="button" aria-label={copied?`${ariaLabel} copied to clipboard`:`Copy ${ariaLabel}`} aria-live="polite" aria-pressed={copied} className={`copy-token ${copied?'copied':''}`} onClick={copy}>{copied?'Copied':'Copy'}</button></div><pre className="mcp-snippet">{value}</pre></div>;
}

function McpClient({client,busy,disable}){
 return <div className="token-row permission-row"><div className="permission-info"><strong>{client.name}</strong><small>{client.clientId} · {client.confidential?'service client':'public client'} · {client.disabled?`disabled ${client.disabled}`:`created ${client.created}`}</small><details className="permission-details"><summary>Consented scopes ({client.scopes.length}) and redirect URIs</summary><div className="token-scope-grid">{client.scopes.map(id=>{const scope=MCP_SCOPE_OPTIONS.find(option=>option.id===id);return <label className={`token-scope${scope?'':' unsupported'}`} key={id}><input type="checkbox" checked disabled/><span><strong>{scope?.label||'Unrecognized scope'}</strong><small>{id}{scope?` · ${scope.help}`:' · this dashboard does not describe this scope'}</small></span></label>})}</div><p className="muted">Redirect URIs: {client.redirectUris.join(', ')||'none'}</p></details></div>{!client.disabled&&!client.confidential&&<button className="danger" aria-label={`Disable ${client.name}`} disabled={busy} onClick={()=>disable(client.clientId)}>Disable</button>}</div>;
}

function McpGrant({grant,busy,revoke}){
 const live=!grant.revoked;
 return <div className={`token-row permission-row${live?'':' withdrawn'}`}><div className="permission-info"><strong>{grant.clientName}</strong><small>{grant.grantId} · consented {grant.created}{live?` · ${grant.liveFamilies} live refresh famil${grant.liveFamilies===1?'y':'ies'}`:` · withdrawn ${grant.revoked}${grant.revokedReason?` (${grant.revokedReason})`:''}`}</small><details className="permission-details"><summary>Approved scopes ({grant.scopes.length})</summary><div className="token-scope-grid">{grant.scopes.map(id=>{const scope=MCP_SCOPE_OPTIONS.find(option=>option.id===id);return <label className={`token-scope${scope?'':' unsupported'}`} key={id}><input type="checkbox" checked disabled/><span><strong>{scope?.label||'Unrecognized scope'}</strong><small>{id}{scope?` · ${scope.help}`:''}</small></span></label>})}</div></details></div>{live&&<button className="danger" aria-label={`Revoke consent for ${grant.clientName}`} disabled={busy} onClick={()=>revoke(grant.grantId)}>Revoke</button>}</div>;
}

export function McpGrants({grants,busy,revoke}){
 const live=grants.filter(grant=>!grant.revoked);
 return <><h3>MCP consents</h3>
  <p className="muted">One row per approval an administrator gave on the consent screen. Revoking withdraws it immediately: every credential derived from it stops working, including an exchanged token that has been issued and not yet spent. This is not the same as disabling the client — disabling says the software may no longer ask, revoking withdraws what it was already allowed to do.</p>
  {live.map(grant=><McpGrant key={grant.grantId} grant={grant} busy={busy} revoke={revoke}/>)}
  {live.length===0&&<p className="muted">No live consents.</p>}
  {grants.length>live.length&&<details className="permission-details"><summary>Withdrawn consents ({grants.length-live.length})</summary>{grants.filter(grant=>grant.revoked).map(grant=><McpGrant key={grant.grantId} grant={grant} busy={busy} revoke={revoke}/>)}</details>}
 </>;
}

export function ApprovalChange({change}){
 const show=value=>{
  if(value===null||value===undefined)return <em>nothing</em>;
  if(typeof value==='object')return <span className="muted">{value.type==='list'?`list of ${value.items}`:`object · ${(value.keys||[]).join(', ')}`}</span>;
  return <code>{String(value)}</code>;
 };
 return <li><code>{change.op}</code> <code>{change.path}</code><div className="approval-change" style={{whiteSpace:'pre-wrap'}}><div>Previous: {show(change.was)}</div><div>Proposed: {show(change.becomes)}</div></div></li>;
}

export function ApprovalDetail({approval,busy,decide}){
 const packet=approval.packet||{};
 const changes=Array.isArray(packet.changes)?packet.changes:[];
 const evidence=packet.evidence||null;
 const [confirming,setConfirming]=useState(false),[acknowledged,setAcknowledged]=useState(false);
 useEffect(()=>{setConfirming(false);setAcknowledged(false)},[approval.reference]);
 const review=evidence?.review,incomplete=review&&!review.complete;
 return <div className="approval-detail">
  <h4>{approval.operation}</h4>
  <p className="muted">Asked by <strong>{approval.tool||'an agent'}</strong> using client <code>{approval.client}</code>. Costs <code>{(approval.scopes||[]).join(' ')}</code>. Expires {approval.expires}.</p>
  {approval.risk&&<p className={`approval-risk approval-risk-${approval.risk}`}>Risk: {approval.risk}</p>}
  {packet.summary&&<p className="approval-summary">{packet.summary}</p>}
  {review?.binding&&<p className="approval-binding">Proposal <code>{review.binding.proposalId}</code> · preview <code>{review.binding.evidenceOperationId}</code><br/>Candidate <code>{review.binding.candidateHash}</code></p>}
  {changes.length>0&&<><h5>Changes ({packet.changeCount??changes.length})</h5><ul className="approval-changes">{changes.map((change,index)=><ApprovalChange key={index} change={change}/>)}</ul>{packet.changeCount>changes.length&&<p className="muted">Showing {changes.length} of {packet.changeCount}. The rest are in the proposal.</p>}</>}
  {packet.dependents&&<KnownConsumers dependents={packet.dependents}/>}
  {packet.note&&<p>{packet.note}</p>}
  {evidence&&<><h5>Evidence</h5>
   <p className={evidence.passed?'approval-evidence-pass':'approval-evidence-fail'}>Visual check {evidence.passed?'passed':`failed at ${evidence.failedStage||'an unnamed stage'}`}.</p>
   {Array.isArray(evidence.failedChecks)&&evidence.failedChecks.length>0&&<ul className="approval-changes">{evidence.failedChecks.map((check,index)=><li key={index}><code>{check.check}</code> <span className="muted">({check.side})</span></li>)}</ul>}
   {review?<div className="approval-review-captures">{review.captures.map(capture=><div key={`${capture.side}-${capture.kind}`}><strong>{capture.side} · {capture.kind}</strong>{capture.status==='captured'?<a href={capture.download?.url||capture.download?.path} target="_blank" rel="noreferrer">Download {capture.side} {capture.kind} PNG ({capture.width} × {capture.height})</a>:<span>{capture.status}</span>}</div>)}<p>Links expire after one hour. Ask the agent to poll the preview again to renew them.</p></div>:evidence.artifacts&&<div className="approval-artifacts">{Object.entries(evidence.artifacts).filter(([,href])=>href).map(([name,href])=><a key={name} href={`/api/artifacts/${href}`} target="_blank" rel="noreferrer">{name}</a>)}</div>}
   {incomplete&&<label className="check"><input type="checkbox" checked={acknowledged} onChange={event=>setAcknowledged(event.target.checked)}/><span>I have reviewed and accept the incomplete captures or failed checks. Missing candidate captures: {(review.missingCandidateCaptures||[]).join(', ')||'none'}.</span></label>}
  </>}
  {!packet.summary&&!changes.length&&!evidence&&!packet.dependents&&!packet.note&&<p className="muted">This request carried no summary. Approving it grants the operation named above and nothing else, but you are deciding on less than you should be — ask the agent to include a packet.</p>}
  <div className="approval-actions">
   <button className="danger" disabled={busy} onClick={()=>decide(approval.reference,false)}>Decline</button>
   {confirming
    ?<button disabled={busy||incomplete&&!acknowledged} onClick={()=>decide(approval.reference,true)}>{busy?'Approving…':`Yes — approve ${approval.operation}`}</button>
    :<button disabled={busy||incomplete&&!acknowledged} onClick={()=>setConfirming(true)}>Approve…</button>}
  </div>
 </div>;
}

//: The fragment an approvalUrl carries, so URL elicitation opens the request
//: the agent is waiting on rather than the list. Read once per render from
//: location rather than held in state: arriving at the page and clicking a
//: second link should both select, and a stale copy would make the second do
//: nothing.
export function referencedApproval(hash){
 const match=/^#approvals\/([0-9a-f]{64})$/.exec(hash||'');
 return match?match[1]:null;
}

export function ApprovalWindows({windows,clients,busy,open,revoke}){
 const agents=clients.filter(client=>!client.confidential&&!client.disabled);
 const live=windows.filter(item=>item.live);
 return <><h3>Standing approvals {live.length>0&&<span className="approval-count">{live.length}</span>}</h3>
  <p className="muted">Automatic approval covers permitted actions including semantic and federation changes. Applying a map proposal always requires a separate confirmation of that proposal and its preview. It stays on until you turn it off, with no time or action limit. Enabling requires a sign-in within the last 15 minutes.</p>
  {agents.length===0&&<p className="muted">Register an MCP agent client to enable standing approval.</p>}
  {agents.map(client=>{
   const approval=live.find(item=>item.clientId===client.clientId);
   return <div className="token-row permission-row" key={client.clientId}>
    <div className="permission-info"><strong>{client.name}</strong><small>{client.clientId} · {approval?`On · ${approval.consumed} actions approved`:'Off · asks before each action requiring approval'}</small></div>
    <button type="button" role="switch" aria-checked={Boolean(approval)} aria-label={`Automatic approval for ${client.name}`} disabled={busy} onClick={()=>approval?revoke(approval.id):open({clientId:client.clientId})}>{approval?'Turn off':'Turn on'}</button>
   </div>;
  })}
 </>;
}

export function Approvals({approvals,busy,decide,reload,hash}){
 const linked=referencedApproval(hash);
 const [selected,setSelected]=useState(linked);
 // A link that arrives after mount still selects; a person's later click wins
 // over it, because clicking sets selected and the link has not changed.
 useEffect(()=>{if(linked)setSelected(linked)},[linked]);
 const chosen=approvals.find(item=>item.reference===selected)||null;
 return <><h3>Approvals {approvals.length>0&&<span className="approval-count">{approvals.length}</span>}</h3>
  <p className="muted">An agent has asked to do something consequential and is waiting. Each request names one operation and is bound to one exact request — approving it authorises that and nothing else, once. Requests lapse after fifteen minutes.</p>
  {approvals.length===0&&<p className="muted">Nothing is waiting. <button type="button" className="link-button" onClick={reload}>Check again</button></p>}
  {approvals.length>0&&<div className="approval-layout">
   <ul className="approval-list">{approvals.map(item=><li key={item.reference}>
    <button type="button" aria-label={`Review ${item.operation}`} aria-pressed={item.reference===selected} className={`approval-row${item.reference===selected?' selected':''}`} onClick={()=>setSelected(item.reference)}>
     <strong>{item.operation}</strong>
     <small>{(item.packet||{}).summary||item.tool||'no summary'}</small>
     <small className="muted">expires {item.expires}</small>
    </button>
   </li>)}</ul>
   {chosen
    ?<ApprovalDetail approval={chosen} busy={busy} decide={decide}/>
    :<p className="muted approval-detail">Choose a request to see what it would do.</p>}
  </div>}
 </>;
}

export function McpClients({clients,mcpUrl,busy,register,disable}){
 const [name,setName]=useState('Claude Code'),[preset,setPreset]=useState(MCP_CLIENT_PRESETS[0].id),[scopes,setScopes]=useState(MCP_CLIENT_PRESETS[0].scopes),[issued,setIssued]=useState(null);
 const choosePreset=id=>{const selected=MCP_CLIENT_PRESETS.find(item=>item.id===id);setPreset(selected?id:'custom');if(selected)setScopes(selected.scopes)};
 const toggleScope=(id,enabled)=>{setPreset('custom');setScopes(current=>enabled?[...new Set([...current,id])]:current.filter(scope=>scope!==id))};
 const create=async()=>{const clientId=await register({name,scopes,redirectUris:mcpRedirectUris()});if(clientId)setIssued({clientId,scopes:[...scopes]})};
 const presetHelp=MCP_CLIENT_PRESETS.find(item=>item.id===preset)?.help||'Custom scope selection.';
 const agents=clients.filter(client=>!client.confidential);
 return <><h3>MCP agent clients</h3>
  <p className="muted">Register the agent, then hand the person its configuration. They cannot register it themselves: this server refuses dynamic client registration on purpose, so that a person decides which agent may ask for consent. Registering grants nothing on its own — the operator still signs in and approves the scopes when the agent first connects.</p>
  <div className="token-provision">
   <label><span>Client name</span><input aria-label="MCP client name" value={name} onChange={event=>setName(event.target.value)}/></label>
   <label><span>Access level</span><select aria-label="MCP client access level" value={preset} onChange={event=>choosePreset(event.target.value)}>{MCP_CLIENT_PRESETS.map(item=><option key={item.id} value={item.id}>{item.label}</option>)}{preset==='custom'&&<option value="custom">Custom scopes</option>}</select></label>
   <p className="muted">{presetHelp}</p>
   <details><summary>Customize scopes</summary><div className="token-scope-grid">{MCP_SCOPE_OPTIONS.map(scope=><label className="token-scope" key={scope.id}><input type="checkbox" checked={scopes.includes(scope.id)} onChange={event=>toggleScope(scope.id,event.target.checked)}/><span><strong>{scope.label}</strong><small>{scope.id} · {scope.help}</small></span></label>)}</div></details>
   <p className="muted">Callback: {mcpRedirectUris().join(' and ')} — both spellings, because redirect URIs are matched byte for byte.</p>
   <button disabled={busy||!name.trim()||scopes.length===0} onClick={create}>{busy?'Registering…':'Register MCP client'}</button>
  </div>
  {issued&&<div className="mcp-issued"><p><strong>Registered {issued.clientId}.</strong> There is no secret to copy: an agent is a public client and proves itself with PKCE. Choose the assistant to see its setup.</p><McpClientSetup mcpUrl={mcpUrl} clientId={issued.clientId} scopes={issued.scopes}/></div>}
  {agents.map(client=><McpClient key={client.clientId} client={client} busy={busy} disable={disable}/>)}
  {agents.length===0&&<p className="muted">No agent clients registered.</p>}
 </>;
}

const FULL_TOKEN_PRESET_ID='full';
const ALL_NARROW_TOKEN_SCOPES=TOKEN_SCOPE_OPTIONS.map(scope=>scope.id);
function DeviceAuthorization({device,busy,approve}){
 const requested=device.scopes.map(id=>({id,scope:TOKEN_SCOPE_OPTIONS.find(option=>option.id===id)})),unsupported=requested.some(item=>!item.scope);
 return <div className="token-row permission-row"><div className="permission-info"><strong>{device.userCode} · {device.deviceName}</strong><small>expires {device.expires}</small><details className="permission-details"><summary>Requested permission{requested.length===1?'':'s'} ({requested.length})</summary><p className="muted">Approval grants this exact permission set.</p><div className="token-scope-grid">{requested.map(({id,scope})=>{const label=scope?.label||(id==='full'?'Unsupported device permission':'Unknown device permission'),help=scope?.help||(id==='full'?'Full platform access cannot be granted through device authorization.':'This dashboard does not recognize this requested permission.');return <label className={`token-scope${scope?'':' unsupported'}`} key={id}><input type="checkbox" checked disabled/><span><strong>{label}</strong><small>{id} · {help}</small></span></label>})}</div>{unsupported&&<p className="permission-warning">Approval is blocked because this request includes a permission the dashboard cannot authorize.</p>}</details></div><button aria-label={`Approve ${device.deviceName} (${device.userCode})`} disabled={busy||unsupported} onClick={()=>approve(device.userCode)}>Approve</button></div>;
}
function ApiToken({token,busy,revoke}){
 const full=TOKEN_ACCESS_PRESETS.find(option=>option.id===FULL_TOKEN_PRESET_ID),granted=token.scopes.map(id=>({id,scope:TOKEN_SCOPE_OPTIONS.find(option=>option.id===id)||(id==='full'?full:null)}));
 return <div className="token-row permission-row"><div className="permission-info"><strong>{token.name}</strong><small>{token.id} · expires {token.expires||'never'} · last used {token.lastUsed||'never'}{token.revoked?' · revoked':''}</small><details className="permission-details"><summary>Granted permission{granted.length===1?'':'s'} ({granted.length})</summary><p className="muted">This token carries the exact stored permission set below.</p><div className="token-scope-grid">{granted.map(({id,scope})=><label className={`token-scope${scope?'':' unsupported'}`} key={id}><input type="checkbox" checked disabled/><span><strong>{scope?.label||'Unknown token permission'}</strong><small>{id} · {scope?.help||'This dashboard does not recognize this stored permission.'}</small></span></label>)}</div></details></div>{!token.revoked&&<button disabled={busy} className="danger" onClick={()=>revoke(token.id)}>Revoke</button>}</div>;
}
export function Security({close,hash}){
 const [section,setSection]=useState('requests');
 const contentRef=useRef(null);
 useEffect(()=>{if(referencedApproval(hash))setSection('requests')},[hash]);
 useEffect(()=>{if(contentRef.current)contentRef.current.scrollTop=0},[section]);
 const initialPreset=TOKEN_ACCESS_PRESETS.find(item=>item.id===FULL_TOKEN_PRESET_ID)||TOKEN_ACCESS_PRESETS[0];
 const [tokens,setTokens]=useState([]),[devices,setDevices]=useState([]),[audit,setAudit]=useState([]),[clients,setClients]=useState([]),[grants,setGrants]=useState([]),[approvals,setApprovals]=useState([]),[windows,setWindows]=useState([]),[mcpUrl,setMcpUrl]=useState(''),[name,setName]=useState('CLI operator'),[preset,setPreset]=useState(initialPreset.id),[scopes,setScopes]=useState(initialPreset.scopes),[expiryDays,setExpiryDays]=useState('30'),[extendedExpiryConfirmed,setExtendedExpiryConfirmed]=useState(false),[revealed,setRevealed]=useState(null),[copied,setCopied]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const copiedTimer=useRef(null);
 const [resourceState,setResourceState]=useState({});
 const resourceRequests=useRef({});
 const resources={tokens:r=>setTokens(r.tokens),'device-authorizations':r=>setDevices(r.authorizations),audit:r=>setAudit(r.events),'mcp-clients':r=>{setClients(r.clients);setMcpUrl(r.mcpUrl)},'mcp-grants':r=>setGrants(r.grants),approvals:r=>setApprovals(r.approvals),'approval-windows':r=>setWindows(r.windows||[])};
 const load=async(only=Object.keys(resources))=>Promise.all(only.map(resource=>{
  const refresh=async()=>{
   const request=(resourceRequests.current[resource]||0)+1;
   resourceRequests.current[resource]=request;
   setResourceState(old=>({...old,[resource]:'Loading…'}));
   try{
    const result=await api(`/api/admin/${resource}`);
    if(resourceRequests.current[resource]!==request)return;
    resources[resource](result);setResourceState(old=>({...old,[resource]:''}));
   }catch(reason){if(resourceRequests.current[resource]===request)setResourceState(old=>({...old,[resource]:`Refresh failed: ${reason.message}. Previously loaded data is retained.`}))}
  };
  const pending=refresh();
  return resource==='audit'?undefined:pending;
 }));
 useEffect(()=>{load().catch(reason=>setError(reason.message))},[]);
 useEffect(()=>()=>clearTimeout(copiedTimer.current),[]);
 const choosePreset=id=>{const selected=TOKEN_ACCESS_PRESETS.find(item=>item.id===id);setPreset(selected?id:'custom');if(selected)setScopes(selected.scopes)};
 const toggleScope=(id,enabled)=>{setPreset('custom');setScopes(current=>{const narrow=current.includes('full')?ALL_NARROW_TOKEN_SCOPES:current;return enabled?[...new Set([...narrow,id])]:narrow.filter(scope=>scope!==id)})};
 const extendedExpiry=expiryDays==='never'||Number(expiryDays)>30;
 const create=async()=>{setBusy(true);setError('');try{const tokenRequest={name,scopes};tokenRequest.expires=expiryDays==='never'?null:new Date(Date.now()+Number(expiryDays)*86400000).toISOString();if(extendedExpiry)tokenRequest.extendedExpiryConfirmed=extendedExpiryConfirmed;const result=await api('/api/admin/tokens',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(tokenRequest)});setRevealed(result.token);setCopied(false);await load(["tokens","audit"])}catch(reason){setError(reason.message)}finally{setBusy(false)}};
 const copyRevealed=async()=>{setError('');try{await navigator.clipboard.writeText(revealed);clearTimeout(copiedTimer.current);setCopied(true);copiedTimer.current=setTimeout(()=>setCopied(false),900)}catch{setCopied(false);setError('Could not copy the API token to the clipboard.')}};
 const approve=async userCode=>{setBusy(true);setError('');try{await api('/api/admin/device-authorizations/approve',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({userCode})});await load(["device-authorizations","tokens","audit"])}catch(reason){setError(reason.message)}finally{setBusy(false)}};
 const revoke=async id=>{setBusy(true);setError('');try{await api(`/api/admin/tokens/${id}/revoke`,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});await load(["tokens","audit"])}catch(reason){setError(reason.message)}finally{setBusy(false)}};
 const registerClient=async request=>{setBusy(true);setError('');try{const result=await api('/api/admin/mcp-clients',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(request)});await load(["mcp-clients","audit"]);return result.clientId}catch(reason){setError(reason.message);return null}finally{setBusy(false)}};
 const openWindow=async request=>{setBusy(true);setError('');try{await api('/api/admin/approval-windows',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(request)});await load(["approval-windows","audit"])}catch(reason){setError(reason.message)}finally{setBusy(false)}};
 const revokeWindow=async id=>{setBusy(true);setError('');try{await api(`/api/admin/approval-windows/${id}/revoke`,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});await load(["approval-windows","audit"])}catch(reason){setError(reason.message)}finally{setBusy(false)}};
 const decideApproval=async(reference,approved)=>{setBusy(true);setError('');try{await api(`/api/admin/approvals/${reference}/decide`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({approved})});await load(["approvals","audit"])}catch(reason){setError(reason.message)}finally{setBusy(false)}};
 const disableClient=async clientId=>{setBusy(true);setError('');try{await api(`/api/admin/mcp-clients/${clientId}/disable`,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});await load(["mcp-clients","mcp-grants","audit"])}catch(reason){setError(reason.message)}finally{setBusy(false)}};
 const revokeGrant=async grantId=>{setBusy(true);setError('');try{await api(`/api/admin/mcp-grants/${grantId}/revoke`,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});await load(["mcp-grants","audit"])}catch(reason){setError(reason.message)}finally{setBusy(false)}};
 const presetHelp=TOKEN_ACCESS_PRESETS.find(item=>item.id===preset)?.help||'Custom least-privilege scope selection.';
 const visibleScopes=scopes.includes('full')?ALL_NARROW_TOKEN_SCOPES:scopes;
 const selectedScopesLabel=scopes.includes('full')?'full (all bearer-token workspace and semantic scopes)':(scopes.join(', ')||'none');
 const pendingDevices=devices.filter(device=>device.status==='pending');
 const sectionButton=id=>({'aria-label':{requests:'Requests',agents:'Agent access',cli:'CLI access',audit:'Audit trail'}[id],'aria-controls':`security-${id}`,'aria-current':section===id?'true':undefined,className:section===id?'active':undefined,onClick:()=>setSection(id)});
 return <div className="management-page"><section className="panel security-panel access-panel" role="region" aria-labelledby="access-title">
  <div className="form-head security-header"><div><span className="eyebrow">Administration</span><h2 id="access-title">Access and audit</h2><p>Review agent requests, manage credentials, and follow the authorization trail.</p></div><button autoFocus className="icon-button" aria-label="Close" title="Close" onClick={close}><X size={19} aria-hidden="true"/></button></div>
  {error&&<div className="expression-result error" role="alert">{error}</div>}
  {Object.entries(resourceState).filter(([,message])=>message).map(([resource,message])=><p role="status" key={resource}>{resource}: {message}</p>)}
  <div className="security-layout">
   <nav className="security-nav" aria-label="Access and audit sections">
    <button {...sectionButton('requests')}><ShieldCheck size={18} aria-hidden="true"/><span>Requests<small>{approvals.length+pendingDevices.length} waiting</small></span>{approvals.length+pendingDevices.length>0&&<strong>{approvals.length+pendingDevices.length}</strong>}</button>
    <button {...sectionButton('agents')}><Bot size={18} aria-hidden="true"/><span>Agent access<small>{clients.filter(client=>!client.confidential&&!client.disabled).length} clients · {grants.filter(grant=>!grant.revoked).length} consents</small></span></button>
    <button {...sectionButton('cli')}><KeyRound size={18} aria-hidden="true"/><span>CLI access<small>{tokens.filter(token=>!token.revoked).length} active tokens</small></span></button>
    <button {...sectionButton('audit')}><FileClock size={18} aria-hidden="true"/><span>Audit trail<small>{audit.length} recent events</small></span></button>
   </nav>
   <div ref={contentRef} className="security-content">
    <section id="security-requests" className="security-section" hidden={section!=='requests'}>
     <div className="security-section-head"><span className="section-index">01</span><div><h2>Requests and approvals</h2><p>Review individual requests or enable automatic approval for a client.</p></div></div>
     {pendingDevices.length>0&&<><h3>Pending device authorizations</h3>{pendingDevices.map(device=><DeviceAuthorization key={device.userCode} device={device} busy={busy} approve={approve}/>)}</>}
     <Approvals approvals={approvals} busy={busy} decide={decideApproval} reload={()=>load().catch(reason=>setError(reason.message))} hash={hash}/>
     <ApprovalWindows windows={windows} clients={clients} busy={busy} open={openWindow} revoke={revokeWindow}/>
    </section>
    <section id="security-agents" className="security-section" hidden={section!=='agents'}>
     <div className="security-section-head"><span className="section-index">02</span><div><h2>Agent access</h2><p>Registration permits an OAuth request; consent decides what the agent may do.</p></div></div>
     <McpClients clients={clients} mcpUrl={mcpUrl} busy={busy} register={registerClient} disable={disableClient}/>
     <McpGrants grants={grants} busy={busy} revoke={revokeGrant}/>
    </section>
    <section id="security-cli" className="security-section" hidden={section!=='cli'}>
     <div className="security-section-head"><span className="section-index">03</span><div><h2>CLI access</h2><p>Issue revocable bearer tokens with explicit scope and lifetime.</p></div></div>
     <h3>Provision CLI token</h3>
     <div className="token-provision">
      <label><span>Token name</span><input aria-label="Token name" value={name} onChange={event=>setName(event.target.value)}/></label>
      <label><span>Access level</span><select aria-label="Token access level" value={preset} onChange={event=>choosePreset(event.target.value)}>{TOKEN_ACCESS_PRESETS.map(item=><option key={item.id} value={item.id}>{item.label}</option>)}{preset==='custom'&&<option value="custom">Custom scopes</option>}</select></label>
      <label><span>Expiry</span><select aria-label="Token expiry" value={expiryDays} onChange={event=>{setExpiryDays(event.target.value);setExtendedExpiryConfirmed(false)}}><option value="1">1 day</option><option value="7">7 days</option><option value="30">30 days</option><option value="90">90 days</option><option value="never">No expiry</option></select></label>
      {extendedExpiry&&<label className="token-scope"><input aria-label="Confirm extended token lifetime" type="checkbox" checked={extendedExpiryConfirmed} onChange={event=>setExtendedExpiryConfirmed(event.target.checked)}/><span><strong>Confirm extended lifetime</strong><small>I understand this token will remain valid longer than the 30-day default.</small></span></label>}
      <p className="muted">{presetHelp}</p>
      <details><summary>Customize narrow scopes</summary><div className="token-scope-grid">{TOKEN_SCOPE_OPTIONS.map(scope=><label className="token-scope" key={scope.id}><input type="checkbox" checked={visibleScopes.includes(scope.id)} onChange={event=>toggleScope(scope.id,event.target.checked)}/><span><strong>{scope.label}</strong><small>{scope.id} · {scope.help}</small></span></label>)}</div></details>
      <p className="muted">Selected scopes: {selectedScopesLabel}</p>
      <button disabled={busy||!name.trim()||scopes.length===0||(extendedExpiry&&!extendedExpiryConfirmed)} onClick={create}>{busy?'Creating…':'Create scoped CLI token'}</button>
     </div>
     {revealed&&<div className="token-reveal"><strong>Copy now — this token is shown once.</strong><code>{revealed}</code><button type="button" aria-label={copied?'API token copied to clipboard':'Copy API token'} aria-live="polite" aria-pressed={copied} className={`copy-token ${copied?'copied':''}`} onClick={copyRevealed}>{copied?'Copied':'Copy'}</button></div>}
     <h3>CLI tokens</h3>
     {tokens.map(token=><ApiToken key={token.id} token={token} busy={busy} revoke={revoke}/>)}
     {tokens.length===0&&<p className="muted">No CLI tokens have been issued.</p>}
    </section>
    <section id="security-audit" className="security-section" hidden={section!=='audit'}>
     <div className="security-section-head"><span className="section-index">04</span><div><h2>Audit trail</h2><p>Most recent administrative events, newest first.</p></div></div>
     <h3>Recent audit events</h3><pre className="audit-log">{audit.slice(-40).reverse().map(event=>`${event.time} ${event.event} ${event.actor}`).join('\n')||'No audit events yet.'}</pre>
    </section>
   </div>
  </div>
 </section></div>;
}
class LazyAreaBoundary extends Component{
 constructor(props){super(props);this.state={error:null}}
 static getDerivedStateFromError(error){return{error}}
 render(){
  const {error}=this.state,{title,active,close,headingId,onRetry,children}=this.props;
  if(!error)return children;
  const detail=error?.message||'A network or deployment error interrupted loading this section.';
  return <div className="management-page">
   <section className="panel" aria-labelledby={headingId}>
    <div className="form-head">
     <div>
      <h2 id={headingId}>{title}</h2>
      <p>This area could not be loaded right now.</p>
     </div>
     <button type="button" onClick={close}>Close</button>
    </div>
    <div className="expression-result error" role={active?'alert':undefined}>
     <strong>Failed to load {title.toLowerCase()}.</strong>
     <p>{detail}</p>
     <p className="muted">Your unsaved work in the workspace and other visited areas is preserved. Try loading this area again, or return to the workspace and save your changes before refreshing the page.</p>
    </div>
    <div className="expression-actions">
     <button type="button" onClick={onRetry}>Retry loading {title}</button>
     <button type="button" onClick={close}>Return to workspace</button>
    </div>
   </section>
  </div>;
 }
}
export function LazyPlatformArea({title,loader,componentProps,active,close}){
 const [attempt,setAttempt]=useState(0);
 const headingId=useId();
 const AreaComponent=useMemo(()=>lazy(loader),[loader,attempt]);
 const retry=()=>setAttempt(count=>count+1);
 return <LazyAreaBoundary key={attempt} title={title} active={active} close={close} headingId={headingId} onRetry={retry}>
  <Suspense fallback={<div className="management-page">
   <section className="panel" aria-busy="true" aria-labelledby={headingId}>
    <div className="form-head">
     <div>
      <h2 id={headingId}>{title}</h2>
      <p>Loading {title.toLowerCase()}…</p>
     </div>
     <button type="button" onClick={close}>Close</button>
    </div>
    <progress aria-label={`Loading ${title}`}/>
   </section>
  </div>}>
   <AreaComponent {...componentProps}/>
  </Suspense>
 </LazyAreaBoundary>;
}
export function Root({loaders=LAZY_AREA_LOADERS}={}){
 const [authenticated,setAuthenticated]=useState(null),[identity,setIdentity]=useState(null),[hash,setHash]=useState(()=>window.location.hash),[area,setArea]=useState('workspace'),[visited,setVisited]=useState({}),[derived,setDerived]=useState({});
 const navigate=next=>{setArea(next);setVisited(old=>({...old,[next]:true}))};
 const requireLogin=()=>{setAuthenticated(false);setIdentity(null);setArea('workspace');setVisited({});setDerived({})};
 const check=()=>api('/api/auth/me').then(result=>{setIdentity(result);setAuthenticated(true)}).catch(()=>requireLogin());
 useEffect(()=>{window.addEventListener(AUTH_REQUIRED_EVENT,requireLogin);check();return()=>window.removeEventListener(AUTH_REQUIRED_EVENT,requireLogin)},[]);
 useEffect(()=>{const onHash=()=>setHash(window.location.hash);window.addEventListener('hashchange',onHash);return()=>window.removeEventListener('hashchange',onHash)},[]);
 useEffect(()=>{if(referencedApproval(hash))navigate('security')},[hash]);
 const logout=async()=>{try{await api('/api/auth/logout',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})}finally{clearAuthentication();requireLogin()}};
 if(authenticated===null)return <p className="loading">Checking access…</p>;
 if(!authenticated)return <Login onLogin={check}/>;
 const close=()=>navigate('workspace');
 return <Dashboard activeArea={area} openWorkspace={close} onLogout={logout} openSecurity={()=>navigate('security')} openDerivedLayers={choice=>{setDerived(old=>({...choice,requestId:(old.requestId||0)+1}));navigate('derived')}} openSemantic={()=>navigate('semantic')} openFederation={()=>navigate('federation')}>
  {visited.derived&&<main className="platform-area" hidden={area!=='derived'} inert={area!=='derived'}><DerivedLayers active={area==='derived'} initialName={derived.name} initialAction={derived.action} initialRequestKey={derived.requestId} close={close}/></main>}
  {visited.semantic&&<main className="platform-area" hidden={area!=='semantic'} inert={area!=='semantic'}><LazyPlatformArea title="Semantic catalog" loader={loaders.semantic||loadSemanticCatalog} active={area==='semantic'} close={close} componentProps={{api,identity,close}}/></main>}
  {visited.federation&&<main className="platform-area" hidden={area!=='federation'} inert={area!=='federation'}><LazyPlatformArea title="Federated sources" loader={loaders.federation||loadFederatedSources} active={area==='federation'} close={close} componentProps={{api,close}}/></main>}
  {visited.security&&<main className="platform-area" hidden={area!=='security'} inert={area!=='security'}><Security close={close} hash={hash}/></main>}
 </Dashboard>;
}
const rootElement=document.getElementById('root');
if(rootElement)createRoot(rootElement).render(<Root/>);
