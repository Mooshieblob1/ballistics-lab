use crate::types::{WeaponCatalog, WeaponId, WeaponSpec};
use std::sync::OnceLock;

const WEAPONS_JSON: &str = include_str!("weapons_data.json");

static CATALOG: OnceLock<WeaponCatalog> = OnceLock::new();

pub fn catalog() -> &'static WeaponCatalog {
    CATALOG.get_or_init(|| {
        serde_json::from_str::<WeaponCatalog>(WEAPONS_JSON)
            .expect("embedded weapons_data.json must deserialize cleanly")
    })
}

pub fn get_weapon(id: WeaponId) -> &'static WeaponSpec {
    catalog()
        .weapons
        .get(&id)
        .expect("WeaponCatalog must contain every WeaponId variant")
}
