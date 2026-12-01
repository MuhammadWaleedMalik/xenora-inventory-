"use client";

import { useState, type FormEvent } from "react";
import { Field, Heading, LoadState, Panel, Select, send, useAction, useRemote } from "../operations/index";
import type { components } from "../api/schema";

type Tag = { id: string; slug: string; name: string };
type Listing = components["schemas"]["Product"] & { tagIds: string[] };

export function CollectionsDesk({ storefrontPublicUrl }: { storefrontPublicUrl?: string }) {
  const [page,setPage]=useState(1);
  const [tagPage,setTagPage]=useState(1);
  const [query,setQuery]=useState("");
  const [target,setTarget]=useState("");
  const [announcement,setAnnouncement]=useState("");
  const action=useAction();
  const tags=useRemote<Tag[]>(`tags?page=${tagPage}&limit=24`);
  const products=useRemote<Listing[]>("collections/products?"+new URLSearchParams({page:String(page),limit:"12",q:query}));
  function create(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form=event.currentTarget;
    void action.run(async()=>{
      await send("tags","POST",Object.fromEntries(new FormData(form)));
      form.reset();
      await tags.refresh();
      setAnnouncement("Collection created.");
    });
  }
  function assign(productId:string, tagId:string, assigned:boolean) {
    if (!productId || !tagId || action.pending) return;
    void action.run(async()=>{
      await send("collections/assign","PUT",{productId,tagId,assigned});
      await products.refresh();
      setAnnouncement(assigned ? "Shoe added to collection." : "Shoe removed from collection.");
    });
  }
  function photo(value?:string) {
    if (!value || !value.startsWith("/") || typeof window==="undefined") return value;
    const origin=new URL(storefrontPublicUrl||"/",window.location.origin);
    if (!storefrontPublicUrl) origin.port="3000";
    return new URL(value,origin).href;
  }
  return <>
    <Heading title="Footwear collections" detail="Drag a shoe onto a collection or use the collection menu on its card." />
    <Panel title="Collections">
      <div className="op-panel-pad">
        <form className="op-form" onSubmit={create}><Field label="Collection name" name="name" minLength={2} maxLength={70} required placeholder="Summer wear" /><button className="op-button op-button-primary" disabled={action.pending}>Create collection</button></form>
        <div className="op-pills" style={{marginTop:16}}>{tags.data?.map(tag=><button key={tag.id} type="button" className="op-button" aria-pressed={tag.id===target}
          onClick={()=>setTarget(tag.id)} onDragOver={event=>{event.preventDefault();event.dataTransfer.dropEffect="copy";}} onDrop={event=>{event.preventDefault();assign(event.dataTransfer.getData("application/x-xenora-product"),tag.id,true);}}>{tag.name}</button>)}</div>
        <button type="button" className="op-button" disabled={tagPage===1} onClick={()=>setTagPage(tagPage-1)}>Earlier collections</button> <button type="button" className="op-button" disabled={tags.data?.length!==24} onClick={()=>setTagPage(tagPage+1)}>More collections</button>
        <LoadState loading={tags.loading} failure={tags.failure||action.failure} retry={tags.refresh} />
        <p role="status">{announcement}</p>
      </div>
    </Panel>
    <Panel title="Footwear">
      <div className="op-panel-pad">
        <form className="op-form" onSubmit={event=>{event.preventDefault();setPage(1);setQuery(String(new FormData(event.currentTarget).get("q")||""));}}>
          <Field label="Find footwear" name="q" type="search" /><button className="op-button">Search</button>
        </form>
        <LoadState loading={products.loading} failure={products.failure} retry={products.refresh} />
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(170px,1fr))",gap:16,marginBlock:16}}>
          {products.data?.map(product=><article key={product.id}><div className="op-collection-drag" draggable onDragStart={event=>{event.dataTransfer.effectAllowed="copy";event.dataTransfer.setData("application/x-xenora-product",product.id);}}>
            {product.images[0] && <img src={photo(product.images[0])} alt={product.name} draggable={false} loading="lazy" width={170} height={140} style={{width:"100%",objectFit:"cover",borderRadius:10}} />}
            <strong>{product.name}</strong></div>
            <Select aria-label={`Collection for ${product.name}`} label="Assign collection" value={target} onChange={event=>setTarget(event.target.value)}>
              <option value="">Choose collection</option>{tags.data?.map(tag=><option key={tag.id} value={tag.id}>{tag.name}</option>)}
            </Select>
            <button className="op-button" disabled={!target||action.pending} onClick={()=>assign(product.id,target,!product.tagIds.includes(target))}>
              {product.tagIds.includes(target) ? "Remove tag" : "Add tag"}
            </button>
            <div>{tags.data?.filter(tag=>product.tagIds.includes(tag.id)).map(tag=>tag.name).join(" · ")}</div>
          </article>)}
        </div>
        <button className="op-button" disabled={page===1} onClick={()=>setPage(page-1)}>Previous</button> <button className="op-button" disabled={products.data?.length!==12} onClick={()=>setPage(page+1)}>Next</button>
      </div>
    </Panel>
  </>;
}
