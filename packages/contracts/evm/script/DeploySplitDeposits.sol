// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {SplitDeposits} from "../src/SplitDeposits.sol";

interface SplitDepositsDeploymentVm {
    function envAddress(string calldata key) external returns (address);
    function startBroadcast() external;
    function stopBroadcast() external;
}

/// @notice Shared deployment of the split deposit contract behind the Slopbot card gate's stablecoin option. Signing comes from Foundry's keystore or an
/// external signer; the signer pays gas and holds no role unless the environment names it. Required public
/// addresses: SPLIT_DEPOSITS_OWNER (replaces the resolver, pauses new deposits; transferable in two
/// steps) and SPLIT_DEPOSITS_RESOLVER (settles each deposit to its payer or its split; the owner can
/// replace it). The fee wallet, the 75% project part and the 45-day reclaim delay are immutable and fixed
/// here, not read from the environment.
/// The deployment moves no tokens and activates nothing: the contract starts empty, keeps no token list, and
/// no Slop service reads it until its address is recorded in a separate reviewed change.
abstract contract DeploySplitDeposits {
    SplitDepositsDeploymentVm internal constant vm =
        SplitDepositsDeploymentVm(address(uint160(uint256(keccak256("hevm cheat code")))));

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
        return deploy(vm.envAddress("SPLIT_DEPOSITS_OWNER"), vm.envAddress("SPLIT_DEPOSITS_RESOLVER"));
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
