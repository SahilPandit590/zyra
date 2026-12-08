const MAX_SEGMENT_LENGTH = 24;

function sanitizeSegment(raw: string): string {
  return raw.slice(0, MAX_SEGMENT_LENGTH);
}

/**
 * Normalizes a full name into a deterministic UPPERCASE `FIRSTNAME-LASTNAME`
 * prefix suitable for Employee IDs (`FIRSTNAME-LASTNAME-0001`).
 */
export function normalizeEmployeeIdPrefix(fullName: string): string {
  const ascii = fullName
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/['’`\u2018\u2019]/g, "");

  const tokens = ascii
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (tokens.length === 0) {
    return "EMPLOYEE-USER";
  }

  if (tokens.length === 1) {
    return `${sanitizeSegment(tokens[0])}-USER`;
  }

  const first = sanitizeSegment(tokens[0]);
  const last = sanitizeSegment(tokens[tokens.length - 1]);
  return `${first}-${last}`;
}

export function formatEmployeeId(prefix: string, sequenceNumber: number): string {
  const safeSeq = Math.max(1, Math.floor(sequenceNumber));
  return `${prefix}-${String(safeSeq).padStart(4, "0")}`;
}

export function extractEmployeeIdSequence(
  employeeId: string,
  prefix: string
): number | null {
  const expectedStart = `${prefix}-`;
  if (!employeeId.startsWith(expectedStart)) {
    return null;
  }

  const suffix = employeeId.slice(expectedStart.length);
  if (!/^\d+$/.test(suffix)) {
    return null;
  }

  const parsed = Number.parseInt(suffix, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

export function computeNextEmployeeId(
  fullName: string,
  existingEmployeeIds: Iterable<string | null | undefined>
): string {
  const prefix = normalizeEmployeeIdPrefix(fullName);
  let maxSequence = 0;

  for (const existingId of existingEmployeeIds) {
    if (!existingId) {
      continue;
    }
    const seq = extractEmployeeIdSequence(existingId, prefix);
    if (seq !== null && seq > maxSequence) {
      maxSequence = seq;
    }
  }

  return formatEmployeeId(prefix, maxSequence + 1);
}
