import type {VetCitation} from "../../../supabase/functions/_shared/grounding";

// Topic reading for each pathway, not certification of individual interventions.
const references:[string,string,string,string,string?][]=[
  [
    "stool_change vomiting constipation intolerance dog_appetite chronic_diarrhea",
    "Digestive disorders",
    "Merck Veterinary Manual",
    "https://www.merckvetmanual.com/dog-owners/digestive-disorders-of-dogs/introduction-to-digestive-disorders-of-dogs",
    "https://www.merckvetmanual.com/cat-owners/digestive-disorders-of-cats/disorders-of-the-stomach-and-intestines-in-cats"
  ],
  [
    "hairballs",
    "Hairballs",
    "Cornell",
    "https://www.vet.cornell.edu/departments-centers-and-institutes/cornell-feline-health-center/health-information/feline-health-topics/danger-hairballs"
  ],
  [
    "cat_appetite",
    "Appetite loss",
    "Cornell",
    "https://www.vet.cornell.edu/departments-centers-and-institutes/cornell-feline-health-center/health-information/feline-health-topics/anorexia"
  ],
  [
    "itch dog_ear cat_ear paws hot_spot overgroom coat itchy_skin ear_yeast",
    "Allergic skin disease",
    "AAHA",
    "https://www.aaha.org/wp-content/uploads/2023/10/2023-aaha-management-of-allergic-skin-diseases-guidelines-new.pdf"
  ],
  [
    "fleas parasites",
    "Parasite control",
    "CAPC",
    "https://capcvet.org/guidelines/general-guidelines/"
  ],
  [
    "oral dental_routine dental_inflammation",
    "Dental care",
    "AAHA",
    "https://www.aaha.org/wp-content/uploads/globalassets/02-guidelines/dental/aaha_dental_guidelines.pdf"
  ],
  [
    "eyes",
    "Eye problems",
    "Veterinary reference",
    "https://www.merckvetmanual.com/dog-owners/eye-disorders-of-dogs/disorders-of-the-eyelids-in-dogs",
    "https://www.vet.cornell.edu/departments-centers-and-institutes/cornell-feline-health-center/health-information/feline-health-topics/feline-vision-problems-host-possible-causes"
  ],
  [
    "cat_urine",
    "Urinary tract disease",
    "Cornell",
    "https://www.vet.cornell.edu/departments-centers-and-institutes/cornell-feline-health-center/health-information/feline-health-topics/feline-lower-urinary-tract-disease"
  ],
  [
    "dog_urine",
    "Urinary emergencies",
    "Merck Veterinary Manual",
    "https://www.merckvetmanual.com/dog-owners/kidney-and-urinary-tract-disorders-of-dogs/urinary-emergencies-in-dogs"
  ],
  [
    "litter",
    "House soiling",
    "Cornell",
    "https://www.vet.cornell.edu/departments-centers-and-institutes/cornell-feline-health-center/health-information/feline-health-topics/feline-behavior-problems-house-soiling"
  ],
  [
    "scoot",
    "Anal sac concerns",
    "Merck Veterinary Manual",
    "https://www.merckvetmanual.com/digestive-system/diseases-of-the-rectum-and-anus/anal-sac-disease-in-dogs-and-cats"
  ],
  [
    "limp arthritis",
    "Pain management",
    "AAHA",
    "https://www.aaha.org/wp-content/uploads/2022/02/2022-aaha-pain-management-guidelines-for-dog-and-cats_updated_060622.pdf"
  ],
  [
    "fatigue muscle senior_maintenance",
    "Senior care",
    "AAHA",
    "https://www.aaha.org/wp-content/uploads/globalassets/02-guidelines/2023-aaha-senior-care-guidelines-for-dogs-and-cats/resources/2023-aaha-senior-care-guidelines-for-dogs-and-cats.pdf"
  ],
  [
    "nails",
    "Nail care",
    "VCA",
    "https://vcahospitals.com/know-your-pet/nail-trimming-for-dogs",
    "https://vcahospitals.com/know-your-pet/how-to-trim-a-cats-nails"
  ],
  [
    "body obesity_metabolic",
    "Body condition chart",
    "WSAVA",
    "https://wsava.org/wp-content/uploads/2025/06/WSAVA_BCSCat_BCSDog_Nutrition_250612.pdf",
    "https://wsava.org/wp-content/uploads/2025/06/WSAVA_BCSCat_BCSCat_Nutrition_250612.pdf"
  ],
  [
    "separation noise anxiety",
    "Behavior guidelines",
    "AAHA",
    "https://www.aaha.org/wp-content/uploads/2019/05/2015_aaha_canine_and_feline_behavior_management_guidelines_final.pdf"
  ],
  [
    "cat_stress",
    "Environmental needs",
    "FelineVMA",
    "https://catvets.com/wp-content/uploads/2024/12/FelineVMA-Environmental-Needs_PrintFormat.pdf"
  ],
  [
    "thyroid",
    "Feline hyperthyroidism",
    "Cornell",
    "https://www.vet.cornell.edu/departments-centers-and-institutes/cornell-feline-health-center/health-information/feline-health-topics/hyperthyroidism-cats"
  ],
  [
    "diabetes",
    "Diabetes",
    "Veterinary reference",
    "https://vcahospitals.com/know-your-pet/diabetes-in-dogs",
    "https://www.vet.cornell.edu/departments-centers-and-institutes/cornell-feline-health-center/health-information/feline-health-topics/feline-diabetes"
  ],
  [
    "pancreatitis",
    "Pancreatitis",
    "Merck Veterinary Manual",
    "https://www.merckvetmanual.com/digestive-system/the-exocrine-pancreas/pancreatitis-in-dogs-and-cats"
  ],
  [
    "kidney_hydration",
    "Kidney care",
    "IRIS",
    "https://www.iris-kidney.com/iris-guidelines-1"
  ]
];
export function guideReferences(id:string,species:string):VetCitation[]{
  const found=references.find(([keys])=>keys.split(" ").includes(id));
  if(!found)return [];
  const [,title,publisher,url,cat]=found;
  return [{source_id:"topic-"+id,title,publisher,url:species==="cat"&&cat?cat:url,quote_or_section:"Background reading"}];
}
