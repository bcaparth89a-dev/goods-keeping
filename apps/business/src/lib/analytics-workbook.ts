import { strToU8, zipSync } from "fflate";

const spreadsheet = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const relationship = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const packageRelationship = "http://schemas.openxmlformats.org/package/2006/relationships";
const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const escapeXml = (value: string) => value.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g,"")
  .replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");

type WorkbookOptions = { name?:string; orientation?:"portrait"|"landscape"; formats?:Record<string,{tone?:string;total?:boolean}>;
  filter?:boolean };
export function analyticsWorkbook(rows: (string|number)[][], headingIndex: number, options:WorkbookOptions={}) {
  const sheet = rows.map((cells,index) => {
    const line = cells.map((value,column) => {
      const ref = " r=\"" + String.fromCharCode(65+column) + (index+1) + "\"";
      const format=options.formats?.[index+":"+column];
      const tone=format?.tone==="financial-incoming"?1:format?.tone==="financial-outgoing"?2:0;
      const style = format?.tone ? ' s="'+(2+tone+(format.total?3:0))+'"'
        : index===0||index===headingIndex||format?.total ? ' s="1"' : "";
      return typeof value==="number"
        ? "<c"+ref+style+"><v>"+value+"</v></c>"
        : "<c"+ref+style+' t="inlineStr"><is><t xml:space="preserve">'+escapeXml(value)+"</t></is></c>";
    }).join("");
    return '<row r="'+(index+1)+'">'+line+"</row>";
  }).join("");
  const headerRow=headingIndex+1;
  const lastColumn=String.fromCharCode(64+rows[headingIndex].length);
  const sheetName=(options.name??"Analytics").replace(/[\[\]:*?/\\]/g," ").replaceAll('"',"").replaceAll("'","").slice(0,31)||"Report";
  const numberStyles=[0,2,3,1,4,5].map(fontId=>
    '<xf numFmtId="164" fontId="'+fontId+'" fillId="0" borderId="0" xfId="0" applyFont="1" applyNumberFormat="1"/>').join("");
  const files = {
    "[Content_Types].xml": '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'+
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'+
      '<Default Extension="xml" ContentType="application/xml"/>'+
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'+
      '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'+
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
    "_rels/.rels": '<Relationships xmlns="'+packageRelationship+'"><Relationship Id="rId1" Type="'+relationship+'/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    "xl/workbook.xml": '<workbook xmlns="'+spreadsheet+'" xmlns:r="'+relationship+'"><sheets><sheet name="'+escapeXml(sheetName)+'" sheetId="1" r:id="rId1"/></sheets></workbook>',
    "xl/_rels/workbook.xml.rels": '<Relationships xmlns="'+packageRelationship+'"><Relationship Id="rId1" Type="'+relationship+
      '/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="'+relationship+'/styles" Target="styles.xml"/></Relationships>',
    "xl/worksheets/sheet1.xml": '<worksheet xmlns="'+spreadsheet+'"><sheetViews><sheetView workbookViewId="0">'+
      '<pane ySplit="'+headerRow+'" topLeftCell="A'+(headerRow+1)+'" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'+
      '<cols><col min="1" max="'+rows[headingIndex].length+'" width="24" customWidth="1"/></cols><sheetData>'+sheet+'</sheetData>'+
      (options.filter===false?'':'<autoFilter ref="A'+headerRow+':'+lastColumn+rows.length+'"/>')+
      '<pageMargins left="0.55" right="0.55" top="0.63" bottom="0.63" header="0.25" footer="0.25"/>'+
      '<pageSetup paperSize="9" orientation="'+(options.orientation??"portrait")+'"/></worksheet>',
    "xl/styles.xml": '<styleSheet xmlns="'+spreadsheet+'"><numFmts count="1"><numFmt numFmtId="164" formatCode="&quot;₹&quot;#,##0.00;(&quot;₹&quot;#,##0.00)"/></numFmts>'+
      '<fonts count="6"><font><sz val="11"/><name val="Calibri"/></font>'+
      '<font><b/><sz val="11"/><color rgb="FF133958"/><name val="Calibri"/></font>'+
      ["FF15803D","FFB91C1C","FF15803D","FFB91C1C"].map((color,index)=>'<font>'+(index>1?'<b/>':'')+
        '<sz val="11"/><color rgb="'+color+'"/><name val="Calibri"/></font>').join("")+'</fonts>'+
      '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>'+
      '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'+
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'+
      '<cellXfs count="8"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'+
      '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>'+numberStyles+'</cellXfs>'+
      '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>',
  };
  return Uint8Array.from(zipSync(Object.fromEntries(Object.entries(files).map(([name,content])=>[name,strToU8(xml+content)])))).buffer;
}
