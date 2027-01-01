import { cn } from "./cn.ts";

export const popover = "z-modal rounded-md border border-border bg-popover text-popover-foreground shadow-panel";

export const overlay = "fixed inset-0 z-modal bg-foreground/50 dark:bg-background/80";

export const panel = cn(popover, "fixed top-1/2 left-1/2 flex max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md -translate-1/2 flex-col gap-4 overflow-y-auto rounded-lg p-6 outline-none");

export const heading = "text-base leading-none font-semibold";

export const description = "text-sm text-muted-foreground";
