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
    summary: String(j.summary ?? '').replace(/[<>]/g, '').slice(0, 300),
  };
}

/** Only when nothing at all speaks against it. Anything unsure, and every rejection, waits for the admin. */
export function mayAutoApprove(level: string, result: AegtResult, localWarnings: string[]): boolean {
  if (result.status !== 'approved' || result.ageOk === false || result.nameMatches === false || localWarnings.length > 0) return false;
  return level === 'level_1' || result.faceMatches !== false;
}

export const aegtLine = (status: string, riskScore: number | null, summary: string, ref: string): string =>
  `AEGT: ${status.replace('_', ' ')}${riskScore === null ? '' : ` · risk ${riskScore}/100`}${summary ? ` · ${summary}` : ''}${ref ? ` (${ref})` : ''}`;
