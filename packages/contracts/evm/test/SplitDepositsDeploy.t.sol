// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {SplitDeposits} from "../src/SplitDeposits.sol";
import {DeploySplitDeposits} from "../script/DeploySplitDeposits.sol";
import {DeploySplitDepositsBase} from "../script/DeploySplitDepositsBase.s.sol";
import {DeploySplitDepositsRobinhood} from "../script/DeploySplitDepositsRobinhood.s.sol";

interface DepositsDeployVm {
    function chainId(uint256) external;
    function expectRevert(bytes calldata) external;
    function expectEmit(bool, bool, bool, bool, address) external;
    function getNonce(address) external view returns (uint64);
    function computeCreateAddress(address, uint256) external pure returns (address);
}

/// @dev The two mainnet deployment scripts: one fixed chain each, the fixed fee wallet, split and 45-day delay, refusals, and an
/// empty result with the named roles.
contract SplitDepositsDeployTest {
    DepositsDeployVm internal constant vm = DepositsDeployVm(address(uint160(uint256(keccak256("hevm cheat code")))));

    address internal constant OWNER = address(0xA11CE);
    address internal constant RESOLVER = address(0x5E501);
    address internal constant FEE_WALLET = 0x8f77C37D8650776bFe73c9b12B15209eE15D9b86;
    bytes32 internal constant RUNTIME_CODEHASH = 0xb1dd8da808c78a37773abb6c4b26abda68684e8f9da8d11c9cc033f2128851fc;

    event SplitDepositsDeployed(
        uint256 indexed chainId,
        address indexed deposits,
        address owner,
        address resolver,
        address feeWallet,
        uint64 reclaimDelay
    );

    DeploySplitDeposits internal base;
    DeploySplitDeposits internal robinhood;

    function setUp() public {
        base = new DeploySplitDepositsBase();
        robinhood = new DeploySplitDepositsRobinhood();
    }

    function refusal(string memory reason) internal pure returns (bytes memory) {
        return abi.encodeWithSignature("Error(string)", reason);
    }

    function test_EachScriptNamesItsOwnChain() public view {
        require(base.chainId() == 8453 && robinhood.chainId() == 4663, "chain ids");
        require(base.RECLAIM_DELAY() == 45 days && robinhood.RECLAIM_DELAY() == 45 days, "45-day delay");
    }

    function test_DeploysEmptyWithTheNamedRolesAndTheFixedDelay() public {
        checkDeploys(base, 8453);
        checkDeploys(robinhood, 4663);
    }

    function checkDeploys(DeploySplitDeposits script, uint256 chain) internal {
        vm.chainId(chain);
        SplitDeposits deposits = script.deploy(OWNER, RESOLVER);
        require(deposits.owner() == OWNER && deposits.resolver() == RESOLVER, "roles");
        require(deposits.pendingOwner() == address(0), "no pending owner");
        require(deposits.reclaimDelay() == 45 days, "delay");
        require(deposits.feeWallet() == FEE_WALLET && deposits.PROJECT_BPS() == 7_500, "split");
        require(deposits.depositCount() == 0 && !deposits.depositsPaused(), "empty and open");
        require(deposits.deposits(1).state == SplitDeposits.State.None, "no deposit");
        require(address(deposits).balance == 0, "holds no ETH");
    }

    function test_RunUsesTheRecordedRoles() public {
        vm.chainId(8453);
        SplitDeposits deposits = base.run();
        require(deposits.owner() == 0xbCA4736F59d03F07cFac9415A5936fECb06b2eA7, "owner");
        require(deposits.resolver() == 0xB3a6E36f23B74C870b56fE3CCE425a78a0a8f525, "resolver");
    }

    function test_ReportsTheDeployedAddressAndValues() public {
        vm.chainId(4663);
        // The broadcast inside the script deploys from the transaction sender, not from this test contract.
        address next = vm.computeCreateAddress(tx.origin, vm.getNonce(tx.origin));
        vm.expectEmit(true, true, false, true, address(robinhood));
        emit SplitDepositsDeployed(4663, next, OWNER, RESOLVER, FEE_WALLET, 45 days);
        require(address(robinhood.deploy(OWNER, RESOLVER)) == next, "reported address is the deployment");
    }

    function test_EachScriptRefusesEveryOtherChain() public {
        uint256[5] memory others = [uint256(1), 31337, 46630, 84532, 4663];
        for (uint256 i = 0; i < others.length; i++) {
            vm.chainId(others[i]);
            vm.expectRevert(refusal("wrong chain"));
            base.deploy(OWNER, RESOLVER);
        }
        others[4] = 8453;
        for (uint256 i = 0; i < others.length; i++) {
            vm.chainId(others[i]);
            vm.expectRevert(refusal("wrong chain"));
            robinhood.deploy(OWNER, RESOLVER);
        }
    }

    function test_RefusesMissingOrSharedRoles() public {
        vm.chainId(8453);
        vm.expectRevert(refusal("owner and resolver are required"));
        base.deploy(address(0), RESOLVER);
        vm.expectRevert(refusal("owner and resolver are required"));
        base.deploy(OWNER, address(0));
        vm.expectRevert(refusal("owner and resolver must differ"));
        base.deploy(OWNER, OWNER);
        vm.expectRevert(refusal("the fee wallet holds no role"));
        base.deploy(FEE_WALLET, RESOLVER);
        vm.expectRevert(refusal("the fee wallet holds no role"));
        base.deploy(OWNER, FEE_WALLET);
    }

    function test_PinsTheRuntimeCodeHashOnBothChains() public {
        vm.chainId(8453);
        SplitDeposits baseDeposits = base.deploy(OWNER, RESOLVER);
        require(address(baseDeposits).codehash == RUNTIME_CODEHASH, "base runtime code hash");
        vm.chainId(4663);
        SplitDeposits robinhoodDeposits = robinhood.deploy(OWNER, RESOLVER);
        require(address(robinhoodDeposits).codehash == RUNTIME_CODEHASH, "robinhood runtime code hash");
    }
}
