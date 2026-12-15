import { useEffect, useState } from "react";
import { Badge, Button, Input, Label, Table, Text } from "@medusajs/ui";
import ResourceName from "./resource-name";
type Variant = {id:string;title?:string;sku?:string|null};
/** Uses the native product variant endpoint; quantities never span variants. */
export default function VariantPicker({productId,selected,onChange,disabled=false}:{productId:string;selected:string|null;onChange:(id:string)=>void;disabled?:boolean}) {
  const [query,setQuery]=useState("");
  const [offset,setOffset]=useState(0);
  const [rows,setRows]=useState<Variant[]>([]);
  const [count,setCount]=useState(0);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState("");
  const [revision,setRevision]=useState(0);
  useEffect(()=>{setQuery("");setOffset(0);setRows([]);},[productId]);
  useEffect(()=>{
    if (!productId || disabled) return;
    const abort=new AbortController();setLoading(true);setError("");
    const params=new URLSearchParams({q:query,limit:"5",offset:String(offset)});
    fetch(`/admin/products/${encodeURIComponent(productId)}/variants?${params}`,{credentials:"include",signal:abort.signal})
      .then(async response=>{const data=await response.json();if(!response.ok)throw new Error(data.message??"Unable to load variants");return data;})
      .then(data=>{if(!abort.signal.aborted){setRows(data.variants);setCount(data.count);}})
      .catch(cause=>{if(!abort.signal.aborted)setError(cause.message);})
      .finally(()=>{if(!abort.signal.aborted)setLoading(false);});
    return()=>abort.abort();
  },[productId,query,offset,disabled,revision]);
  return <div className="flex flex-col gap-2">
    <Label htmlFor="pick-variant">Variant</Label>
    {selected && <Badge><ResourceName key={`${productId}:${selected}`} kind="variant" id={selected} productId={productId}/></Badge>}
    {!disabled && <>
      <Input id="pick-variant" placeholder="Search variants by title or SKU" value={query} onChange={event=>{setQuery(event.target.value);setOffset(0);}} disabled={!productId}/>
      {!productId ? <Text size="small">Select a product to choose its variant.</Text> : <>
        {error && <div><Text role="alert" className="text-ui-fg-error">{error}</Text><Button type="button" size="small" variant="secondary" onClick={()=>setRevision(n=>n+1)}>Retry variants</Button></div>}
        {loading ? <Text aria-live="polite">Loading variants…</Text> : <Table><Table.Header><Table.Row><Table.HeaderCell>Variant</Table.HeaderCell><Table.HeaderCell>SKU</Table.HeaderCell><Table.HeaderCell/></Table.Row></Table.Header><Table.Body>{rows.map(row=><Table.Row key={row.id}><Table.Cell>{row.title??row.id}</Table.Cell><Table.Cell>{row.sku??"—"}</Table.Cell><Table.Cell><Button type="button" size="small" variant="secondary" onClick={()=>onChange(row.id)} disabled={row.id===selected}>{row.id===selected?"Selected":"Select variant"}</Button></Table.Cell></Table.Row>)}</Table.Body></Table>}
        {!loading && !error && !rows.length && <Text>No matching variants.</Text>}
        <div className="flex justify-end gap-2"><Button type="button" size="small" variant="secondary" disabled={loading||offset===0} onClick={()=>setOffset(n=>Math.max(0,n-5))}>Previous variants</Button><Button type="button" size="small" variant="secondary" disabled={loading||offset+5>=count} onClick={()=>setOffset(n=>n+5)}>Next variants</Button></div>
      </>}
    </>}
  </div>;
}
