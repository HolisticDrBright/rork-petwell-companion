/**
 * The three shortcuts under the pets on the home screen, in order. They go to
 * screens that already exist; none of them is a feature of its own.
 */
export const HOME_SHORTCUTS = [
  { key: "medical-id", label: "Medical ID", route: "/medical-id" },
  { key: "scan", label: "Scan a symptom", route: "/scan" },
  { key: "ask", label: "Ask Petwell", route: "/ai-assistant" },
] as const;

export type HomeShortcut = (typeof HOME_SHORTCUTS)[number];
