// Keep owner checks identical in the app and the authenticated server handler.
export * from "../../../supabase/functions/_shared/photoSafety";

// This selects an endpoint only. The server authenticates each request.
export function photoChannel(platform: string, flag?: string, reviewed?: string) {
  const preview = platform === "ios" && flag === "1";
  return {
    preview,
    // Visibility only. Both endpoints separately enforce access before reading an image.
    enabled: preview || reviewed === "1",
    endpoint: preview ? "ai-vision-symptom-preview" : "ai-vision-symptom",
  };
}
