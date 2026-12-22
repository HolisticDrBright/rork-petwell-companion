import { eligibleSpecies } from "./eligibility";
import type { ConditionTemplate } from "./conditions";
type Species = "dog"|"cat";
function guide(id:string,title:string,species:Species|"both",group:string,context:string,track:string,action:string,escalate:string,question:string) {
  return {id,title,species,group,context,track,action,escalate,question};
}
export type Guide = ReturnType<typeof guide>;

// Educational observation prompts. Never assign a diagnosis or reuse the
// escalation text as if the owner reported those signs.
export const GUIDES = [
  guide("stool_change", "Loose stool or diarrhea", "both", "Digestion",
    "A diet change, infection and parasites can look alike.", "Number, texture, color and last normal stool", "Keep the toilet area easy to reach. Save a photo if convenient.", "Bloody or black stool, collapse or severe pain needs emergency care. Call promptly if repeated or very young.", "Would a stool sample or diet history help?"),
  guide("vomiting", "Vomiting or regurgitation", "both", "Digestion",
    "Vomiting, bringing up food and coughing can look different on video.", "Episodes, retching, timing after meals and water retained", "Remove access to discarded food and objects. Avoid home remedies.", "Emergency care for a swollen belly, repeated dry retching, suspected toxin or swallowed object. Call now for repeated vomiting.", "What should I do about the next meal or prescribed medicine?"),
  guide("constipation", "Constipation or straining", "both", "Digestion",
    "Straining to pass urine can look like trouble passing stool.", "Last confirmed urine and stool, attempts and discomfort", "Provide easy access to the usual toilet area. Avoid laxatives and enemas.", "Straining without output or uncertain urine output requires emergency assessment now.", "Could this be a urinary problem or an obstruction?"),
  guide("intolerance", "Possible food intolerance", "both", "Digestion",
    "Itch and digestive changes have many causes. A food log can reveal timing.", "All meals, treats, flavored medicines and timing of signs", "Keep labels together and have one person record extras. Discuss any diet trial first.", "Facial swelling or breathing changes need emergency care. Call for persistent symptoms.", "How do we plan a complete diet trial and assess the response?"),
  guide("hairballs", "Hairballs or coughing", "cat", "Digestion",
    "Repeated coughing or retching deserves assessment even if hair has appeared before.", "Frequency, material produced and breathing between episodes", "When comfortable, offer short gentle brushing sessions. Skip oils and pastes.", "Open-mouth or labored breathing needs emergency care. Call promptly for repeated episodes or reduced intake.", "Could the video show coughing instead of a hairball?"),
  guide("cat_appetite", "Cat eating less or skipping meals", "cat", "Digestion",
    "Mouth pain, nausea and other illnesses can change how a cat eats.", "Last full meal, amount eaten and interest in food", "Offer privacy away from other pets. Avoid force-feeding or intentional fasting.", "Call your vet now for reduced or absent intake. Do not wait for a reminder. Weakness or collapse needs emergency care.", "How should we protect intake while identifying the cause?"),
  guide("dog_appetite", "Dog eating less or refusing meals", "dog", "Digestion",
    "A missed meal may reflect mouth discomfort, nausea or another illness.", "Last normal meal, water intake, chewing and energy", "Use a calm feeding area. Keep a list of anything the dog might have reached.", "Call promptly for refusal, especially in puppies or pets on medication. Dry retching with distension is an emergency.", "Should we check the mouth, abdomen or medication schedule?"),
  guide("itch", "Itching and scratching", "both", "Skin & coat",
    "Parasites, infection and allergies can overlap.", "Scratching episodes, body areas and sleep disruption", "Wash bedding with the usual unscented routine. Avoid fragranced sprays and oils.", "Contact the clinic for open sores or spreading redness. Facial swelling or breathing trouble is an emergency.", "Should we check for parasites or infection first?"),
  guide("dog_ear", "Ear scratching or head shaking", "dog", "Skin & coat",
    "Inflammation, debris and infection can cause similar signs.", "Which ear, head shakes, odor and visible discharge", "Keep the ear dry. Leave the canal alone and avoid leftover drops or cleaners.", "Call today. Loss of balance, severe pain or a sudden head tilt needs urgent assessment now.", "Can you check the eardrum and examine a sample before choosing drops?"),
  guide("cat_ear", "Cat ear discomfort", "cat", "Skin & coat",
    "Mites and inflammation can both cause scratching and debris.", "Side, scratching frequency and debris visible from outside", "Keep handling gentle. Avoid cotton swabs, oils and ear drops pending an exam.", "Call today for painful ears or discharge. Loss of balance or marked pain needs urgent assessment now.", "Should other pets be checked if parasites are found?"),
  guide("paws", "Paw licking or sore feet", "dog", "Skin & coat",
    "One sore paw can have a different cause from repeated licking of several paws.", "Which paws, licking frequency and surfaces walked on", "Avoid irritating surfaces. Look from outside without probing between the toes.", "Call today for swelling, a puncture or limping. Sudden severe lameness needs emergency assessment.", "Could there be an injury or a foreign body between the toes?"),
  guide("hot_spot", "Hot spots or wet skin patches", "dog", "Skin & coat",
    "A damp, painful patch can spread quickly with licking.", "Location, size and spread in photos taken from the same distance", "Keep bedding dry. Avoid clipping the area or applying creams yourself.", "Contact the clinic today, immediately for rapid spread, weakness or severe pain.", "How can we prevent further licking while the skin heals?"),
  guide("overgroom", "Overgrooming and bald patches", "cat", "Skin & coat",
    "Pain and itch should be considered before assuming stress.", "Body area, grooming duration and changes at home", "Provide quiet hiding places and separate resources. Avoid punishment.", "Arrange an exam for new hair loss. Straining with little urine is an emergency.", "Can we check for skin disease and pain before treating this as behavioral?"),
  guide("coat", "Shedding and coat changes", "both", "Skin & coat",
    "Seasonal shedding differs from new bald spots or a matted coat.", "Location, coat texture, grooming ability and visible skin changes", "Try brief gentle brushing if tolerated. Leave tight mats to a professional.", "Call for bald spots, skin pain, sores or a sudden change in grooming.", "Could discomfort or an underlying condition affect grooming?"),
  guide("fleas", "Flea and tick prevention", "both", "Prevention",
    "Exposure varies with travel, other animals and the home.", "Last preventive, label species, date and recent travel", "Vacuum resting areas and wash bedding. Never share preventives across species.", "Suspected exposure to a wrong-species product needs immediate veterinary advice.", "Which products are appropriate for every animal sharing this home?"),
  guide("parasites", "Worms and parasite screening", "both", "Prevention",
    "Visible stool changes alone cannot rule parasites in or out.", "Last fecal check, travel and outdoor exposure", "Pick up waste promptly, clean litter areas and wash hands afterward.", "Call for persistent digestive signs. Weakness with pale gums is an emergency.", "What screening and prevention schedule fits our location and routine?"),
  guide("oral", "Bad breath or trouble chewing", "both", "Mouth & eyes",
    "Dental disease, an injury and oral inflammation may affect eating.", "Drooling, food dropped, chewing side and appetite", "Avoid prying the mouth open or brushing sore areas. Set aside hard chews.", "Call today if painful or eating less. Breathing trouble or choking needs emergency care.", "Is a dental examination or imaging indicated?"),
  guide("dental_routine", "Preventive dental routine", "both", "Prevention",
    "A comfortable mouth makes a gradual care routine easier.", "Days of comfortable brushing and changes in gum appearance", "After a dental check, introduce handling gradually with pet toothpaste. Stop at discomfort.", "Arrange a dental exam for bleeding, odor, pain or changed chewing.", "Can you demonstrate brushing and recommend an appropriate dental product?"),
  guide("eyes", "Eye redness, squint or discharge", "both", "Mouth & eyes",
    "An injury and surface irritation can look similar.", "Which eye, onset, squinting and discharge color", "Avoid rubbing, bright glare and leftover eye medicines. Do not press on the eye.", "Call now for eye changes. Trauma, sudden vision loss, severe pain or a bulging eye needs emergency care.", "Does the cornea need checking today?"),
  guide("cat_urine", "Cat urinary changes and litter trips", "cat", "Urinary",
    "Inflammation, stones and blockage can all cause repeated trips.", "Last confirmed normal urine, clump size and number of attempts", "Call the clinic now. Note output only if readily visible. Do not press on the belly.", "Blood in urine or straining with little, no or uncertain urine is an emergency. Go now, even if it looks like constipation.", "How quickly should my cat be seen to rule out blockage?"),
  guide("dog_urine", "Dog urinary changes or recurring accidents", "dog", "Urinary",
    "Infection, stones and other issues can cause urgency or accidents.", "Last normal stream, number of attempts, blood and thirst", "Allow easy access to regular toilet breaks. Avoid restricting water.", "Call now. Blood in urine or straining with little, no or uncertain urine needs emergency care now.", "Would a urinalysis or culture be appropriate before treatment?"),
  guide("litter", "Litter box avoidance and cystitis follow-up", "cat", "Urinary",
    "Pain and access difficulties can change toilet habits. Have medical causes assessed first.", "Accident locations, clump count and competition at boxes", "After veterinary assessment, add accessible quiet boxes in separate locations. Avoid punishment.", "Repeated attempts with little or uncertain urine need emergency care. Contact the clinic for new accidents.", "How can we adapt the home after urinary disease has been assessed?"),
  guide("scoot", "Scooting or anal sac discomfort", "dog", "Digestion",
    "Irritation, parasites and anal sac problems can look alike.", "Scooting episodes, stool consistency and any visible swelling", "Keep resting areas clean. Do not squeeze the glands or apply ointments.", "Arrange an exam for recurrence. Call urgently for swelling, bleeding or pain.", "Should we check the anal sacs, skin and stool?"),
  guide("limp", "New limp or difficulty moving", "both", "Movement",
    "A new injury can look like chronic stiffness.", "Which limb, onset and ability to bear weight", "Keep essentials within reach on nonslip floors. Avoid forced exercise and human pain medicines.", "Sudden severe lameness, inability to stand or significant trauma needs emergency assessment. Call today for a new limp.", "What activity limits should we follow until the exam?"),
  guide("fatigue", "Low energy or hiding", "both", "Movement",
    "A change in activity may reflect pain or illness.", "Onset, usual activity missed, appetite and breathing at rest", "Provide a quiet familiar resting space. Skip strenuous play.", "Call promptly for a change in energy. Collapse, extreme weakness or breathing difficulty is an emergency.", "What exam or tests would help explain the change?"),
  guide("muscle", "Senior muscle and strength changes", "both", "Movement",
    "Weight can stay the same as strength changes.", "Weight, ability to rise and changes along the back and hips", "Improve traction and put resting spots on an accessible level. Discuss activity before adding exercises.", "Arrange assessment for muscle loss. Sudden inability to stand is an emergency.", "Can we review muscle condition, pain, nutrition and rehabilitation?"),
  guide("nails", "Grooming and nail comfort", "both", "Prevention",
    "Long or injured nails may change posture or willingness to move.", "Nails catching, gait and paw handling tolerance", "Practice brief comfortable handling. Ask for a trimming demonstration and stop if painful.", "Call for broken or embedded nails. Uncontrolled bleeding needs emergency care.", "Does this pet need professional nail or coat care?"),
  guide("body", "Body condition and healthy weight", "both", "Prevention",
    "A weight trend and body condition score work best together.", "Weight on the same scale, measured portions and all extras", "Use a shared household meal log and ask the clinic to show how to score the body. Avoid crash diets.", "Report unexpected weight change or reduced appetite promptly.", "What target weight, portion and recheck schedule are appropriate?"),
  guide("separation", "Distress when left alone", "dog", "Behavior",
    "Vocalizing or pacing alone can reflect fear or discomfort.", "Time to first distress sign and how long recovery takes", "Arrange company when possible and keep departures low-key. Avoid forcing longer absences.", "Get help for persistent distress. Seek urgent care for injury or possible ingestion.", "Could a veterinary behaviorist help plan gradual practice?"),
  guide("noise", "Noise sensitivity and storms", "dog", "Behavior",
    "Sound triggers and recovery time vary between dogs.", "Trigger, hiding or pacing and time to settle", "Set up a familiar retreat, secure exits and allow voluntary contact. Avoid forced exposure.", "Call about new or worsening panic. Injury or breathing difficulty needs immediate care.", "What plan can we prepare before the next noisy event?"),
  guide("cat_stress", "Cat stress and multi-cat tension", "cat", "Behavior",
    "Resource competition can affect resting and feeding. Consider medical causes too.", "Hiding, blocked routes and use of shared resources", "Separate feeding, resting and toilet areas. Add escape routes and elevated spots if accessible.", "Call now for reduced intake. Repeated attempts with little urine need emergency care.", "How should we assess pain and plan gradual introductions?"),
  guide("thyroid", "Thyroid care follow-up", "both", "Ongoing care",
    "Appetite, activity and weight trends help the clinic review a diagnosed thyroid condition.", "Weight, appetite, activity and timing of prescribed medicine", "Use a shared calendar for refills and lab checks. Make no medication or supplement changes on your own.", "Call for missed doses or new signs. Collapse or labored breathing is an emergency.", "When should blood work be repeated relative to medication?"),
  guide("diabetes", "Diabetes care follow-up", "both", "Ongoing care",
    "Meals, drinking and medication timing help the care team review an established plan.", "Food eaten, thirst, urine and prescribed monitoring results", "Keep the written clinic plan and emergency contacts together. Never adjust insulin from app information.", "Call immediately for missed meals or uncertain doses. Tremors, sudden weakness or seizures need emergency care.", "Can I have written instructions for a missed meal or dose and emergency signs?"),
];
// The complete drafts are kept for review. Until an individual guide is
// signed off, the app may use observation prompts and safety referrals only.
// Project the fields explicitly so deep links and follow-ups use the same scope.
export const OBSERVATION_GUIDES = GUIDES.map(({id,title,species,group,track,escalate,question}) =>
  ({id,title,species,group,track,escalate,question}));
export function guideFor(id:string|undefined,species:Species) {
  return OBSERVATION_GUIDES.find(g=>g.id===id && eligibleSpecies(g,species));
}
function concernMap(species:Species) {
  const byConcern: Record<string,string> = {
    diarrhea:"stool_change", vomiting:"vomiting", skin:"itch", ear:species+"_ear",
    urinary:species+"_urine", eye:"eyes", teeth:"oral", mobility:"limp",
    appetite:species+"_appetite", energy:"fatigue"
  };
  return byConcern;
}
export function forConcern(concern:string,species:Species) {
  return guideFor(concernMap(species)[concern],species);
}
export function concernForGuide(id:string,species:Species) {
  return Object.entries(concernMap(species)).find(([,guide])=>guide===id)?.[0];
}
export function observationTemplate(g:typeof OBSERVATION_GUIDES[number], system:string):ConditionTemplate {
  return {id:g.id, title:g.title, system, pattern:"Observations to share with your vet", redFlags:[],foodFirst:[],lifestyle:[],
    considerItems:[], whatToTrack:[g.track], whenToAskVet:[g.escalate,g.question], notes:[]};
}
