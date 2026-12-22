use std::fs;
use std::path::{Path, PathBuf};

use crate::models::RecipeSpec;

fn dir_has_yaml_files(dir: &Path) -> bool {
    if !dir.is_dir() {
        return false;
    }
    let Ok(entries) = fs::read_dir(dir) else {
        return false;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_file()
            && path
                .extension()
                .and_then(|ext| ext.to_str())
                .is_some_and(|ext| ext.eq_ignore_ascii_case("yaml"))
        {
            return true;
        }
    }
    false
}

/// Reçete YAML dosyalarının bulunduğu dizini Tauri resource dizini, executable yanı,
/// çalışma dizini veya üst dizinlerden çözer.
pub fn resolve_recipes_dir_with_resource(resource_dir: Option<&Path>) -> PathBuf {
    if let Some(res_dir) = resource_dir {
        let candidates = [res_dir.join("recipes"), res_dir.join("_up_").join("recipes")];
        for candidate in candidates {
            if dir_has_yaml_files(&candidate) {
                return candidate;
            }
        }
    }

    if let Ok(exe_path) = std::env::current_exe() {
        if let Some(exe_dir) = exe_path.parent() {
            let mut candidates = vec![
                exe_dir.join("recipes"),
                exe_dir.join("_up_").join("recipes"),
                exe_dir.join("resources").join("recipes"),
                exe_dir.join("resources").join("_up_").join("recipes"),
            ];
            if let Some(exe_parent) = exe_dir.parent() {
                candidates.push(exe_parent.join("Resources").join("recipes"));
                candidates.push(exe_parent.join("Resources").join("_up_").join("recipes"));
                candidates.push(exe_parent.join("resources").join("recipes"));
                candidates.push(exe_parent.join("resources").join("_up_").join("recipes"));
            }
            for candidate in candidates {
                if dir_has_yaml_files(&candidate) {
                    return candidate;
                }
            }
        }
    }

    if let Ok(cwd) = std::env::current_dir() {
        let mut candidates = vec![cwd.join("recipes"), cwd.join("_up_").join("recipes")];
        if let Some(parent) = cwd.parent() {
            candidates.push(parent.join("recipes"));
        }
        for candidate in candidates {
            if dir_has_yaml_files(&candidate) {
                return candidate;
            }
        }
    }

    let manifest_parent = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../recipes");
    if dir_has_yaml_files(&manifest_parent) {
        return manifest_parent;
    }

    PathBuf::from("recipes")
}

/// Reçete YAML dosyalarının bulunduğu dizini çalışma dizininden veya üst dizinden çözer.
pub fn resolve_recipes_dir() -> PathBuf {
    resolve_recipes_dir_with_resource(None)
}

/// Belirtilen Tauri resource dizini öncelikli olmak üzere tüm `*.yaml` dosyalarını okuyup `id` alanına göre sıralayarak döner.
pub fn load_all_recipes_from(resource_dir: Option<&Path>) -> Result<Vec<RecipeSpec>, String> {
    let dir = resolve_recipes_dir_with_resource(resource_dir);
    let entries = fs::read_dir(&dir)
        .map_err(|e| format!("Reçete dizini okunamadı ({}): {}", dir.display(), e))?;

    let mut recipes = Vec::new();
    for entry_res in entries {
        let entry = entry_res
            .map_err(|e| format!("Reçete dizin girdisi okunamadı: {}", e))?;
        let path = entry.path();
        if !path.is_file() {
            continue;
        }

        let is_yaml = path
            .extension()
            .and_then(|ext| ext.to_str())
            .map(|ext| ext.eq_ignore_ascii_case("yaml"))
            .unwrap_or(false);
        if !is_yaml {
            continue;
        }

        let raw = fs::read_to_string(&path)
            .map_err(|e| format!("Reçete dosyası okunamadı ({}): {}", path.display(), e))?;
        let spec: RecipeSpec = serde_yaml::from_str(&raw)
            .map_err(|e| format!("Reçete YAML ayrıştırma hatası ({}): {}", path.display(), e))?;
        recipes.push(spec);
    }

    recipes.sort_by(|a, b| a.id.cmp(&b.id));
    Ok(recipes)
}

/// Reçete klasöründeki tüm `*.yaml` dosyalarını okuyup `id` alanına göre sıralayarak döner.
pub fn load_all_recipes() -> Result<Vec<RecipeSpec>, String> {
    load_all_recipes_from(None)
}

#[cfg(test)]
mod tests {
    use super::*;
    use uuid::Uuid;

    #[test]
    fn loads_all_14_yaml_recipes_without_error() {
        let recipes = load_all_recipes().expect("Tüm YAML reçeteleri hatasız okunmalı");
        assert_eq!(recipes.len(), 14, "Projedeki 14 YAML reçete yüklenmeli");
        assert!(recipes.windows(2).all(|w| w[0].id <= w[1].id));
        for recipe in &recipes {
            assert!(!recipe.id.trim().is_empty());
            assert!(!recipe.name.trim().is_empty());
        }
    }

    #[test]
    fn port_placeholders_refer_to_declared_ports() {
        for recipe in load_all_recipes().expect("reçeteler okunmalı") {
            let mut text = recipe.install_steps.join("\n");
            text.push_str(&recipe.verify_cmd);
            for port in &recipe.ports {
                text = text.replace(&format!("{{{{port:{port}}}}}"), "");
            }
            assert!(!text.contains("{{port:"), "{}: tanımsız port", recipe.id);
        }
    }

    #[test]
    fn resolves_recipes_from_resource_dir_and_up_subdir() {
        let base = std::env::temp_dir().join(format!("forgessh-recipes-test-{}", Uuid::new_v4()));

        let direct_res = base.join("direct");
        let direct_recipes = direct_res.join("recipes");
        fs::create_dir_all(&direct_recipes).expect("geçici direct recipes dizini oluşturulabilmeli");
        fs::write(direct_recipes.join("sample.yaml"), "id: sample\n").expect("örnek yaml yazılabilmeli");

        assert_eq!(
            resolve_recipes_dir_with_resource(Some(&direct_res)),
            direct_recipes
        );

        let up_res = base.join("bundled");
        let up_recipes = up_res.join("_up_").join("recipes");
        fs::create_dir_all(&up_recipes).expect("geçici _up_/recipes dizini oluşturulabilmeli");
        fs::write(up_recipes.join("sample.yaml"), "id: sample\n").expect("örnek yaml yazılabilmeli");

        assert_eq!(
            resolve_recipes_dir_with_resource(Some(&up_res)),
            up_recipes
        );

        let _ = fs::remove_dir_all(&base);
    }
}
