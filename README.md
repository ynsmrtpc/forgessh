<div align="center">

<img src="public/logo.png" alt="ForgeSSH logo" width="96" height="96">

# ForgeSSH

**Local-first SSH server discovery, package orchestration and hardening workbench for Linux servers.**

Connect over SSH, see what is already on the box, preview every command with a dry-run, then install, harden and operate — from one desktop app, with no cloud in between.

[![Release](https://img.shields.io/github/v/release/ynsmrtpc/forgessh?include_prereleases&label=release)](https://github.com/ynsmrtpc/forgessh/releases)
[![CI](https://github.com/ynsmrtpc/forgessh/actions/workflows/ci.yml/badge.svg)](https://github.com/ynsmrtpc/forgessh/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-2E6F40.svg)](LICENSE)
![Platforms](https://img.shields.io/badge/platform-macOS%20%7C%20Windows%20%7C%20Linux-181816)
![Tauri v2](https://img.shields.io/badge/Tauri-v2-24C8DB?logo=tauri&logoColor=white)
![Rust](https://img.shields.io/badge/Rust-stable-000000?logo=rust)
![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)

[Download](#download) · [Features](#features) · [Recipes](#recipes) · [Security](#security-model) · [Development](#development) · [Türkçe](README.tr.md)

</div>

---

## Why ForgeSSH?

Setting up a fresh VPS usually means a pile of copy-pasted shell snippets, guessing which ports are taken and hoping nothing breaks. ForgeSSH turns that into a visible, reviewable workflow:

1. **Discover** — read-only inventory of the server: OS, kernel, architecture, CPU/RAM/disk, listening ports and already-installed software.
2. **Plan** — pick packages or a stack profile; ForgeSSH computes what is missing and shows a dry-run with the exact commands, ports and memory needed.
3. **Resolve** — port collisions (`80`/`443`, `5432`, …) and low-RAM hosts are detected before anything runs; you choose to reassign, drop or add swap.
4. **Execute** — idempotent, YAML-defined install steps run with a live log stream, followed by verification and an inventory refresh.
5. **Operate** — live PTY terminal, Docker, cron, systemd/journald and remote file editing on the same host.

Everything runs from your workstation. There is no agent to install on the server, no account and no telemetry.

**Supported targets (MVP):** Ubuntu 22.04 / 24.04 and Debian 12.

---

## Download

Prebuilt installers are published on the [Releases](https://github.com/ynsmrtpc/forgessh/releases) page.

| Platform | Package |
| :--- | :--- |
| macOS (Apple Silicon & Intel, universal) | `.dmg` |
| Windows 10 / 11 (x64) | `.msi` or `-setup.exe` |
| Linux (x64) | `.AppImage`, `.deb`, `.rpm` |

> **macOS:** builds are not notarized yet. After moving the app to *Applications*, run
> `xattr -cr /Applications/ForgeSSH.app` once to clear the Gatekeeper quarantine flag.

---

## Features

| # | Module | What it does |
| :--- | :--- | :--- |
| `01` | **Overview & Inventory** | Non-destructive OS fingerprinting (`/etc/os-release`), kernel, architecture (`x86_64` / `ARM64`), live CPU/RAM/swap/disk metrics, listening ports (`ss -tulpn`), installed-software detection via each recipe's `detect_cmd`, a low-RAM swap guard, and pending apt updates with security patches and required reboots highlighted. |
| `02` | **Package Catalog** | 14 YAML recipes: Docker, Docker Compose, Coolify, Dokploy, CasaOS, aaPanel, Nginx Proxy Manager, Caddy, PostgreSQL, Redis, UFW, Fail2ban, Tailscale, Node.js + Git — with `INSTALLED` badges and port-collision warnings. |
| `03` | **Stack Profiles** | Reusable server blueprints. Diffs the profile against the selected host and queues only what is missing. |
| `04` | **Install Queue & Dry-Run** | Shows the exact commands, ports and memory footprint before execution. Resolves port conflicts (reassign or remove), injects a swap step when needed, streams command output line by line and refreshes inventory when done. A running queue can be stopped after the current command, or the command can be terminated at once. Reachable from the sidebar, the `Q` key and toast shortcuts. |
| `05` | **Live Terminal & Error Doctor** | Full PTY SSH terminal (`xterm.js` ↔ Rust `russh`). The optional Error Doctor sends the last 50 log lines of a failed step to an LLM endpoint you configure (Ollama, LM Studio or a cloud API). Suggested fixes never run without your approval. |
| `06` | **Vault & Day-0 Hardening** | AES-256-GCM encrypted local vault for hosts, keys, SSH and sudo passwords. Hardening wizard: SSH key deployment, root login restriction, password-auth off, custom SSH port, UFW baseline, Fail2ban, unattended security updates. SSH and firewall changes are kept only after a second login succeeds; otherwise the server restores the previous settings within 5 minutes. |
| `07` | **Docker** | List, start, stop and restart containers; inspect images on the target host. |
| `08` | **Cron** | View, audit and manage scheduled jobs. |
| `09` | **Systemd & Journald** | Unit states, service lifecycle control and filtered `journald` log streaming. |
| `10` | **Remote Files** | Browse and edit remote files and service configuration over SSH. |

The interface is available in **English and Turkish** (auto-detected, switchable at runtime) and ships with a light (**ATÖLYE**) and a dark (**KARBON**) theme.

---

## Recipes

Installers are data, not code. Each package lives in [`recipes/`](recipes) as a declarative YAML file; nothing is hardcoded in Rust or React.

```yaml
id: redis
name: Redis
category: Database & Cache
description: In-memory cache and data structure store.
supported_os: [ubuntu-22.04, ubuntu-24.04, debian-12]
min_ram_mb: 256
ports: [6379]
detect_cmd: "command -v redis-server >/dev/null 2>&1 && redis-server --version"
install_steps:
  - "sudo apt-get update -qq"
  - "sudo DEBIAN_FRONTEND=noninteractive apt-get install -y redis-server"
  - "sudo systemctl enable --now redis-server"
verify_cmd: "redis-cli ping | grep -q PONG && sudo systemctl is-active redis-server"
rollback_cmd: "sudo systemctl stop redis-server && sudo apt-get purge -y redis-server redis-tools"
```

| Field | Purpose |
| :--- | :--- |
| `detect_cmd` | Exit code `0` means the package is already installed, so the planner does not queue it again (idempotency). |
| `ports` / `min_ram_mb` | Used by the dry-run to detect collisions and low-memory hosts. |
| `install_steps` | Executed in order; the queue stops at the first failure. Write a port as `{{port:6379}}` to let users reassign it; ports without a placeholder can only be resolved by removing the package. |
| `verify_cmd` | Runs after installation (retried for up to 25 seconds); a failure is reported as a warning. |
| `rollback_cmd` | Documents how to undo the install (stored with the recipe; not run automatically). |

To add a package, drop a new `.yaml` file into `recipes/` and open a pull request.

---

## Security model

- **100% local.** SSH sessions start on your machine and go straight to your server. No relay, no control plane, no telemetry.
- **Encrypted vault.** Private keys, passphrases and credentials are encrypted with **AES-256-GCM**; the encryption key is kept in the OS keychain (Windows Credential Manager, macOS Keychain, Linux Secret Service). If no keychain is available, the key stays in a local file and the app says so. The vault is tied to this machine: copying its folder elsewhere is not enough to open it.
- **Sudo passwords stay off the command line.** They are passed through the encrypted SSH channel, not as command arguments and not written to the server's disk.
- **Nothing runs implicitly.** Dry-run plans and Error Doctor suggestions always wait for explicit operator approval.
- **Read before write.** Discovery is read-only; changes happen only through the install queue.

---

## Tech stack

| Layer | Technology |
| :--- | :--- |
| Desktop runtime | Tauri v2, Tokio, Serde, `serde_yaml`, `thiserror` |
| SSH | `russh` behind an `SshTransport` trait, with `MockSshTransport` for UI and integration tests |
| Crypto | `aes-gcm`, `keyring` |
| Frontend | React 19, TypeScript 5.7, Vite 6, Tailwind CSS 3, Zustand 5 |
| Terminal | `@xterm/xterm` 6 + `@xterm/addon-fit` |

```
forgessh/
├── recipes/          YAML package recipes (bundled with the app)
├── src/              React frontend (pages, components, hooks, store)
└── src-tauri/src/    Rust core
    ├── ssh/          SshTransport trait, russh client, mock transport, PTY
    ├── discovery/    inventory & fingerprinting
    ├── planner/      dry-run, diff, conflict resolution
    ├── recipes/      YAML recipe loader
    ├── vault/        encrypted credential store
    ├── hardening/    Day-0 hardening steps
    ├── doctor/       Error Doctor (LLM diagnosis)
    └── docker/ cron/ systemd/ files/
```

---

## Keyboard shortcuts

| Key | Action |
| :--- | :--- |
| `1` – `9`, `0` | Jump to modules `01` – `10` |
| `Q` | Open the install queue from anywhere |
| `T` | Toggle theme (ATÖLYE / KARBON) |

---

## Development

**Requirements:** [Bun](https://bun.sh/) (or Node.js), the [Rust](https://www.rust-lang.org/tools/install) stable toolchain and the [Tauri v2 prerequisites](https://v2.tauri.app/start/prerequisites/) for your OS.

```bash
bun install                                         # frontend dependencies
bun run tauri dev                                   # run the desktop app in dev mode
bun run build                                       # type-check + production frontend build
cargo test --manifest-path src-tauri/Cargo.toml     # Rust unit & integration tests
bun run tauri build                                 # build installers for the current OS
```

On Debian/Ubuntu you also need:

```bash
sudo apt-get install -y libwebkit2gtk-4.1-dev libappindicator3-dev librsvg2-dev patchelf
```

### Releasing

Push a version tag (`git tag v0.1.1 && git push origin v0.1.1`). The **Release** workflow builds macOS (universal), Windows and Linux installers and attaches them to a draft release. If one platform fails or times out, re-run just that platform from *Actions → Release → Run workflow* by choosing it in the **platform** input; its files are added to the same draft.

---

## Contributing

Issues and pull requests are welcome — especially new recipes and support for more distributions.

1. Fork the repository and create a branch.
2. Make sure `bun run build` and `cargo test --manifest-path src-tauri/Cargo.toml` pass.
3. Open a pull request describing what changed and how you tested it.

## Contributors

<table>
  <tr>
    <td align="center">
      <a href="https://github.com/ynsmrtpc">
        <img src="https://github.com/ynsmrtpc.png?size=100" width="80" alt="ynsmrtpc"><br>
        <sub><b>ynsmrtpc</b></sub>
      </a>
    </td>
  </tr>
</table>

## License

Released under the [MIT License](LICENSE).

<sub>Keywords: ssh client, ssh manager, server management, vps setup, server provisioning, devops, homelab, self-hosted, linux server, ubuntu, debian, docker, coolify, dokploy, caddy, ufw, fail2ban, server hardening, tauri, rust, react, desktop app.</sub>
