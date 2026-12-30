// Browser side: every request to our API goes through here.

const TAB_KEY = 'autodoc_tab';
let memoryTab = '';

/** Names this browser tab. Each tab has its own session; the secret token itself is in an HttpOnly cookie. */
function tabId(): string {
  let id = memoryTab;
  try { id = sessionStorage.getItem(TAB_KEY) || id; } catch { /* storage blocked: keep it in memory */ }
  if (!id) {
    id = Array.from(crypto.getRandomValues(new Uint8Array(12)), (byte) => byte.toString(16).padStart(2, '0')).join('');
    try { sessionStorage.setItem(TAB_KEY, id); } catch { /* see above */ }
  }
  memoryTab = id;
  return id;
}

export function apiFetch(url: string, options: RequestInit = {}): Promise<Response> {
  const headers = new Headers(options.headers);
  headers.set('X-Tab-Id', tabId());
  return fetch(url, { ...options, headers, cache: 'no-store', credentials: 'same-origin' });
}

/** Sends a request and returns its data. Throws an Error with the server's message when it fails. */
export async function api<T = any>(url: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await apiFetch(url, {
    method,
    ...(body !== undefined && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  });
  const result = await response.json().catch(() => null);
  if (!result?.success) throw new Error(result?.error || 'The server could not be reached');
  return result.data;
}

/** For pages that show an empty state instead of an error. */
export async function apiOr<T>(url: string, fallback: T): Promise<T> {
  try {
    return await api<T>(url);
  } catch (error) {
    console.warn(url, error);
    return fallback;
  }
}

/** Opens a file that needs the session, such as an invoice PDF. */
export async function downloadFile(url: string, name: string) {
  const response = await apiFetch(url);
  if (!response.ok) throw new Error('The file could not be downloaded');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(await response.blob());
  link.download = name;
  link.click();
  URL.revokeObjectURL(link.href);
}
