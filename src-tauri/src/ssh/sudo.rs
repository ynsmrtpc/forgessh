//! Parola isteyen `sudo` için komut sarmalayıcı.
//!
//! Parola komut satırına (süreç listesinde görünür) veya diske yazılmaz: SSH kanalının standart
//! girdisinden okunur ve `sudo`ya yalnızca askpass yardımcısı üzerinden, ortam değişkeniyle verilir.

/// Komutta `sudo` sözcüğü geçiyor mu?
pub fn uses_sudo(command: &str) -> bool {
    command
        .split(|c: char| !(c.is_ascii_alphanumeric() || matches!(c, '_' | '-' | '/' | '.')))
        .any(|word| word == "sudo")
}

/// `single_use` doğrulama içindir: yanlış parolanın art arda denenip hesabı kilitlemesini önler.
pub fn wrap_with_password(command: &str, single_use: bool) -> String {
    let once = if single_use {
        r#"[ -e "$0.used" ] && exit 1; : > "$0.used"; "#
    } else {
        ""
    };
    format!(
        r#"IFS= read -r __fs_pw
__fs_ask=$(mktemp "$HOME/.forgessh-askpass.XXXXXX") || exit 1
trap 'rm -f "$__fs_ask" "$__fs_ask.used"' EXIT
trap 'exit 143' HUP TERM
cat > "$__fs_ask" <<'__FS_ASKPASS__'
#!/bin/sh
{once}printf '%s\n' "$FORGESSH_SUDO_PW"
__FS_ASKPASS__
chmod 700 "$__fs_ask"
sudo() {{ [ "$1" = "-n" ] && shift; FORGESSH_SUDO_PW=$__fs_pw SUDO_ASKPASS=$__fs_ask command sudo -A "$@"; }}
{command}"#
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_sudo_as_a_word_only() {
        assert!(uses_sudo("curl x | sudo sh"));
        assert!(uses_sudo("(sudo -n docker ps)"));
        assert!(!uses_sudo("ls /etc/sudoers"));
        assert!(!uses_sudo("cat pseudo.txt"));
    }
}
