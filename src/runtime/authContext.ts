export interface AuthCookiePayload {
  name: string;
  value: string;
  domain?: string;
  path?: string;
}

export interface AuthContextPayload {
  headers: Record<string, string>;
  cookies: AuthCookiePayload[];
  localStorage: Record<string, string>;
}

export interface AuthStorageRow {
  key: string;
  value: string;
}

export interface AuthFormState {
  cookieHeaderText: string;
  cookieDomain: string;
  cookiePath: string;
  tokenValue: string;
  tokenHeaderName: string;
  tokenPrefix: string;
  tokenStorageKey: string;
  localStorageRows: AuthStorageRow[];
}

export const parseCookieHeader = (value: string): Array<{ name: string; value: string }> =>
  value
    .split(";")
    .map((segment) => segment.trim())
    .filter((segment) => segment.includes("="))
    .map((segment) => {
      const [namePart, ...rest] = segment.split("=");
      return {
        name: namePart.trim(),
        value: rest.join("=").trim()
      };
    })
    .filter((cookie) => cookie.name.length > 0);

const safeTokenValue = (value: string): string => value.trim();

export const buildAuthPayload = (form: AuthFormState): AuthContextPayload | undefined => {
  const cookies = parseCookieHeader(form.cookieHeaderText).map((item) => ({
    ...item,
    domain: form.cookieDomain.trim() || undefined,
    path: form.cookiePath.trim() || undefined
  }));

  const tokenValue = safeTokenValue(form.tokenValue);
  const headerName = form.tokenHeaderName.trim();
  const headerPrefix = form.tokenPrefix.trim();
  const tokenStorageKey = form.tokenStorageKey.trim();

  const headers: Record<string, string> = {};
  if (tokenValue.length > 0 && headerName.length > 0) {
    headers[headerName] =
      headerPrefix.length > 0 ? `${headerPrefix} ${tokenValue}` : tokenValue;
  }

  const localStorage: Record<string, string> = {};
  if (tokenValue.length > 0 && tokenStorageKey.length > 0) {
    localStorage[tokenStorageKey] = tokenValue;
  }
  for (const row of form.localStorageRows) {
    const key = row.key.trim();
    if (key.length === 0) {
      continue;
    }
    localStorage[key] = row.value;
  }

  if (cookies.length === 0 && Object.keys(headers).length === 0 && Object.keys(localStorage).length === 0) {
    return undefined;
  }

  return {
    headers,
    cookies,
    localStorage
  };
};
