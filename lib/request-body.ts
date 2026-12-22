export type JsonBodyResult =
  | { kind: "ok"; value: unknown }
  | { kind: "invalid" }
  | { kind: "too-large" };

export async function readBoundedJson(
  request: Request,
  maxBytes = 4096,
): Promise<JsonBodyResult> {
  let text: string;
  try {
    text = await request.text();
  } catch {
    return { kind: "invalid" };
  }

  if (new TextEncoder().encode(text).byteLength > maxBytes) {
    return { kind: "too-large" };
  }

  try {
    return {
      kind: "ok",
      value: JSON.parse(text),
    };
  } catch {
    return { kind: "invalid" };
  }
}
