use aes_gcm::aead::{Aead, KeyInit};
use aes_gcm::{Aes256Gcm, Nonce};
use rusqlite::{params, Connection};
use sha2::{Digest, Sha256};
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};

const SALT: &[u8] = b"mecraft-entitlements-storage-v1";

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct AccountEntitlementsPayload {
    pub user_id: String,
    pub email: String,
    pub tier: String,
    pub full_name: Option<String>,
    pub avatar_url: Option<String>,
    pub storage_used_bytes: u64,
    pub storage_limit_bytes: u64,
    pub studios_json: String,
    pub features_json: String,
    pub synced_at: u64,
    pub expires_at: u64,
    pub offline_grace_until: u64,
    pub hmac_signature: String,
    pub access_token: Option<String>,
    pub refresh_token: Option<String>,
    #[serde(default)]
    pub is_offline_valid: bool,
}

fn current_timestamp_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn read_os_machine_id() -> String {
    #[cfg(target_os = "windows")]
    {
        return windows_registry::LOCAL_MACHINE
            .open(r"SOFTWARE\Microsoft\Cryptography")
            .and_then(|key| key.get_string("MachineGuid"))
            .unwrap_or_else(|_| "mecraft-default-win-guid".into());
    }
    #[cfg(target_os = "macos")]
    {
        if let Ok(out) = std::process::Command::new("ioreg")
            .args(["-rd1", "-c", "IOPlatformExpertDevice"])
            .output()
        {
            let stdout = String::from_utf8_lossy(&out.stdout);
            for line in stdout.lines() {
                if line.contains("IOPlatformUUID") {
                    if let Some(uuid) = line.split('"').nth(3) {
                        if !uuid.trim().is_empty() {
                            return uuid.trim().to_string();
                        }
                    }
                }
            }
        }
        return "mecraft-default-macos-guid".into();
    }
    #[cfg(target_os = "linux")]
    {
        if let Ok(id) = std::fs::read_to_string("/etc/machine-id") {
            let trimmed = id.trim();
            if !trimmed.is_empty() {
                return trimmed.to_string();
            }
        }
        if let Ok(id) = std::fs::read_to_string("/var/lib/dbus/machine-id") {
            let trimmed = id.trim();
            if !trimmed.is_empty() {
                return trimmed.to_string();
            }
        }
        return "mecraft-default-linux-guid".into();
    }
    #[cfg(not(any(target_os = "windows", target_os = "macos", target_os = "linux")))]
    {
        "mecraft-default-generic-guid".into()
    }
}

fn derive_machine_key() -> [u8; 32] {
    let mut hasher = Sha256::new();
    hasher.update(SALT);
    hasher.update(read_os_machine_id().as_bytes());

    if let Ok(user) = std::env::var("USERNAME").or_else(|_| std::env::var("USER")) {
        hasher.update(user.as_bytes());
    }

    let result = hasher.finalize();
    let mut key = [0u8; 32];
    key.copy_from_slice(&result);
    key
}

fn hmac_sha256(key: &[u8], message: &[u8]) -> [u8; 32] {
    const BLOCK_SIZE: usize = 64;
    let mut key_block = [0u8; BLOCK_SIZE];
    if key.len() > BLOCK_SIZE {
        let hashed = Sha256::digest(key);
        key_block[..32].copy_from_slice(&hashed);
    } else {
        key_block[..key.len()].copy_from_slice(key);
    }

    let mut o_key_pad = [0x5cu8; BLOCK_SIZE];
    let mut i_key_pad = [0x36u8; BLOCK_SIZE];
    for i in 0..BLOCK_SIZE {
        o_key_pad[i] ^= key_block[i];
        i_key_pad[i] ^= key_block[i];
    }

    let mut inner = Sha256::new();
    inner.update(&i_key_pad);
    inner.update(message);
    let inner_hash = inner.finalize();

    let mut outer = Sha256::new();
    outer.update(&o_key_pad);
    outer.update(&inner_hash);
    let result = outer.finalize();

    let mut out = [0u8; 32];
    out.copy_from_slice(&result);
    out
}

fn hex_encode(bytes: &[u8]) -> String {
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let mut s = String::with_capacity(bytes.len() * 2);
    for &b in bytes {
        s.push(HEX[(b >> 4) as usize] as char);
        s.push(HEX[(b & 0x0f) as usize] as char);
    }
    s
}

fn constant_time_eq(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    let mut diff = 0u8;
    for (&x, &y) in a.iter().zip(b.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

fn append_len_prefixed(buf: &mut Vec<u8>, bytes: &[u8]) {
    buf.extend_from_slice(&(bytes.len() as u64).to_be_bytes());
    buf.extend_from_slice(bytes);
}

pub fn compute_entitlements_mac(payload: &AccountEntitlementsPayload, key: &[u8; 32]) -> String {
    let mut msg = Vec::with_capacity(256);
    msg.extend_from_slice(b"mecraft-entitlements-mac-v1");
    append_len_prefixed(&mut msg, payload.user_id.as_bytes());
    append_len_prefixed(&mut msg, payload.email.as_bytes());
    append_len_prefixed(&mut msg, payload.tier.as_bytes());
    msg.extend_from_slice(&payload.storage_used_bytes.to_be_bytes());
    msg.extend_from_slice(&payload.storage_limit_bytes.to_be_bytes());
    append_len_prefixed(&mut msg, payload.studios_json.as_bytes());
    append_len_prefixed(&mut msg, payload.features_json.as_bytes());
    msg.extend_from_slice(&payload.synced_at.to_be_bytes());
    msg.extend_from_slice(&payload.expires_at.to_be_bytes());
    msg.extend_from_slice(&payload.offline_grace_until.to_be_bytes());
    hex_encode(&hmac_sha256(key, &msg))
}

fn encrypt_vault_data(plaintext: &[u8], key: &[u8; 32]) -> Result<(Vec<u8>, Vec<u8>), String> {
    let cipher = Aes256Gcm::new_from_slice(key).map_err(|e| e.to_string())?;

    // Create a deterministic 12-byte nonce based on timestamp and hash of payload
    let mut nonce_hasher = Sha256::new();
    nonce_hasher.update(&current_timestamp_ms().to_be_bytes());
    nonce_hasher.update(plaintext);
    let nonce_hash = nonce_hasher.finalize();
    let nonce_bytes = &nonce_hash[0..12];
    let nonce = Nonce::from_slice(nonce_bytes);

    let ciphertext = cipher
        .encrypt(nonce, plaintext)
        .map_err(|e| format!("Encryption error: {e}"))?;

    Ok((nonce_bytes.to_vec(), ciphertext))
}

fn decrypt_vault_data(
    nonce_bytes: &[u8],
    ciphertext: &[u8],
    key: &[u8; 32],
) -> Result<Vec<u8>, String> {
    if nonce_bytes.len() != 12 {
        return Err("Invalid nonce length".into());
    }
    let cipher = Aes256Gcm::new_from_slice(key).map_err(|e| e.to_string())?;
    let nonce = Nonce::from_slice(nonce_bytes);

    cipher
        .decrypt(nonce, ciphertext)
        .map_err(|e| format!("Decryption error: {e}"))
}

pub fn get_storage_dir() -> PathBuf {
    if let Ok(local_app_data) = std::env::var("LOCALAPPDATA") {
        PathBuf::from(local_app_data).join("meCraft").join("storage")
    } else if let Ok(home) = std::env::var("USERPROFILE").or_else(|_| std::env::var("HOME")) {
        PathBuf::from(home).join(".mecraft").join("storage")
    } else {
        std::env::temp_dir().join("meCraft").join("storage")
    }
}

pub fn get_database_path() -> PathBuf {
    get_storage_dir().join("entitlements.db")
}

pub fn open_database(path: &std::path::Path) -> Result<Connection, String> {
    if let Some(parent) = path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    let conn = Connection::open(path).map_err(|e| format!("Failed to open SQLite database: {e}"))?;

    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS account_entitlements (
            user_id TEXT PRIMARY KEY,
            email TEXT NOT NULL,
            tier TEXT NOT NULL,
            full_name TEXT,
            avatar_url TEXT,
            storage_used_bytes INTEGER NOT NULL,
            storage_limit_bytes INTEGER NOT NULL,
            studios_json TEXT NOT NULL,
            features_json TEXT NOT NULL,
            synced_at INTEGER NOT NULL,
            expires_at INTEGER NOT NULL,
            offline_grace_until INTEGER NOT NULL,
            hmac_signature TEXT NOT NULL,
            updated_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS secure_vault (
            vault_key TEXT PRIMARY KEY,
            nonce BLOB NOT NULL,
            ciphertext BLOB NOT NULL,
            updated_at INTEGER NOT NULL
        );",
    )
    .map_err(|e| format!("Failed to initialize database schema: {e}"))?;

    Ok(conn)
}

pub fn save_account_entitlements_to_path(
    db_path: &std::path::Path,
    payload: AccountEntitlementsPayload,
) -> Result<(), String> {
    let mut conn = open_database(db_path)?;
    let now = current_timestamp_ms();
    let key = derive_machine_key();
    let computed_mac = compute_entitlements_mac(&payload, &key);

    let tx = conn
        .transaction()
        .map_err(|e| format!("Failed to start transaction: {e}"))?;

    tx.execute(
        "INSERT INTO account_entitlements (
            user_id, email, tier, full_name, avatar_url,
            storage_used_bytes, storage_limit_bytes,
            studios_json, features_json,
            synced_at, expires_at, offline_grace_until,
            hmac_signature, updated_at
        ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)
        ON CONFLICT(user_id) DO UPDATE SET
            email = excluded.email,
            tier = excluded.tier,
            full_name = excluded.full_name,
            avatar_url = excluded.avatar_url,
            storage_used_bytes = excluded.storage_used_bytes,
            storage_limit_bytes = excluded.storage_limit_bytes,
            studios_json = excluded.studios_json,
            features_json = excluded.features_json,
            synced_at = excluded.synced_at,
            expires_at = excluded.expires_at,
            offline_grace_until = excluded.offline_grace_until,
            hmac_signature = excluded.hmac_signature,
            updated_at = excluded.updated_at;",
        params![
            payload.user_id,
            payload.email,
            payload.tier,
            payload.full_name,
            payload.avatar_url,
            payload.storage_used_bytes as i64,
            payload.storage_limit_bytes as i64,
            payload.studios_json,
            payload.features_json,
            payload.synced_at as i64,
            payload.expires_at as i64,
            payload.offline_grace_until as i64,
            computed_mac,
            now as i64,
        ],
    )
    .map_err(|e| format!("Failed to write account entitlements: {e}"))?;

    // Encrypt and store tokens in secure_vault if provided
    if payload.access_token.is_some() || payload.refresh_token.is_some() {
        let tokens_json = serde_json::json!({
            "accessToken": payload.access_token,
            "refreshToken": payload.refresh_token,
            "userId": payload.user_id,
        });
        let (nonce, ciphertext) =
            encrypt_vault_data(tokens_json.to_string().as_bytes(), &key)?;

        tx.execute(
            "INSERT INTO secure_vault (vault_key, nonce, ciphertext, updated_at)
            VALUES (?1, ?2, ?3, ?4)
            ON CONFLICT(vault_key) DO UPDATE SET
                nonce = excluded.nonce,
                ciphertext = excluded.ciphertext,
                updated_at = excluded.updated_at;",
            params!["auth_tokens", nonce, ciphertext, now as i64],
        )
        .map_err(|e| format!("Failed to write secure vault: {e}"))?;
    }

    tx.commit()
        .map_err(|e| format!("Failed to commit transaction: {e}"))?;

    Ok(())
}

#[tauri::command]
pub fn save_account_entitlements(payload: AccountEntitlementsPayload) -> Result<(), String> {
    let db_path = get_database_path();
    save_account_entitlements_to_path(&db_path, payload)
}

pub fn load_account_entitlements_from_path(
    db_path: &std::path::Path,
) -> Result<Option<AccountEntitlementsPayload>, String> {
    if !db_path.exists() {
        return Ok(None);
    }
    let conn = open_database(db_path)?;
    let now = current_timestamp_ms();

    let mut stmt = conn
        .prepare(
            "SELECT user_id, email, tier, full_name, avatar_url,
                    storage_used_bytes, storage_limit_bytes,
                    studios_json, features_json,
                    synced_at, expires_at, offline_grace_until,
                    hmac_signature
             FROM account_entitlements
             ORDER BY updated_at DESC
             LIMIT 1;",
        )
        .map_err(|e| format!("Failed to query entitlements: {e}"))?;

    let mut rows = stmt
        .query([])
        .map_err(|e| format!("Failed to execute query: {e}"))?;

    let Some(row) = rows.next().map_err(|e| format!("Row error: {e}"))? else {
        return Ok(None);
    };

    let user_id: String = row.get(0).map_err(|e| e.to_string())?;
    let email: String = row.get(1).map_err(|e| e.to_string())?;
    let tier: String = row.get(2).map_err(|e| e.to_string())?;
    let full_name: Option<String> = row.get(3).ok();
    let avatar_url: Option<String> = row.get(4).ok();
    let storage_used_bytes: i64 = row.get(5).unwrap_or(0);
    let storage_limit_bytes: i64 = row.get(6).unwrap_or(104857600);
    let studios_json: String = row.get(7).map_err(|e| e.to_string())?;
    let features_json: String = row.get(8).map_err(|e| e.to_string())?;
    let synced_at: i64 = row.get(9).unwrap_or(0);
    let expires_at: i64 = row.get(10).unwrap_or(0);
    let offline_grace_until: i64 = row.get(11).unwrap_or(0);
    let hmac_signature: String = row.get(12).map_err(|e| e.to_string())?;

    let key = derive_machine_key();
    let mut loaded = AccountEntitlementsPayload {
        user_id,
        email,
        tier,
        full_name,
        avatar_url,
        storage_used_bytes: storage_used_bytes.max(0) as u64,
        storage_limit_bytes: storage_limit_bytes.max(0) as u64,
        studios_json,
        features_json,
        synced_at: synced_at.max(0) as u64,
        expires_at: expires_at.max(0) as u64,
        offline_grace_until: offline_grace_until.max(0) as u64,
        hmac_signature: hmac_signature.clone(),
        access_token: None,
        refresh_token: None,
        is_offline_valid: false,
    };

    let expected_mac = compute_entitlements_mac(&loaded, &key);
    let mac_valid = !hmac_signature.is_empty()
        && constant_time_eq(hmac_signature.as_bytes(), expected_mac.as_bytes());
    let time_valid = (now as i64) <= offline_grace_until;

    if mac_valid {
        if let Ok(mut vault_stmt) = conn.prepare("SELECT nonce, ciphertext FROM secure_vault WHERE vault_key = 'auth_tokens';") {
            if let Ok(mut vault_rows) = vault_stmt.query([]) {
                if let Ok(Some(vault_row)) = vault_rows.next() {
                    let nonce: Vec<u8> = vault_row.get(0).unwrap_or_default();
                    let ciphertext: Vec<u8> = vault_row.get(1).unwrap_or_default();
                    if let Ok(plaintext) = decrypt_vault_data(&nonce, &ciphertext, &key) {
                        if let Ok(json) = serde_json::from_slice::<serde_json::Value>(&plaintext) {
                            loaded.access_token = json["accessToken"].as_str().map(|s| s.to_string());
                            loaded.refresh_token = json["refreshToken"].as_str().map(|s| s.to_string());
                        }
                    }
                }
            }
        }
    } else {
        log::warn!("Entitlements HMAC-SHA256 verification failed for user_id={}; marking offline cache invalid", loaded.user_id);
    }

    loaded.is_offline_valid = mac_valid && time_valid;

    Ok(Some(loaded))
}

#[tauri::command]
pub fn load_account_entitlements() -> Result<Option<AccountEntitlementsPayload>, String> {
    let db_path = get_database_path();
    load_account_entitlements_from_path(&db_path)
}

#[tauri::command]
pub fn clear_account_entitlements() -> Result<(), String> {
    let db_path = get_database_path();
    if !db_path.exists() {
        return Ok(());
    }
    let conn = open_database(&db_path)?;
    conn.execute_batch(
        "DELETE FROM account_entitlements;
         DELETE FROM secure_vault;",
    )
    .map_err(|e| format!("Failed to clear entitlements: {e}"))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_aes_gcm_encryption_roundtrip() {
        let key = derive_machine_key();
        let sample = b"secret_access_token_12345_meCraft";
        let (nonce, ciphertext) = encrypt_vault_data(sample, &key).expect("encryption succeeds");
        assert_ne!(ciphertext, sample);
        let decrypted = decrypt_vault_data(&nonce, &ciphertext, &key).expect("decryption succeeds");
        assert_eq!(decrypted, sample);
    }

    #[test]
    fn test_sqlite_entitlements_crud() {
        let temp = tempfile::tempdir().unwrap();
        let db_path = temp.path().join("test_entitlements.db");
        let conn = open_database(&db_path).unwrap();

        let now = current_timestamp_ms();
        let payload = AccountEntitlementsPayload {
            user_id: "usr_unit_test".into(),
            email: "tester@mecraft.dev".into(),
            tier: "pro_monthly".into(),
            full_name: Some("Unit Tester".into()),
            avatar_url: None,
            storage_used_bytes: 1024,
            storage_limit_bytes: 10737418240,
            studios_json: r#"{"mepdf":{"unlocked":true}}"#.into(),
            features_json: r#"{"feature:4k_render":true}"#.into(),
            synced_at: now,
            expires_at: now + 30 * 86400 * 1000,
            offline_grace_until: now + 30 * 86400 * 1000,
            hmac_signature: "sig_abc123".into(),
            access_token: Some("jwt_token_val".into()),
            refresh_token: Some("refresh_token_val".into()),
            is_offline_valid: true,
        };

        // Manual save using conn to test logic
        let key = derive_machine_key();
        let tokens_json = serde_json::json!({
            "accessToken": payload.access_token,
            "refreshToken": payload.refresh_token,
        });
        let (nonce, ciphertext) = encrypt_vault_data(tokens_json.to_string().as_bytes(), &key).unwrap();

        conn.execute(
            "INSERT INTO account_entitlements VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)",
            params![
                payload.user_id,
                payload.email,
                payload.tier,
                payload.full_name,
                payload.avatar_url,
                payload.storage_used_bytes as i64,
                payload.storage_limit_bytes as i64,
                payload.studios_json,
                payload.features_json,
                payload.synced_at as i64,
                payload.expires_at as i64,
                payload.offline_grace_until as i64,
                payload.hmac_signature,
                now as i64,
            ],
        ).unwrap();

        conn.execute(
            "INSERT INTO secure_vault VALUES (?1, ?2, ?3, ?4)",
            params!["auth_tokens", nonce, ciphertext, now as i64],
        ).unwrap();

        // Query back
        let (email, tier, decrypted_token): (String, String, String) = conn
            .query_row(
                "SELECT e.email, e.tier, v.ciphertext FROM account_entitlements e
                 JOIN secure_vault v ON v.vault_key = 'auth_tokens' WHERE e.user_id = ?1",
                params![payload.user_id],
                |row| {
                    let e: String = row.get(0)?;
                    let t: String = row.get(1)?;
                    let c: Vec<u8> = row.get(2)?;
                    Ok((e, t, String::from_utf8_lossy(&c).to_string()))
                },
            )
            .unwrap();

        assert_eq!(email, "tester@mecraft.dev");
        assert_eq!(tier, "pro_monthly");
        assert!(!decrypted_token.is_empty());
    }

    #[test]
    fn test_hmac_sha256_rfc4231_vector() {
        // RFC 4231 Test Case 2: key = "Jefe", data = "what do ya want for nothing?"
        let mac = hmac_sha256(b"Jefe", b"what do ya want for nothing?");
        assert_eq!(
            hex_encode(&mac),
            "5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843"
        );
    }

    fn make_sample_payload(now: u64, grace_offset_ms: i64) -> AccountEntitlementsPayload {
        let offline_grace_until = if grace_offset_ms >= 0 {
            now + grace_offset_ms as u64
        } else {
            now.saturating_sub((-grace_offset_ms) as u64)
        };
        AccountEntitlementsPayload {
            user_id: "usr_mac_test".into(),
            email: "mac@mecraft.dev".into(),
            tier: "free_member".into(),
            full_name: Some("MAC Tester".into()),
            avatar_url: None,
            storage_used_bytes: 2048,
            storage_limit_bytes: 104857600,
            studios_json: r#"{"mepdf":{"unlocked":true,"accessLevel":"basic"}}"#.into(),
            features_json: r#"{"feature:4k_render":false}"#.into(),
            synced_at: now,
            expires_at: now + 30 * 86400 * 1000,
            offline_grace_until,
            hmac_signature: "client_placeholder".into(),
            access_token: Some("jwt_access_secret".into()),
            refresh_token: Some("jwt_refresh_secret".into()),
            is_offline_valid: false,
        }
    }

    #[test]
    fn test_entitlements_save_load_verifies_hmac_and_tokens() {
        let temp = tempfile::tempdir().unwrap();
        let db_path = temp.path().join("mac_roundtrip.db");
        let now = current_timestamp_ms();
        let payload = make_sample_payload(now, 30 * 86400 * 1000);

        save_account_entitlements_to_path(&db_path, payload).expect("save succeeds");
        let loaded = load_account_entitlements_from_path(&db_path)
            .expect("load succeeds")
            .expect("row exists");

        assert!(loaded.is_offline_valid);
        assert_eq!(loaded.hmac_signature.len(), 64);
        assert_eq!(loaded.access_token.as_deref(), Some("jwt_access_secret"));
        assert_eq!(loaded.refresh_token.as_deref(), Some("jwt_refresh_secret"));
    }

    #[test]
    fn test_entitlements_tamper_rejection_on_tier_modification() {
        let temp = tempfile::tempdir().unwrap();
        let db_path = temp.path().join("mac_tamper_tier.db");
        let now = current_timestamp_ms();
        let payload = make_sample_payload(now, 30 * 86400 * 1000);

        save_account_entitlements_to_path(&db_path, payload).expect("save succeeds");

        // Directly tamper with SQLite row to escalate tier from free_member to lifetime
        let conn = open_database(&db_path).unwrap();
        conn.execute(
            "UPDATE account_entitlements SET tier = 'lifetime' WHERE user_id = 'usr_mac_test';",
            [],
        )
        .unwrap();

        let loaded = load_account_entitlements_from_path(&db_path)
            .expect("load succeeds")
            .expect("row exists");

        assert!(!loaded.is_offline_valid, "tampered tier must fail MAC verification");
        assert!(loaded.access_token.is_none(), "tampered row must not expose vault access_token");
        assert!(loaded.refresh_token.is_none(), "tampered row must not expose vault refresh_token");
    }

    #[test]
    fn test_entitlements_tamper_rejection_on_grace_and_features() {
        let temp = tempfile::tempdir().unwrap();
        let db_path = temp.path().join("mac_tamper_features.db");
        let now = current_timestamp_ms();
        let payload = make_sample_payload(now, 30 * 86400 * 1000);

        save_account_entitlements_to_path(&db_path, payload).expect("save succeeds");

        let conn = open_database(&db_path).unwrap();
        conn.execute(
            "UPDATE account_entitlements SET features_json = '{\"feature:4k_render\":true}', offline_grace_until = offline_grace_until + 999999999 WHERE user_id = 'usr_mac_test';",
            [],
        )
        .unwrap();

        let loaded = load_account_entitlements_from_path(&db_path)
            .expect("load succeeds")
            .expect("row exists");

        assert!(!loaded.is_offline_valid, "tampered features/grace must fail MAC verification");
    }

    #[test]
    fn test_entitlements_expired_grace_period_marks_invalid() {
        let temp = tempfile::tempdir().unwrap();
        let db_path = temp.path().join("mac_expired.db");
        let now = current_timestamp_ms();
        let payload = make_sample_payload(now, -60_000); // expired 1 minute ago

        save_account_entitlements_to_path(&db_path, payload).expect("save succeeds");

        let loaded = load_account_entitlements_from_path(&db_path)
            .expect("load succeeds")
            .expect("row exists");

        assert!(!loaded.is_offline_valid, "expired grace period must mark offline cache invalid");
    }

    #[test]
    fn test_cross_platform_machine_id_and_key_determinism() {
        let machine_id = read_os_machine_id();
        assert!(!machine_id.trim().is_empty());
        assert_eq!(derive_machine_key(), derive_machine_key());
    }
}
