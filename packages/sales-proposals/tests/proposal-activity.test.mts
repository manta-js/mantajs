import { proposalHistory, publishedVersions } from "../src/admin/shared/lib/proposal-history.ts";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { test } from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";

const { outputText } = ts.transpileModule(
  readFileSync(new URL("../src/admin/shared/components/proposal-activity.tsx", import.meta.url), "utf8"),
  { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
);
function mount(api: (url: string) => Promise<any> = async () => ({})) {
  const jsx = (type: string, props: any) => ({type, props});
  const dependencies = {
    proposalHistory, api, jsx, jsxs: jsx, lazy: () => "Timeline", label: String,
    useTranslation: () => ({t: (key: string, fallback: string) => fallback ?? key}),
    useResource: (path: string) => ({data: {rows: path.endsWith("notes")
      ? [{id:"n", text:"For staff", created_at:"2026-03-01"}]
      : ["message","note","fact","change"].map(kind => ({kind,id:kind,created_at:"2026-01-03"}))}}),
  };
  return runInNewContext(outputText + ";({ProposalActivity:exports.ProposalActivity,loadJournal})", {
    exports: {}, require: () => dependencies,
  });
}
test("one native timeline combines distinct streams and opens the original snapshot", () => {
  const revision = {created_at:"2026-02-01",action:"published",revision:1,snapshot:{items:[{quantity:4}]}};
  const cart = {created_at:"2026-01-01",action:"transferred",message:"Help",revision:1,snapshot:{items:[{quantity:2}]}};
  let opened;
  const { ProposalActivity } = mount();
  const timeline = ProposalActivity({
    p:{origin:"customer",intent:"assistance",
      history:[
        cart,
        revision,
        {created_at:"2026-04-01",action:"changes_requested",message:"More please"},
        {created_at:"2026-04-01T10:00:00Z",action:"published",revision:4,snapshot:{items:[{quantity:6}]}},
        {created_at:"2026-04-02",action:"cancelled",reason:"Out of stock"},
      ],
      messages:[{id:"m",created_at:"2026-01-02",text:"Help",author_type:"customer"}],
    },
    path:"/proposal", onRevision:(entry: unknown)=>{opened=entry},
  }).props.children;
  assert.equal(timeline.type, "Timeline");
  const events = timeline.props.activities;
  assert.deepEqual(Array.from(events, (e:any)=>e.id), [
    "history-4","history-3","history-2","note-n","history-1","journal-change","history-0",
  ]);
  assert.equal(events[3].title,"Private note");
  assert.match(events[1].title,/Version 2$/);
  const line = events.at(-1).children.props.children.find((child:any) => child?.props?.children?.type === "button");
  assert.equal(line.props.size, "small");
  assert.equal(line.props.leading, "compact");
  const original = line.props.children;
  assert.equal(original.props.children, "Original cart");
  original.props.onClick();
  assert.equal(opened,cart);
  assert.equal(JSON.stringify(events).split("Help").length,2);
  assert.match(JSON.stringify(events), /More please/);
  assert.match(JSON.stringify(events), /Out of stock/);
  assert.match(events[4].title.props.children,/Version 1$/);
  events[4].title.props.onClick();
  assert.equal(opened,revision);
});
test("supplementary activity reads beyond page one and rejects incomplete streams", async () => {
  const rows = Array.from({length:101},(_,id)=>({id:String(id)}));
  const {loadJournal} = mount(async url => ({
    entries: url.endsWith("offset=0") ? rows.slice(0,100) : rows.slice(100),
    count:101,
  }));
  assert.equal((await loadJournal("/journal")).rows.length,101);
  await assert.rejects(mount(async()=>({entries:[],count:1})).loadJournal("/journal"), /Incomplete/);
});
test("the first publication is version one even after an inbound transfer and edits",()=>{
  const versions=publishedVersions(["transferred","editing","published","changes_requested","editing","published"].map((action,i)=>({id:String(i),action,revision:[1,2,2,2,3,3][i]})))
  assert.deepEqual([...versions],[[2,1],[3,2]])
})
test("creation keeps the opening text without legacy chat events",()=>{
  const {ProposalActivity}=mount()
  for (const [origin,intent,key] of [["customer","quote","quoteOrigin"],["customer","assistance","assistanceOrigin"],["merchant","prepared_order","merchantOrigin"],["merchant","quote","merchantOrigin"]]){
    const p={id:"p",origin,intent,history:[{action:"transferred",revision:1,created_at:"2025-01-01",message:"Question"}],messages:[1,2].map(n=>({id:String(n),author_type:origin,text:"Question",created_at:"2025-01-02",revision:n}))}
    const events=ProposalActivity({p,path:"/p"}).props.children.props.activities
    assert.equal(events.at(-1).title,"Proposal created")
    const created=JSON.stringify(events.at(-1))
    assert.match(created,new RegExp(key))
    assert.match(created,/Question/)
    assert.doesNotMatch(created,/Version|Cart transferred/)
    assert.deepEqual(Array.from(events.filter((e:any)=>e.id.startsWith("message-")),(e:any)=>e.id),[])
  }
})
