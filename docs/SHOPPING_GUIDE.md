# Shopping guide

Owners can open Tools → Shopping guide or the shortcut in Trusted picks. This is an on-device comparison notebook. Its four tabs cover exploration, saved items, English ingredient labels and observations. The catalog ships with the app. No new database seed, subscription entitlement or AI call is needed.

## Product review

- Keep brand claims out of evidence grading. The guide uses unranked examples, limitations and alternatives. The graded catalog is separate. Eligible graded picks save by ID for comparison, with no copied retailer link. Existing Four Leaf Rover entries share their slugs with the guide.
- A current urgent finding takes precedence. History checks include symptoms, allergy history and active medications. Pending or failed reads pause shopping. Unknown age, age below one, conditions or a watch status limit the list. These are conservative display rules, never veterinary clearance.
- Labels are partial. Do not auto-fill ingredient panels from product names. A match groups some common terms but cannot establish a dose, an interaction or safety. Missed check-ins stay missing. A late check-in records the actual day and only the latest due milestone. Follow-ups appear inside Tools. There is no background notification or medical inference.
- Store links for equipment are limited to exact product pages with a recommendation action. New foods and supplements are discussion items only. Raw treats and toppers are warning examples. Do not offer the shelf-stable broth for cats.
- Use Settings → Export all my data on the same device to include the signed-in owner’s guide entries. Lists, label text, estimates and ratings are scoped to the account and pet in local storage. They do not sync to co-owners, the cloud or a second phone. Clear this pet’s guide removes those entries locally. Account cleanup clears device storage. Clearing app storage or uninstalling can discard the notebook.
- There are no active partner codes in this change. Never reuse another publisher’s codes. Keep application documents and credentials out of source control. For an approved placement, verify brand and network permissions for the mobile app, exact item, country, disclosure, tracked landing page, attribution, discount terms and expiry. Test using the partner’s approved method. The current matcher supports a single direct query parameter, not network redirects. Add tests and review destinations separately for other link formats. Merchant codes are unrelated to Petwell creator referrals.

## Manufacturer references checked 2026-12-17

These identify products and label examples. They are not independent evidence of benefit.

- [Dog is Human DM-01 beef](https://dogishuman.com/products/daily-multivitamin-beef)
- Four Leaf Rover [Protect](https://fourleafrover.com/products/protect), [Safe-Sea](https://fourleafrover.com/products/safe-sea-omega-3-oil-for-dogs) and [Oral Probiotics](https://fourleafrover.com/products/dog-dental-powder)
- [Primitive Probiotics](https://www.proactivepaws.com/products/primitive-probiotics)
- RADIUS [pet toothbrush](https://madebyradius.com/products/lush-plush-soft-pet-toothbrush) and [canine kit](https://madebyradius.com/products/canine-organic-dental-solutions-kit)
- [WOOF Pupsicle](https://mywoof.com/products/pupsicle), [WOOF supervision](https://mywoof.com/pages/woof-safety), [West Paw Toppl](https://www.westpaw.com/products/toppl-treat-toy)
- Pawzler [Smarty](https://us.pawzler.com/product/smarty-set/) and [Curious Cat](https://us.pawzler.com/product/curious-cat-set/)
- Smallbatch [chicken broth](https://smallbatchpets.com/products/organic-chicken-bone-broth), [cat restriction](https://help.smallbatchpets.com/en-US/is-smallbatch-shelf-stable-bone-broth-safe-for-cats-5660501), [chicken hearts](https://smallbatchpets.com/products/freeze-dried-chicken-heart-treats) and [beef boosters](https://smallbatchpets.com/products/freeze-dried-beef-super-boosters)

## Safety and verification

See [CDC pet food safety](https://www.cdc.gov/healthy-pets/about/pet-food-safety.html), [VCA interactive feeders](https://vcahospitals.com/know-your-pet/interactive-feeders), [VOHC](https://vohc.org/accepted-products/) and [balanced dog food](https://www.petmd.com/dog/nutrition/evr_dg_whats_in_a_balanced_dog_food). No acceptance seal is implied.

Run the app tests from expo. The care safety suite includes shoppingGuide.test.ts. The browser checks in guide.spec.ts exercise two species, retries, reload, multiple labels, a due follow-up and clearing. Before release check the phone keyboard and screen reader, review labels with a vet, and verify the device export and sign-out boundaries using two test accounts.
