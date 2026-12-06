// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {AwardRule, PrizeFactory, PrizeVault} from "../src/PrizeVault.sol";
import {PrizeBindingBase} from "./PrizeBinding.t.sol";
import {PrizeVm} from "./PrizeVault.t.sol";
import {WideToken} from "./WideToken.sol";

contract PrizeRotationTest is PrizeBindingBase {
    uint256 internal constant NEXT_KEY = 0xA11CF;

    constructor() {
        setUp();
    }

    function next() internal pure returns (address) {
        return vm.addr(NEXT_KEY);
    }

    function signedBinding(uint64 actor, uint64 expected)
        internal
        view
        returns (bytes32 claim, uint64 expiresAt, bytes memory sig)
    {
        claim = keccak256("claim");
        expiresAt = uint64(block.timestamp) + 1 days;
        (uint8 v, bytes32 r, bytes32 s) =
            vm.sign(WALLET_KEY, vault.bindingDigest(actor, wallet(), expected, claim, expiresAt));
        sig = abi.encodePacked(r, s, v);
    }

    function test_rotation_effectiveAfter7Days() public {
        vm.prank(registrar);
        factory.proposeIdentityAuthority(next());
        require(factory.pendingIdentityAuthority() == next(), "pending");
        require(factory.identityAuthorityEffectiveAt() == block.timestamp + 7 days, "effectiveAt");
        require(vault.identityAuthority() == authority, "old still current");
        vm.warp(block.timestamp + 7 days);
        vm.prank(address(0x0DD));
        factory.executeIdentityAuthorityRotation();
        require(factory.identityAuthority() == next(), "rotated");
        require(vault.identityAuthority() == next(), "vault follows factory");
        require(factory.pendingIdentityAuthority() == address(0), "pending cleared");
        require(factory.identityAuthorityEffectiveAt() == 0, "effectiveAt cleared");
    }

    function test_rotation_before7Days_reverts() public {
        vm.prank(registrar);
        factory.proposeIdentityAuthority(next());
        vm.expectRevert(PrizeVault.RotationNotReady.selector);
        factory.executeIdentityAuthorityRotation();
        vm.warp(block.timestamp + 7 days - 1);
        vm.expectRevert(PrizeVault.RotationNotReady.selector);
        factory.executeIdentityAuthorityRotation();
        require(factory.identityAuthority() == authority, "unchanged");
    }

    function test_rotation_onlyRegistrarProposesAndCancels() public {
        vm.prank(authority);
        vm.expectRevert(PrizeVault.Unauthorized.selector);
        factory.proposeIdentityAuthority(next());
        vm.prank(sponsor);
        vm.expectRevert(PrizeVault.Unauthorized.selector);
        factory.proposeIdentityAuthority(next());
        vm.prank(registrar);
        vm.expectRevert(PrizeFactory.NoRotationPending.selector);
        factory.cancelIdentityAuthorityRotation();
        vm.expectRevert(PrizeFactory.NoRotationPending.selector);
        factory.executeIdentityAuthorityRotation();
        vm.startPrank(registrar);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        factory.proposeIdentityAuthority(address(0));
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        factory.proposeIdentityAuthority(authority);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        factory.proposeIdentityAuthority(registrar);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        factory.proposeIdentityAuthority(feeRecipient);
        factory.proposeIdentityAuthority(next());
        vm.expectRevert(PrizeFactory.RotationPending.selector);
        factory.proposeIdentityAuthority(address(0xBEEF));
        vm.stopPrank();
        vm.prank(authority);
        vm.expectRevert(PrizeVault.Unauthorized.selector);
        factory.cancelIdentityAuthorityRotation();
        vm.prank(next());
        vm.expectRevert(PrizeVault.Unauthorized.selector);
        factory.cancelIdentityAuthorityRotation();
        vm.prank(registrar);
        factory.cancelIdentityAuthorityRotation();
        require(factory.pendingIdentityAuthority() == address(0), "cancelled");
        vm.warp(block.timestamp + 7 days);
        vm.expectRevert(PrizeFactory.NoRotationPending.selector);
        factory.executeIdentityAuthorityRotation();
        require(factory.identityAuthority() == authority, "unchanged");
    }

    function test_rotation_newAuthorityBindsOldDoesNot() public {
        vm.prank(registrar);
        factory.proposeIdentityAuthority(next());
        (bytes32 claim, uint64 expiresAt, bytes memory sig) = signedBinding(ALICE, 0);
        vm.prank(next());
        vm.expectRevert(PrizeVault.Unauthorized.selector);
        vault.bindDestination(ALICE, wallet(), 0, claim, expiresAt, sig);
        vm.warp(block.timestamp + 7 days);
        factory.executeIdentityAuthorityRotation();
        (claim, expiresAt, sig) = signedBinding(ALICE, 0);
        vm.prank(authority);
        vm.expectRevert(PrizeVault.Unauthorized.selector);
        vault.bindDestination(ALICE, wallet(), 0, claim, expiresAt, sig);
        vm.prank(next());
        vault.bindDestination(ALICE, wallet(), 0, claim, expiresAt, sig);
        (address dest, uint64 version) = vault.payableBinding(ALICE);
        require(dest == wallet() && version == 1, "bound by new authority");

        vm.warp(windowEnd);
        PrizeVault.PrizeAward[] memory e = new PrizeVault.PrizeAward[](1);
        e[0] = PrizeVault.PrizeAward(ALICE, 100e6, keccak256("s1"));
        bytes32 root = vault.awardRoot(e);
        bytes32 digest = vault.splitDigest(root, 100e6, 1, 1);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(AUTHORITY_KEY, digest);
        vm.expectRevert(PrizeVault.InvalidAttestation.selector);
        vault.proposeSplit(root, 100e6, 1, abi.encodePacked(r, s, v));
        (v, r, s) = vm.sign(NEXT_KEY, digest);
        vault.proposeSplit(root, 100e6, 1, abi.encodePacked(r, s, v));
    }
}

/// @dev Drives a real Split vault and a real SponsorPicks vault through deposits, bindings, attested splits and
/// picks, payments, reclaims, withdrawals, fee claims, authority rotations and time. Refused calls are allowed.
contract PrizeHandler {
    PrizeVm internal constant vm = PrizeVm(address(uint160(uint256(keccak256("hevm cheat code")))));
    uint256 internal constant MAX = 50_000e6;
    uint256 internal constant ACTORS = 4;
    uint256 internal constant WALLET_KEY_BASE = 0xB0B0;

    PrizeFactory public factory;
    WideToken public token;
    address public registrar;
    address public owner;
    PrizeVault[2] public vaults;
    uint256 public authorityKey;
    uint256 public pendingKey;
    uint256 internal keyNonce;
    uint256 internal nonce;

    mapping(uint256 => bytes32[]) internal ids;
    PrizeVault.PrizeAward[] internal proposed;

    /// @dev Set if withdrawUnused ever succeeded while withdrawableNow() was false just before the call.
    bool public withdrewWhileLocked;
    uint256 public deposits;
    uint256 public binds;
    uint256 public proposals;
    uint256 public objections;
    uint256 public splitCommits;
    uint256 public pickCommits;
    uint256 public payments;
    uint256 public reclaims;
    uint256 public withdrawals;
    uint256 public feeClaims;
    uint256 public cancels;
    uint256 public rotations;

    constructor(PrizeFactory factory_, WideToken token_, address registrar_, address owner_, uint256 authorityKey_) {
        factory = factory_;
        token = token_;
        registrar = registrar_;
        owner = owner_;
        authorityKey = authorityKey_;
        keyNonce = authorityKey_;
        PrizeVault splitVault = PrizeVault(factory.vaults(keccak256("split")));
        PrizeVault picksVault = PrizeVault(factory.vaults(keccak256("picks")));
        vaults[0] = splitVault;
        vaults[1] = picksVault;
    }

    function awardCount(uint256 which) external view returns (uint256) {
        return ids[which].length;
    }

    function awardAt(uint256 which, uint256 i) external view returns (bytes32) {
        return ids[which][i];
    }

    function pick(uint256 seed) internal view returns (uint256 which, PrizeVault vault) {
        which = seed % 2;
        vault = vaults[which];
    }

    function actorOf(uint256 seed) internal pure returns (uint64) {
        return uint64(1 + seed % ACTORS);
    }

    function walletOf(uint64 actor) internal pure returns (address) {
        return vm.addr(WALLET_KEY_BASE + actor);
    }

    function sig(uint256 key, bytes32 digest) internal pure returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(key, digest);
        return abi.encodePacked(r, s, v);
    }

    function deposit(uint256 seed, uint256 amount) external {
        (, PrizeVault vault) = pick(seed);
        amount = 1 + amount % MAX;
        address who = address(uint160(0xD000 + seed % 3));
        token.mint(who, amount);
        vm.prank(who);
        token.approve(address(vault), amount);
        vm.prank(who);
        try vault.deposit(uint128(amount)) {
            ++deposits;
        } catch {}
    }

    function bind(uint256 seed, uint256 actorSeed) external {
        (, PrizeVault vault) = pick(seed);
        uint64 actor = actorOf(actorSeed);
        (, uint64 current,,,) = vault.bindings(actor);
        bytes32 claim = keccak256(abi.encode("claim", actor, current));
        uint64 expiresAt = uint64(block.timestamp) + 1 days;
        uint256 walletKey = WALLET_KEY_BASE + actor;
        bytes memory walletSig = sig(walletKey, vault.bindingDigest(actor, walletOf(actor), current, claim, expiresAt));
        vm.prank(vm.addr(authorityKey));
        try vault.bindDestination(actor, walletOf(actor), current, claim, expiresAt, walletSig) {
            ++binds;
        } catch {}
    }

    function cancelBinding(uint256 seed, uint256 actorSeed) external {
        (, PrizeVault vault) = pick(seed);
        uint64 actor = actorOf(actorSeed);
        (, uint64 current,,,) = vault.bindings(actor);
        vm.prank(owner);
        try vault.cancelBinding(actor, current) {
            ++cancels;
        } catch {}
    }

    function entriesFor(uint256 seed, uint256 grossSeed, uint128 free)
        internal
        returns (PrizeVault.PrizeAward[] memory e, uint128 total)
    {
        uint256 n = 1 + seed % 4;
        e = new PrizeVault.PrizeAward[](n);
        uint256 room = free / n;
        for (uint256 i; i < n; ++i) {
            uint256 gross = grossSeed % 5 == 0 || room == 0 ? 1 + (grossSeed >> 8) % MAX : 1 + (grossSeed >> 8) % room;
            e[i] = PrizeVault.PrizeAward(
                actorOf(seed >> (8 * (i + 1))), uint128(gross), keccak256(abi.encode("src", nonce++))
            );
            total += uint128(gross);
        }
    }

    function proposeSplit(uint256 seed, uint256 grossSeed) external {
        PrizeVault vault = vaults[0];
        (PrizeVault.PrizeAward[] memory e, uint128 total) = entriesFor(seed, grossSeed, vault.freeBalance());
        (,,, uint32 round,,,) = vault.split();
        bytes32 root = vault.awardRoot(e);
        bytes memory attestation = sig(authorityKey, vault.splitDigest(root, total, uint32(e.length), round + 1));
        try vault.proposeSplit(root, total, uint32(e.length), attestation) {
            delete proposed;
            for (uint256 i; i < e.length; ++i) {
                proposed.push(e[i]);
            }
            ++proposals;
        } catch {}
    }

    function objectSplit() external {
        vm.prank(owner);
        try vaults[0].objectSplit() {
            ++objections;
        } catch {}
    }

    function commitSplit() external {
        PrizeVault vault = vaults[0];
        PrizeVault.PrizeAward[] memory e = proposed;
        if (e.length == 0) return;
        try vault.commitSplit(e) {
            for (uint256 i; i < e.length; ++i) {
                ids[0].push(vault.awardId(e[i].sourceDigest));
            }
            ++splitCommits;
        } catch {}
    }

    function commitPicks(uint256 seed, uint256 grossSeed) external {
        PrizeVault vault = vaults[1];
        (PrizeVault.PrizeAward[] memory e, uint128 total) = entriesFor(seed, grossSeed, vault.freeBalance());
        uint32 batch = vault.picksBatches() + 1;
        bytes memory attestation =
            sig(authorityKey, vault.picksDigest(vault.awardRoot(e), total, uint32(e.length), batch));
        vm.prank(owner);
        try vault.commitPicks(e, batch, attestation) {
            for (uint256 i; i < e.length; ++i) {
                ids[1].push(vault.awardId(e[i].sourceDigest));
            }
            ++pickCommits;
        } catch {}
    }

    function pay(uint256 seed, uint256 index) external {
        (uint256 which, PrizeVault vault) = pick(seed);
        if (ids[which].length == 0) return;
        bytes32 id = ids[which][index % ids[which].length];
        (uint64 actor,,,,,) = vault.awards(id);
        (, uint64 version) = vault.payableBinding(actor);
        try vault.pay(id, version) {
            ++payments;
        } catch {}
    }

    function reclaim(uint256 seed, uint256 index) external {
        (uint256 which, PrizeVault vault) = pick(seed);
        if (ids[which].length == 0) return;
        vm.prank(owner);
        try vault.reclaimAward(ids[which][index % ids[which].length]) {
            ++reclaims;
        } catch {}
    }

    function withdraw(uint256 seed, uint256 gross) external {
        (, PrizeVault vault) = pick(seed);
        uint128 free = vault.freeBalance();
        gross = free == 0 || gross % 7 == 0 ? 1 + gross % MAX : 1 + gross % free;
        bool allowed = vault.withdrawableNow();
        vm.prank(owner);
        try vault.withdrawUnused(uint128(gross)) {
            if (!allowed) withdrewWhileLocked = true;
            ++withdrawals;
        } catch {}
    }

    function claimFees(uint256 seed) external {
        (, PrizeVault vault) = pick(seed);
        try vault.claimFees() {
            ++feeClaims;
        } catch {}
    }

    function rotate(uint256 seed) external {
        if (factory.pendingIdentityAuthority() == address(0)) {
            uint256 key = ++keyNonce;
            vm.prank(registrar);
            try factory.proposeIdentityAuthority(vm.addr(key)) {
                pendingKey = key;
            } catch {}
        } else if (seed % 4 == 0) {
            vm.prank(registrar);
            try factory.cancelIdentityAuthorityRotation() {
                pendingKey = 0;
            } catch {}
        } else {
            try factory.executeIdentityAuthorityRotation() {
                authorityKey = pendingKey;
                pendingKey = 0;
                ++rotations;
            } catch {}
        }
    }

    function warp(uint256 seed) external {
        uint256 c = seed % 16;
        uint256 dt;
        if (block.timestamp < vaults[0].payoutDeadline()) {
            if (c < 4) dt = 6 hours;
            else if (c < 8) dt = 1 days;
            else if (c < 13) dt = 3 days;
            else dt = 8 days;
        } else {
            if (c < 4) dt = 1 days;
            else if (c < 8) dt = 3 days;
            else if (c < 12) dt = 30 days;
            else dt = 366 days;
        }
        vm.warp(block.timestamp + dt);
    }
}

contract PrizeInvariantTest {
    PrizeVm internal constant vm = PrizeVm(address(uint160(uint256(keccak256("hevm cheat code")))));
    uint256 internal constant AUTHORITY_KEY = 0xA11CE;
    address internal constant REGISTRAR = address(0x4E6);
    address internal constant FEE_RECIPIENT = address(0xFEE);
    address internal constant OWNER = address(0x5B0);

    PrizeFactory internal factory;
    WideToken internal token;
    PrizeHandler internal handler;

    function setUp() public {
        vm.warp(1_800_000_000);
        token = new WideToken(6);
        address[] memory tokens = new address[](1);
        tokens[0] = address(token);
        factory = new PrizeFactory(REGISTRAR, vm.addr(AUTHORITY_KEY), FEE_RECIPIENT, 2 days, tokens);
        uint64 windowStart = uint64(block.timestamp) + 1 days;
        uint64 windowEnd = windowStart + 30 days;
        vm.prank(OWNER);
        factory.createPrize(
            keccak256("split"), address(token), windowStart, windowEnd, windowEnd + 30 days, AwardRule.Split, 1000e6
        );
        vm.prank(OWNER);
        factory.createPrize(
            keccak256("picks"),
            address(token),
            windowStart,
            windowEnd,
            windowEnd + 30 days,
            AwardRule.SponsorPicks,
            1000e6
        );
        handler = new PrizeHandler(factory, token, REGISTRAR, OWNER, AUTHORITY_KEY);
    }

    function targetContracts() public view returns (address[] memory t) {
        t = new address[](1);
        t[0] = address(handler);
    }

    /// @dev A fixed sequence through the handler reaches every money path the campaign relies on.
    function test_handlerReachesEveryPath() public {
        handler.deposit(0, 20_000e6 - 1);
        handler.deposit(1, 20_000e6 - 1);
        require(handler.deposits() == 2, "deposited");
        handler.bind(0, 0);
        handler.bind(1, 0);
        handler.rotate(1);
        handler.warp(13);
        handler.warp(13);
        handler.rotate(1);
        require(handler.rotations() == 1, "rotated");
        handler.bind(0, 1);
        require(handler.binds() == 3, "new authority binds");
        handler.warp(13);
        handler.warp(13);
        handler.proposeSplit(1, 1 << 8);
        handler.objectSplit();
        handler.proposeSplit(1, 1 << 8);
        require(handler.proposals() == 2 && handler.objections() == 1, "proposed twice");
        handler.commitPicks(1, 1 << 8);
        handler.warp(9);
        handler.commitSplit();
        require(handler.splitCommits() == 1 && handler.pickCommits() == 1, "committed");
        handler.warp(9);
        handler.pay(0, 0);
        handler.pay(1, 0);
        require(handler.payments() == 2, "paid");
        handler.claimFees(0);
        handler.warp(9);
        handler.withdraw(0, 1);
        require(handler.withdrawals() == 0, "locked before the deadline");
        handler.warp(13);
        handler.warp(13);
        handler.warp(13);
        handler.withdraw(0, 1);
        require(handler.withdrawals() == 1, "withdrew");
        handler.bind(0, 2);
        require(handler.binds() == 4, "bound after the deadline");
        handler.cancelBinding(0, 2);
        require(handler.cancels() == 1, "cancelled in the wallet review window");
        handler.warp(12);
        handler.reclaim(1, 1);
        handler.reclaim(0, 1);
        require(handler.reclaims() == 2, "reclaimed");
        handler.claimFees(1);
        require(handler.feeClaims() == 2, "fees claimed");
        invariant_balanceIsFreeReservedAndAccrued();
        invariant_depositsAreAccountedFor();
        invariant_reservedIsOpenAwards();
        invariant_feesAreAccountedFor();
        invariant_neverWithdrawnWhileLocked();
    }

    function invariant_balanceIsFreeReservedAndAccrued() public view {
        for (uint256 i; i < 2; ++i) {
            PrizeVault v = handler.vaults(i);
            uint256 held = uint256(v.freeBalance()) + v.reservedPrincipal() + v.reservedFees() + v.accruedFees();
            require(token.balanceOf(address(v)) == held, "balance identity");
        }
    }

    function invariant_depositsAreAccountedFor() public view {
        for (uint256 i; i < 2; ++i) {
            PrizeVault v = handler.vaults(i);
            uint256 out = uint256(v.freeBalance()) + v.reservedPrincipal() + v.reservedFees() + v.totalPaid()
                + v.totalPayoutFees() + v.totalGrossWithdrawn();
            require(v.totalDeposited() == out, "deposits identity");
        }
    }

    function invariant_reservedIsOpenAwards() public view {
        for (uint256 w; w < 2; ++w) {
            PrizeVault v = handler.vaults(w);
            uint256 principal;
            uint256 fees;
            uint256 n = handler.awardCount(w);
            for (uint256 i; i < n; ++i) {
                bytes32 id = handler.awardAt(w, i);
                (, uint128 gross, uint128 fee,,, bool paid) = v.awards(id);
                if (paid || v.reclaimed(id)) continue;
                principal += gross - fee;
                fees += fee;
            }
            require(v.reservedPrincipal() == principal && v.reservedFees() == fees, "reserved equals open awards");
        }
    }

    function invariant_feesAreAccountedFor() public view {
        uint256 charged;
        uint256 accrued;
        for (uint256 i; i < 2; ++i) {
            PrizeVault v = handler.vaults(i);
            charged += uint256(v.totalPayoutFees()) + v.totalWithdrawalFees();
            accrued += v.accruedFees();
        }
        require(charged == accrued + token.balanceOf(FEE_RECIPIENT), "fees identity");
    }

    function invariant_neverWithdrawnWhileLocked() public view {
        require(!handler.withdrewWhileLocked(), "withdrew while locked");
    }
}
