// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;
import {IReferralToken} from "../src/ReferralDistributor.sol";

/// @dev Test token with a pause switch and ERC-20 Transfer events, standing in for SLOP when the fee
/// converter funds the distribution distributor and reconciles the transfer from its receipt. It is never a
/// real asset.
contract MockPausableToken is IReferralToken {
    event Transfer(address indexed from, address indexed to, uint256 value);

    string public constant name = "Slop Test Distribution Token";
    string public constant symbol = "tSLOP";
    uint8 public constant decimals = 18;
    uint256 public totalSupply;
    mapping(address => uint256) public balanceOf;
    bool public paused;

    function mint(address to, uint256 amount) external {
        totalSupply += amount;
        balanceOf[to] += amount;
        emit Transfer(address(0), to, amount);
    }

    function setPaused(bool value) external {
        paused = value;
    }

    function transfer(address to, uint256 amount) external returns (bool) {
        balanceOf[msg.sender] -= amount;
        balanceOf[to] += amount;
        emit Transfer(msg.sender, to, amount);
        return true;
    }
}
