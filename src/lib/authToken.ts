export interface StoredPOSUser {
  userId: string;
  username: string;
  email: string;
  role: string;
  permissions?: string[];
  photoURL?: string;
  phoneNumber?: string;
  status?: boolean;
}

const TOKEN_KEY = "neverbePOSToken";
const USER_KEY = "neverbePOSUser";
const ROLE_KEY = "neverbePOSUserRole";
const PERMS_KEY = "neverbePOSUserPermissions";
const PASS_HASH_KEY = "neverbePOSUserPassHash";
const REMEMBER_PREF_KEY = "neverbePOSRememberMe";

function readAuthKey(key: string): string | null {
  try {
    return window.sessionStorage.getItem(key) ?? window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeAuthKey(key: string, value: string, persistent: boolean): void {
  try {
    const primary = persistent ? window.localStorage : window.sessionStorage;
    const secondary = persistent ? window.sessionStorage : window.localStorage;
    primary.setItem(key, value);
    secondary.removeItem(key);
  } catch {
    // Ignore storage quota errors.
  }
}

/**
 * Checks whether "Remember me" persistence is active for this session.
 * Returns true if the preference is saved in localStorage OR an existing
 * non-session token is stored in localStorage.
 */
export function getRememberMePreference(): boolean {
  try {
    const pref = window.localStorage.getItem(REMEMBER_PREF_KEY);
    if (pref === "0") return false;
    if (pref === "1") return true;
    return Boolean(window.localStorage.getItem(TOKEN_KEY));
  } catch {
    return true;
  }
}

export function setRememberMePreference(remember: boolean): void {
  try {
    window.localStorage.setItem(REMEMBER_PREF_KEY, remember ? "1" : "0");
  } catch {
    // Ignore storage errors.
  }
}

function isPersistentSession(): boolean {
  try {
    if (window.sessionStorage.getItem(TOKEN_KEY)) return false;
    if (window.localStorage.getItem(TOKEN_KEY)) return true;
    return getRememberMePreference();
  } catch {
    return true;
  }
}

/**
 * Decodes JWT expiration (`exp` unix seconds) without extra dependencies.
 * Returns null if the token is malformed or has no `exp` claim.
 */
export function getTokenExpiryMs(token: string): number | null {
  try {
    const parts = token.split(".");
    if (parts.length < 2) return null;
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), "=");
    const payload = JSON.parse(atob(padded)) as { exp?: unknown };
    return typeof payload.exp === "number" && Number.isFinite(payload.exp)
      ? payload.exp * 1000
      : null;
  } catch {
    return null;
  }
}

export function isTokenExpired(token: string): boolean {
  const expMs = getTokenExpiryMs(token);
  return expMs !== null && Date.now() >= expMs;
}

export function getPOSToken(): string | null {
  const token = readAuthKey(TOKEN_KEY);
  if (!token) return null;
  if (isTokenExpired(token)) {
    clearPOSAuth();
    return null;
  }
  return token;
}

export function setPOSToken(token: string, remember?: boolean): void {
  const persistent = typeof remember === "boolean" ? remember : isPersistentSession();
  writeAuthKey(TOKEN_KEY, token, persistent);
}

export function getPOSUser(): StoredPOSUser | null {
  try {
    const raw = readAuthKey(USER_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as StoredPOSUser;
  } catch {
    return null;
  }
}

export function setPOSUser(user: StoredPOSUser, remember?: boolean): void {
  const persistent = typeof remember === "boolean" ? remember : isPersistentSession();
  writeAuthKey(USER_KEY, JSON.stringify(user), persistent);
}

export function getPOSUserRole(): string {
  return (readAuthKey(ROLE_KEY) || "").toLowerCase();
}

export function getPOSUserPermissions(): string[] {
  try {
    const raw = readAuthKey(PERMS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function setPOSUserRoleAndPermissions(
  role: string,
  permissions: string[],
  remember?: boolean,
): void {
  const persistent = typeof remember === "boolean" ? remember : isPersistentSession();
  writeAuthKey(ROLE_KEY, role.toLowerCase(), persistent);
  writeAuthKey(PERMS_KEY, JSON.stringify(permissions || []), persistent);
}

export function getPOSUserPassHash(): string | null {
  return readAuthKey(PASS_HASH_KEY);
}

export function setPOSUserPassHash(hashHex: string, remember?: boolean): void {
  const persistent = typeof remember === "boolean" ? remember : isPersistentSession();
  writeAuthKey(PASS_HASH_KEY, hashHex, persistent);
}

export function clearPOSAuth(): void {
  try {
    for (const storage of [window.sessionStorage, window.localStorage]) {
      storage.removeItem(TOKEN_KEY);
      storage.removeItem(USER_KEY);
      storage.removeItem(ROLE_KEY);
      storage.removeItem(PERMS_KEY);
      storage.removeItem(PASS_HASH_KEY);
    }
    window.localStorage.removeItem("posInvoiceId");
    window.localStorage.removeItem("nvrUser");
  } catch {
    // Ignore storage errors.
  }
}
