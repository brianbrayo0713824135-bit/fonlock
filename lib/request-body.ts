export type JsonBodyResult =
  | { kind: "ok"; value: unknown }
  | { kind: "invalid" }
  | { kind: "too-large" };

export async function readBoundedJson(
  request: Request,
  maxBytes = 4096,
): Promise<JsonBodyResult> {
  let bytes: ArrayBuffer;
  try {
    bytes = await request.arrayBuffer();
  } catch {
    return { kind: "invalid" };
  }

  if (bytes.byteLength > maxBytes) {
    return { kind: "too-large" };
  }

  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes).replace(/^\uFEFF/, "");
    return {
      kind: "ok",
      value: JSON.parse(text),
    };
  } catch {
    return { kind: "invalid" };
  }
}
