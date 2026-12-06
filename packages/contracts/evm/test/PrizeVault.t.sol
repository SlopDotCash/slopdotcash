// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {IERC20} from "../src/ProjectEscrow.sol";
import {AwardRule, PrizeFactory, PrizeVault, PrizeVaultDeployer} from "../src/PrizeVault.sol";
import {WideToken} from "./WideToken.sol";

interface PrizeVm {
    function prank(address) external;
    function startPrank(address) external;
    function stopPrank() external;
    function warp(uint256) external;
    function deal(address, uint256) external;
    function expectRevert(bytes4) external;
    function expectEmit(bool, bool, bool, bool, address) external;
    function addr(uint256) external pure returns (address);
    function sign(uint256, bytes32) external pure returns (uint8, bytes32, bytes32);
}

contract FeeToken is WideToken {
    constructor() WideToken(6) {}

    function transferFrom(address from, address to, uint256 amount) external override returns (bool) {
        allowance[from][msg.sender] -= amount;
        balanceOf[from] -= amount;
        balanceOf[to] += amount - 1;
        return true;
    }
}

abstract contract PrizeBase {
    PrizeVm internal constant vm = PrizeVm(address(uint160(uint256(keccak256("hevm cheat code")))));
    event Deposited(address indexed depositor, uint128 amount);

    uint256 internal constant AUTHORITY_KEY = 0xA11CE;
    uint256 internal constant SPLIT_KEY = 0x5917;
    address internal registrar = address(0x4E6);
    address internal authority = vm.addr(AUTHORITY_KEY);
    address internal splitSigner = vm.addr(SPLIT_KEY);
    address internal feeRecipient = address(0xFEE);
    address internal sponsor = address(0x5B0);
    address internal depositor = address(0xDE9);
    uint64 internal constant BINDING_DELAY = 2 days;
    bytes32 internal constant PRIZE_ID = keccak256("prize-1");
    uint64 internal windowStart;
    uint64 internal windowEnd;
    uint64 internal payoutDeadline;
    PrizeFactory internal factory;
    WideToken internal usdc;

    function setUp() public virtual {
        vm.warp(1_800_000_000);
        usdc = new WideToken(6);
        address[] memory tokens = new address[](1);
        tokens[0] = address(usdc);
        factory = new PrizeFactory(registrar, authority, splitSigner, feeRecipient, BINDING_DELAY, tokens);
        windowStart = uint64(block.timestamp) + 1 days;
        windowEnd = windowStart + 30 days;
        payoutDeadline = windowEnd + 30 days;
    }

    function createPrize(AwardRule rule) internal returns (PrizeVault) {
        vm.prank(sponsor);
        return
            PrizeVault(
                factory.createPrize(PRIZE_ID, address(usdc), windowStart, windowEnd, payoutDeadline, rule, 1000e6)
            );
    }

    function fund(address who, uint128 amount) internal {
        usdc.mint(who, amount);
        address vault = factory.vaults(sponsor, PRIZE_ID);
        vm.prank(who);
        usdc.approve(vault, amount);
    }
}

contract PrizeVaultTest is PrizeBase {
    constructor() {
        setUp();
    }

    function eq(uint256 x, uint256 y) private pure {
        require(x == y, "neq");
    }

    function eq(address x, address y) private pure {
        require(x == y, "neq");
    }

    function eq(bytes32 x, bytes32 y) private pure {
        require(x == y, "neq");
    }

    function yes(bool v) private pure {
        require(v, "false");
    }

    function test_createPrize_recordsTerms() public {
        PrizeVault vault = createPrize(AwardRule.Split);
        eq(factory.vaults(sponsor, PRIZE_ID), address(vault));
        eq(address(vault.factory()), address(factory));
        eq(vault.prizeId(), PRIZE_ID);
        eq(address(vault.token()), address(usdc));
        eq(vault.owner(), sponsor);
        eq(vault.feeRecipient(), feeRecipient);
        eq(vault.bindingDelay(), BINDING_DELAY);
        eq(vault.windowStart(), windowStart);
        eq(vault.windowEnd(), windowEnd);
        eq(vault.payoutDeadline(), payoutDeadline);
        eq(uint256(uint8(vault.rule())), 0);
        eq(vault.statedAmount(), 1000e6);
        eq(vault.identityAuthority(), authority);
        eq(vault.splitSigner(), splitSigner);
        eq(address(factory.deployer().factory()), address(factory));
        yes(vault.domainSeparator() != bytes32(0));
    }

    function test_createPrize_rejectsDuplicateId() public {
        createPrize(AwardRule.Split);
        vm.prank(sponsor);
        vm.expectRevert(PrizeFactory.DuplicatePrize.selector);
        factory.createPrize(PRIZE_ID, address(usdc), windowStart, windowEnd, payoutDeadline, AwardRule.Split, 1);
    }

    function test_createPrize_idsArePerOwner() public {
        address squatter = address(0xBADBAD);
        vm.prank(squatter);
        address squatted = factory.createPrize(
            PRIZE_ID, address(usdc), windowStart, windowEnd, payoutDeadline, AwardRule.SponsorPicks, 1
        );
        PrizeVault vault = createPrize(AwardRule.Split);
        eq(PrizeVault(squatted).owner(), squatter);
        eq(vault.owner(), sponsor);
        eq(factory.vaults(squatter, PRIZE_ID), squatted);
        eq(factory.vaults(sponsor, PRIZE_ID), address(vault));
        eq(factory.vaults(address(0xD00D), PRIZE_ID), address(0));
        yes(squatted != address(vault));
    }

    function test_deployer_onlyFactoryDeploys() public {
        PrizeVaultDeployer deployer = factory.deployer();
        vm.expectRevert(PrizeVault.Unauthorized.selector);
        deployer.deploy(PRIZE_ID, address(usdc), sponsor, windowStart, windowEnd, payoutDeadline, AwardRule.Split, 1);
    }

    function test_createPrize_rejectsTokenNotAllowed() public {
        WideToken other = new WideToken(6);
        vm.prank(sponsor);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        factory.createPrize(PRIZE_ID, address(other), windowStart, windowEnd, payoutDeadline, AwardRule.Split, 1);
    }

    function test_createPrize_rejectsDeadlineUnder14Days() public {
        vm.prank(sponsor);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        factory.createPrize(
            PRIZE_ID, address(usdc), windowStart, windowEnd, windowEnd + 14 days - 1, AwardRule.Split, 1
        );
    }

    function test_createPrize_rejectsDeadlineOver90Days() public {
        vm.prank(sponsor);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        factory.createPrize(
            PRIZE_ID, address(usdc), windowStart, windowEnd, windowEnd + 90 days + 1, AwardRule.Split, 1
        );
    }

    function test_createPrize_acceptsDeadlineBounds() public {
        vm.startPrank(sponsor);
        factory.createPrize(
            bytes32(uint256(1)), address(usdc), windowStart, windowEnd, windowEnd + 14 days, AwardRule.Split, 1
        );
        factory.createPrize(
            bytes32(uint256(2)), address(usdc), windowStart, windowEnd, windowEnd + 90 days, AwardRule.Split, 1
        );
        vm.stopPrank();
    }

    function test_createPrize_rejectsWindowEndNotAfterStart() public {
        vm.prank(sponsor);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        factory.createPrize(
            PRIZE_ID, address(usdc), windowStart, windowStart, windowStart + 30 days, AwardRule.Split, 1
        );
    }

    function test_createPrize_rejectsZeroStatedAmount() public {
        vm.prank(sponsor);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        factory.createPrize(PRIZE_ID, address(usdc), windowStart, windowEnd, payoutDeadline, AwardRule.Split, 0);
    }

    function test_deposit_anyoneBeforeWindowEnd() public {
        PrizeVault vault = createPrize(AwardRule.SponsorPicks);
        fund(depositor, 500e6);
        vm.expectEmit(true, false, false, true, address(vault));
        emit Deposited(depositor, 500e6);
        vm.prank(depositor);
        vault.deposit(500e6);
        eq(vault.freeBalance(), 500e6);
        eq(vault.totalDeposited(), 500e6);
        eq(usdc.balanceOf(address(vault)), 500e6);
    }

    function test_deposit_revertsAtWindowEnd() public {
        PrizeVault vault = createPrize(AwardRule.Split);
        fund(depositor, 1e6);
        vm.warp(windowEnd);
        vm.prank(depositor);
        vm.expectRevert(PrizeVault.WindowClosed.selector);
        vault.deposit(1e6);
    }

    function test_deposit_revertsOnZeroAndNativeValue() public {
        PrizeVault vault = createPrize(AwardRule.Split);
        fund(depositor, 1e6);
        vm.deal(depositor, 1 ether);
        vm.startPrank(depositor);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        vault.deposit(0);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        vault.deposit{value: 1}(1e6);
        vm.stopPrank();
    }

    function test_deposit_revertsOnFeeOnTransferToken() public {
        FeeToken bad = new FeeToken();
        vm.prank(registrar);
        factory.setAllowedToken(address(bad), true);
        vm.prank(sponsor);
        PrizeVault vault = PrizeVault(
            factory.createPrize(
                keccak256("bad"), address(bad), windowStart, windowEnd, payoutDeadline, AwardRule.Split, 1
            )
        );
        bad.mint(depositor, 10e6);
        vm.startPrank(depositor);
        bad.approve(address(vault), 10e6);
        vm.expectRevert(PrizeVault.TransferFailed.selector);
        vault.deposit(10e6);
        vm.stopPrank();
    }

    function test_factory_constructorRejectsZeroOrSharedKeys() public {
        address[] memory none = new address[](0);
        address[4] memory k = [address(0xAA), address(0xBB), address(0xCC), address(0xDD)];
        for (uint256 i; i < 4; ++i) {
            address[4] memory z = [k[0], k[1], k[2], k[3]];
            z[i] = address(0);
            vm.expectRevert(PrizeVault.InvalidInput.selector);
            new PrizeFactory(z[0], z[1], z[2], z[3], 1, none);
            for (uint256 j; j < 4; ++j) {
                if (i == j) continue;
                address[4] memory d = [k[0], k[1], k[2], k[3]];
                d[j] = d[i];
                vm.expectRevert(PrizeVault.InvalidInput.selector);
                new PrizeFactory(d[0], d[1], d[2], d[3], 1, none);
            }
        }
        new PrizeFactory(k[0], k[1], k[2], k[3], 1, none);
    }

    function test_factory_bindingDelayBounds() public {
        address[] memory none = new address[](0);
        new PrizeFactory(address(0xAA), address(0xBB), address(0xDD), address(0xCC), 14 days, none);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        new PrizeFactory(address(0xAA), address(0xBB), address(0xDD), address(0xCC), 14 days + 1, none);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        new PrizeFactory(address(0xAA), address(0xBB), address(0xDD), address(0xCC), 30 days + 1, none);
    }

    function test_setAllowedToken_onlyRegistrar() public {
        WideToken other = new WideToken(6);
        vm.expectRevert(PrizeVault.Unauthorized.selector);
        factory.setAllowedToken(address(other), true);
        vm.prank(registrar);
        factory.setAllowedToken(address(other), true);
        yes(factory.allowedToken(address(other)));
    }

    function test_identityRotation_delayedSevenDays() public {
        address next = address(0x4E7);
        vm.prank(registrar);
        factory.proposeIdentityAuthority(next);
        vm.warp(block.timestamp + 7 days - 1);
        vm.expectRevert(PrizeVault.RotationNotReady.selector);
        factory.executeIdentityAuthorityRotation();
        vm.warp(block.timestamp + 1);
        factory.executeIdentityAuthorityRotation();
        eq(factory.identityAuthority(), next);
    }
}
