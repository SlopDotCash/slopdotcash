// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {SplitDeposits} from "../src/SplitDeposits.sol";

interface SplitDepositsDeploymentVm {
    function startBroadcast() external;
    function stopBroadcast() external;
}

/// @notice Shared deployment of the split deposit contract behind the stablecoin option of Slopbot's card gate.
/// Signing comes from Foundry's keystore or an external signer; the signer pays gas and holds no role. Every
/// value is fixed here and none is read from the environment: the owner and resolver, which can change later,
/// and the fee wallet, the 75% project part and the 45-day reclaim delay, which cannot. The deployment moves no
/// tokens and activates nothing: no Slop service reads it until its address is recorded in a separate change.
abstract contract DeploySplitDeposits {
    SplitDepositsDeploymentVm internal constant vm =
        SplitDepositsDeploymentVm(address(uint160(uint256(keccak256("hevm cheat code")))));

    /// @notice The S.P. operating wallet: replaces the resolver and pauses new deposits, nothing else.
    address public constant OWNER = 0xbCA4736F59d03F07cFac9415A5936fECb06b2eA7;
    /// @notice The submission-fee Worker's key: refunds or keeps, nothing else.
    address public constant RESOLVER = 0xB3a6E36f23B74C870b56fE3CCE425a78a0a8f525;
    address public constant FEE_WALLET = 0x8f77C37D8650776bFe73c9b12B15209eE15D9b86;
    uint64 public constant RECLAIM_DELAY = 45 days;

    event SplitDepositsDeployed(
        uint256 indexed chainId,
        address indexed deposits,
        address owner,
        address resolver,
        address feeWallet,
        uint64 reclaimDelay
    );

    /// @notice The only chain this script deploys on.
    function chainId() public pure virtual returns (uint256);

    function run() external returns (SplitDeposits) {
        return deploy(OWNER, RESOLVER);
    }

    /// @dev Separate from run() so the checks are testable without process-wide environment values.
    function deploy(address owner, address resolver) public returns (SplitDeposits deposits) {
        require(block.chainid == chainId(), "wrong chain");
        require(owner != address(0) && resolver != address(0), "owner and resolver are required");
        require(owner != resolver, "owner and resolver must differ");
        require(owner != FEE_WALLET && resolver != FEE_WALLET, "the fee wallet holds no role");
        vm.startBroadcast();
        deposits = new SplitDeposits(owner, resolver, FEE_WALLET, RECLAIM_DELAY);
        vm.stopBroadcast();
        require(deposits.owner() == owner && deposits.resolver() == resolver, "role mismatch");
        require(deposits.pendingOwner() == address(0), "unexpected pending owner");
        require(deposits.feeWallet() == FEE_WALLET && deposits.PROJECT_BPS() == 7_500, "split mismatch");
        require(deposits.reclaimDelay() == RECLAIM_DELAY, "delay mismatch");
        require(deposits.depositCount() == 0 && !deposits.depositsPaused(), "unexpected initial state");
        emit SplitDepositsDeployed(block.chainid, address(deposits), owner, resolver, FEE_WALLET, RECLAIM_DELAY);
    }
}
