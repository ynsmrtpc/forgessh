//! Debian/Ubuntu paket güncelleme durumu. Sorgu salt okunurdur ve root gerektirmez.

use crate::models::{UpdateStatus, UpgradablePackage};
use crate::ssh::transport::SshTransport;

const STATUS_CMD: &str = r#"export LC_ALL=C
printf '__APT_STATUS__\n'
command -v apt-get >/dev/null 2>&1 || { printf 'UNSUPPORTED\n'; exit 0; }
printf 'REFRESHED=%s\n' "$(stat -c %Y /var/lib/apt/lists /var/lib/apt/periodic/update-success-stamp 2>/dev/null | sort -n | tail -n 1)"
printf 'AUTO=%s\n' "$(apt-config dump APT::Periodic::Unattended-Upgrade 2>/dev/null | cut -d'"' -f2)"
[ -e /var/run/reboot-required ] && printf 'REBOOT=1\n'
sort -u /var/run/reboot-required.pkgs 2>/dev/null | sed 's/^/REBOOT_PKG=/'
newest=$(ls -v /boot/vmlinuz-* 2>/dev/null | tail -n 1)
[ -e "/boot/vmlinuz-$(uname -r)" ] && [ "$newest" != "/boot/vmlinuz-$(uname -r)" ] && printf 'REBOOT=1\nREBOOT_PKG=%s\n' "${newest#/boot/vmlinuz-}"
apt-get -s -o Debug::NoLocking=1 upgrade --with-new-pkgs || exit 1"#;

/// Yapılandırma dosyaları için sorulmadan mevcut hali korunur; paket kaldırılmaz.
const UPGRADE_CMDS: [&str; 2] = [
    "sudo apt-get update -qq",
    "sudo DEBIAN_FRONTEND=noninteractive apt-get -y -o Dpkg::Options::=--force-confdef -o Dpkg::Options::=--force-confold upgrade --with-new-pkgs",
];

/// `refresh` verilirse önce paket listesi indirilir (sudo gerekir).
pub async fn fetch_update_status(
    transport: &dyn SshTransport,
    refresh: bool,
) -> Result<UpdateStatus, String> {
    if refresh {
        let out = transport
            .exec("sudo apt-get update -qq")
            .await
            .map_err(|e| e.to_string())?;
        if out.exit_code != 0 {
            return Err(format!("Paket listesi yenilenemedi: {}", out.stderr.trim()));
        }
    }
    let out = transport.exec(STATUS_CMD).await.map_err(|e| e.to_string())?;
    if out.exit_code != 0 {
        return Err(format!("Güncelleme durumu okunamadı: {}", out.stderr.trim()));
    }
    Ok(parse_status(&out.stdout))
}

fn parse_status(raw: &str) -> UpdateStatus {
    let mut status = UpdateStatus {
        supported: true,
        upgrade_commands: UPGRADE_CMDS.map(str::to_string).to_vec(),
        ..UpdateStatus::default()
    };
    for line in raw.lines() {
        if line == "UNSUPPORTED" {
            return UpdateStatus::default();
        } else if let Some(value) = line.strip_prefix("REFRESHED=") {
            status.lists_refreshed_at = value.trim().parse().ok();
        } else if let Some(value) = line.strip_prefix("AUTO=") {
            status.automatic_updates = !matches!(value.trim(), "" | "0");
        } else if line == "REBOOT=1" {
            status.reboot_required = true;
        } else if let Some(value) = line.strip_prefix("REBOOT_PKG=") {
            let value = value.trim().to_string();
            if !value.is_empty() && !status.reboot_packages.contains(&value) {
                status.reboot_packages.push(value);
            }
        } else if let Some(package) = line.strip_prefix("Inst ").and_then(parse_inst_line) {
            status.packages.push(package);
        }
    }
    // Güvenlik yamaları önce listelenir.
    status.packages.sort_by_key(|p| !p.security);
    status
}

/// `openssl [3.0.2-0ubuntu1.10] (3.0.2-0ubuntu1.18 Ubuntu:22.04/jammy-security [amd64])`
fn parse_inst_line(rest: &str) -> Option<UpgradablePackage> {
    let name = rest.split_whitespace().next()?.to_string();
    let (before, source) = rest.split_once('(')?;
    let current_version = before
        .split_once('[')
        .and_then(|(_, tail)| tail.split_once(']'))
        .map(|(version, _)| version.to_string());
    let new_version = source.split_whitespace().next()?.to_string();
    let source = source.to_ascii_lowercase();
    Some(UpgradablePackage {
        name,
        current_version,
        new_version,
        security: source.contains("-security") || source.contains("debian-security"),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_packages_security_and_reboot_state() {
        let status = parse_status(
            "__APT_STATUS__\nREFRESHED=1766152000\nAUTO=1\nREBOOT=1\nREBOOT_PKG=linux-base\nREBOOT_PKG=linux-base\n\
Inst vim [2:9.1.0] (2:9.1.1 Ubuntu:24.04/noble-updates [amd64])\n\
Inst openssl [3.0.13-0] (3.0.13-1 Ubuntu:24.04/noble-updates, Ubuntu:24.04/noble-security [amd64]) []\n\
Inst linux-image-6.8.0-50 (6.8.0-50.51 Ubuntu:24.04/noble-updates [amd64])\n\
Conf vim (2:9.1.1 Ubuntu:24.04/noble-updates [amd64])\n",
        );
        assert_eq!(status.packages.len(), 3);
        assert_eq!(status.packages[0].name, "openssl");
        assert!(status.packages[0].security);
        assert_eq!(status.packages[1].current_version.as_deref(), Some("2:9.1.0"));
        assert_eq!(status.packages[2].current_version, None);
        assert_eq!(status.reboot_packages, vec!["linux-base"]);
        assert!(status.reboot_required && status.automatic_updates);
        assert_eq!(status.lists_refreshed_at, Some(1766152000));
    }

    #[test]
    fn debian_security_origin_is_recognised_and_missing_apt_is_unsupported() {
        let status = parse_status(
            "Inst libc6 [2.36-9] (2.36-10 Debian-Security:12/oldstable-security [amd64])\n",
        );
        assert!(status.packages[0].security);
        assert!(!parse_status("__APT_STATUS__\nUNSUPPORTED\n").supported);
    }
}
