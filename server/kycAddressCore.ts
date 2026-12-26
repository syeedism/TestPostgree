/** Level 2 verification (proof of address): what a submission must contain. */
export const ADDRESS_DOC_TYPES = ['utility_bill', 'bank_statement', 'government_letter'] as const;
export const MAX_DOC_AGE_DAYS = 90;

export interface AddressForm {
  address: string;
  city: string;
  postcode: string;
  country: string;
  docType: (typeof ADDRESS_DOC_TYPES)[number];
  issuedOn: string;
}

export function checkAddressForm(body: Record<string, unknown>, now: number): { form: AddressForm } | { error: string } {
  const text = (k: string, max: number) => String(body[k] ?? '').replace(/[<>]/g, '').trim().slice(0, max);
  const form = {
    address: text('address', 160),
    city: text('city', 64),
    postcode: text('postcode', 20),
    country: text('country', 64),
    docType: text('docType', 30) as AddressForm['docType'],
    issuedOn: text('issuedOn', 10),
  };
  if (form.address.length < 5) return { error: 'Enter your street address.' };
  if (form.city.length < 2) return { error: 'Enter your city.' };
  if (form.country.length < 2) return { error: 'Enter your country.' };
  if (!ADDRESS_DOC_TYPES.includes(form.docType)) return { error: 'Choose the type of document.' };
  const issued = /^\d{4}-\d{2}-\d{2}$/.test(form.issuedOn) ? Date.parse(`${form.issuedOn}T00:00:00Z`) : NaN;
  if (!Number.isFinite(issued) || new Date(issued).toISOString().slice(0, 10) !== form.issuedOn) return { error: 'Enter the date on the document.' };
  if (issued > now) return { error: 'The document date cannot be in the future.' };
  if (now - issued > MAX_DOC_AGE_DAYS * 86_400_000) return { error: 'The document must be from the last 3 months.' };
  if (body.attestationConfirmed !== true) return { error: 'Confirm that the document is yours.' };
  return { form };
}
