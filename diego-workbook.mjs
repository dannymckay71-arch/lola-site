// Read-only OOXML workbook preview. The existing app supplies its bounded ZIP reader.
const nodes=(node,name)=>node?[...node.getElementsByTagNameNS("*",name)]:[];
const one=(node,name)=>nodes(node,name)[0];
const children=(node,name)=>node?[...node.children].filter(x=>x.localName===name):[];
const number=(value,fallback)=>value==null||value===""?fallback:Number.isFinite(+value)?+value:fallback;
export function cellAddress(ref){
  const m=/^\$?([A-Z]+)\$?(\d+)$/i.exec(ref||"");
  if(!m)return null;
  const col=[...m[1].toUpperCase()].reduce((n,c)=>n*26+c.charCodeAt(0)-64,0);
  return {col,row:+m[2]};
}
export function columnName(n){let out="";while(n>0){n--;out=String.fromCharCode(65+n%26)+out;n=Math.floor(n/26);}return out;}
const color=node=>{
  const raw=node?.getAttribute("rgb");return raw&&/^(?:[0-9a-f]{6}|[0-9a-f]{8})$/i.test(raw)?"#"+raw.slice(-6):null;
};
function textOf(node){return nodes(node,"t").filter(t=>t.parentElement?.localName!=="rPh").map(t=>t.textContent).join("");}
function workbookPath(path){
  const parts=(path.startsWith("/")?path.slice(1):"xl/"+path).split("/"),out=[];
  for(const p of parts){if(p==="..")out.pop();else if(p&&p!==".")out.push(p);}
  const result=out.join("/");
  if(!result.startsWith("xl/worksheets/")||!result.endsWith(".xml"))throw Error("Unsupported worksheet path.");
  return result;
}
function buildStyles(doc){
  const fonts=children(one(doc,"fonts"),"font"),fills=children(one(doc,"fills"),"fill"),xfs=children(one(doc,"cellXfs"),"xf");
  const formats=new Map(nodes(doc,"numFmt").map(x=>[+x.getAttribute("numFmtId"),x.getAttribute("formatCode")]));
  return xfs.map(x=>{
    const font=fonts[+x.getAttribute("fontId")],fill=one(fills[+x.getAttribute("fillId")],"patternFill"),a=one(x,"alignment");
    return {bold:!!one(font,"b"),italic:!!one(font,"i"),underline:!!one(font,"u"),
      color:color(one(font,"color")),background:fill?.getAttribute("patternType")==="solid"?color(one(fill,"fgColor")):null,
      size:Math.min(32,Math.max(8,number(one(font,"sz")?.getAttribute("val"),11))),
      align:a?.getAttribute("horizontal"),vertical:a?.getAttribute("vertical"),wrap:a?.getAttribute("wrapText")==="1",
      formatId:+x.getAttribute("numFmtId"),format:formats.get(+x.getAttribute("numFmtId"))||""};
  });
}
function formatValue(value,type,style,date1904){
  if(type==="b")return value==="1"?"TRUE":"FALSE";
  if(type&&type!=="n"||value===""||!Number.isFinite(+value))return value;
  const id=style?.formatId,fmt=style?.format||"",n=+value;
  if(id===9||id===10||fmt.includes("%"))return (n*100).toFixed(id===10||fmt.includes(".00")?2:0)+"%";
  if([14,15,16,17,22].includes(id)||/[dy]{2}/i.test(fmt.replace(/"[^"]*"/g,""))){
    const millis=(n+(date1904?1462:0)-25569-(n<60&&!date1904?-1:0))*86400000;
    if(Math.abs(millis)<8.64e15)return new Date(millis).toISOString().slice(0,10);
  }
  if(id===2||id===4)return n.toFixed(2);
  return value;
}
export async function openWorkbook(bytes,zip,parse){
  const get=await zip(bytes);
  const xml=async path=>parse(await get(path));
  const wb=await xml("xl/workbook.xml"),rels=await xml("xl/_rels/workbook.xml.rels");
  if(!wb||!rels)throw Error("This file is not a supported Excel workbook.");
  const paths=new Map(nodes(rels,"Relationship").filter(r=>r.getAttribute("TargetMode")!=="External").map(r=>[r.getAttribute("Id"),r.getAttribute("Target")]));
  const sheets=nodes(wb,"sheet").filter(s=>!["hidden","veryHidden"].includes(s.getAttribute("state"))).flatMap(s=>{
    const id=s.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships","id")||s.getAttribute("r:id"),path=paths.get(id);
    return path?[{name:s.getAttribute("name")||"Sheet",path:workbookPath(path)}]:[];
  });
  if(!sheets.length)throw Error("No visible worksheets found.");
  const shared=nodes(await xml("xl/sharedStrings.xml"),"si").map(textOf),styles=buildStyles(await xml("xl/styles.xml"));
  const date1904=one(wb,"workbookPr")?.getAttribute("date1904")==="1";
  return {sheets,async sheet(index){
    const meta=sheets[index];if(!meta)throw Error("Worksheet not found.");
    const doc=await xml(meta.path);if(!doc)throw Error("Worksheet could not be read.");
    const rows=new Map(),widths=new Map(),heights=new Map(),merges=[];
    let maxRow=1,maxCol=1,truncated=false;
    // Keep preview sizes bounded even when a spreadsheet has formatting for millions of cells.
    const rowLimit=10000,colLimit=200;
    for(const r of nodes(doc,"row")){
      const row=+r.getAttribute("r");if(!Number.isInteger(row)||row<1)continue;
      if(row>rowLimit){if(nodes(r,"v").length||nodes(r,"is").length)truncated=true;continue;}
      if(r.hasAttribute("ht"))heights.set(row,Math.max(18,Math.min(300,+r.getAttribute("ht")*1.333)));
      const cells=new Map();
      for(const c of children(r,"c")){
        const address=cellAddress(c.getAttribute("r"));if(!address)continue;
        const type=c.getAttribute("t"),raw=one(c,"v")?.textContent??"",style=styles[+c.getAttribute("s")]||{};
        const value=type==="s"?(shared[+raw]??""):type==="inlineStr"?textOf(c):formatValue(raw,type,style,date1904);
        if(address.col>colLimit){if(value)truncated=true;continue;}
        // Include formatted cells within the bounded used range.
        if(value!==""||c.hasAttribute("s")){cells.set(address.col,{value,style});maxRow=Math.max(maxRow,row);maxCol=Math.max(maxCol,address.col);}
      }
      if(cells.size)rows.set(row,cells);
    }
    for(const c of nodes(doc,"col")){
      const from=Math.max(1,+c.getAttribute("min")),to=Math.min(colLimit,+c.getAttribute("max"));
      const width=Math.min(720,Math.max(38,number(c.getAttribute("width"),13)*7+5));
      if(Number.isFinite(from)&&Number.isFinite(to))for(let i=from;i<=to;i++)widths.set(i,width);
    }
    for(const m of nodes(doc,"mergeCell")){
      const [a,b]=m.getAttribute("ref")?.split(":").map(cellAddress)||[];
      if(!a||!b||a.row>rowLimit||a.col>colLimit)continue;
      if(b.row>rowLimit||b.col>colLimit)truncated=true;
      const endRow=Math.min(b.row,rowLimit),endCol=Math.min(b.col,colLimit);
      if(endRow<a.row||endCol<a.col)continue;
      merges.push({row:a.row,col:a.col,endRow,endCol});
      maxRow=Math.max(maxRow,endRow);maxCol=Math.max(maxCol,endCol);
    }
    return {name:meta.name,rows,widths,heights,merges,maxRow,maxCol,truncated};
  }};
}
// Blank means all columns. Explicit Excel letters/ranges allow non-contiguous selections.
export function parseColumns(value,maxCol){
  const input=String(value??"").trim().toUpperCase();
  if(!input)return null;
  const selected=new Set(),invalid=()=>Error("Enter column letters or ranges from A to "+columnName(maxCol)+" (e.g. A, C or A:C).");
  const index=letters=>[...letters].reduce((n,c)=>n*26+c.charCodeAt(0)-64,0);
  for(const part of input.split(",")){
    const m=/^([A-Z]{1,3})(?:\s*[:–-]\s*([A-Z]{1,3}))?$/.exec(part.trim());
    if(!m)throw invalid();
    const from=index(m[1]),to=index(m[2]||m[1]);
    if(from<1||to<from||to>maxCol)throw invalid();
    for(let col=from;col<=to;col++)selected.add(col);
  }
  return selected;
}
export function formatColumns(selected){
  if(!selected?.size)return "";
  const ordered=[...selected].sort((a,b)=>a-b),parts=[];
  let first=ordered[0],last=first;
  const add=()=>parts.push(first===last?columnName(first):columnName(first)+":"+columnName(last));
  for(const col of ordered.slice(1)){
    if(col===last+1)last=col;else{add();first=last=col;}
  }
  add();return parts.join(", ");
}
export function sheetText(sheet,from=1,to=sheet.maxRow,columns=null){
  const result=[];
  for(const [row,cells] of [...sheet.rows].sort((a,b)=>a[0]-b[0])){
    if(row<from||row>to)continue;
    const line=[...cells].sort((a,b)=>a[0]-b[0]).filter(([col])=>columns===null||columns.has(col)).map(([,cell])=>cell.value.trim()).filter(Boolean).join("   ");
    if(line)result.push(line);
  }
  return result.join("\n");
}
