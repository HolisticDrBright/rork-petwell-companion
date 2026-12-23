/**
 * Legal copy — the single source of truth for the in-app Privacy Policy and
 * Terms of Use screens AND the static web pages Apple/Google require
 * (privacy / terms / support / delete-account). The screens render these
 * structures; `scripts/export-legal-pages.ts` exports them to static HTML in
 * web-legal/, so the hosted pages can never drift from what the app shows.
 */

import { PETWELL_SUPPORT_EMAIL as SUPPORT_EMAIL } from "../publicContact";

export interface LegalSection {
  title: string;
  paragraphs: string[];
}

export interface LegalDoc {
  title: string;
  lastUpdated: string;
  /** Highlighted warning box rendered before the sections (terms only). */
  callout?: string;
  /** Untitled lead-in paragraphs. */
  intro: string[];
  sections: LegalSection[];
  footer: string;
}

export const COPYRIGHT_LINE = "© 2026 The Holistic Approach LLC. All rights reserved.";

export const PRIVACY_POLICY: LegalDoc = {
  title: "Privacy Policy",
  lastUpdated: "December 22, 2026",
  intro: [
    "Petwell helps you track and understand your pet's health. This policy explains what we collect, how it is used, who helps us process it, and the control you have. It is written to be read by a person, not just a lawyer.",
  ],
  sections: [
    {
      title: "Information you provide",
      paragraphs: [
        "Your account: Petwell requires an account, so we collect your email address and a password. The password is handled by our sign-in provider and is never visible to us in readable form.",
        "Your pet's records: pet profiles (name, species, breed, age, weight, conditions, allergies, and an optional photo), the logs you add (food, stool, skin, weight, activity, medications, symptoms), triage answers, reminders, and the photos, documents, and notes you choose to attach or scan. You decide what to enter.",
        "Medical ID: if you fill in a pet's Medical ID, we store what you add to it: blood type, microchip number, the name, phone number, and address of your vet and emergency vet, a short note, and the names and phone numbers of up to four people to call. The conditions, allergies, medications, and vaccines shown on the card are read from the records you already keep in Petwell. If you list another person as a contact, make sure they are happy to have their number on the card.",
        "Referral links and creator codes are optional. Petwell can fill in a code from a partner link or Google Play install. You can remove it before signup. If you save a referral with an iPhone beta request, we use the email you provide for the request. We match a protected version of that address to your verified new account for up to 30 days. You can confirm or skip the match. We store the applied code and date with your account. The first applied code stays. A partner may earn a commission at no extra cost to you.",
      ],
    },
    {
      title: "Information collected automatically",
      paragraphs: [
        "Diagnostics: when the app crashes or hits an error, it sends a crash and performance report (for example the error, the app version, and the device model and operating system) to our error-monitoring provider. These reports are configured not to include your email, account ID, pet records, or AI content.",
        "Service logs: like any online service, our backend records routine technical logs (such as IP address and the time of a request) to keep the service secure and working.",
        "In builds with subscription services enabled, we use your Petwell account ID with RevenueCat to look up plans, check trial eligibility and restore purchases. This can happen before you buy a plan. We check your plan for new AI analyses and use the number of pets you own to check whether you can add another pet. Pets shared with you do not count.",
        "RevenueCat uses your purchase history and country to help us understand subscription trends, such as trial conversions and renewals. It can infer your country from your IP address when a store country is unavailable. RevenueCat links this information to your Petwell account ID. This reporting does not use GPS or your precise location. We do not use it to track you across apps or websites for advertising.",
        "Purchases: if you have ever bought Petwell Pro, the App Store or Google Play and our subscription provider tell the app whether that purchase is still active. Our subscription provider also sends our server a record of each Petwell Pro payment and refund: the date, the amount, the plan, the store, and the store's transaction number. We keep these as our financial records, filed under a one-way code made from your account ID, not under your email address or the ID itself. We never see your card or payment details.",
        "We do not use advertising identifiers, and we do not track you across other companies' apps or websites.",
      ],
    },
    {
      title: "How we use it",
      paragraphs: [
        "To provide the app's features: triage guidance, food reviews, the health score, patterns to watch, integrative support plans, programs, reminders, and vet-ready reports. Insights are generated from your own logs to help you and your veterinarian — never to diagnose.",
        "We use your email address to sign you in and to send account emails such as the confirmation link and the password-reset link.",
        "If your account holds a creator code, we use our records of your Petwell Pro payments to work out the share of them that we pay to that creator or rescue. We tell them totals only: how many subscribers used their code and what they are owed. We do not tell them who you are.",
      ],
    },
    {
      title: "Who helps us run Petwell",
      paragraphs: [
        "We use Supabase for storage, sign-in and server functions, Resend for account email, Sentry for diagnostics, RevenueCat together with Apple and Google for purchase status and payment records, and OpenAI for features you opt into. Petwell can send a creator code you redeem to RevenueCat as part of tracking which creator referred you.",
        "When you look up a product by barcode, the barcode is sent to Open Pet Food Facts, a public product database, to identify it. Your account and your pet's records are not sent with it.",
        "If you invite someone to a pet's Care Circle, that person can see the records you share for that pet until you remove them. Unless you turn it off for that person, this includes the pet's Medical ID and the contact numbers on it.",
        "If your version offers share links and you create one, anyone with that link can read what it shows without a Petwell account. A vet-visit link shows a copy of the summary at the time you made it and expires after 30 days. A Medical ID link shows the current card and its contact details until you turn the link off. You can revoke either kind of link in the app.",
        "Links to stores, hotlines, and reference sites open outside Petwell, and those sites' own privacy policies apply.",
      ],
    },
    {
      title: "What we do NOT do",
      paragraphs: [
        "We do not sell your personal information, your pet's photos, or your pet's health data. We do not use your pet's photos, records, or AI conversations to train AI models. We do not show ads or pay-to-rank product recommendations.",
      ],
    },
    {
      title: "Storage & security",
      paragraphs: [
        "Your data is stored in our backend (Supabase) and isolated to your account by row-level security, so other people cannot read your records unless you share a pet with them through Care Circle or give them a share link you created. Data travels between the app and our backend over encrypted connections (HTTPS).",
        "Scan photos are stored in your account by default so they appear in your pet's timeline. You can turn cloud storage of scan photos off, or delete the stored photos, in Settings.",
        "If an earlier version of Petwell saved records only on your device, they stay on that device until you export or delete them there.",
      ],
    },
    {
      title: "AI features",
      paragraphs: [
        "Optional wellness entries include goals, food totals, body condition, supply checks and activity or sleep totals you enter from a tracker. Device alerts for stock checks can be cancelled on the device where you set them.",
        "If you select a lab PDF for AI review, the file goes through our service to OpenAI. Check for personal details before sending. Petwell records usage for this draft without keeping a copy of that PDF. Reviewed entries you save become part of the pet timeline. Photo checks can compare saved details across dates. A comparison does not determine whether your pet is getting better.",
        "AI features are OFF by default. If you turn them on in Settings → AI, the text or files you submit for a given feature (for example a chat message, a vet report, or an uploaded record or food-label photo) are sent to our AI provider (OpenAI) through Petwell's secure backend to generate a response. We never put a model API key in the app, and document processing is a separate opt-in you control.",
        "AI output can be wrong and is informational only — not veterinary advice — and should be reviewed before you rely on or share it. AI never diagnoses, prescribes, or overrides our emergency and safety guidance. We log AI requests to operate and protect the service; you can delete your AI conversations and history anytime in Settings → AI. We do not use your content to train AI models.",
      ],
    },
    {
      title: "Your choices & rights",
      paragraphs: [
        "In Settings you can: export all of your data as JSON (always free), turn cloud storage of scan photos on or off, delete stored scan images, delete your AI history, and delete your account and data. You can turn off a share link where you created it, and change or end what someone in a pet's Care Circle can see. Reference catalog data (e.g. ingredient or protocol libraries) is not personal data and is not part of your export.",
      ],
    },
    {
      title: "Keeping and deleting your data",
      paragraphs: [
        "We keep your account and your pet's records until you delete them or delete your account. To delete your account, open Settings → Delete account & data in the app and confirm. This permanently removes your account, pets, logs, scans, photos, documents, reports, reminders, Medical IDs, AI history, and your creator-code attribution from our backend, and any share links you created stop working.",
        `If you cannot access the app, email ${SUPPORT_EMAIL} from the address on the account with the subject "Delete my account". We will verify your request and confirm when deletion is complete.`,
        "Routine backups, service logs, and crash reports may remain until they expire under the service providers' retention schedules. Petwell keeps purchase and refund records for accounting. They contain a pseudonymous identifier, without your email address or account ID. Contact us for details about retention or a specific deletion request. Deleting your account does not cancel a subscription bought through Apple or Google. Cancel it in your store account settings.",
      ],
    },
    {
      title: "Children",
      paragraphs: ["Petwell is intended for adults caring for their pets and is not directed at children under 13."],
    },
    {
      title: "Changes",
      paragraphs: [
        'We may update this policy as the app evolves. Material changes will be reflected here with a new "last updated" date.',
      ],
    },
    {
      title: "Contact",
      paragraphs: [`Questions about privacy? Email ${SUPPORT_EMAIL}.`],
    },
  ],
  footer: COPYRIGHT_LINE,
};

// Keep the purchase summary identical in the app, Terms and public Support page.
export const PURCHASE_TERMS = [
  "Where offered in the US, Petwell Pro renews monthly. Individual covers one pet for $9.99, Family covers up to four pets for $14.99, and Unlimited covers any number of pets for $19.99. Pets shared with you do not count toward your limit. Unlimited refers to pets. AI usage limits still apply.",
  "An active subscription or trial is required to add pets you own and request new AI analyses when paid access applies. AI also requires your permission. You can still view existing records, log care manually, use emergency guidance, export your data and delete your account after your plan ends.",
  "Eligible subscribers can get a 14-day free trial. Check the offer and price on your store’s confirmation screen. If there is no trial, billing starts when you confirm. Otherwise, the first charge is at the end of the trial. Your plan renews automatically each month at the displayed price unless you cancel.",
  "Manage or cancel through the store where you subscribed. To avoid the next charge, cancel at least 24 hours before the trial or billing period ends. Deleting your Petwell account does not cancel store billing. To recover a purchase, sign in to the same Petwell and store accounts and choose Restore purchases in Settings.",
];

export const TERMS_OF_USE: LegalDoc = {
  title: "Terms of Use",
  lastUpdated: "December 21, 2026",
  callout:
    "Petwell is not a veterinarian and does not diagnose, cure, or treat disease. Its guidance is informational and supportive only. For an emergency, or before changing diet, supplements, or medication, contact a licensed veterinarian.",
  intro: [],
  sections: [
    {
      title: "Acceptance",
      paragraphs: ["By using Petwell, you agree to these terms. If you don't agree, please don't use the app."],
    },
    {
      title: "Not veterinary advice",
      paragraphs: [
        "Triage urgency, food reviews, health scores, patterns, and integrative support plans are educational tools to help you observe trends and prepare for veterinary visits. They are not a diagnosis and are not a substitute for professional veterinary care. Always defer to your veterinarian, especially when red-flag signs appear.",
        "The toxin reference is not a complete list: a food, plant, or product that does not appear in it is not thereby safe. Product and supplement grades describe the public evidence we found for a product. They are educational and are not an instruction to give a product to your pet — ask your veterinarian first.",
      ],
    },
    {
      title: "Emergencies",
      paragraphs: [
        "Do not use Petwell to manage an emergency. If your pet shows severe signs (trouble breathing, collapse, seizures, pale gums, repeated vomiting, inability to urinate, suspected toxin exposure, or trauma), seek emergency veterinary care immediately.",
      ],
    },
    {
      title: "AI features",
      paragraphs: [
        "Optional AI features (assistant chat, explanations, label reading, record and COA summaries) are informational only and are not veterinary advice. AI can be wrong or incomplete; review its output and confirm anything important with your veterinarian before relying on it. AI does not diagnose or prescribe and never overrides the emergency guidance above — urgent symptoms or suspected poisoning require a veterinarian or emergency clinic. AI-extracted data (labels, records, lab results) is unverified until reviewed.",
      ],
    },
    {
      title: "Your account & responsibility",
      paragraphs: [
        "You need a Petwell account to use the app. You are responsible for the accuracy of what you log and for keeping your account credentials secure. You can export your data, or delete your account and data, at any time from Settings.",
      ],
    },
    {
      title: "Acceptable use",
      paragraphs: [
        "Use Petwell for your own pets' care. Don't misuse the service, attempt to access other users' data, or rely on it as a sole source of medical decisions.",
      ],
    },
    {
      title: "Purchases & subscriptions",
      paragraphs: [
        ...PURCHASE_TERMS,
        "Creator codes: if you enter the code of a creator or a rescue, Petwell pays them a share of what it receives from your Petwell Pro payments. Petwell pays this from its own revenue. It does not change the price you pay, and it gives you no discount. A creator code cannot be changed once it has been entered.",
      ],
    },
    {
      title: "Affiliate links",
      paragraphs: [
        "Petwell may earn a commission only on purchases through links marked as affiliate links. Your price stays the same. Rankings and recommendations are scored on evidence, known safety flags, and transparency alone and are never influenced by commissions, payment, or sponsorship.",
      ],
    },
    {
      title: "Privacy",
      paragraphs: ["Your data is handled as described in our Privacy Policy."],
    },
    {
      title: "Disclaimers & limitation of liability",
      paragraphs: [
        'Petwell is provided "as is," without warranties. To the fullest extent permitted by law, Petwell and its makers are not liable for decisions made based on the app\'s guidance. Veterinary judgment always takes precedence.',
      ],
    },
    {
      title: "Changes",
      paragraphs: ['We may update these terms as the app evolves; the "last updated" date will change accordingly.'],
    },
    {
      title: "Contact",
      paragraphs: [`Questions? Email ${SUPPORT_EMAIL}.`],
    },
  ],
  footer: COPYRIGHT_LINE,
};
