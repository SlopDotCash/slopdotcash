// spec/frontend/presentation.md, "The campaign keeps one stable accessible heading and respects reduced motion"; spec/frontend/presentation.md, "Home offers a Contributor / Maintainer switch whose journey sets the heading, the prompt and every agent's skill address together"
import { type Campaign, heroDeleteMs, heroGapMs, heroHoldMs, heroTypeMs } from "../../../gen/frontend__presentation.ts";

export type { Campaign };

export type CampaignPhase = "holding" | "deleting" | "typing";

export interface CampaignFrame {
  readonly action: number;
  readonly characters: number;
  readonly phase: CampaignPhase;
}

export interface CampaignTick {
  readonly delayMs: number;
  readonly next: CampaignFrame;
}

/** @throws {never} */
function actionIndex(campaign: Campaign, action: number): number {
  const count = campaign.actions.length;
  if (count === 0) return 0;
  const index = Math.trunc(action);
  return Number.isFinite(index) ? ((index % count) + count) % count : 0;
}

/** @throws {never} */
function shownCharacters(campaign: Campaign, frame: CampaignFrame): number {
  const characters = Math.trunc(frame.characters);
  const length = actionOf(campaign, frame).length;
  return Number.isFinite(characters) ? Math.max(0, Math.min(characters, length)) : 0;
}

/** @throws {never} */
export function actionOf(campaign: Campaign, frame: CampaignFrame): string {
  return campaign.actions[actionIndex(campaign, frame.action)] ?? "";
}

/** @throws {never} */
export function firstFrameOf(campaign: Campaign): CampaignFrame {
  return { action: 0, characters: actionOf(campaign, { action: 0, characters: 0, phase: "holding" }).length, phase: "holding" };
}

/** @throws {never} */
export function campaignTick(campaign: Campaign, frame: CampaignFrame): CampaignTick {
  const action = actionIndex(campaign, frame.action);
  const characters = shownCharacters(campaign, frame);
  const current: CampaignFrame = { action, characters, phase: frame.phase };
  switch (frame.phase) {
    case "holding":
      return { delayMs: heroHoldMs, next: { ...current, phase: "deleting" } };
    case "deleting":
      return characters > 0
        ? { delayMs: heroDeleteMs, next: { ...current, characters: characters - 1 } }
        : { delayMs: heroGapMs, next: { action: actionIndex(campaign, action + 1), characters: 0, phase: "typing" } };
    case "typing":
      return characters < actionOf(campaign, current).length
        ? { delayMs: heroTypeMs, next: { ...current, characters: characters + 1 } }
        : { delayMs: 1, next: { ...current, phase: "holding" } };
    default: {
      const _exhaustive: never = frame.phase;
      return _exhaustive;
    }
  }
}

/** @throws {never} */
export function animatedHeading(campaign: Campaign, frame: CampaignFrame): string {
  return `${campaign.lead} ${actionOf(campaign, frame).slice(0, shownCharacters(campaign, frame))}`;
}
