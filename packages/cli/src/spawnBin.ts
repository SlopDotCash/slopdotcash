function quoteCmdArg(arg: string): string {
  if (/[\r\n\0]/u.test(arg)) throw new Error("command argument contains a control character that cannot be passed through cmd.exe");
  if (arg === "") return '""';
  if (!/[\s"&|<>^%()!,;=]/u.test(arg)) return arg;
  const escaped = arg.replace(/(\\*)"/gu, '$1$1\\"').replace(/(\\+)$/u, "$1$1");
  return `"${escaped.replace(/%/gu, '"^%"')}"`;
}

export interface BinSpawn {
  readonly command: string;
  readonly args: string[];
  readonly shell: boolean;
}

export function binSpawn(bin: string, args: readonly string[], platform: string = process.platform): BinSpawn {
  if (platform !== "win32" || !/\.(?:cmd|bat)$/iu.test(bin)) {
    return { command: bin, args: [...args], shell: false };
  }
  return { command: quoteCmdArg(bin), args: args.map(quoteCmdArg), shell: true };
}
