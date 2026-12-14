use std::fs;
use std::path::PathBuf;

use crate::models::RecipeSpec;

/// Reçete YAML dosyalarının bulunduğu dizini çalışma dizininden veya üst dizinden çözer.
pub fn resolve_recipes_dir() -> PathBuf {
    if let Ok(cwd) = std::env::current_dir() {
        let direct = cwd.join("recipes");
        if direct.is_dir() {
            return direct;
        }
        if let Some(parent) = cwd.parent() {
            let parent_recipes = parent.join("recipes");
            if parent_recipes.is_dir() {
                return parent_recipes;
            }
        }
    }

    let manifest_parent = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../recipes");
    if manifest_parent.is_dir() {
        return manifest_parent;
    }

    PathBuf::from("recipes")
}

/// Reçete klasöründeki tüm `*.yaml` dosyalarını okuyup `id` alanına göre sıralayarak döner.
pub fn load_all_recipes() -> Result<Vec<RecipeSpec>, String> {
    let dir = resolve_recipes_dir();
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

#[cfg(test)]
mod tests {
    use super::*;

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
}
