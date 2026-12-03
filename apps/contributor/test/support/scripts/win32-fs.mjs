import path from "./win32-path.mjs";

const realpathSync = (p) => path.resolve(p).replace(/^[a-z]/, (drive) => drive.toUpperCase());

export * from "node:fs";
export { default } from "node:fs";
export { realpathSync };
