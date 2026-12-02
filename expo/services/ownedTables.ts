/**
 * The complete set of user-owned tables that make up "all my data" for the
 * privacy export/delete flows. Catalog/reference tables (world-readable) are
 * intentionally excluded. Kept in its own module so it can be unit-tested
 * without importing the Supabase client.
 *
 * When a migration adds a new owner-scoped table, add it here.
 *
 * Deliberately absent: pet_medical_id_links. It holds the live credential for
 * a Medical ID share link and nothing the user wrote. An export file gets
 * emailed and uploaded; a working link to the pet's emergency card should not
 * travel inside it.
 *
 * Also absent: creator_partners and subscription_payments. The first is
 * Petwell's list of creators and their terms. The second is the payment ledger,
 * which holds no account id and which no app user can read. Which creator code
 * the account itself holds is the user's, and is exported (creator_attributions).
 */
export const OWNED_TABLES = [
  "pet_profiles",
  "pet_conditions",
  "pet_allergies",
  "pet_medications",
  "pet_medical_ids",
  "care_tasks",
  "care_schedules",
  "care_schedule_occurrences",
  "care_schedule_completions",
  "reminders",
  "timeline_events",
  "health_logs",
  "symptom_sessions",
  "symptom_answers",
  "triage_results",
  "scan_records",
  "scan_images",
  "vet_records",
  "document_uploads",
  "record_ingestions",
  "vet_reports",
  "vet_visit_packages",
  "food_scans",
  "food_logs",
  "food_scores",
  "food_recommendations",
  "user_corrections",
  // Integrative / longevity layer (owner-scoped; catalog tables excluded).
  "protocol_recommendations",
  "health_scores",
  "system_scores",
  "detected_patterns",
  "treat_audits",
  "environment_checklists",
  "progress_programs",
  "program_logs",
  "product_recommendations",
  // Telehealth (0031): the user's own requests; the practitioner directory is
  // world-readable reference data and stays out.
  "telehealth_requests",
  // Which creator code the account holds, if it entered one.
  "creator_attributions",
] as const;
