// Product reference guides are separate from tax-status onboarding rules.
export const BAJAJ_ACE_GUIDE = {
  title: "Bajaj ACE",
  description: "Required KYC documents, bank information, and personal details.",
  accent: "emerald",
  requirements: [
    { requirement_key: "aadhaar", label: "Aadhaar card", owner_type: "client", is_document: true },
    { requirement_key: "pan", label: "PAN card", owner_type: "client", is_document: true },
    { requirement_key: "photo", label: "Passport-sized photo", owner_type: "client", is_document: true },
    { requirement_key: "signature", label: "Signature", owner_type: "client", is_document: true },
    { requirement_key: "cancelled_cheque", label: "Cancelled cheque", owner_type: "bank", is_document: true },
    { requirement_key: "bank_details", label: "Bank details", owner_type: "bank", is_data_point: true },
    { requirement_key: "height", label: "Height", owner_type: "personal", is_data_point: true },
    { requirement_key: "weight", label: "Weight", owner_type: "personal", is_data_point: true },
    { requirement_key: "age", label: "Age", owner_type: "personal", is_data_point: true },
  ].map((requirement) => ({ ...requirement, is_mandatory: true })),
  notes: [
    "Cancelled cheque and bank details are both required.",
    "Record height and weight with their units, and age in completed years.",
  ],
};
