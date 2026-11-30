// spec/backend/walletSignIn.md, "A sign-in challenge names one wallet, lasts five minutes and is used at most once"; spec/backend/walletSignIn.md, "Wallet sign-in starts on; turning it on needs a GitHub session; turning it off works from either session and ends every wallet session"
export const writes = [
  "wallet_sign_in_challenges",
  "wallet_sessions",
  "wallet_sign_in_off",
] as const;
