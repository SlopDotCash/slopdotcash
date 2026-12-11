// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;
import {MockReferralToken} from "./MockReferralToken.sol";

/// @dev Test token with a pause switch, standing in for SLOP when the fee converter's distribution funding
/// reads the token's paused state. It is never a real asset.
contract MockPausableToken is MockReferralToken {
    bool public paused;

    function setPaused(bool value) external {
        paused = value;
    }
}
