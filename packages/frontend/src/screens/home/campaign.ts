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

function actionIndex(campaign: Campaign, action: number): number {
  const count = campaign.actions.length;
  if (count === 0 || !Number.isFinite(action)) return 0;
  return ((Math.trunc(action) % count) + count) % count;
}

function charactersOf(action: string, characters: number): number {
  return Number.isFinite(characters) ? Math.min(action.length, Math.max(0, Math.trunc(characters))) : 0;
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
  const characters = charactersOf(actionOf(campaign, frame), frame.characters);
  const current: CampaignFrame = { action, characters, phase: frame.phase };
  switch (frame.phase) {
    case "holding":
      return { delayMs: heroHoldMs, next: { ...current, phase: "deleting" } };
    case "deleting":
      return characters > 0
        ? { delayMs: heroDeleteMs, next: { ...current, characters: characters - 1 } }
        : { delayMs: heroGapMs, next: { action: campaign.actions.length === 0 ? 0 : (action + 1) % campaign.actions.length, characters: 0, phase: "typing" } };
    case "typing":
      return characters < actionOf(campaign, frame).length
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
  const action = actionOf(campaign, frame);
  return [campaign.lead.trim(), action.slice(0, charactersOf(action, frame.characters))].filter((part) => part !== "").join(" ");
}
