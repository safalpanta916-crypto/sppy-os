export async function parseJsonResponse<T>(
  res: Response,
  fallbackError = 'Server returned an unexpected response.',
): Promise<T> {
  const rawText = await res.text();
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const trimmed = rawText.trim();

  let parsed: unknown = null;
  if (trimmed.length > 0) {
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      parsed = null;
    }
  }

  if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    if (!res.ok) {
      const msg =
        (typeof obj.error === 'string' && obj.error) ||
        (typeof obj.message === 'string' && obj.message) ||
        `${fallbackError} (HTTP ${res.status})`;
      throw new Error(msg);
    }
    return parsed as T;
  }

  // Non-JSON response (e.g., plain text 404 "The page could not be found" or HTML fallback)
  const looksLikeHtml = /^<!doctype|^<html/i.test(trimmed);
  const snippet = looksLikeHtml
    ? 'HTML page returned instead of JSON'
    : trimmed.slice(0, 120) || 'Empty response';

  if (!res.ok) {
    if (res.status === 404) {
      throw new Error(
        `API endpoint not found (HTTP 404: ${snippet}). Verify backend /api routes are deployed.`,
      );
    }
    throw new Error(`${fallbackError} (HTTP ${res.status}: ${snippet})`);
  }

  if (!contentType.includes('application/json')) {
    throw new Error(
      `API endpoint returned non-JSON content (${contentType || 'unknown type'}: ${snippet}).`,
    );
  }

  throw new Error(`${fallbackError} (Malformed JSON response).`);
}
