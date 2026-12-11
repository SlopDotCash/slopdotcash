// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {HumanCheckDeposits} from "../src/HumanCheckDeposits.sol";
import {DeployHumanCheckDeposits} from "../script/DeployHumanCheckDeposits.sol";
import {DeployHumanCheckDepositsBase} from "../script/DeployHumanCheckDepositsBase.s.sol";
import {DeployHumanCheckDepositsBaseSepolia} from "../script/DeployHumanCheckDepositsBaseSepolia.s.sol";
import {HumanCheckToken} from "./HumanCheckToken.sol";

interface HumanCheckDeployVm {
    function chainId(uint256) external;
    function etch(address, bytes calldata) external;
    function expectRevert(bytes calldata) external;
    function expectEmit(bool, bool, bool, bool, address) external;
    function getNonce(address) external view returns (uint64);
    function computeCreateAddress(address, uint256) external pure returns (address);
}

// spec/contracts/humanCheckDeposits.md, "Deployment fixes the token and fee wallet, names a resolver apart from the owner, and starts with deposits paused"
contract HumanCheckDepositsDeployTest {
    HumanCheckDeployVm internal constant vm =
        HumanCheckDeployVm(address(uint160(uint256(keccak256("hevm cheat code")))));

    address internal constant OWNER = address(0xA11CE);
    address internal constant RESOLVER = address(0x5E501);
    address internal constant TEST_FEE_WALLET = address(0xFEE0);
    address internal constant PRODUCTION_FEE_WALLET = 0x8f77C37D8650776bFe73c9b12B15209eE15D9b86;
    address internal constant BASE_USDC = 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913;
    address internal constant BASE_SEPOLIA_USDC = 0x036CbD53842c5426634e7929541eC2318f3dCF7e;

    event HumanCheckDepositsDeployed(
        uint256 indexed chainId,
        address indexed deposits,
        address token,
        address feeWallet,
        address owner,
        address resolver
    );

    DeployHumanCheckDeposits internal base;
    DeployHumanCheckDeposits internal sepolia;

    function setUp() public {
        base = new DeployHumanCheckDepositsBase();
        sepolia = new DeployHumanCheckDepositsBaseSepolia();
        bytes memory code = address(new HumanCheckToken()).code;
        vm.etch(BASE_USDC, code);
        vm.etch(BASE_SEPOLIA_USDC, code);
    }

    function refusal(string memory reason) internal pure returns (bytes memory) {
        return abi.encodeWithSignature("Error(string)", reason);
    }

    function test_EachScriptNamesItsOwnChainAndUsdc() public view {
        require(base.chainId() == 8453 && sepolia.chainId() == 84532, "chain ids");
        require(base.token() == BASE_USDC && sepolia.token() == BASE_SEPOLIA_USDC, "usdc");
    }

    function test_BaseDeploysPausedToTheProductionFeeWallet() public {
        vm.chainId(8453);
        HumanCheckDeposits deposits = base.deploy(OWNER, RESOLVER, address(0));
        require(deposits.feeWallet() == PRODUCTION_FEE_WALLET && deposits.token() == BASE_USDC, "immutables");
        require(deposits.owner() == OWNER && deposits.resolver() == RESOLVER, "roles");
        require(deposits.depositsPaused() && deposits.pendingOwner() == address(0), "paused, no pending owner");
        vm.expectRevert(refusal("mainnet uses the production fee wallet"));
        base.deploy(OWNER, RESOLVER, TEST_FEE_WALLET);
    }

    function test_BaseSepoliaNeedsATestFeeWalletAndNeverTheProductionOne() public {
        vm.chainId(84532);
        vm.expectRevert(refusal("a test fee wallet is required"));
        sepolia.deploy(OWNER, RESOLVER, address(0));
        vm.expectRevert(refusal("the test network never uses the production fee wallet"));
        sepolia.deploy(OWNER, RESOLVER, PRODUCTION_FEE_WALLET);
        HumanCheckDeposits deposits = sepolia.deploy(OWNER, RESOLVER, TEST_FEE_WALLET);
        require(deposits.feeWallet() == TEST_FEE_WALLET && deposits.token() == BASE_SEPOLIA_USDC, "immutables");
        require(deposits.depositsPaused(), "paused");
    }

    function test_ReportsTheDeployedAddressAndValues() public {
        vm.chainId(84532);
        address next = vm.computeCreateAddress(tx.origin, vm.getNonce(tx.origin));
        vm.expectEmit(true, true, false, true, address(sepolia));
        emit HumanCheckDepositsDeployed(84532, next, BASE_SEPOLIA_USDC, TEST_FEE_WALLET, OWNER, RESOLVER);
        require(address(sepolia.deploy(OWNER, RESOLVER, TEST_FEE_WALLET)) == next, "reported address");
    }

    function test_EachScriptRefusesEveryOtherChain() public {
        uint256[5] memory others = [uint256(1), 31337, 4663, 46630, 84532];
        for (uint256 i = 0; i < others.length; i++) {
            vm.chainId(others[i]);
            vm.expectRevert(refusal("wrong chain"));
            base.deploy(OWNER, RESOLVER, address(0));
        }
        others[4] = 8453;
        for (uint256 i = 0; i < others.length; i++) {
            vm.chainId(others[i]);
            vm.expectRevert(refusal("wrong chain"));
            sepolia.deploy(OWNER, RESOLVER, TEST_FEE_WALLET);
        }
    }

    function test_RefusesMissingOrSharedRoles() public {
        vm.chainId(84532);
        vm.expectRevert(refusal("owner and resolver are required"));
        sepolia.deploy(address(0), RESOLVER, TEST_FEE_WALLET);
        vm.expectRevert(refusal("owner and resolver are required"));
        sepolia.deploy(OWNER, address(0), TEST_FEE_WALLET);
        vm.expectRevert(refusal("owner and resolver must differ"));
        sepolia.deploy(OWNER, OWNER, TEST_FEE_WALLET);
        vm.expectRevert(refusal("fee wallet must differ from owner and resolver"));
        sepolia.deploy(OWNER, RESOLVER, RESOLVER);
        vm.chainId(8453);
        vm.expectRevert(refusal("fee wallet must differ from owner and resolver"));
        base.deploy(PRODUCTION_FEE_WALLET, RESOLVER, address(0));
    }

    function test_RefusesAUsdcAddressWithoutCode() public {
        vm.etch(BASE_USDC, "");
        vm.chainId(8453);
        vm.expectRevert(refusal("token has no code"));
        base.deploy(OWNER, RESOLVER, address(0));
    }
}
