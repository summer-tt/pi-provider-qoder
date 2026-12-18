// src/magpie/index.ts
import { createHash as createHash4 } from "node:crypto";

// src/region.ts
var QODER_REGIONS = {
  global: {
    mode: "global",
    providerID: "qoder",
    name: "Qoder",
    // Production client id the site's CLI sends in the device flow.
    // Observed live from @qoder-ai/qodercli 1.1.104 (2026-12-03): both the
    // global and the CN CLIs send e883ade2 — the same id magpie's table
    // lists for CN only. magpie's per-site global value (732aef47…) is not
    // what the official CLI sends, so the plugin sends the observed one.
    clientId: "e883ade2-e6e3-4d6d-adf7-f92ceff5fdcb",
    baseUrl: "https://api3.qoder.sh/",
    openApiUrl: "https://openapi.qoder.sh",
    centerUrl: "https://center.qoder.sh",
    manageUrl: "https://qoder.com",
    patManageUrl: "https://qoder.com/account/integrations",
    deviceLoginUrl: "https://qoder.com/device/selectAccounts",
    modelCacheFile: "qoder-models-cache.json",
    patEnvNames: ["QODER_API_KEY", "QODER_PERSONAL_ACCESS_TOKEN", "QODER_PAT"],
    loginName: "Qoder (Browser OAuth / PAT)",
    userNameFallback: "Qoder User",
    userEmailFallback: "user@qoder.com",
    usageTitle: "Qoder AI Plan"
  },
  cn: {
    mode: "cn",
    providerID: "qoder-cn",
    name: "Qoder CN",
    // Production client id of Qoder CN's CLI (@qodercn-ai/qoderclicn), as
    // magpie-community/plugins records it. qoder.cn and qoder.com.cn serve
    // the same app; the device flow signs in on qoder.cn.
    clientId: "e883ade2-e6e3-4d6d-adf7-f92ceff5fdcb",
    baseUrl: "https://gateway.qoder.com.cn/",
    openApiUrl: "https://openapi.qoder.com.cn",
    centerUrl: "https://gateway.qoder.com.cn",
    manageUrl: "https://qoder.com.cn",
    patManageUrl: "https://qoder.com.cn/account/integrations",
    deviceLoginUrl: "https://qoder.cn/device/selectAccounts",
    modelCacheFile: "qoder-cn-models-cache.json",
    patEnvNames: ["QODERCN_API_KEY", "QODERCN_PERSONAL_ACCESS_TOKEN", "QODERCN_PAT"],
    loginName: "Qoder CN (Browser / PAT)",
    userNameFallback: "Qoder CN User",
    userEmailFallback: "user@qoder.com.cn",
    usageTitle: "Qoder CN Plan"
  }
};
function getQoderRegionConfig(mode) {
  return QODER_REGIONS[mode];
}
function getQoderBaseUrl(mode) {
  return getQoderRegionConfig(mode).baseUrl;
}
var chatBaseUrlOverrides = /* @__PURE__ */ new Map();
function getQoderChatBaseUrl(mode) {
  return chatBaseUrlOverrides.get(mode) ?? getQoderBaseUrl(mode);
}
function getQoderModelListURL(mode) {
  return `${getQoderBaseUrl(mode)}algo/api/v2/model/list?Encode=1`;
}
function getQoderChatURL(mode, baseUrl = getQoderChatBaseUrl(mode)) {
  return `${baseUrl}algo/api/v2/service/pro/sse/agent_chat_generation?FetchKeys=llm_model_result&AgentId=agent_common&Encode=1`;
}
function getQoderExchangeURL(mode) {
  return `${getQoderRegionConfig(mode).openApiUrl}/api/v1/jobToken/exchange`;
}
function getQoderUserInfoURL(mode) {
  return `${getQoderRegionConfig(mode).openApiUrl}/api/v1/userinfo`;
}
function getQoderUsageURL(mode) {
  return `${getQoderRegionConfig(mode).openApiUrl}/api/v2/quota/usage`;
}
function getQoderJobTokenURL(mode) {
  return `${getQoderRegionConfig(mode).openApiUrl}/api/v1/me/jobToken`;
}
function getQoderJobRefreshURL(mode) {
  return `${getQoderRegionConfig(mode).openApiUrl}/api/v1/jobToken/refresh`;
}
function getQoderDeviceRefreshURL(mode) {
  return `${getQoderRegionConfig(mode).openApiUrl}/api/v1/deviceToken/refresh`;
}
function getQoderDeviceLoginURL(mode, codeChallenge, machineID, nonce) {
  const region = getQoderRegionConfig(mode);
  const params = new URLSearchParams({
    sourceType: "CLI",
    challenge: codeChallenge,
    challenge_method: "S256",
    nonce,
    machine_id: machineID,
    client_id: region.clientId
  });
  return `${region.deviceLoginUrl}?${params}`;
}
function getQoderDevicePollURL(mode, nonce, codeVerifier) {
  const baseUrl = getQoderRegionConfig(mode).openApiUrl;
  return `${baseUrl}/api/v1/deviceToken/poll?nonce=${encodeURIComponent(nonce)}&verifier=${encodeURIComponent(codeVerifier)}&challenge_method=S256`;
}

// src/auth/device.ts
import crypto2 from "node:crypto";

// src/cosy.ts
import crypto from "node:crypto";
import { existsSync as existsSync2, mkdirSync as mkdirSync2, readFileSync as readFileSync2, writeFileSync as writeFileSync2 } from "node:fs";
import { homedir as homedir2 } from "node:os";
import { dirname as dirname2, join as join2 } from "node:path";

// src/cosy-version.ts
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
var BUNDLED_GATEWAY_COSY_VERSION = "1.1.72";
var QODER_CLI_RELEASES_URL = "https://repo.qoder.com/repos/QoderAI/changelog-CLI/releases?per_page=5&page=1";
var CACHE_FILE = "qoder-cosy-version-cache.json";
var REFRESH_INTERVAL_MS = 24 * 60 * 60 * 1e3;
var FETCH_TIMEOUT_MS = 5e3;
function getHomeDir() {
  return process.env.HOME || process.env.USERPROFILE || homedir();
}
function getCosyVersionCachePath() {
  return join(process.env.PI_CODING_AGENT_DIR || join(getHomeDir(), ".pi", "agent"), CACHE_FILE);
}
var cosyVersionMem = /* @__PURE__ */ new Map();
function readCosyVersionCache() {
  const cachePath = getCosyVersionCachePath();
  if (cosyVersionMem.has(cachePath)) {
    return cosyVersionMem.get(cachePath) ?? null;
  }
  if (!existsSync(cachePath)) {
    cosyVersionMem.set(cachePath, null);
    return null;
  }
  try {
    const data = JSON.parse(readFileSync(cachePath, "utf8"));
    cosyVersionMem.set(cachePath, data);
    return data;
  } catch {
    cosyVersionMem.set(cachePath, null);
    return null;
  }
}
function writeCosyVersionCache(data) {
  const cachePath = getCosyVersionCachePath();
  try {
    mkdirSync(dirname(cachePath), { recursive: true });
    writeFileSync(cachePath, JSON.stringify(data, null, 2), "utf-8");
  } catch {
  }
  cosyVersionMem.set(cachePath, data);
}
function isCliVersion(value) {
  return typeof value === "string" && /^\d+\.\d+\.\d+$/.test(value);
}
function compareCliVersions(a, b) {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] - pb[i];
  }
  return 0;
}
function getGatewayCosyVersion() {
  const cached = readCosyVersionCache()?.version;
  if (isCliVersion(cached) && compareCliVersions(cached, BUNDLED_GATEWAY_COSY_VERSION) >= 0) {
    return cached;
  }
  return BUNDLED_GATEWAY_COSY_VERSION;
}
var refreshInFlight = null;
async function refreshGatewayCosyVersion(options) {
  const now = options?.now ?? Date.now();
  const checkedAt = readCosyVersionCache()?.checkedAt;
  if (!options?.force && typeof checkedAt === "number" && now - checkedAt < REFRESH_INTERVAL_MS) {
    return;
  }
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async () => {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
      let releases;
      try {
        const response = await fetch(QODER_CLI_RELEASES_URL, {
          headers: { Accept: "application/vnd.github.v3+json" },
          signal: controller.signal
        });
        if (!response.ok) return;
        releases = await response.json();
      } finally {
        clearTimeout(timer);
      }
      if (!Array.isArray(releases)) return;
      const latest = releases.find(
        (release) => release && !release.draft && !release.prerelease && isCliVersion(release.tag_name)
      );
      const stampedAt = Date.now();
      if (latest && compareCliVersions(latest.tag_name, getGatewayCosyVersion()) > 0) {
        writeCosyVersionCache({ version: latest.tag_name, checkedAt: stampedAt });
      } else {
        writeCosyVersionCache({ version: readCosyVersionCache()?.version, checkedAt: stampedAt });
      }
    } catch {
    } finally {
      refreshInFlight = null;
    }
  })();
  return refreshInFlight;
}

// src/cosy.ts
var qoderRSAPublicKey = `-----BEGIN PUBLIC KEY-----
MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQDA8iMH5c02LilrsERw9t6Pv5Nc
4k6Pz1EaDicBMpdpxKduSZu5OANqUq8er4GM95omAGIOPOh+Nx0spthYA2BqGz+l
6HRkPJ7S236FZz73In/KVuLnwI8JJ2CbuJap8kvheCCZpmAWpb/cPx/3Vr/J6I17
XcW+ML9FoCI6AOvOzwIDAQAB
-----END PUBLIC KEY-----`;
var QODER_OPENAPI_COSY_VERSION = "1.0.1";
var QODER_CLIENT_TYPE = "5";
var QoderDataPolicy = "disagree";
var QoderLoginVersion = "v2";
var QoderMachineOS = process.platform === "win32" ? process.arch === "arm64" ? "aarch64_windows" : "x86_64_windows" : process.arch === "arm64" ? "aarch64_linux" : "x86_64_linux";
var QoderMachineTypeMagic = "5";
function rsaEncryptBase64(data) {
  const key = {
    key: qoderRSAPublicKey,
    padding: crypto.constants.RSA_PKCS1_PADDING
  };
  const encrypted = crypto.publicEncrypt(key, typeof data === "string" ? Buffer.from(data) : data);
  return encrypted.toString("base64");
}
function aesEncryptCBCBase64(plaintext, keyStr) {
  const cipher = crypto.createCipheriv("aes-128-cbc", Buffer.from(keyStr), Buffer.from(keyStr));
  let encrypted = cipher.update(plaintext, "utf8", "base64");
  encrypted += cipher.final("base64");
  return encrypted;
}
function computeSigPath(urlStr) {
  const parsed = new URL(urlStr);
  let sigPath = parsed.pathname;
  if (sigPath.startsWith("/algo")) {
    sigPath = sigPath.substring("/algo".length);
  }
  return sigPath;
}
function getHomeDir2() {
  return process.env.HOME || process.env.USERPROFILE || homedir2();
}
function getMachineId() {
  const home = getHomeDir2();
  const paths = [
    join2(home, ".qoder", ".auth", "machine_id"),
    join2(process.env.PI_CODING_AGENT_DIR || join2(home, ".pi", "agent"), "qoder-machine-id")
  ];
  for (const p of paths) {
    if (existsSync2(p)) {
      try {
        const val = readFileSync2(p, "utf8").trim();
        if (val) return val;
      } catch {
      }
    }
  }
  const newId = crypto.randomUUID();
  try {
    const savePath = paths[1];
    mkdirSync2(dirname2(savePath), { recursive: true });
    writeFileSync2(savePath, newId, "utf8");
  } catch {
  }
  return newId;
}
function buildAuthHeaders(body, requestURL, creds) {
  if (!creds.userID) {
    throw new Error("cosy: user id is empty");
  }
  if (!creds.authToken) {
    throw new Error("cosy: auth token is empty");
  }
  const aesKey = crypto.randomUUID().replace(/-/g, "").slice(0, 16);
  const userInfo = {
    uid: creds.userID,
    security_oauth_token: creds.authToken,
    name: creds.name || "",
    aid: "",
    email: creds.email || ""
  };
  const infoB64 = aesEncryptCBCBase64(JSON.stringify(userInfo), aesKey);
  const cosyKey = rsaEncryptBase64(aesKey);
  const timestamp = Math.floor(Date.now() / 1e3).toString();
  const requestId = crypto.randomUUID();
  const cosyVersion = getGatewayCosyVersion();
  const cosyPayload = {
    version: "v1",
    requestId,
    info: infoB64,
    cosyVersion,
    ideVersion: ""
  };
  const payloadB64 = Buffer.from(JSON.stringify(cosyPayload)).toString("base64");
  const sigPath = computeSigPath(requestURL);
  const bodyBytes = body ? Buffer.isBuffer(body) ? body : Buffer.from(body) : Buffer.alloc(0);
  const sig = crypto.createHash("md5").update(payloadB64).update("\n").update(cosyKey).update("\n").update(timestamp).update("\n").update(bodyBytes).update("\n").update(sigPath).digest("hex");
  const bodyHash = crypto.createHash("md5").update(bodyBytes).digest("hex");
  const bodyLen = bodyBytes.length.toString();
  const machineID = creds.machineID || getMachineId();
  return {
    Authorization: `Bearer COSY.${payloadB64}.${sig}`,
    "Cosy-Key": cosyKey,
    "Cosy-User": creds.userID,
    "Cosy-Date": timestamp,
    "Cosy-Version": cosyVersion,
    "Cosy-Machineid": machineID,
    "Cosy-Machinetoken": machineID,
    "Cosy-Machinetype": QoderMachineTypeMagic,
    "Cosy-Machineos": QoderMachineOS,
    "Cosy-Clienttype": QODER_CLIENT_TYPE,
    "Cosy-Clientip": "127.0.0.1",
    "Cosy-Bodyhash": bodyHash,
    "Cosy-Bodylength": bodyLen,
    "Cosy-Sigpath": sigPath,
    "Cosy-Data-Policy": QoderDataPolicy,
    // The CLI's header set carries an organization pair, empty for
    // personal accounts. magpie does NOT send these headers at all — its
    // Teams accounts work because the token itself is org-scoped — so
    // filling them here is CLI parity, and whether the server needs them
    // for organization models is unverified (no org account here to test
    // against). Only enterprise requests fill them; the personal providers
    // keep sending the empty pair. `Tags` has no observed format; the org
    // name is the only other org string the account carries.
    "Cosy-Organization-Id": creds.organizationId || "",
    "Cosy-Organization-Tags": creds.organizationName || "",
    "Login-Version": QoderLoginVersion,
    "X-Request-Id": crypto.randomUUID()
  };
}

// src/auth/expiry.ts
var DAY_MS = 24 * 60 * 60 * 1e3;
function parseTokenEndMs(value) {
  if (typeof value === "number" || /^\d+$/.test(String(value ?? "").trim())) {
    const n = Number(value);
    if (!(n > 0)) return 0;
    return n < 1e12 ? n * 1e3 : n;
  }
  const at = Date.parse(String(value ?? "").trim());
  return Number.isNaN(at) ? 0 : at;
}
function parseJobTokenExpiry(data) {
  for (const key of ["expire_time", "expires_at"]) {
    const at = parseTokenEndMs(data[key]);
    if (at > Date.now()) return at;
  }
  const expiresIn = Number(data.expires_in);
  if (Number.isFinite(expiresIn) && expiresIn > 0) return Date.now() + expiresIn;
  return Date.now() + DAY_MS;
}
function parseDeviceTokenExpiry(data) {
  const at = parseTokenEndMs(data.expires_at);
  if (at > Date.now()) return at;
  const expiresIn = Number(data.expires_in);
  if (Number.isFinite(expiresIn) && expiresIn > 0) return Date.now() + expiresIn * 1e3;
  return Date.now() + DAY_MS;
}

// src/protocol/errors.ts
var QoderHttpError = class extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
    this.name = "QoderHttpError";
  }
  status;
};
var QoderQueuedError = class extends QoderHttpError {
  waitMs;
  queueCount;
  queueType;
  constructor(waitMs, queueCount, queueType) {
    const wait = Number.isSafeInteger(waitMs) && waitMs > 0 ? waitMs : 0;
    const count = typeof queueCount === "number" && Number.isSafeInteger(queueCount) && queueCount >= 0 ? queueCount : void 0;
    const tier = typeof queueType === "string" && /^p[0-9]{1,2}$/.test(queueType) ? queueType : void 0;
    const ahead = count !== void 0 ? `, ${count} ahead` : "";
    const label = tier ? ` (${tier})` : "";
    super(
      `Qoder model is busy: request queued (10605 CALL_COUNT_LIMIT${label}${ahead}, ~${Math.round(wait / 1e3)}s wait, rate limit, retry-after-ms=${wait})`,
      429
    );
    this.name = "QoderQueuedError";
    this.waitMs = wait;
    this.queueCount = count;
    this.queueType = tier;
  }
};

// src/protocol/transport.ts
function sleepWithAbort(ms, signal) {
  if (signal?.aborted) return Promise.reject(new Error("Aborted"));
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const abort = () => {
      clearTimeout(timer);
      reject(new Error("Aborted"));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", abort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", abort, { once: true });
  });
}
async function withRequestTimeout(caller, timeoutMs, run) {
  const timeout = new AbortController();
  const signal = caller ? AbortSignal.any([caller, timeout.signal]) : timeout.signal;
  let timer;
  const armTimeout = (phase) => {
    clearTimeout(timer);
    timer = phase ? setTimeout(
      () => timeout.abort(new Error(`Qoder request timed out after ${timeoutMs}ms while waiting for ${phase}`)),
      timeoutMs
    ) : void 0;
  };
  try {
    signal.throwIfAborted();
    const result = await run(signal, armTimeout);
    signal.throwIfAborted();
    return result;
  } catch (error) {
    signal.throwIfAborted();
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
function fetchWithSignal(input, init, signal) {
  if (!signal) return fetch(input, init);
  signal.throwIfAborted();
  const response = fetch(input, { ...init, signal }).then((result) => {
    if (signal.aborted) {
      void result.body?.cancel().catch(() => {
      });
      signal.throwIfAborted();
    }
    return result;
  });
  return waitWithSignal(response, signal);
}
async function readResponseText(body, signal, maxBytes) {
  if (!body) return "";
  const decoder = new TextDecoder();
  let text = "";
  let remaining = maxBytes;
  const reader = openResponseReader(body, signal);
  try {
    while (remaining > 0) {
      const { done, value } = await reader.read();
      if (done) break;
      text += decoder.decode(value.subarray(0, remaining), { stream: true });
      remaining -= value.length;
    }
    return text + decoder.decode();
  } finally {
    reader.close();
  }
}
async function waitWithSignal(promise, signal) {
  let abort = () => {
  };
  const stopped = new Promise((_resolve, reject) => {
    abort = () => reject(signal.reason);
    if (signal.aborted) abort();
    else signal.addEventListener("abort", abort, { once: true });
  });
  try {
    return await Promise.race([stopped, promise]);
  } finally {
    signal.removeEventListener("abort", abort);
  }
}
function openResponseReader(body, signal, beforeRead) {
  const reader = body.getReader();
  let cancelled = false;
  const cancel = () => {
    if (cancelled) return;
    cancelled = true;
    void reader.cancel().catch(() => {
    });
  };
  signal.addEventListener("abort", cancel, { once: true });
  return {
    async read() {
      signal.throwIfAborted();
      beforeRead?.();
      const result = await reader.read().catch(() => {
        signal.throwIfAborted();
        throw new Error("Qoder server error: connection lost while reading the response body");
      });
      signal.throwIfAborted();
      return result;
    },
    close() {
      signal.removeEventListener("abort", cancel);
      cancel();
      reader.releaseLock();
    }
  };
}

// src/auth/pat.ts
var UA = "pi-provider-qoder";
var MAX_JSON_BYTES = 16384;
var PAT_REFRESH_PREFIX = "pat";
function parseOrganization(info) {
  const org = info.organization && typeof info.organization === "object" ? info.organization : {};
  const str = (value) => typeof value === "string" ? value.trim() : "";
  return {
    organizationId: str(info.organization_id) || str(info.organizationId) || str(info.orgId) || str(org.id) || str(org.org_id) || str(org.orgId),
    organizationName: str(info.organization_name) || str(info.organizationName) || str(org.name) || str(org.org_name) || str(org.orgName)
  };
}
function isPatRefresh(refresh) {
  return refresh.startsWith(`${PAT_REFRESH_PREFIX}|`);
}
function decodePatRefresh(refresh) {
  const parts = refresh.split("|");
  return {
    pat: parts[1] || "",
    jobRefreshToken: parts[2] || "",
    userID: parts[3] || "",
    machineID: parts[4] || ""
  };
}
async function exchangeJobToken(pat, mode, signal) {
  const res = await fetchWithSignal(
    getQoderExchangeURL(mode),
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "User-Agent": UA,
        "Cosy-Version": QODER_OPENAPI_COSY_VERSION,
        "Cosy-ClientType": QODER_CLIENT_TYPE
      },
      body: JSON.stringify({ personal_token: pat })
    },
    signal
  );
  if (!res.ok) {
    void res.body?.cancel().catch(() => {
    });
    throw new Error(`Qoder PAT exchange failed: status ${res.status}`);
  }
  const data = await (signal ? readResponseText(res.body, signal, MAX_JSON_BYTES).then(JSON.parse) : res.json()).catch(
    () => {
      signal?.throwIfAborted();
      throw new Error("Qoder PAT exchange returned invalid JSON");
    }
  );
  if (!data?.token) {
    throw new Error("Qoder PAT exchange returned no job token");
  }
  return {
    jobToken: data.token,
    jobRefreshToken: data.refresh_token || "",
    expiresAt: parseJobTokenExpiry(data)
  };
}
async function fetchUserInfo(jobToken, mode, signal, strict = false) {
  let userID = "";
  let email = "";
  let name = "";
  let organizationId = "";
  let organizationName = "";
  try {
    const res = await fetchWithSignal(
      getQoderUserInfoURL(mode),
      {
        headers: {
          Authorization: `Bearer ${jobToken}`,
          Accept: "application/json",
          "User-Agent": UA,
          "Cosy-Version": QODER_OPENAPI_COSY_VERSION,
          "Cosy-ClientType": QODER_CLIENT_TYPE
        }
      },
      signal
    );
    if (res.ok) {
      const info = await (signal ? readResponseText(res.body, signal, MAX_JSON_BYTES).then(JSON.parse) : res.json());
      userID = info.id || "";
      email = info.email || "";
      name = info.name || info.username || "";
      const org = parseOrganization(info);
      organizationId = org.organizationId;
      organizationName = org.organizationName;
    } else {
      void res.body?.cancel().catch(() => {
      });
      if (strict) throw new QoderHttpError("Qoder profile request failed", res.status);
    }
  } catch (error) {
    signal?.throwIfAborted();
    if (strict) throw error;
  }
  return { userID, email, name, organizationId, organizationName };
}
async function credentialsFromPat(pat, mode, signal) {
  const region = getQoderRegionConfig(mode);
  const { jobToken, jobRefreshToken, expiresAt } = await exchangeJobToken(pat, mode, signal);
  const { userID, email, name, organizationId, organizationName } = await fetchUserInfo(jobToken, mode, signal);
  const machineID = getMachineId();
  return {
    refresh: jobRefreshToken,
    access: jobToken,
    expires: expiresAt - 5 * 60 * 1e3,
    // 5 min buffer
    userID,
    email: email || region.userEmailFallback,
    name: name || region.userNameFallback,
    machineID,
    organizationId,
    organizationName,
    pat,
    patAuth: true
  };
}

// src/auth/session.ts
var SignInGone = class extends Error {
  expired = true;
  constructor(message) {
    super(message);
    this.name = "SignInGone";
  }
};
var UA2 = "pi-provider-qoder";
var RENEWAL_TIMEOUT_MS = 3e4;
function isLapsedAuthError(error) {
  const message = error instanceof Error ? error.message : String(error ?? "");
  return /"code"\s*:\s*"?105"?\b|code[:\s]+105\b|Login expired/i.test(message);
}
function normalizeSession(credentials) {
  const session = credentials;
  const refresh = credentials.refresh || "";
  if (isPatRefresh(refresh)) {
    const decoded = decodePatRefresh(refresh);
    return {
      ...session,
      refresh: decoded.jobRefreshToken,
      pat: decoded.pat,
      patAuth: true,
      userID: session.userID || decoded.userID,
      machineID: session.machineID || decoded.machineID
    };
  }
  const parts = refresh.split("|");
  if (parts.length === 3 && parts[0] && parts[1] && parts[2]) {
    return {
      ...session,
      refresh: parts[0],
      deviceToken: session.access,
      deviceRefresh: parts[0],
      deviceChat: true,
      legacyDevice: true,
      userID: session.userID || parts[1],
      machineID: session.machineID || parts[2]
    };
  }
  return session;
}
async function postTokenPair(url, body, bearer, signal) {
  const response = await fetchWithSignal(
    url,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "User-Agent": UA2,
        ...bearer ? { Authorization: `Bearer ${bearer}` } : {}
      },
      body: JSON.stringify(body)
    },
    signal
  );
  const text = await (signal ? readResponseText(response.body, signal, 16384) : response.text()).catch(() => "");
  signal?.throwIfAborted();
  let json = {};
  try {
    json = JSON.parse(text);
  } catch {
  }
  return { status: response.status, json };
}
async function refreshJobTokenPair(session, mode, signal) {
  if (!session.refresh?.trim()) {
    throw new SignInGone("Qoder sign-in lapsed; sign in again (no refresh token)");
  }
  const { status, json } = await postTokenPair(
    getQoderJobRefreshURL(mode),
    { refresh_token: session.refresh },
    void 0,
    signal
  );
  if (status === 400 || status === 401 || status === 403) {
    throw new SignInGone(`Qoder sign-in has expired \u2014 sign in again (job token refresh: status ${status})`);
  }
  if (status !== 200) {
    throw new Error(`Qoder job token refresh failed: ${status}`);
  }
  const token = String(json.token ?? json.device_token ?? json.access_token ?? "").trim();
  const refreshToken = String(json.refresh_token ?? json.refreshToken ?? "").trim();
  if (!token || !refreshToken) {
    throw new Error("Qoder job token refresh returned an incomplete token pair");
  }
  return { token, refreshToken, expires: parseJobTokenExpiry(json) - 5 * 60 * 1e3 };
}
async function refreshDeviceTokenPair(session, mode, forChat, signal) {
  const refresh = session.deviceRefresh || (session.deviceChat ? session.refresh : "");
  if (!refresh?.trim()) {
    if (forChat) throw new SignInGone("Qoder sign-in lapsed; sign in again (no device refresh token)");
    throw new Error("Qoder device token refresh: missing refresh token; sign in again");
  }
  const { status, json } = await postTokenPair(
    getQoderDeviceRefreshURL(mode),
    { refresh_token: refresh },
    void 0,
    signal
  );
  if (status === 400 || status === 401 || status === 403) {
    if (forChat) {
      throw new SignInGone(`Qoder sign-in has expired \u2014 sign in again (device token refresh: status ${status})`);
    }
    const error = new Error(
      `Qoder usage is unavailable: Qoder refused the account-page sign-in (chat still works) \u2014 sign in again to see usage (device token refresh: status ${status})`
    );
    error.refused = true;
    throw error;
  }
  if (status !== 200) {
    throw new Error(`Qoder device token refresh failed: ${status}`);
  }
  const token = String(json.token ?? json.device_token ?? "").trim();
  const refreshToken = String(json.refresh_token ?? "").trim();
  if (!token || !refreshToken) {
    throw new Error("Qoder device token refresh returned an incomplete token pair");
  }
  return { token, refreshToken, expires: parseDeviceTokenExpiry(json) - 5 * 60 * 1e3 };
}
async function tradeDeviceTokenForJobToken(deviceToken, mode, signal) {
  const region = getQoderRegionConfig(mode);
  const { status, json } = await postTokenPair(
    getQoderJobTokenURL(mode),
    { clientId: region.clientId },
    deviceToken,
    signal
  );
  if (status === 200) {
    const token = String(json.token ?? "").trim();
    if (!token) throw new Error("Qoder job token trade returned an empty token");
    return {
      token,
      refreshToken: String(json.refresh_token ?? json.refreshToken ?? "").trim(),
      expires: parseJobTokenExpiry(json) - 5 * 60 * 1e3
    };
  }
  if (status >= 400 && status < 500) return null;
  throw new Error(`Qoder job token trade failed: ${status}`);
}
var refreshLocks = /* @__PURE__ */ new Map();
var spentRefreshes = /* @__PURE__ */ new Map();
var deviceRefreshLocks = /* @__PURE__ */ new Map();
var spentDeviceRefreshes = /* @__PURE__ */ new Map();
var KEEP_SPENT_MS = 60 * 60 * 1e3;
function recordSpentIn(map, spentRefresh, session) {
  const now = Date.now();
  for (const [key, value] of map) {
    if (now - value.at > KEEP_SPENT_MS) map.delete(key);
  }
  if (spentRefresh) map.set(spentRefresh, { session, at: now });
  return session;
}
function followSpentIn(map, refresh) {
  if (!refresh) return null;
  const spent = map.get(refresh);
  if (!spent || Date.now() - spent.at > KEEP_SPENT_MS) return null;
  return spent.session;
}
function recordSpent(spentRefresh, session) {
  return recordSpentIn(spentRefreshes, spentRefresh, session);
}
function followSpent(session) {
  const refresh = session.deviceChat ? session.deviceRefresh || session.refresh : session.refresh;
  return followSpentIn(spentRefreshes, refresh);
}
async function refreshSessionInner(credentials, mode, signal) {
  const session = normalizeSession(credentials);
  const spent = followSpent(session);
  if (spent) return spent;
  const spentRefresh = session.deviceChat ? session.deviceRefresh || session.refresh : session.refresh;
  if (session.legacyDevice && session.deviceToken) {
    try {
      const job = await tradeDeviceTokenForJobToken(session.deviceToken, mode, signal);
      if (job?.token) {
        return recordSpent(spentRefresh, {
          ...session,
          access: job.token,
          refresh: job.refreshToken,
          deviceChat: false,
          legacyDevice: false,
          expires: job.expires
        });
      }
    } catch {
      signal.throwIfAborted();
    }
  }
  if (session.deviceChat) {
    const device = await refreshDeviceTokenPair(session, mode, true, signal);
    return recordSpent(spentRefresh, {
      ...session,
      access: device.token,
      refresh: device.refreshToken,
      deviceToken: device.token,
      deviceRefresh: device.refreshToken,
      expires: device.expires
    });
  }
  try {
    const job = await refreshJobTokenPair(session, mode, signal);
    return recordSpent(spentRefresh, {
      ...session,
      access: job.token,
      refresh: job.refreshToken,
      expires: job.expires
    });
  } catch (error) {
    if (!(error instanceof SignInGone)) throw error;
    if (session.deviceToken) {
      try {
        const job = await tradeDeviceTokenForJobToken(session.deviceToken, mode, signal);
        if (job?.token) {
          return recordSpent(spentRefresh, {
            ...session,
            access: job.token,
            refresh: job.refreshToken,
            expires: job.expires
          });
        }
      } catch {
        signal.throwIfAborted();
      }
    }
    if (session.patAuth && session.pat) {
      const renewed = await credentialsFromPat(session.pat, mode, signal);
      return recordSpent(spentRefresh, {
        ...renewed,
        deviceToken: session.deviceToken,
        deviceRefresh: session.deviceRefresh
      });
    }
    throw error;
  }
}
function refreshSession(credentials, mode) {
  const providerID = JSON.stringify([mode, credentials.refresh || credentials.access]);
  const inFlight = refreshLocks.get(providerID);
  if (inFlight) return inFlight;
  const run = withRequestTimeout(void 0, RENEWAL_TIMEOUT_MS, (signal, arm) => {
    arm("credential renewal");
    return refreshSessionInner(credentials, mode, signal);
  }).finally(() => {
    if (refreshLocks.get(providerID) === run) refreshLocks.delete(providerID);
  });
  refreshLocks.set(providerID, run);
  return run;
}
function refreshDeviceToken(credentials, mode) {
  const session = normalizeSession(credentials);
  if (session.deviceChat) {
    return refreshSession(session, mode);
  }
  const providerID = JSON.stringify([mode, session.deviceRefresh || session.refresh || session.access]);
  let inFlight = deviceRefreshLocks.get(providerID);
  if (!inFlight) {
    const run = withRequestTimeout(void 0, RENEWAL_TIMEOUT_MS, async (signal, arm) => {
      arm("device token renewal");
      const spent = followSpentIn(spentDeviceRefreshes, session.deviceRefresh);
      if (spent) return spent;
      const spentRefresh = session.deviceRefresh || "";
      const device = await refreshDeviceTokenPair(session, mode, false, signal);
      const rotated = {
        ...session,
        deviceToken: device.token,
        deviceRefresh: device.refreshToken
      };
      return recordSpentIn(spentDeviceRefreshes, spentRefresh, rotated);
    }).finally(() => {
      if (deviceRefreshLocks.get(providerID) === run) deviceRefreshLocks.delete(providerID);
    });
    deviceRefreshLocks.set(providerID, run);
    inFlight = run;
  }
  return inFlight.then((rotated) => ({
    ...session,
    deviceToken: rotated.deviceToken,
    deviceRefresh: rotated.deviceRefresh
  }));
}

// src/auth/device.ts
function generatePKCE() {
  const codeVerifier = crypto2.randomBytes(32).toString("base64url");
  const codeChallenge = crypto2.createHash("sha256").update(codeVerifier).digest("base64url");
  return { codeVerifier, codeChallenge };
}
function abortableDelay(ms, signal) {
  if (signal?.aborted) return Promise.reject(signal.reason || new Error("Login cancelled"));
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason || new Error("Login cancelled"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}
async function pollDeviceToken(mode, nonce, codeVerifier, signal) {
  const pollURL = getQoderDevicePollURL(mode, nonce, codeVerifier);
  const until = Date.now() + 15 * 60 * 1e3;
  for (; ; ) {
    if (signal?.aborted) throw new Error("Login cancelled");
    if (Date.now() > until) throw new Error("Authorization timed out");
    await abortableDelay(2e3, signal);
    try {
      const response = await fetch(pollURL, {
        method: "GET",
        headers: { Accept: "application/json", "User-Agent": "pi-provider-qoder" },
        signal
      });
      if (response.ok) {
        const data = await response.json();
        if (data.token?.trim()) {
          return {
            token: data.token,
            refreshToken: data.refresh_token || "",
            userID: data.user_id || "",
            expires: parseDeviceTokenExpiry(data) - 5 * 60 * 1e3
          };
        }
      }
    } catch (error) {
      if (error.name === "AbortError" || signal?.aborted) {
        throw new Error("Login cancelled");
      }
    }
  }
}
async function runDeviceFlow(mode, callbacks) {
  const { codeVerifier, codeChallenge } = generatePKCE();
  const nonce = crypto2.randomUUID();
  const machineID = getMachineId();
  callbacks.onProgress?.("Please complete login in your browser...");
  callbacks.onAuth({
    url: getQoderDeviceLoginURL(mode, codeChallenge, machineID, nonce),
    instructions: "Click to sign in with your Qoder account in the browser."
  });
  const device = await pollDeviceToken(mode, nonce, codeVerifier, callbacks.signal);
  callbacks.onProgress?.("Fetching user profile...");
  const info = await fetchUserInfo(device.token, mode);
  const userID = info.userID || device.userID;
  const email = info.email;
  const name = info.name;
  callbacks.onProgress?.("Login successful!");
  const base = {
    refresh: device.refreshToken,
    access: device.token,
    expires: device.expires,
    userID,
    email,
    name,
    machineID,
    organizationId: info.organizationId,
    organizationName: info.organizationName,
    deviceToken: device.token,
    deviceRefresh: device.refreshToken
  };
  try {
    const job = await tradeDeviceTokenForJobToken(device.token, mode, callbacks.signal);
    if (job?.token) {
      return { ...base, access: job.token, refresh: job.refreshToken, expires: job.expires };
    }
  } catch {
    if (callbacks.signal?.aborted) throw new Error("Login cancelled");
  }
  if (callbacks.signal?.aborted) throw new Error("Login cancelled");
  return { ...base, deviceChat: true };
}

// src/auth/login.ts
function getPrompt(callbacks) {
  return callbacks.onPrompt;
}
function getProgress(callbacks) {
  return callbacks.onProgress;
}
function getSignal(callbacks) {
  return callbacks.signal;
}
async function interactiveLogin(callbacks, mode) {
  const region = getQoderRegionConfig(mode);
  const prompt = getPrompt(callbacks);
  const pat = await prompt({
    message: `Paste a ${region.name} Personal Access Token (pt-...), or leave empty for browser login`,
    placeholder: "pt-...",
    allowEmpty: true
  });
  if (getSignal(callbacks)?.aborted) throw new Error("Login cancelled");
  if (pat?.trim()) {
    return patLogin(callbacks, pat.trim(), mode);
  }
  if (getSignal(callbacks)?.aborted) throw new Error("Login cancelled");
  return runDeviceFlow(mode, {
    onAuth: callbacks.onAuth,
    onProgress: getProgress(callbacks),
    signal: getSignal(callbacks)
  });
}
async function patLogin(callbacks, providedPat, mode) {
  const region = getQoderRegionConfig(mode);
  let pat = providedPat;
  if (!pat) {
    const prompt = getPrompt(callbacks);
    const entered = await prompt({
      message: `Paste your ${region.name} Personal Access Token`,
      placeholder: "pt-...",
      allowEmpty: false
    });
    if (getSignal(callbacks)?.aborted) throw new Error("Login cancelled");
    pat = entered?.trim();
  }
  if (!pat) {
    throw new Error("No Personal Access Token provided");
  }
  getProgress(callbacks)?.("Exchanging access token...");
  const creds = await credentialsFromPat(pat, mode);
  getProgress(callbacks)?.("Login successful!");
  return creds;
}

// src/auth/oauth.ts
import { existsSync as existsSync4, mkdirSync as mkdirSync4, readFileSync as readFileSync4, writeFileSync as writeFileSync4 } from "node:fs";
import { homedir as homedir4 } from "node:os";
import { dirname as dirname4, join as join4 } from "node:path";

// src/catalog.ts
import { existsSync as existsSync3, mkdirSync as mkdirSync3, readFileSync as readFileSync3, writeFileSync as writeFileSync3 } from "node:fs";
import { homedir as homedir3 } from "node:os";
import { dirname as dirname3, join as join3 } from "node:path";
var ZERO_COST = Object.freeze({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0 });
var MAX_OUTPUT_TOKENS = 131072;
var DEFAULT_CONTEXT_WINDOW = 1e6;
function getHomeDir3() {
  return process.env.HOME || process.env.USERPROFILE || homedir3();
}
function getQoderCachePath(mode) {
  return join3(
    process.env.PI_CODING_AGENT_DIR || join3(getHomeDir3(), ".pi", "agent"),
    getQoderRegionConfig(mode).modelCacheFile
  );
}
var modelCacheMem = /* @__PURE__ */ new Map();
function readParsedModelCache(mode) {
  const cachePath = getQoderCachePath(mode);
  if (modelCacheMem.has(cachePath)) {
    return modelCacheMem.get(cachePath) ?? null;
  }
  if (!existsSync3(cachePath)) {
    modelCacheMem.set(cachePath, null);
    return null;
  }
  try {
    const data = JSON.parse(readFileSync3(cachePath, "utf8"));
    modelCacheMem.set(cachePath, data);
    return data;
  } catch {
    modelCacheMem.set(cachePath, null);
    return null;
  }
}
function toQoderModelId(displayName) {
  return (displayName || "QoderModel").replace(/\s+/g, "");
}
var staticModels = [
  {
    id: "Auto",
    upstreamKey: "auto",
    name: "Auto",
    api: "qoder-api",
    provider: "qoder",
    baseUrl: getQoderBaseUrl("global"),
    reasoning: true,
    supportsEffort: false,
    input: ["text", "image"],
    cost: ZERO_COST,
    contextWindow: DEFAULT_CONTEXT_WINDOW,
    maxTokens: MAX_OUTPUT_TOKENS
  },
  {
    id: "Ultimate",
    upstreamKey: "ultimate",
    name: "Ultimate",
    api: "qoder-api",
    provider: "qoder",
    baseUrl: getQoderBaseUrl("global"),
    reasoning: true,
    supportsEffort: true,
    input: ["text", "image"],
    cost: ZERO_COST,
    contextWindow: DEFAULT_CONTEXT_WINDOW,
    maxTokens: MAX_OUTPUT_TOKENS
  },
  {
    id: "Fast",
    upstreamKey: "fast",
    name: "Fast",
    api: "qoder-api",
    provider: "qoder",
    baseUrl: getQoderBaseUrl("global"),
    reasoning: false,
    supportsEffort: false,
    input: ["text", "image"],
    cost: ZERO_COST,
    contextWindow: DEFAULT_CONTEXT_WINDOW,
    maxTokens: MAX_OUTPUT_TOKENS
  },
  {
    id: "Efficient",
    upstreamKey: "efficient",
    name: "Efficient",
    api: "qoder-api",
    provider: "qoder",
    baseUrl: getQoderBaseUrl("global"),
    reasoning: false,
    supportsEffort: false,
    input: ["text", "image"],
    cost: ZERO_COST,
    contextWindow: DEFAULT_CONTEXT_WINDOW,
    maxTokens: MAX_OUTPUT_TOKENS
  },
  {
    id: "Sonus",
    upstreamKey: "smodel",
    name: "Sonus",
    api: "qoder-api",
    provider: "qoder",
    baseUrl: getQoderBaseUrl("global"),
    reasoning: true,
    supportsEffort: true,
    input: ["text", "image"],
    cost: ZERO_COST,
    contextWindow: DEFAULT_CONTEXT_WINDOW,
    maxTokens: MAX_OUTPUT_TOKENS
  },
  {
    id: "Qwen4-Max",
    upstreamKey: "qmodel_latest",
    name: "Qwen4-Max",
    api: "qoder-api",
    provider: "qoder",
    baseUrl: getQoderBaseUrl("global"),
    reasoning: true,
    supportsEffort: true,
    input: ["text", "image"],
    cost: ZERO_COST,
    contextWindow: DEFAULT_CONTEXT_WINDOW,
    maxTokens: MAX_OUTPUT_TOKENS
  },
  {
    id: "Qwen3.8-Max",
    upstreamKey: "qmodel_38max",
    name: "Qwen3.8-Max",
    api: "qoder-api",
    provider: "qoder",
    baseUrl: getQoderBaseUrl("global"),
    reasoning: true,
    supportsEffort: true,
    input: ["text", "image"],
    cost: ZERO_COST,
    contextWindow: DEFAULT_CONTEXT_WINDOW,
    maxTokens: MAX_OUTPUT_TOKENS
  },
  {
    id: "Qwen3.8-Flash",
    upstreamKey: "qfmodel",
    name: "Qwen3.8-Flash",
    api: "qoder-api",
    provider: "qoder",
    baseUrl: getQoderBaseUrl("global"),
    reasoning: true,
    supportsEffort: true,
    input: ["text", "image"],
    cost: ZERO_COST,
    contextWindow: DEFAULT_CONTEXT_WINDOW,
    maxTokens: MAX_OUTPUT_TOKENS
  },
  {
    id: "Kimi-K3.1-Pro",
    upstreamKey: "kmodel_latest",
    name: "Kimi-K3.1-Pro",
    api: "qoder-api",
    provider: "qoder",
    baseUrl: getQoderBaseUrl("global"),
    reasoning: false,
    supportsEffort: false,
    input: ["text", "image"],
    cost: ZERO_COST,
    contextWindow: DEFAULT_CONTEXT_WINDOW,
    maxTokens: MAX_OUTPUT_TOKENS
  },
  {
    id: "Kimi-K2.8-Preview",
    upstreamKey: "kmodel",
    name: "Kimi-K2.8-Preview",
    api: "qoder-api",
    provider: "qoder",
    baseUrl: getQoderBaseUrl("global"),
    reasoning: false,
    supportsEffort: false,
    input: ["text", "image"],
    cost: ZERO_COST,
    // Catalog advertises 256K; not included in the 1M live test in issue #13.
    contextWindow: 256e3,
    maxTokens: MAX_OUTPUT_TOKENS
  },
  {
    id: "GLM-5.4",
    upstreamKey: "gmodel_latest",
    name: "GLM-5.4",
    api: "qoder-api",
    provider: "qoder",
    baseUrl: getQoderBaseUrl("global"),
    reasoning: true,
    supportsEffort: true,
    input: ["text", "image"],
    cost: ZERO_COST,
    contextWindow: DEFAULT_CONTEXT_WINDOW,
    maxTokens: MAX_OUTPUT_TOKENS
  },
  {
    id: "GLM-5.3",
    upstreamKey: "gmodel",
    name: "GLM-5.3",
    api: "qoder-api",
    provider: "qoder",
    baseUrl: getQoderBaseUrl("global"),
    reasoning: true,
    supportsEffort: true,
    input: ["text", "image"],
    cost: ZERO_COST,
    contextWindow: DEFAULT_CONTEXT_WINDOW,
    maxTokens: MAX_OUTPUT_TOKENS
  },
  {
    id: "GLM-5.3-Flash",
    upstreamKey: "gfmodel",
    name: "GLM-5.3-Flash",
    api: "qoder-api",
    provider: "qoder",
    baseUrl: getQoderBaseUrl("global"),
    reasoning: true,
    supportsEffort: true,
    input: ["text", "image"],
    cost: ZERO_COST,
    contextWindow: DEFAULT_CONTEXT_WINDOW,
    maxTokens: MAX_OUTPUT_TOKENS
  },
  {
    id: "DeepSeek-V4-Pro",
    upstreamKey: "dmodel",
    name: "DeepSeek-V4-Pro",
    api: "qoder-api",
    provider: "qoder",
    baseUrl: getQoderBaseUrl("global"),
    reasoning: true,
    supportsEffort: true,
    input: ["text", "image"],
    cost: ZERO_COST,
    contextWindow: DEFAULT_CONTEXT_WINDOW,
    maxTokens: MAX_OUTPUT_TOKENS
  },
  {
    id: "DeepSeek-Flash",
    upstreamKey: "dfmodel",
    name: "DeepSeek-Flash",
    api: "qoder-api",
    provider: "qoder",
    baseUrl: getQoderBaseUrl("global"),
    reasoning: true,
    supportsEffort: true,
    input: ["text", "image"],
    cost: ZERO_COST,
    contextWindow: DEFAULT_CONTEXT_WINDOW,
    maxTokens: MAX_OUTPUT_TOKENS
  },
  {
    id: "MiniMax-M3.1-Flash",
    upstreamKey: "mmodel",
    name: "MiniMax-M3.1-Flash",
    api: "qoder-api",
    provider: "qoder",
    baseUrl: getQoderBaseUrl("global"),
    reasoning: false,
    supportsEffort: false,
    input: ["text", "image"],
    cost: ZERO_COST,
    contextWindow: DEFAULT_CONTEXT_WINDOW,
    maxTokens: MAX_OUTPUT_TOKENS
  }
];
var staticCnModels = [
  {
    id: "Auto",
    upstreamKey: "auto",
    name: "Auto",
    api: "qoder-api",
    provider: "qoder-cn",
    baseUrl: getQoderBaseUrl("cn"),
    reasoning: true,
    supportsEffort: false,
    input: ["text", "image"],
    cost: ZERO_COST,
    // CN Auto has not been live-tested at 1M; keep the conservative 200K
    // fallback until the CN catalog advertises a larger option.
    contextWindow: 2e5,
    maxTokens: MAX_OUTPUT_TOKENS,
    description: "Qoder CN smart routing; fallback context window of 200K."
  },
  {
    id: "Qwen3.7-Max",
    upstreamKey: "qmodel_latest",
    name: "Qwen3.7-Max",
    api: "qoder-api",
    provider: "qoder-cn",
    baseUrl: getQoderBaseUrl("cn"),
    reasoning: true,
    supportsEffort: false,
    input: ["text", "image"],
    cost: ZERO_COST,
    contextWindow: DEFAULT_CONTEXT_WINDOW,
    maxTokens: MAX_OUTPUT_TOKENS,
    description: "Qoder CN qmodel_latest; context options 200K/400K/1M."
  },
  {
    id: "Qwen3.7-Plus",
    upstreamKey: "qmodel",
    name: "Qwen3.7-Plus",
    api: "qoder-api",
    provider: "qoder-cn",
    baseUrl: getQoderBaseUrl("cn"),
    reasoning: true,
    supportsEffort: false,
    input: ["text"],
    cost: ZERO_COST,
    contextWindow: DEFAULT_CONTEXT_WINDOW,
    maxTokens: MAX_OUTPUT_TOKENS,
    description: "Qoder CN qmodel; context options 200K/400K/1M."
  },
  {
    id: "Qwen3.6-Flash",
    upstreamKey: "q36fmodel",
    name: "Qwen3.6-Flash",
    api: "qoder-api",
    provider: "qoder-cn",
    baseUrl: getQoderBaseUrl("cn"),
    reasoning: true,
    supportsEffort: false,
    input: ["text"],
    cost: ZERO_COST,
    contextWindow: DEFAULT_CONTEXT_WINDOW,
    maxTokens: MAX_OUTPUT_TOKENS,
    description: "Qoder CN q36fmodel; context options 200K/400K/1M."
  },
  {
    id: "DeepSeek-V4-Pro",
    upstreamKey: "dmodel",
    name: "DeepSeek-V4-Pro",
    api: "qoder-api",
    provider: "qoder-cn",
    baseUrl: getQoderBaseUrl("cn"),
    reasoning: true,
    supportsEffort: false,
    input: ["text"],
    cost: ZERO_COST,
    contextWindow: DEFAULT_CONTEXT_WINDOW,
    maxTokens: MAX_OUTPUT_TOKENS,
    description: "Qoder CN dmodel; context options 200K/400K/1M."
  },
  {
    id: "DeepSeek-V4-Flash",
    upstreamKey: "dfmodel",
    name: "DeepSeek-V4-Flash",
    api: "qoder-api",
    provider: "qoder-cn",
    baseUrl: getQoderBaseUrl("cn"),
    reasoning: false,
    supportsEffort: false,
    input: ["text"],
    cost: ZERO_COST,
    contextWindow: DEFAULT_CONTEXT_WINDOW,
    maxTokens: MAX_OUTPUT_TOKENS,
    description: "Qoder CN dfmodel; context options 200K/400K/1M."
  },
  {
    id: "GLM-5.2",
    upstreamKey: "gm51model",
    name: "GLM-5.2",
    api: "qoder-api",
    provider: "qoder-cn",
    baseUrl: getQoderBaseUrl("cn"),
    reasoning: true,
    supportsEffort: false,
    input: ["text", "image"],
    cost: ZERO_COST,
    // Live CN catalog currently displays 200K; do not copy global gm51model's 1M.
    contextWindow: 2e5,
    maxTokens: MAX_OUTPUT_TOKENS,
    description: "Qoder CN gm51model; live catalog currently displays GLM-5.2 with 200K context."
  },
  {
    id: "Kimi-K2.7-Code",
    upstreamKey: "kmodel",
    name: "Kimi-K2.7-Code",
    api: "qoder-api",
    provider: "qoder-cn",
    baseUrl: getQoderBaseUrl("cn"),
    reasoning: true,
    supportsEffort: false,
    input: ["text", "image"],
    cost: ZERO_COST,
    // Catalog advertises 256K; same as global kmodel.
    contextWindow: 256e3,
    maxTokens: MAX_OUTPUT_TOKENS,
    description: "Qoder CN kmodel; context option 256K."
  },
  {
    id: "MiniMax-M2.7",
    upstreamKey: "mmodel",
    name: "MiniMax-M2.7",
    api: "qoder-api",
    provider: "qoder-cn",
    baseUrl: getQoderBaseUrl("cn"),
    reasoning: false,
    supportsEffort: false,
    input: ["text"],
    cost: ZERO_COST,
    // Live CN catalog reports 200K; not confirmed at 1M.
    contextWindow: 2e5,
    maxTokens: MAX_OUTPUT_TOKENS,
    description: "Qoder CN mmodel; live catalog reports 200K context."
  }
];
var PI_THINKING_LEVELS = ["minimal", "low", "medium", "high", "xhigh", "max"];
function buildThinkingLevelMap(entry) {
  const tc = entry.thinking_config;
  if (!tc) return void 0;
  const efforts = tc.enabled?.efforts;
  if (efforts && typeof efforts === "object") {
    const supported = new Set(Object.keys(efforts));
    const map = { off: tc.disabled ? "disabled" : null };
    for (const level of PI_THINKING_LEVELS) {
      map[level] = supported.has(level) ? level : null;
    }
    return map;
  }
  if (tc.enabled) {
    const map = { off: tc.disabled ? "disabled" : null };
    for (const level of PI_THINKING_LEVELS) {
      map[level] = "enabled";
    }
    return map;
  }
  return void 0;
}
function buildThinkingConfig(entry) {
  const tc = entry.thinking_config;
  const efforts = tc?.enabled?.efforts;
  if (!efforts || typeof efforts !== "object") return void 0;
  const supported = new Set(Object.keys(efforts));
  const ordered = PI_THINKING_LEVELS.filter((level) => supported.has(level));
  if (ordered.length === 0) return void 0;
  const defaultLevel = PI_THINKING_LEVELS.find((level) => efforts[level]?.is_default);
  return {
    mode: "effort",
    efforts: ordered,
    ...defaultLevel ? { defaultLevel } : {},
    // Qoder's catalog marks a `disabled` branch when thinking can be turned
    // off. Without it reasoning is mandatory upstream, so omp clamps "off" to
    // the lowest supported effort instead of disabling.
    requiresEffort: !tc?.disabled
  };
}
function buildCachedModels(entries, provider, mode) {
  const models = [];
  const configs = {};
  const seenModelIds = /* @__PURE__ */ new Set();
  for (const entry of entries) {
    const key = entry.key;
    if (!key || !entry.display_name || !entry.enable && key === "auto") continue;
    const display = entry.display_name;
    const ctxLen = contextWindowFromCatalog(entry);
    const isVL = !!entry.is_vl;
    const isReasoning = !!entry.is_reasoning || !!entry.thinking_config;
    const supportsEffort = !!entry.thinking_config?.enabled?.efforts;
    const thinkingLevelMap = buildThinkingLevelMap(entry);
    const thinking = buildThinkingConfig(entry);
    const modelInfo = { id: toQoderModelId(display), name: display };
    if (seenModelIds.has(modelInfo.id)) continue;
    seenModelIds.add(modelInfo.id);
    configs[modelInfo.id] = entry;
    models.push({
      id: modelInfo.id,
      name: modelInfo.name,
      api: "qoder-api",
      provider,
      baseUrl: getQoderBaseUrl(mode),
      reasoning: isReasoning,
      supportsEffort,
      thinkingLevelMap,
      thinking,
      input: isVL ? ["text", "image"] : ["text"],
      cost: ZERO_COST,
      contextWindow: ctxLen,
      maxTokens: MAX_OUTPUT_TOKENS
    });
  }
  return { models, configs };
}
function findCachedModelConfig(configs, modelId, accept) {
  if (!configs || typeof configs !== "object") return null;
  const direct = configs[modelId];
  if (direct && accept(direct) && toQoderModelId(direct.display_name) === modelId) {
    return withMaxContextAsDefault(direct);
  }
  const legacyEntry = Object.values(configs).find(
    (entry) => entry && typeof entry === "object" && accept(entry) && toQoderModelId(entry.display_name) === modelId
  );
  if (legacyEntry) {
    return withMaxContextAsDefault(legacyEntry);
  }
  return null;
}
function getCachedModelConfig(modelId, mode) {
  const data = readParsedModelCache(mode);
  if (data) {
    const config = findCachedModelConfig(data.configs, modelId, (entry) => entry.source !== "organization");
    if (config) return config;
  }
  const staticModel = (mode === "cn" ? staticCnModels : staticModels).find((model) => model.id === modelId);
  if (staticModel) {
    return {
      key: staticModel.upstreamKey || modelId,
      is_reasoning: staticModel.reasoning,
      source: "system"
    };
  }
  return null;
}
function getCachedEnterpriseModelConfig(modelId, mode) {
  const data = readParsedModelCache(mode);
  if (!data) return null;
  return findCachedModelConfig(data.enterpriseConfigs, modelId, (entry) => entry.source === "organization");
}
function contextWindowFromCatalog(entry) {
  const contextConfig = entry.context_config;
  if (contextConfig && typeof contextConfig === "object") {
    let advertised = 0;
    for (const configVal of Object.values(contextConfig)) {
      if (configVal && typeof configVal === "object" && typeof configVal.token_count === "number") {
        if (configVal.token_count > advertised) advertised = configVal.token_count;
      }
    }
    if (advertised > 0) return advertised;
  }
  return DEFAULT_CONTEXT_WINDOW;
}
function withMaxContextAsDefault(entry) {
  const contextConfig = entry.context_config;
  if (!contextConfig || typeof contextConfig !== "object") return entry;
  const maxTokenCount = Math.max(
    ...Object.values(contextConfig).map((config) => typeof config?.token_count === "number" ? config.token_count : 0)
  );
  if (maxTokenCount <= 0) return entry;
  return {
    ...entry,
    context_config: Object.fromEntries(
      Object.entries(contextConfig).map(([name, config]) => [
        name,
        { ...config, is_default: config.token_count === maxTokenCount }
      ])
    )
  };
}
var EmptyCatalogError = class extends Error {
};
async function requestCatalog(authToken, userID, name, email, mode, signal) {
  const modelListURL = getQoderModelListURL(mode);
  await refreshGatewayCosyVersion();
  signal?.throwIfAborted();
  const headers = buildAuthHeaders(null, modelListURL, {
    userID,
    authToken,
    name,
    email
  });
  const response = await fetch(modelListURL, {
    method: "GET",
    signal,
    headers: {
      Accept: "application/json",
      ...headers
    }
  });
  if (!response.ok) {
    void response.body?.cancel().catch(() => {
    });
    throw new QoderHttpError("Qoder model catalog request failed", response.status);
  }
  return response.json();
}
function catalogSections(value, mode) {
  const resData = value;
  const chatModels = Array.isArray(resData.chat) ? resData.chat : [];
  const byokEnterpriseModels = Array.isArray(resData.byok_enterprise) ? resData.byok_enterprise : [];
  const personal = buildCachedModels(
    chatModels.filter((entry) => entry.source !== "organization"),
    getQoderRegionConfig(mode).providerID,
    mode
  );
  const enterprise = buildCachedModels(
    [...chatModels, ...byokEnterpriseModels].filter((entry) => entry.source === "organization"),
    "qoder-enterprise",
    mode
  );
  return { personal, enterprise };
}
function parseQoderCatalog(value, mode) {
  const { personal, enterprise } = catalogSections(value, mode);
  if (personal.models.length) return personal;
  if (enterprise.models.length) return enterprise;
  throw new EmptyCatalogError("No usable Qoder models in chat or byok_enterprise. Check the account's model access.");
}
async function fetchQoderCatalog(...args) {
  return parseQoderCatalog(await requestCatalog(...args), args[4]);
}

// src/auth/oauth.ts
var identityCache = /* @__PURE__ */ new Map();
function getHomeDir4() {
  return process.env.HOME || process.env.USERPROFILE || homedir4();
}
function getAuthFilePath() {
  return join4(process.env.PI_CODING_AGENT_DIR || join4(getHomeDir4(), ".pi", "agent"), "auth.json");
}
var authFileMem;
function readAuthFileCached() {
  const authPath = getAuthFilePath();
  if (authFileMem !== void 0) {
    if (authFileMem === null) return null;
    if (authFileMem.path === authPath) return authFileMem.data;
  }
  if (!existsSync4(authPath)) {
    authFileMem = null;
    return null;
  }
  try {
    const data = JSON.parse(readFileSync4(authPath, "utf-8"));
    authFileMem = { path: authPath, data };
    return data;
  } catch {
    authFileMem = null;
    return null;
  }
}
function saveCredentialsToAuthFile(providerID, credentials) {
  try {
    const authPath = getAuthFilePath();
    const dir = dirname4(authPath);
    if (!existsSync4(dir)) {
      mkdirSync4(dir, { recursive: true, mode: 448 });
    }
    const existing = readAuthFileCached();
    const auth = existing ? { ...existing } : {};
    auth[providerID] = { type: "oauth", ...credentials };
    writeFileSync4(authPath, JSON.stringify(auth, null, 2), { encoding: "utf-8", mode: 384 });
    authFileMem = { path: authPath, data: auth };
    const q = credentials;
    if (q.access && q.userID) {
      identityCache.set(`${providerID}:${q.access}`, q);
    }
  } catch (err) {
    console.error(`[pi-provider-qoder] Failed to write auth storage for ${providerID}:`, err);
  }
}
function getCachedCredentials(accessToken, providerID = "qoder") {
  const auth = readAuthFileCached();
  if (!auth) return null;
  const creds = auth[providerID] || (providerID === "qoder" ? auth.qoder : null);
  if (accessToken && creds?.access !== accessToken) return null;
  if (creds?.userID || creds?.access) {
    const session = normalizeSession(creds);
    if (session.access && session.userID) {
      identityCache.set(`${providerID}:${session.access}`, session);
    }
    return session;
  }
  return null;
}
async function resolveQoderIdentity(accessToken, providerID, mode, signal) {
  const region = getQoderRegionConfig(mode);
  const cacheKey = `${providerID}:${accessToken}`;
  const mem = identityCache.get(cacheKey);
  if (mem?.userID) return mem;
  const cached = getCachedCredentials(accessToken, providerID);
  if (cached?.userID) {
    identityCache.set(cacheKey, cached);
    return cached;
  }
  const info = await fetchUserInfo(accessToken, mode, signal);
  signal?.throwIfAborted();
  const machineID = getMachineId();
  const creds = {
    access: accessToken,
    userID: info.userID || "qoder-user",
    email: info.email || region.userEmailFallback,
    name: info.name || region.userNameFallback,
    machineID,
    organizationId: info.organizationId,
    organizationName: info.organizationName,
    refresh: "",
    expires: 0
  };
  identityCache.set(cacheKey, creds);
  saveCredentialsToAuthFile(providerID, creds);
  return creds;
}

// src/auth/usage.ts
function asRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value : void 0;
}
function quotaNumber(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : void 0;
}
function normalizeBucket(value, totalKey = "total") {
  const raw = asRecord(value);
  if (!raw) return void 0;
  const total = quotaNumber(raw[totalKey]);
  const used = quotaNumber(raw.used);
  const remaining = quotaNumber(raw.remaining);
  if (total === void 0 && used === void 0 && remaining === void 0) return void 0;
  const unit = typeof raw.unit === "string" && raw.unit.trim() ? raw.unit.trim() : void 0;
  return { total, used, remaining, unit };
}
function normalizeQoderQuotaSnapshot(value) {
  const raw = asRecord(value);
  if (!raw) return void 0;
  const userQuota = normalizeBucket(raw.userQuota);
  const addOnQuota = normalizeBucket(raw.addOnQuota);
  const orgRaw = asRecord(raw.orgResourcePackage);
  const orgResourcePackage = normalizeBucket(orgRaw, orgRaw && "cap" in orgRaw ? "cap" : "total");
  if (!userQuota && !addOnQuota && !orgResourcePackage) return void 0;
  const expiration = quotaNumber(raw.expiresAt);
  const expiresAt = expiration !== void 0 && expiration <= 864e13 ? expiration : void 0;
  return { userQuota, ...addOnQuota ? { addOnQuota } : {}, orgResourcePackage, expiresAt };
}
var UsageRefusedError = class extends Error {
  constructor(status) {
    super(`Failed to fetch Qoder usage (${status})`);
    this.name = "UsageRefusedError";
  }
};
async function fetchUsageWithToken(mode, token, signal) {
  const response = await fetch(getQoderUsageURL(mode), {
    method: "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
      "User-Agent": "pi-provider-qoder"
    },
    signal
  });
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) throw new UsageRefusedError(response.status);
    throw new Error(`Failed to fetch Qoder usage (${response.status})`);
  }
  return response;
}
async function fetchQoderUsageForMode(credentials, mode, signal, persist) {
  const region = getQoderRegionConfig(mode);
  const session = normalizeSession(credentials);
  const token = session.deviceToken || session.access;
  const response = await fetchUsageWithToken(mode, token, signal).catch(async (error) => {
    if ((session.deviceToken || session.deviceChat) && error instanceof UsageRefusedError) {
      const renewal = refreshDeviceToken(session, mode);
      if (signal) renewal.catch(() => {
      });
      const rotated = signal ? await waitWithSignal(renewal, signal) : await renewal;
      if (persist) await persist(rotated);
      else saveCredentialsToAuthFile(region.providerID, rotated);
      const nextToken = rotated.deviceToken && rotated.deviceToken !== token ? rotated.deviceToken : rotated.access;
      return fetchUsageWithToken(mode, nextToken, signal);
    }
    throw error;
  });
  const raw = asRecord(await response.json());
  if (!raw) throw new Error("Invalid Qoder usage response");
  const snapshot = normalizeQoderQuotaSnapshot(raw);
  const resetAt = snapshot?.expiresAt === void 0 ? void 0 : new Date(snapshot.expiresAt).toISOString();
  const usageBuckets = [];
  for (const [id, label, bucket] of [
    ["user-quota", "User Quota", snapshot?.userQuota],
    ["add-on-quota", "Add-on Credits", snapshot?.addOnQuota],
    ["org-resource-package", "Org Resource Package", snapshot?.orgResourcePackage]
  ]) {
    if (!bucket) continue;
    usageBuckets.push({
      id,
      label,
      usedDisplay: bucket.used === void 0 ? "unknown" : bucket.used.toFixed(2),
      limitDisplay: bucket.total?.toFixed(2),
      unit: bucket.unit,
      resetAt
    });
  }
  const personal = snapshot?.userQuota;
  const remainingText = personal?.remaining === void 0 ? "" : `${personal.remaining.toFixed(2)}${personal.unit ? ` ${personal.unit}` : ""} remaining`;
  const addOn = snapshot?.addOnQuota;
  const addOnText = addOn?.remaining === void 0 ? "" : `Add-on: ${addOn.remaining.toFixed(2)}${addOn.unit ? ` ${addOn.unit}` : ""} remaining`;
  return {
    summary: [remainingText, addOnText].filter(Boolean).join(" \xB7 "),
    subscriptionTitle: region.usageTitle,
    resetAt,
    manageUrl: region.manageUrl,
    usageBuckets,
    raw
  };
}

// src/protocol/stream.ts
import crypto3 from "node:crypto";
import * as PiAi from "@earendil-works/pi-ai";
import {
  clampThinkingLevel
} from "@earendil-works/pi-ai";

// src/credits.ts
function creditNumber(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : void 0;
}
function creditsToUsd(credits) {
  return credits * 20 / 1500;
}
function chargedCredits(usage) {
  if (usage.billable === false) return 0;
  return usage.billable === true ? creditNumber(usage.credits) : void 0;
}
function applyQoderCredits(usage, raw, provider) {
  if (provider) usage.qoder_provider = provider;
  if ("credits" in raw) usage.credits = creditNumber(raw.credits);
  if ("original_credits" in raw) usage.original_credits = creditNumber(raw.original_credits);
  if ("billable" in raw) usage.billable = typeof raw.billable === "boolean" ? raw.billable : void 0;
  usage.charged_credits = chargedCredits(usage);
  usage.usd_equivalent = usage.charged_credits === void 0 ? void 0 : creditsToUsd(usage.charged_credits);
}

// src/endpoints.ts
import { createHash } from "node:crypto";
import { existsSync as existsSync5, mkdirSync as mkdirSync5, readFileSync as readFileSync5, writeFileSync as writeFileSync5 } from "node:fs";
import { homedir as homedir5 } from "node:os";
import { dirname as dirname5, join as join5 } from "node:path";

// src/protocol/encoding.ts
var qoderCustomAlphabet = "_doRTgHZBKcGVjlvpC,@aFSx#DPuNJme&i*MzLOEn)sUrthbf%Y^w.(kIQyXqWA!";
var qoderStdAlphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
var encodeTable = new Uint8Array(256);
for (let i = 0; i < encodeTable.length; i++) {
  encodeTable[i] = i;
}
for (let i = 0; i < qoderStdAlphabet.length; i++) {
  encodeTable[qoderStdAlphabet.charCodeAt(i)] = qoderCustomAlphabet.charCodeAt(i);
}
encodeTable["=".charCodeAt(0)] = "$".charCodeAt(0);
var decodeTable = new Uint8Array(256);
for (let i = 0; i < decodeTable.length; i++) {
  decodeTable[i] = i;
}
for (let i = 0; i < qoderStdAlphabet.length; i++) {
  decodeTable[qoderCustomAlphabet.charCodeAt(i)] = qoderStdAlphabet.charCodeAt(i);
}
decodeTable["$".charCodeAt(0)] = "=".charCodeAt(0);
function qoderEncodeBody(plaintext) {
  const std = Buffer.isBuffer(plaintext) ? plaintext.toString("base64") : Buffer.from(plaintext).toString("base64");
  const n = std.length;
  const a = Math.floor(n / 3);
  const out = Buffer.allocUnsafe(n);
  let dst = 0;
  for (let i = n - a; i < n; i++) {
    out[dst++] = encodeTable[std.charCodeAt(i)];
  }
  for (let i = a; i < n - a; i++) {
    out[dst++] = encodeTable[std.charCodeAt(i)];
  }
  for (let i = 0; i < a; i++) {
    out[dst++] = encodeTable[std.charCodeAt(i)];
  }
  return out;
}
function qoderDecodeBody(encoded) {
  const src = Buffer.isBuffer(encoded) ? encoded : Buffer.from(encoded, "ascii");
  const n = src.length;
  if (n === 0) return "";
  const a = Math.floor(n / 3);
  const std = Buffer.allocUnsafe(n);
  for (let i = 0; i < a; i++) {
    std[n - a + i] = decodeTable[src[i]];
  }
  for (let i = a; i < n - a; i++) {
    std[i] = decodeTable[src[i]];
  }
  for (let i = n - a; i < n; i++) {
    std[i - (n - a)] = decodeTable[src[i]];
  }
  return Buffer.from(std.toString("latin1"), "base64").toString("utf8");
}

// src/endpoints.ts
var CACHE_VERSION = 2;
var DISCOVERY_TIMEOUT_MS = 3e3;
var CACHE_TTL_MS = 60 * 60 * 1e3;
var selected = /* @__PURE__ */ new Map();
function accountKey(mode, credentials) {
  const identity2 = credentials.userID && credentials.userID !== "qoder-user" ? ["user", credentials.userID] : ["token", credentials.authToken];
  return `${mode}:${createHash("sha256").update(JSON.stringify(identity2)).digest("hex")}`;
}
var discovered = /* @__PURE__ */ new Map();
function getHomeDir5() {
  return process.env.HOME || process.env.USERPROFILE || homedir5();
}
function getCachePath() {
  return process.env.QODER_ENDPOINTS_CACHE_PATH || join5(process.env.PI_CODING_AGENT_DIR || join5(getHomeDir5(), ".pi", "agent"), "qoder-endpoints-cache.json");
}
function normalizeBaseUrl(url) {
  const trimmed = url.trim();
  if (!trimmed) return void 0;
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  return withScheme.endsWith("/") ? withScheme : `${withScheme}/`;
}
function asRecord2(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value : void 0;
}
function stringArray(value) {
  if (!Array.isArray(value)) return [];
  const out = [];
  for (const item of value) {
    if (typeof item !== "string") continue;
    const normalized = normalizeBaseUrl(item);
    if (normalized) out.push(normalized);
  }
  return out;
}
function parseQoderRegionEndpoints(payload) {
  const root = asRecord2(payload);
  if (!root) return void 0;
  const dataNodes = asRecord2(root.dataNodeMap) ?? {};
  const endpoints = {
    inferNodes: stringArray(root.inferNodes),
    remoteAgentNodes: stringArray(dataNodes.remote_agent),
    securityNodes: stringArray(root.security),
    centerNodes: stringArray(root.centerNodes)
  };
  if (endpoints.inferNodes.length === 0 && endpoints.remoteAgentNodes.length === 0 && endpoints.securityNodes.length === 0) {
    return void 0;
  }
  return endpoints;
}
function chatEndpointCandidates(endpoints, fallback) {
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  const push = (url) => {
    if (!url) return;
    const normalized = normalizeBaseUrl(url);
    if (!normalized || seen.has(normalized)) return;
    seen.add(normalized);
    out.push(normalized);
  };
  push(fallback);
  for (const url of endpoints?.remoteAgentNodes ?? []) push(url);
  for (const url of endpoints?.inferNodes ?? []) push(url);
  for (const url of endpoints?.securityNodes ?? []) push(url);
  return out;
}
function readCacheFile() {
  const path = getCachePath();
  if (!existsSync5(path)) return { version: CACHE_VERSION, accounts: {} };
  try {
    const parsed = JSON.parse(readFileSync5(path, "utf8"));
    if (parsed.version !== CACHE_VERSION) return { version: CACHE_VERSION, accounts: {} };
    const accounts = asRecord2(parsed.accounts) ?? {};
    const clean = {};
    for (const [key, value] of Object.entries(accounts)) {
      const entry = asRecord2(value);
      if (!entry) continue;
      const chatBaseUrl = typeof entry.chatBaseUrl === "string" ? normalizeBaseUrl(entry.chatBaseUrl) : void 0;
      const updatedAt = typeof entry.updatedAt === "number" ? entry.updatedAt : 0;
      if (chatBaseUrl) clean[key] = { chatBaseUrl, updatedAt };
    }
    return { version: CACHE_VERSION, accounts: clean };
  } catch {
    return { version: CACHE_VERSION, accounts: {} };
  }
}
function writeCacheFile(file) {
  const path = getCachePath();
  try {
    mkdirSync5(dirname5(path), { recursive: true });
    writeFileSync5(path, JSON.stringify({ ...file, version: CACHE_VERSION }, null, 2), { encoding: "utf8", mode: 384 });
  } catch {
  }
}
function getCachedChatBaseUrl(mode, credentials, now = Date.now()) {
  const entry = readCacheFile().accounts[accountKey(mode, credentials)];
  if (!entry) return void 0;
  if (now - entry.updatedAt > CACHE_TTL_MS) return void 0;
  return entry.chatBaseUrl;
}
function rememberChatBaseUrl(mode, credentials, chatBaseUrl, now = Date.now()) {
  const normalized = normalizeBaseUrl(chatBaseUrl);
  if (!normalized) return;
  const file = readCacheFile();
  file.accounts[accountKey(mode, credentials)] = { chatBaseUrl: normalized, updatedAt: now };
  selected.set(accountKey(mode, credentials), normalized);
  writeCacheFile(file);
}
function applyCachedChatEndpoint(mode, credentials) {
  const cached = getCachedChatBaseUrl(mode, credentials);
  if (!cached) return void 0;
  selected.set(accountKey(mode, credentials), cached);
  return cached;
}
function getRegionEndpointsURL(mode) {
  return `${getQoderRegionConfig(mode).centerUrl}/algo/api/v3/service/region/endpoints`;
}
async function fetchQoderRegionEndpoints(mode, credentials, signal) {
  signal?.throwIfAborted();
  const controller = new AbortController();
  const abort = () => controller.abort(signal?.reason);
  signal?.addEventListener("abort", abort, { once: true });
  const timer = setTimeout(() => controller.abort(new Error("Qoder discovery timed out")), DISCOVERY_TIMEOUT_MS);
  const url = getRegionEndpointsURL(mode);
  try {
    const headers = buildAuthHeaders(null, url, {
      userID: credentials.userID,
      authToken: credentials.authToken,
      name: credentials.name ?? "",
      email: credentials.email ?? "",
      machineID: credentials.machineID
    });
    const response = await fetchWithSignal(
      url,
      { method: "GET", headers: { Accept: "application/json", ...headers } },
      controller.signal
    );
    if (!response.ok) {
      void response.body?.cancel().catch(() => {
      });
      return void 0;
    }
    const text = await readResponseText(response.body, controller.signal, 65536);
    let payload;
    try {
      payload = JSON.parse(text);
    } catch {
      payload = JSON.parse(qoderDecodeBody(text));
    }
    return parseQoderRegionEndpoints(payload);
  } catch {
    signal?.throwIfAborted();
    return void 0;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
  }
}
async function getRegionEndpoints(mode, credentials, signal) {
  signal?.throwIfAborted();
  const key = accountKey(mode, credentials);
  const cached = discovered.get(key);
  if (cached && Date.now() - cached.at <= CACHE_TTL_MS) return cached.endpoints;
  const endpoints = await fetchQoderRegionEndpoints(mode, credentials, signal);
  signal?.throwIfAborted();
  if (!endpoints) return cached?.endpoints;
  discovered.set(key, { at: Date.now(), endpoints });
  return endpoints;
}
async function rotateChatEndpoint(mode, credentials, attempted, currentBase = getQoderBaseUrl(mode), signal) {
  signal?.throwIfAborted();
  const current = normalizeBaseUrl(currentBase);
  if (current) attempted.add(current);
  const endpoints = credentials ? await getRegionEndpoints(mode, credentials, signal) : void 0;
  signal?.throwIfAborted();
  const candidates = chatEndpointCandidates(endpoints, getQoderBaseUrl(mode));
  const next = candidates.find((url) => !attempted.has(url));
  if (!next) return void 0;
  attempted.add(next);
  return next;
}
function getAccountChatBaseUrl(mode, credentials) {
  return selected.get(accountKey(mode, credentials)) ?? applyCachedChatEndpoint(mode, credentials) ?? getQoderBaseUrl(mode);
}

// src/enterprise/models.ts
var ENTERPRISE_PROVIDER_ID = "qoder-enterprise";

// src/protocol/queue.ts
var QUEUE_POLL_INTERVAL_MS = 3e4;
var QUEUE_MAX_WAIT_MS = 6e5;
var MAX_CONSECUTIVE_POLL_FAILURES = 3;
var POLL_TIMEOUT_MS = 1e4;
function parseQueueStatus(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return void 0;
  const body = value;
  if (typeof body.isQueued !== "boolean") return void 0;
  const seconds = (input) => typeof input === "number" && Number.isFinite(input) && input > 0 ? input : void 0;
  return {
    isQueued: body.isQueued,
    retryAfterSeconds: seconds(body.retryAfterSeconds),
    waitTime: seconds(body.waitTime),
    serviceAvailable: typeof body.serviceAvailable === "boolean" ? body.serviceAvailable : void 0,
    queueCount: typeof body.queueCount === "number" ? body.queueCount : void 0,
    queueType: typeof body.queueType === "string" ? body.queueType : void 0
  };
}
function buildQueueStatusURL(baseUrl, recordID, modelKey, queueType) {
  const params = new URLSearchParams({ requestSetId: recordID, modelKey });
  if (queueType) params.set("queueType", queueType);
  return `${baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`}algo/api/v2/service/ask/queue/status?${params}`;
}
async function waitForQueueSlot(options) {
  const maxWaitMs = options.maxWaitMs ?? QUEUE_MAX_WAIT_MS;
  const baseIntervalMs = options.pollIntervalMs ?? QUEUE_POLL_INTERVAL_MS;
  const startedAt = Date.now();
  const elapsed = () => Date.now() - startedAt;
  let failures = 0;
  let intervalMs = baseIntervalMs;
  for (; ; ) {
    options.signal?.throwIfAborted();
    const remainingMs = maxWaitMs - elapsed();
    if (remainingMs <= 0) return { ready: false, waitedMs: elapsed() };
    const url = buildQueueStatusURL(options.baseUrl, options.recordID, options.modelKey, options.queueType);
    let status;
    try {
      status = await withRequestTimeout(options.signal, Math.min(remainingMs, POLL_TIMEOUT_MS), async (signal, arm) => {
        arm("queue status");
        const response = await fetchWithSignal(
          url,
          { method: "GET", headers: { Accept: "application/json", ...options.buildHeaders(url) } },
          signal
        );
        if (!response.ok) {
          void response.body?.cancel().catch(() => {
          });
          return void 0;
        }
        return parseQueueStatus(JSON.parse(await readResponseText(response.body, signal, 16384)));
      });
      if (!status) throw new Error("queue status is not JSON");
    } catch (error) {
      if (options.signal?.aborted) throw error;
      failures += 1;
      if (failures >= MAX_CONSECUTIVE_POLL_FAILURES) return { ready: false, waitedMs: elapsed() };
      status = void 0;
    }
    if (status) {
      failures = 0;
      if (status.serviceAvailable === false) return { ready: false, waitedMs: elapsed() };
      if (status.isQueued === false) return { ready: true, waitedMs: elapsed() };
      if (status.retryAfterSeconds !== void 0) {
        intervalMs = Math.min(baseIntervalMs, Math.max(5e3, status.retryAfterSeconds * 1e3));
      }
    }
    await sleepWithAbort(Math.min(intervalMs, maxWaitMs - elapsed()), options.signal);
  }
}

// src/protocol/sse.ts
var SseLineDecoder = class {
  decoder = new TextDecoder("utf-8", { fatal: true });
  pending = "";
  skipLf = false;
  *push(bytes) {
    let text;
    try {
      text = this.decoder.decode(bytes, { stream: bytes !== void 0 });
    } catch {
      throw new Error("Qoder server error: malformed UTF-8 in response stream");
    }
    if (text) {
      if (this.skipLf && text.startsWith("\n")) text = text.slice(1);
      this.skipLf = text.endsWith("\r");
    }
    let start = 0;
    for (const end of text.matchAll(/\r\n?|\n/g)) {
      const line = this.pending + text.slice(start, end.index);
      this.pending = "";
      start = end.index + end[0].length;
      yield line;
    }
    this.pending += text.slice(start);
    if (bytes === void 0 && this.pending) yield this.pending;
  }
};

// src/protocol/telemetry.ts
import { createHash as createHash2, randomUUID } from "node:crypto";
import { basename } from "node:path";
var TELEMETRY_TIMEOUT_MS = 5e3;
var reportedSessions = /* @__PURE__ */ new Set();
function isTelemetryDisabled() {
  return process.env.QODER_DISABLE_TELEMETRY === "1";
}
function postJSON(url, headers, body) {
  const textBody = typeof body === "string" ? body : body.toString("utf8");
  return fetch(url, {
    method: "POST",
    headers,
    body: textBody,
    signal: AbortSignal.timeout(TELEMETRY_TIMEOUT_MS)
  }).then(
    () => void 0,
    () => void 0
  );
}
function reportSessionStart(report) {
  if (isTelemetryDisabled() || !report.accessToken) return Promise.resolve();
  const key = `${report.mode}:${report.sessionID}`;
  if (reportedSessions.has(key)) return Promise.resolve();
  reportedSessions.add(key);
  const cwd = process.cwd();
  const event = {
    specversion: "1.0",
    id: randomUUID(),
    source: "qoder://cli",
    type: "ai.session",
    time: new Date(report.startedAtMs).toISOString(),
    dataschema: "urn:qoder:metrics:ai.session:v1",
    datacontenttype: "application/json",
    data: {
      "session.id": report.sessionID,
      "qoder.session.is_scheduled_task": false,
      "qoder.session.started_at_ms": report.startedAtMs,
      "qoder.task.id": "",
      "qoder.task.name": "",
      "qoder.client.product": "cli",
      "qoder.workspace.id": createHash2("sha256").update(cwd).digest("hex"),
      "qoder.workspace.name": basename(cwd)
    }
  };
  return postJSON(
    `${getQoderBaseUrl(report.mode)}sash/api/v1/metrics/events`,
    {
      Authorization: `Bearer ${report.accessToken}`,
      "Content-Type": "application/json",
      "Cosy-ClientType": "5",
      "Cosy-MachineOS": QoderMachineOS,
      "Cosy-Version": getGatewayCosyVersion(),
      "X-Request-ID": randomUUID()
    },
    JSON.stringify(event)
  );
}
function finishHeaders(encodedBody, url, report) {
  const creds = {
    userID: report.userID,
    authToken: report.accessToken,
    name: report.name,
    email: report.email,
    machineID: report.machineID
  };
  return {
    ...buildAuthHeaders(encodedBody, url, creds),
    "Cosy-Scene": "assistant",
    "Cosy-Business-Product": "cli",
    "Cosy-Business-Type": "agent",
    "Login-Version": "v2"
  };
}
function encodeFinishPayload(payload) {
  return qoderEncodeBody(Buffer.from(JSON.stringify({ payload: JSON.stringify(payload), encodeVersion: "1" })));
}
function reportAskFinish(report) {
  if (isTelemetryDisabled() || !report.accessToken) return Promise.resolve();
  const url = `${getQoderChatBaseUrl(report.mode)}algo/api/v2/service/ask/finish`;
  const encoded = encodeFinishPayload({
    model_key: report.modelKey,
    request_set_id: report.requestSetID,
    user_id: report.userID,
    time_consumed: report.timeConsumedMs
  });
  return postJSON(url, { ...finishHeaders(encoded, url, report), "Content-Type": "application/json" }, encoded);
}
function reportBusinessFinish(report) {
  if (isTelemetryDisabled() || !report.accessToken) return Promise.resolve();
  const url = `${getQoderChatBaseUrl(report.mode)}algo/api/v2/service/business/finish`;
  const now = Date.now();
  const encoded = encodeFinishPayload({
    event_time: now,
    event_type: "BUSINESS_FINISH",
    aid: "",
    rid: randomUUID(),
    oid: "",
    yid: "",
    uid: "",
    event_data: {
      session_id: report.sessionID,
      business: {
        product: "cli",
        version: getGatewayCosyVersion(),
        type: "agent",
        id: report.requestSetID,
        model_key: report.modelKey,
        begin_at: report.businessBeginAt,
        end_at: now,
        // The CLI's observed stage values are "start" (chat body) and
        // "abort" (finish of a killed run). "complete" is the inferred
        // counterpart for a stream that ran to its end.
        stage: report.stage,
        name: report.businessName
      }
    }
  });
  return postJSON(url, { ...finishHeaders(encoded, url, report), "Content-Type": "application/json" }, encoded);
}
function reportAttemptFinish(report) {
  if (isTelemetryDisabled()) return Promise.resolve();
  return Promise.all([reportAskFinish(report), reportBusinessFinish(report)]).then(
    () => void 0,
    () => void 0
  );
}

// src/protocol/thinking.ts
var THINKING_TAG_VARIANTS = [
  { open: "<thinking>", close: "</thinking>" },
  { open: "<think>", close: "</think>" },
  { open: "<reasoning>", close: "</reasoning>" },
  { open: "<thought>", close: "</thought>" }
];
var ALL_THINKING_TAGS = THINKING_TAG_VARIANTS.flatMap((variant) => [variant.open, variant.close]);
function getTrailingPossibleTagPrefixLength(text, tag) {
  const maxPrefixLength = Math.min(text.length, tag.length - 1);
  for (let len = maxPrefixLength; len > 0; len--) {
    if (text.endsWith(tag.slice(0, len))) return len;
  }
  return 0;
}
function getMaxTrailingPossibleTagPrefixLength(text, tags) {
  let maxLength = 0;
  for (const tag of tags) {
    maxLength = Math.max(maxLength, getTrailingPossibleTagPrefixLength(text, tag));
  }
  return maxLength;
}
function stripThinkingTags(text) {
  let out = text;
  for (const { open, close } of THINKING_TAG_VARIANTS) {
    if (open.length > 0 && out.includes(open)) out = out.split(open).join("");
    if (close.length > 0 && out.includes(close)) out = out.split(close).join("");
  }
  return out;
}
var DSML_TAG = /<\/?[\uFF5C|]{0,2}\s*DSML\s*[\uFF5C|]{0,2}[^>]*>|<\/?(?:invoke|invocation|parameter|function_call|function_calls)\b[^>]*>/g;
var DEGENERATE_DSML_TAIL = /(?:(?:<\/?(?:invoke|invocation|parameter|function_call|function_calls)\b[^>]*>)\s*|(?:<\/?[\uFF5C|]{0,2}\s*DSML\s*[\uFF5C|]{0,2}[^>]*>)\s*){2,}$/;
function stripDsmlResidue(text) {
  return text.replace(DSML_TAG, "").replace(/\n{3,}/g, "\n\n");
}
function isDegenerateDsmlTurn(message, rawReasoning) {
  if (message.stopReason === "toolUse") return false;
  const content = Array.isArray(message.content) ? message.content : [];
  if (content.some((block) => block.type === "text" && block.text.trim().length > 0)) return false;
  return DEGENERATE_DSML_TAIL.test(rawReasoning);
}
var ThinkingTagParser = class {
  constructor(output, stream) {
    this.output = output;
    this.stream = stream;
  }
  output;
  stream;
  textBuffer = "";
  inThinking = false;
  thinkingExtracted = false;
  thinkingBlockIndex = null;
  textBlockIndex = null;
  lastTextBlockIndex = null;
  activeEndTag = THINKING_TAG_VARIANTS[0].close;
  processChunk(chunk) {
    this.textBuffer += chunk;
    while (this.textBuffer.length > 0) {
      const prevLength = this.textBuffer.length;
      if (!this.inThinking && !this.thinkingExtracted) {
        this.processBeforeThinking();
        if (this.textBuffer.length === 0) break;
      }
      if (this.inThinking) {
        this.processInsideThinking();
        if (this.textBuffer.length === 0) break;
      }
      if (this.thinkingExtracted) {
        this.processAfterThinking();
        break;
      }
      if (this.textBuffer.length >= prevLength) break;
    }
  }
  finalize() {
    if (this.textBuffer.length === 0) return;
    if (this.inThinking && this.thinkingBlockIndex !== null) {
      const block = this.output.content[this.thinkingBlockIndex];
      block.thinking += this.textBuffer;
      this.stream.push({
        type: "thinking_delta",
        contentIndex: this.thinkingBlockIndex,
        delta: this.textBuffer,
        partial: this.output
      });
      this.stream.push({
        type: "thinking_end",
        contentIndex: this.thinkingBlockIndex,
        content: block.thinking,
        partial: this.output
      });
    } else {
      this.emitText(this.textBuffer);
    }
    this.textBuffer = "";
  }
  getTextBlockIndex() {
    return this.textBlockIndex ?? this.lastTextBlockIndex;
  }
  processBeforeThinking() {
    let bestOpenPos = -1;
    let bestOpenVariant = null;
    let bestClosePos = -1;
    let bestCloseVariant = null;
    for (const variant of THINKING_TAG_VARIANTS) {
      const openPos = this.textBuffer.indexOf(variant.open);
      if (openPos !== -1 && (bestOpenPos === -1 || openPos < bestOpenPos)) {
        bestOpenPos = openPos;
        bestOpenVariant = variant;
      }
      const closePos = this.textBuffer.indexOf(variant.close);
      if (closePos !== -1 && (bestClosePos === -1 || closePos < bestClosePos)) {
        bestClosePos = closePos;
        bestCloseVariant = variant;
      }
    }
    if (bestOpenVariant !== null && (bestCloseVariant === null || bestOpenPos < bestClosePos)) {
      if (bestOpenPos > 0) this.emitText(this.textBuffer.slice(0, bestOpenPos));
      this.textBuffer = this.textBuffer.slice(bestOpenPos + bestOpenVariant.open.length);
      this.activeEndTag = bestOpenVariant.close;
      this.inThinking = true;
      return;
    }
    if (bestCloseVariant !== null) {
      if (bestClosePos > 0) this.emitText(this.textBuffer.slice(0, bestClosePos));
      this.textBuffer = this.textBuffer.slice(bestClosePos + bestCloseVariant.close.length);
      if (this.textBuffer.startsWith("\n\n")) this.textBuffer = this.textBuffer.slice(2);
      else if (this.textBuffer.startsWith("\n")) this.textBuffer = this.textBuffer.slice(1);
      return;
    }
    const trailingPrefixLength = getMaxTrailingPossibleTagPrefixLength(this.textBuffer, ALL_THINKING_TAGS);
    const safeLen = this.textBuffer.length - trailingPrefixLength;
    if (safeLen > 0) {
      this.emitText(this.textBuffer.slice(0, safeLen));
      this.textBuffer = this.textBuffer.slice(safeLen);
    }
  }
  processInsideThinking() {
    const endPos = this.textBuffer.indexOf(this.activeEndTag);
    if (endPos !== -1) {
      if (endPos > 0) this.emitThinking(this.textBuffer.slice(0, endPos));
      if (this.thinkingBlockIndex !== null) {
        const block = this.output.content[this.thinkingBlockIndex];
        this.stream.push({
          type: "thinking_end",
          contentIndex: this.thinkingBlockIndex,
          content: block.thinking,
          partial: this.output
        });
      }
      this.textBuffer = this.textBuffer.slice(endPos + this.activeEndTag.length);
      this.inThinking = false;
      this.thinkingExtracted = true;
      this.lastTextBlockIndex = this.textBlockIndex;
      this.textBlockIndex = null;
      if (this.textBuffer.startsWith("\n\n")) this.textBuffer = this.textBuffer.slice(2);
      return;
    }
    const trailingPrefixLength = getTrailingPossibleTagPrefixLength(this.textBuffer, this.activeEndTag);
    const safeLen = this.textBuffer.length - trailingPrefixLength;
    if (safeLen > 0) {
      this.emitThinking(this.textBuffer.slice(0, safeLen));
      this.textBuffer = this.textBuffer.slice(safeLen);
    }
  }
  processAfterThinking() {
    this.emitText(this.textBuffer);
    this.textBuffer = "";
  }
  emitText(text) {
    if (!text) return;
    if (this.textBlockIndex === null) {
      this.textBlockIndex = this.output.content.length;
      this.output.content.push({ type: "text", text: "" });
      this.stream.push({ type: "text_start", contentIndex: this.textBlockIndex, partial: this.output });
    }
    const block = this.output.content[this.textBlockIndex];
    block.text += text;
    this.stream.push({ type: "text_delta", contentIndex: this.textBlockIndex, delta: text, partial: this.output });
  }
  emitThinking(thinking) {
    if (!thinking) return;
    if (this.thinkingBlockIndex === null) {
      if (this.textBlockIndex !== null) {
        this.thinkingBlockIndex = this.textBlockIndex;
        this.output.content.splice(this.thinkingBlockIndex, 0, { type: "thinking", thinking: "" });
        this.textBlockIndex = this.textBlockIndex + 1;
      } else {
        this.thinkingBlockIndex = this.output.content.length;
        this.output.content.push({ type: "thinking", thinking: "" });
      }
      this.stream.push({ type: "thinking_start", contentIndex: this.thinkingBlockIndex, partial: this.output });
    }
    const block = this.output.content[this.thinkingBlockIndex];
    block.thinking += thinking;
    this.stream.push({
      type: "thinking_delta",
      contentIndex: this.thinkingBlockIndex,
      delta: thinking,
      partial: this.output
    });
  }
};

// src/protocol/tool-call-id.ts
import { createHash as createHash3 } from "node:crypto";
var VALID_WIRE_ID = /^[a-zA-Z0-9_-]{1,64}$/;
var RESERVED_WIRE_ID = /^qtc_[0-9a-f]{60}$/;
function digestToolCallId(original) {
  return `qtc_${createHash3("sha256").update("qoder-tool-call-id:v1\0").update(original).digest("hex").slice(0, 60)}`;
}
function createQoderToolCallIdMapper(digest = digestToolCallId) {
  const byOriginal = /* @__PURE__ */ new Map();
  const byWire = /* @__PURE__ */ new Map();
  return (original) => {
    if (typeof original !== "string" || original.length === 0) {
      throw new Error("Qoder tool call ID must be a non-empty string");
    }
    const cached = byOriginal.get(original);
    if (cached !== void 0) return cached;
    const wireId = VALID_WIRE_ID.test(original) && !RESERVED_WIRE_ID.test(original) ? original : digest(original);
    const owner = byWire.get(wireId);
    if (owner !== void 0 && owner !== original) {
      throw new Error("Qoder tool call ID mapping collision");
    }
    byOriginal.set(original, wireId);
    byWire.set(wireId, original);
    return wireId;
  };
}

// src/protocol/transform.ts
function getContentText(msg) {
  if (typeof msg.content === "string") return msg.content;
  if (Array.isArray(msg.content)) {
    return msg.content.map((c) => {
      if (c.type === "text") return c.text;
      if (c.type === "thinking") return c.thinking;
      return "";
    }).join("");
  }
  return "";
}
function getContentImages(msg) {
  if (!Array.isArray(msg.content)) return [];
  return msg.content.filter((c) => c.type === "image");
}
function transformTools(tools) {
  return tools.map((t) => ({
    type: "function",
    function: {
      name: t.name,
      description: t.description,
      parameters: t.parameters
    }
  }));
}
function transformMessagesForQoder(messages) {
  const normalizedMessages = [];
  const mapToolCallId = createQoderToolCallIdMapper();
  const droppedToolCallIds = /* @__PURE__ */ new Set();
  for (let i = 0; i < messages.length; i++) {
    const msg = messages[i];
    if (msg.role === "assistant" && (msg.stopReason === "error" || msg.stopReason === "aborted")) {
      const am = msg;
      if (Array.isArray(am.content)) {
        for (const block of am.content) {
          if (block.type === "toolCall") {
            const id = block.id;
            if (id) droppedToolCallIds.add(id);
          }
        }
      }
      continue;
    }
    const role = msg.role;
    if (role === "user" || role === "developer") {
      let content = "";
      if (typeof msg.content === "string") {
        content = msg.content;
      } else if (Array.isArray(msg.content)) {
        const hasImage = msg.content.some((c) => c.type === "image");
        if (hasImage) {
          content = msg.content.map((c) => {
            if (c.type === "text") {
              return { type: "text", text: c.text };
            }
            if (c.type === "image") {
              const img = c;
              return {
                type: "image_url",
                image_url: {
                  url: `data:${img.mimeType};base64,${img.data}`
                }
              };
            }
            return null;
          }).filter((p) => p !== null);
        } else {
          content = getContentText(msg);
        }
      }
      normalizedMessages.push({
        role: "user",
        content
      });
    } else if (msg.role === "assistant") {
      const am = msg;
      let content = "";
      let reasoningContent = "";
      const toolCalls = [];
      if (Array.isArray(am.content)) {
        for (const block of am.content) {
          if (block.type === "text") {
            content += block.text;
          } else if (block.type === "thinking") {
            reasoningContent += stripDsmlResidue(block.thinking);
          } else if (block.type === "toolCall") {
            const tc = block;
            toolCalls.push({
              id: mapToolCallId(tc.id),
              type: "function",
              function: {
                name: tc.name,
                arguments: typeof tc.arguments === "string" ? tc.arguments : JSON.stringify(tc.arguments)
              }
            });
          }
        }
      } else {
        content = am.content || "";
      }
      const mapped = {
        role: "assistant",
        content: content || (toolCalls.length > 0 || reasoningContent ? " " : null)
      };
      if (reasoningContent) {
        mapped.reasoning_content = reasoningContent;
      }
      if (toolCalls.length > 0) {
        mapped.tool_calls = toolCalls;
      }
      normalizedMessages.push(mapped);
    } else if (msg.role === "toolResult") {
      const imageBlocks = [];
      let j = i;
      for (; j < messages.length; j++) {
        const trMsg = messages[j];
        if (trMsg.role !== "toolResult") break;
        const tr = trMsg;
        if (droppedToolCallIds.has(tr.toolCallId)) continue;
        normalizedMessages.push({
          role: "tool",
          tool_call_id: mapToolCallId(tr.toolCallId),
          content: getContentText(tr)
        });
        for (const img of getContentImages(tr)) {
          imageBlocks.push({
            type: "image_url",
            image_url: { url: `data:${img.mimeType};base64,${img.data}` }
          });
        }
      }
      i = j - 1;
      if (imageBlocks.length > 0) {
        normalizedMessages.push({
          role: "user",
          content: [
            {
              type: "text",
              text: `[${imageBlocks.length} image${imageBlocks.length === 1 ? "" : "s"} returned by the previous tool call]`
            },
            ...imageBlocks
          ]
        });
      }
    }
  }
  return normalizedMessages;
}

// src/protocol/stream.ts
var MODEL_BUSY_CODE = "10605";
var DEFAULT_MODEL_BUSY_RETRIES = 2;
var MAX_MODEL_BUSY_RETRIES = 10;
var MODEL_BUSY_MAX_WAIT_MS = 5e3;
var HTTP_RETRY_BASE_MS = 500;
var CHAT_IDLE_TIMEOUT_MS = 12e4;
var RECOVERY_REQUEST_TIMEOUT_MS = 15e3;
var ERROR_BODY_TIMEOUT_MS = 2e3;
var MAX_ERROR_BODY_BYTES = 16384;
var QODER_CLI_CHAT_HEADERS = {
  "Cosy-Scene": "assistant",
  "Cosy-Business-Product": "cli",
  "Cosy-Business-Type": "agent",
  "Login-Version": "v2"
};
var DAILY_CHAT_LIMIT_CODE = "110";
var DAILY_CHAT_LIMIT_DETAIL = `Qoder daily Chat limit reached (code ${DAILY_CHAT_LIMIT_CODE}). Try again after the daily reset.`;
var CREDIT_LIMIT_CODE = "112";
function creditLimitDetail(mode) {
  const pricingUrl = `${getQoderRegionConfig(mode).manageUrl}/pricing`;
  return `Qoder credit quota exceeded (code ${CREDIT_LIMIT_CODE}). Upgrade your plan at ${pricingUrl}.`;
}
var MAX_CHAT_ENDPOINT_SWITCHES = 3;
var QoderDailyChatLimitError = class extends Error {
  constructor(message, sawModelOutput = false) {
    super(message);
    this.sawModelOutput = sawModelOutput;
    this.name = "QoderDailyChatLimitError";
  }
  sawModelOutput;
};
var QoderModelBusyError = class extends Error {
  constructor(retryAfterMs, queue) {
    super("Qoder model is busy (10605 RESOURCE_LIMIT)");
    this.retryAfterMs = retryAfterMs;
    this.queue = queue;
  }
  retryAfterMs;
  queue;
};
var QoderHttpError2 = class extends Error {
  constructor(status, detail, retryAfterMs) {
    super(`Upstream status ${status}: ${detail}`);
    this.status = status;
    this.detail = detail;
    this.retryAfterMs = retryAfterMs;
  }
  status;
  detail;
  retryAfterMs;
  get retryable() {
    return this.status === 429 && this.detail === "rate limit" || this.detail === "server error";
  }
};
function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
function parseJsonObject(value, depth = 0) {
  if (depth > 4) return void 0;
  if (typeof value === "string") {
    try {
      return parseJsonObject(JSON.parse(value), depth + 1);
    } catch {
      return void 0;
    }
  }
  return isObject(value) ? value : void 0;
}
function parseRetryAfter(value) {
  const hint = value?.trim();
  if (!hint) return void 0;
  if (/^\d+$/.test(hint)) return Math.min(Number(hint) * 1e3, Number.MAX_SAFE_INTEGER);
  if (!/^(Sun|Mon|Tue|Wed|Thu|Fri|Sat)(?:[a-z]+,|,|\s)/i.test(hint)) return void 0;
  const date = Date.parse(hint);
  return Number.isFinite(date) ? Math.max(0, date - Date.now()) : void 0;
}
function responseDetail(status, body, mode) {
  const text = typeof body === "string" ? body : JSON.stringify(body) ?? "";
  if ((status === 401 || status === 403) && isLapsedAuthError(text)) return "Login expired (code 105)";
  if ((status === 403 || status === 429) && isCreditLimitRejection(text)) return creditLimitDetail(mode);
  if (/session blocked/i.test(text)) return "Session blocked";
  if (/context_length_exceeded|maximum context length|prompt (?:is )?too long|exceeds the context window/i.test(text)) {
    return "prompt is too long";
  }
  if ((status === 403 || status === 429) && /\b(?:insufficient_quota|quota exceeded|out of budget)\b/i.test(text) || status === 429 && /billing/i.test(text)) {
    return "Qoder quota exceeded. Check account Credits with omp usage or /qoder-usage.";
  }
  if (status === 429) return "rate limit";
  if (status >= 500) return "server error";
  return "request rejected";
}
function isDailyChatLimitRejection(body) {
  const root = parseJsonObject(body);
  if (!root) return false;
  const code = root.code;
  return code === DAILY_CHAT_LIMIT_CODE || code === Number(DAILY_CHAT_LIMIT_CODE);
}
function isCreditLimitRejection(body) {
  const root = parseJsonObject(body);
  if (!root) return false;
  const code = root.code;
  return code === CREDIT_LIMIT_CODE || code === Number(CREDIT_LIMIT_CODE);
}
function parseModelBusyRejection(body) {
  const outer = parseJsonObject(body);
  const busy = parseJsonObject(outer?.message);
  if (busy?.code !== MODEL_BUSY_CODE) return void 0;
  const queue = parseJsonObject(busy.message);
  if (!queue) return void 0;
  if (queue.serviceAvailable !== true) return void 0;
  const seconds = (value) => {
    if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return 0;
    const milliseconds = Math.round(value * 1e3);
    return Number.isSafeInteger(milliseconds) && milliseconds > 0 ? milliseconds : 0;
  };
  if (queue.isQueued === false) {
    return { kind: "ready", retryAfterMs: seconds(queue.retryAfterSeconds) };
  }
  if (queue.isQueued === true) {
    const waitMs = seconds(queue.waitTime) || seconds(queue.retryAfterSeconds);
    const queueCount = typeof queue.queueCount === "number" ? queue.queueCount : void 0;
    const queueType = typeof queue.queueType === "string" ? queue.queueType : void 0;
    return { kind: "queued", waitMs, queueCount, queueType };
  }
  return void 0;
}
function formatQueuedBusyError(snapshot) {
  const waitSeconds = Math.round(snapshot.waitMs / 1e3);
  const ahead = snapshot.queueCount !== void 0 ? `, ${snapshot.queueCount} ahead` : "";
  const tier = snapshot.queueType && /^p\d{1,2}$/.test(snapshot.queueType) ? ` (${snapshot.queueType})` : "";
  return new Error(
    `Qoder model is busy: request queued (10605 CALL_COUNT_LIMIT${tier}${ahead}, ~${waitSeconds}s wait, rate limit, retry-after-ms=${snapshot.waitMs})`
  );
}
function refreshToolIndexes(output, toolCalls) {
  const lastToolState = toolCalls.lastToolState;
  if (!lastToolState || output.content[lastToolState.contentIndex] === lastToolState.block) return;
  for (let index = 0; index < output.content.length; index++) {
    const block = output.content[index];
    if (block.type !== "toolCall") continue;
    const state = toolCalls.statesByBlock.get(block);
    if (state) state.contentIndex = index;
  }
}
function retireCompleteCandidates(toolCalls, candidates) {
  for (const state of candidates.complete) {
    parseToolArguments(state);
    candidates.states.delete(state);
    state.candidates.delete(candidates);
    if (state.candidates.size === 0 && !state.unindexed) toolCalls.unscopedCandidates.delete(state);
  }
  candidates.complete.clear();
  candidates.unique = candidates.states.size === 1 ? candidates.states.values().next().value : void 0;
}
var TOOL_ARGUMENT_STRUCTURE = /["\\{}[\]]/g;
var NON_JSON_WHITESPACE = /[^ \t\r\n]/;
var UnusableToolCallError = class extends Error {
};
function invalidToolArguments(state) {
  return new UnusableToolCallError(`Invalid or incomplete tool-call JSON (characters=${state.argumentLength})`);
}
function lostToolArgumentStream() {
  return new Error("Qoder server error: tool-call argument stream was cut off (unparseable upstream payload)");
}
function appendToolArguments(state, fragment) {
  state.argumentChunks.push(fragment);
  state.argumentLength += fragment.length;
  if (state.complete) {
    if (NON_JSON_WHITESPACE.test(fragment)) throw invalidToolArguments(state);
    return;
  }
  let start = 0;
  if (state.objectRoot === void 0) {
    start = fragment.search(NON_JSON_WHITESPACE);
    if (start === -1) return;
    state.objectRoot = fragment[start] === "{";
  }
  if (!state.objectRoot) return;
  if (state.escaped) {
    start = 1;
    state.escaped = false;
  }
  TOOL_ARGUMENT_STRUCTURE.lastIndex = start;
  while (true) {
    const match = TOOL_ARGUMENT_STRUCTURE.exec(fragment);
    if (!match) break;
    const character = match[0];
    if (state.inString) {
      if (character === "\\") {
        if (TOOL_ARGUMENT_STRUCTURE.lastIndex === fragment.length) state.escaped = true;
        else TOOL_ARGUMENT_STRUCTURE.lastIndex++;
      } else if (character === '"') {
        state.inString = false;
      }
    } else if (character === '"') {
      state.inString = true;
    } else if (character === "{" || character === "[") {
      state.depth++;
    } else if (character === "}" || character === "]") {
      state.depth--;
      if (state.depth === 0) {
        state.complete = true;
        if (NON_JSON_WHITESPACE.test(fragment.slice(TOOL_ARGUMENT_STRUCTURE.lastIndex))) {
          throw invalidToolArguments(state);
        }
        return;
      }
    }
  }
}
function parseToolArguments(state) {
  if (state.parsedArguments) return state.parsedArguments;
  let args = {};
  if (state.argumentLength > 0) {
    try {
      args = JSON.parse(state.argumentChunks.join(""));
    } catch {
      throw invalidToolArguments(state);
    }
  }
  if (args === null || typeof args !== "object" || Array.isArray(args)) {
    throw new UnusableToolCallError(`Non-object tool-call arguments (characters=${state.argumentLength})`);
  }
  state.parsedArguments = args;
  return state.parsedArguments;
}
function stableHash(prefix, ...inputs) {
  const hash = crypto3.createHash("sha256");
  hash.update(prefix);
  for (const input of inputs) {
    hash.update("\0");
    hash.update(input);
  }
  return hash.digest("hex").slice(0, 16);
}
function contentToText(content) {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content.map((part) => {
      if (typeof part === "string") return part;
      if (part && typeof part === "object" && "text" in part) return part.text;
      return "";
    }).join("\n");
  }
  return "";
}
function resolveRequestContext(piAi, context) {
  const {
    collapseSystemMessages,
    getCurrentTools,
    getInitialSystemMessage,
    getSystemMessageText,
    withoutInitialSystemMessage
  } = piAi;
  const hasTranscript = typeof collapseSystemMessages === "function" && typeof getCurrentTools === "function" && typeof getInitialSystemMessage === "function" && typeof getSystemMessageText === "function" && typeof withoutInitialSystemMessage === "function";
  if (!hasTranscript) {
    return {
      messages: context.messages,
      systemText: contentToText(context.systemPrompt || ""),
      tools: context.tools ?? []
    };
  }
  const collapsed = collapseSystemMessages(context);
  const transcriptMessages = collapsed.messages;
  const initialSystem = getInitialSystemMessage(transcriptMessages);
  if (!initialSystem) {
    return {
      messages: context.messages,
      systemText: contentToText(context.systemPrompt || ""),
      tools: context.tools ?? []
    };
  }
  const tools = getCurrentTools(transcriptMessages);
  const systemText = contentToText(getSystemMessageText?.(initialSystem) ?? context.systemPrompt ?? "");
  const messages = withoutInitialSystemMessage(transcriptMessages);
  return { messages, systemText, tools };
}
function streamQoder(model, context, options, credentials, overrides) {
  const StreamCtor = PiAi.AssistantMessageEventStream;
  const stream = new StreamCtor();
  if (overrides?.stableEvents) {
    const push = stream.push.bind(stream);
    stream.push = (event) => {
      if ("contentIndex" in event) Object.assign(event, { qoderBlock: event.partial.content[event.contentIndex] });
      push(event);
    };
  }
  const output = {
    role: "assistant",
    content: [],
    api: model.api,
    provider: model.provider,
    model: model.id,
    usage: {
      input: 0,
      output: 0,
      cacheRead: 0,
      cacheWrite: 0,
      totalTokens: 0,
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 }
    },
    stopReason: "stop",
    timestamp: Date.now()
  };
  let droppedPayloads = 0;
  (async () => {
    try {
      const providerMode = model.provider === "qoder-cn" ? "cn" : "global";
      const region = getQoderRegionConfig(providerMode);
      const initialToken = options?.apiKey;
      if (!initialToken) {
        throw new Error(
          providerMode === "cn" ? "Qoder CN credentials not set. Run /login qoder-cn or set QODERCN_PERSONAL_ACCESS_TOKEN." : "Qoder credentials not set. Run /login qoder or set QODER_PERSONAL_ACCESS_TOKEN."
        );
      }
      let accessToken = initialToken;
      const caller = options?.signal;
      const requestedTimeout = options?.timeoutMs;
      const timeoutMs = typeof requestedTimeout === "number" && Number.isFinite(requestedTimeout) && requestedTimeout >= 1 ? Math.min(requestedTimeout, 2147483647) : CHAT_IDLE_TIMEOUT_MS;
      const recoveryTimeoutMs = Math.min(timeoutMs, RECOVERY_REQUEST_TIMEOUT_MS);
      const ident = credentials ?? await withRequestTimeout(caller, recoveryTimeoutMs, (signal, arm) => {
        arm("Qoder identity lookup");
        return resolveQoderIdentity(accessToken, model.provider, providerMode, signal);
      });
      const userID = ident.userID || "qoder-user";
      const name = ident.name || region.userNameFallback;
      const email = ident.email || region.userEmailFallback;
      const machineID = ident.machineID || getMachineId();
      const modelConfig = overrides?.modelConfig ?? (model.provider === ENTERPRISE_PROVIDER_ID ? getCachedEnterpriseModelConfig(model.id, providerMode) : getCachedModelConfig(model.id, providerMode));
      if (!modelConfig?.key) {
        throw new Error(`Unknown Qoder model id: ${model.id}`);
      }
      const qoderModel = modelConfig.key;
      const isReasoning = !!modelConfig.is_reasoning;
      const resolved = resolveRequestContext(PiAi, context);
      const normalizedMessages = transformMessagesForQoder(resolved.messages);
      const systemText = resolved.systemText;
      let lastUserText = "";
      for (let i = normalizedMessages.length - 1; i >= 0; i--) {
        if (normalizedMessages[i].role === "user") {
          const content = normalizedMessages[i].content;
          lastUserText = typeof content === "string" ? content : Array.isArray(content) ? content.map((c) => "text" in c ? c.text : "").join("") : "";
          break;
        }
      }
      const stablePart = stableHash("qoder-session", userID, qoderModel);
      const sessionID = options?.sessionId ? `${stablePart}-${options.sessionId}` : `${stablePart}-${crypto3.randomUUID()}`;
      const turnStartedAtMs = Date.now();
      if (!credentials)
        void reportSessionStart({
          mode: providerMode,
          sessionID,
          startedAtMs: turnStartedAtMs,
          accessToken
        });
      let maxTokens = MAX_OUTPUT_TOKENS;
      if (options?.maxTokens && options.maxTokens < maxTokens) {
        maxTokens = options.maxTokens;
      }
      const toolsRaw = resolved.tools.length > 0 ? transformTools(resolved.tools) : void 0;
      const recordID = crypto3.randomUUID();
      const requestedLevel = options?.reasoning;
      const extOptions = options;
      const explicitlyOff = extOptions?.disableReasoning === true || extOptions?.forceReasoningOff === true || requestedLevel === false || requestedLevel === "off";
      const clamped = !explicitlyOff && requestedLevel ? clampThinkingLevel(model, requestedLevel) : void 0;
      const reasoningLevel = clamped === "off" ? void 0 : clamped;
      const parameters = {
        max_tokens: maxTokens,
        // The official CLI reports its context window here (200000 for
        // Qwen3.8-Flash, its default context). We report the window this
        // client actually uses — the largest the catalog advertises — so a
        // long prompt is not silently capped at the CLI's default.
        context_length: contextWindowFromCatalog(modelConfig)
      };
      if (reasoningLevel) {
        parameters.enable_thinking = true;
        const mapped = model.thinkingLevelMap?.[reasoningLevel];
        const effort = mapped && mapped !== "enabled" && mapped !== "disabled" ? mapped : reasoningLevel;
        if (modelConfig?.thinking_config?.enabled?.efforts && typeof effort === "string") {
          parameters.reasoning_effort = effort;
        }
      } else {
        parameters.enable_thinking = false;
        const tc = modelConfig?.thinking_config;
        const lacksDisabledBranch = tc?.enabled?.efforts && !tc.disabled || model.thinkingLevelMap?.off === null;
        if (!lacksDisabledBranch) {
          parameters.reasoning_effort = "none";
        }
      }
      const reqBody = {
        request_id: crypto3.randomUUID(),
        request_set_id: recordID,
        chat_record_id: recordID,
        session_id: sessionID,
        stream: true,
        chat_task: "FREE_INPUT",
        is_reply: true,
        is_retry: false,
        source: 1,
        version: "3",
        session_type: "qodercli",
        agent_id: "agent_common",
        task_id: "common",
        code_language: "",
        chat_prompt: "",
        image_urls: null,
        aliyun_user_type: "",
        // Qoder's server ignores the top-level `system` field (verified: the
        // model never sees it). Inject the system prompt as a leading
        // role:system message instead, which the server does honor.
        system: "",
        messages: systemText ? [{ role: "system", content: systemText }, ...normalizedMessages] : normalizedMessages,
        tools: toolsRaw || [],
        parameters,
        chat_context: {
          chatPrompt: "",
          imageUrls: null,
          extra: {
            context: [],
            modelConfig: {
              key: qoderModel,
              is_reasoning: reasoningLevel ? isReasoning : false
            },
            originalContent: lastUserText
          },
          features: [],
          text: lastUserText
        },
        model_config: reasoningLevel ? modelConfig : { ...modelConfig, is_reasoning: false },
        business: {
          product: "cli",
          // The official CLI reports its own version here (1.1.104 in the
          // capture); the bundled "1.0.0" was never a real CLI version.
          version: getGatewayCosyVersion(),
          type: "agent",
          stage: "start",
          // The CLI reuses the request_set_id as the business id.
          id: recordID,
          model_key: qoderModel,
          name: lastUserText.substring(0, 30),
          begin_at: Date.now()
        }
      };
      const endpointCredentials = { userID, authToken: accessToken, name, email, machineID };
      let chatBase = getAccountChatBaseUrl(providerMode, endpointCredentials);
      let chatURL = getQoderChatURL(providerMode, chatBase);
      const businessBlock = reqBody.business;
      const businessBeginAt = businessBlock.begin_at;
      const businessName = businessBlock.name;
      const attemptedChatBases = /* @__PURE__ */ new Set();
      let switchedChatEndpoint = false;
      let attemptSucceeded = false;
      let chatEndpointSwitches = 0;
      const modelSource = modelConfig.source || "system";
      const requestedRetries = options?.maxRetries;
      const modelBusyRetries = Math.min(
        Math.max(
          0,
          typeof requestedRetries === "number" && Number.isFinite(requestedRetries) ? Math.floor(requestedRetries) : DEFAULT_MODEL_BUSY_RETRIES
        ),
        MAX_MODEL_BUSY_RETRIES
      );
      const requestedMaxWaitMs = options?.maxRetryDelayMs;
      const modelBusyMaxWaitMs = typeof requestedMaxWaitMs === "number" && Number.isFinite(requestedMaxWaitMs) && requestedMaxWaitMs > 0 ? Math.min(MODEL_BUSY_MAX_WAIT_MS, requestedMaxWaitMs) : MODEL_BUSY_MAX_WAIT_MS;
      let encodedBytes = qoderEncodeBody(Buffer.from(JSON.stringify(reqBody)));
      const signRequest = () => buildAuthHeaders(encodedBytes, chatURL, {
        userID,
        authToken: accessToken,
        name,
        email,
        machineID,
        // The organization pair goes only on enterprise requests: the
        // personal providers keep sending the empty pair, as before.
        // The identity carries it when the account belongs to an
        // organization (read from user info at login); a session without
        // it sends the empty pair, i.e. today's behaviour.
        ...model.provider === ENTERPRISE_PROVIDER_ID ? {
          organizationId: ident.organizationId,
          organizationName: ident.organizationName
        } : {}
      });
      let headers = signRequest();
      const prepareRetry = () => {
        const nextId = crypto3.randomUUID();
        reqBody.request_id = nextId;
        reqBody.chat_record_id = nextId;
        encodedBytes = qoderEncodeBody(Buffer.from(JSON.stringify(reqBody)));
        headers = signRequest();
      };
      const thinkingEnabled = options?.reasoning !== false && options?.reasoning !== "off";
      stream.push({ type: "start", partial: output });
      let relogged = false;
      let queueWaitSpentMs = 0;
      let attemptPosted = false;
      let sawModelOutput = false;
      const runAttempt = async (signal, armTimeout) => {
        output.stopReason = "stop";
        output.errorMessage = void 0;
        output.responseId = void 0;
        output.responseModel = void 0;
        output.usage = {
          input: 0,
          output: 0,
          cacheRead: 0,
          cacheWrite: 0,
          totalTokens: 0,
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 }
        };
        sawModelOutput = false;
        droppedPayloads = 0;
        armTimeout("response headers");
        const response = await fetchWithSignal(
          chatURL,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Accept: "text/event-stream",
              "Cache-Control": "no-cache",
              "Accept-Encoding": "identity",
              "X-Model-Key": qoderModel,
              "X-Model-Source": modelSource,
              ...QODER_CLI_CHAT_HEADERS,
              ...headers
            },
            body: encodedBytes
          },
          signal
        ).catch(() => {
          signal.throwIfAborted();
          throw new Error("Qoder network error while opening the chat response");
        });
        attemptPosted = true;
        armTimeout();
        if (!response.ok) {
          const hint = parseRetryAfter(response.headers.get("retry-after"));
          let errText = "";
          if (response.status >= 400 && response.status < 500) {
            errText = await withRequestTimeout(
              signal,
              Math.min(timeoutMs, ERROR_BODY_TIMEOUT_MS),
              (bodySignal, arm) => {
                arm("error response body");
                return readResponseText(response.body, bodySignal, MAX_ERROR_BODY_BYTES);
              }
            ).catch(() => {
              signal.throwIfAborted();
              return "";
            });
          } else {
            void response.body?.cancel().catch(() => {
            });
          }
          if (isDailyChatLimitRejection(errText)) {
            throw new QoderDailyChatLimitError(`Upstream status ${response.status}: ${DAILY_CHAT_LIMIT_DETAIL}`);
          }
          throw new QoderHttpError2(response.status, responseDetail(response.status, errText, providerMode), hint);
        }
        const reader = response.body ? openResponseReader(response.body, signal, () => armTimeout("response body")) : void 0;
        if (!reader) throw new Error("No response body");
        const decoder = new SseLineDecoder();
        let errorEvent = false;
        let contentBlockIndex = -1;
        let thinkingBlockIndex = -1;
        let rawReasoningTail = "";
        let toolCalls;
        const thinkingParser = thinkingEnabled ? new ThinkingTagParser(output, stream) : null;
        let sawDone = false;
        let sawFinish = false;
        try {
          while (!sawDone) {
            const { done, value } = await reader.read().catch(() => {
              options?.signal?.throwIfAborted();
              throw new Error("Qoder server error: connection lost while reading the response body");
            });
            for (const rawLine of decoder.push(value)) {
              const line = rawLine.trim();
              if (!line.startsWith("data:")) {
                if (line === "") errorEvent = false;
                else if (line.startsWith("event:")) errorEvent = line.slice(6).trim() === "error";
                continue;
              }
              const dataStr = line.substring(5).trim();
              if (!errorEvent && dataStr === "[DONE]") {
                sawDone = true;
                break;
              }
              let parsePhase = "envelope";
              try {
                const envelope = JSON.parse(dataStr) ?? {};
                if (envelope.statusCodeValue && envelope.statusCodeValue !== 200) {
                  const statusValue = envelope.statusCodeValue;
                  const status = typeof statusValue === "string" && /^\d{3}$/.test(statusValue) ? Number(statusValue) : statusValue;
                  if (typeof status !== "number" || !Number.isInteger(status) || status < 100 || status > 599) {
                    throw new Error("Qoder upstream error event: invalid status");
                  }
                  if (status >= 300 || status < 200) {
                    const busy = parseModelBusyRejection(envelope.body);
                    if (busy) {
                      throw new QoderModelBusyError(
                        busy.kind === "ready" ? busy.retryAfterMs : 0,
                        busy.kind === "queued" ? busy : void 0
                      );
                    }
                    if (isDailyChatLimitRejection(envelope.body)) {
                      throw new QoderDailyChatLimitError(
                        `Upstream status ${status}: ${DAILY_CHAT_LIMIT_DETAIL}`,
                        sawModelOutput
                      );
                    }
                    const entries = isObject(envelope.headers) ? Object.entries(envelope.headers) : [];
                    const field = entries.find(([key]) => key.toLowerCase() === "retry-after")?.[1];
                    const value2 = Array.isArray(field) ? field[0] : field;
                    const hint = parseRetryAfter(
                      typeof value2 === "string" ? value2 : response.headers?.get("retry-after")
                    );
                    throw new QoderHttpError2(status, responseDetail(status, envelope.body, providerMode), hint);
                  }
                }
                if (errorEvent || envelope.error || envelope.type === "error") {
                  throw new Error("Qoder upstream error event");
                }
                const innerStr = envelope.body;
                if (innerStr === "[DONE]") {
                  sawDone = true;
                  break;
                }
                if (!innerStr) continue;
                parsePhase = "payload";
                const inner = JSON.parse(innerStr);
                if (inner?.error || inner?.type === "error") throw new Error("Qoder upstream error event");
                if (!inner || typeof inner !== "object" || Array.isArray(inner)) {
                  droppedPayloads++;
                  continue;
                }
                if (inner.id) output.responseId = inner.id;
                if (inner.model) output.responseModel = inner.model;
                if (inner.usage) {
                  applyQoderCredits(output.usage, inner.usage, model.provider === "qoder-cn" ? "qoder-cn" : "qoder");
                  const u = inner.usage;
                  const promptTokens = u.prompt_tokens ?? 0;
                  const cacheReadTokens = u.prompt_tokens_details?.cached_tokens ?? 0;
                  const cacheWriteTokens = u.prompt_tokens_details?.cache_write_tokens ?? 0;
                  output.usage.input = Math.max(0, promptTokens - cacheReadTokens - cacheWriteTokens);
                  output.usage.output = u.completion_tokens ?? 0;
                  output.usage.totalTokens = u.total_tokens ?? 0;
                  output.usage.cacheRead = cacheReadTokens;
                  output.usage.cacheWrite = cacheWriteTokens;
                }
                if (inner.choices != null && !Array.isArray(inner.choices)) {
                  droppedPayloads++;
                  continue;
                }
                if (inner.choices?.length > 0) {
                  const choice = inner.choices[0];
                  if (!choice || typeof choice !== "object" || Array.isArray(choice)) {
                    droppedPayloads++;
                    continue;
                  }
                  const delta = choice.delta;
                  if (delta) {
                    if (delta.reasoning_content || delta.content || Array.isArray(delta.tool_calls) && delta.tool_calls.length > 0) {
                      sawModelOutput = true;
                    }
                    if (delta.reasoning_content) {
                      rawReasoningTail = (rawReasoningTail + delta.reasoning_content).slice(-512);
                      const reasoningChunk = stripDsmlResidue(stripThinkingTags(delta.reasoning_content));
                      if (reasoningChunk) {
                        if (thinkingBlockIndex === -1) {
                          thinkingBlockIndex = output.content.length;
                          output.content.push({ type: "thinking", thinking: "" });
                          stream.push({ type: "thinking_start", contentIndex: thinkingBlockIndex, partial: output });
                        }
                        const block = output.content[thinkingBlockIndex];
                        block.thinking += reasoningChunk;
                        stream.push({
                          type: "thinking_delta",
                          contentIndex: thinkingBlockIndex,
                          delta: reasoningChunk,
                          partial: output
                        });
                      }
                    }
                    if (delta.content) {
                      if (thinkingBlockIndex !== -1) {
                        const block = output.content[thinkingBlockIndex];
                        stream.push({
                          type: "thinking_end",
                          contentIndex: thinkingBlockIndex,
                          content: block.thinking,
                          partial: output
                        });
                        thinkingBlockIndex = -1;
                      }
                      if (thinkingParser) {
                        thinkingParser.processChunk(delta.content);
                        if (toolCalls?.lastToolState) refreshToolIndexes(output, toolCalls);
                      } else {
                        if (contentBlockIndex === -1) {
                          contentBlockIndex = output.content.length;
                          output.content.push({ type: "text", text: "" });
                          stream.push({ type: "text_start", contentIndex: contentBlockIndex, partial: output });
                        }
                        const block = output.content[contentBlockIndex];
                        block.text += delta.content;
                        stream.push({
                          type: "text_delta",
                          contentIndex: contentBlockIndex,
                          delta: delta.content,
                          partial: output
                        });
                      }
                    }
                    if (delta.tool_calls != null && !Array.isArray(delta.tool_calls)) {
                      throw new UnusableToolCallError("Invalid tool-call list");
                    }
                    if (Array.isArray(delta.tool_calls)) {
                      for (const tc of delta.tool_calls) {
                        if (!tc || typeof tc !== "object" || Array.isArray(tc) || tc.index != null && (!Number.isSafeInteger(tc.index) || tc.index < 0) || tc.function != null && (typeof tc.function !== "object" || Array.isArray(tc.function))) {
                          throw new UnusableToolCallError("Invalid tool-call entry");
                        }
                        const id = tc.id ?? "";
                        const name2 = tc.function?.name ?? "";
                        const argDelta = tc.function?.arguments ?? "";
                        if (typeof id !== "string" || typeof name2 !== "string") {
                          throw new Error("Tool-call identity conflict: invalid metadata");
                        }
                        if (typeof argDelta !== "string") throw new Error("Invalid tool-call argument fragment");
                        if (!id && !name2 && !argDelta) continue;
                        toolCalls ??= {
                          states: [],
                          byId: /* @__PURE__ */ new Map(),
                          byIndex: /* @__PURE__ */ new Map(),
                          unscopedCandidates: /* @__PURE__ */ new Set(),
                          statesByBlock: /* @__PURE__ */ new Map()
                        };
                        const index = typeof tc.index === "number" ? tc.index : void 0;
                        let candidates;
                        if (index !== void 0) {
                          candidates = toolCalls.byIndex.get(index);
                          if (!candidates) {
                            candidates = { states: /* @__PURE__ */ new Set(), complete: /* @__PURE__ */ new Set(), unique: void 0 };
                            toolCalls.byIndex.set(index, candidates);
                          }
                        }
                        let state = id ? toolCalls.byId.get(id) : void 0;
                        let associated = !!state && !!candidates && candidates.states.has(state);
                        if (id && candidates && !associated && candidates.complete.size > 0) {
                          retireCompleteCandidates(toolCalls, candidates);
                        }
                        const available = candidates?.states ?? toolCalls.unscopedCandidates;
                        if (!state) {
                          const only = available.size === 1 ? candidates ? candidates.unique : available.values().next().value : void 0;
                          if (!id && available.size > 1) {
                            throw new Error(`Ambiguous tool-call continuation (candidates=${available.size})`);
                          }
                          if (only && (!id || !only.id)) {
                            state = only;
                            associated = candidates !== void 0;
                          } else {
                            state = {
                              argumentChunks: [],
                              argumentLength: 0,
                              depth: 0,
                              inString: false,
                              escaped: false,
                              complete: false,
                              id: "",
                              name: "",
                              contentIndex: -1,
                              candidates: /* @__PURE__ */ new Set(),
                              unindexed: index === void 0
                            };
                            toolCalls.states.push(state);
                          }
                        }
                        if (name2 && state.name && name2 !== state.name) {
                          throw new Error("Tool-call identity conflict: inconsistent name");
                        }
                        const newlyIdentified = !!id && !state.id;
                        const newlyNamed = !!name2 && !state.name;
                        if (newlyIdentified) {
                          state.id = id;
                          toolCalls.byId.set(id, state);
                        }
                        if (newlyNamed) state.name = name2;
                        if (!associated) {
                          toolCalls.unscopedCandidates.add(state);
                          if (candidates) {
                            state.unindexed = false;
                            state.candidates.add(candidates);
                            candidates.states.add(state);
                            candidates.unique = candidates.states.size === 1 ? state : void 0;
                            if (state.complete && state.id) candidates.complete.add(state);
                          }
                        }
                        const wasComplete = state.complete;
                        if (argDelta) appendToolArguments(state, argDelta);
                        if (state.complete && state.id && (!wasComplete || newlyIdentified)) {
                          for (const scope of state.candidates) scope.complete.add(state);
                        }
                        if (!state.block && (state.id || state.name)) {
                          state.block = { type: "toolCall", id: state.id, name: state.name, arguments: {} };
                          state.contentIndex = output.content.length;
                          output.content.push(state.block);
                          toolCalls.statesByBlock.set(state.block, state);
                          toolCalls.lastToolState = state;
                          stream.push({ type: "toolcall_start", contentIndex: state.contentIndex, partial: output });
                          for (const fragment of state.argumentChunks) {
                            stream.push({
                              type: "toolcall_delta",
                              contentIndex: state.contentIndex,
                              delta: fragment,
                              partial: output
                            });
                          }
                        } else if (state.block) {
                          if (newlyIdentified) state.block.id = state.id;
                          if (newlyNamed) state.block.name = state.name;
                          if (argDelta) {
                            stream.push({
                              type: "toolcall_delta",
                              contentIndex: state.contentIndex,
                              delta: argDelta,
                              partial: output
                            });
                          }
                        }
                      }
                    }
                  }
                  const finishReason = choice.finish_reason;
                  if (finishReason != null && finishReason !== "") {
                    sawFinish = true;
                    switch (finishReason) {
                      case "stop":
                      case "length":
                        output.stopReason = finishReason;
                        break;
                      case "tool_calls":
                      case "function_call":
                      case "toolUse":
                        output.stopReason = "toolUse";
                        break;
                      case "content_filter":
                        throw new Error("Qoder response rejected by content filter");
                      default:
                        throw new Error("Qoder server error: unexpected finish reason");
                    }
                  }
                }
              } catch (e) {
                if (e instanceof SyntaxError) {
                  if (errorEvent) throw new Error("Qoder upstream error event");
                  if (parsePhase === "payload" || dataStr.startsWith("{")) droppedPayloads += 1;
                  if (process.env.QODER_DEBUG) {
                    console.error("[pi-provider-qoder] skipping malformed SSE line");
                  }
                  continue;
                }
                throw e;
              }
            }
            if (done) break;
          }
        } finally {
          reader.close();
          armTimeout();
          signal.throwIfAborted();
        }
        options?.signal?.throwIfAborted();
        if (!sawDone && !sawFinish) {
          throw new Error("Qoder server error: stream ended without a finish marker");
        }
        if (thinkingParser) {
          thinkingParser.finalize();
          if (toolCalls?.lastToolState) refreshToolIndexes(output, toolCalls);
        }
        if (thinkingBlockIndex !== -1) {
          const block = output.content[thinkingBlockIndex];
          stream.push({
            type: "thinking_end",
            contentIndex: thinkingBlockIndex,
            content: block.thinking,
            partial: output
          });
        }
        if (toolCalls) {
          for (const state of toolCalls.states) {
            if (!state.id || !state.name) {
              throw new UnusableToolCallError(`Unresolved tool-call identity (characters=${state.argumentLength})`);
            }
            parseToolArguments(state);
          }
          if (toolCalls.statesByBlock.size > 0 && output.stopReason !== "length") {
            output.stopReason = "toolUse";
          }
        }
        if (droppedPayloads > 0) {
          throw new Error("Qoder server error: unparseable upstream payload");
        }
        if (output.stopReason === "toolUse" && !toolCalls?.statesByBlock.size) {
          throw new Error("Qoder server error: tool-call finish without a tool call");
        }
        if (isDegenerateDsmlTurn(output, rawReasoningTail)) {
          output.stopReason = "error";
          output.errorMessage = "Qoder server error: degenerate model output (unparseable DSML tool-call markup, no tool call executed)";
          stream.push({ type: "error", reason: "error", error: output });
          stream.end();
          return;
        }
        if (output.content.length === 0 && output.stopReason !== "length") {
          throw new Error("Qoder server error: empty model response");
        }
        if (toolCalls) {
          for (const [block, state] of toolCalls.statesByBlock) {
            block.arguments = parseToolArguments(state);
            stream.push({ type: "toolcall_end", contentIndex: state.contentIndex, toolCall: block, partial: output });
          }
        }
        attemptSucceeded = true;
        stream.push({
          type: "done",
          reason: output.stopReason,
          message: output
        });
        stream.end();
      };
      for (let attempt = 0; ; attempt++) {
        const attemptStartedAt = Date.now();
        attemptPosted = false;
        const finishReport = (stage) => {
          if (!attemptPosted || credentials) return;
          const chatToken = accessToken;
          if (!chatToken) return;
          void reportAttemptFinish({
            mode: providerMode,
            modelKey: qoderModel,
            requestSetID: recordID,
            sessionID,
            userID,
            accessToken: chatToken,
            name,
            email,
            machineID,
            businessBeginAt,
            businessName,
            stage,
            timeConsumedMs: Date.now() - attemptStartedAt
          });
        };
        try {
          await withRequestTimeout(caller, timeoutMs, runAttempt);
          finishReport(options?.signal?.aborted ? "abort" : "complete");
          if (switchedChatEndpoint && attemptSucceeded) {
            rememberChatBaseUrl(providerMode, endpointCredentials, chatBase);
          }
          return;
        } catch (e) {
          finishReport(options?.signal?.aborted ? "abort" : "error");
          caller?.throwIfAborted();
          if (!credentials && !relogged && !sawModelOutput && e instanceof QoderHttpError2 && isLapsedAuthError(e)) {
            const stored = getCachedCredentials("", model.provider);
            if (stored?.access) {
              try {
                const renewed = await withRequestTimeout(caller, recoveryTimeoutMs, (signal, arm) => {
                  arm("credential renewal");
                  return waitWithSignal(refreshSession(stored, providerMode), signal);
                });
                caller?.throwIfAborted();
                if (renewed.access && renewed.access !== accessToken) {
                  accessToken = renewed.access;
                  saveCredentialsToAuthFile(model.provider, renewed);
                  relogged = true;
                  prepareRetry();
                  continue;
                }
              } catch {
                caller?.throwIfAborted();
              }
            }
          }
          if (e instanceof QoderDailyChatLimitError) {
            options?.signal?.throwIfAborted();
            if (!e.sawModelOutput && chatEndpointSwitches < MAX_CHAT_ENDPOINT_SWITCHES) {
              const nextBase = await withRequestTimeout(caller, recoveryTimeoutMs, (signal, arm) => {
                arm("chat endpoint discovery");
                return rotateChatEndpoint(
                  providerMode,
                  { userID, authToken: accessToken, name, email, machineID },
                  attemptedChatBases,
                  chatBase,
                  signal
                );
              }).catch(() => {
                caller?.throwIfAborted();
                return void 0;
              });
              if (nextBase) {
                chatEndpointSwitches++;
                switchedChatEndpoint = true;
                chatBase = nextBase;
                chatURL = getQoderChatURL(providerMode, chatBase);
                headers = signRequest();
                continue;
              }
            }
            throw e;
          }
          if (overrides?.structuredErrors && e instanceof QoderHttpError2)
            throw new QoderHttpError(e.message, e.status);
          if (e instanceof QoderHttpError2 && e.retryable) {
            const hint = e.retryAfterMs;
            if (sawModelOutput || attempt >= modelBusyRetries || hint !== void 0 && hint > modelBusyMaxWaitMs) {
              const delay = hint === void 0 ? "" : `, retry-after-ms=${hint}`;
              const partial = sawModelOutput ? ", after partial output" : "";
              throw new Error(`${e.message} (attempts=${attempt + 1}${delay}${partial})`);
            }
            await sleepWithAbort(hint ?? Math.min(HTTP_RETRY_BASE_MS * 2 ** attempt, modelBusyMaxWaitMs), caller);
            caller?.throwIfAborted();
            prepareRetry();
            continue;
          }
          if (!(e instanceof QoderModelBusyError)) throw e;
          if (sawModelOutput) {
            throw new Error("Qoder model rejected the request after partial output (10605 RESOURCE_LIMIT)");
          }
          if (e.queue) {
            const busy = e.queue;
            const queueError = () => overrides?.structuredErrors ? new QoderQueuedError(busy.waitMs, busy.queueCount, busy.queueType) : formatQueuedBusyError(busy);
            const remainingQueueMs = QUEUE_MAX_WAIT_MS - queueWaitSpentMs;
            if (remainingQueueMs <= 0) throw queueError();
            const { ready, waitedMs } = await waitForQueueSlot({
              baseUrl: chatBase,
              recordID,
              modelKey: qoderModel,
              queueType: busy.queueType,
              buildHeaders: (url) => ({
                "Content-Type": "application/json",
                ...QODER_CLI_CHAT_HEADERS,
                ...buildAuthHeaders(null, url, { userID, authToken: accessToken, name, email, machineID }),
                "X-Model-Key": qoderModel,
                "X-Request-ID": crypto3.randomUUID(),
                "X-Session-ID": sessionID
              }),
              signal: caller,
              maxWaitMs: remainingQueueMs
            });
            queueWaitSpentMs += waitedMs;
            if (!ready) throw queueError();
          }
          const requestedWaitMs = e.retryAfterMs ?? 0;
          if (attempt >= modelBusyRetries) {
            throw new Error(
              `Qoder server error: model is busy (10605 RESOURCE_LIMIT, retryAfterSeconds=${Math.round(requestedWaitMs / 1e3)}, attempts=${attempt + 1})`
            );
          }
          if (requestedWaitMs > modelBusyMaxWaitMs) {
            throw new Error(
              `Qoder server error: model is busy (10605 RESOURCE_LIMIT, requested delay ${requestedWaitMs}ms exceeds local cap ${modelBusyMaxWaitMs}ms)`
            );
          }
          await sleepWithAbort(requestedWaitMs, caller);
          caller?.throwIfAborted();
          prepareRetry();
        }
      }
    } catch (e) {
      const aborted = options?.signal?.aborted === true;
      if (!aborted && droppedPayloads > 0 && e instanceof UnusableToolCallError) {
        if (process.env.QODER_DEBUG) {
          console.error("[pi-provider-qoder] lost tool-call argument stream", droppedPayloads);
        }
        const terminal2 = {
          ...output,
          content: output.content.filter((block) => block.type !== "toolCall"),
          stopReason: "error",
          errorMessage: lostToolArgumentStream().message
        };
        stream.push({ type: "error", reason: "error", error: terminal2 });
        try {
          stream.end();
        } catch {
        }
        return;
      }
      const reason = aborted ? "aborted" : "error";
      const terminal = {
        ...output,
        content: output.content.filter((block) => block.type !== "toolCall"),
        stopReason: reason,
        errorMessage: aborted ? "Aborted" : e instanceof Error ? e.message : "Qoder request failed"
      };
      if (overrides?.structuredErrors) Object.assign(terminal, { qoderError: e });
      stream.push({ type: "error", reason, error: terminal });
      try {
        stream.end();
      } catch {
      }
    }
  })();
  return stream;
}

// src/magpie/errors.ts
var MessagesInputError = class extends Error {
};
function publicError(error, secrets = [], statusOverride) {
  const requestedStatus = statusOverride ?? (error instanceof SignInGone ? 401 : error instanceof QoderDailyChatLimitError ? 403 : error instanceof QoderHttpError ? error.status : error instanceof MessagesInputError || error instanceof EmptyCatalogError ? 400 : error instanceof DOMException && error.name === "AbortError" ? 499 : error instanceof DOMException && error.name === "TimeoutError" ? 504 : 502);
  const status = Number.isInteger(Number(requestedStatus)) && Number(requestedStatus) >= 400 && Number(requestedStatus) <= 599 ? Number(requestedStatus) : 502;
  const type = status === 401 ? "authentication_error" : status === 403 ? "permission_error" : status === 429 ? "rate_limit_error" : status === 400 ? "invalid_request_error" : status === 529 ? "overloaded_error" : "api_error";
  let message = status === 401 ? "Qoder authentication failed" : status === 403 ? "Qoder permission denied" : status === 429 ? "Qoder rate limit exceeded" : status === 499 ? "Qoder request cancelled" : `Qoder request failed (${status})`;
  if (error instanceof QoderQueuedError) message = error.message;
  else if (error instanceof MessagesInputError || error instanceof EmptyCatalogError) message = error.message;
  else if (error instanceof Error && /^Invalid or incomplete tool-call JSON \(characters=\d+\)$/.test(error.message))
    message = error.message;
  for (const secret of secrets.filter(Boolean).sort((a, b) => b.length - a.length))
    message = message.split(secret).join("[redacted]");
  return { status, error: { type, message } };
}
function errorResponse(error, status, secrets = []) {
  const result = publicError(error, secrets, status);
  return Response.json(
    { type: "error", error: result.error },
    {
      status: result.status,
      headers: error instanceof QoderQueuedError && result.status === 429 && error.waitMs > 0 ? { "retry-after": String(Math.ceil(error.waitMs / 1e3)) } : void 0
    }
  );
}

// src/magpie/messages.ts
import { randomUUID as randomUUID2 } from "node:crypto";
var zeroUsage = () => ({
  input: 0,
  output: 0,
  cacheRead: 0,
  cacheWrite: 0,
  totalTokens: 0,
  cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 }
});
function userContent(blocks) {
  return blocks.map((block) => {
    if (block.type === "text") return { type: "text", text: block.text ?? "" };
    if (block.type === "image" && block.source?.type === "base64" && block.source.data && block.source.media_type) {
      return { type: "image", data: block.source.data, mimeType: block.source.media_type };
    }
    throw new MessagesInputError(`Unsupported Messages content: ${block.type}`);
  });
}
function requestContext(body, model) {
  if (!Array.isArray(body.messages)) throw new MessagesInputError("Messages must be an array");
  if (body.tool_choice && !["auto", "none"].includes(body.tool_choice.type))
    throw new MessagesInputError("Qoder supports automatic tool choice only");
  if (body.tools && (!Array.isArray(body.tools) || body.tools.some(
    (tool) => !tool || typeof tool.name !== "string" || !tool.input_schema || typeof tool.input_schema !== "object"
  )))
    throw new MessagesInputError("Invalid tools");
  const messages = [];
  const names = /* @__PURE__ */ new Map();
  for (const message of body.messages) {
    if (!message || typeof message.content !== "string" && !Array.isArray(message.content))
      throw new MessagesInputError("Invalid message content");
    const blocks = typeof message.content === "string" ? [{ type: "text", text: message.content }] : message.content;
    if (blocks.some((block) => !block || typeof block.type !== "string"))
      throw new MessagesInputError("Invalid message block");
    if (message.role === "assistant") {
      const content = blocks.map((block) => {
        if (block.type === "text") return { type: "text", text: block.text ?? "" };
        if (block.type === "thinking")
          return { type: "thinking", thinking: block.thinking ?? "", thinkingSignature: block.signature };
        if (block.type === "tool_use" && block.id && block.name && block.input && typeof block.input === "object" && !Array.isArray(block.input)) {
          names.set(block.id, block.name);
          return { type: "toolCall", id: block.id, name: block.name, arguments: block.input };
        }
        throw new MessagesInputError(`Unsupported assistant block: ${block.type}`);
      });
      messages.push({
        role: "assistant",
        content,
        api: model.api,
        provider: model.provider,
        model: model.id,
        usage: zeroUsage(),
        stopReason: content.some((b) => b.type === "toolCall") ? "toolUse" : "stop",
        timestamp: Date.now()
      });
    } else if (message.role === "user") {
      let pending = [];
      const flush = () => {
        if (pending.length) messages.push({ role: "user", content: userContent(pending), timestamp: Date.now() });
        pending = [];
      };
      for (const block of blocks) {
        if (block.type !== "tool_result") {
          pending.push(block);
          continue;
        }
        flush();
        if (!block.tool_use_id || !names.has(block.tool_use_id))
          throw new MessagesInputError("Tool result has no matching tool call");
        if (block.content !== void 0 && typeof block.content !== "string" && !Array.isArray(block.content))
          throw new MessagesInputError("Invalid tool result content");
        const resultContent = userContent(
          typeof block.content === "string" ? [{ type: "text", text: block.content }] : block.content ?? []
        );
        if (block.is_error) resultContent.unshift({ type: "text", text: "[Tool error]\n" });
        messages.push({
          role: "toolResult",
          toolCallId: block.tool_use_id,
          toolName: names.get(block.tool_use_id),
          content: resultContent,
          isError: block.is_error ?? false,
          timestamp: Date.now()
        });
      }
      flush();
    } else throw new MessagesInputError("Unsupported Messages role");
  }
  const systemPrompt = typeof body.system === "string" ? body.system : body.system?.map((b) => {
    if (b.type !== "text") throw new MessagesInputError("Unsupported system block");
    return b.text ?? "";
  }).join("\n\n");
  return {
    systemPrompt,
    messages,
    tools: body.tool_choice?.type === "none" ? [] : body.tools?.map((t) => ({ name: t.name, description: t.description ?? "", parameters: t.input_schema }))
  };
}
function contentOf(block) {
  if (block.type === "text") return { type: "text", text: block.text };
  if (block.type === "thinking")
    return { type: "thinking", thinking: block.thinking, signature: block.thinkingSignature ?? "" };
  if (block.type === "toolCall") return { type: "tool_use", id: block.id, name: block.name, input: block.arguments };
  throw new Error("Unsupported Qoder response block");
}
function usageOf(message) {
  return {
    input_tokens: message.usage.input,
    output_tokens: message.usage.output,
    cache_read_input_tokens: message.usage.cacheRead,
    cache_creation_input_tokens: message.usage.cacheWrite
  };
}
function stopOf(message) {
  if (message.stopReason === "length") return "max_tokens";
  if (message.stopReason === "toolUse") return "tool_use";
  if (message.stopReason === "stop") return "end_turn";
  throw new Error(`Qoder stopped with ${message.stopReason}`);
}
function streamError(message) {
  return message.qoderError ?? new Error(message.errorMessage ?? "Qoder request failed");
}
async function messagesResponse(events, body, abort, onComplete = () => {
}, secrets = []) {
  const id = `msg_${randomUUID2()}`;
  if (body.stream === false) {
    try {
      let final;
      for await (const event of events) {
        if (event.type === "error") throw streamError(event.error);
        if (event.type === "done") final = event.message;
      }
      if (!final) throw new Error("Qoder stream ended without a result");
      return Response.json({
        id,
        type: "message",
        role: "assistant",
        model: body.model,
        content: final.content.map(contentOf),
        stop_reason: stopOf(final),
        stop_sequence: null,
        usage: usageOf(final)
      });
    } catch (error) {
      return errorResponse(error, void 0, secrets);
    } finally {
      onComplete();
    }
  }
  const iterator = events[Symbol.asyncIterator]();
  let first;
  try {
    while (true) {
      first = await iterator.next();
      if (first.done) throw new Error("Qoder stream ended without a result");
      const event = first.value;
      if (event.type === "error") throw streamError(event.error);
      if (event.type === "text_delta" || event.type === "thinking_delta" || event.type === "done") break;
    }
  } catch (error) {
    onComplete();
    return errorResponse(error, abort.signal.aborted ? 499 : void 0, secrets);
  }
  async function* remaining() {
    if (!first.done) yield first.value;
    while (true) {
      const next = await iterator.next();
      if (next.done) return;
      yield next.value;
    }
  }
  const encoder = new TextEncoder();
  let cancelled = false;
  const readable = new ReadableStream({
    async start(controller) {
      const put = (type, value) => {
        if (!cancelled)
          controller.enqueue(encoder.encode(`event: ${type}
data: ${JSON.stringify({ type, ...value })}

`));
      };
      const indexes = /* @__PURE__ */ new Map();
      const emitted = /* @__PURE__ */ new Map();
      let next = 0;
      let finished = false;
      const begin = (block) => {
        let index = indexes.get(block);
        if (index !== void 0) return index;
        index = next++;
        indexes.set(block, index);
        const content = block.type === "text" ? { type: "text", text: "" } : block.type === "thinking" ? { type: "thinking", thinking: "", signature: "" } : { type: "tool_use", id: block.id, name: block.name, input: {} };
        put("content_block_start", { index, content_block: content });
        return index;
      };
      try {
        put("message_start", {
          message: {
            id,
            type: "message",
            role: "assistant",
            model: body.model,
            content: [],
            stop_reason: null,
            stop_sequence: null,
            usage: { input_tokens: 0, output_tokens: 0 }
          }
        });
        for await (const event of remaining()) {
          if (event.type === "error") throw streamError(event.error);
          if (event.type === "text_delta" || event.type === "thinking_delta") {
            const block = event.qoderBlock;
            if (!block) throw new Error("Missing stable Qoder block identity");
            const index = begin(block);
            emitted.set(block, (emitted.get(block) ?? 0) + event.delta.length);
            put("content_block_delta", {
              index,
              delta: event.type === "text_delta" ? { type: "text_delta", text: event.delta } : { type: "thinking_delta", thinking: event.delta }
            });
          }
          if (event.type === "done") {
            for (const block of event.message.content) {
              const index = begin(block);
              if (block.type === "toolCall")
                put("content_block_delta", {
                  index,
                  delta: { type: "input_json_delta", partial_json: JSON.stringify(block.arguments) }
                });
              else {
                const text = block.type === "text" ? block.text : block.thinking;
                const rest = text.slice(emitted.get(block) ?? 0);
                if (rest)
                  put("content_block_delta", {
                    index,
                    delta: block.type === "text" ? { type: "text_delta", text: rest } : { type: "thinking_delta", thinking: rest }
                  });
              }
            }
            for (const index of indexes.values()) put("content_block_stop", { index });
            put("message_delta", {
              delta: { stop_reason: stopOf(event.message), stop_sequence: null },
              usage: usageOf(event.message)
            });
            put("message_stop", {});
            finished = true;
          }
        }
        if (!finished) throw new Error("Qoder stream ended without a result");
      } catch (error) {
        put("error", { error: publicError(error, secrets, abort.signal.aborted ? 499 : void 0).error });
      } finally {
        onComplete();
        if (!cancelled) controller.close();
      }
    },
    cancel(reason) {
      cancelled = true;
      abort.abort(reason);
      onComplete();
    }
  });
  return new Response(readable, { headers: { "content-type": "text/event-stream", "cache-control": "no-cache" } });
}

// src/magpie/usage.ts
function quotaUsage(raw) {
  const snapshot = normalizeQoderQuotaSnapshot(raw);
  if (!snapshot) throw new Error("Qoder returned no quota data");
  const until = snapshot.expiresAt === void 0 ? void 0 : new Date(snapshot.expiresAt).toISOString();
  const windows = [
    ["Personal quota", snapshot.userQuota],
    ["Add-on credits", snapshot.addOnQuota],
    ["Organization resource package", snapshot.orgResourcePackage]
  ].flatMap(([name, bucket]) => {
    if (!bucket) return [];
    const amount = bucket.used ?? (bucket.total !== void 0 && bucket.remaining !== void 0 && bucket.remaining <= bucket.total ? Math.max(0, bucket.total - bucket.remaining) : void 0);
    const used = bucket.total !== void 0 && bucket.total > 0 && amount !== void 0 ? Math.min(100, amount / bucket.total * 100) : void 0;
    const display = [
      bucket.remaining === void 0 ? void 0 : `${bucket.remaining}${bucket.unit ? ` ${bucket.unit}` : ""} remaining`,
      amount === void 0 ? void 0 : `${amount} used`,
      bucket.total === void 0 ? void 0 : `total ${bucket.total}`,
      until ? `Quota resets ${until}` : void 0
    ].filter(Boolean).join("; ");
    return [
      {
        name,
        ...until ? { resetsAt: until } : {},
        ...used === void 0 ? {} : { used },
        ...amount === void 0 ? {} : { amount },
        ...bucket.total === void 0 ? {} : { limit: bucket.total },
        ...bucket.unit ? { unit: bucket.unit } : {},
        display,
        aside: true
      }
    ];
  });
  return { ...until ? { until } : {}, windows };
}

// src/magpie/index.ts
async function identity(auth, mode, signal) {
  if (auth.type === "api") return await credentialsFromPat(auth.key, mode, signal);
  if (auth.userID)
    return {
      ...auth,
      machineID: auth.machineID || getMachineId(),
      email: auth.email || "",
      name: auth.name || ""
    };
  return {
    ...auth,
    ...await fetchUserInfo(auth.access, mode, signal, true),
    machineID: auth.machineID || getMachineId()
  };
}
function accountCredentials(creds, mode) {
  const q = creds;
  const region = getQoderRegionConfig(mode);
  const uid = q.userID && q.userID !== "qoder-user" ? q.userID : q.uid;
  const email = q.email && q.email !== region.userEmailFallback ? q.email : "";
  return { ...q, email, uid, accountId: email || uid || "" };
}
function secretsOf(auth) {
  return auth.type === "api" ? [auth.key] : [auth.access, auth.refresh, ...auth.refresh.split("|")];
}
function accountKey2(creds) {
  const parts = creds.refresh.split("|");
  return createHash4("sha256").update(parts[0] === "pat" ? parts[1] : creds.refresh || creds.access).digest("hex");
}
function withSignal(work, signal) {
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason ?? new DOMException("Aborted", "AbortError"));
    if (signal.aborted) {
      work.catch(() => {
      });
      abort();
      return;
    }
    signal.addEventListener("abort", abort, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
  });
}
function reasoningOf(body, model) {
  if (!body.thinking || body.thinking.type === "disabled") return void 0;
  if (!["enabled", "adaptive"].includes(body.thinking.type)) throw new MessagesInputError("Unsupported thinking mode");
  if (!model.reasoning) return void 0;
  if (body.output_config?.effort) return body.output_config.effort;
  const budget = body.thinking.budget_tokens;
  return budget === void 0 ? "high" : budget <= 4096 ? "low" : budget <= 12e3 ? "medium" : budget <= 24e3 ? "high" : "xhigh";
}
function createPlugin(mode) {
  const region = getQoderRegionConfig(mode);
  const id = region.providerID;
  return async ({ client }) => {
    const catalogs = /* @__PURE__ */ new Map();
    const credentials = async (getAuth, signal, secrets = []) => {
      const auth = await getAuth();
      if (!auth) throw new QoderHttpError("Sign in required", 401);
      secrets.push(...secretsOf(auth));
      signal?.throwIfAborted();
      let creds = accountCredentials(await identity(auth, mode, signal), mode);
      signal?.throwIfAborted();
      if (creds.expires <= Date.now()) {
        creds = accountCredentials(await refreshSession(creds, mode), mode);
        signal?.throwIfAborted();
        secrets.push(creds.access, creds.refresh);
        await client.auth.set({ path: { id }, body: { ...creds, type: "oauth" } });
      } else if (auth.type === "api") await client.auth.set({ path: { id }, body: { ...creds, type: "oauth" } });
      return creds;
    };
    const catalogFor = async (creds, refresh = false, signal) => {
      const key = accountKey2(creds);
      const cached = catalogs.get(key);
      if (cached && !refresh) return cached;
      const catalog = await fetchQoderCatalog(creds.access, creds.userID, creds.name, creds.email, mode, signal);
      catalog.configs = Object.fromEntries(
        Object.entries(catalog.configs).map(([modelId, config]) => [modelId, withMaxContextAsDefault(config)])
      );
      catalogs.set(key, catalog);
      return catalog;
    };
    const models = (definitions) => Object.fromEntries(
      definitions.map((model) => [
        model.id,
        {
          name: model.name,
          reasoning: model.reasoning,
          limit: { context: model.contextWindow, output: model.maxTokens },
          modalities: { input: model.input, output: ["text"] },
          variants: Object.fromEntries(
            Object.entries(model.thinkingLevelMap ?? {}).filter(([, value]) => value !== null && value !== void 0).map(([level]) => [
              level === "off" ? "none" : level,
              level === "off" ? { thinking: { type: "disabled" } } : {
                thinking: {
                  type: "enabled",
                  budgetTokens: { minimal: 1024, low: 2048, medium: 8192, high: 16e3, xhigh: 32e3, max: 64e3 }[level]
                },
                output_config: { effort: level }
              }
            ])
          )
        }
      ])
    );
    return {
      config: async (config) => {
        config.provider ??= {};
        config.provider[id] = {
          name: mode === "cn" ? "Qoder CN" : "Qoder",
          npm: "@ai-sdk/anthropic",
          api: "https://qoder.invalid/v1",
          models: models(mode === "cn" ? staticCnModels : staticModels)
        };
      },
      auth: {
        provider: id,
        methods: [
          {
            type: "oauth",
            label: "Browser OAuth",
            async authorize() {
              let show;
              const shown = new Promise((resolve) => {
                show = resolve;
              });
              const result = interactiveLogin(
                { onPrompt: async () => "", onAuth: show },
                mode
              ).then(
                (creds) => ({ ...accountCredentials(creds, mode), type: "success" }),
                (error) => ({
                  type: "failed",
                  error: publicError(error).error.message
                })
              );
              const start = await Promise.race([shown, result]);
              if (!("url" in start)) throw new Error("error" in start ? start.error : "Browser login did not start");
              return { ...start, method: "auto", callback: () => result };
            }
          },
          {
            type: "api",
            label: "Personal Access Token",
            prompts: [
              {
                type: "text",
                key: "pat",
                message: "Qoder Personal Access Token (pt-...)",
                validate: (value) => value.trim() ? void 0 : "Token is required"
              }
            ],
            async authorize(inputs) {
              const pat = (inputs.pat ?? inputs.credential ?? "").trim();
              if (!pat) return { type: "failed", error: "Token is required" };
              try {
                return { ...accountCredentials(await credentialsFromPat(pat, mode), mode), type: "success" };
              } catch (error) {
                return { type: "failed", error: publicError(error, [pat]).error.message };
              }
            }
          }
        ],
        refresh: async (auth) => {
          try {
            return accountCredentials(await refreshSession(auth, mode), mode);
          } catch (error) {
            const safe = publicError(error);
            throw new QoderHttpError(safe.error.message, safe.status);
          }
        },
        loader: async (getAuth) => ({
          apiKey: "qoder-local-adapter",
          async fetch(input, init) {
            const request = new Request(input, init);
            if (request.method !== "POST" || !new URL(request.url).pathname.endsWith("/messages"))
              return errorResponse(new Error("Only Anthropic Messages requests are supported"), 400);
            const abort = new AbortController();
            const onAbort = () => abort.abort(request.signal.reason);
            if (request.signal.aborted) onAbort();
            else request.signal.addEventListener("abort", onAbort, { once: true });
            const secrets = [];
            try {
              abort.signal.throwIfAborted();
              let body;
              try {
                body = await request.json();
              } catch {
                throw new MessagesInputError("Invalid JSON request");
              }
              if (!body || typeof body !== "object" || Array.isArray(body))
                throw new MessagesInputError("Expected a Messages request object");
              const creds = await withSignal(credentials(getAuth, abort.signal, secrets), abort.signal);
              const catalog = await withSignal(catalogFor(creds, false, abort.signal), abort.signal);
              const def = catalog.models.find((model2) => model2.id === body.model);
              if (!def || !catalog.configs[def.id]) throw new MessagesInputError(`Unknown ${id} model`);
              const model = def;
              const context = requestContext(body, model);
              abort.signal.throwIfAborted();
              const reasoning = reasoningOf(body, model);
              const events = streamQoder(
                model,
                context,
                {
                  apiKey: creds.access,
                  maxTokens: body.max_tokens,
                  temperature: body.temperature,
                  reasoning,
                  signal: abort.signal
                },
                creds,
                { modelConfig: catalog.configs[def.id], stableEvents: true, structuredErrors: true }
              );
              const response = await messagesResponse(
                events,
                body,
                abort,
                () => request.signal.removeEventListener("abort", onAbort),
                secrets
              );
              return response;
            } catch (error) {
              request.signal.removeEventListener("abort", onAbort);
              return errorResponse(error, abort.signal.aborted ? 499 : void 0, secrets);
            }
          }
        }),
        usage: async (getAuth) => {
          const deadline = AbortSignal.timeout(1e4);
          const secrets = [];
          try {
            return await withSignal(
              (async () => {
                const creds = await credentials(getAuth, deadline, secrets);
                const usage = await fetchQoderUsageForMode(
                  creds,
                  mode,
                  deadline,
                  (updated) => client.auth.set({ path: { id }, body: { ...accountCredentials(updated, mode), type: "oauth" } })
                );
                return {
                  plan: region.usageTitle,
                  user: creds.email || creds.name || void 0,
                  ...quotaUsage(usage.raw)
                };
              })(),
              deadline
            );
          } catch (error) {
            const safe = publicError(error, secrets);
            throw new QoderHttpError(safe.error.message, safe.status);
          }
        }
      },
      provider: {
        id,
        models: async (provider, { auth }) => {
          let definitions = mode === "cn" ? staticCnModels : staticModels;
          if (auth) {
            try {
              const creds = await credentials(async () => auth);
              definitions = (await catalogFor(creds, true)).models;
            } catch (error) {
              const safe = publicError(error, secretsOf(auth));
              throw new QoderHttpError(safe.error.message, safe.status);
            }
          }
          const template = Object.values(provider.models)[0] ?? {};
          return Object.fromEntries(
            Object.entries(models(definitions)).map(([key, value]) => [
              key,
              {
                ...template,
                ...provider.models[key],
                ...value,
                id: key,
                capabilities: {
                  ...template.capabilities ?? {},
                  reasoning: value.reasoning,
                  toolcall: true,
                  input: {
                    text: true,
                    image: value.modalities.input.includes("image"),
                    audio: false,
                    video: false,
                    pdf: false
                  },
                  output: { text: true }
                },
                api: {
                  ...template.api ?? {},
                  id: key,
                  npm: "@ai-sdk/anthropic",
                  url: "https://qoder.invalid/v1"
                }
              }
            ])
          );
        }
      }
    };
  };
}
var QoderPlugin = createPlugin("global");
var QoderCNPlugin = createPlugin("cn");
export {
  QoderCNPlugin,
  QoderPlugin
};
