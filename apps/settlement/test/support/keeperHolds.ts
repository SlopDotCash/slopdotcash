export const holdsKey = "keeper-holds-test-key";

export interface TestHolds {
  held: string[] | undefined;
}

export function holdsBody(request: { readonly url: string; readonly headers: { get(name: string): string | null } }, holds: TestHolds): string | undefined {
  if (new URL(request.url).pathname !== "/api/v1/operator/payout-holds" || holds.held === undefined) return undefined;
  return request.headers.get("authorization") === `Bearer ${holdsKey}` ? JSON.stringify({ held: holds.held }) : undefined;
}
