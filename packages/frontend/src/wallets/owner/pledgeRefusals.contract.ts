// spec/frontend/vaultLocks.md, "A vault with month locks refuses a withdrawal into its locked funds before the wallet is asked, and Slop's own guard applies only to a vault without them"; spec/frontend/monthLock.md, "A failed transaction locks or releases nothing, an included lock waits for the finalized read before the card shows it, and an included release lowers the shown total at once"
import { PLEDGE_ERROR_SELECTORS } from "@repo/settlement/chain/evm/abi";
import { vectors } from "../../kernels/vectors.ts";
import { lockRefusal } from "./pledgeRefusals.ts";

const invalidInput = "The months changed while the lock was sent, for example at the start of a new month. Review the lock again.";
const selector = PLEDGE_ERROR_SELECTORS.InvalidInput;

export const onlyAWholeSelectorOrErrorNameNamesALockRefusal = vectors<string, string | undefined>(
  [
    [`execution reverted with data: ${selector}`, invalidInput],
    [`execution reverted: InvalidInput()`, invalidInput],
    [`execution reverted, from ${selector}${"0".repeat(32)}`, undefined],
    [`execution reverted: InvalidInputValue()`, undefined],
    [`execution reverted: MyInvalidInput()`, undefined],
  ],
  lockRefusal,
);
