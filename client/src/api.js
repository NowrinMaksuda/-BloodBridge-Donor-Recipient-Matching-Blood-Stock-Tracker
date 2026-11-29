// All talking to the Express server happens here.
function toQuery(params) {
  if (!params) return "";
  const s = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => { if (v !== "" && v !== null && v !== undefined) s.append(k, v); });
  const str = s.toString();
  return str ? "?" + str : "";
}

async function request(method, path, body, idToken) {
  const res = await fetch("/api" + path, {
    method,
    headers: { "Content-Type": "application/json", ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}) },
    credentials: "same-origin",
    body: method === "GET" ? undefined : JSON.stringify(body || {}),
  });
  let data = null;
  try { data = await res.json(); } catch { /* empty body */ }
  if (res.status === 401 && path !== "/login" && path !== "/me") window.dispatchEvent(new Event("bb-logout"));
  if (!res.ok) throw new Error((data && data.error) || "Request failed");
  return data;
}

export const api = {
  get: (path, params) => request("GET", path + toQuery(params)),
  post: (path, body, idToken) => request("POST", path, body, idToken),
  put: (path, body) => request("PUT", path, body),
  del: (path) => request("DELETE", path),
};
