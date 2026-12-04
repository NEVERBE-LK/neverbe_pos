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

export function getPOSToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setPOSToken(token: string): void {
  try {
    window.localStorage.setItem(TOKEN_KEY, token);
  } catch {
    // Ignore storage quota errors.
  }
}

export function getPOSUser(): StoredPOSUser | null {
  try {
    const raw = window.localStorage.getItem(USER_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as StoredPOSUser;
  } catch {
    return null;
  }
}

export function setPOSUser(user: StoredPOSUser): void {
  try {
    window.localStorage.setItem(USER_KEY, JSON.stringify(user));
  } catch {
    // Ignore storage errors.
  }
}

export function clearPOSAuth(): void {
  try {
    window.localStorage.removeItem(TOKEN_KEY);
    window.localStorage.removeItem(USER_KEY);
    window.localStorage.removeItem("neverbePOSUserRole");
    window.localStorage.removeItem("neverbePOSUserPermissions");
    window.localStorage.removeItem("neverbePOSUserPassHash");
    window.localStorage.removeItem("neverbePOSStockId");
    window.localStorage.removeItem("neverbePOSCachedStocks");
    window.localStorage.removeItem("posInvoiceId");
    window.localStorage.removeItem("nvrUser");
  } catch {
    // Ignore storage errors.
  }
}
