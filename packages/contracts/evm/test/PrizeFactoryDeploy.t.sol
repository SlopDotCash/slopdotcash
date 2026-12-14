// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {AwardRule, PrizeFactory, PrizeVault} from "../src/PrizeVault.sol";
import {DeployPrizeFactory} from "../script/DeployPrizeFactory.s.sol";

interface PrizeDeployVm {
    function chainId(uint256) external;
    function etch(address, bytes calldata) external;
    function expectRevert(bytes calldata) external;
    function expectRevert(bytes4) external;
    function expectEmit(bool, bool, bool, bool, address) external;
    function getNonce(address) external view returns (uint64);
    function computeCreateAddress(address, uint256) external pure returns (address);
    function envOr(string calldata, string calldata) external view returns (string memory);
    function createSelectFork(string calldata) external returns (uint256);
    function skip(bool) external;
    function record() external;
    function accesses(address) external returns (bytes32[] memory reads, bytes32[] memory writes);
    function load(address, bytes32) external view returns (bytes32);
    function store(address, bytes32, bytes32) external;
    function prank(address) external;
    function startPrank(address) external;
    function stopPrank() external;
    function warp(uint256) external;
    function addr(uint256) external pure returns (address);
    function sign(uint256, bytes32) external pure returns (uint8, bytes32, bytes32);
}

interface ForkToken {
    function balanceOf(address) external view returns (uint256);
    function approve(address, uint256) external returns (bool);
    function decimals() external view returns (uint8);
}

/// @dev The prize factory deployment script: the chain's own stablecoin only, refusals, read-back, and a full
/// prize lifecycle on a fork of Base and of Robinhood Chain with the real token when an RPC URL is set.
contract PrizeFactoryDeployTest {
    PrizeDeployVm internal constant vm = PrizeDeployVm(address(uint160(uint256(keccak256("hevm cheat code")))));

    address internal constant BASE_USDC = 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913;
    address internal constant ROBINHOOD_USDG = 0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168;
    address internal constant OLD_FEE_RECIPIENT = 0x8f77C37D8650776bFe73c9b12B15209eE15D9b86;
    address internal constant REGISTRAR = address(0x5E61);
    address internal constant FEES = address(0xFEE5);
    address internal constant SPONSOR = address(0x5B0750);
    uint256 internal constant AUTHORITY_KEY = 0xA77E57;
    uint256 internal constant SPLIT_KEY = 0x5917E5;
    uint256 internal constant WALLET_ONE_KEY = 0x1111;
    uint256 internal constant WALLET_TWO_KEY = 0x2222;

    event PrizeFactoryDeployed(
        uint256 indexed chainId,
        address indexed factory,
        address stablecoin,
        address registrar,
        address identityAuthority,
        address splitSigner,
        address feeRecipient,
        uint64 bindingDelay
    );
    event log_named_uint(string key, uint256 val);

    function refusal(string memory reason) internal pure returns (bytes memory) {
        return abi.encodeWithSignature("Error(string)", reason);
    }

    function authority() internal pure returns (address) {
        return vm.addr(AUTHORITY_KEY);
    }

    function signer() internal pure returns (address) {
        return vm.addr(SPLIT_KEY);
    }

    function test_NamesEachChainsStablecoin() public {
        DeployPrizeFactory script = new DeployPrizeFactory();
        require(script.stablecoin(8453) == BASE_USDC, "base usdc");
        require(script.stablecoin(4663) == ROBINHOOD_USDG, "robinhood usdg");
        require(script.OLD_FEE_RECIPIENT() == OLD_FEE_RECIPIENT, "old fee recipient");
    }

    function test_DeploysWithOnlyTheChainsStablecoin() public {
        checkDeploys(8453, BASE_USDC, ROBINHOOD_USDG);
        checkDeploys(4663, ROBINHOOD_USDG, BASE_USDC);
    }

    function checkDeploys(uint256 chain, address token, address other) internal {
        vm.chainId(chain);
        vm.etch(token, hex"00");
        vm.etch(REGISTRAR, hex"00");
        DeployPrizeFactory script = new DeployPrizeFactory();
        PrizeFactory factory = script.deploy(REGISTRAR, authority(), signer(), FEES, 0);
        require(factory.registrar() == REGISTRAR, "registrar");
        require(factory.identityAuthority() == authority(), "identity authority");
        require(factory.splitSigner() == signer(), "split signer");
        require(factory.feeRecipient() == FEES, "fee recipient");
        require(!factory.frozen(), "not frozen");
        require(factory.bindingDelay() == 0, "binding delay");
        require(factory.pendingIdentityAuthority() == address(0), "no pending rotation");
        require(factory.allowedToken(token), "stablecoin allowed");
        require(!factory.allowedToken(other), "other chain's stablecoin refused");
        require(!factory.allowedToken(OLD_FEE_RECIPIENT), "nothing else allowed");
    }

    function test_ReadsBackANonzeroBindingDelay() public {
        vm.chainId(8453);
        vm.etch(BASE_USDC, hex"00");
        vm.etch(REGISTRAR, hex"00");
        DeployPrizeFactory script = new DeployPrizeFactory();
        require(script.deploy(REGISTRAR, authority(), signer(), FEES, 14 days).bindingDelay() == 14 days, "delay");
    }

    function test_ReportsTheDeployedAddressAndValues() public {
        vm.chainId(4663);
        vm.etch(ROBINHOOD_USDG, hex"00");
        vm.etch(REGISTRAR, hex"00");
        DeployPrizeFactory script = new DeployPrizeFactory();
        address next = vm.computeCreateAddress(tx.origin, vm.getNonce(tx.origin));
        vm.expectEmit(true, true, false, true, address(script));
        emit PrizeFactoryDeployed(4663, next, ROBINHOOD_USDG, REGISTRAR, authority(), signer(), FEES, 0);
        require(
            address(script.deploy(REGISTRAR, authority(), signer(), FEES, 0)) == next,
            "reported address is the deployment"
        );
    }

    function test_RefusesEveryOtherChain() public {
        DeployPrizeFactory script = new DeployPrizeFactory();
        uint256[5] memory others = [uint256(1), 31337, 46630, 84532, 10];
        for (uint256 i = 0; i < others.length; i++) {
            vm.chainId(others[i]);
            vm.expectRevert(refusal("unsupported chain"));
            script.deploy(REGISTRAR, authority(), signer(), FEES, 0);
        }
    }

    function test_RefusesTheOldFeeRecipient() public {
        vm.chainId(8453);
        vm.etch(BASE_USDC, hex"00");
        vm.etch(REGISTRAR, hex"00");
        DeployPrizeFactory script = new DeployPrizeFactory();
        vm.expectRevert(refusal("old fee recipient"));
        script.deploy(REGISTRAR, authority(), signer(), OLD_FEE_RECIPIENT, 0);
    }

    function test_RefusesAStablecoinWithNoCode() public {
        vm.chainId(8453);
        DeployPrizeFactory script = new DeployPrizeFactory();
        vm.expectRevert(refusal("stablecoin has no code"));
        script.deploy(REGISTRAR, authority(), signer(), FEES, 0);
    }

    function test_RefusesABindingDelayAbove14Days() public {
        vm.chainId(8453);
        vm.etch(BASE_USDC, hex"00");
        vm.etch(REGISTRAR, hex"00");
        DeployPrizeFactory script = new DeployPrizeFactory();
        vm.expectRevert(refusal("binding delay above 14 days"));
        script.deploy(REGISTRAR, authority(), signer(), FEES, 14 days + 1);
    }

    function test_RefusesARegistrarWithNoCode() public {
        vm.chainId(8453);
        vm.etch(BASE_USDC, hex"00");
        DeployPrizeFactory script = new DeployPrizeFactory();
        vm.expectRevert(refusal("registrar must be a contract"));
        script.deploy(REGISTRAR, authority(), signer(), FEES, 0);
        vm.etch(REGISTRAR, hex"00");
        require(script.deploy(REGISTRAR, authority(), signer(), FEES, 0).registrar() == REGISTRAR, "deployed");
    }

    function test_RefusesMissingOrSharedKeys() public {
        vm.chainId(8453);
        vm.etch(BASE_USDC, hex"00");
        vm.etch(REGISTRAR, hex"00");
        DeployPrizeFactory script = new DeployPrizeFactory();
        vm.expectRevert(refusal("keys are required"));
        script.deploy(address(0), authority(), signer(), FEES, 0);
        vm.expectRevert(refusal("keys are required"));
        script.deploy(REGISTRAR, address(0), signer(), FEES, 0);
        vm.expectRevert(refusal("keys are required"));
        script.deploy(REGISTRAR, authority(), address(0), FEES, 0);
        vm.expectRevert(refusal("keys are required"));
        script.deploy(REGISTRAR, authority(), signer(), address(0), 0);
        vm.expectRevert(refusal("keys must differ"));
        script.deploy(REGISTRAR, REGISTRAR, signer(), FEES, 0);
        vm.expectRevert(refusal("keys must differ"));
        script.deploy(REGISTRAR, authority(), signer(), REGISTRAR, 0);
        vm.expectRevert(refusal("keys must differ"));
        script.deploy(REGISTRAR, authority(), signer(), authority(), 0);
        vm.expectRevert(refusal("keys must differ"));
        script.deploy(REGISTRAR, authority(), authority(), FEES, 0);
        vm.expectRevert(refusal("keys must differ"));
        script.deploy(REGISTRAR, authority(), signer(), signer(), 0);
        vm.expectRevert(refusal("keys must differ"));
        script.deploy(REGISTRAR, authority(), REGISTRAR, FEES, 0);
    }

    function test_RefusesItsOwnAddressAsAKeyAndOnRotation() public {
        address[] memory allowed = new address[](0);
        address self = vm.computeCreateAddress(address(this), vm.getNonce(address(this)));
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        new PrizeFactory(self, authority(), signer(), FEES, 0, allowed);
        self = vm.computeCreateAddress(address(this), vm.getNonce(address(this)));
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        new PrizeFactory(REGISTRAR, self, signer(), FEES, 0, allowed);
        self = vm.computeCreateAddress(address(this), vm.getNonce(address(this)));
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        new PrizeFactory(REGISTRAR, authority(), self, FEES, 0, allowed);
        self = vm.computeCreateAddress(address(this), vm.getNonce(address(this)));
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        new PrizeFactory(REGISTRAR, authority(), signer(), self, 0, allowed);
        PrizeFactory factory = new PrizeFactory(REGISTRAR, authority(), signer(), FEES, 0, allowed);
        vm.startPrank(REGISTRAR);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        factory.proposeRegistrar(address(factory));
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        factory.proposeIdentityAuthority(address(factory));
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        factory.proposeSplitSigner(address(factory));
        vm.stopPrank();
    }

    function test_ForkBaseLifecycleWithRealUsdc() public {
        lifecycle("BASE_RPC_URL", 8453, BASE_USDC, ROBINHOOD_USDG);
    }

    function test_ForkRobinhoodLifecycleWithRealUsdg() public {
        lifecycle("ROBINHOOD_RPC_URL", 4663, ROBINHOOD_USDG, BASE_USDC);
    }

    function lifecycle(string memory rpcKey, uint256 chain, address token, address other) internal {
        string memory url = vm.envOr(rpcKey, string(""));
        if (bytes(url).length == 0) {
            vm.skip(true);
            return;
        }
        vm.createSelectFork(url);
        require(block.chainid == chain, "fork chain");
        vm.etch(REGISTRAR, hex"00");
        emit log_named_uint("fork block", block.number);
        require(ForkToken(token).decimals() == 6, "six decimals");
        DeployPrizeFactory script = new DeployPrizeFactory();
        PrizeFactory factory = script.deploy(REGISTRAR, authority(), signer(), FEES, 0);

        uint64 start = uint64(block.timestamp);
        uint64 windowEnd = start + 7 days;
        uint64 payoutDeadline = windowEnd + 14 days;
        vm.prank(SPONSOR);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        factory.createPrize(keccak256("other"), other, start, windowEnd, payoutDeadline, AwardRule.Split, 1000e6);

        uint256[3] memory before = [
            ForkToken(token).balanceOf(FEES),
            ForkToken(token).balanceOf(vm.addr(WALLET_ONE_KEY)),
            ForkToken(token).balanceOf(vm.addr(WALLET_TWO_KEY))
        ];
        dealToken(token, SPONSOR, 1000e6);
        vm.prank(SPONSOR);
        PrizeVault vault = PrizeVault(
            factory.createPrize(keccak256("fork"), token, start, windowEnd, payoutDeadline, AwardRule.Split, 1000e6)
        );
        vm.startPrank(SPONSOR);
        require(ForkToken(token).approve(address(vault), 1000e6), "approve");
        vault.deposit(1000e6);
        vm.stopPrank();
        require(vault.freeBalance() == 1000e6, "funded");

        vm.prank(SPONSOR);
        vm.expectRevert(PrizeVault.Locked.selector);
        vault.withdrawUnused(1);

        vm.warp(windowEnd);
        PrizeVault.PrizeAward[][] memory chunks = new PrizeVault.PrizeAward[][](1);
        chunks[0] = new PrizeVault.PrizeAward[](2);
        chunks[0][0] = PrizeVault.PrizeAward(1, 300e6, bytes32(uint256(1)));
        chunks[0][1] = PrizeVault.PrizeAward(2, 200e6, bytes32(uint256(2)));
        bytes32 root = keccak256(abi.encodePacked(vault.awardRoot(chunks[0])));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(SPLIT_KEY, vault.splitDigest(root, 500e6, 2, 1));
        vault.proposeSplit(chunks, abi.encodePacked(r, s, v));
        vm.warp(block.timestamp + 72 hours);
        vault.commitSplitChunk(0, chunks[0]);

        bind(vault, 1, WALLET_ONE_KEY);
        bind(vault, 2, WALLET_TWO_KEY);
        vault.pay(vault.awardId(bytes32(uint256(1))), 1);
        vault.pay(vault.awardId(bytes32(uint256(2))), 1);

        vm.prank(SPONSOR);
        vm.expectRevert(PrizeVault.Locked.selector);
        vault.withdrawUnused(500e6);
        vm.warp(payoutDeadline);
        vm.prank(SPONSOR);
        vault.withdrawUnused(500e6);
        vault.claimFees();

        ForkToken t = ForkToken(token);
        require(t.balanceOf(vm.addr(WALLET_ONE_KEY)) - before[1] == 294e6, "first recipient net of 2%");
        require(t.balanceOf(vm.addr(WALLET_TWO_KEY)) - before[2] == 196e6, "second recipient net of 2%");
        require(t.balanceOf(SPONSOR) == 490e6, "sponsor leftover net of 2%");
        require(t.balanceOf(FEES) - before[0] == 20e6, "fees to the factory's recipient");
        require(t.balanceOf(address(vault)) == 0, "vault empty");
        require(vault.freeBalance() == 0 && vault.accruedFees() == 0, "nothing left owed");
        require(vault.reservedPrincipal() == 0 && vault.reservedFees() == 0, "nothing reserved");
    }

    function bind(PrizeVault vault, uint64 actor, uint256 walletKey) internal {
        address wallet = vm.addr(walletKey);
        bytes32 claim = keccak256(abi.encode("claim", actor));
        uint64 expiresAt = uint64(block.timestamp + 1 days);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(walletKey, vault.bindingDigest(actor, wallet, 0, claim, expiresAt));
        vm.prank(authority());
        vault.bindDestination(actor, wallet, 0, claim, expiresAt, abi.encodePacked(r, s, v));
    }

    function dealToken(address token, address to, uint256 amount) internal {
        vm.record();
        ForkToken(token).balanceOf(to);
        (bytes32[] memory reads,) = vm.accesses(token);
        for (uint256 i = reads.length; i > 0; i--) {
            bytes32 slot = reads[i - 1];
            bytes32 previous = vm.load(token, slot);
            vm.store(token, slot, bytes32(amount));
            (bool ok, bytes memory result) = token.staticcall(abi.encodeCall(ForkToken.balanceOf, (to)));
            if (ok && result.length == 32 && abi.decode(result, (uint256)) == amount) return;
            vm.store(token, slot, previous);
        }
        revert("balance slot not found");
    }
}
