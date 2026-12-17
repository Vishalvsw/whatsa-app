let inMemoryBearerToken: string | null = null;
let inMemoryCsrfToken: string | null = null;
let inMemoryWorkspaceId: string | null = null;

export function setAuthRequestContext(opts: {
  token?: string | null;
  csrfToken?: string | null;
  workspaceId?: string | null;
}) {
  if (opts.token !== undefined) inMemoryBearerToken = opts.token;
  if (opts.csrfToken !== undefined) inMemoryCsrfToken = opts.csrfToken;
  if (opts.workspaceId !== undefined) inMemoryWorkspaceId = opts.workspaceId;
}

export async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  const headers: Record<string, string> = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...((options.headers as Record<string, string>) || {}),
  };

  if (inMemoryBearerToken) {
    headers.Authorization = `Bearer ${inMemoryBearerToken}`;
  }
  if (inMemoryCsrfToken) {
    headers['X-CSRF-Token'] = inMemoryCsrfToken;
  }
  if (inMemoryWorkspaceId) {
    headers['X-Workspace-Id'] = inMemoryWorkspaceId;
  }

  const res = await fetch(path, {
    ...options,
    credentials: 'include',
    headers,
  });

  if (!res.ok) {
    let errMsg = `Request failed (${res.status})`;
    try {
      const errBody = await res.json();
      if (errBody?.error) errMsg = errBody.error;
    } catch {
      // Ignore non-JSON error body
    }
    throw new Error(errMsg);
  }

  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('text/csv')) {
    return (await res.text()) as unknown as T;
  }
  return (await res.json()) as T;
}
