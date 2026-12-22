import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

export type MpesaEnvironment = "sandbox" | "production";

export type MpesaConfig = {
  environment: MpesaEnvironment;
  consumerKey: string;
  consumerSecret: string;
  shortcode: string;
  passkey: string;
  transactionType: "CustomerPayBillOnline" | "CustomerBuyGoodsOnline";
  callbackBaseUrl: URL;
};

export class MpesaConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MpesaConfigurationError";
  }
}

export class MpesaProviderError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MpesaProviderError";
  }
}

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new MpesaConfigurationError(`${name} must be configured.`);
  }
  return value;
}

export function getMpesaConfig(): MpesaConfig {
  const environment = required("MPESA_ENV");
  if (environment !== "sandbox" && environment !== "production") {
    throw new MpesaConfigurationError(
      "MPESA_ENV must be either sandbox or production.",
    );
  }
  const shortcode = required("MPESA_SHORTCODE");
  if (!/^\d{5,12}$/.test(shortcode)) {
    throw new MpesaConfigurationError("MPESA_SHORTCODE is invalid.");
  }

  const transactionType = required("MPESA_TRANSACTION_TYPE");
  if (
    transactionType !== "CustomerPayBillOnline" &&
    transactionType !== "CustomerBuyGoodsOnline"
  ) {
    throw new MpesaConfigurationError("MPESA_TRANSACTION_TYPE is invalid.");
  }

  let callbackBaseUrl: URL;
  try {
    callbackBaseUrl = new URL(required("MPESA_CALLBACK_URL"));
  } catch {
    throw new MpesaConfigurationError("MPESA_CALLBACK_URL is invalid.");
  }
  if (
    callbackBaseUrl.protocol !== "https:" ||
    callbackBaseUrl.search !== "" ||
    callbackBaseUrl.hash !== ""
  ) {
    throw new MpesaConfigurationError(
      "MPESA_CALLBACK_URL must be an HTTPS URL without a query or fragment.",
    );
  }

  return {
    environment,
    consumerKey: required("MPESA_CONSUMER_KEY"),
    consumerSecret: required("MPESA_CONSUMER_SECRET"),
    shortcode,
    passkey: required("MPESA_PASSKEY"),
    transactionType,
    callbackBaseUrl,
  };
}

function apiBaseUrl(environment: MpesaEnvironment): string {
  return environment === "sandbox"
    ? "https://sandbox.safaricom.co.ke"
    : "https://api.safaricom.co.ke";
}

async function responseJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    throw new MpesaProviderError("Safaricom returned an invalid response.");
  }
}

export async function getMpesaAccessToken(
  config: MpesaConfig,
): Promise<string> {
  const response = await fetch(
    `${apiBaseUrl(config.environment)}/oauth/v1/generate?grant_type=client_credentials`,
    {
      headers: {
        Authorization: `Basic ${Buffer.from(
          `${config.consumerKey}:${config.consumerSecret}`,
        ).toString("base64")}`,
      },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    },
  );
  if (!response.ok) {
    throw new MpesaProviderError("Safaricom authentication failed.");
  }

  const payload = await responseJson(response);
  if (
    typeof payload !== "object" ||
    payload === null ||
    !("access_token" in payload) ||
    typeof payload.access_token !== "string" ||
    payload.access_token.length > 4096
  ) {
    throw new MpesaProviderError("Safaricom authentication response was invalid.");
  }
  return payload.access_token;
}

export function createCallbackToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashCallbackToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function verifyCallbackToken(
  token: string,
  expectedHash: string,
): boolean {
  if (
    !/^[A-Za-z0-9_-]{43}$/.test(token) ||
    !/^[0-9a-f]{64}$/.test(expectedHash)
  ) {
    return false;
  }
  const actualHash = Buffer.from(hashCallbackToken(token), "hex");
  const expected = Buffer.from(expectedHash, "hex");
  return timingSafeEqual(actualHash, expected);
}

export function createPaymentCallbackUrl(
  config: MpesaConfig,
  token: string,
): string {
  const callbackUrl = new URL(config.callbackBaseUrl);
  callbackUrl.searchParams.set("key", token);
  return callbackUrl.toString();
}

function darajaTimestamp(date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Nairobi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const value = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";
  return (
    value("year") +
    value("month") +
    value("day") +
    value("hour") +
    value("minute") +
    value("second")
  );
}

export type StkPushRequest = {
  phone: string;
  amountKes: number;
  accountReference: string;
  callbackUrl: string;
};

export type StkPushResult =
  | {
      accepted: true;
      merchantRequestId: string;
      checkoutRequestId: string;
    }
  | { accepted: false };

export async function requestStkPush(
  config: MpesaConfig,
  accessToken: string,
  request: StkPushRequest,
): Promise<StkPushResult> {
  const timestamp = darajaTimestamp();
  const password = Buffer.from(
    `${config.shortcode}${config.passkey}${timestamp}`,
  ).toString("base64");
  const response = await fetch(
    `${apiBaseUrl(config.environment)}/mpesa/stkpush/v1/processrequest`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
      body: JSON.stringify({
        BusinessShortCode: config.shortcode,
        Password: password,
        Timestamp: timestamp,
        TransactionType: config.transactionType,
        Amount: request.amountKes,
        PartyA: request.phone.slice(1),
        PartyB: config.shortcode,
        PhoneNumber: request.phone.slice(1),
        CallBackURL: request.callbackUrl,
        AccountReference: request.accountReference,
        TransactionDesc: "FonLock pay",
      }),
    },
  );
  if (!response.ok) {
    throw new MpesaProviderError("Safaricom did not accept the STK request.");
  }

  const payload = await responseJson(response);
  if (typeof payload !== "object" || payload === null) {
    throw new MpesaProviderError("Safaricom STK response was invalid.");
  }
  const result = payload as {
    ResponseCode?: unknown;
    MerchantRequestID?: unknown;
    CheckoutRequestID?: unknown;
  };
  if (result.ResponseCode !== "0") {
    return { accepted: false };
  }
  if (
    typeof result.MerchantRequestID !== "string" ||
    typeof result.CheckoutRequestID !== "string" ||
    result.MerchantRequestID.length > 128 ||
    result.CheckoutRequestID.length > 128
  ) {
    throw new MpesaProviderError(
      "Safaricom accepted the request but returned invalid identifiers.",
    );
  }

  return {
    accepted: true,
    merchantRequestId: result.MerchantRequestID,
    checkoutRequestId: result.CheckoutRequestID,
  };
}

export type StkQueryResult = {
  checkoutRequestId: string;
  resultCode: string | null;
};

export async function queryStkStatus(
  config: MpesaConfig,
  accessToken: string,
  checkoutRequestId: string,
): Promise<StkQueryResult> {
  const timestamp = darajaTimestamp();
  const password = Buffer.from(
    `${config.shortcode}${config.passkey}${timestamp}`,
  ).toString("base64");
  const response = await fetch(
    `${apiBaseUrl(config.environment)}/mpesa/stkpushquery/v1/query`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
      body: JSON.stringify({
        BusinessShortCode: config.shortcode,
        Password: password,
        Timestamp: timestamp,
        CheckoutRequestID: checkoutRequestId,
      }),
    },
  );
  if (!response.ok) {
    throw new MpesaProviderError("Safaricom payment status query failed.");
  }

  const payload = await responseJson(response);
  if (typeof payload !== "object" || payload === null) {
    throw new MpesaProviderError("Safaricom payment status response was invalid.");
  }
  const result = payload as {
    ResponseCode?: unknown;
    CheckoutRequestID?: unknown;
    ResultCode?: unknown;
  };
  if (
    result.ResponseCode !== "0" ||
    result.CheckoutRequestID !== checkoutRequestId
  ) {
    throw new MpesaProviderError("Safaricom payment status could not be verified.");
  }

  const resultCode =
    typeof result.ResultCode === "number" &&
    Number.isInteger(result.ResultCode)
      ? String(result.ResultCode)
      : typeof result.ResultCode === "string" &&
          /^\d{1,8}$/.test(result.ResultCode)
        ? result.ResultCode
        : null;

  return { checkoutRequestId, resultCode };
}

export function normalizeKenyanPhone(value: unknown): string | null {
  if (typeof value !== "string" && typeof value !== "number") {
    return null;
  }
  const phone = String(value).trim();
  if (/^\+254[17]\d{8}$/.test(phone)) {
    return phone;
  }
  if (/^254[17]\d{8}$/.test(phone)) {
    return `+${phone}`;
  }
  if (/^0[17]\d{8}$/.test(phone)) {
    return `+254${phone.slice(1)}`;
  }
  return null;
}

export type ParsedStkCallback = {
  checkoutRequestId: string;
  merchantRequestId: string;
  resultCode: string;
  amountKes: number | null;
  receiptNumber: string | null;
  phone: string | null;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseStkCallback(value: unknown): ParsedStkCallback | null {
  if (!isRecord(value) || !isRecord(value.Body) || !isRecord(value.Body.stkCallback)) {
    return null;
  }
  const callback = value.Body.stkCallback;
  if (
    typeof callback.CheckoutRequestID !== "string" ||
    !/^[A-Za-z0-9_-]{1,128}$/.test(callback.CheckoutRequestID) ||
    typeof callback.MerchantRequestID !== "string" ||
    !/^[A-Za-z0-9_-]{1,128}$/.test(callback.MerchantRequestID) ||
    typeof callback.ResultCode !== "number" ||
    !Number.isInteger(callback.ResultCode) ||
    callback.ResultCode < 0 ||
    callback.ResultCode > 99_999_999
  ) {
    return null;
  }

  let amountKes: number | null = null;
  let receiptNumber: string | null = null;
  let phone: string | null = null;
  if (callback.ResultCode === 0) {
    if (
      !isRecord(callback.CallbackMetadata) ||
      !Array.isArray(callback.CallbackMetadata.Item)
    ) {
      return null;
    }
    const metadata = new Map<string, unknown>();
    for (const item of callback.CallbackMetadata.Item) {
      if (isRecord(item) && typeof item.Name === "string") {
        metadata.set(item.Name, item.Value);
      }
    }
    const amount = metadata.get("Amount");
    const receipt = metadata.get("MpesaReceiptNumber");
    if (
      typeof amount !== "number" ||
      !Number.isSafeInteger(amount) ||
      amount < 1 ||
      typeof receipt !== "string" ||
      !/^[A-Z0-9]{6,20}$/i.test(receipt)
    ) {
      return null;
    }
    amountKes = amount;
    receiptNumber = receipt.toUpperCase();
    phone = normalizeKenyanPhone(metadata.get("PhoneNumber"));
    if (phone === null) {
      return null;
    }
  }

  return {
    checkoutRequestId: callback.CheckoutRequestID,
    merchantRequestId: callback.MerchantRequestID,
    resultCode: String(callback.ResultCode),
    amountKes,
    receiptNumber,
    phone,
  };
}
