/** What goes to AEGT (our verification service), and how much of its answer is trusted. */
export const AEGT_MAX_BODY = 3_900_000; // AEGT refuses requests of 4 MB or more

export interface AegtImage { mime: string; data: Buffer }
export interface AegtRequest {
  level: 'level_1' | 'level_3';
  fields: Record<string, string | number | undefined>;
  images: Partial<Record<'id_front' | 'id_back' | 'selfie' | 'proof_of_address', AegtImage>>;
}

export interface AegtResult {
  ref: string;
  status: 'approved' | 'manual_review' | 'rejected';
  decision: string;
  riskScore: number | null;
  ageOk: boolean | null;
  nameMatches: boolean | null;
  faceMatches: boolean | null;
  summary: string;
  /** Names of the checks AEGT answered "false" to. */
  failed: string[];
}

/** Null when the photos are too large to send. */
export function aegtBody(req: AegtRequest): string | null {
  const images = Object.fromEntries(Object.entries(req.images).map(([k, v]) => [k, { mime: v!.mime, data: v!.data.toString('base64') }]));
  const body = JSON.stringify({ level: req.level, ...req.fields, images });
  return body.length > AEGT_MAX_BODY ? null : body;
}

export function parseAegt(json: unknown): AegtResult | null {
  const j = ((json as any)?.case ?? (json as any)?.result ?? json) as Record<string, any> | null;
  if (!j || !['approved', 'manual_review', 'rejected'].includes(j.status)) return null;
  const bool = (v: unknown) => (typeof v === 'boolean' ? v : null);
  return {
    ref: String(j.ref ?? '').slice(0, 40),
    status: j.status,
    decision: String(j.decision ?? ''),
    riskScore: typeof j.risk_score === 'number' ? j.risk_score : null,
    ageOk: bool(j.age_ok),
    nameMatches: bool(j.checks?.name_matches),
    faceMatches: bool(j.checks?.face_matches),
    summary: String(j.summary ?? '').replace(/[<>]/g, '').slice(0, 600),
    failed: Object.entries((j.checks ?? {}) as Record<string, unknown>).filter(([, v]) => v === false).map(([k]) => k),
  };
}

/** Only when nothing at all speaks against it. Anything unsure, and every rejection, waits for the admin. */
export function mayAutoApprove(level: string, result: AegtResult, localWarnings: string[]): boolean {
  if (result.status !== 'approved' || result.ageOk === false || result.nameMatches === false || localWarnings.length > 0) return false;
  return level === 'level_1' || result.faceMatches !== false;
}

export const aegtLine = (status: string, riskScore: number | null, summary: string, ref: string): string =>
  `AEGT: ${status.replace('_', ' ')}${riskScore === null ? '' : ` · risk ${riskScore}/100`}${summary ? ` · ${summary}` : ''}${ref ? ` (${ref})` : ''}`;

const REASONS: [RegExp, string][] = [
  [/name/i, 'The name you typed does not match your ID. Copy it exactly as printed, with the same spelling.'],
  [/dob|birth/i, 'The date of birth does not match your ID.'],
  [/number/i, 'The document number does not match your ID.'],
  [/age/i, 'The age requirement could not be confirmed.'],
  [/face|selfie/i, 'The selfie could not be matched to the photo on your ID.'],
  [/address/i, 'The address does not match your proof of address.'],
  [/expir|recent|date/i, 'A document is expired or too old.'],
  [/read|legib|quality|clear/i, 'A photo is not clear enough to read. Use good light and show the whole document.'],
];

/** What the player is told when the automatic check did not pass them. General on purpose. */
export function playerReasons(result: AegtResult, localWarnings: string[]): string[] {
  const failed = [...result.failed, ...(result.ageOk === false ? ['age'] : []), ...(result.nameMatches === false ? ['name'] : []), ...(result.faceMatches === false ? ['face'] : [])];
  const found = new Set(failed.map((key) => REASONS.find(([pattern]) => pattern.test(key))?.[1]).filter((t): t is string => Boolean(t)));
  if (localWarnings.length) found.add('A photo may be a screenshot or edited copy, or has no camera details. Use an original photo taken with your camera.');
  if (!found.size) found.add('The automatic check could not confirm your documents with certainty.');
  return [...found];
}
