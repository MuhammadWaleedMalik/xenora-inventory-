"use client";

import { CollectionsDesk } from "./collections";

import {
  ArrowRight, Boxes, CircleAlert, ClipboardCheck, History, Layers3,
  PackageCheck, ScanBarcode, Truck,
} from "lucide-react";
import { useMemo, useRef, useState, type FormEvent } from "react";
import {
  dataList, Drawer, Empty, Field, Heading, LoadState, Metric, Panel, Pager, Select, send, api,
  Status, TextArea, useAction, useRemote, useStockEvents, Workspace, type NavItem, type WorkspaceContext,
} from "../operations/index";
import { OrderDrawer, OrderTable, ReturnDesk, SearchInput, type Order, type Stock } from "../operations/domain";

const navigation: NavItem[] = [
  { id: "stock", label: "Stock", icon: Boxes },
  { id: "collections", label: "Collections", icon: Layers3 },
  { id: "packing", label: "Pick & pack", icon: PackageCheck },
  { id: "returns", label: "Return inspection", icon: History, access: ["main_admin", "inventory_manager"] },
];

export function InventoryApp({storefrontPublicUrl}:{storefrontPublicUrl?:string}) {
  return <Workspace navigation={navigation} onNotice={(notice, navigate) => {
    if (notice.sku) navigate("stock", notice.sku);
    else if (notice.kind === "returns") navigate("returns", notice.orderId);
    else if (notice.orderId) navigate("packing", notice.orderId);
  }}>
    {(context) => <InventoryView {...context} storefrontPublicUrl={storefrontPublicUrl} />}
  </Workspace>;
}

function InventoryView(context: WorkspaceContext & {storefrontPublicUrl?:string}) {
  if (context.view === "collections") return <CollectionsDesk storefrontPublicUrl={context.storefrontPublicUrl} />;
  if (context.view === "packing") return <Packing {...context} />;
  if (context.view === "returns") return <>
    <Heading title="Return inspection" detail="Check returned pairs before restoring saleable stock." />
    <Panel title="Return queue">
      {context.user.role === "inventory_staff"
        ? <Empty icon={History} title="Inventory Manager access required">A manager can record inspections and restore sellable stock.</Empty>
        : <ReturnDesk {...context} admin={context.user.role === "main_admin"} canInspect />}
    </Panel>
  </>;
  return <StockDesk {...context} />;
}

type MovementKind = "sale" | "receive" | "adjust" | "count";
const movementLabels: Record<MovementKind, string> = {
  sale: "Counter sale",
  receive: "Receive stock",
  adjust: "Adjust quantity",
  count: "Set physical count",
};

function StockDesk({ navigate, record, user, updated }: WorkspaceContext) {
  const [query, setQuery] = useState("");
  const [page,setPage]=useState(1);
  const [onlyLow, setOnlyLow] = useState(false);
  const resource=useRemote<Stock[] | {inventory:Stock[]}>("inventory?"+new URLSearchParams({q:query,low:String(onlyLow),page:String(page)}),15000,updated);
  useStockEvents(resource.refresh);
  const selectedFeed=useRemote<Stock[]>(record ? "inventory?limit=1&sku="+encodeURIComponent(record) : undefined, undefined, updated);
  const [message, setMessage] = useState("");
  const scan = useRef<HTMLFormElement>(null);
  const stock = useMemo(() => dataList<Stock>(resource.data, "inventory"), [resource.data]);
  const selected = stock.find((row) => row.sku === record) || selectedFeed.data?.find(row=>row.sku===record);
  const normalized = query.trim().toLowerCase();
  const low = stock.filter((row) => row.available <= 2);
  const visible = stock.filter((row) => {
    const matches = [row.sku, row.barcode, row.name, row.color, row.size].some((value) => value?.toLowerCase().includes(normalized));
    return matches && (!onlyLow || row.available <= 2);
  });

  async function lookup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!normalized) return;
    let exact: Stock|undefined;
    try {
      const matches=await api<Stock[]>("inventory?limit=1&sku="+encodeURIComponent(normalized));
      exact=matches[0];
    } catch {setMessage("Could not check stock. Try again.");return;}
    const target = exact || (visible.length === 1 ? visible[0] : undefined);
    if (target) {
      setMessage("");
      navigate("stock", target.sku);
    } else if (!visible.length) setMessage("No SKU or barcode matches this scan.");
    else setMessage("Choose a size and color from the matching rows.");
  }

  function close(clear = false) {
    if (clear) setQuery("");
    navigate("stock");
    window.requestAnimationFrame(() => scan.current?.querySelector("input")?.focus());
  }

  return <>
    <Heading title="Stock at a glance" detail="Search exact sizes, record counter sales, and manage what the storefront can sell." />
    <form className="op-scan-banner" onSubmit={lookup} ref={scan}>
      <div className="op-inline"><ScanBarcode size={21} /><strong>Scan a pair</strong></div>
      <div className="op-split">
        <div style={{ flex: "1 1 220px" }}><SearchInput value={query} onChange={(value) => { setQuery(value); setPage(1); setMessage(""); }}
          label="Scan or search stock" placeholder="Barcode, SKU, name, color, or size" strong autoFocus /></div>
        <button className="op-button op-button-primary" type="submit">Find SKU <ArrowRight size={16} /></button>
      </div>
      <p>Scan a barcode or type a SKU, then press Enter.</p>
    </form>
    {message && <p className="op-notice op-status-message" role="status">{message}</p>}
    <div className="op-metrics">
      <Metric icon={Boxes} label="Physical stock on this page" value={resource.data ? stock.reduce((sum, row) => sum + row.onHand, 0) : "—"} detail="Pairs in the shop" />
      <Metric icon={Layers3} label="Available on this page" value={resource.data ? stock.reduce((sum, row) => sum + row.available, 0) : "—"} detail="Shared by shop and website" />
      <Metric icon={PackageCheck} label="Reserved on this page" value={resource.data ? stock.reduce((sum, row) => sum + row.reserved, 0) : "—"} detail="Held for online orders" />
      <Metric icon={CircleAlert} label="Low stock on this page" value={resource.data ? low.length : "—"} detail="SKUs with 2 or fewer available" />
    </div>
    <Panel title="Stock by SKU" subtitle={resource.data ? visible.length + " matching variants" : undefined}
      action={<button className="op-button op-button-small" type="button" aria-pressed={onlyLow} onClick={() => {setOnlyLow((state) => !state);setPage(1);}}>
        {onlyLow ? "Show all stock" : "Low stock only"}
      </button>}>
      <LoadState loading={resource.loading && !resource.data} failure={resource.failure} retry={resource.refresh} />
      {visible.length ? <div className="op-table-wrap"><table className="op-table op-stock-table" aria-label="Inventory stock">
        <thead><tr><th>Pair and SKU</th><th>Color / size</th><th>Physical</th><th>Reserved</th><th>Available</th><th aria-label="Stock actions" /></tr></thead>
        <tbody>{visible.map((row) => <tr key={row.sku}>
          <td className="op-table-prime">{row.name}<span className="op-table-sub">{row.sku}</span></td>
          <td>{row.color} · {row.size}</td><td>{row.onHand}</td><td>{row.reserved}</td>
          <td>{row.available > 0 ? <strong>{row.available}</strong> : <Status value="sold out" />}</td>
          <td><button type="button" className="op-button op-button-small op-table-action" aria-label={"Manage stock " + row.sku}
            onClick={() => navigate("stock", row.sku)}>Manage <ArrowRight size={15} /></button></td>
        </tr>)}</tbody>
      </table></div> : !resource.loading && !resource.failure && <Empty icon={Boxes} title="No stock matches">Try a different search or filter.</Empty>}
      <Pager page={page} count={stock.length} onPage={setPage} />
    </Panel>
    {selected && <StockDrawer key={selected.sku} row={selected} canAdjust={user.role !== "inventory_staff"} close={() => close()}
      onSuccess={(value) => { setMessage(value); void resource.refresh(); close(true); }} />}
  </>;
}

function StockDrawer({ row, canAdjust, close, onSuccess }: {
  row: Stock;
  canAdjust: boolean;
  close: () => void;
  onSuccess: (message: string) => void;
}) {
  const [kind, setKind] = useState<MovementKind>(row.available > 0 ? "sale" : "receive");
  const action = useAction();
  const request = useRef<{ signature: string; id: string }>(null);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const quantity = Number(fields.get("quantity"));
    const reason = String(fields.get("reason") || "").trim();
    const signature = JSON.stringify([row.sku, quantity, kind, reason]);
    if (request.current?.signature !== signature) request.current = { signature, id: crypto.randomUUID() };
    const requestId = request.current.id;
    void action.run(() => send("inventory/movements", "POST", { sku: row.sku, kind, quantity, reason, requestId }),
      () => onSuccess(movementLabels[kind] + " recorded for " + row.sku + "."));
  }

  return <Drawer title={row.name} detail={row.sku + " · " + row.color + " · " + row.size} onClose={close}>
    <section className="op-drawer-section">
      <h3>Current stock</h3>
      <dl className="op-details">
        <div><dt>Available</dt><dd>{row.available}</dd></div><div><dt>Reserved</dt><dd>{row.reserved}</dd></div>
        <div><dt>Physical</dt><dd>{row.onHand}</dd></div><div><dt>Barcode</dt><dd>{row.barcode || "—"}</dd></div>
      </dl>
    </section>
    <form className="op-form" onSubmit={submit}>
      <Select label="Stock action" value={kind} onChange={(event) => setKind(event.target.value as MovementKind)}>
        <option value="sale" disabled={row.available <= 0}>Counter sale</option>
        <option value="receive">Receive stock</option>
        {canAdjust && <><option value="adjust">Adjust quantity</option><option value="count">Set physical count</option></>}
      </Select>
      <Field key={kind} label={kind === "count" ? "New physical count" : kind === "adjust" ? "Change in quantity" : "Quantity"}
        name="quantity" type="number" step={1} required defaultValue={kind === "count" ? row.onHand : kind === "adjust" ? undefined : 1}
        min={kind === "count" ? 0 : kind === "adjust" ? undefined : 1}
        max={kind === "sale" ? row.available : undefined} autoFocus />
      <TextArea label="Reason or receipt reference" name="reason" maxLength={500} required={kind === "adjust" || kind === "count"} />
      <LoadState loading={false} failure={action.failure} />
      <div className="op-form-actions">
        <button className="op-button op-button-primary" type="submit" disabled={action.pending || kind === "sale" && row.available <= 0}>
          {action.pending ? "Saving…" : movementLabels[kind]}
        </button>
      </div>
    </form>
  </Drawer>;
}

function Packing({ navigate, record, updated, user }: WorkspaceContext) {
  const [filter, setFilter] = useState<"queue" | "packed">("queue");
  const [page,setPage]=useState(1);
  const resource=useRemote<Order[] | {orders:Order[]}>("orders?"+new URLSearchParams({page:String(page),status:filter==="queue"?"confirmed":"packed"}),20000,updated);
  const orders=dataList<Order>(resource.data,"orders");
  const packing = orders.filter((order) => ["confirmed", "allocated", "packing"].includes(order.status));
  const packed = orders.filter((order) => order.status === "packed");

  return <>
    <Heading title="Pick and pack" detail="Open a confirmed order and check the exact SKU, size, and color before packing." />
    <div className="op-metrics">
      <Metric icon={ClipboardCheck} label="To pack" value={resource.data ? packing.length : "—"} detail="Confirmed stock allocations" />
      <Metric icon={Truck} label="Packed" value={resource.data ? packed.length : "—"} detail="Waiting for courier handover" />
    </div>
    <Panel title="Fulfillment queue" action={<div className="op-pills">
      <button type="button" className="op-button op-button-small" aria-pressed={filter === "queue"} onClick={() => {setFilter("queue");setPage(1);}}>To pack</button>
      <button type="button" className="op-button op-button-small" aria-pressed={filter === "packed"} onClick={() => {setFilter("packed");setPage(1);}}>Packed</button>
    </div>}>
      <LoadState loading={resource.loading && !resource.data} failure={resource.failure} retry={resource.refresh} />
      {resource.data && <OrderTable orders={filter === "queue" ? packing : packed} onOpen={(id) => navigate("packing", id)} admin={false} />}
      <Pager page={page} count={orders.length} onPage={setPage} />
    </Panel>
    {record && <OrderDrawer key={record} id={record} admin={user.role === "main_admin"} close={() => navigate("packing")} onUpdate={() => { void resource.refresh(); }} />}
  </>;
}
