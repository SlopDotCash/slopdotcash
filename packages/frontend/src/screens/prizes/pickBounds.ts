// spec/settlement/prizePots.md, "A picks batch is refused with one fixed code"
const loginPattern = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/u;

function hasControl(text: string): boolean {
  for (const character of text) {
    const code = character.charCodeAt(0);
    if ((code < 32 && code !== 9 && code !== 10 && code !== 13) || code === 127) return true;
  }
  return false;
}

export function pickProblem(login: string, reason: string): string | undefined {
  if (!loginPattern.test(login.trim())) return "Enter each pick's GitHub login.";
  const length = Array.from(reason.trim()).length;
  if (length < 20 || length > 500 || hasControl(reason) || /[\r\n]/u.test(reason)) return "Each pick needs a public reason of 20 to 500 characters on one line.";
  return undefined;
}
