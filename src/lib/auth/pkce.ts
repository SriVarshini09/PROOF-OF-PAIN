export const pkceStorage = {
  getItem(key: string) {
    if (typeof document === "undefined" || !key.endsWith("-code-verifier")) return null;
    const entry = document.cookie.split("; ").find((item) => item.startsWith(`${key}=`));
    return entry ? decodeURIComponent(entry.slice(key.length + 1)) : null;
  },
  setItem(key: string, value: string) {
    if (key.endsWith("-code-verifier"))
      document.cookie = `${key}=${encodeURIComponent(value)}; Path=/; SameSite=Lax; Max-Age=3600${location.protocol === "https:" ? "; Secure" : ""}`;
  },
  removeItem(key: string) {
    if (key.endsWith("-code-verifier")) document.cookie = `${key}=; Path=/; Max-Age=0`;
  },
};
