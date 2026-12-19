import { handleSymptomPhoto } from "../_shared/symptomPhoto.ts";

Deno.serve(req => handleSymptomPhoto(req, "testflight"));
