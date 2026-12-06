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
        uint128 gross;
        uint128 fee;
        bytes32 sourceDigest;
        uint64 committedAt;
        bool paid;
    }

    /// @dev The latest authority binding for an actor. activatesAt records its immediate activation.
    struct Binding {
        address destination;
        uint64 version;
        bytes32 claimDigest;
        uint64 activatesAt;
        bool cancelled;
    }

    uint8 public constant MAX_CANCELS_BETWEEN_PAYMENTS = 3;

    bytes32 private constant BINDING_TYPEHASH = keccak256(
        "DestinationBinding(uint64 actorId,address destination,uint64 expectedVersion,bytes32 claimDigest,uint64 expiresAt)"
    );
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

    event Deposited(address indexed depositor, uint128 amount);
    event AwardCommitted(bytes32 indexed id, uint64 indexed actorId, uint128 gross, uint128 fee, bytes32 sourceDigest);
    event DestinationBound(
        uint64 indexed actorId, address indexed destination, uint64 version, bytes32 claimDigest, uint64 activatesAt
    );
    event BindingCancelled(uint64 indexed actorId, uint64 version);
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
    mapping(bytes32 => Award) public awards;
    mapping(bytes32 => bool) public consumedSources;
    mapping(uint64 => Binding) public bindings;
    mapping(uint64 => uint64) public paidVersion;
    mapping(uint64 => uint64) public lastCommittedAt;
    mapping(uint64 => uint8) public cancelCount;
    bool private entered;

    modifier nonReentrant() {
        if (entered) revert ReentrantCall();
        entered = true;
        _;
        entered = false;
    }

    /// @dev Only the factory creates vaults; it supplies the terms and the fee recipient and binding delay.
    constructor(
        bytes32 prizeId_,
        IERC20 token_,
        address owner_,
        uint64 windowStart_,
        uint64 windowEnd_,
        uint64 payoutDeadline_,
        AwardRule rule_,
        uint128 statedAmount_
    ) {
        PrizeFactory factory_ = PrizeFactory(msg.sender);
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

    /// @notice The identity authority is the factory's current one.
    function identityAuthority() public view returns (address) {
        return factory.identityAuthority();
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
        if (awards[id].actorId != 0 || consumedSources[sourceDigest]) revert DuplicateAward();
        if (gross > freeBalance) revert InsufficientFreeBalance();
        uint128 fee = payoutFee(gross);
        freeBalance -= gross;
        reservedPrincipal += gross - fee;
        reservedFees += fee;
        uint64 committedAt = uint64(block.timestamp);
        awards[id] = Award(actorId, gross, fee, sourceDigest, committedAt, false);
        lastCommittedAt[actorId] = committedAt;
        consumedSources[sourceDigest] = true;
        emit AwardCommitted(id, actorId, gross, fee, sourceDigest);
    }

    /// @notice Direct authority transaction plus the destination wallet's EIP-712 signature over the same
    /// fields; chain ID and target contract bind both. expectedVersion prevents stale or reordered updates.
    function bindDestination(
        uint64 actorId,
        address destination,
        uint64 expectedVersion,
        bytes32 claimDigest,
        uint64 expiresAt,
        bytes calldata walletSignature
    ) external {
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
        bindings[actorId] = Binding(destination, version, claimDigest, activatesAt, false);
        emit DestinationBound(actorId, destination, version, claimDigest, activatesAt);
    }

    /// @notice Cancel the latest unpaid binding during its review window or an award's commit window. Refused
    /// before the payout deadline, so the owner cannot block awards while the prize is open.
    function cancelBinding(uint64 actorId, uint64 expectedVersion) external {
        if (msg.sender != owner) revert Unauthorized();
        if (block.timestamp < payoutDeadline) revert Locked();
        Binding storage binding = bindings[actorId];
        if (
            binding.version == 0 || binding.version != expectedVersion || binding.cancelled
                || binding.version == paidVersion[actorId]
        ) revert InvalidBinding();
        uint64 committedAt = lastCommittedAt[actorId];
        bool walletReviewWindow = block.timestamp < uint256(binding.activatesAt) + bindingDelay;
        bool commitWindow = committedAt != 0 && block.timestamp < committedAt + bindingDelay;
        if (!walletReviewWindow && !commitWindow) revert InvalidBinding();
        if (factory.pendingIdentityAuthority() == address(0)) {
            if (cancelCount[actorId] >= MAX_CANCELS_BETWEEN_PAYMENTS) revert CancelLimit();
            cancelCount[actorId] += 1;
        }
        binding.cancelled = true;
        emit BindingCancelled(actorId, expectedVersion);
    }

    /// @notice The binding a payment to this actor would use now: the latest verified, uncancelled binding.
    function payableBinding(uint64 actorId) public view returns (address destination, uint64 version) {
        Binding storage binding = bindings[actorId];
        if (binding.version != 0 && !binding.cancelled && block.timestamp >= binding.activatesAt) {
            return (binding.destination, binding.version);
        }
        return (address(0), 0);
    }

    /// @notice Pays an award to its actor's current binding once the award's commit delay has passed. Anyone can call it.
    function pay(bytes32 id, uint64 expectedBindingVersion) external nonReentrant {
        Award storage award = awards[id];
        if (award.actorId == 0 || award.paid) revert InvalidInput();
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

/// @notice Creates prize vaults. The registrar manages the token allowlist and proposes identity authority
/// rotations, which take effect 7 days later. Neither this factory nor its vaults can be upgraded.
contract PrizeFactory {
    uint64 public constant AUTHORITY_ROTATION_DELAY = 7 days;
    uint64 public constant MIN_PAYOUT_PERIOD = 14 days;
    uint64 public constant MAX_FACTORY_BINDING_DELAY = MIN_PAYOUT_PERIOD;
    uint64 public constant MAX_PAYOUT_PERIOD = 90 days;

    error DuplicatePrize();
    error RotationPending();
    error NoRotationPending();

    address public immutable registrar;
    address public immutable feeRecipient;
    uint64 public immutable bindingDelay;
    address public identityAuthority;
    address public pendingIdentityAuthority;
    uint64 public identityAuthorityEffectiveAt;
    mapping(address => bool) public allowedToken;
    mapping(bytes32 => address) public vaults;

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

    modifier onlyRegistrar() {
        if (msg.sender != registrar) revert PrizeVault.Unauthorized();
        _;
    }

    constructor(
        address registrar_,
        address identityAuthority_,
        address feeRecipient_,
        uint64 bindingDelay_,
        address[] memory allowedTokens
    ) {
        if (
            registrar_ == address(0) || identityAuthority_ == address(0) || feeRecipient_ == address(0)
                || registrar_ == identityAuthority_ || registrar_ == feeRecipient_
                || identityAuthority_ == feeRecipient_
        ) revert PrizeVault.InvalidInput();
        if (bindingDelay_ > MAX_BINDING_DELAY || bindingDelay_ > MAX_FACTORY_BINDING_DELAY) {
            revert PrizeVault.InvalidInput();
        }
        registrar = registrar_;
        identityAuthority = identityAuthority_;
        feeRecipient = feeRecipient_;
        bindingDelay = bindingDelay_;
        for (uint256 i = 0; i < allowedTokens.length; i++) {
            if (allowedTokens[i] == address(0)) revert PrizeVault.InvalidInput();
            allowedToken[allowedTokens[i]] = true;
            emit TokenAllowed(allowedTokens[i], true);
        }
    }

    /// @notice The registrar allows or disallows a token for new prizes. Existing prizes are unaffected.
    function setAllowedToken(address token, bool allowed) external onlyRegistrar {
        if (token == address(0)) revert PrizeVault.InvalidInput();
        allowedToken[token] = allowed;
        emit TokenAllowed(token, allowed);
    }

    /// @notice The caller becomes the owner of a new vault for this prize ID.
    function createPrize(
        bytes32 prizeId,
        address token,
        uint64 windowStart,
        uint64 windowEnd,
        uint64 payoutDeadline,
        AwardRule rule,
        uint128 statedAmount
    ) external returns (address vault) {
        if (vaults[prizeId] != address(0)) revert DuplicatePrize();
        if (
            prizeId == bytes32(0) || !allowedToken[token] || windowEnd <= windowStart || statedAmount == 0
                || payoutDeadline < uint256(windowEnd) + MIN_PAYOUT_PERIOD
                || payoutDeadline > uint256(windowEnd) + MAX_PAYOUT_PERIOD
        ) revert PrizeVault.InvalidInput();
        vault = address(
            new PrizeVault(
                prizeId, IERC20(token), msg.sender, windowStart, windowEnd, payoutDeadline, rule, statedAmount
            )
        );
        vaults[prizeId] = vault;
        emit PrizeCreated(prizeId, vault, msg.sender, token, windowEnd, rule);
    }

    /// @notice Starts the notice period for a replacement identity authority. One proposal at a time.
    function proposeIdentityAuthority(address next) external onlyRegistrar {
        if (next == address(0) || next == identityAuthority || next == registrar || next == feeRecipient) {
            revert PrizeVault.InvalidInput();
        }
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
}
