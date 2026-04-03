export interface AuthCookiePayload {
  name: string;
  value: string;
  domain?: string;
  path?: string;
}

export interface AuthContextPayload {
  headers?: Record<string, string>;
  cookies?: AuthCookiePayload[];
  localStorage?: Record<string, string>;
}

export const buildContextAuth = (auth?: AuthContextPayload) => ({
  headers: auth?.headers ?? {},
  cookies: auth?.cookies ?? []
});

export const buildInitScript = (auth?: AuthContextPayload): string | undefined => {
  if (!auth?.localStorage || Object.keys(auth.localStorage).length === 0) {
    return undefined;
  }

  const entries = Object.entries(auth.localStorage);
  const payload = JSON.stringify(entries);
  return `(() => { const entries = ${payload}; for (const [k,v] of entries) { localStorage.setItem(String(k), String(v)); } })();`;
};
