import type { StackProfile } from "./types";

export const BUILT_IN_PROFILES: StackProfile[] = [
  {
    id: "standard-vps-starter",
    name: "Standart VPS Başlangıcım",
    description:
      "Yeni sunucularda ilk gün kurulumu için Docker, Compose, UFW, Fail2Ban ve Tailscale temel yığını.",
    recipeIds: ["docker", "docker-compose", "ufw", "fail2ban", "tailscale"],
    builtIn: true,
    platform: "linux",
  },
  {
    id: "paas-container-stack",
    name: "PaaS & Konteyner Yığını",
    description:
      "Tek tıkla uygulama dağıtımı, ilişkisel veritabanı ve bellek içi önbellek için tam PaaS yığını.",
    recipeIds: ["docker", "docker-compose", "coolify", "postgresql", "redis"],
    builtIn: true,
    platform: "linux",
  },
  {
    id: "security-reverse-proxy",
    name: "Güvenlik & Ters Vekil",
    description:
      "Otomatik HTTPS sonlandırma, güvenlik duvarı ve kaba kuvvet koruması içeren kenar ağ yığını.",
    recipeIds: ["ufw", "fail2ban", "caddy", "tailscale"],
    builtIn: true,
    platform: "linux",
  },
];
