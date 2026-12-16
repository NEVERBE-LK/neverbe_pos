# NEVERBE Point of Sale (POS)

Web and Tauri v2 desktop Point of Sale terminal built with **React 19**, **TypeScript**, **Vite 7**, **Tailwind CSS v4**, and **Ant Design 6**, backed by the **NEVERBE Go + Gin API** (`../server`).

## Key Features

- **In-Store Checkout:** Fast SKU/product search, variant and size selection, promotions/coupons, camera visual search, and PDF invoice generation (`@react-pdf/renderer`).
- **Website Order Processing:** Fullscreen ERP-style fulfillment workflow for current-month website orders (`Pending -> Processing -> Shipped`), Ant Design item image preview, courier/tracking dispatch, and **Courier Total** (order total excluding shipping fee) breakdown.
- **Invoices & Exchanges:** Recent invoice lookup, receipt reprinting, and eligible 14-working-day item exchanges.
- **Native Thermal Printing & Cash Drawer (`src-tauri`):** Direct ESC/POS receipt printing, raster logo formatting, printer auto-detection, and Pin 2 cash drawer kick via the Rust `pos-printer` crate.

## Tech Stack

- **Frontend:** React 19, TypeScript (`~5.9`), Vite 7, Tailwind CSS v4, Ant Design 6, React Router v7, Axios
- **Desktop:** Tauri v2 (`@tauri-apps/api`, `@tauri-apps/plugin-notification`), Rust (`src-tauri/crates/pos-printer`)
- **Backend & Auth:** Go API server (`../server`) with JWT bearer authentication

## API Configuration

POS connects to `https://api.neverbe.lk` in production builds and `http://localhost:8080` in local development (`src/lib/api.ts`). Set `VITE_API_BASE_URL` if you need to override the API endpoint.

## Getting Started

```bash
npm install
npm run dev
```

The Vite development server runs on `http://localhost:3002`.

## Scripts

- `npm run dev` — Start Vite development server on port `3002`
- `npm run build` — Type-check (`tsc -b`) and build production bundle to `dist/`
- `npm run lint` — Run ESLint
- `npm run preview` — Preview production build locally
- `npm run tauri:dev` — Launch the Tauri desktop app against the dev server
- `npm run tauri:build` — Build native desktop installers (`.deb`, `.rpm`, AppImage, Windows NSIS)
- `cargo test --manifest-path src-tauri/crates/pos-printer/Cargo.toml` — Run `pos-printer` Rust unit tests

## Linux `.deb` Packaging & Signed Updater

Pushes to `main` (and manual dispatches) trigger `.github/workflows/linux-latest-deb.yml`, which builds `neverbe-pos-latest-amd64.deb` along with SHA-256 checksums and release metadata.

The `.deb` package installs `/usr/local/bin/neverbe-pos-update` (`deploy/neverbe-pos-update.sh`), `/etc/neverbe/pos-signing.pub.asc`, and package copyright/license metadata:

```bash
# Update to the latest release commit
sudo neverbe-pos-update

# Force reinstall even if already on the latest commit
sudo neverbe-pos-update --force

# Configure or update /etc/neverbe/pos-update.env (repo, tag, token)
sudo neverbe-pos-update --setup

# Require GPG signature verification (.asc) against /etc/neverbe/pos-signing.pub.asc
sudo neverbe-pos-update --require-gpg
```

See [LICENSE](./LICENSE) for licensing terms.
