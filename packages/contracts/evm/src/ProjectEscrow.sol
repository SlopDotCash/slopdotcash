// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {ERC1967Proxy} from "../vendor/openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";
import {ERC1967Utils} from "../vendor/openzeppelin/contracts/proxy/ERC1967/ERC1967Utils.sol";
import {UUPSUpgradeable} from "../vendor/openzeppelin/contracts/proxy/utils/UUPSUpgradeable.sol";
import {Initializable} from "../vendor/openzeppelin/contracts/proxy/utils/Initializable.sol";
import {EscrowMath} from "./EscrowMath.sol";
import {AutomaticPayout, AutomaticPayoutVersion} from "./AutomaticPayout.sol";
import {MONTHLY_CUTOFF_DELAY, MonthlyCalendar} from "./MonthlyCalendar.sol";

interface IERC20 {
    function balanceOf(address account) external view returns (uint256);
    function transfer(address to, uint256 value) external returns (bool);
    function transferFrom(address from, address to, uint256 value) external returns (bool);
    function decimals() external view returns (uint8);
}

/// @dev Bounds on award-commit and unpaid-binding review periods. Wallet activation is immediate.
uint64 constant MIN_BINDING_DELAY = 0;
uint64 constant MAX_BINDING_DELAY = 30 days;

/// @notice What a vault holds funds for. One owner can hold one vault per project, token and purpose, so
/// ordinary awards and private bounties never share a balance (owner decision D13). A SponsoredBounty vault holds
/// the bounties of a programme that charges its sponsor the security fee on top of each award.
enum Purpose {
    Ordinary,
    Bounty,
    SponsoredBounty
}

/// @notice Upgradeable single-project, single-asset, single-purpose escrow for native ETH or a standard ERC-20. Its
/// EIP-712 signatures use domain version 5.
/// @dev A binding needs the identity authority's transaction and the destination wallet's signature.
/// The latest verified binding activates immediately; earlier versions never pay. An award still waits
/// bindingDelay after commitment. The owner may cancel an unpaid binding during its review window or an
/// award's commit window, subject to MAX_CANCELS_BETWEEN_PAYMENTS. Payment and cancellation may race:
/// cancellation is effective only if mined first. It cannot guarantee recovery from a compromised
/// identity authority that also controls the destination key. Factory authority rotation has no mandatory delay. Fees accrue separately, so a blocked fee recipient cannot stop payouts.
/// Anyone may deposit; deposits join one free balance that only the owner commits or refunds to itself. An
/// ordinary vault also accepts one monthly allocation per calendar month from anyone, when the owner has
/// turned it on or pledged that month, the identity authority signed it, and its total is within the owner's
/// monthly cap or the month's pledge. An open month pledge holds its funds: withdrawals and owner commits use
/// only unpledged free funds until the month is reserved or its commit window closes.
/// The payout fee and the unused-fund withdrawal fee of an ordinary vault are the project pool fee: 2%
/// (ceil(gross / 50)) for reward months through December 2026 and 10% (ceil(gross / 10)) from January 2027
/// (operator decision, 14 December 2026). A monthly award pays the fee of its allocation's period; an owner's
/// hand award and a withdrawal pay the fee of the UTC month of their block, so awarding free funds to oneself
/// costs the same as withdrawing them (#907). Each fee rounds up once per award or withdrawal, so splitting an
/// amount never lowers the fee. Tokens must have exact transfers: a fee-on-transfer deposit or payout reverts. Decimals are stored for display only; amounts are
/// token base units. The factory upgrade authority may replace vault logic without a timelock.
contract ProjectEscrow is Initializable, UUPSUpgradeable, AutomaticPayoutVersion {
    struct Award {
        uint64 actorId;
        uint128 gross;
        uint128 fee;
        bytes32 sourceDigest;
        uint64 committedAt;
        bool paid;
    }

    /// @notice One award of a monthly allocation, in the order the allocation root was built.
    struct MonthlyAward {
        uint64 actorId;
        uint128 gross;
        bytes32 sourceDigest;
    }

    /// @notice V2 execution metadata for the same immutable economic allocation. Only sources not
    /// funded at sourceSequence enter this tree. A concurrent manual commit makes admission stale.
    struct MonthlyReservation {
        bytes32 allocationDigest;
        bytes32 allocationRoot;
        uint128 wholeGross;
        uint128 remainingGross;
        uint32 count;
        uint256 sourceSequence;
    }

    struct AllocationNode {
        bytes32 hash;
        uint128 total;
    }

    struct MonthlyReserve {
        bytes32 allocationDigest;
        uint128 total;
        uint128 remaining;
        uint32 count;
        uint64 admittedAt;
    }

    /// @dev The latest authority binding for an actor. activatesAt records its immediate activation.
    struct Binding {
        address destination;
        uint64 version;
        bytes32 claimDigest;
        uint64 activatesAt;
        bool cancelled;
    }

    /// @notice The owner's irrevocable pledge of free funds to one period's monthly allocation.
    struct MonthPledge {
        uint128 amount;
        bool open;
    }

    /// @notice Maximum unpaid-binding cancellations between payments. A pending factory authority
    /// rotation waives this cap but does not prevent an eligible payment from executing first.
    uint8 public constant MAX_CANCELS_BETWEEN_PAYMENTS = 3;

    bytes32 private constant DOMAIN_TYPEHASH =
        keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");
    bytes32 private constant BINDING_TYPEHASH = keccak256(
        "DestinationBinding(uint64 actorId,address destination,uint64 expectedVersion,bytes32 claimDigest,uint64 expiresAt)"
    );
    bytes32 private constant MONTHLY_TYPEHASH = keccak256("MonthlyAllocation(uint32 period,bytes32 allocationRoot)");
    bytes32 private constant MONTHLY_RESERVE_TYPEHASH = keccak256(
        "MonthlyReserveV2(uint32 period,bytes32 allocationDigest,bytes32 allocationRoot,uint128 wholeGross,uint128 remainingGross,uint32 count,uint256 sourceSequence)"
    );
    bytes32 private constant MONTHLY_RELEASE_TYPEHASH = keccak256(
        "MonthlyRelease(uint32 period,bytes32 allocationDigest,bytes32 allocationRoot,uint128 remainingGross,uint128 releasedGross)"
    );
    /// @dev Upper bound on s for a canonical secp256k1 signature (EIP-2).
    bytes32 private constant MAX_S = 0x7FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF5D576E7357A4501DDFE92F46681B20A0;

    /// @notice Zero denotes native ETH; other addresses denote the unchanged ERC-20 asset.
    IERC20 public token;
    /// @notice The token's decimals at vault creation, for display only. The vault never scales amounts.
    uint8 public decimals;
    bytes32 public projectId;
    address public owner;
    Purpose public purpose;
    address public feeRecipient;
    /// @notice The factory that created this vault and holds the identity authority in force.
    EscrowFactory public factory;
    uint64 public bindingDelay;
    uint128 public freeBalance;
    uint128 public reservedPrincipal;
    uint128 public reservedFees;
    uint128 public totalDeposited;
    uint128 public totalPaid;
    uint128 public totalPayoutFees;
    uint128 public totalGrossWithdrawn;
    uint128 public totalWithdrawalFees;
    uint128 public accruedFees;
    /// @notice The most a monthly allocation may commit in gross, and whether anyone may submit one. Only
    /// the owner sets them; the owner turns monthly commitments off at any time.
    uint128 public monthlyCap;
    bool public monthlyEnabled;
    mapping(bytes32 => Award) public awards;
    mapping(bytes32 => bool) public consumedSources;
    mapping(uint64 => Binding) public bindings;
    /// @notice The binding version the last payment to an actor used; 0 before the first payment.
    mapping(uint64 => uint64) public paidVersion;
    mapping(uint64 => uint64) public lastCommittedAt;
    /// @notice Cancels recorded for an actor since the actor's last payment.
    mapping(uint64 => uint8) public cancelCount;
    /// @notice The allocation root committed for a period (YYYYMM); zero before its one commitment.
    mapping(uint32 => bytes32) public monthlyRoots;
    bool private entered;

    // Append-only upgrade storage. Existing awards, signatures and monthly roots keep their meaning.
    uint128 public pendingMonthlyGross;
    uint256 public ordinarySourceSequence;
    mapping(uint32 => MonthlyReserve) public monthlyReserves;
    /// @notice Gross of a period's V2 reserve that the owner returned to free balance with a signed release.
    mapping(uint32 => uint128) public monthlyReleased;
    /// @notice The owner's pledge per period (YYYYMM). An open pledge holds free funds for that period's
    /// allocation: withdrawals and owner commits cannot use them, and the period reserves even with monthly
    /// commitments off. It closes when the period is reserved, or lapses once the period's window closes.
    mapping(uint32 => MonthPledge) public monthPledges;
    /// @notice The sum of every open pledge. freeBalance never falls below it.
    uint128 public openPledgedGross;
    mapping(uint64 => mapping(bytes32 => bool)) private retiredClaims;

    error Unauthorized();
    error InvalidInput();
    error InsufficientFreeBalance();
    error DuplicateAward();
    error InvalidBinding();
    error TransferFailed();
    error ReentrantCall();
    error WrongPurpose();
    error MonthlyDisabled();
    error MonthlyWindowClosed();
    error MonthlyAlreadyCommitted();
    error MonthlyCapExceeded();
    error InvalidAttestation();
    error MonthlySourceChanged();
    error MonthlyLeavesPending();
    error InvalidAllocationProof();
    error AwardPending();
    error CancelLimit();
    error InvalidWalletSignature();
    error MonthlyReserveChanged();
    error PledgeTooLow();
    error PledgeNotLapsed();
    error PledgedFunds();
    error PledgedMonthOpen();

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
    event UnusedWithdrawn(address indexed destination, uint128 gross, uint128 net, uint128 fee);
    event MonthlyCommitmentSet(uint128 cap, bool enabled);
    event MonthlyCommitted(uint32 indexed period, bytes32 allocationRoot, uint128 gross, uint256 awards);
    event MonthlyReserved(
        uint32 indexed period,
        bytes32 allocationDigest,
        bytes32 allocationRoot,
        uint128 wholeGross,
        uint128 remainingGross,
        uint32 count,
        uint256 sourceSequence
    );
    event MonthlyReserveReleased(
        uint32 indexed period, bytes32 allocationDigest, uint128 remainingGross, uint128 releasedGross
    );
    event MonthPledged(uint32 indexed period, uint128 amount);
    event PledgeClosed(uint32 indexed period, uint128 amount, bool reserved);

    modifier onlyOwner() {
        requireOwner();
        _;
    }

    function requireOwner() private view {
        if (msg.sender != owner) revert Unauthorized();
    }

    function requireOrdinary() private view {
        if (purpose != Purpose.Ordinary) revert WrongPurpose();
    }

    modifier nonReentrant() {
        if (entered) revert ReentrantCall();
        entered = true;
        _;
        entered = false;
    }

    /// @dev Only the factory creates vaults: the deployer is the factory, and reading its authority here
    /// reverts for any other deployer.
    constructor() {
        _disableInitializers();
    }

    /// @dev Only the factory's upgrade authority upgrades a vault.
    function _authorizeUpgrade(address) internal view override {
        if (msg.sender != factory.upgradeAuthority()) revert Unauthorized();
    }

    /// @notice One-time setup through the factory's proxy, with monthly commitments off.
    /// @param projectId_ The registry's project ID; never zero.
    /// @param token_ Zero for native ETH, else an ERC-20 contract with decimals().
    /// @param owner_ The only account that commits, cancels bindings, refunds and sets the monthly policy.
    /// @param purpose_ Ordinary awards or private bounties; fixed for the vault's life.
    /// @param feeRecipient_ Where claimFees sends accrued fees.
    /// @param bindingDelay_ How long an award waits after commitment, at most MAX_BINDING_DELAY.
    function initialize(
        bytes32 projectId_,
        IERC20 token_,
        address owner_,
        Purpose purpose_,
        address feeRecipient_,
        uint64 bindingDelay_
    ) external initializer {
        _initialize(projectId_, token_, owner_, purpose_, feeRecipient_, bindingDelay_);
    }

    /// @notice Atomic ordinary-vault setup with the owner's cap and explicit opt-out.
    function initializeWithMonthlyCommitment(
        bytes32 projectId_,
        IERC20 token_,
        address owner_,
        Purpose purpose_,
        address feeRecipient_,
        uint64 bindingDelay_,
        uint128 monthlyCap_,
        bool monthlyEnabled_
    ) external initializer {
        _initialize(projectId_, token_, owner_, purpose_, feeRecipient_, bindingDelay_);
        _setMonthlyCommitment(monthlyCap_, monthlyEnabled_);
    }

    /// @dev Shared setup: the caller is the factory, whose identity authority must differ from the owner.
    function _initialize(
        bytes32 projectId_,
        IERC20 token_,
        address owner_,
        Purpose purpose_,
        address feeRecipient_,
        uint64 bindingDelay_
    ) private {
        EscrowFactory factory_ = EscrowFactory(msg.sender);
        address identityAuthority_ = factory_.identityAuthority();
        // Free funds are refunded only to the owner, whoever deposited them.
        if (
            projectId_ == bytes32(0) || (address(token_) != address(0) && address(token_).code.length == 0)
                || owner_ == address(0) || owner_ == address(this) || feeRecipient_ == address(0)
                || identityAuthority_ == address(0) || owner_ == identityAuthority_ || feeRecipient_ == address(this)
                || bindingDelay_ < MIN_BINDING_DELAY || bindingDelay_ > MAX_BINDING_DELAY
        ) revert InvalidInput();
        projectId = projectId_;
        token = token_;
        decimals = address(token_) == address(0) ? 18 : readDecimals(token_);
        owner = owner_;
        purpose = purpose_;
        feeRecipient = feeRecipient_;
        factory = factory_;
        bindingDelay = bindingDelay_;
    }

    /// @notice The identity authority in force, held and rotated by the factory.
    function identityAuthority() public view returns (address) {
        return factory.identityAuthority();
    }

    /// @notice EIP-712 domain: the chain and this vault, so a wallet signature cannot be replayed elsewhere.
    function domainSeparator() public view returns (bytes32) {
        return keccak256(
            abi.encode(DOMAIN_TYPEHASH, keccak256("SlopProjectEscrow"), keccak256("5"), block.chainid, address(this))
        );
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

    /// @notice The digest the identity authority signs to attest one month's allocation for this vault. The
    /// domain binds the chain and this vault.
    function monthlyDigest(uint32 period, bytes32 allocationRoot_) public view returns (bytes32) {
        return keccak256(
            abi.encodePacked(
                "\x19\x01", domainSeparator(), keccak256(abi.encode(MONTHLY_TYPEHASH, period, allocationRoot_))
            )
        );
    }

    function monthlyReserveVersion() external pure returns (uint8) {
        return 2;
    }

    /// @notice A separate type in the existing domain; legacy monthly and binding signatures stay valid.
    function monthlyReserveDigest(uint32 period, MonthlyReservation calldata reservation)
        public
        view
        returns (bytes32)
    {
        return keccak256(
            abi.encodePacked(
                "\x19\x01", domainSeparator(), keccak256(abi.encode(MONTHLY_RESERVE_TYPEHASH, period, reservation))
            )
        );
    }

    /// @notice The digest the identity authority signs to state that releasedGross of a period's unsettled
    /// reserve can never settle. It binds the exact remaining gross, so a leaf that settles first makes it stale.
    function monthlyReleaseDigest(uint32 period, uint128 remainingGross, uint128 releasedGross)
        public
        view
        returns (bytes32)
    {
        MonthlyReserve storage month = monthlyReserves[period];
        return keccak256(
            abi.encodePacked(
                "\x19\x01",
                domainSeparator(),
                keccak256(
                    abi.encode(
                        MONTHLY_RELEASE_TYPEHASH,
                        period,
                        month.allocationDigest,
                        monthlyRoots[period],
                        remainingGross,
                        releasedGross
                    )
                )
            )
        );
    }

    /// @notice The allocation root: a Merkle tree over the awards in order. A leaf is
    /// keccak256(0x00, actorId, gross, sourceDigest) and a node is keccak256(0x01, left, right), packed; an odd
    /// last node moves up unchanged. The 0x00 and 0x01 prefixes keep a node from passing as a leaf.
    function allocationRoot(MonthlyAward[] calldata entries) public pure returns (bytes32) {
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

    /// @notice When a period's allocation may be committed: from MONTHLY_CUTOFF_DELAY after the month ends
    /// until MONTHLY_CUTOFF_DELAY after the next month ends. The period is YYYYMM in UTC, year 2000 to 9999.
    /// Only one period is open at a time, so a stolen authority key can commit at most one cap per month.
    function monthlyWindow(uint32 period) public pure returns (uint64 opensAt, uint64 closesAt) {
        (opensAt, closesAt) = MonthlyCalendar.window(period);
        if (opensAt == 0) revert InvalidInput();
    }

    /// @dev Externally owned accounts only: a 65-byte canonical secp256k1 signature that recovers to the
    /// expected signer. A contract wallet cannot produce one, so it cannot be bound or attest in this version.
    function signedBy(bytes32 digest, address expected, bytes calldata signature) private pure returns (bool) {
        if (signature.length != 65) return false;
        bytes32 r = bytes32(signature[0:32]);
        bytes32 s = bytes32(signature[32:64]);
        uint8 v = uint8(signature[64]);
        if (s > MAX_S || (v != 27 && v != 28)) return false;
        address signer = ecrecover(digest, v, r, s);
        return signer != address(0) && signer == expected;
    }

    /// @notice The only valid award ID for a source. Binding the chain and vault stops another vault from
    /// claiming the same ID first.
    function awardId(bytes32 sourceDigest) public view returns (bytes32) {
        return keccak256(abi.encode(block.chainid, address(this), sourceDigest));
    }

    /// @dev The fee on one unused-fund withdrawal or hand award in the current block: the project pool fee of the
    /// current UTC month for an ordinary vault, 2% otherwise, rounded up once (PRD section 6, #907).
    function currentPoolFee(uint128 gross) private view returns (uint128) {
        return purpose == Purpose.Ordinary ? EscrowMath.poolFee(gross, currentPeriod()) : EscrowMath.payoutFee(gross);
    }

    /// @notice Every counter in one call, so a reader gets one consistent block. Equal to the public getters.
    function totals()
        external
        view
        returns (
            uint128 deposited,
            uint128 paid,
            uint128 payoutFees,
            uint128 grossWithdrawn,
            uint128 withdrawalFees,
            uint128 free,
            uint128 principalReserved,
            uint128 feesReserved,
            uint128 feesAccrued,
            uint256 balance
        )
    {
        return (
            totalDeposited,
            totalPaid,
            totalPayoutFees,
            totalGrossWithdrawn,
            totalWithdrawalFees,
            freeBalance,
            reservedPrincipal,
            reservedFees,
            accruedFees,
            assetBalance(address(this))
        );
    }

    /// @notice Anyone may deposit. The amount joins the free balance, which only the owner can commit to awards
    /// or refund to itself; a depositor gets no refund right. Direct transfers are not credited.
    function deposit(uint128 amount) external payable nonReentrant {
        if (amount == 0) revert InvalidInput();
        if (address(token) == address(0)) {
            if (msg.value != amount) revert InvalidInput();
        } else {
            if (msg.value != 0) revert InvalidInput();
            uint256 beforeBalance = token.balanceOf(address(this));
            callToken(abi.encodeCall(IERC20.transferFrom, (msg.sender, address(this), amount)));
            if (token.balanceOf(address(this)) != beforeBalance + amount) revert TransferFailed();
        }
        freeBalance += amount;
        totalDeposited += amount;
        emit Deposited(msg.sender, amount);
    }

    /// @param sourceDigest Unique per award origin (project/cycle/actor/allocation), not a whole-cycle digest.
    /// While the period whose commit window is open has an open pledge, the owner cannot commit by hand:
    /// each new award moves ordinarySourceSequence, which would make the pledged reservation stale.
    function commitAward(bytes32 id, uint64 actorId, uint128 gross, bytes32 sourceDigest) external onlyOwner {
        requireOrdinary();
        if (pendingMonthlyGross != 0) revert MonthlyLeavesPending();
        // The open window belongs to the month before the one containing now - MONTHLY_CUTOFF_DELAY.
        if (openPledgedGross != 0) {
            uint32 open = MonthlyCalendar.periodAt(uint64(block.timestamp - MONTHLY_CUTOFF_DELAY));
            if (monthPledges[open % 100 == 1 ? open - 89 : open - 1].open) revert PledgedMonthOpen();
        }
        // requireOrdinary above: the pool fee of the current month, the same as a withdrawal (#907).
        commit(id, actorId, gross, sourceDigest, currentPoolFee(gross));
    }

    /// @notice Owner-approved private bounty: exactly 75% to the researcher and 25% to Slop. Only a bounty
    /// vault takes it. The source must be a random opaque commitment, never a digest of a private report.
    function commitBountyAward(bytes32 id, uint64 actorId, uint128 gross, bytes32 sourceDigest) external onlyOwner {
        if (purpose != Purpose.Bounty) revert WrongPurpose();
        if (gross % 4 != 0) revert InvalidInput();
        commit(id, actorId, gross, sourceDigest, EscrowMath.bountyFee(gross));
    }

    /// @notice Owner-approved private bounty of a sponsored bounty vault: the researcher's principal is the whole
    /// award, and the vault reserves the award plus sponsoredBountyFee(award) for Slop. Only a sponsored bounty vault
    /// takes it. The source must be a random opaque commitment, never a digest of a private report.
    function commitSponsoredBountyAward(bytes32 id, uint64 actorId, uint128 award, bytes32 sourceDigest)
        external
        onlyOwner
    {
        if (purpose != Purpose.SponsoredBounty) revert WrongPurpose();
        uint128 fee = EscrowMath.sponsoredBountyFee(award);
        commit(id, actorId, award + fee, sourceDigest, fee);
    }

    /// @notice The owner sets the monthly cap and turns monthly commitments on or off. While they are off,
    /// nobody can commit an unpledged month's allocation; awards already committed stay committed. Neither
    /// setting changes a month with an open pledge.
    function setMonthlyCommitment(uint128 cap, bool enabled) external onlyOwner {
        _setMonthlyCommitment(cap, enabled);
    }

    /// @dev Ordinary vaults only; turning commitments on needs a positive cap.
    function _setMonthlyCommitment(uint128 cap, bool enabled) private {
        requireOrdinary();
        if (enabled && cap == 0) revert InvalidInput();
        monthlyCap = cap;
        monthlyEnabled = enabled;
        emit MonthlyCommitmentSet(cap, enabled);
    }

    /// @notice The owner pledges `amount` of free funds to each of `count` consecutive periods from
    /// `fromPeriod`. Every period must be from currentPeriod() to eleven months after it and not yet reserved.
    /// An open pledge below `amount` is raised to it, an equal one is unchanged, and a higher one reverts
    /// PledgeTooLow: a pledge is never lowered or cancelled. Every open pledge must stay within freeBalance.
    /// A pledged period reserves even while monthly commitments are off, up to max(monthlyCap, pledge).
    function pledgeMonths(uint32 fromPeriod, uint8 count, uint128 amount) external onlyOwner {
        requireOrdinary();
        uint32 current = currentPeriod();
        // YYYYMM orders like time, and the same month next year is current + 100.
        if (count == 0 || count > 12 || amount == 0 || fromPeriod < current || (fromPeriod - 1) % 100 >= 12) {
            revert InvalidInput();
        }
        uint256 added;
        uint32 period = fromPeriod;
        for (uint256 i; i < count; ++i) {
            if (period >= current + 100) revert InvalidInput();
            if (monthlyRoots[period] != bytes32(0)) revert MonthlyAlreadyCommitted();
            MonthPledge storage pledge = monthPledges[period];
            uint128 previous = pledge.open ? pledge.amount : 0;
            if (previous > amount) revert PledgeTooLow();
            if (previous < amount) {
                added += amount - previous;
                pledge.amount = amount;
                pledge.open = true;
                emit MonthPledged(period, amount);
            }
            period = period % 100 == 12 ? period + 89 : period + 1;
        }
        // Every open pledge, this call's included, must fit in freeBalance (itself a uint128).
        uint256 total = openPledgedGross + added;
        if (total > freeBalance) revert InsufficientFreeBalance();
        openPledgedGross = uint128(total);
    }

    /// @notice Anyone closes an open pledge whose period was never reserved, once the period's commit window
    /// has closed. The pledged funds return to the owner's unpledged free funds.
    function expirePledge(uint32 period) external {
        requireOrdinary();
        if (!monthPledges[period].open) revert InvalidInput();
        (, uint64 closesAt) = monthlyWindow(period);
        if (block.timestamp < closesAt) revert PledgeNotLapsed();
        closePledge(period, false);
    }

    /// @notice The UTC calendar month (YYYYMM) containing the current block.
    function currentPeriod() public view returns (uint32) {
        return MonthlyCalendar.periodAt(uint64(block.timestamp));
    }

    /// @dev The cap a period's allocation may use: monthlyCap while commitments are on, raised to an open
    /// pledge. A pledge is the owner's consent, so turning commitments off or lowering the cap after pledging
    /// cannot stop a pledged period. While commitments are off, a pledged period's cap is the pledge alone.
    function monthlyCapFor(uint32 period) private view returns (uint128) {
        MonthPledge storage pledge = monthPledges[period];
        bool enabled = monthlyEnabled;
        uint128 cap = enabled ? monthlyCap : 0;
        if (!pledge.open) {
            if (!enabled) revert MonthlyDisabled();
            return cap;
        }
        return pledge.amount > cap ? pledge.amount : cap;
    }

    /// @dev Closes an open pledge; a period without one is unchanged. The pledge amount stays as a record.
    function closePledge(uint32 period, bool reserved) private {
        MonthPledge storage pledge = monthPledges[period];
        if (!pledge.open) return;
        uint128 amount = pledge.amount;
        pledge.open = false;
        openPledgedGross -= amount;
        emit PledgeClosed(period, amount, reserved);
    }

    /// @notice Anyone may commit one period's allocation inside its window, once per period, while the owner
    /// has monthly commitments on or has pledged the period. The identity authority must have signed
    /// monthlyDigest(period, root) for exactly these awards, and their gross total must be within
    /// max(monthlyCap, the period's open pledge). The free balance covers new awards only; matching existing
    /// awards retain their payment state and are never reserved twice. Other periods' pledges stay untouched.
    function commitMonthly(uint32 period, MonthlyAward[] calldata entries, bytes calldata attestation) external {
        requireOrdinary();
        uint128 cap = monthlyCapFor(period);
        (uint64 opensAt, uint64 closesAt) = monthlyWindow(period);
        if (block.timestamp < opensAt || block.timestamp >= closesAt) revert MonthlyWindowClosed();
        if (monthlyRoots[period] != bytes32(0)) revert MonthlyAlreadyCommitted();
        bytes32 root = allocationRoot(entries);
        if (!signedBy(monthlyDigest(period, root), identityAuthority(), attestation)) {
            revert InvalidAttestation();
        }
        uint256 total;
        bool[] memory alreadyCommitted = new bool[](entries.length);
        for (uint256 i; i < entries.length; ++i) {
            total += entries[i].gross;
            alreadyCommitted[i] = awards[awardId(entries[i].sourceDigest)].actorId != 0;
        }
        if (total > cap) revert MonthlyCapExceeded();
        monthlyRoots[period] = root;
        // Close the period's own pledge first: its funds pay this allocation, and commit() then keeps every
        // other period's pledge out of reach.
        closePledge(period, true);
        for (uint256 i; i < entries.length; ++i) {
            commitEntry(entries[i], period, alreadyCommitted[i]);
        }
        emit MonthlyCommitted(period, root, uint128(total), entries.length);
    }

    /// @dev Commits one entry of a signed allocation at its period's pool fee. An owner can reserve or pay an award
    /// while this signed allocation is in transit: count the exact same obligation once; a changed award must still
    /// fail closed.
    function commitEntry(MonthlyAward calldata entry, uint32 period, bool alreadyCommitted) private {
        bytes32 id = awardId(entry.sourceDigest);
        if (alreadyCommitted) {
            if (!sameAward(awards[id], entry)) revert DuplicateAward();
        } else {
            commit(id, entry.actorId, entry.gross, entry.sourceDigest, EscrowMath.poolFee(entry.gross, period));
        }
    }

    /// @dev True when an award already recorded for a monthly entry's source is that same obligation: same actor,
    /// gross and source, holding any fee this vault could have charged it: from the pre-rounding floor(gross / 50) up
    /// to the raised pool fee (a hand award pays the fee of its block's month, which may be either rate).
    function sameAward(Award storage existing, MonthlyAward calldata entry) private view returns (bool) {
        uint128 held = existing.fee;
        return existing.actorId == entry.actorId && existing.gross == entry.gross
            && existing.sourceDigest == entry.sourceDigest && held >= entry.gross / 50
            && held <= EscrowMath.raisedPoolFee(entry.gross);
    }

    /// @notice Reserve the complete unfunded remainder in one bounded call. Leaf creation never needs
    /// a wallet, fresh authority signature, an open admission window, or the owner's later opt-in. Monthly
    /// commitments must be on, or the period pledged; the cap is max(monthlyCap, the period's open pledge),
    /// the period's pledge closes, and the reserve never uses another period's pledged funds.
    function reserveMonthly(uint32 period, MonthlyReservation calldata reservation, bytes calldata attestation)
        external
    {
        requireOrdinary();
        uint128 cap = monthlyCapFor(period);
        (uint64 opensAt, uint64 closesAt) = monthlyWindow(period);
        if (block.timestamp < opensAt || block.timestamp >= closesAt) revert MonthlyWindowClosed();
        if (monthlyRoots[period] != bytes32(0)) revert MonthlyAlreadyCommitted();
        if (reservation.sourceSequence != ordinarySourceSequence) revert MonthlySourceChanged();
        if (
            reservation.allocationDigest == bytes32(0) || reservation.allocationRoot == bytes32(0)
                || reservation.wholeGross == 0 || reservation.remainingGross > reservation.wholeGross
                || (reservation.count == 0) != (reservation.remainingGross == 0)
        ) revert InvalidInput();
        if (reservation.wholeGross > cap) revert MonthlyCapExceeded();
        if (!signedBy(monthlyReserveDigest(period, reservation), identityAuthority(), attestation)) {
            revert InvalidAttestation();
        }
        // The period's own pledge pays this reserve; any pledge above the reserved gross returns to free funds.
        closePledge(period, true);
        takeFree(reservation.remainingGross);
        pendingMonthlyGross += reservation.remainingGross;
        monthlyRoots[period] = reservation.allocationRoot;
        monthlyReserves[period] = MonthlyReserve(
            reservation.allocationDigest,
            reservation.remainingGross,
            reservation.remainingGross,
            reservation.count,
            uint64(block.timestamp)
        );
        emit MonthlyReserved(
            period,
            reservation.allocationDigest,
            reservation.allocationRoot,
            reservation.wholeGross,
            reservation.remainingGross,
            reservation.count,
            reservation.sourceSequence
        );
    }

    /// @notice Materialize one authenticated award from its existing monthly reserve. Global source
    /// consumption makes duplicate/replayed leaves fail before any accounting change.
    function commitMonthlyLeaf(
        uint32 period,
        MonthlyAward calldata entry,
        uint32 index,
        AllocationNode[] calldata proof
    ) external {
        MonthlyReserve storage month = monthlyReserves[period];
        if (month.allocationDigest == bytes32(0) || index >= month.count) revert InvalidAllocationProof();
        AllocationNode memory node = AllocationNode(
            keccak256(abi.encodePacked(uint8(0), entry.actorId, entry.gross, entry.sourceDigest)), entry.gross
        );
        uint256 width = month.count;
        uint256 cursor;
        while (width > 1) {
            if (index % 2 == 1 || index + 1 < width) {
                if (cursor == proof.length) revert InvalidAllocationProof();
                AllocationNode calldata sibling = proof[cursor++];
                node = index % 2 == 1 ? sumNode(sibling, node) : sumNode(node, sibling);
            }
            index /= 2;
            width = (width + 1) / 2;
        }
        if (
            cursor != proof.length || node.hash != monthlyRoots[period] || node.total != month.total
                || entry.gross > month.remaining
        ) revert InvalidAllocationProof();
        month.remaining -= entry.gross;
        pendingMonthlyGross -= entry.gross;
        // Reclassify an existing reserve. Do not charge freeBalance again.
        recordAward(
            awardId(entry.sourceDigest),
            entry.actorId,
            entry.gross,
            entry.sourceDigest,
            EscrowMath.poolFee(entry.gross, period)
        );
    }

    /// @notice The owner returns the whole reserve of a wholly untouched V2 allocation whose admitted root has
    /// the wrong total (an attester fault) to free balance, once. The identity authority in force must sign
    /// monthlyReleaseDigest for the remaining gross, released whole. A committed leaf, an earlier release or a
    /// partial amount refuses it, so no gross can both settle and return. Time alone never releases a reserve,
    /// and the period stays committed. As release_monthly_reserve in the Solana program.
    /// @dev spec/settlement/reserveRelease.md, "Finalized release returns the whole untouched reserve".
    function releaseMonthlyReserve(
        uint32 period,
        uint128 expectedRemaining,
        uint128 releasedGross,
        bytes calldata attestation
    ) external onlyOwner {
        MonthlyReserve storage month = monthlyReserves[period];
        if (month.allocationDigest == bytes32(0) || releasedGross == 0) revert InvalidInput();
        if (month.remaining != expectedRemaining || month.remaining != month.total) revert MonthlyReserveChanged();
        if (releasedGross != expectedRemaining) revert InvalidInput();
        if (!signedBy(monthlyReleaseDigest(period, expectedRemaining, releasedGross), identityAuthority(), attestation))
        {
            revert InvalidAttestation();
        }
        month.remaining = 0;
        pendingMonthlyGross -= releasedGross;
        monthlyReleased[period] = releasedGross;
        freeBalance += releasedGross;
        // The whole admitted reserve, once (packages/contracts/README.md, "Money invariants").
        emit MonthlyReserveReleased(period, month.allocationDigest, expectedRemaining, releasedGross);
    }

    /// @dev An allocation tree node over two children: their hashes and totals, and the sum of the totals.
    function sumNode(AllocationNode memory left, AllocationNode memory right)
        private
        pure
        returns (AllocationNode memory)
    {
        return AllocationNode(
            keccak256(abi.encodePacked(uint8(1), left.hash, left.total, right.hash, right.total)),
            left.total + right.total
        );
    }

    /// @dev Records an award and pays its gross out of free balance. Every commit from free funds leaves open
    /// pledges whole, so an owner pays by hand only from unpledged funds.
    function commit(bytes32 id, uint64 actorId, uint128 gross, bytes32 sourceDigest, uint128 fee) private {
        recordAward(id, actorId, gross, sourceDigest, fee);
        takeFree(gross);
    }

    /// @dev The one way gross leaves free funds: never below zero, never below the open pledges.
    function takeFree(uint128 gross) private {
        if (gross > freeBalance) revert InsufficientFreeBalance();
        freeBalance -= gross;
        if (freeBalance < openPledgedGross) revert PledgedFunds();
    }

    /// @dev Records an award once per source and reserves its principal and fee. The caller takes the gross from
    /// free balance or a monthly reserve.
    function recordAward(bytes32 id, uint64 actorId, uint128 gross, bytes32 sourceDigest, uint128 fee) private {
        if (actorId == 0 || gross == 0 || sourceDigest == bytes32(0) || id != awardId(sourceDigest)) {
            revert InvalidInput();
        }
        if (awards[id].actorId != 0 || consumedSources[sourceDigest]) revert DuplicateAward();
        reservedPrincipal += gross - fee;
        reservedFees += fee;
        uint64 committedAt = uint64(block.timestamp);
        awards[id] = Award(actorId, gross, fee, sourceDigest, committedAt, false);
        lastCommittedAt[actorId] = committedAt;
        consumedSources[sourceDigest] = true;
        if (purpose == Purpose.Ordinary) ++ordinarySourceSequence;
        emit AwardCommitted(id, actorId, gross, fee, sourceDigest);
    }

    // spec/contracts/evmEscrow.md, "Story: Bind each actor's destination with the attester and the wallet"
    function bindDestination(
        uint64 actorId,
        address destination,
        uint64 expectedVersion,
        bytes32 claimDigest,
        uint64 expiresAt,
        bytes calldata walletSignature
    ) external {
        if (msg.sender != identityAuthority()) revert Unauthorized();
        Binding storage current = bindings[actorId];
        if (
            actorId == 0 || destination == address(0) || destination == address(this) || claimDigest == bytes32(0)
                || expiresAt < block.timestamp || current.version != expectedVersion
        ) revert InvalidBinding();
        if (expectedVersion != 0 && purpose == Purpose.Ordinary) retiredClaims[actorId][current.claimDigest] = true;
        bytes32 digest;
        if (walletSignature.length == 65) {
            digest = bindingDigest(actorId, destination, expectedVersion, claimDigest, expiresAt);
        } else {
            if (purpose != Purpose.Ordinary || retiredClaims[actorId][claimDigest]) revert InvalidWalletSignature();
            digest = factory.automaticPayoutDigest(actorId, destination, claimDigest, walletSignature);
            walletSignature = walletSignature[1:66];
        }
        if (!signedBy(digest, destination, walletSignature)) revert InvalidWalletSignature();
        uint64 version = expectedVersion + 1;
        uint64 activatesAt = uint64(block.timestamp);
        bindings[actorId] = Binding(destination, version, claimDigest, activatesAt, false);
        emit DestinationBound(actorId, destination, version, claimDigest, activatesAt);
    }

    /// @notice Cancel the latest unpaid binding during its binding or award review period. A payment
    /// already mined cannot be cancelled. A new co-signed version is required after cancellation.
    /// @param actorId The GitHub actor whose binding is cancelled.
    /// @param expectedVersion The binding version the owner reviewed; any other version refuses.
    function cancelBinding(uint64 actorId, uint64 expectedVersion) external onlyOwner {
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

    /// @notice The binding a payment to this actor would use now: the latest verified, uncancelled binding. Version 0 means no binding can pay; an earlier binding never pays.
    function payableBinding(uint64 actorId) public view returns (address destination, uint64 version) {
        Binding storage binding = bindings[actorId];
        if (binding.version != 0 && !binding.cancelled && block.timestamp >= binding.activatesAt) {
            return (binding.destination, binding.version);
        }
        return (address(0), 0);
    }

    /// @notice Pays an award to its actor's current binding once the award's commit delay has passed. Anyone can call it, because the destination is fixed by the contract.
    function pay(bytes32 id, uint64 expectedBindingVersion) external nonReentrant {
        Award storage award = awards[id];
        if (award.actorId == 0 || award.paid) revert InvalidInput();
        if (block.timestamp < award.committedAt + bindingDelay) revert AwardPending();
        (address destination, uint64 version) = payableBinding(award.actorId);
        if (version == 0 || version != expectedBindingVersion) revert InvalidBinding();
        paidVersion[award.actorId] = version;
        cancelCount[award.actorId] = 0;
        uint128 net = award.gross - award.fee;
        // Never more than this award reserved (packages/contracts/README.md, "Money invariants").
        award.paid = true;
        reservedPrincipal -= net;
        reservedFees -= award.fee;
        totalPaid += net;
        totalPayoutFees += award.fee;
        accruedFees += award.fee;
        sendExact(destination, net);
        emit Paid(id, award.actorId, destination, version, award.gross, net, award.fee);
    }

    /// @notice Refunds free funds to the owner less the pool fee of the current month, rounded up once, so splitting a
    /// withdrawal never lowers the fee.
    function withdrawUnused(uint128 gross) external onlyOwner nonReentrant {
        if (gross == 0) revert InvalidInput();
        takeFree(gross);
        uint128 fee = currentPoolFee(gross);
        totalGrossWithdrawn += gross;
        totalWithdrawalFees += fee;
        accruedFees += fee;
        sendExact(owner, gross - fee);
        emit UnusedWithdrawn(owner, gross, gross - fee, fee);
    }

    /// @notice Anyone can move accrued fees to the fee recipient. Only this call depends on that address.
    function claimFees() external nonReentrant {
        uint128 amount = accruedFees;
        if (amount == 0) revert InvalidInput();
        accruedFees = 0;
        sendExact(feeRecipient, amount);
        emit FeesClaimed(feeRecipient, amount);
    }

    /// @dev Sends exactly amount, or reverts if either balance moves by anything else.
    function sendExact(address destination, uint256 amount) private {
        if (amount == 0) return;
        uint256 beforeVault = assetBalance(address(this));
        uint256 beforeRecipient = assetBalance(destination);
        if (address(token) == address(0)) {
            (bool sent,) = payable(destination).call{value: amount}("");
            if (!sent) revert TransferFailed();
        } else {
            callToken(abi.encodeCall(IERC20.transfer, (destination, amount)));
        }
        if (
            assetBalance(address(this)) != beforeVault - amount || assetBalance(destination) != beforeRecipient + amount
        ) revert TransferFailed();
    }

    /// @dev Where every deposit is now; it equals totalDeposited (packages/contracts/README.md, "Money invariants").

    /// @dev The vault asset held by account.
    function assetBalance(address account) private view returns (uint256) {
        return address(token) == address(0) ? account.balance : token.balanceOf(account);
    }

    /// @dev decimals() is optional in ERC-20 but every supported asset has it; a token without it is rejected.
    function readDecimals(IERC20 token_) private view returns (uint8) {
        (bool ok, bytes memory result) = address(token_).staticcall(abi.encodeCall(IERC20.decimals, ()));
        if (!ok || result.length != 32) revert InvalidInput();
        uint256 value = abi.decode(result, (uint256));
        if (value > type(uint8).max) revert InvalidInput();
        return uint8(value);
    }

    /// @dev Calls the token, accepting no return data or a true boolean, as standard ERC-20 tokens do.
    function callToken(bytes memory data) private {
        (bool ok, bytes memory result) = address(token).call(data);
        if (!ok || (result.length != 0 && (result.length != 32 || !abi.decode(result, (bool))))) {
            revert TransferFailed();
        }
    }
}

/// @notice Anyone creates a vault for itself: the caller is the owner, and there is one vault per (owner,
/// project ID, token, purpose) in this deployment. The token is a per-vault parameter, so one factory serves
/// native ETH and every standard ERC-20 on its chain. A vault proves only who created it; the project registry decides
/// which owner's vault a project uses.
/// The registrar rotates the identity authority without a mandatory waiting period. The separate
/// upgrade authority controls factory and vault upgrades and may change logic governing deposited funds.
contract EscrowFactory is Initializable, UUPSUpgradeable, AutomaticPayout {
    uint64 public constant AUTHORITY_ROTATION_DELAY = 0;
    address public upgradeAuthority;
    address public pendingUpgradeAuthority;
    address public vaultImplementation;
    address public registrar;
    address public feeRecipient;
    uint64 public bindingDelay;
    address public identityAuthority;
    address public pendingIdentityAuthority;
    uint64 public identityAuthorityEffectiveAt;
    /// @notice The vault for vaultKey(owner, projectId, token, purpose), or zero.
    mapping(bytes32 => address) public vaults;

    error RotationPending();
    error NoRotationPending();
    error RotationNotReady();
    error DuplicateVault();

    event VaultCreated(
        bytes32 indexed projectId,
        address indexed token,
        address indexed vault,
        address owner,
        Purpose purpose,
        uint8 decimals
    );
    event IdentityAuthorityRotationProposed(address indexed current, address indexed proposed, uint64 effectiveAt);
    event IdentityAuthorityRotationCancelled(address indexed proposed);
    event IdentityAuthorityRotated(address indexed previous, address indexed current);

    modifier onlyRegistrar() {
        if (msg.sender != registrar) revert ProjectEscrow.Unauthorized();
        _;
    }

    event UpgradeAuthorityProposed(address indexed authority);
    event UpgradeAuthorityTransferred(address indexed previous, address indexed authority);
    event VaultImplementationSet(address indexed implementation);

    modifier onlyUpgradeAuthority() {
        if (msg.sender != upgradeAuthority) revert ProjectEscrow.Unauthorized();
        _;
    }

    constructor() {
        _disableInitializers();
    }

    function _authorizeUpgrade(address) internal view override onlyUpgradeAuthority {}

    /// @notice One-time setup through the factory's proxy. The upgrade authority is distinct from the fee
    /// recipient and the identity authority, and the identity authority from the registrar.
    /// @param registrar_ Proposes and cancels identity authority rotations.
    /// @param feeRecipient_ Every new vault's fee recipient.
    /// @param identityAuthority_ Binds destinations and attests monthly allocations and releases.
    /// @param bindingDelay_ Every new vault's award delay, at most MAX_BINDING_DELAY.
    /// @param upgradeAuthority_ Upgrades the factory and vaults and selects the vault implementation.
    /// @param vaultImplementation_ A UUPS implementation of ProjectEscrow for new vaults.
    function initialize(
        address registrar_,
        address feeRecipient_,
        address identityAuthority_,
        uint64 bindingDelay_,
        address upgradeAuthority_,
        address vaultImplementation_
    ) external initializer {
        if (
            upgradeAuthority_ == address(0) || upgradeAuthority_ == feeRecipient_
                || upgradeAuthority_ == identityAuthority_
        ) {
            revert ProjectEscrow.InvalidInput();
        }
        upgradeAuthority = upgradeAuthority_;
        _setVaultImplementation(vaultImplementation_);
        if (
            registrar_ == address(0) || feeRecipient_ == address(0) || identityAuthority_ == address(0)
                || identityAuthority_ == registrar_ || bindingDelay_ < MIN_BINDING_DELAY
                || bindingDelay_ > MAX_BINDING_DELAY
        ) revert ProjectEscrow.InvalidInput();
        registrar = registrar_;
        feeRecipient = feeRecipient_;
        identityAuthority = identityAuthority_;
        bindingDelay = bindingDelay_;
    }

    /// @notice Transfer upgrade control with recipient acceptance; no time delay applies.
    function proposeUpgradeAuthority(address next) external onlyUpgradeAuthority {
        if (next == address(0) || next == feeRecipient || next == identityAuthority || next == pendingIdentityAuthority)
        {
            revert ProjectEscrow.InvalidInput();
        }
        pendingUpgradeAuthority = next;
        emit UpgradeAuthorityProposed(next);
    }

    function acceptUpgradeAuthority() external {
        if (msg.sender != pendingUpgradeAuthority) revert ProjectEscrow.Unauthorized();
        address previous = upgradeAuthority;
        upgradeAuthority = msg.sender;
        delete pendingUpgradeAuthority;
        emit UpgradeAuthorityTransferred(previous, msg.sender);
    }

    /// @notice Select the implementation for future vaults. Existing vaults require individual upgrades.
    function setVaultImplementation(address implementation_) external onlyUpgradeAuthority {
        _setVaultImplementation(implementation_);
    }

    function _setVaultImplementation(address implementation_) private {
        if (UUPSUpgradeable(implementation_).proxiableUUID() != ERC1967Utils.IMPLEMENTATION_SLOT) {
            revert ProjectEscrow.InvalidInput();
        }
        vaultImplementation = implementation_;
        emit VaultImplementationSet(implementation_);
    }

    /// @notice The mapping key and CREATE2 salt of an owner's vault for a project, token and purpose.
    function vaultKey(address owner, bytes32 projectId, IERC20 token, Purpose purpose) public pure returns (bytes32) {
        return keccak256(abi.encode(owner, projectId, token, purpose));
    }

    /// @notice Compatibility entry point: monthly commitments stay off until the owner configures them.
    function create(bytes32 projectId, IERC20 token, Purpose purpose) external returns (address vault) {
        return _create(
            projectId,
            token,
            purpose,
            abi.encodeCall(
                ProjectEscrow.initialize, (projectId, token, msg.sender, purpose, feeRecipient, bindingDelay)
            )
        );
    }

    /// @notice Creates the caller's ordinary vault and sets its monthly policy in the same transaction.
    function createWithMonthlyCommitment(bytes32 projectId, IERC20 token, uint128 cap, bool enabled)
        external
        returns (address vault)
    {
        return _create(
            projectId,
            token,
            Purpose.Ordinary,
            abi.encodeCall(
                ProjectEscrow.initializeWithMonthlyCommitment,
                (projectId, token, msg.sender, Purpose.Ordinary, feeRecipient, bindingDelay, cap, enabled)
            )
        );
    }

    function _create(bytes32 projectId, IERC20 token, Purpose purpose, bytes memory initialization)
        private
        returns (address vault)
    {
        bytes32 key = vaultKey(msg.sender, projectId, token, purpose);
        if (vaults[key] != address(0)) revert DuplicateVault();
        vault = address(new ERC1967Proxy{salt: key}(vaultImplementation, initialization));
        ProjectEscrow created = ProjectEscrow(vault);
        vaults[key] = vault;
        emit VaultCreated(projectId, address(token), vault, msg.sender, purpose, created.decimals());
    }

    /// @notice Starts the public notice period for a replacement identity authority. One proposal at a time.
    function proposeIdentityAuthority(address next) external onlyRegistrar {
        if (
            next == address(0) || next == identityAuthority || next == registrar || next == upgradeAuthority
                || next == pendingUpgradeAuthority
        ) revert ProjectEscrow.InvalidInput();
        if (pendingIdentityAuthority != address(0)) revert RotationPending();
        uint64 effectiveAt = uint64(block.timestamp) + AUTHORITY_ROTATION_DELAY;
        pendingIdentityAuthority = next;
        identityAuthorityEffectiveAt = effectiveAt;
        emit IdentityAuthorityRotationProposed(identityAuthority, next, effectiveAt);
    }

    /// @notice The registrar withdraws its own pending proposal; nobody else can.
    function cancelIdentityAuthorityRotation() external onlyRegistrar {
        address proposed = pendingIdentityAuthority;
        if (proposed == address(0)) revert NoRotationPending();
        delete pendingIdentityAuthority;
        delete identityAuthorityEffectiveAt;
        emit IdentityAuthorityRotationCancelled(proposed);
    }

    /// @notice Anyone may execute a proposal once its notice period has passed. Bindings never reference
    /// the authority, so every existing binding stays valid; only who may bind next changes.
    function executeIdentityAuthorityRotation() external {
        address next = pendingIdentityAuthority;
        if (next == address(0)) revert NoRotationPending();
        if (block.timestamp < identityAuthorityEffectiveAt) revert RotationNotReady();
        address previous = identityAuthority;
        identityAuthority = next;
        delete pendingIdentityAuthority;
        delete identityAuthorityEffectiveAt;
        emit IdentityAuthorityRotated(previous, next);
    }
}
