import ts from "typescript"
import {readFileSync} from "node:fs"

const labels: Record<string,string> = JSON.parse(readFileSync(new URL("./draft-labels.json",import.meta.url),"utf8"))

// Run after all upstream shape checks. Only replace reviewed presentation
// literals, never protocol constants, customer data or source-map contents.
export function localizeDraft(source: string) {
  const ast=ts.createSourceFile("admin.js",source,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS)
  const edits: [number,number,string][]=[]
  function visit(n:ts.Node) {
    if (ts.isStringLiteral(n) && Object.hasOwn(labels,n.text)) {
      const parent=n.parent
      if(ts.isPropertyAssignment(parent) && (parent.name===n || ["name","display_name","id","key","value","type"].includes(parent.name.getText())))return
      if((ts.isBinaryExpression(parent) && parent.operatorToken.kind!==ts.SyntaxKind.BarBarToken)||ts.isCaseClause(parent)||ts.isElementAccessExpression(parent))return
      if(ts.isCallExpression(parent) && /^(t|amountLabel|useDraftAmountLabels)$/.test(parent.expression.getText()))return
      if(!n.getSourceFile() || !ts.findAncestor(n,ts.isFunctionLike))return
      edits.push([n.getStart(),n.end,`draftText(${JSON.stringify(labels[n.text])}, ${JSON.stringify(n.text)})`])
    }
    ts.forEachChild(n,visit)
  }
  visit(ast)
  let out=source
  for(const [a,b,value] of edits.reverse())out=out.slice(0,a)+value+out.slice(b)
  out=out.replace(/var LOCALE = enUS;[\s\S]*?\nvar getFullDate = [\s\S]*?\n};/, `
function getRelativeDate(date) {
  const seconds=(new Date(date).getTime()-Date.now())/1000;
  if (!Number.isFinite(seconds)) return "";
  const [unit,span]=[["year",31536000],["month",2592000],["day",86400],["hour",3600],["minute",60],["second",1]].find(([,size])=>Math.abs(seconds)>=size)||["second",1];
  return new Intl.RelativeTimeFormat(draftLocale(),{numeric:"auto"}).format(Math.round(seconds/span),unit);
}
var getFullDate=({date,includeTime=false})=>{
  const value=new Date(date);
  return isNaN(value.getTime()) ? "" : new Intl.DateTimeFormat(draftLocale(),{dateStyle:"medium",timeStyle:includeTime?"short":undefined}).format(value);
};`)
  .replaceAll("new Intl.NumberFormat([],", "new Intl.NumberFormat(draftLocale(),")
  .replaceAll("new Intl.NumberFormat(void 0,", "new Intl.NumberFormat(draftLocale(),")
  .replace(/\[\s*itemCount,\s*" ",\s*itemCount === 1 \? "item" : "items"\s*\]/g,'draftText("mantaDraft.items","{{count}} items",{count:itemCount})')
  .replace(/var getStylizedAmount = \(amount, currencyCode\) => \{[\s\S]*?\n};/, 'var getStylizedAmount = (amount, currencyCode) => new Intl.NumberFormat(draftLocale(),{style:"currency",currency:currencyCode}).format(amount);')
  .replaceAll("amount.toLocaleString(void 0,", "amount.toLocaleString(draftLocale(),")
  .replace("var formatter = new Intl.NumberFormat(draftLocale(),", "var formatter = () => new Intl.NumberFormat(draftLocale(),")
  .replace("return formatter.format(val);","return formatter().format(val);")
  .replace(/\x60Show \$\{items.length\} more [^\x60]+\x60/g,'draftText("mantaDraft.more","Show {{count}} more activities",{count:items.length})')
  .replace(/\x60\$\{(numberOfKeys|Object.keys\(value\).length)\} [^\x60]*"keys"\}\x60/g,'draftText("mantaDraft.keys","{{count}} keys",{count:$1})')
  .replace(/\x60\$\{(profile.items.length|itemCount)\} [^\x60]*"items"\)?\}\x60/g,'draftText("mantaDraft.items","{{count}} items",{count:$1})')
  .replaceAll('`\${count} selected`','draftText("mantaDraft.selected","{{count}} selected",{count})')
  .replaceAll('`Decrease by ${step}`','draftText("mantaDraft.decrease","Decrease by {{step}}",{step})')
  .replaceAll('`Increase by ${step}`','draftText("mantaDraft.increase","Increase by {{step}}",{step})')
  .replaceAll('`from ${order.sales_channel.name}`','draftText("mantaDraft.from","from {{channel}}",{channel:order.sales_channel.name})')
  .replaceAll('} from ${order.sales_channel?.name}', '} ${order.sales_channel?.name ? draftText("mantaDraft.from","from {{channel}}",{channel:order.sales_channel.name}) : ""}')
  .replaceAll('"from " + order.sales_channel.name','draftText("mantaDraft.from","from {{channel}}",{channel:order.sales_channel.name})')
  .replaceAll('[Object.keys(order.metadata || {}).length, " keys"]','draftText("mantaDraft.keys","{{count}} keys",{count:Object.keys(order.metadata || {}).length})')
  .replaceAll('`Failed to request order edit: ${e.message}`','draftText("mantaDraft.requestFailure","Failed to request order edit: {{reason}}",{reason:e.message})')
  .replaceAll('`Failed to confirm order edit: ${e.message}`','draftText("mantaDraft.confirmFailure","Failed to confirm order edit: {{reason}}",{reason:e.message})')
  .replace(/const getText = \(count, singular, plural\)[\s\S]*?(?=activityItems\.push)/, `
    const subject=type==="items"?draftText("fields.items","Items"):type==="shipping"?draftText("mantaDraft.shippingMethods","Shipping methods"):draftText("promotions.domain","Promotions");
    const content=draftText("mantaDraft.changeCounts","Added: {{added}} · Removed: {{removed}}",{added,removed:Math.abs(removed)});
    const label=added && removed ? draftText("mantaDraft.updated","{{subject}} updated",{subject}) : added ? draftText("mantaDraft.added","{{subject}} added",{subject}) : draftText("mantaDraft.removed","{{subject}} removed",{subject});
  `)
  return `import { getI18n as draftI18n } from "react-i18next";
function draftLocale(){
  const language=draftI18n()?.language||"en";
  const code=({enGB:"en-GB",ptBR:"pt-BR",ptPT:"pt-PT",zhCN:"zh-CN",zhTW:"zh-TW"})[language] || language;
  try{return Intl.getCanonicalLocales(code)[0]}catch{return "en"}
}
function draftText(key,defaultValue,values={}) {
  return draftI18n()?.t(key,{defaultValue,...values})||defaultValue;
}
`+out
}
