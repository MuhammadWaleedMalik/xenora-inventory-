"use client";

import { Check, ChevronDown, Folder, Grip, ImageOff, Plus, Search, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type PointerEvent } from "react";
import { Empty, Heading, LoadState, Pager, money, send, useAction, useRemote } from "../operations/index";
import type { components } from "../api/schema";

type Tag = components["schemas"]["CollectionTag"];
type Shoe = components["schemas"]["CollectionProduct"];
type Change = { productId: string; tagId: string; assigned: boolean };

const shoeType = "application/x-xenora-product";
const shoeLimit = 24;
const tagLimit = 12;

export function CollectionsDesk({ storefrontPublicUrl }: { storefrontPublicUrl?: string }) {
  const [page, setPage] = useState(1);
  const [tagPage, setTagPage] = useState(1);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Tag>();
  const [collectionOnly, setCollectionOnly] = useState(false);
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState("");
  const [failure, setFailure] = useState("");
  const [dragging, setDragging] = useState<Shoe>();
  const [over, setOver] = useState<string>();
  const [touchDrag, setTouchDrag] = useState(false);
  const [pending, setPending] = useState<Change[]>([]);
  const inFlight = useRef(new Map<string, Change>());
  const touch = useRef<{ shoe: Shoe; pointer: number }>(null);
  const preview = useRef<HTMLDivElement>(null);
  const createAction = useAction();

  const tags = useRemote<Tag[]>(`tags?page=${tagPage}&limit=${tagLimit}`);
  const filteredTag = collectionOnly ? selected?.slug : undefined;
  const params = new URLSearchParams({ page: String(page), limit: String(shoeLimit), q: query });
  if (filteredTag) params.set("tag", filteredTag);
  const catalogPath = "collections/products?" + params;
  const currentCatalog = useRef(catalogPath);
  const products = useRemote<Shoe[]>(catalogPath);

  useEffect(() => {
    currentCatalog.current = catalogPath;
  }, [catalogPath]);

  const visibleTags = tags.data ?? [];
  const lanes = selected && !visibleTags.some(tag => tag.id === selected.id) ? [selected, ...visibleTags] : visibleTags;
  const byId = new Map(lanes.map(tag => [tag.id, tag]));
  const loadedShoes = products.data ?? [];
  const shoes = filteredTag && selected ? loadedShoes.filter(shoe => shoe.tagIds.includes(selected.id)) : loadedShoes;

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setPage(1);
      setQuery(search.trim());
    }, 220);
    return () => window.clearTimeout(timer);
  }, [search]);

  function select(tag: Tag) {
    if (collectionOnly && selected?.id !== tag.id) setPage(1);
    setSelected(tag);
  }

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    void createAction.run(async () => {
      const tag = await send<Tag>("tags", "POST", { name: fields.get("name") });
      setSelected(tag);
      setCollectionOnly(false);
      setPage(1);
      setCreating(false);
      setNotice(`${tag.name} created. Drop shoes onto it to add them.`);
      void tags.refresh();
    });
  }

  function memberships(shoe: Shoe) {
    const result = new Set(shoe.tagIds);
    for (const change of pending) {
      if (change.productId !== shoe.id) continue;
      if (change.assigned) result.add(change.tagId);
      else result.delete(change.tagId);
    }
    return result;
  }

  async function assign(shoe: Shoe, tag: Tag, assigned: boolean) {
    const key = `${shoe.id}/${tag.id}`;
    if (inFlight.current.has(key) || memberships(shoe).has(tag.id) === assigned) return;
    inFlight.current.set(key, { productId: shoe.id, tagId: tag.id, assigned });
    setPending([...inFlight.current.values()]);
    setFailure("");
    setNotice("");
    try {
      await send("collections/assign", "PUT", { productId: shoe.id, tagId: tag.id, assigned });
      products.update(current => current?.map(product => {
        if (product.id !== shoe.id) return product;
        const tags = new Set(product.tagIds);
        if (assigned) tags.add(tag.id);
        else tags.delete(tag.id);
        return { ...product, tagIds: [...tags] };
      }));
      setNotice(assigned ? `${shoe.name} added to ${tag.name}.` : `${shoe.name} removed from ${tag.name}.`);
      if (filteredTag && currentCatalog.current === catalogPath) void products.refresh();
    } catch (error) {
      setFailure(error instanceof Error ? error.message : "The collection could not be updated. Try again.");
    } finally {
      inFlight.current.delete(key);
      setPending([...inFlight.current.values()]);
    }
  }

  function photo(value?: string) {
    if (!value?.startsWith("/") || value.startsWith("//") || typeof window === "undefined") return value;
    const origin = new URL(storefrontPublicUrl || "/", window.location.origin);
    if (!storefrontPublicUrl) origin.port = "3000";
    return new URL(value, origin).href;
  }

  function clearDrag() {
    touch.current = null;
    setDragging(undefined);
    setOver(undefined);
    setTouchDrag(false);
  }

  function moveTouch(event: PointerEvent<HTMLElement>) {
    if (touch.current?.pointer !== event.pointerId) return;
    if (preview.current) preview.current.style.transform = `translate3d(${event.clientX + 14}px, ${event.clientY + 14}px, 0)`;
    const lane = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-collection-id]");
    setOver(lane?.dataset.collectionId);
  }

  function endTouch(event: PointerEvent<HTMLElement>) {
    if (touch.current?.pointer !== event.pointerId) return;
    const shoe = touch.current.shoe;
    const lane = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-collection-id]");
    const tag = lanes.find(item => item.id === lane?.dataset.collectionId);
    clearDrag();
    if (tag) void assign(shoe, tag, true);
  }

  return <>
    <Heading title="Footwear collections" detail="Group shoes for the storefront. Drag a shoe onto a collection to add it." />
    <div className="op-collections-workspace">
      <aside className="op-collection-rail" aria-label="Collections">
        <div className="op-collection-heading">
          <h2>Collections</h2>
          <button className="op-collection-new" type="button" onClick={() => setCreating(!creating)} aria-expanded={creating} aria-label={creating ? "Cancel new collection" : "New collection"}>
            {creating ? <X size={17} /> : <><Plus size={17} /> New</>}
          </button>
        </div>
        {creating && <form className="op-collection-create" onSubmit={create}>
          <label htmlFor="op-collection-name">Collection name</label>
          <input id="op-collection-name" name="name" placeholder="Summer wear" minLength={2} maxLength={70} required autoFocus />
          <button className="op-button op-button-primary" disabled={createAction.pending}>Create collection</button>
        </form>}
        <LoadState loading={tags.loading && !tags.data} failure={tags.failure || createAction.failure} />
        {!tags.loading && !lanes.length && <p className="op-collection-empty">Create your first collection to start grouping shoes.</p>}
        <div className="op-collection-lanes">
          {lanes.map((tag, index) => <button key={tag.id} className="op-collection-lane" type="button"
            data-collection-id={tag.id} data-drop-over={over === tag.id}
            aria-pressed={selected?.id === tag.id} onClick={() => select(tag)}
            onDragOver={event => {
              if (!event.dataTransfer.types.includes(shoeType)) return;
              event.preventDefault();
              event.dataTransfer.dropEffect = "copy";
              setOver(tag.id);
            }}
            onDragLeave={event => {
              if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) {
                setOver(current => current === tag.id ? undefined : current);
              }
            }}
            onDrop={event => {
              event.preventDefault();
              const shoe = shoes.find(item => item.id === event.dataTransfer.getData(shoeType));
              clearDrag();
              if (shoe) void assign(shoe, tag, true);
            }}>
            <span className="op-collection-folder" data-tone={index % 4}><Folder size={20} strokeWidth={1.8} /></span>
            <span className="op-collection-lane-name">{tag.name}</span>
            {over === tag.id ? <Plus size={17} aria-hidden="true" /> : selected?.id === tag.id && <Check size={15} aria-hidden="true" />}
          </button>)}
        </div>
        {(tagPage > 1 || visibleTags.length === tagLimit) &&
          <Pager page={tagPage} count={visibleTags.length} limit={tagLimit} onPage={setTagPage} />}
      </aside>

      <section className="op-shoe-browser" aria-label="Footwear library">
        <div className="op-shoe-toolbar">
          <div className="op-shoe-view" aria-label="Footwear view">
            <button type="button" aria-pressed={!collectionOnly} onClick={() => { setCollectionOnly(false); setPage(1); }}>All shoes</button>
            {selected && <button type="button" aria-pressed={collectionOnly} onClick={() => { setCollectionOnly(true); setPage(1); }}>{selected.name}</button>}
          </div>
          <label className="op-search"><Search size={17} /><input type="search" aria-label="Find footwear" placeholder="Find footwear" value={search} onChange={event => setSearch(event.target.value)} /></label>
        </div>
        <LoadState loading={products.loading && !products.data} failure={products.failure || failure} retry={products.refresh} />
        {!products.loading && products.data?.length === 0 &&
          <Empty icon={ImageOff} title={query ? "No matching shoes" : filteredTag ? "This collection is empty" : "No shoes to organize"}>
            {filteredTag && !query ? "Switch to All shoes and drag a shoe onto the collection." : undefined}
          </Empty>}
        <div className="op-shoe-grid">
          {shoes.map((shoe, index) => {
            const tagIds = memberships(shoe);
            const namedTags = [...tagIds].map(id => byId.get(id)).filter((tag): tag is Tag => !!tag);
            const assigned = selected ? tagIds.has(selected.id) : false;
            const saving = selected && pending.some(change => change.productId === shoe.id && change.tagId === selected.id);
            const prices = shoe.variants.map(variant => variant.price);
            const image = photo(shoe.images[0]);
            return <article className="op-shoe-card" key={shoe.id} data-dragging={dragging?.id === shoe.id}>
              <div className="op-shoe-image" draggable
                onDragStart={event => {
                  event.dataTransfer.effectAllowed = "copy";
                  event.dataTransfer.setData(shoeType, shoe.id);
                  setDragging(shoe);
                }}
                onDragEnd={clearDrag}>
                {image ? <img src={image} alt={shoe.name} width={320} height={260} loading={index < 4 ? "eager" : "lazy"} decoding="async" draggable={false} /> : <ImageOff size={28} aria-label="No product photo" />}
                <span className="op-shoe-grip" aria-hidden="true" title="Drag shoe to a collection"
                  onPointerDown={event => {
                    if (event.pointerType === "mouse") return;
                    event.preventDefault();
                    event.currentTarget.setPointerCapture(event.pointerId);
                    touch.current = { shoe, pointer: event.pointerId };
                    setDragging(shoe);
                    setTouchDrag(true);
                    moveTouch(event);
                  }}
                  onPointerMove={moveTouch} onPointerUp={endTouch} onPointerCancel={clearDrag}><Grip size={17} /></span>
              </div>
              <div className="op-shoe-info">
                <h3>{shoe.name}</h3>
                <p>{shoe.category}{prices.length ? ` · ${money(Math.min(...prices))}` : ""}</p>
                {namedTags.length > 0 && <div className="op-shoe-tags" title={namedTags.map(tag => tag.name).join(", ")}>
                  {namedTags.slice(0, 2).map(tag => <span key={tag.id}>{tag.name}</span>)}
                  {tagIds.size > 2 && <span>+{tagIds.size - 2}</span>}
                </div>}
                {selected && <button className="op-shoe-assign" type="button" aria-pressed={assigned} disabled={saving}
                  aria-label={`${assigned ? "Remove" : "Add"} ${shoe.name} ${assigned ? "from" : "to"} ${selected.name}`}
                  onClick={() => void assign(shoe, selected, !assigned)}>
                  {assigned ? <Check size={15} /> : <Plus size={15} />}{saving ? "Saving…" : assigned ? "Added" : "Add to collection"}
                </button>}
              </div>
            </article>;
          })}
        </div>
        {(page > 1 || shoes.length === shoeLimit) && <Pager page={page} count={shoes.length} limit={shoeLimit} onPage={setPage} />}
      </section>
    </div>
    <div className="op-collection-feedback" role="status">{notice && <><Check size={17} /><span>{notice}</span><button type="button" aria-label="Dismiss message" onClick={() => setNotice("")}><X size={15} /></button></>}</div>
    <div ref={preview} className="op-shoe-drag-preview" hidden={!touchDrag || !dragging} aria-hidden="true">
      {dragging && <><Grip size={16} />{dragging.name}<ChevronDown size={15} /></>}
    </div>
  </>;
}
