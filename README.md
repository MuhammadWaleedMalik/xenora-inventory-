# Xenora Inventory

Next.js workspace for Xenora shop staff. Scan a barcode or search for a SKU, record counter sales and receipts, and pick and pack confirmed web orders. Inventory Managers can record counts, make adjustments, and inspect returns.

Run these commands from this repository.

```sh
pnpm install
pnpm dev
pnpm typecheck
pnpm build
```

Local development serves Inventory on port 3002. Set `API_INTERNAL_URL` to the backend gateway URL. It defaults to `http://localhost:4000`. Use the one-time invitation link from the Main Admin to activate a staff account. Record a counter sale before handing over the pair so the storefront can show the current stock.

See the [Xenora backend repository](https://github.com/MuhammadWaleedMalik/xenora-backend) for the complete Docker setup. In the assembled workspace, run the same scripts with `pnpm --filter @xenora/inventory`.
