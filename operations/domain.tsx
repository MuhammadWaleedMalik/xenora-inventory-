"use client";

import { ArrowRight, PackageOpen, Search } from "lucide-react";
import { useState, type FormEvent } from "react";
import {
  dataList, Drawer, Empty, Field, labelFor, LoadState, money,
  prettyDate, Select, send, Status, TextArea, Timeline, useAction, useRemote, type StaffUser,
} from "./index";

export type Variant = {
  sku: string; color: string; size: string; price: number; barcode?: string; available?: number;
};
export type Stock = {
  sku: string; productId: string; name: string; color: string; size: string; barcode?: string;
  onHand: number; reserved: number; available: number; price: number;
};
export type OrderItem = Variant & { quantity: number; name: string; productId: string };
export type Order = {
  id: string; orderNumber: string; status: string; createdAt: string; expiresAt?: string;
  confirmedAt?: string; shippedAt?: string; deliveredAt?: string;
  customer: { name: string; phone: string; city: string; address: string; email?: string };
  items: OrderItem[];
  subtotal: number; shipping: number; discount: number; total: number;
  tracking?: string; paymentStatus: string;
  collectedAmount?: number; reconciledAmount?: number; reconciliationReference?: string;
  refundedAmount?: number; exception?: string;
  timeline: Parameters<typeof Timeline>[0]["events"];
};
export type ReturnRecord = {
  id: string; orderId: string; orderNumber: string; status: string; sku: string;
  replacementSku?: string; condition?: string; note?: string; createdAt: string;
  replacementExpiresAt?: string; quantity?: number; kind?: string;
};

export function SearchInput({ value, onChange, label, placeholder, strong = false, autoFocus }: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  placeholder?: string;
  strong?: boolean;
  autoFocus?: boolean;
}) {
  return <label className={"op-search" + (strong ? " op-search-strong" : "")}>
    <Search size={strong ? 23 : 18} />
    <input type="search" aria-label={label} placeholder={placeholder || label}
      value={value} onChange={(event) => onChange(event.target.value)} autoFocus={autoFocus} autoComplete="off" />
  </label>;
}

export function OrderTable({ orders, onOpen, admin = true }: {
  orders: Order[];
  onOpen: (id: string) => void;
  admin?: boolean;
}) {
  if (!orders.length) return <Empty icon={PackageOpen} title="No matching orders">Orders appear here when they enter this queue.</Empty>;

  return <div className="op-table-wrap">
    <table className="op-table" aria-label="Orders">
      <thead><tr><th>Order</th><th>Customer</th><th>Fulfillment</th>{admin && <th>COD total</th>}<th>Date</th><th aria-label="Order actions" /></tr></thead>
      <tbody>{orders.map((order) => <tr key={order.id}>
        <td className="op-table-prime">{order.orderNumber}</td>
        <td>{order.customer?.name || "Customer"}{order.customer?.city && <span className="op-table-sub">{order.customer.city}</span>}</td>
        <td><Status value={order.exception ? "exception" : order.status} /></td>
        {admin && <td>{money(order.total)}</td>}
        <td>{prettyDate(order.createdAt)}{order.status === "awaiting_confirmation" && order.expiresAt &&
          <span className="op-table-sub">Confirm by {prettyDate(order.expiresAt)}</span>}</td>
        <td><button className="op-button op-button-small op-table-action" type="button"
          aria-label={"Open order " + order.orderNumber} onClick={() => onOpen(order.id)}>Open <ArrowRight size={14} /></button></td>
      </tr>)}</tbody>
    </table>
  </div>;
}

type OrderAction = "confirm" | "pack" | "ship" | "deliver" | "exception" | "resolve_exception" | "cancel" | "rto" | "collect" | "reconcile" | "refund";
const actionLabel: Record<OrderAction, string> = {
  confirm: "Confirm by phone", pack: "Mark packed", ship: "Record courier handover", deliver: "Mark delivered",
  exception: "Record delivery issue", cancel: "Cancel order", rto: "Mark return to origin",
  resolve_exception: "Resolve delivery issue",
  collect: "Record COD collected", reconcile: "Reconcile payout", refund: "Record approved refund",
};

function availableActions(order: Order, admin: boolean): OrderAction[] {
  const actions: OrderAction[] = [];
  if (["pending", "awaiting_confirmation"].includes(order.status) && admin) actions.push("confirm", "cancel");
  if (["confirmed", "allocated", "packing"].includes(order.status)) {
    actions.push("pack");
    if (admin) actions.push("cancel");
  }
  if (order.status === "packed" && admin) actions.push("ship", "cancel");
  if (order.status === "shipped" && admin) actions.push("deliver", "exception", "rto");
  if (order.status === "shipped" && order.paymentStatus === "pending" && admin) actions.push("collect");
  if (order.status === "delivered" && admin) {
    actions.push("exception");
    if (!["collected", "reconciled", "refunded", "paid"].includes(order.paymentStatus)) actions.push("collect");
    if (["collected", "paid"].includes(order.paymentStatus) && !order.exception) actions.push("reconcile");
    if (["collected", "paid", "reconciled"].includes(order.paymentStatus)) actions.push("refund");
  }
  if (order.exception && admin) actions.push("resolve_exception");
  return actions;
}

export function OrderDrawer({ id, admin, close, onUpdate }: {
  id: string;
  admin: boolean;
  close: () => void;
  onUpdate: () => void;
}) {
  const resource = useRemote<Order>("orders/" + encodeURIComponent(id));
  const staff = useRemote<StaffUser[]>(admin ? "staff" : undefined);
  const action = useAction();
  const [actionName, setActionName] = useState<OrderAction | "">("");
  const [feedback, setFeedback] = useState("");
  const order = resource.data;
  const actions = order ? availableActions(order, admin) : [];
  const events = order?.timeline?.map((event) => {
    if (typeof event.actor !== "string") return event;
    const matching = staff.data?.find((account) => account.id === event.actor);
    return { ...event, actor: matching?.name || (["system", "customer"].includes(event.actor) ? labelFor(event.actor) : event.actor) };
  }) || [];

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const request: Record<string, string | number> = { action: actionName };
    for (const key of ["tracking", "reference", "note"]) {
      const value = form.get(key);
      if (typeof value === "string" && value.trim()) request[key] = value.trim();
    }
    const amount = form.get("amount");
    if (amount !== null && amount !== "") request.amount = Number(amount);

    void action.run(() => send("orders/" + encodeURIComponent(id) + "/actions", "POST", request), () => {
      setFeedback("Order updated.");
      setActionName("");
      void resource.refresh();
      onUpdate();
    });
  }

  return <Drawer title={order ? "Order " + order.orderNumber : "Order details"}
    detail={order ? "Placed " + prettyDate(order.createdAt) : undefined} onClose={close}>
    <LoadState loading={resource.loading && !order} failure={resource.failure} retry={resource.refresh} />
    {feedback && <p className="op-notice" role="status">{feedback}</p>}
    {order && <>
      <div className="op-split"><Status value={order.status} />
        {admin && <span className="op-inline">COD <Status value={order.paymentStatus} /></span>}
      </div>
      {order.exception && <div className="op-notice op-notice-error"><strong>Courier follow-up</strong><p>{order.exception}</p></div>}
      <section className="op-drawer-section">
        <h3>Items to fulfill</h3>
        <ul className="op-row-list">{order.items.map((item) => <li key={item.sku}>
          <div><strong>{item.name}</strong><p>{item.sku} · {item.color} · {item.size}</p></div>
          <span>{item.quantity} × {money(item.price)}</span>
        </li>)}</ul>
      </section>
      <section className="op-drawer-section">
        <h3>Delivery details</h3>
        <dl className="op-details">
          <div><dt>Customer</dt><dd>{order.customer?.name}</dd></div>
          {admin && <div><dt>Phone</dt><dd>{order.customer?.phone}</dd></div>}
          <div><dt>City</dt><dd>{order.customer?.city}</dd></div>
          {admin && <div><dt>Address</dt><dd>{order.customer?.address}</dd></div>}
          {order.tracking && <div><dt>Tracking</dt><dd>{order.tracking}</dd></div>}
          {order.expiresAt && ["pending", "awaiting_confirmation"].includes(order.status) && <div><dt>Confirmation deadline</dt><dd>{prettyDate(order.expiresAt)}</dd></div>}
        </dl>
      </section>
      {admin && <section className="op-drawer-section">
        <h3>Cash on delivery</h3>
        <dl className="op-details">
          <div><dt>Merchandise</dt><dd>{money(order.subtotal)}</dd></div><div><dt>Shipping</dt><dd>{money(order.shipping)}</dd></div>
          <div><dt>Credit applied</dt><dd>{money(order.discount)}</dd></div><div><dt>Amount due</dt><dd>{money(order.total)}</dd></div>
          {order.collectedAmount !== undefined && <div><dt>Collected</dt><dd>{money(order.collectedAmount)}</dd></div>}
          {order.reconciledAmount !== undefined && <div><dt>Net remittance</dt><dd>{money(order.reconciledAmount)}</dd></div>}
          {order.reconciliationReference && <div><dt>Bank reference</dt><dd>{order.reconciliationReference}</dd></div>}
          {order.refundedAmount !== undefined && <div><dt>Refunded</dt><dd>{money(order.refundedAmount)}</dd></div>}
        </dl>
      </section>}
      {actions.length > 0 && <section className="op-drawer-section">
        <h3>Update order</h3>
        <form className="op-form" onSubmit={submit}>
          <Select label="Order action" value={actionName} onChange={(event) => setActionName(event.target.value as OrderAction)} required>
            <option value="">Choose an action</option>
            {actions.map((value) => <option key={value} value={value}>{actionLabel[value]}</option>)}
          </Select>
          {actionName === "ship" && <Field label="Courier tracking number" name="tracking" required defaultValue={order.tracking} />}
          {["collect", "reconcile", "refund"].includes(actionName) && <div className="op-form-grid">
            <Field key={actionName} label="Amount (PKR)" name="amount" type="number" min={actionName === "reconcile" ? 0 : 1}
              max={actionName === "refund" ? (order.collectedAmount ?? order.total) - (order.refundedAmount ?? 0) : order.total}
              step={1} defaultValue={actionName === "refund" ? undefined : order.total} required />
            <Field label="Payment reference" name="reference" required={actionName !== "collect"} />
          </div>}
          {actionName && <TextArea label={["cancel", "exception", "refund"].includes(actionName) ? "Reason" : "Order note"} name="note"
            required={["cancel", "exception", "refund"].includes(actionName)} maxLength={1000} />}
          <LoadState loading={false} failure={action.failure} />
          <div className="op-form-actions"><button className="op-button op-button-primary" type="submit" disabled={action.pending || !actionName}>
            {action.pending ? "Saving…" : "Save update"}
          </button></div>
        </form>
      </section>}
      <section className="op-drawer-section"><h3>Order timeline</h3><Timeline events={events} /></section>
    </>}
  </Drawer>;
}

export function ReturnDesk({ record, navigate, admin, canInspect, updated }: {
  record: string;
  navigate: (view: string, record?: string) => void;
  admin: boolean;
  canInspect: boolean;
  updated: number;
}) {
  const resource = useRemote<ReturnRecord[] | { returns: ReturnRecord[] }>("returns", 25_000, updated);
  const returns = dataList<ReturnRecord>(resource.data, "returns");
  const matchingOrder = record ? returns.filter((entry) => entry.orderId === record) : [];
  const selected = returns.find((entry) => entry.id === record) ?? (matchingOrder.length === 1 ? matchingOrder[0] : undefined);
  const queue = matchingOrder.length > 1 ? matchingOrder : returns;

  return <>
    <LoadState loading={resource.loading && !resource.data} failure={resource.failure} retry={resource.refresh} />
    {returns.length ? <div className="op-table-wrap"><table className="op-table">
      <thead><tr><th>Order</th><th>Original SKU</th><th>Return status</th><th>Opened</th><th aria-label="Actions" /></tr></thead>
      <tbody>{queue.map((entry) => <tr key={entry.id}>
        <td className="op-table-prime">{entry.orderNumber}</td><td>{entry.sku}</td><td><Status value={entry.status} /></td>
        <td>{prettyDate(entry.createdAt)}</td><td><button type="button" className="op-button op-button-small op-table-action"
          aria-label={"Open return for " + entry.orderNumber} onClick={() => navigate("returns", entry.id)}>Open <ArrowRight size={14} /></button></td>
      </tr>)}</tbody>
    </table></div> : !resource.loading && !resource.failure && <Empty title="No open returns">Exchange and return cases appear here.</Empty>}
    {selected && <ReturnDrawer returnRecord={selected} admin={admin} canInspect={canInspect}
      close={() => navigate("returns")} onUpdate={() => void resource.refresh()} />}
  </>;
}

function ReturnDrawer({ returnRecord, admin, canInspect, close, onUpdate }: {
  returnRecord: ReturnRecord; admin: boolean; canInspect: boolean; close: () => void; onUpdate: () => void;
}) {
  const [choice, setChoice] = useState("");
  const [feedback, setFeedback] = useState("");
  const action = useAction();
  const available: string[] = [];
  if (admin && ["requested", "pending", "open"].includes(returnRecord.status)) available.push("approve", "close");
  if (canInspect && ["approved", "in_transit", "rto"].includes(returnRecord.status)) available.push("receive");
  if (canInspect && ["received", "awaiting_inspection"].includes(returnRecord.status)) available.push("inspect");
  if (admin && ["inspected", "sellable", "damaged", "approved", "rejected", "dispatched"].includes(returnRecord.status)) {
    if (returnRecord.replacementSku && returnRecord.status === "inspected" && returnRecord.condition === "sellable") available.push("dispatch");
    available.push("close");
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    void action.run(() => send("returns/" + encodeURIComponent(returnRecord.id) + "/actions", "POST", {
      action: choice,
      ...Object.fromEntries(Array.from(fields).filter(([, value]) => value !== "")),
    }), () => { setFeedback("Return updated."); setChoice(""); onUpdate(); });
  }

  return <Drawer title={"Return · " + returnRecord.orderNumber} detail={prettyDate(returnRecord.createdAt)} onClose={close}>
    <Status value={returnRecord.status} />
    <section className="op-drawer-section">
      <h3>Return details</h3>
      <dl className="op-details">
        <div><dt>Original SKU</dt><dd>{returnRecord.sku}</dd></div>
        <div><dt>Replacement SKU</dt><dd>{returnRecord.replacementSku || "—"}</dd></div>
        {returnRecord.quantity !== undefined && <div><dt>Quantity</dt><dd>{returnRecord.quantity}</dd></div>}
        {returnRecord.replacementExpiresAt && <div><dt>Replacement hold</dt><dd>{prettyDate(returnRecord.replacementExpiresAt)}</dd></div>}
        <div><dt>Condition</dt><dd>{returnRecord.condition ? labelFor(returnRecord.condition) : "Pending inspection"}</dd></div>
        {returnRecord.note && <div><dt>Note</dt><dd>{returnRecord.note}</dd></div>}
      </dl>
    </section>
    {feedback && <p className="op-notice" role="status">{feedback}</p>}
    {available.length > 0 && <form className="op-form" onSubmit={submit}>
      <Select label="Return action" value={choice} onChange={(event) => setChoice(event.target.value)} required>
        <option value="">Choose an action</option>
        {available.map((value) => <option key={value} value={value}>{labelFor(value)}</option>)}
      </Select>
      {choice === "approve" && <Field label="Replacement SKU" name="replacementSku" defaultValue={returnRecord.replacementSku} required />}
      {choice === "inspect" && <Select label="Inspected condition" name="condition" required>
        <option value="sellable">Sellable</option><option value="damaged">Damaged</option><option value="unsellable">Unsellable</option>
      </Select>}
      {choice && <TextArea label="Return note" name="note" maxLength={1000} />}
      <LoadState loading={false} failure={action.failure} />
      <div className="op-form-actions"><button className="op-button op-button-primary" disabled={!choice || action.pending} type="submit">
        {action.pending ? "Saving…" : "Save return update"}
      </button></div>
    </form>}
  </Drawer>;
}
