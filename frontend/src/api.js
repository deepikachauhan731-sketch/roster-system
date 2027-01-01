// Backend se baat karne ka ek hi function. Login token yahin lagta hai.
const TOKEN_KEY = "roster_token";

export function getToken() {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // browser storage band ho to bhi app chalti rahe
  }
}

// Example: api("/brands")  ya  api("/brands", { method: "POST", body: { name: "X" } })
export async function api(path, options = {}) {
  const token = getToken();
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = "Bearer " + token;

  let res;
  try {
    res = await fetch("/api" + path, {
      ...options,
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new Error("Cannot reach the server. Is the backend running?");
  }

  let data = null;
  try {
    data = await res.json();
  } catch {
    // jawab JSON nahi tha
  }

  if (res.status === 401 && token) {
    // Token purana ya galat: bahar nikaal do
    setToken(null);
    window.dispatchEvent(new Event("auth-expired"));
  }
  if (!res.ok) {
    if (data && data.error) throw new Error(data.error);
    throw new Error("Cannot reach the server. Is the backend running?");
  }
  return data;
}
