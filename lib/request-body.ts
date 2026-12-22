export type JsonBodyResult =
  | { kind: "ok"; value: unknown }
  | { kind: "invalid" }
  | { kind: "too-large" };

export async function readBoundedJson(
  request: Request,
  maxBytes = 4096,
): Promise<JsonBodyResult> {
  const reader = request.body?.getReader();
  if (!reader) {
    return { kind: "invalid" };
  }

  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }

    totalBytes += value.byteLength;
    if (totalBytes > maxBytes) {
      await reader.cancel();
      return { kind: "too-large" };
    }
    chunks.push(value);
  }

  try {
    return {
      kind: "ok",
      value: JSON.parse(Buffer.concat(chunks, totalBytes).toString("utf8")),
    };
  } catch {
    return { kind: "invalid" };
  }
}
