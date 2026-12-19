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
  if (campaign.actions.length === 0 || !Number.isFinite(action)) return 0;
  const index = Math.trunc(action) % campaign.actions.length;
  return index < 0 ? index + campaign.actions.length : index;
}

function frameOf(campaign: Campaign, frame: CampaignFrame): CampaignFrame {
  const action = actionIndex(campaign, frame.action);
  const length = (campaign.actions[action] ?? "").length;
  const characters = Number.isNaN(frame.characters) ? 0 : Math.min(length, Math.max(0, Math.trunc(frame.characters)));
  const phase = frame.phase === "deleting" || frame.phase === "typing" ? frame.phase : "holding";
  return { action, characters, phase };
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
export function campaignTick(campaign: Campaign, input: CampaignFrame): CampaignTick {
  const frame = frameOf(campaign, input);
  switch (frame.phase) {
    case "holding":
      return { delayMs: heroHoldMs, next: { ...frame, phase: "deleting" } };
    case "deleting":
      return frame.characters > 0
        ? { delayMs: heroDeleteMs, next: { ...frame, characters: frame.characters - 1 } }
        : { delayMs: heroGapMs, next: { action: campaign.actions.length === 0 ? 0 : (frame.action + 1) % campaign.actions.length, characters: 0, phase: "typing" } };
    case "typing":
      return frame.characters < actionOf(campaign, frame).length
        ? { delayMs: heroTypeMs, next: { ...frame, characters: frame.characters + 1 } }
        : { delayMs: 1, next: { ...frame, phase: "holding" } };
    default:
      return { delayMs: 1, next: { ...frame, phase: "holding" } };
  }
}

/** @throws {never} */
export function animatedHeading(campaign: Campaign, input: CampaignFrame): string {
  const frame = frameOf(campaign, input);
  const shown = actionOf(campaign, frame).slice(0, frame.characters);
  const lead = campaign.lead.trim();
  return lead === "" || shown === "" ? `${lead}${shown}` : `${lead} ${shown}`;
}
