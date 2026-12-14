// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {IERC20, MAX_BINDING_DELAY} from "./ProjectEscrow.sol";
import {EscrowMath} from "./EscrowMath.sol";

/// @notice How a prize pot is awarded: split among accepted recipients, or picked by the sponsor.
enum AwardRule {
    Split,
    SponsorPicks
}

/// @notice Non-upgradeable sponsor-funded prize pot, locked until its window ends. Tokens must have exact transfers.
contract PrizeVault {
    struct Award {
        uint64 actorId;
        uint128 fee;
        uint64 committedAt;
        uint128 gross;
        bool paid;
        bytes32 sourceDigest;
    }

    /// @dev An authority binding for an actor. A first binding activates at once; a replacement activates
    /// REBIND_DELAY later, and the binding it replaces stays payable until then.
    struct Binding {
        address destination;
        uint64 version;
        bytes32 claimDigest;
        uint64 activatesAt;
        bool cancelled;
    }

    /// @notice One recipient's attested share of a split pot.
    struct PrizeAward {
        uint64 actorId;
        uint128 gross;
        bytes32 sourceDigest;
    }

    struct SplitState {
        bytes32 root;
        uint128 total;
        uint32 count;
        uint32 round;
        uint64 proposedAt;
        bool objected;
        bool committed;
        bool voided;
        uint8 chunks;
        uint16 committedChunks;
    }

    uint8 public constant MAX_CANCELS_BETWEEN_PAYMENTS = 3;
    uint32 public constant MAX_CHUNK_ENTRIES = 50;
    uint8 public constant MAX_SPLIT_CHUNKS = 10;
    uint64 public constant REBIND_DELAY = 3 days;
    uint64 public constant SPLIT_REVIEW = 72 hours;
    uint64 public constant BACKSTOP = 90 days;
    uint64 public constant UNCLAIMED_AFTER = 365 days;

    bytes32 private constant BINDING_TYPEHASH = keccak256(
        "DestinationBinding(uint64 actorId,address destination,uint64 expectedVersion,bytes32 claimDigest,uint64 expiresAt)"
    );
    bytes32 private constant SPLIT_TYPEHASH =
        keccak256("PrizeSplit(bytes32 root,uint128 total,uint32 count,uint32 round)");
    bytes32 private constant PICKS_TYPEHASH =
        keccak256("PrizePicks(bytes32 root,uint128 total,uint32 count,uint32 batch)");
    bytes32 private constant MAX_S = 0x7FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF5D576E7357A4501DDFE92F46681B20A0;
    bytes32 private constant DOMAIN_TYPEHASH =
        keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");

    error Unauthorized();
    error InvalidInput();
    error WindowClosed();
    error Locked();
    error InsufficientFreeBalance();
    error TransferFailed();
    error DuplicateAward();
    error InvalidBinding();
    error InvalidWalletSignature();
    error InvalidAttestation();
    error AwardPending();
    error SplitPending();
    error SplitObjected();
    error ObjectionUsed();
    error TooEarly();
    error ReentrantCall();
    error RotationNotReady();
    error CancelLimit();
    error Frozen();
    error VoidedSplit();

    event Deposited(address indexed depositor, uint128 amount);
    event AwardCommitted(bytes32 indexed id, uint64 indexed actorId, uint128 gross, uint128 fee, bytes32 sourceDigest);
    event DestinationBound(
        uint64 indexed actorId, address indexed destination, uint64 version, bytes32 claimDigest, uint64 activatesAt
    );
    event BindingCancelled(uint64 indexed actorId, uint64 version);
    event BindingVoided(uint64 indexed actorId, uint64 version);
    event SplitProposed(uint32 round, bytes32 root, uint128 total, uint32 count);
    event SplitObjectionRecorded(uint32 round);
    event SplitChunkCommitted(uint32 round, uint8 index);
    event SplitVoided(uint32 round);
    event PicksCommitted(uint32 batch, bytes32 root, uint128 total, uint32 count);
    event SplitCommitted(uint32 round, bytes32 root, uint128 total);
    event UnusedWithdrawn(address indexed destination, uint128 gross, uint128 net, uint128 fee);
    event AwardReclaimed(bytes32 indexed id, uint128 gross);
    event FeesClaimed(address indexed feeRecipient, uint128 amount);
    event Paid(
        bytes32 indexed id,
        uint64 indexed actorId,
        address indexed destination,
        uint64 version,
        uint128 gross,
        uint128 net,
        uint128 fee
    );

    PrizeFactory public immutable factory;
    bytes32 public immutable prizeId;
    IERC20 public immutable token;
    address public immutable owner;
    address public immutable feeRecipient;
    uint64 public immutable bindingDelay;
    uint64 public immutable windowStart;
    uint64 public immutable windowEnd;
    uint64 public immutable payoutDeadline;
    AwardRule public immutable rule;
    uint128 public immutable statedAmount;

    uint128 public freeBalance;
    uint128 public totalDeposited;
    uint128 public reservedPrincipal;
    uint128 public reservedFees;
    uint128 public totalPaid;
    uint128 public totalPayoutFees;
    uint128 public accruedFees;
    uint128 public totalGrossWithdrawn;
    uint128 public totalWithdrawalFees;
    mapping(bytes32 => bool) public reclaimed;
    mapping(bytes32 => Award) private _awards;
    mapping(uint64 => Binding) public bindings;
    mapping(uint64 => Binding) public priorBindings;
    mapping(uint64 => uint64) public paidVersion;
    mapping(uint64 => uint64) public lastCommittedAt;
    mapping(uint64 => uint8) public cancelCount;
    SplitState private _split;
    bytes32[MAX_SPLIT_CHUNKS] private _chunkRoots;
    uint32 private _picksBatches;
    bool public objectionUsed;
    bool private entered;

    modifier nonReentrant() {
        _enter();
        _;
        entered = false;
    }

    function _enter() private {
        if (entered) revert ReentrantCall();
        entered = true;
    }

    /// @dev Only the factory's own deployer creates vaults, so a vault built outside PrizeFactory.createPrize cannot read
    /// the factory's keys; the factory supplies the fee recipient and binding delay.
    constructor(
        PrizeFactory factory_,
        bytes32 prizeId_,
        IERC20 token_,
        address owner_,
        uint64 windowStart_,
        uint64 windowEnd_,
        uint64 payoutDeadline_,
        AwardRule rule_,
        uint128 statedAmount_
    ) {
        if (msg.sender != address(factory_.deployer())) revert Unauthorized();
        factory = factory_;
        feeRecipient = factory_.feeRecipient();
        bindingDelay = factory_.bindingDelay();
        prizeId = prizeId_;
        token = token_;
        owner = owner_;
        windowStart = windowStart_;
        windowEnd = windowEnd_;
        payoutDeadline = payoutDeadline_;
        rule = rule_;
        statedAmount = statedAmount_;
    }

    modifier notFrozen() {
        _notFrozen();
        _;
    }

    function _notFrozen() private view {
        if (factory.frozen()) revert Frozen();
    }

    /// @notice The identity authority is the factory's current one. It only binds wallets.
    function identityAuthority() public view returns (address) {
        return factory.identityAuthority();
    }

    /// @notice The split signer is the factory's current one. It attests splits and batches of picks.
    function splitSigner() public view returns (address) {
        return factory.splitSigner();
    }

    /// @notice EIP-712 domain: the chain and this vault, so a signature cannot be replayed elsewhere.
    function domainSeparator() public view returns (bytes32) {
        return keccak256(
            abi.encode(DOMAIN_TYPEHASH, keccak256("SlopPrizeVault"), keccak256("1"), block.chainid, address(this))
        );
    }

    /// @notice Anyone may deposit until the window ends. A depositor gets no refund right. Direct transfers are not credited.
    function deposit(uint128 amount) external payable nonReentrant {
        if (block.timestamp >= windowEnd) revert WindowClosed();
        if (amount == 0 || msg.value != 0) revert InvalidInput();
        uint256 beforeBalance = token.balanceOf(address(this));
        callToken(abi.encodeCall(IERC20.transferFrom, (msg.sender, address(this), amount)));
        if (token.balanceOf(address(this)) != beforeBalance + amount) revert TransferFailed();
        freeBalance += amount;
        totalDeposited += amount;
        emit Deposited(msg.sender, amount);
    }

    /// @notice The digest the destination wallet signs to accept a binding. Every field must match the
    /// authority's call exactly.
    function bindingDigest(
        uint64 actorId,
        address destination,
        uint64 expectedVersion,
        bytes32 claimDigest,
        uint64 expiresAt
    ) public view returns (bytes32) {
        return keccak256(
            abi.encodePacked(
                "\x19\x01",
                domainSeparator(),
                keccak256(abi.encode(BINDING_TYPEHASH, actorId, destination, expectedVersion, claimDigest, expiresAt))
            )
        );
    }

    /// @notice The only valid award ID for a source. Binding the chain and vault stops another vault from
    /// claiming the same ID first.
    function awardId(bytes32 sourceDigest) public view returns (bytes32) {
        return keccak256(abi.encode(block.chainid, address(this), sourceDigest));
    }

    /// @notice An award by ID.
    function awards(bytes32 id)
        external
        view
        returns (uint64 actorId, uint128 gross, uint128 fee, bytes32 sourceDigest, uint64 committedAt, bool paid)
    {
        Award storage a = _awards[id];
        return (a.actorId, a.gross, a.fee, a.sourceDigest, a.committedAt, a.paid);
    }

    /// @notice True once a source has an award in this vault, paid, unpaid or reclaimed. A source is used once.
    function consumedSources(bytes32 sourceDigest) public view returns (bool) {
        return _awards[awardId(sourceDigest)].actorId != 0;
    }

    /// @notice The 2% fee deducted from a gross award, rounded up once per award.
    function payoutFee(uint128 gross) public pure returns (uint128) {
        return EscrowMath.payoutFee(gross);
    }

    function signedBy(bytes32 digest, address expected, bytes calldata signature) private pure returns (bool) {
        if (signature.length != 65) return false;
        bytes32 r = bytes32(signature[0:32]);
        bytes32 s = bytes32(signature[32:64]);
        uint8 v = uint8(signature[64]);
        if (s > MAX_S || (v != 27 && v != 28)) return false;
        address signer = ecrecover(digest, v, r, s);
        return signer != address(0) && signer == expected;
    }

    /// @dev Records an award once per source, takes its gross from free funds and reserves principal and fee.
    function _commit(bytes32 sourceDigest, uint64 actorId, uint128 gross) internal {
        if (actorId == 0 || gross == 0 || sourceDigest == bytes32(0)) revert InvalidInput();
        bytes32 id = awardId(sourceDigest);
        if (_awards[id].actorId != 0) revert DuplicateAward();
        if (gross > freeBalance) revert InsufficientFreeBalance();
        uint128 fee = payoutFee(gross);
        freeBalance -= gross;
        reservedPrincipal += gross - fee;
        reservedFees += fee;
        uint64 committedAt = uint64(block.timestamp);
        _awards[id] = Award(actorId, fee, committedAt, gross, false, sourceDigest);
        lastCommittedAt[actorId] = committedAt;
        emit AwardCommitted(id, actorId, gross, fee, sourceDigest);
    }

    /// @notice Direct authority transaction plus the destination wallet's EIP-712 signature over the same
    /// fields; chain ID and target contract bind both. expectedVersion prevents stale or reordered updates. An
    /// actor's first binding activates at once; a replacement activates REBIND_DELAY later, and until then the
    /// binding in force before it stays payable. Refused while the factory is frozen.
    function bindDestination(
        uint64 actorId,
        address destination,
        uint64 expectedVersion,
        bytes32 claimDigest,
        uint64 expiresAt,
        bytes calldata walletSignature
    ) external notFrozen {
        if (msg.sender != factory.identityAuthority()) revert Unauthorized();
        if (
            actorId == 0 || destination == address(0) || destination == address(this) || claimDigest == bytes32(0)
                || expiresAt < block.timestamp || bindings[actorId].version != expectedVersion
        ) revert InvalidBinding();
        if (!signedBy(
                bindingDigest(actorId, destination, expectedVersion, claimDigest, expiresAt),
                destination,
                walletSignature
            )) {
            revert InvalidWalletSignature();
        }
        uint64 version = expectedVersion + 1;
        uint64 activatesAt = uint64(block.timestamp);
        if (expectedVersion != 0) {
            Binding storage latest = bindings[actorId];
            if (block.timestamp >= latest.activatesAt) {
                if (latest.cancelled) delete priorBindings[actorId];
                else priorBindings[actorId] = latest;
            }
            activatesAt += REBIND_DELAY;
        }
        bindings[actorId] = Binding(destination, version, claimDigest, activatesAt, false);
        emit DestinationBound(actorId, destination, version, claimDigest, activatesAt);
    }

    /// @notice The owner cancels a replacement binding that has not activated yet at any time. While the binding in
    /// force before it is live, that binding stays payable and the cancel is free; otherwise the cancel counts toward
    /// MAX_CANCELS_BETWEEN_PAYMENTS like any other. An active binding is cancelled only after the payout deadline,
    /// during its review window or an award's commit window, so the owner cannot block awards while the prize is open.
    /// No cancel counts while an identity authority rotation is pending.
    function cancelBinding(uint64 actorId, uint64 expectedVersion) external {
        if (msg.sender != owner) revert Unauthorized();
        Binding storage binding = bindings[actorId];
        if (
            binding.version == 0 || binding.version != expectedVersion || binding.cancelled
                || binding.version == paidVersion[actorId]
        ) revert InvalidBinding();
        if (block.timestamp < binding.activatesAt) {
            Binding storage prior = priorBindings[actorId];
            if (prior.version == 0 || prior.cancelled) _countCancel(actorId);
            binding.cancelled = true;
            binding.activatesAt = type(uint64).max;
            emit BindingCancelled(actorId, expectedVersion);
            return;
        }
        if (block.timestamp < payoutDeadline) revert Locked();
        uint64 committedAt = lastCommittedAt[actorId];
        bool walletReviewWindow = block.timestamp < uint256(binding.activatesAt) + bindingDelay;
        bool commitWindow = committedAt != 0 && block.timestamp < committedAt + bindingDelay;
        if (!walletReviewWindow && !commitWindow) revert InvalidBinding();
        _countCancel(actorId);
        binding.cancelled = true;
        emit BindingCancelled(actorId, expectedVersion);
    }

    function _countCancel(uint64 actorId) private {
        if (factory.pendingIdentityAuthority() != address(0)) return;
        if (cancelCount[actorId] >= MAX_CANCELS_BETWEEN_PAYMENTS) revert CancelLimit();
        cancelCount[actorId] += 1;
    }

    /// @notice While the factory is frozen, its registrar voids an actor's latest binding, active or waiting, and the
    /// binding in force before it, so nothing is payable to the actor. Awards stay committed and unpaid. Once unfrozen
    /// the actor binds again; that binding is a replacement and activates REBIND_DELAY later. For bindings a stolen
    /// identity key wrote.
    function voidBinding(uint64 actorId) external {
        if (msg.sender != factory.registrar()) revert Unauthorized();
        Binding storage binding = bindings[actorId];
        if (!factory.frozen() || binding.version == 0 || (binding.cancelled && priorBindings[actorId].version == 0)) {
            revert InvalidInput();
        }
        binding.cancelled = true;
        binding.activatesAt = uint64(block.timestamp);
        delete priorBindings[actorId];
        emit BindingVoided(actorId, binding.version);
    }

    /// @notice The binding a payment to this actor would use now: the latest binding once active and
    /// uncancelled, or while it waits to activate, the binding in force before it.
    function payableBinding(uint64 actorId) public view returns (address destination, uint64 version) {
        Binding storage binding = bindings[actorId];
        if (block.timestamp < binding.activatesAt) binding = priorBindings[actorId];
        if (binding.version != 0 && !binding.cancelled) return (binding.destination, binding.version);
        return (address(0), 0);
    }

    /// @notice Pays an award to its actor's current binding once the award's commit delay has passed. Anyone can
    /// call it. Refused while the factory is frozen.
    function pay(bytes32 id, uint64 expectedBindingVersion) external nonReentrant notFrozen {
        Award storage award = _awards[id];
        if (award.actorId == 0 || award.paid || reclaimed[id]) revert InvalidInput();
        if (block.timestamp < award.committedAt + bindingDelay) revert AwardPending();
        (address destination, uint64 version) = payableBinding(award.actorId);
        if (version == 0 || version != expectedBindingVersion) revert InvalidBinding();
        paidVersion[award.actorId] = version;
        cancelCount[award.actorId] = 0;
        uint128 net = award.gross - award.fee;
        award.paid = true;
        reservedPrincipal -= net;
        reservedFees -= award.fee;
        totalPaid += net;
        totalPayoutFees += award.fee;
        accruedFees += award.fee;
        sendExact(destination, net);
        emit Paid(id, award.actorId, destination, version, award.gross, net, award.fee);
    }

    /// @notice Merkle root of an award list. A leaf is keccak256(0x00, actorId, gross, sourceDigest) and a node is
    /// keccak256(0x01, left, right), packed; an odd last node moves up unchanged.
    function awardRoot(PrizeAward[] calldata entries) public pure returns (bytes32) {
        uint256 count = entries.length;
        if (count == 0) revert InvalidInput();
        bytes32[] memory level = new bytes32[](count);
        for (uint256 i; i < count; ++i) {
            level[i] =
                keccak256(abi.encodePacked(uint8(0), entries[i].actorId, entries[i].gross, entries[i].sourceDigest));
        }
        while (count > 1) {
            uint256 next = (count + 1) / 2;
            for (uint256 i; i < next; ++i) {
                uint256 left = 2 * i;
                level[i] = left + 1 < count
                    ? keccak256(abi.encodePacked(uint8(1), level[left], level[left + 1]))
                    : level[left];
            }
            count = next;
        }
        return level[0];
    }

    /// @notice The digest the split signer signs to attest a split for a round.
    function splitDigest(bytes32 root, uint128 total, uint32 count, uint32 round) public view returns (bytes32) {
        return keccak256(
            abi.encodePacked(
                "\x19\x01", domainSeparator(), keccak256(abi.encode(SPLIT_TYPEHASH, root, total, count, round))
            )
        );
    }

    /// @notice The digest the split signer signs to attest a batch of sponsor picks.
    function picksDigest(bytes32 root, uint128 total, uint32 count, uint32 batch) public view returns (bytes32) {
        return keccak256(
            abi.encodePacked(
                "\x19\x01", domainSeparator(), keccak256(abi.encode(PICKS_TYPEHASH, root, total, count, batch))
            )
        );
    }

    /// @notice Number of sponsor-pick batches committed so far.
    function picksBatches() external view returns (uint32) {
        return _picksBatches;
    }

    /// @notice The owner commits one batch of at most MAX_CHUNK_ENTRIES sponsor picks attested by the split signer,
    /// once the window has ended and before the payout deadline. Batches are numbered consecutively and each commit
    /// is all or nothing. Refused while the factory is frozen.
    function commitPicks(PrizeAward[] calldata entries, uint32 batch, bytes calldata attestation) external notFrozen {
        if (msg.sender != owner) revert Unauthorized();
        if (rule != AwardRule.SponsorPicks) revert InvalidInput();
        if (block.timestamp < windowEnd) revert TooEarly();
        if (block.timestamp >= payoutDeadline) revert WindowClosed();
        if (entries.length == 0 || entries.length > MAX_CHUNK_ENTRIES) revert InvalidInput();
        if (batch != _picksBatches + 1) revert InvalidInput();
        uint128 total;
        for (uint256 i; i < entries.length; ++i) {
            total += entries[i].gross;
        }
        bytes32 root = awardRoot(entries);
        uint32 count = uint32(entries.length);
        if (!signedBy(picksDigest(root, total, count, batch), factory.splitSigner(), attestation)) {
            revert InvalidAttestation();
        }
        _picksBatches = batch;
        for (uint256 i; i < entries.length; ++i) {
            _commit(entries[i].sourceDigest, entries[i].actorId, entries[i].gross);
        }
        emit PicksCommitted(batch, root, total, count);
    }

    /// @notice The current split proposal.
    function split()
        external
        view
        returns (
            bytes32 root,
            uint128 total,
            uint32 count,
            uint32 round,
            uint64 proposedAt,
            bool objected,
            bool committed
        )
    {
        SplitState storage s = _split;
        return (s.root, s.total, s.count, s.round, s.proposedAt, s.objected, s.committed);
    }

    /// @notice The current split's chunk count, the bitmask of its committed chunks, and whether the registrar
    /// voided it.
    function splitChunks() external view returns (uint8 chunks, uint16 committedChunks, bool voided) {
        return (_split.chunks, _split.committedChunks, _split.voided);
    }

    /// @notice The root of one chunk of the current split.
    function splitChunkRoot(uint256 index) external view returns (bytes32) {
        if (index >= _split.chunks) revert InvalidInput();
        return _chunkRoots[index];
    }

    /// @notice Anyone may submit the split signer's attested split, whose root is keccak256 over the ordered chunk
    /// roots (each the awardRoot of its chunk), once the window has ended and at least
    /// SPLIT_REVIEW before the backstop, so every accepted proposal can be committed before it. The split is 1 to
    /// MAX_SPLIT_CHUNKS chunks of 1 to MAX_CHUNK_ENTRIES awards, each with a positive actor, gross and source; sources
    /// rise strictly across the whole split, none was used before, and the total fits the free balance. A new proposal
    /// is accepted only when none exists or the previous one was objected or voided. Refused while the factory is
    /// frozen.
    function proposeSplit(PrizeAward[][] calldata chunks, bytes calldata attestation) external notFrozen {
        if (rule != AwardRule.Split) revert InvalidInput();
        if (block.timestamp < windowEnd) revert TooEarly();
        if (block.timestamp >= uint256(windowEnd) + BACKSTOP - SPLIT_REVIEW) revert WindowClosed();
        uint256 chunkCount = chunks.length;
        if (chunkCount == 0 || chunkCount > MAX_SPLIT_CHUNKS) revert InvalidInput();
        SplitState storage s = _split;
        if (s.round != 0) {
            if (s.committed || s.committedChunks != 0) revert InvalidInput();
            if (!s.objected && !s.voided) revert SplitPending();
        }
        bytes32[] memory roots = new bytes32[](chunkCount);
        uint256 total;
        uint256 count;
        bytes32 lastSource;
        for (uint256 c; c < chunkCount; ++c) {
            PrizeAward[] calldata chunk = chunks[c];
            if (chunk.length == 0 || chunk.length > MAX_CHUNK_ENTRIES) revert InvalidInput();
            for (uint256 i; i < chunk.length; ++i) {
                PrizeAward calldata e = chunk[i];
                if (e.actorId == 0 || e.gross == 0 || e.sourceDigest <= lastSource) revert InvalidInput();
                if (consumedSources(e.sourceDigest)) revert DuplicateAward();
                lastSource = e.sourceDigest;
                total += e.gross;
            }
            count += chunk.length;
            roots[c] = awardRoot(chunk);
        }
        if (total > freeBalance) revert InsufficientFreeBalance();
        bytes32 root = keccak256(abi.encodePacked(roots));
        uint32 round = s.round + 1;
        if (!signedBy(splitDigest(root, uint128(total), uint32(count), round), factory.splitSigner(), attestation)) {
            revert InvalidAttestation();
        }
        for (uint256 c; c < chunkCount; ++c) {
            _chunkRoots[c] = roots[c];
        }
        _split = SplitState(
            root,
            uint128(total),
            uint32(count),
            round,
            uint64(block.timestamp),
            false,
            false,
            false,
            uint8(chunkCount),
            0
        );
        emit SplitProposed(round, root, uint128(total), uint32(count));
    }

    /// @notice The owner may object to one proposal during its review period, once per vault. An objection never
    /// releases the pot early: it stays locked until a later split is committed or the backstop passes.
    function objectSplit() external {
        if (msg.sender != owner) revert Unauthorized();
        SplitState storage s = _split;
        if (s.round == 0 || s.objected || s.committed || s.voided) revert InvalidInput();
        if (objectionUsed) revert ObjectionUsed();
        if (block.timestamp >= uint256(s.proposedAt) + SPLIT_REVIEW) revert WindowClosed();
        objectionUsed = true;
        s.objected = true;
        emit SplitObjectionRecorded(s.round);
    }

    /// @notice While the factory is frozen, its registrar voids the pending split before any of its chunks is
    /// committed, so a new round can be proposed once unfrozen. Voiding does not use the owner's objection and does
    /// not open the lock.
    function voidSplit() external {
        if (msg.sender != factory.registrar()) revert Unauthorized();
        SplitState storage s = _split;
        if (!factory.frozen() || s.round == 0 || s.objected || s.committed || s.voided || s.committedChunks != 0) {
            revert InvalidInput();
        }
        s.voided = true;
        emit SplitVoided(s.round);
    }

    /// @notice Anyone may commit one chunk of the proposed split, once, after its review period has passed without
    /// an objection. The split is committed when every chunk is. Refused while the factory is frozen.
    function commitSplitChunk(uint256 index, PrizeAward[] calldata chunk) external notFrozen {
        SplitState storage s = _split;
        if (s.round == 0 || s.committed) revert InvalidInput();
        if (s.objected) revert SplitObjected();
        if (s.voided) revert VoidedSplit();
        if (block.timestamp < uint256(s.proposedAt) + SPLIT_REVIEW) revert SplitPending();
        if (index >= s.chunks) revert InvalidInput();
        uint16 bit = uint16(1) << uint16(index);
        if (s.committedChunks & bit != 0 || awardRoot(chunk) != _chunkRoots[index]) revert InvalidInput();
        uint16 done = s.committedChunks | bit;
        s.committedChunks = done;
        for (uint256 i; i < chunk.length; ++i) {
            _commit(chunk[i].sourceDigest, chunk[i].actorId, chunk[i].gross);
        }
        emit SplitChunkCommitted(s.round, uint8(index));
        if (done == (uint16(1) << uint16(s.chunks)) - 1) {
            s.committed = true;
            emit SplitCommitted(s.round, s.root, s.total);
        }
    }

    /// @notice True once the owner may withdraw free funds: always from the window end plus BACKSTOP; before that,
    /// from the payout deadline for a sponsor-picks pot, and for a split pot only once its split is committed. While
    /// the factory is frozen these clocks keep running, so a frozen split pot can reach the backstop uncommitted.
    function withdrawableNow() public view returns (bool) {
        if (block.timestamp >= uint256(windowEnd) + BACKSTOP) return true;
        if (block.timestamp < payoutDeadline) return false;
        return rule == AwardRule.SponsorPicks || _split.committed;
    }

    /// @notice The owner withdraws free funds less the 2% fee once the lock allows it.
    function withdrawUnused(uint128 gross) external nonReentrant {
        if (msg.sender != owner) revert Unauthorized();
        if (gross == 0) revert InvalidInput();
        if (!withdrawableNow()) revert Locked();
        if (gross > freeBalance) revert InsufficientFreeBalance();
        freeBalance -= gross;
        uint128 fee = payoutFee(gross);
        totalGrossWithdrawn += gross;
        totalWithdrawalFees += fee;
        accruedFees += fee;
        sendExact(owner, gross - fee);
        emit UnusedWithdrawn(owner, gross, gross - fee, fee);
    }

    /// @notice The owner returns an unpaid award to free funds 365 days after its commit. It can never be paid.
    function reclaimAward(bytes32 id) external {
        if (msg.sender != owner) revert Unauthorized();
        Award storage award = _awards[id];
        if (award.actorId == 0 || award.paid || reclaimed[id]) revert InvalidInput();
        if (block.timestamp < uint256(award.committedAt) + UNCLAIMED_AFTER) revert TooEarly();
        reclaimed[id] = true;
        reservedPrincipal -= award.gross - award.fee;
        reservedFees -= award.fee;
        freeBalance += award.gross;
        emit AwardReclaimed(id, award.gross);
    }

    /// @notice Anyone can move accrued fees to the fee recipient. Only this call depends on that address.
    function claimFees() external nonReentrant {
        uint128 amount = accruedFees;
        if (amount == 0) revert InvalidInput();
        accruedFees = 0;
        sendExact(feeRecipient, amount);
        emit FeesClaimed(feeRecipient, amount);
    }

    function sendExact(address destination, uint256 amount) private {
        if (amount == 0) return;
        uint256 beforeVault = token.balanceOf(address(this));
        uint256 beforeRecipient = token.balanceOf(destination);
        callToken(abi.encodeCall(IERC20.transfer, (destination, amount)));
        if (
            token.balanceOf(address(this)) != beforeVault - amount
                || token.balanceOf(destination) != beforeRecipient + amount
        ) revert TransferFailed();
    }

    function callToken(bytes memory data) private {
        (bool ok, bytes memory result) = address(token).call(data);
        if (!ok || (result.length != 0 && (result.length != 32 || !abi.decode(result, (bool))))) {
            revert TransferFailed();
        }
    }
}

/// @notice Creates prize vaults. The registrar manages the token allowlist, can freeze bindings, splits, picks and
/// payments in every vault at once, voids splits and bindings while frozen, and proposes rotations of the identity
/// authority (binds wallets), of the split signer (attests splits and picks) and of itself, each taking effect 7 days
/// later. The registrar is the root of trust for split pots and must be a multisig. No contract here can be upgraded.
contract PrizeFactory {
    uint64 public constant AUTHORITY_ROTATION_DELAY = 7 days;
    uint64 public constant MIN_PAYOUT_PERIOD = 14 days;
    uint64 public constant MAX_FACTORY_BINDING_DELAY = MIN_PAYOUT_PERIOD;
    uint64 public constant MAX_PAYOUT_PERIOD = 90 days;

    error DuplicatePrize();
    error RotationPending();
    error NoRotationPending();

    PrizeVaultDeployer public immutable deployer;
    address public immutable feeRecipient;
    uint64 public immutable bindingDelay;
    address public identityAuthority;
    address public pendingIdentityAuthority;
    uint64 public identityAuthorityEffectiveAt;
    address public splitSigner;
    address public pendingSplitSigner;
    uint64 public splitSignerEffectiveAt;
    address public registrar;
    address public pendingRegistrar;
    uint64 public registrarEffectiveAt;
    bool public frozen;
    mapping(address => bool) public allowedToken;
    mapping(bytes32 => address) private _vaults;

    event PrizeCreated(
        bytes32 indexed prizeId,
        address indexed vault,
        address indexed owner,
        address token,
        uint64 windowEnd,
        AwardRule rule
    );
    event TokenAllowed(address indexed token, bool allowed);
    event IdentityAuthorityRotationProposed(address indexed current, address indexed proposed, uint64 effectiveAt);
    event IdentityAuthorityRotationCancelled(address indexed proposed);
    event IdentityAuthorityRotated(address indexed previous, address indexed next);
    event SplitSignerRotationProposed(address indexed current, address indexed proposed, uint64 effectiveAt);
    event SplitSignerRotationCancelled(address indexed proposed);
    event SplitSignerRotated(address indexed previous, address indexed next);
    event RegistrarTransferProposed(address indexed current, address indexed proposed, uint64 effectiveAt);
    event RegistrarTransferCancelled(address indexed proposed);
    event RegistrarTransferred(address indexed previous, address indexed next);
    event FactoryFrozen();
    event FactoryUnfrozen();

    modifier onlyRegistrar() {
        if (msg.sender != registrar) revert PrizeVault.Unauthorized();
        _;
    }

    constructor(
        address registrar_,
        address identityAuthority_,
        address splitSigner_,
        address feeRecipient_,
        uint64 bindingDelay_,
        address[] memory allowedTokens
    ) {
        if (
            registrar_ == address(0) || identityAuthority_ == address(0) || splitSigner_ == address(0)
                || feeRecipient_ == address(0) || registrar_ == identityAuthority_ || registrar_ == splitSigner_
                || registrar_ == feeRecipient_ || identityAuthority_ == splitSigner_
                || identityAuthority_ == feeRecipient_ || splitSigner_ == feeRecipient_ || registrar_ == address(this)
                || identityAuthority_ == address(this) || splitSigner_ == address(this)
                || feeRecipient_ == address(this)
        ) revert PrizeVault.InvalidInput();
        if (bindingDelay_ > MAX_BINDING_DELAY || bindingDelay_ > MAX_FACTORY_BINDING_DELAY) {
            revert PrizeVault.InvalidInput();
        }
        deployer = new PrizeVaultDeployer();
        registrar = registrar_;
        identityAuthority = identityAuthority_;
        splitSigner = splitSigner_;
        feeRecipient = feeRecipient_;
        bindingDelay = bindingDelay_;
        for (uint256 i = 0; i < allowedTokens.length; i++) {
            if (allowedTokens[i] == address(0)) revert PrizeVault.InvalidInput();
            allowedToken[allowedTokens[i]] = true;
            emit TokenAllowed(allowedTokens[i], true);
        }
    }

    /// @notice The vault an owner created for a prize ID. Prize IDs are per owner.
    function vaults(address owner, bytes32 prizeId) external view returns (address) {
        return _vaults[keccak256(abi.encode(owner, prizeId))];
    }

    /// @notice The registrar allows or disallows a token for new prizes. Existing prizes are unaffected.
    function setAllowedToken(address token, bool allowed) external onlyRegistrar {
        if (token == address(0)) revert PrizeVault.InvalidInput();
        allowedToken[token] = allowed;
        emit TokenAllowed(token, allowed);
    }

    /// @notice The caller becomes the owner of a new vault for this prize ID, which is the caller's own: another
    /// owner may use the same ID, the same owner may not.
    function createPrize(
        bytes32 prizeId,
        address token,
        uint64 windowStart,
        uint64 windowEnd,
        uint64 payoutDeadline,
        AwardRule rule,
        uint128 statedAmount
    ) external returns (address vault) {
        bytes32 key = keccak256(abi.encode(msg.sender, prizeId));
        if (_vaults[key] != address(0)) revert DuplicatePrize();
        if (
            prizeId == bytes32(0) || !allowedToken[token] || windowEnd <= windowStart || windowEnd <= block.timestamp
                || statedAmount == 0 || payoutDeadline < uint256(windowEnd) + MIN_PAYOUT_PERIOD
                || payoutDeadline > uint256(windowEnd) + MAX_PAYOUT_PERIOD
        ) revert PrizeVault.InvalidInput();
        vault = deployer.deploy(prizeId, token, msg.sender, windowStart, windowEnd, payoutDeadline, rule, statedAmount);
        _vaults[key] = vault;
        emit PrizeCreated(prizeId, vault, msg.sender, token, windowEnd, rule);
    }

    /// @notice The registrar freezes bindings, split proposals and commits, picks and payments in every vault at
    /// once. Deposits, objections, withdrawals, reclaims and fee claims still work, and every vault's payout deadline
    /// and backstop keep running, so a long freeze can let a sponsor withdraw a split pot at its backstop and reclaim
    /// unpaid awards after a year.
    function freeze() external onlyRegistrar {
        if (frozen) revert PrizeVault.InvalidInput();
        frozen = true;
        emit FactoryFrozen();
    }

    /// @notice The registrar lifts a freeze, only once no rotation of either key is pending.
    function unfreeze() external onlyRegistrar {
        if (!frozen) revert PrizeVault.InvalidInput();
        if (pendingIdentityAuthority != address(0) || pendingSplitSigner != address(0)) revert RotationPending();
        frozen = false;
        emit FactoryUnfrozen();
    }

    function distinctKey(address next) private view returns (bool) {
        return next != address(0) && next != address(this) && next != identityAuthority && next != splitSigner
            && next != registrar && next != feeRecipient && next != pendingIdentityAuthority
            && next != pendingSplitSigner && next != pendingRegistrar;
    }

    /// @notice The registrar proposes its successor, distinct from every other key, effective after the same notice
    /// period. One proposal at a time.
    function proposeRegistrar(address next) external onlyRegistrar {
        if (!distinctKey(next)) revert PrizeVault.InvalidInput();
        if (pendingRegistrar != address(0)) revert RotationPending();
        uint64 effectiveAt = uint64(block.timestamp) + AUTHORITY_ROTATION_DELAY;
        pendingRegistrar = next;
        registrarEffectiveAt = effectiveAt;
        emit RegistrarTransferProposed(registrar, next, effectiveAt);
    }

    /// @notice The registrar withdraws its own pending successor.
    function cancelRegistrarTransfer() external onlyRegistrar {
        address proposed = pendingRegistrar;
        if (proposed == address(0)) revert NoRotationPending();
        delete pendingRegistrar;
        delete registrarEffectiveAt;
        emit RegistrarTransferCancelled(proposed);
    }

    /// @notice The proposed registrar takes over once the notice period has passed.
    function acceptRegistrar() external {
        address next = pendingRegistrar;
        if (msg.sender != next || next == address(0)) revert PrizeVault.Unauthorized();
        if (block.timestamp < registrarEffectiveAt) revert PrizeVault.RotationNotReady();
        address previous = registrar;
        registrar = next;
        delete pendingRegistrar;
        delete registrarEffectiveAt;
        emit RegistrarTransferred(previous, next);
    }

    /// @notice Starts the notice period for a replacement identity authority, distinct from every other key. One
    /// proposal at a time.
    function proposeIdentityAuthority(address next) external onlyRegistrar {
        if (!distinctKey(next)) revert PrizeVault.InvalidInput();
        if (pendingIdentityAuthority != address(0)) revert RotationPending();
        uint64 effectiveAt = uint64(block.timestamp) + AUTHORITY_ROTATION_DELAY;
        pendingIdentityAuthority = next;
        identityAuthorityEffectiveAt = effectiveAt;
        emit IdentityAuthorityRotationProposed(identityAuthority, next, effectiveAt);
    }

    /// @notice The registrar withdraws its own pending proposal.
    function cancelIdentityAuthorityRotation() external onlyRegistrar {
        address proposed = pendingIdentityAuthority;
        if (proposed == address(0)) revert NoRotationPending();
        delete pendingIdentityAuthority;
        delete identityAuthorityEffectiveAt;
        emit IdentityAuthorityRotationCancelled(proposed);
    }

    /// @notice Anyone may execute a proposal once its notice period has passed.
    function executeIdentityAuthorityRotation() external {
        address next = pendingIdentityAuthority;
        if (next == address(0)) revert NoRotationPending();
        if (block.timestamp < identityAuthorityEffectiveAt) revert PrizeVault.RotationNotReady();
        address previous = identityAuthority;
        identityAuthority = next;
        delete pendingIdentityAuthority;
        delete identityAuthorityEffectiveAt;
        emit IdentityAuthorityRotated(previous, next);
    }

    /// @notice Starts the notice period for a replacement split signer, distinct from every other key. One proposal
    /// at a time.
    function proposeSplitSigner(address next) external onlyRegistrar {
        if (!distinctKey(next)) revert PrizeVault.InvalidInput();
        if (pendingSplitSigner != address(0)) revert RotationPending();
        uint64 effectiveAt = uint64(block.timestamp) + AUTHORITY_ROTATION_DELAY;
        pendingSplitSigner = next;
        splitSignerEffectiveAt = effectiveAt;
        emit SplitSignerRotationProposed(splitSigner, next, effectiveAt);
    }

    /// @notice The registrar withdraws its own pending split signer proposal.
    function cancelSplitSignerRotation() external onlyRegistrar {
        address proposed = pendingSplitSigner;
        if (proposed == address(0)) revert NoRotationPending();
        delete pendingSplitSigner;
        delete splitSignerEffectiveAt;
        emit SplitSignerRotationCancelled(proposed);
    }

    /// @notice Anyone may execute a split signer proposal once its notice period has passed.
    function executeSplitSignerRotation() external {
        address next = pendingSplitSigner;
        if (next == address(0)) revert NoRotationPending();
        if (block.timestamp < splitSignerEffectiveAt) revert PrizeVault.RotationNotReady();
        address previous = splitSigner;
        splitSigner = next;
        delete pendingSplitSigner;
        delete splitSignerEffectiveAt;
        emit SplitSignerRotated(previous, next);
    }
}

/// @notice Holds the vault creation code so the factory stays within the contract size limit. Only the factory that
/// created it deploys vaults through it.
contract PrizeVaultDeployer {
    PrizeFactory public immutable factory;

    constructor() {
        factory = PrizeFactory(msg.sender);
    }

    /// @notice Deploys one vault on the factory's behalf.
    function deploy(
        bytes32 prizeId,
        address token,
        address owner,
        uint64 windowStart,
        uint64 windowEnd,
        uint64 payoutDeadline,
        AwardRule rule,
        uint128 statedAmount
    ) external returns (address) {
        if (msg.sender != address(factory)) revert PrizeVault.Unauthorized();
        return address(
            new PrizeVault(
                factory, prizeId, IERC20(token), owner, windowStart, windowEnd, payoutDeadline, rule, statedAmount
            )
        );
    }
}
