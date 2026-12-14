// spec/slopbot/humanChecks.md, "A dispute holds the fee within the 72-hour window, and Slopbot decides it only when the case is obvious and its reading is confident and recorded"
const surplus = process.env.SURPLUS_API_KEY?.trim() ?? "";
const orbio = process.env.ORBIO_API_KEY?.trim() ?? "";

export const realProviderKeys = {
  ...(surplus === "" ? {} : { SURPLUS_API_KEY: surplus }),
  ...(orbio === "" ? {} : { ORBIO_API_KEY: orbio }),
};

export const hasRealProviderKey = surplus !== "" || orbio !== "";
