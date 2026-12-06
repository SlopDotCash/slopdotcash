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
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        factory.proposeIdentityAuthority(splitSigner);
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
    }

    function test_splitSignerRotation_effectiveAfter7DaysAndAttestsSplits() public {
        vm.prank(authority);
        vm.expectRevert(PrizeVault.Unauthorized.selector);
        factory.proposeSplitSigner(next());
        vm.startPrank(registrar);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        factory.proposeSplitSigner(splitSigner);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        factory.proposeSplitSigner(authority);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        factory.proposeSplitSigner(registrar);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        factory.proposeSplitSigner(feeRecipient);
        factory.proposeSplitSigner(next());
        vm.expectRevert(PrizeFactory.RotationPending.selector);
        factory.proposeSplitSigner(address(0xBEEF));
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        factory.proposeIdentityAuthority(next());
        vm.stopPrank();
        require(factory.splitSignerEffectiveAt() == block.timestamp + 7 days, "effectiveAt");
        vm.warp(block.timestamp + 7 days - 1);
        vm.expectRevert(PrizeVault.RotationNotReady.selector);
        factory.executeSplitSignerRotation();
        vm.warp(block.timestamp + 1);
        factory.executeSplitSignerRotation();
        require(factory.splitSigner() == next() && vault.splitSigner() == next(), "rotated");
        require(factory.pendingSplitSigner() == address(0) && factory.splitSignerEffectiveAt() == 0, "cleared");
        require(factory.identityAuthority() == authority, "identity untouched");

        vm.warp(windowEnd);
        PrizeVault.PrizeAward[][] memory c = new PrizeVault.PrizeAward[][](1);
        c[0] = new PrizeVault.PrizeAward[](1);
        c[0][0] = PrizeVault.PrizeAward(ALICE, 100e6, bytes32(uint256(1)));
        bytes32 digest = vault.splitDigest(keccak256(abi.encodePacked(vault.awardRoot(c[0]))), 100e6, 1, 1);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(SPLIT_KEY, digest);
        vm.expectRevert(PrizeVault.InvalidAttestation.selector);
        vault.proposeSplit(c, abi.encodePacked(r, s, v));
        (v, r, s) = vm.sign(AUTHORITY_KEY, digest);
        vm.expectRevert(PrizeVault.InvalidAttestation.selector);
        vault.proposeSplit(c, abi.encodePacked(r, s, v));
        (v, r, s) = vm.sign(NEXT_KEY, digest);
        vault.proposeSplit(c, abi.encodePacked(r, s, v));
    }

    function test_splitSignerRotation_registrarCancels() public {
        vm.prank(registrar);
        vm.expectRevert(PrizeFactory.NoRotationPending.selector);
        factory.cancelSplitSignerRotation();
        vm.expectRevert(PrizeFactory.NoRotationPending.selector);
        factory.executeSplitSignerRotation();
        vm.prank(registrar);
        factory.proposeSplitSigner(next());
        vm.prank(splitSigner);
        vm.expectRevert(PrizeVault.Unauthorized.selector);
        factory.cancelSplitSignerRotation();
        vm.prank(registrar);
        factory.cancelSplitSignerRotation();
        vm.warp(block.timestamp + 7 days);
        vm.expectRevert(PrizeFactory.NoRotationPending.selector);
        factory.executeSplitSignerRotation();
        require(factory.splitSigner() == splitSigner, "unchanged");
    }
}

/// @dev Drives a real Split vault and a real SponsorPicks vault through deposits, first bindings and replacements,
/// chunked attested splits and picks, payments, reclaims, withdrawals, fee claims, freezes, rotations of both keys,
/// two-step registrar transfers and time, and the registrar's void of a split or of an actor's bindings while frozen.
/// Refused calls are allowed.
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
    uint256 public signerKey;
    uint256 public pendingSignerKey;
    uint256 internal keyNonce;
    uint256 internal nonce;

    mapping(uint256 => bytes32[]) internal ids;
    PrizeVault.PrizeAward[][] internal proposed;

    /// @dev Set if withdrawUnused ever succeeded while withdrawableNow() was false just before the call.
    bool public withdrewWhileLocked;
    /// @dev Set if a split pot's free funds left before the backstop with its split uncommitted.
    bool public splitWithdrawnUncommitted;
    /// @dev Set if a call the freeze stops ever succeeded while the factory was frozen.
    bool public movedWhileFrozen;
    /// @dev Set if a payment went to a replacement binding before it activated.
    bool public paidToPendingReplacement;
    uint256 public deposits;
    uint256 public binds;
    uint256 public rebinds;
    uint256 public proposals;
    uint256 public objections;
    uint256 public chunkCommits;
    uint256 public splitCommits;
    uint256 public pickCommits;
    uint256 public payments;
    uint256 public reclaims;
    uint256 public withdrawals;
    uint256 public feeClaims;
    uint256 public cancels;
    uint256 public rotations;
    uint256 public signerRotations;
    uint256 public freezes;
    uint256 public voids;
    uint256 public bindingVoids;
    uint256 public registrarTransfers;
    address public pendingRegistrar;
    address public previousRegistrar;
    uint256 internal registrarNonce;
    mapping(uint256 => mapping(uint64 => uint64)) internal voidedUpTo;
    /// @dev Set if a payment used a binding version the registrar had voided.
    bool public paidVoidedBinding;
    /// @dev Set if a replaced registrar ever froze or unfroze the factory.
    bool public oldRegistrarActed;
    uint256 public refusedWhileFrozen;

    constructor(
        PrizeFactory factory_,
        WideToken token_,
        address registrar_,
        address owner_,
        uint256 authorityKey_,
        uint256 signerKey_
    ) {
        factory = factory_;
        token = token_;
        registrar = registrar_;
        owner = owner_;
        authorityKey = authorityKey_;
        signerKey = signerKey_;
        keyNonce = authorityKey_;
        vaults[0] = PrizeVault(factory.vaults(owner_, keccak256("split")));
        vaults[1] = PrizeVault(factory.vaults(owner_, keccak256("picks")));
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

    function sig(uint256 key, bytes32 digest) internal pure returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(key, digest);
        return abi.encodePacked(r, s, v);
    }

    function frozenCheck(bool wasFrozen) internal {
        if (wasFrozen) movedWhileFrozen = true;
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
        uint256 walletKey = WALLET_KEY_BASE + actor + 16 * (seed % 3);
        address wallet = vm.addr(walletKey);
        bytes memory walletSig = sig(walletKey, vault.bindingDigest(actor, wallet, current, claim, expiresAt));
        bool wasFrozen = factory.frozen();
        vm.prank(vm.addr(authorityKey));
        try vault.bindDestination(actor, wallet, current, claim, expiresAt, walletSig) {
            frozenCheck(wasFrozen);
            ++binds;
            if (current != 0) ++rebinds;
        } catch {
            if (wasFrozen) ++refusedWhileFrozen;
        }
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

    function entriesFor(uint256 seed, uint256 grossSeed, uint128 free, uint256 n)
        internal
        returns (PrizeVault.PrizeAward[] memory e, uint128 total)
    {
        e = new PrizeVault.PrizeAward[](n);
        uint256 room = free / (n * 3);
        for (uint256 i; i < n; ++i) {
            uint256 gross = grossSeed % 5 == 0 || room == 0 ? 1 + (grossSeed >> 8) % MAX : 1 + (grossSeed >> 8) % room;
            e[i] = PrizeVault.PrizeAward(actorOf(seed >> (8 * (i + 1))), uint128(gross), bytes32(++nonce));
            total += uint128(gross);
        }
    }

    function proposeSplit(uint256 seed, uint256 grossSeed) external {
        PrizeVault vault = vaults[0];
        uint256 chunkCount = 1 + seed % 3;
        PrizeVault.PrizeAward[][] memory c = new PrizeVault.PrizeAward[][](chunkCount);
        bytes32[] memory roots = new bytes32[](chunkCount);
        uint128 total;
        uint32 count;
        for (uint256 i; i < chunkCount; ++i) {
            uint128 t;
            (c[i], t) = entriesFor(seed >> (4 * i), grossSeed >> i, vault.freeBalance(), 1 + (seed >> (2 * i)) % 3);
            total += t;
            count += uint32(c[i].length);
            roots[i] = vault.awardRoot(c[i]);
        }
        (,,, uint32 round,,,) = vault.split();
        bytes memory attestation =
            sig(signerKey, vault.splitDigest(keccak256(abi.encodePacked(roots)), total, count, round + 1));
        bool wasFrozen = factory.frozen();
        try vault.proposeSplit(c, attestation) {
            frozenCheck(wasFrozen);
            delete proposed;
            for (uint256 i; i < chunkCount; ++i) {
                proposed.push();
                for (uint256 j; j < c[i].length; ++j) {
                    proposed[i].push(c[i][j]);
                }
            }
            ++proposals;
        } catch {
            if (wasFrozen) ++refusedWhileFrozen;
        }
    }

    function voidSplit() external {
        vm.prank(registrar);
        try vaults[0].voidSplit() {
            ++voids;
        } catch {}
    }

    function voidBinding(uint256 seed, uint256 actorSeed) external {
        (uint256 which, PrizeVault vault) = pick(seed);
        uint64 actor = actorOf(actorSeed);
        (, uint64 latest,,,) = vault.bindings(actor);
        vm.prank(registrar);
        try vault.voidBinding(actor) {
            voidedUpTo[which][actor] = latest;
            ++bindingVoids;
        } catch {}
    }

    function transferRegistrar(uint256 seed) external {
        if (pendingRegistrar == address(0)) {
            address next = address(uint160(0x4E00 + ++registrarNonce));
            vm.prank(registrar);
            try factory.proposeRegistrar(next) {
                pendingRegistrar = next;
            } catch {}
        } else if (seed % 4 == 0) {
            vm.prank(registrar);
            try factory.cancelRegistrarTransfer() {
                pendingRegistrar = address(0);
            } catch {}
        } else {
            vm.prank(pendingRegistrar);
            try factory.acceptRegistrar() {
                previousRegistrar = registrar;
                registrar = pendingRegistrar;
                pendingRegistrar = address(0);
                ++registrarTransfers;
            } catch {}
        }
    }

    function oldRegistrarFreeze() external {
        if (previousRegistrar == address(0)) return;
        vm.prank(previousRegistrar);
        try factory.freeze() {
            oldRegistrarActed = true;
        } catch {}
        vm.prank(previousRegistrar);
        try factory.unfreeze() {
            oldRegistrarActed = true;
        } catch {}
    }

    function objectSplit() external {
        vm.prank(owner);
        try vaults[0].objectSplit() {
            ++objections;
        } catch {}
    }

    function commitChunk(uint256 index) external {
        PrizeVault vault = vaults[0];
        if (proposed.length == 0) return;
        index %= proposed.length;
        PrizeVault.PrizeAward[] memory e = proposed[index];
        bool wasFrozen = factory.frozen();
        try vault.commitSplitChunk(index, e) {
            frozenCheck(wasFrozen);
            for (uint256 i; i < e.length; ++i) {
                ids[0].push(vault.awardId(e[i].sourceDigest));
            }
            ++chunkCommits;
            (,,,,,, bool committed) = vault.split();
            if (committed) ++splitCommits;
        } catch {
            if (wasFrozen) ++refusedWhileFrozen;
        }
    }

    function commitPicks(uint256 seed, uint256 grossSeed) external {
        PrizeVault vault = vaults[1];
        (PrizeVault.PrizeAward[] memory e, uint128 total) =
            entriesFor(seed, grossSeed, vault.freeBalance(), 1 + seed % 4);
        uint32 batch = vault.picksBatches() + 1;
        bytes memory attestation = sig(signerKey, vault.picksDigest(vault.awardRoot(e), total, uint32(e.length), batch));
        bool wasFrozen = factory.frozen();
        vm.prank(owner);
        try vault.commitPicks(e, batch, attestation) {
            frozenCheck(wasFrozen);
            for (uint256 i; i < e.length; ++i) {
                ids[1].push(vault.awardId(e[i].sourceDigest));
            }
            ++pickCommits;
        } catch {
            if (wasFrozen) ++refusedWhileFrozen;
        }
    }

    function pay(uint256 seed, uint256 index) external {
        (uint256 which, PrizeVault vault) = pick(seed);
        if (ids[which].length == 0) return;
        bytes32 id = ids[which][index % ids[which].length];
        (uint64 actor,,,,,) = vault.awards(id);
        (, uint64 version) = vault.payableBinding(actor);
        (, uint64 latest,, uint64 activatesAt,) = vault.bindings(actor);
        bool pending = block.timestamp < activatesAt;
        if (seed % 3 == 0) version = latest;
        bool wasFrozen = factory.frozen();
        try vault.pay(id, version) {
            frozenCheck(wasFrozen);
            if (pending && version == latest) paidToPendingReplacement = true;
            if (version <= voidedUpTo[which][actor]) paidVoidedBinding = true;
            ++payments;
        } catch {
            if (wasFrozen) ++refusedWhileFrozen;
        }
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
        (uint256 which, PrizeVault vault) = pick(seed);
        uint128 free = vault.freeBalance();
        gross = free == 0 || gross % 7 == 0 ? 1 + gross % MAX : 1 + gross % free;
        bool allowed = vault.withdrawableNow();
        (,,,,,, bool committed) = vault.split();
        bool beforeBackstop = block.timestamp < uint256(vault.windowEnd()) + vault.BACKSTOP();
        vm.prank(owner);
        try vault.withdrawUnused(uint128(gross)) {
            if (!allowed) withdrewWhileLocked = true;
            if (which == 0 && beforeBackstop && !committed) splitWithdrawnUncommitted = true;
            ++withdrawals;
        } catch {}
    }

    function claimFees(uint256 seed) external {
        (, PrizeVault vault) = pick(seed);
        try vault.claimFees() {
            ++feeClaims;
        } catch {}
    }

    function freeze(uint256 seed) external {
        if (!factory.frozen()) {
            vm.prank(registrar);
            try factory.freeze() {
                ++freezes;
            } catch {}
        } else if (seed % 2 == 0) {
            vm.prank(registrar);
            try factory.unfreeze() {} catch {}
        }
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

    function rotateSigner(uint256 seed) external {
        if (factory.pendingSplitSigner() == address(0)) {
            uint256 key = ++keyNonce;
            vm.prank(registrar);
            try factory.proposeSplitSigner(vm.addr(key)) {
                pendingSignerKey = key;
            } catch {}
        } else if (seed % 4 == 0) {
            vm.prank(registrar);
            try factory.cancelSplitSignerRotation() {
                pendingSignerKey = 0;
            } catch {}
        } else {
            try factory.executeSplitSignerRotation() {
                signerKey = pendingSignerKey;
                pendingSignerKey = 0;
                ++signerRotations;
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
    uint256 internal constant SPLIT_KEY = 0x5917;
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
        factory = new PrizeFactory(REGISTRAR, vm.addr(AUTHORITY_KEY), vm.addr(SPLIT_KEY), FEE_RECIPIENT, 2 days, tokens);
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
        handler = new PrizeHandler(factory, token, REGISTRAR, OWNER, AUTHORITY_KEY, SPLIT_KEY);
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
        handler.rotateSigner(1);
        handler.warp(13);
        handler.warp(13);
        handler.rotate(1);
        handler.rotateSigner(1);
        require(handler.rotations() == 1 && handler.signerRotations() == 1, "rotated");
        handler.bind(0, 1);
        require(handler.binds() == 3, "new authority binds");
        handler.bind(3, 0);
        require(handler.rebinds() == 1, "replacement bound");
        handler.warp(13);
        handler.warp(13);
        handler.proposeSplit(4, 1 << 8);
        handler.objectSplit();
        handler.proposeSplit(4, 1 << 8);
        handler.voidSplit();
        require(handler.voids() == 0, "void needs a freeze");
        handler.freeze(0);
        handler.voidSplit();
        handler.freeze(0);
        require(handler.voids() == 1 && handler.freezes() == 1, "voided while frozen");
        handler.proposeSplit(4, 1 << 8);
        require(handler.proposals() == 3 && handler.objections() == 1, "proposed three times");
        handler.commitPicks(1, 1 << 8);
        handler.freeze(0);
        handler.warp(9);
        handler.commitChunk(0);
        handler.pay(1, 0);
        require(handler.refusedWhileFrozen() == 2 && handler.chunkCommits() == 0, "frozen");
        handler.freeze(0);
        handler.commitChunk(0);
        handler.commitChunk(1);
        require(handler.chunkCommits() == 2 && handler.splitCommits() == 1, "committed in chunks");
        require(handler.pickCommits() == 1, "picked");
        handler.warp(9);
        handler.pay(1, 0);
        handler.pay(1, 0);
        handler.pay(0, 0);
        handler.pay(2, 0);
        require(handler.payments() >= 2, "paid");
        handler.claimFees(0);
        handler.withdraw(0, 1);
        require(handler.withdrawals() == 0, "locked before the deadline");
        handler.warp(13);
        handler.warp(13);
        handler.warp(13);
        handler.withdraw(0, 1);
        require(handler.withdrawals() == 1, "withdrew");
        handler.bind(0, 2);
        require(handler.binds() == 5, "bound after the deadline");
        handler.cancelBinding(0, 2);
        require(handler.cancels() == 1, "cancelled in the wallet review window");
        handler.warp(12);
        handler.reclaim(1, 1);
        handler.reclaim(0, 1);
        require(handler.reclaims() == 2, "reclaimed");
        handler.claimFees(1);
        require(handler.feeClaims() == 2, "fees claimed");
        handler.bind(1, 3);
        handler.voidBinding(1, 3);
        require(handler.bindingVoids() == 0, "binding void needs a freeze");
        handler.freeze(0);
        handler.voidBinding(1, 3);
        handler.voidBinding(1, 3);
        require(handler.bindingVoids() == 1, "voided once while frozen");
        handler.freeze(0);
        handler.transferRegistrar(1);
        handler.transferRegistrar(1);
        require(handler.registrarTransfers() == 0, "transfer waits its notice");
        handler.warp(12);
        handler.transferRegistrar(1);
        require(handler.registrarTransfers() == 1 && factory.registrar() == handler.registrar(), "registrar moved");
        handler.oldRegistrarFreeze();
        handler.freeze(0);
        require(handler.freezes() == 4 && factory.frozen(), "new registrar freezes");
        invariant_balanceIsFreeReservedAndAccrued();
        invariant_depositsAreAccountedFor();
        invariant_reservedIsOpenAwards();
        invariant_feesAreAccountedFor();
        invariant_neverWithdrawnWhileLocked();
        invariant_splitPotHeldUntilCommitOrBackstop();
        invariant_nothingMovesWhileFrozen();
        invariant_replacementNeverPaidEarly();
        invariant_voidedBindingNeverPaid();
        invariant_onlyTheCurrentRegistrarActs();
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

    function invariant_splitPotHeldUntilCommitOrBackstop() public view {
        require(!handler.splitWithdrawnUncommitted(), "split pot released uncommitted");
    }

    function invariant_nothingMovesWhileFrozen() public view {
        require(!handler.movedWhileFrozen(), "moved while frozen");
    }

    function invariant_voidedBindingNeverPaid() public view {
        require(!handler.paidVoidedBinding(), "paid a voided binding");
    }

    function invariant_onlyTheCurrentRegistrarActs() public view {
        require(!handler.oldRegistrarActed(), "replaced registrar acted");
        require(factory.registrar() == handler.registrar(), "registrar tracked");
    }

    function invariant_replacementNeverPaidEarly() public view {
        require(!handler.paidToPendingReplacement(), "replacement paid before it activated");
    }
}
