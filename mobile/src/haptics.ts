import { ImpactFeedbackStyle, impactAsync } from "expo-haptics"

/** A short tap that confirms a refresh the user asked for. */
export function refreshFeedback() {
  // Some devices can't vibrate.
  impactAsync(ImpactFeedbackStyle.Medium).catch(() => {})
}
