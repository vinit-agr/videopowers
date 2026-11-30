/**
 * The base tokens contract a style package's tokens.ts exports as TOKENS (the repo's mg-design format).
 * A package copied into design/active/<name>/ imports this type from "../../../src/design/tokens-base".
 */
export interface BaseTokens {
  name: string;
  /** Stage background behind graphics. */
  stage: string;
  /** Card or panel background. */
  panel: string;
  /** Card or panel border ("transparent" for none). */
  panelBorder: string;
  /** Primary text and stroke colour. */
  ink: string;
  /** Secondary text. */
  muted: string;
  /** The emphasis voice. */
  accent: string;
  /** The highlighter: key numbers and payoff words. */
  highlight: string;
  radius: number;
  strokeWidth: number;
  shadow: string;
  fonts: { display: string; displayWeight: number; body: string; hand?: string };
  motion: { enterSec: number; drawSec: number; annotationDelaySec: number };
}
