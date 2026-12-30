import {openWorkbook,columnName,sheetText,parseColumns,formatColumns} from "./diego-workbook.mjs?v=columns1";
const CLIENT_ID="913283958466-ovvsps408aamp74ri9aiqekqe5u97a23.apps.googleusercontent.com";
const SCOPE="https://www.googleapis.com/auth/drive.readonly";
const FOLDER="application/vnd.google-apps.folder",SHEET="application/vnd.google-apps.spreadsheet",DOC="application/vnd.google-apps.document";
const XLSX="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const ROOT_NAMES=["1. Diego's Classes","Diego's Classes","1. Diego’s Classes","Diego’s Classes"];
const limit=10_000_000;
const qstr=s=>"'"+String(s).replace(/\\/g,"\\\\").replace(/'/g,"\\'")+"'";
const node=(tag,txt="",cls="")=>{const n=document.createElement(tag);if(txt)n.textContent=txt;if(cls)n.className=cls;return n;};
const button=(txt,fn,cls="")=>{const b=node("button",txt,cls);b.type="button";b.onclick=fn;return b;};
// Resizing changes only the current workbook preview, not Drive or saved lessons.
const dimensionBounds={column:[36,1200],row:[24,800]};
export function resizeDimension(axis,size){
  const [min,max]=dimensionBounds[axis];
  return Math.min(max,Math.max(min,Math.round(Number.isFinite(size)?size:min)));
}
export function fitColumnWidth(sheet,column,measure){
  const merged=new Set(sheet.merges.filter(m=>m.endCol>m.col).map(m=>m.row+":"+m.col));
  let width=measure(columnName(column),{size:8,bold:true});
  for(const [row,cells] of sheet.rows){
    const cell=cells.get(column);
    if(!cell||merged.has(row+":"+column))continue;
    for(const line of String(cell.value??"").split(/\r?\n/)){
      width=Math.max(width,measure(line.slice(0,1000),cell.style||{}));
      if(width>=1180)return 1200;
    }
  }
  return resizeDimension("column",Math.ceil(width+18));
}
let gisPromise;
function loadGIS(){
  if(globalThis.google?.accounts?.oauth2)return Promise.resolve(globalThis.google.accounts.oauth2);
  if(!gisPromise)gisPromise=new Promise((resolve,reject)=>{
    const script=document.createElement("script");script.src="https://accounts.google.com/gsi/client";script.async=true;
    script.onload=()=>globalThis.google?.accounts?.oauth2?resolve(globalThis.google.accounts.oauth2):reject(Error("Google connection unavailable."));
    script.onerror=()=>reject(Error("Google sign-in could not load. Check your internet connection and try again."));
    document.head.append(script);
  }).catch(e=>{gisPromise=null;throw e;});
  return gisPromise;
}
function fileKind(file){
  if(file.mimeType===FOLDER)return "Folder";
  if(file.mimeType===SHEET||/\.xlsx$/i.test(file.name))return "Spreadsheet";
  if(file.mimeType===DOC||/\.(docx|txt|md)$/i.test(file.name))return "Document";
  if(file.mimeType==="application/pdf"||/\.pdf$/i.test(file.name))return "PDF";
  if(/^image\/(png|jpeg|gif|webp)$/.test(file.mimeType))return "Image";
  return "File";
}
// Use the same PDF.js release as lesson/flashcard import, instead of an embedded
// browser PDF plug-in. The document is rendered to pixels, not executed in a frame.
async function loadPDFJS(){
  const base="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/";
  const pdfjs=await import(base+"pdf.min.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc=base+"pdf.worker.min.mjs";
  return pdfjs;
}
export function pdfRenderScale(viewport){
  const {width,height}=viewport;
  if(!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0)throw Error("Invalid PDF page dimensions.");
  return Math.min(2.5,2400/width,3200/height,Math.sqrt(5_000_000/(width*height)));
}
// Extract only the requested worksheet cells. Preserve absolute row numbers, including
// sparse worksheets; never concatenate cells or guess their languages.
export function extractFlashcardRows(sheet,from,to,target,native=0){
  if(!Number.isInteger(from)||!Number.isInteger(to)||from<1||to<from||to>sheet.maxRow)throw Error("Enter a valid row range (1–"+sheet.maxRow+").");
  if(!Number.isInteger(target)||target<1||target>sheet.maxCol||!Number.isInteger(native)||native<0||native>sheet.maxCol||native===target)throw Error("Choose different columns for the two languages.");
  const rows=[];
  for(let row=from;row<=to;row++){
    const cells=sheet.rows.get(row),term=String(cells?.get(target)?.value??"").trim(),meaning=native?String(cells?.get(native)?.value??"").trim():"";
    if(!term&&!meaning)continue;
    rows.push({row,term,meaning});
    if(rows.length>500)throw Error("Select no more than 500 non-empty rows at a time.");
  }
  return rows;
}
export function mountDrive(root,{zip,parse,readLessonFile,createLesson,createFlashcards,loadPDF=loadPDFJS}){
  const $=id=>root.querySelector("#"+id);
  const connect=$("diegoConnect"),disconnect=$("diegoDisconnect"),status=$("diegoStatus"),workspace=$("diegoWorkspace"),filesEl=$("diegoFiles"),crumbs=$("diegoCrumbs"),search=$("diegoSearch"),viewer=$("diegoViewer"),fileTitle=$("diegoFileTitle"),view=$("diegoPreview"),sheetTabs=$("diegoSheetTabs"),tools=$("diegoTools"),original=$("diegoOriginal"),importBtn=$("diegoImport"),rowControls=$("diegoRowControls"),rangeStart=$("diegoRowStart"),rangeEnd=$("diegoRowEnd"),zoom=$("diegoZoom"),pageInfo=$("diegoPageInfo"),prev=$("diegoPrev"),next=$("diegoNext"),result=$("diegoPreviewStatus"),full=$("diegoExpand");
  let token=null,expires=0,expiryTimer=null,epoch=0,request=null,oauth=null,folders=[],entries=[],roots=[],file=null,workbook=null,sheet=null,sheetIndex=-1,page=0,docText="",blobURL=null,active=false,expanded=false,oauthRequest=0,ready=false;
  const sheetLayouts=new Map(),resetLayout=$("diegoResetLayout"),flashBtn=$("diegoFlashcards");
  function showFlashButton(visible){if(flashBtn){flashBtn.classList.toggle("hidden",!visible||!createFlashcards);flashBtn.disabled=!visible||!sheetHasText;}}
  let pdf=null,pdfLoading=null,pdfRender=null,pdfRenderId=0,pdfPage=1,pdfCanvas=null;
  function closePDF(){
    ++pdfRenderId;
    if(pdfRender){try{pdfRender.cancel();}catch(_){}pdfRender=null;}
    const loading=pdfLoading;pdfLoading=null;pdf=null;pdfCanvas=null;pdfPage=1;
    if(loading){try{Promise.resolve(loading.destroy()).catch(()=>{});}catch(_){}}
    prev.textContent="Previous rows";next.textContent="Next rows";
  }
  function fitPDF(){
    if(!pdfCanvas)return;
    // At 100%, fit to the available width; higher zoom scrolls horizontally.
    const width=Math.max(120,(view.clientWidth||720)-24)*zoomScale();
    pdfCanvas.style.width=Math.round(width)+"px";
  }
  async function renderPDFPage(number,opId=epoch){
    if(!pdf||number<1||number>pdf.numPages)return;
    const current=pdf,attempt=++pdfRenderId;
    if(pdfRender){try{pdfRender.cancel();}catch(_){}pdfRender=null;}
    pdfPage=number;pdfCanvas=null;
    pageInfo.textContent="Page "+number+" of "+current.numPages;
    prev.disabled=number<=1;next.disabled=number>=current.numPages;
    view.replaceChildren(node("p","Rendering page "+number+"…","diego-empty muted"));
    const stillCurrent=()=>opId===epoch&&current===pdf&&attempt===pdfRenderId;
    try{
      const page=await current.getPage(number);if(!stillCurrent())return;
      const base=page.getViewport({scale:1}),viewport=page.getViewport({scale:pdfRenderScale(base)});
      const canvas=node("canvas","","diego-pdf-page");
      canvas.width=Math.max(1,Math.floor(viewport.width));canvas.height=Math.max(1,Math.floor(viewport.height));
      canvas.setAttribute("role","img");canvas.setAttribute("aria-label","PDF page "+number+" of "+current.numPages);
      const context=canvas.getContext("2d",{alpha:false});if(!context)throw Error("Canvas unavailable.");
      const task=page.render({canvasContext:context,viewport,background:"white"});
      pdfRender=task;await task.promise;if(!stillCurrent())return;
      pdfRender=null;pdfCanvas=canvas;view.replaceChildren(canvas);fitPDF();
      view.scrollTop=0;view.scrollLeft=0;
    }catch(e){
      if(stillCurrent()){pdfRender=null;view.replaceChildren(node("p","This PDF page could not be displayed. Try another page or Open original in Google Drive.","diego-empty"));}
    }
  }
  async function openPDF(bytes,op){
    const pdfjs=await loadPDF();if(!valid(op))return;
    const loading=pdfjs.getDocument({data:new Uint8Array(bytes),isEvalSupported:false,enableXfa:false});
    pdfLoading=loading;
    const documentPDF=await loading.promise;if(!valid(op)||pdfLoading!==loading)return;
    pdf=documentPDF;prev.textContent="Previous page";next.textContent="Next page";hide(tools,false);
    notice("Extracting lesson text…");
    // Render page one immediately; text extraction runs separately with a bounded
    // page count, without preventing scanned PDFs from being read visually.
    const firstPage=renderPDFPage(1,op.id);
    try{
      if(pdf.numPages>50){notice("PDF preview available. To create a lesson, use a PDF of 50 pages or fewer.");await firstPage;return;}
      const text=[];
      for(let n=1;n<=documentPDF.numPages;n++){
        const page=await documentPDF.getPage(n);if(!valid(op)||pdf!==documentPDF)return;
        const content=await page.getTextContent();if(!valid(op)||pdf!==documentPDF)return;
        text.push(content.items.map(x=>(x.str||"")+(x.hasEOL?"\n":" ")).join(""));
      }
      docText=text.join("\n\n");
      importBtn.disabled=!docText.trim();
      notice(docText.trim()?"Create a lesson from the PDF text.":"Image-only PDF: you can read it here, but creating a lesson requires selectable text (OCR).");
    }catch(_){if(valid(op)&&pdf===documentPDF)notice("PDF preview available; text extraction is unavailable for this file.");}
    await firstPage;
  }
  const columnInput=$("diegoColumns"),allColumns=$("diegoAllColumns"),columnHint=$("diegoColumnHint");
  const columnButtons=new Map();
  let sheetHasText=false;
  const defaultColumnHint="Click column letters or enter A, C:E.";
  function selectedColumns(){return parseColumns(columnInput?.value,sheet?.maxCol||1);}
  function updateColumns(){
    if(!columnInput||!sheet)return;
    let selected=null,error="";
    try{selected=selectedColumns();}catch(e){error=e.message;}
    columnInput.setAttribute("aria-invalid",String(!!error));
    columnHint.classList.toggle("invalid",!!error);
    columnHint.textContent=error||(selected?selected.size+" of "+sheet.maxCol+" columns selected · click letters to change.":defaultColumnHint);
    allColumns.disabled=!columnInput.value.trim();
    for(const [col,{header,button}] of columnButtons){
      const on=!!selected?.has(col);
      header.classList.toggle("diego-column-selected",on);
      button.setAttribute("aria-pressed",String(on));
    }
    importBtn.disabled=!!error||!sheetHasText;
  }
  function toggleColumn(col){
    if(!columnInput||!sheet)return;
    let selected;
    try{selected=selectedColumns();}catch(_){selected=null;}
    // Starting from the implicit "all" selection, click to keep just that column.
    selected=selected||new Set();
    if(selected.has(col))selected.delete(col);else selected.add(col);
    columnInput.value=formatColumns(selected);
    updateColumns();
  }
  if(columnInput){
    columnInput.oninput=updateColumns;
    allColumns.onclick=()=>{columnInput.value="";updateColumns();columnInput.focus();};
  }
  let stopResize=null;
  const dimensions=()=>{
    if(!sheetLayouts.has(sheetIndex))sheetLayouts.set(sheetIndex,{columns:new Map(),rows:new Map()});
    return sheetLayouts.get(sheetIndex);
  };
  const zoomScale=()=>Math.max(.1,Number(zoom.value)/100||1);
  function updateReset(){
    if(resetLayout)resetLayout.disabled=!sheet||!sheetLayouts.has(sheetIndex)||!(dimensions().columns.size||dimensions().rows.size);
  }
  function cancelResize(){const stop=stopResize;stopResize=null;stop?.();}
  function resizeHandle({axis,label,getSize,apply,fit}){
    const h=node("span","","diego-resize-handle diego-resize-"+axis);
    h.tabIndex=0;h.setAttribute("role","separator");h.setAttribute("aria-orientation",axis==="column"?"vertical":"horizontal");
    h.setAttribute("aria-label","Resize "+label);h.setAttribute("aria-valuemin",dimensionBounds[axis][0]);h.setAttribute("aria-valuemax",dimensionBounds[axis][1]);
    h.title=axis==="column"?"Drag to resize; double-click to fit contents":"Drag to resize row";
    const announce=size=>h.setAttribute("aria-valuenow",resizeDimension(axis,size));
    const change=raw=>{const size=resizeDimension(axis,raw);apply(size);announce(size);updateReset();};
    h.onfocus=()=>announce(getSize());
    h.onpointerdown=e=>{
      if(e.button!==0||e.isPrimary===false)return;
      e.preventDefault();e.stopPropagation();cancelResize();
      h.focus({preventScroll:true});
      const id=e.pointerId,start=axis==="column"?e.clientX:e.clientY,base=getSize(),scale=zoomScale();
      let prior=resizeDimension(axis,base),moved=false;
      view.classList.add(axis==="column"?"diego-resizing-column":"diego-resizing-row");
      const move=ev=>{
        if(ev.pointerId!==id)return;
        const pos=axis==="column"?ev.clientX:ev.clientY;
        if(!moved&&Math.abs(pos-start)<2)return;
        moved=true;const next=resizeDimension(axis,base+(pos-start)/scale);
        if(next!==prior){prior=next;change(next);}
      };
      const finish=ev=>{if(ev.pointerId===id)cancelResize();};
      stopResize=()=>{
        document.removeEventListener("pointermove",move);document.removeEventListener("pointerup",finish);document.removeEventListener("pointercancel",finish);
        h.removeEventListener("lostpointercapture",finish);
        if(h.hasPointerCapture?.(id))h.releasePointerCapture(id);
        view.classList.remove("diego-resizing-column","diego-resizing-row");
      };
      document.addEventListener("pointermove",move);document.addEventListener("pointerup",finish);document.addEventListener("pointercancel",finish);
      h.addEventListener("lostpointercapture",finish);
      try{h.setPointerCapture(id);}catch(_){/* document listeners handle unsupported capture */}
    };
    if(fit)h.ondblclick=e=>{e.preventDefault();e.stopPropagation();cancelResize();change(fit());};
    h.onkeydown=e=>{
      const direction=axis==="column"?({ArrowLeft:-1,ArrowRight:1})[e.key]:({ArrowUp:-1,ArrowDown:1})[e.key];
      if(direction){e.preventDefault();e.stopPropagation();change(getSize()+direction*(e.shiftKey?24:8));}
      else if(fit&&e.key==="Enter"){e.preventDefault();e.stopPropagation();change(fit());}
      else if(e.key==="Escape"&&stopResize){e.preventDefault();e.stopPropagation();cancelResize();}
    };
    return h;
  }
  const hide=(el,v)=>el.classList.toggle("hidden",v);
  function message(msg){status.textContent=msg;}
  function notice(msg){result.textContent=msg;}
  function startOperation(){request?.abort();request=new AbortController();return {id:++epoch,signal:request.signal};}
  const valid=op=>op.id===epoch&&!op.signal.aborted;
  function closePreview(){
    cancelResize();closePDF();sheetLayouts.clear();columnButtons.clear();sheetHasText=false;showFlashButton(false);
    if(columnInput){columnInput.value="";columnInput.setAttribute("aria-invalid","false");columnHint.textContent=defaultColumnHint;columnHint.classList.remove("invalid");allColumns.disabled=true;}
    if(resetLayout){hide(resetLayout,true);resetLayout.disabled=true;}
    if(expanded){expanded=false;viewer.classList.remove("diego-expanded");full.textContent="Expand";document.body.classList.remove("diego-view-open");}
    if(blobURL)URL.revokeObjectURL(blobURL);blobURL=null;file=null;workbook=null;sheet=null;sheetIndex=-1;docText="";
    view.replaceChildren();sheetTabs.replaceChildren();hide(viewer,true);hide(rowControls,true);hide(tools,true);importBtn.disabled=true;original.removeAttribute("href");fileTitle.textContent="";notice("");
  }
  function clearSession(revoke=false){
    ++oauthRequest;startOperation();clearTimeout(expiryTimer);const prior=token;token=null;expires=0;closePreview();folders=[];entries=[];roots=[];filesEl.replaceChildren();crumbs.replaceChildren();search.value="";hide(workspace,true);hide(disconnect,true);hide(connect,false);connect.disabled=false;connect.textContent="Connect Google Drive";
    if(revoke&&prior)try{oauth?.revoke(prior,()=>{});}catch(_){}
  }
  function expired(){clearSession();message("Your Google Drive session expired. Connect again to continue.");}
  async function api(path,params,signal,bytes=false){
    if(!token||Date.now()>=expires){expired();throw Error("Please connect Google Drive again.");}
    const url=new URL("https://www.googleapis.com/drive/v3/"+path);
    for(const [key,value] of Object.entries(params||{}))url.searchParams.set(key,value);
    const response=await fetch(url,{headers:{Authorization:"Bearer "+token},signal,cache:"no-store",credentials:"omit",redirect:"error",referrerPolicy:"no-referrer"});
    if(response.status===401){expired();throw Error("Google Drive session expired.");}
    if(!response.ok)throw Error(response.status===403?"Google Drive did not allow access to this item. Check its sharing permissions.": "Google Drive could not complete this request ("+response.status+").");
    if(!bytes)return response.json();
    if(+response.headers.get("content-length")>limit)throw Error("This file is too large for Lola’s preview. Open the original in Google Drive.");
    if(!response.body){const b=await response.arrayBuffer();if(b.byteLength>limit)throw Error("File exceeds 10 MB.");return b;}
    const reader=response.body.getReader(),chunks=[];let size=0;
    try{while(true){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit)throw Error("File exceeds the 10 MB preview limit.");chunks.push(value);}}finally{await reader.cancel().catch(()=>{});}
    const out=new Uint8Array(size);let offset=0;for(const c of chunks){out.set(c,offset);offset+=c.length;}return out.buffer;
  }
  async function list(q,signal){
    const found=[];let pageToken;
    do{const data=await api("files",{q,fields:"nextPageToken,files(id,name,mimeType,size,modifiedTime)",pageSize:"100",orderBy:"folder,name_natural",supportsAllDrives:"true",includeItemsFromAllDrives:"true",...(pageToken?{pageToken}:{})},signal);
      found.push(...(data.files||[]));pageToken=data.nextPageToken;
      if(found.length>5000)throw Error("This folder is too large to list. Open it in Google Drive.");
    }while(pageToken);
    return found;
  }
  function renderEntries(items=entries){
    filesEl.replaceChildren();
    const query=search.value.trim().toLocaleLowerCase(),visible=items.filter(f=>f.name.toLocaleLowerCase().includes(query));
    if(!visible.length){filesEl.append(node("p",query?"No matching files in this folder.":"This folder is empty.","muted diego-empty"));return;}
    for(const f of visible){
      const kind=fileKind(f),b=button("",()=>kind==="Folder"?openFolder(f):openFile(f),"diego-file");
      if(file?.id===f.id)b.classList.add("selected");
      const icon=node("span",({Folder:"▰",Spreadsheet:"▦",Document:"▤",PDF:"▧",Image:"◫",File:"▤"})[kind],"diego-file-icon");icon.setAttribute("aria-hidden","true");
      const line=node("span","","diego-file-label");line.append(node("strong",f.name),node("small",kind,"muted"));b.append(icon,line,node("span","›","diego-file-arrow"));filesEl.append(b);
    }
  }
  function renderCrumbs(){
    crumbs.replaceChildren();crumbs.append(button("Diego’s Classes",()=>findRoots(),"diego-breadcrumb"));
    folders.forEach((folder,i)=>{crumbs.append(node("span","/","muted"));const b=button(folder.name,()=>openFolder(folder,i),"diego-breadcrumb");if(i===folders.length-1){b.setAttribute("aria-current","location");b.disabled=true;}crumbs.append(b);});
  }
  async function findRoots(){
    const op=startOperation();closePreview();folders=[];entries=[];search.value="";renderCrumbs();filesEl.replaceChildren();message("Finding Diego’s Classes…");
    try{
      const matches=await list("trashed = false and mimeType = "+qstr(FOLDER)+" and ("+ROOT_NAMES.map(n=>"name = "+qstr(n)).join(" or ")+")",op.signal);
      if(!valid(op))return;roots=matches;
      if(matches.length===1){await openFolder(matches[0],0);return;}
      entries=matches;renderEntries();message(matches.length?"Choose the Diego’s Classes folder.":"No Diego’s Classes folder found in this Google account. Check the folder name and account, then reconnect.");
    }catch(e){if(valid(op))message(e.message);}
  }
  async function openFolder(folder,index=folders.length){
    const op=startOperation();closePreview();folders=folders.slice(0,index).concat(folder);search.value="";entries=[];renderCrumbs();filesEl.replaceChildren();message("Loading folder…");
    try{const items=await list("trashed = false and "+qstr(folder.id)+" in parents",op.signal);if(!valid(op))return;entries=items;renderEntries();message(items.length+" "+(items.length===1?"item":"items")+" · read-only");}
    catch(e){if(valid(op))message(e.message);}
  }
  function setZoom(){if(pdf){fitPDF();return;}const table=view.querySelector("table");if(table)table.style.zoom=zoom.value/100;else if(view.firstElementChild)view.firstElementChild.style.zoom=zoom.value/100;}
  function grid({preserveScroll=false}={}){
    if(!sheet)return;
    cancelResize();
    const oldTop=view.scrollTop,oldLeft=view.scrollLeft;
    columnButtons.clear();
    const start=page*100+1,end=Math.min(sheet.maxRow,start+99),layout=dimensions();
    const table=node("table","","diego-grid");table.setAttribute("aria-label",sheet.name+" spreadsheet");
    const cols=node("colgroup"),rowNumberCol=node("col"),colElements=new Map(),rowElements=new Map(),rowCells=new Map(),baseHeights=new Map();
    rowNumberCol.style.width="40px";cols.append(rowNumberCol);
    const columnWidth=c=>layout.columns.get(c)??sheet.widths.get(c)??100;
    let tableWidth=40;
    for(let c=1;c<=sheet.maxCol;c++){
      const col=node("col"),width=columnWidth(c);col.style.width=width+"px";tableWidth+=width;cols.append(col);colElements.set(c,col);
    }
    table.style.width=tableWidth+"px";table.append(cols);
    function applyColumn(c,width){
      const prior=columnWidth(c);layout.columns.set(c,width);colElements.get(c).style.width=width+"px";
      tableWidth+=width-prior;table.style.width=tableWidth+"px";
    }
    let measuringCanvas;
    function autoFit(c){
      const ctx=(measuringCanvas||(measuringCanvas=document.createElement("canvas"))).getContext("2d");
      const fontFamily=getComputedStyle(table).fontFamily||"sans-serif";
      return fitColumnWidth(sheet,c,(text,style)=>{
        const size=style.size?style.size*4/3:13;
        if(!ctx)return text.length*size*.6;
        ctx.font=(style.italic?"italic ":"")+(style.bold?"700 ":"400 ")+size+"px "+fontFamily;
        return ctx.measureText(text).width;
      });
    }
    const head=node("thead"),hr=node("tr");hr.append(node("th","#"));
    for(let c=1;c<=sheet.maxCol;c++){
      const th=node("th",columnInput?"":columnName(c));th.scope="col";
      const handle=resizeHandle({axis:"column",label:"column "+columnName(c),getSize:()=>columnWidth(c),apply:width=>applyColumn(c,width),fit:()=>autoFit(c)});
      handle.setAttribute("aria-valuenow",columnWidth(c));th.append(handle);
      if(columnInput){
        th.classList.add("diego-selectable-column");
        const label=columnName(c),select=button(label,()=>toggleColumn(c),"diego-column-select");
        select.title="Include column "+label+" in lesson";
        select.setAttribute("aria-label","Select column "+label);
        select.setAttribute("aria-pressed","false");
        columnButtons.set(c,{header:th,button:select});th.append(select);
      }
      hr.append(th);
    }
    head.append(hr);table.append(head);
    const body=node("tbody");
    // A merge intersecting the current row window is represented by a single clipped cell.
    const merges=new Map(),covered=new Set(),allCells=[];
    for(const m of sheet.merges){const first=Math.max(start,m.row),last=Math.min(end,m.endRow);if(first>last)continue;merges.set(first+":"+m.col,{...m,first,last});for(let r=first;r<=last;r++)for(let c=m.col;c<=m.endCol;c++)if(r!==first||c!==m.col)covered.add(r+":"+c);}
    function measureRows(){
      for(const [r,tr] of rowElements){
        if(!layout.rows.has(r))baseHeights.set(r,Math.max(dimensionBounds.row[0],tr.getBoundingClientRect().height/zoomScale()||sheet.heights.get(r)||24));
      }
    }
    function heightFor(r){return layout.rows.get(r)??baseHeights.get(r)??sheet.heights.get(r)??24;}
    function capCell(record){
      let total=0,adjusted=false;
      for(let r=record.first;r<=record.last;r++){total+=heightFor(r);if(layout.rows.has(r))adjusted=true;}
      record.inner.style.maxHeight=adjusted?Math.max(0,total-11)+"px":"";
      record.inner.style.overflow=adjusted?"hidden":"";
    }
    function applyRow(r,height){
      layout.rows.set(r,height);const tr=rowElements.get(r);tr.style.height=height+"px";
      for(const record of rowCells.get(r)||[])capCell(record);
    }
    for(let r=start;r<=end;r++){
      const tr=node("tr");rowElements.set(r,tr);
      const originalHeight=layout.rows.get(r)??sheet.heights.get(r);
      if(originalHeight!=null)tr.style.height=originalHeight+"px";
      const rowHead=node("th",String(r));rowHead.scope="row";
      const handle=resizeHandle({axis:"row",label:"row "+r,getSize:()=>{measureRows();return layout.rows.get(r)??baseHeights.get(r)??24;},apply:height=>applyRow(r,height)});
      handle.setAttribute("aria-valuenow",resizeDimension("row",originalHeight??24));rowHead.append(handle);tr.append(rowHead);
      for(let c=1;c<=sheet.maxCol;c++){
        const key=r+":"+c;if(covered.has(key))continue;
        const m=merges.get(key),cell=sheet.rows.get(m?.row||r)?.get(c);const td=node("td"),inner=node("div",cell?.value||"","diego-cell-content");td.append(inner);
        if(m){td.rowSpan=m.last-m.first+1;td.colSpan=m.endCol-m.col+1;}
        const s=cell?.style||{};if(s.bold)td.style.fontWeight="700";if(s.italic)td.style.fontStyle="italic";if(s.underline)td.style.textDecoration="underline";if(s.color)td.style.color=s.color;if(s.background)td.style.backgroundColor=s.background;if(s.size)td.style.fontSize=s.size+"pt";if(["left","right","center","justify"].includes(s.align))td.style.textAlign=s.align;if(["top","center","bottom"].includes(s.vertical))td.style.verticalAlign=s.vertical==="center"?"middle":s.vertical;if(s.wrap)td.style.whiteSpace="pre-wrap";
        const record={inner,first:r,last:m?.last??r};allCells.push(record);
        for(let rr=record.first;rr<=record.last;rr++){if(!rowCells.has(rr))rowCells.set(rr,[]);rowCells.get(rr).push(record);}
        // Cap already customised rows before they are measured, including merged cells.
        if(layout.rows.size)capCell(record);
        tr.append(td);
      }body.append(tr);
    }
    table.append(body);view.replaceChildren(table);setZoom();
    if(layout.rows.size){measureRows();for(const record of allCells)capCell(record);}
    view.scrollTop=preserveScroll?oldTop:0;view.scrollLeft=preserveScroll?oldLeft:0;
    pageInfo.textContent="Rows "+start+"–"+end+" of "+sheet.maxRow;prev.disabled=page===0;next.disabled=end>=sheet.maxRow;updateReset();updateColumns();
  }
  async function selectSheet(index,opId=epoch){
    const current=workbook;if(!current)return;
    const attempt=++sheetSelectCounter;
    cancelResize();showFlashButton(false);hide(tools,true);hide(rowControls,true);if(resetLayout)hide(resetLayout,true);importBtn.disabled=true;view.replaceChildren(node("p","Opening worksheet…","diego-empty muted"));
    try{
      const data=await current.sheet(index);
      if(opId!==epoch||current!==workbook||attempt!==sheetSelectCounter)return;
      sheet=data;sheetIndex=index;page=0;rangeStart.value=1;rangeEnd.value=sheet.maxRow;rangeStart.max=rangeEnd.max=sheet.maxRow;
      if(columnInput)columnInput.value="";
      sheetHasText=!!sheetText(sheet);showFlashButton(true);
      for(const b of sheetTabs.querySelectorAll("button")){const active=+b.dataset.sheet===index;b.classList.toggle("active",active);b.setAttribute("aria-selected",String(active));}
      hide(tools,false);hide(rowControls,false);if(resetLayout)hide(resetLayout,false);importBtn.disabled=!sheetHasText;notice(sheet.truncated?"Preview limited to 10,000 rows and 200 columns. Open the original for the full file.":"Read-only preview; charts, images and advanced Excel formatting may differ. Open the original for exact formatting.");grid();
    }catch(e){if(opId===epoch&&attempt===sheetSelectCounter){sheet=null;view.replaceChildren(node("p",e.message,"diego-empty"));notice("Open the original in Google Drive.");}}
  }
  let sheetSelectCounter=0;
  async function openFile(f){
    const op=startOperation();closePreview();file=f;renderEntries();hide(viewer,false);fileTitle.textContent=f.name;original.href="https://drive.google.com/open?id="+encodeURIComponent(f.id);view.replaceChildren(node("p","Loading preview…","diego-empty muted"));zoom.value=100;$("diegoZoomValue").textContent="100%";
    const kind=fileKind(f);
    try{
      if(f.size&&+f.size>limit)throw Error("This file exceeds the 10 MB preview limit. Open the original in Google Drive.");
      if(kind==="Spreadsheet"){
        const bytes=await api("files/"+encodeURIComponent(f.id)+(f.mimeType===SHEET?"/export":""),f.mimeType===SHEET?{mimeType:XLSX}:{alt:"media",supportsAllDrives:"true"},op.signal,true);
        if(!valid(op))return;const wb=await openWorkbook(new Uint8Array(bytes),zip,parse);if(!valid(op))return;
        workbook=wb;sheetTabs.replaceChildren();wb.sheets.forEach((s,i)=>{const b=button(s.name,()=>selectSheet(i),"diego-sheet-tab");b.dataset.sheet=i;b.setAttribute("role","tab");b.setAttribute("aria-selected","false");sheetTabs.append(b);});await selectSheet(0,op.id);
      }else if(kind==="Document"||kind==="PDF"||kind==="Image"){
        const bytes=await api("files/"+encodeURIComponent(f.id)+(f.mimeType===DOC?"/export":""),f.mimeType===DOC?{mimeType:"text/plain"}:{alt:"media",supportsAllDrives:"true"},op.signal,true);
        if(!valid(op))return;
        if(kind==="PDF"){
          try{await openPDF(bytes,op);}
          catch(_){if(valid(op)){closePDF();hide(tools,true);view.replaceChildren(node("p","This PDF could not be opened here. It may be protected, damaged, or the PDF renderer could not load. Use Open original in Google Drive.","diego-empty"));notice("");}}
        }else if(kind==="Image"){
          blobURL=URL.createObjectURL(new Blob([bytes],{type:f.mimeType}));
          const el=node("img");el.src=blobURL;el.alt=f.name;view.replaceChildren(el);
        }else{
          const content=f.mimeType===DOC?new TextDecoder().decode(bytes):await readLessonFile(new File([bytes],f.name,{type:f.mimeType}));
          if(!valid(op))return;docText=content;view.replaceChildren(node("pre",docText,"diego-document"));importBtn.disabled=!docText.trim();notice("Text preview; open the original for the full document layout.");
        }
        if(valid(op))setZoom();
      }else throw Error("No in-app preview for this file type. Open the original in Google Drive.");
    }catch(e){if(valid(op)){view.replaceChildren(node("p",e.message,"diego-empty"));notice("");}}
  }
  async function prepare(){
    if(ready)return;connect.disabled=true;message("Loading Google connection…");
    try{oauth=await loadGIS();ready=true;connect.disabled=false;message("Connect your Google Drive once to browse your private class files.");}
    catch(e){connect.disabled=false;connect.textContent="Retry Google connection";message(e.message);}
  }
  connect.onclick=()=>{
    if(!ready){prepare();return;}
    const session=++oauthRequest;connect.disabled=true;message("Waiting for Google consent…");
    const client=oauth.initTokenClient({client_id:CLIENT_ID,scope:SCOPE,include_granted_scopes:false,
      callback:response=>{
        if(session!==oauthRequest||!active)return;connect.disabled=false;
        if(response.error||!response.access_token||!oauth.hasGrantedAllScopes(response,SCOPE)){message("Google Drive access was not granted. Try connecting again.");return;}
        token=response.access_token;expires=Date.now()+Math.max(1,Number(response.expires_in)||3600)*1000;clearTimeout(expiryTimer);expiryTimer=setTimeout(expired,Math.max(0,expires-Date.now()));
        hide(connect,true);hide(disconnect,false);hide(workspace,false);findRoots();
      },
      error_callback:()=>{if(session===oauthRequest){connect.disabled=false;message("Google sign-in was cancelled or blocked. Try connecting again.");}}
    });
    try{client.requestAccessToken({prompt:"select_account"});}catch(_){connect.disabled=false;message("Google sign-in could not open. Allow pop-ups and retry.");}
  };
  disconnect.onclick=()=>{clearSession(true);message("Disconnected from Google Drive.");};
  search.oninput=()=>renderEntries();
  $("diegoRefresh").onclick=()=>folders.length?openFolder(folders[folders.length-1],folders.length-1):findRoots();
  $("diegoClosePreview").onclick=()=>{startOperation();closePreview();renderEntries();};
  if(resetLayout)resetLayout.onclick=()=>{if(!sheet)return;cancelResize();sheetLayouts.delete(sheetIndex);grid({preserveScroll:true});};
  zoom.oninput=()=>{cancelResize();setZoom();$("diegoZoomValue").textContent=zoom.value+"%";};
  prev.onclick=()=>{if(pdf){return renderPDFPage(pdfPage-1);}if(page>0){page--;grid();}};next.onclick=()=>{if(pdf){return renderPDFPage(pdfPage+1);}if(sheet&&(page+1)*100<sheet.maxRow){page++;grid();}};
  full.onclick=()=>{cancelResize();expanded=!expanded;viewer.classList.toggle("diego-expanded",expanded);document.body.classList.toggle("diego-view-open",expanded);full.textContent=expanded?"Exit expanded view":"Expand";if(pdf)fitPDF();};
  if(globalThis.ResizeObserver){const observer=new ResizeObserver(()=>{if(pdfCanvas)fitPDF();});observer.observe(view);}
  document.addEventListener("keydown",e=>{if(expanded&&e.key==="Escape"){e.preventDefault();full.click();}});
  importBtn.onclick=()=>{
    if(!file)return;
    let content=docText,title=file.name.replace(/\.[^.]+$/,"");
    if(sheet){const from=Number(rangeStart.value),to=Number(rangeEnd.value);if(!Number.isInteger(from)||!Number.isInteger(to)||from<1||to<from||to>sheet.maxRow){notice("Enter a valid row range (1–"+sheet.maxRow+").");return;}let columns;try{columns=selectedColumns();}catch(e){notice(e.message);columnInput?.focus();return;}content=sheetText(sheet,from,to,columns);title+=" · "+sheet.name;}
    else{const selection=window.getSelection();if(selection?.toString().trim()&&view.contains(selection.anchorNode)&&view.contains(selection.focusNode))content=selection.toString();}
    if(!content.trim()){notice("No readable text in this selection.");return;}
    if(content.length>200000){notice("Select fewer rows or columns, or a smaller section (maximum 200,000 characters).");return;}
    createLesson({title,text:content.trim()});
  };
  if(flashBtn)flashBtn.onclick=()=>{
    if(!file||!sheet||flashBtn.disabled||!createFlashcards)return;
    const from=Number(rangeStart.value),to=Number(rangeEnd.value);
    if(!Number.isInteger(from)||!Number.isInteger(to)||from<1||to<from||to>sheet.maxRow){notice("Enter a valid row range (1–"+sheet.maxRow+").");return;}
    let selected;try{selected=selectedColumns();}catch(e){notice(e.message);columnInput?.focus();return;}
    const snapshot=sheet;
    createFlashcards({title:file.name+" · "+sheet.name,from,to,maxRow:sheet.maxRow,maxCol:sheet.maxCol,selected:[...(selected||[])].sort((a,b)=>a-b),getRows:(a,b,c,d)=>extractFlashcardRows(snapshot,a,b,c,d)});
  };
  return {show(){active=true;prepare();},hide(){active=false;cancelResize();if(expanded)full.click();if(!token&&ready){++oauthRequest;connect.disabled=false;}},reset(){clearSession();message("Connect your Google Drive to access your class files.");}};
}
