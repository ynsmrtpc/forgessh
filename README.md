[Türkçe README](README.tr.md)

# ForgeSSH — Local-First SSH Server Discovery & Orchestrator

ForgeSSH is a local-first desktop SSH server discovery, package orchestration, and operations workshop built on **Tauri v2** (Rust) and **React 19** (TypeScript). It connects directly to Linux servers over SSH, performs non-destructive inventory discovery before making any changes, validates port and resource constraints via Dry-Run previews, and executes idempotent YAML-driven installations with live terminal and hardening workflows.

Target platforms (MVP): **Ubuntu 22.04 / 24.04** and **Debian 12**.

---

## Core Features

| Module | Capability | Summary |
| :--- | :--- | :--- |
| `01` | **Overview & Inventory** | Non-destructive OS fingerprinting (`/etc/os-release`), kernel, architecture (`x86_64` / `ARM64`), live CPU/RAM/Swap/disk metrics, active listening ports (`ss -tulpn`), `detect_cmd` software discovery, and automatic Low-RAM Swap guard. |
| `02` | **14 YAML Package Catalog** | Externalized `/recipes/*.yaml` definitions (`Docker`, `Docker Compose`, `Coolify`, `Dokploy`, `CasaOS`, `aaPanel`, `Nginx Proxy Manager`, `Caddy`, `PostgreSQL`, `Redis`, `UFW`, `Fail2ban`, `Tailscale`, `Node.js + Git`) with `INSTALLED` state badges and port collision checks. |
| `03` | **Stack Profiles (Blueprints)** | Reusable server stack bundles. Computes an inventory diff against the selected host and queues only missing packages. |
| `04` | **Install Queue, Dry-Run & Conflict Resolver** | Previews exact shell commands, required ports, and memory footprint prior to execution. Detects port collisions (such as `80`/`443` conflicts), offers port reassignment or removal, injects Swap if needed, and streams live monospace logs before refreshing inventory. Accessible from 3 points (Sidebar, Top Bar `Q`, and toast shortcut). |
| `05` | **Live `xterm.js` PTY Terminal & Error Doctor** | Interactive full-PTY SSH terminal bridged between `xterm.js` and Rust `russh`. Optional Error Doctor captures the last 50 log lines on failure and queries a user-configured local (Ollama / LM Studio) or cloud LLM endpoint for diagnosis; suggested commands always require manual user approval. |
| `06` | **AES-256-GCM Local Vault & Day-0 Hardening** | Local-only credential vault (`aes-gcm` encryption + OS storage) for host IPs, SSH keys, and passwords. Integrated Day-0 Hardening wizard queues SSH key deployment, `PermitRootLogin no`, password auth disable, custom SSH port, UFW baseline rules, Fail2ban, and unattended security updates. |
| `07` | **Docker Container & Image Management** | Inspect, start/stop/restart, and manage running containers and pulled images directly on the target host. |
| `08` | **Cron & Scheduler** | View, audit, and manage scheduled cron jobs across target servers. |
| `09` | **Systemd Services & Journald** | Inspect `systemd` unit states, control service lifecycles, and stream filtered `journald` logs. |
| `10` | **Remote File & Configuration Editor** | Browse, inspect, and edit remote server files and service configurations over SSH. |

---

## Architecture & Security Model

### Tech Stack
- **Desktop Runtime:** Tauri v2 (`tauri`, `tokio`, `serde`, `serde_yaml`, `thiserror`)
- **SSH Layer:** `russh` native Rust SSH client behind an `SshTransport` trait, paired with an isolated `MockSshTransport` mode for UI and integration testing
- **Frontend:** React 19, TypeScript 5.7, Vite 6, Tailwind CSS 3, Zustand 5, `@xterm/xterm` 6 + `@xterm/addon-fit`
- **Recipe Engine:** Declarative `/recipes/*.yaml` schema (`id`, `name`, `category`, `description`, `supported_os`, `min_ram_mb`, `ports`, `detect_cmd`, `install_steps`, `verify_cmd`, `rollback_cmd`) — zero installation scripts hardcoded in Rust or React

### Zero-Cloud Security Model
- **100% Local Execution:** All SSH connections originate directly from the user's workstation. No telemetry, no relay servers, and no external control plane.
- **Encrypted Credential Vault:** Private keys, passphrases, and server credentials are encrypted locally using **AES-256-GCM** (`aes-gcm`) and never leave the device.
- **Explicit Execution Control:** Dry-Run plans and Error Doctor suggestions never auto-execute without explicit operator action.

---

## Design System & Localization

ForgeSSH follows a **Swiss Industrial / Technical Manual** aesthetic (Braun / Teenage Engineering discipline):
- **Dual Themes (`T` shortcut):**
  - **ATÖLYE (Light, Default):** Archival stone canvas (`#F4F2EC` / `#EBE8DF`), carbon ink (`#181816`), `1px` structural hairlines (`#D6D2C7`).
  - **KARBON (Dark):** Matte charcoal surface (`#141413` / `#1C1C1A`), off-white ink (`#ECEAE2`), `1px` borders (`#2E2E2B`).
- **Functional Signals:** Signal Vermilion (`#D9411E`) for primary actions and queue focus, Matte Olive (`#2E6F40`) for healthy/installed states, Technical Ochre (`#B87A14`) for warnings/conflicts, and hazard stripes for critical alerts.
- **Typography & Geometry:** `Archivo` headings, `IBM Plex Sans` UI copy, `IBM Plex Mono` (`tabular-nums`) for metrics, IPs, ports, logs, and terminal; strict `2px` border radius and `1px` grid lines.
- **Automatic TR / EN Support:** Interface strings support Turkish and English localization with automatic detection and manual switching.

---

## Keyboard Shortcuts

| Key | Action |
| :--- | :--- |
| `1` | Switch to `01 / Overview & Inventory` |
| `2` | Switch to `02 / Package Catalog` |
| `3` | Switch to `03 / Stack Profiles` |
| `4` | Switch to `04 / Install Queue` |
| `5` | Switch to `05 / Live Terminal` |
| `6` | Switch to `06 / Vault & Hardening` |
| `7` | Switch to `07 / Docker` |
| `8` | Switch to `08 / Cron` |
| `9` | Switch to `09 / Systemd` |
| `0` | Switch to `10 / Remote Files` |
| `Q` | Open / jump to Install Queue from anywhere |
| `T` | Toggle theme (`ATÖLYE` / `KARBON`) |

---

## Setup & Development

### Prerequisites
- [Bun](https://bun.sh/) (or Node.js)
- [Rust](https://www.rust-lang.org/tools/install) (stable toolchain) and Tauri v2 system dependencies

### Commands

```bash
# Install frontend dependencies
bun install

# Run Tauri desktop app in development mode
bun run tauri dev

# Type-check and build frontend bundle
bun run build

# Run Rust backend unit and integration tests
cargo test --manifest-path src-tauri/Cargo.toml
```

---

## License

This project is licensed under the MIT License — see the [LICENSE](LICENSE) file for details.
