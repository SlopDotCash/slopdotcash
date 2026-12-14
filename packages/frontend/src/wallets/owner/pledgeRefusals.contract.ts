// spec/frontend/vaultLocks.md, "A vault with month locks refuses a withdrawal into its locked funds before the wallet is asked, and Slop's own guard applies only to a vault without them"; spec/frontend/monthLock.md, "A failed transaction locks or releases nothing, an included lock waits for the finalized read before the card shows it, and an included release lowers the shown total at once"
import { vectors } from "../../kernels/vectors.ts";
import { contractError, lockRefusal } from "./pledgeRefusals.ts";

const invalidInput = { name: "InvalidInput", selector: "0x12345678" };

export const aNamedContractErrorIsRecognisedAndALongerIdentifierIsNot = vectors<unknown, boolean>([
  [{ name: "InvalidInput", message: "execution reverted" }, true],
  [{ shortMessage: "reverted with custom error 'InvalidInput()'" }, true],
  [{ data: "0x12345678" }, true],
  [{ data: `0x12345678${"0".repeat(64)}` }, true],
  [{ cause: { cause: { cause: { cause: { cause: { name: "InvalidInput" } } } } } }, true],
  [{ message: "InvalidInputValue from another contract" }, false],
  [{ message: "expected selector 0x12345678 was not returned" }, false],
  [{ name: "Error", message: "execution reverted" }, false],
], (caught) => contractError(caught, invalidInput));

export const aLockRefusalReadsTheErrorName = vectors<unknown, string | undefined>([
  [{ name: "InvalidInput", message: "execution reverted" }, "The months changed while the lock was sent, for example at the start of a new month. Review the lock again."],
  [{ message: "InvalidInputValue from another contract" }, undefined],
], lockRefusal);
