// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {IERC20, MAX_BINDING_DELAY} from "./ProjectEscrow.sol";

/// @notice How a prize pot is awarded: split among accepted recipients, or picked by the sponsor.
enum AwardRule {
    Split,
    SponsorPicks
}

/// @notice Non-upgradeable sponsor-funded prize pot, locked until its window ends. Tokens must have exact transfers.
contract PrizeVault {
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

    event Deposited(address indexed depositor, uint128 amount);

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
