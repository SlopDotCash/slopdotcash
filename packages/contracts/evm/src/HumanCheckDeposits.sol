// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

interface IHumanCheckToken {
    function balanceOf(address account) external view returns (uint256);
    function transfer(address to, uint256 value) external returns (bool);
    function transferFrom(address from, address to, uint256 value) external returns (bool);
}

interface IHumanCheckPermit {
    function permit(address owner, address spender, uint256 value, uint256 deadline, uint8 v, bytes32 r, bytes32 s)
        external;
}

// spec/contracts/humanCheckDeposits.md
contract HumanCheckDeposits {
    enum State {
        None,
        Open,
        Assigned,
        Delivered,
        Disputed,
        Released,
        Collected,
        Revoked,
        Expired,
        Refunded,
        Split
    }

    struct Deposit {
        address requester;
        uint64 openedAt;
        uint16 shareBps;
        State state;
        address checker;
        uint64 assignedAt;
        uint64 deliveredAt;
        uint128 amount;
        bytes32 checkId;
        bytes32 reportDigest;
        bytes32 reasonDigest;
    }

    uint128 public constant MIN_FEE = 1_000_000;
    uint128 public constant MAX_FEE = 500_000_000;
    uint16 public constant MIN_SHARE_BPS = 8000;
    uint16 public constant MAX_SHARE_BPS = 8500;
    uint16 public constant BPS_SCALE = 10_000;
    uint64 public constant EXPIRY_DELAY = 48 hours;
    uint64 public constant DELIVERY_WINDOW = 24 hours;
    uint64 public constant DISPUTE_WINDOW = 72 hours;

    address public immutable token;
    address public immutable feeWallet;

    address public owner;
    address public pendingOwner;
    address public resolver;
    bool public depositsPaused;
    bool private entered;

    uint256 public heldTotal;
    uint256 public creditTotal;
    uint256 public feeOwed;
    mapping(address => uint256) public creditOf;
    mapping(bytes32 => Deposit) private records;

    event Deposited(
        bytes32 indexed id, bytes32 indexed checkId, address indexed requester, uint128 amount, uint16 shareBps
    );
    event CheckerAssigned(bytes32 indexed id, address indexed checker);
    event Reopened(bytes32 indexed id);
    event Revoked(bytes32 indexed id, uint128 amount);
    event Expired(bytes32 indexed id, uint128 amount);
    event Delivered(bytes32 indexed id, bytes32 reportDigest);
    event Released(bytes32 indexed id, uint256 checkerAmount, uint256 platformAmount);
    event Disputed(bytes32 indexed id, bytes32 reasonDigest);
    event Collected(bytes32 indexed id, uint256 checkerAmount, uint256 platformAmount);
    event Resolved(bytes32 indexed id, bool refund, uint256 checkerAmount, uint256 platformAmount);
    event Credited(bytes32 indexed id, address indexed payee, uint256 amount);
    event FeeOwed(bytes32 indexed id, uint256 amount);
    event CreditWithdrawn(address indexed from, address indexed payee, uint256 amount);
    event FeesSwept(uint256 amount);
    event ResolverChanged(address indexed previousResolver, address indexed newResolver);
    event DepositsPaused(bool paused);
    event OwnershipTransferStarted(address indexed previousOwner, address indexed newOwner);
    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);

    error NotOwner();
    error NotPendingOwner();
    error NotRequester();
    error NotChecker();
    error NotResolver();
    error WrongState(bytes32 id, State state);
    error DepositsArePaused();
    error InvalidInput();
    error TooEarly(uint64 earliest);
    error TooLate(uint64 deadline);
    error NothingOwed();
    error TransferFailed();
    error PayoutFailed(bytes32 id);
    error ReentrantCall();

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    modifier nonReentrant() {
        if (entered) revert ReentrantCall();
        entered = true;
        _;
        entered = false;
    }

    // spec/contracts/humanCheckDeposits.md, "Deployment fixes the token and fee wallet, names a resolver apart from the owner, and starts with deposits paused"
    constructor(address token_, address feeWallet_, address owner_, address resolver_) {
        if (
            token_ == address(0) || token_.code.length == 0 || feeWallet_ == address(0) || owner_ == address(0)
                || resolver_ == address(0) || resolver_ == owner_ || feeWallet_ == owner_ || feeWallet_ == resolver_
                || feeWallet_ == address(this) || owner_ == address(this) || resolver_ == address(this)
        ) revert InvalidInput();
        token = token_;
        feeWallet = feeWallet_;
        owner = owner_;
        resolver = resolver_;
        depositsPaused = true;
        emit OwnershipTransferred(address(0), owner_);
        emit ResolverChanged(address(0), resolver_);
        emit DepositsPaused(true);
    }

    function depositIdOf(address requester, bytes32 checkId) public pure returns (bytes32) {
        return keccak256(abi.encode(requester, checkId));
    }

    function deposits(bytes32 id) external view returns (Deposit memory) {
        return records[id];
    }

    // spec/contracts/humanCheckDeposits.md, "Only the owner pauses and unpauses new deposits, rotates the resolver and hands over ownership, and none of these moves a deposit"
    function setDepositsPaused(bool paused) external onlyOwner {
        depositsPaused = paused;
        emit DepositsPaused(paused);
    }

    function setResolver(address next) external onlyOwner {
        if (next == address(0) || next == address(this) || next == owner || next == pendingOwner || next == feeWallet) {
            revert InvalidInput();
        }
        emit ResolverChanged(resolver, next);
        resolver = next;
    }

    function transferOwnership(address newOwner) external onlyOwner {
        if (newOwner == resolver || newOwner == feeWallet || newOwner == address(this)) revert InvalidInput();
        pendingOwner = newOwner;
        emit OwnershipTransferStarted(owner, newOwner);
    }

    function acceptOwnership() external {
        if (msg.sender != pendingOwner || msg.sender == address(0) || msg.sender == resolver) {
            revert NotPendingOwner();
        }
        emit OwnershipTransferred(owner, msg.sender);
        owner = msg.sender;
        pendingOwner = address(0);
    }

    // spec/contracts/humanCheckDeposits.md, "A deposit is the requester's exact amount within the fee and share bounds, and only while deposits are unpaused"
    function deposit(bytes32 checkId, uint128 amount, uint16 shareBps) external nonReentrant returns (bytes32) {
        return open(checkId, amount, shareBps);
    }

    function depositWithPermit(
        bytes32 checkId,
        uint128 amount,
        uint16 shareBps,
        uint256 deadline,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external nonReentrant returns (bytes32) {
        try IHumanCheckPermit(token).permit(msg.sender, address(this), amount, deadline, v, r, s) {} catch {}
        return open(checkId, amount, shareBps);
    }

    // spec/contracts/humanCheckDeposits.md, "Before delivery the requester assigns a checker and may revoke at once for the whole fee"
    function assignChecker(bytes32 id, address checker) external nonReentrant {
        Deposit storage record = recordIn(id, State.Open);
        if (msg.sender != record.requester) revert NotRequester();
        if (
            checker == address(0) || checker == address(this) || checker == record.requester || checker == feeWallet
                || checker == resolver
        ) revert InvalidInput();
        record.state = State.Assigned;
        record.checker = checker;
        record.assignedAt = uint64(block.timestamp);
        emit CheckerAssigned(id, checker);
    }

    function reopen(bytes32 id) external nonReentrant {
        Deposit storage record = recordIn(id, State.Assigned);
        uint64 earliest = record.assignedAt + DELIVERY_WINDOW;
        if (block.timestamp < earliest) revert TooEarly(earliest);
        record.state = State.Open;
        record.checker = address(0);
        record.assignedAt = 0;
        record.openedAt = uint64(block.timestamp);
        emit Reopened(id);
    }

    function revoke(bytes32 id) external nonReentrant {
        Deposit storage record = records[id];
        if (record.state != State.Open && record.state != State.Assigned) revert WrongState(id, record.state);
        if (msg.sender != record.requester) revert NotRequester();
        record.state = State.Revoked;
        heldTotal -= record.amount;
        emit Revoked(id, record.amount);
        refund(id, record);
    }

    function expire(bytes32 id) external nonReentrant {
        Deposit storage record = recordIn(id, State.Open);
        uint64 earliest = record.openedAt + EXPIRY_DELAY;
        if (block.timestamp < earliest) revert TooEarly(earliest);
        record.state = State.Expired;
        heldTotal -= record.amount;
        emit Expired(id, record.amount);
        refund(id, record);
    }

    function deliver(bytes32 id, bytes32 reportDigest) external nonReentrant {
        Deposit storage record = recordIn(id, State.Assigned);
        if (msg.sender != record.checker) revert NotChecker();
        if (reportDigest == bytes32(0)) revert InvalidInput();
        uint64 deadline = record.assignedAt + DELIVERY_WINDOW;
        if (block.timestamp >= deadline) revert TooLate(deadline);
        record.state = State.Delivered;
        record.reportDigest = reportDigest;
        record.deliveredAt = uint64(block.timestamp);
        emit Delivered(id, reportDigest);
    }

    // spec/contracts/humanCheckDeposits.md, "After delivery the requester releases or disputes within 72 hours, and with no dispute anyone collects the split"
    function release(bytes32 id) external nonReentrant {
        Deposit storage record = recordIn(id, State.Delivered);
        if (msg.sender != record.requester) revert NotRequester();
        record.state = State.Released;
        (uint256 toChecker, uint256 toPlatform) = shares(record.amount, record.shareBps);
        emit Released(id, toChecker, toPlatform);
        split(id, record, toChecker, toPlatform);
    }

    function dispute(bytes32 id, bytes32 reasonDigest) external nonReentrant {
        Deposit storage record = recordIn(id, State.Delivered);
        if (msg.sender != record.requester) revert NotRequester();
        if (reasonDigest == bytes32(0)) revert InvalidInput();
        uint64 deadline = record.deliveredAt + DISPUTE_WINDOW;
        if (block.timestamp >= deadline) revert TooLate(deadline);
        record.state = State.Disputed;
        record.reasonDigest = reasonDigest;
        emit Disputed(id, reasonDigest);
    }

    function collect(bytes32 id) external nonReentrant {
        Deposit storage record = recordIn(id, State.Delivered);
        uint64 earliest = record.deliveredAt + DISPUTE_WINDOW;
        if (block.timestamp < earliest) revert TooEarly(earliest);
        record.state = State.Collected;
        (uint256 toChecker, uint256 toPlatform) = shares(record.amount, record.shareBps);
        emit Collected(id, toChecker, toPlatform);
        split(id, record, toChecker, toPlatform);
    }

    // spec/contracts/humanCheckDeposits.md, "The resolver settles only a disputed deposit, and only to a whole refund or the fixed split"
    function resolve(bytes32 id, bool refundRequester) external nonReentrant {
        if (msg.sender != resolver) revert NotResolver();
        Deposit storage record = recordIn(id, State.Disputed);
        if (refundRequester) {
            record.state = State.Refunded;
            heldTotal -= record.amount;
            emit Resolved(id, true, 0, 0);
            refund(id, record);
        } else {
            record.state = State.Split;
            (uint256 toChecker, uint256 toPlatform) = shares(record.amount, record.shareBps);
            emit Resolved(id, false, toChecker, toPlatform);
            split(id, record, toChecker, toPlatform);
        }
    }

    // spec/contracts/humanCheckDeposits.md, "A payout lands with its payee, or is credited to that payee when the token refuses it"
    function withdrawCredit(address payee) external nonReentrant {
        if (payee == address(0) || payee == address(this)) revert InvalidInput();
        uint256 amount = creditOf[msg.sender];
        if (amount == 0) revert NothingOwed();
        creditOf[msg.sender] = 0;
        creditTotal -= amount;
        emit CreditWithdrawn(msg.sender, payee, amount);
        sendExact(payee, amount);
    }

    function sweepFees() external nonReentrant {
        uint256 amount = feeOwed;
        if (amount == 0) revert NothingOwed();
        feeOwed = 0;
        emit FeesSwept(amount);
        sendExact(feeWallet, amount);
    }

    function shares(uint256 amount, uint16 shareBps) public pure returns (uint256 toChecker, uint256 toPlatform) {
        toChecker = amount * shareBps / BPS_SCALE;
        toPlatform = amount - toChecker;
    }

    function open(bytes32 checkId, uint128 amount, uint16 shareBps) private returns (bytes32 id) {
        if (depositsPaused) revert DepositsArePaused();
        if (
            checkId == bytes32(0) || amount < MIN_FEE || amount > MAX_FEE || shareBps < MIN_SHARE_BPS
                || shareBps > MAX_SHARE_BPS
        ) revert InvalidInput();
        id = depositIdOf(msg.sender, checkId);
        if (records[id].state != State.None) revert WrongState(id, records[id].state);
        uint256 beforeBalance = IHumanCheckToken(token).balanceOf(address(this));
        if (
            !callToken(abi.encodeCall(IHumanCheckToken.transferFrom, (msg.sender, address(this), amount)))
                || IHumanCheckToken(token).balanceOf(address(this)) != beforeBalance + amount
        ) revert TransferFailed();
        records[id] = Deposit({
            requester: msg.sender,
            openedAt: uint64(block.timestamp),
            shareBps: shareBps,
            state: State.Open,
            checker: address(0),
            assignedAt: 0,
            deliveredAt: 0,
            amount: amount,
            checkId: checkId,
            reportDigest: bytes32(0),
            reasonDigest: bytes32(0)
        });
        heldTotal += amount;
        emit Deposited(id, checkId, msg.sender, amount, shareBps);
    }

    function recordIn(bytes32 id, State state) private view returns (Deposit storage record) {
        record = records[id];
        if (record.state != state) revert WrongState(id, record.state);
    }

    function refund(bytes32 id, Deposit storage record) private {
        if (!push(id, record.requester, record.amount)) credit(id, record.requester, record.amount);
    }

    function split(bytes32 id, Deposit storage record, uint256 toChecker, uint256 toPlatform) private {
        heldTotal -= record.amount;
        if (!push(id, record.checker, toChecker)) credit(id, record.checker, toChecker);
        if (!push(id, feeWallet, toPlatform)) {
            feeOwed += toPlatform;
            emit FeeOwed(id, toPlatform);
        }
    }

    function credit(bytes32 id, address payee, uint256 amount) private {
        creditOf[payee] += amount;
        creditTotal += amount;
        emit Credited(id, payee, amount);
    }

    function push(bytes32 id, address destination, uint256 amount) private returns (bool) {
        uint256 beforeHere = IHumanCheckToken(token).balanceOf(address(this));
        uint256 beforeThere = IHumanCheckToken(token).balanceOf(destination);
        uint256 gasBefore = gasleft();
        bool ok = callToken(abi.encodeCall(IHumanCheckToken.transfer, (destination, amount)));
        bool starved = gasleft() < gasBefore / 63;
        uint256 afterHere = IHumanCheckToken(token).balanceOf(address(this));
        if (ok && afterHere == beforeHere - amount) {
            if (IHumanCheckToken(token).balanceOf(destination) == beforeThere + amount) return true;
        } else if (!ok && !starved && afterHere == beforeHere) {
            return false;
        }
        revert PayoutFailed(id);
    }

    function sendExact(address destination, uint256 amount) private {
        uint256 beforeHere = IHumanCheckToken(token).balanceOf(address(this));
        uint256 beforeThere = IHumanCheckToken(token).balanceOf(destination);
        if (
            !callToken(abi.encodeCall(IHumanCheckToken.transfer, (destination, amount)))
                || IHumanCheckToken(token).balanceOf(address(this)) != beforeHere - amount
                || IHumanCheckToken(token).balanceOf(destination) != beforeThere + amount
        ) revert TransferFailed();
    }

    function callToken(bytes memory data) private returns (bool) {
        (bool ok, bytes memory result) = token.call(data);
        return ok && (result.length == 0 || (result.length == 32 && abi.decode(result, (bool))));
    }
}
