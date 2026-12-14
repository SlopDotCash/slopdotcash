// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

// spec/contracts/humanCheckDeposits.md, "A payout lands with its payee, or is credited to that payee when the token refuses it"
contract HumanCheckToken {
    bytes32 public constant PERMIT_TYPEHASH =
        keccak256("Permit(address owner,address spender,uint256 value,uint256 nonce,uint256 deadline)");

    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    mapping(address => uint256) public nonces;
    mapping(address => bool) public blocked;
    bytes32 public immutable DOMAIN_SEPARATOR;
    uint8 public mode;
    address public hookTarget;
    bytes public hookData;
    bool public hookRan;
    bool public hookOk;
    bytes public hookResult;

    constructor() {
        DOMAIN_SEPARATOR = keccak256(
            abi.encode(
                keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"),
                keccak256("Check Dollar"),
                keccak256("1"),
                block.chainid,
                address(this)
            )
        );
    }

    function decimals() external pure returns (uint8) {
        return 6;
    }

    function mint(address to, uint256 amount) external {
        balanceOf[to] += amount;
    }

    function setBlocked(address who, bool value) external {
        blocked[who] = value;
    }

    function setMode(uint8 value) external {
        mode = value;
    }

    function setHook(address target, bytes calldata data) external {
        hookTarget = target;
        hookData = data;
        hookRan = false;
    }

    function approve(address who, uint256 amount) external returns (bool) {
        allowance[msg.sender][who] = amount;
        return true;
    }

    function permitDigest(address owner, address spender, uint256 value, uint256 nonce, uint256 deadline)
        public
        view
        returns (bytes32)
    {
        return keccak256(
            abi.encodePacked(
                "\x19\x01",
                DOMAIN_SEPARATOR,
                keccak256(abi.encode(PERMIT_TYPEHASH, owner, spender, value, nonce, deadline))
            )
        );
    }

    function permit(address owner, address spender, uint256 value, uint256 deadline, uint8 v, bytes32 r, bytes32 s)
        external
    {
        require(block.timestamp <= deadline, "permit expired");
        address signer = ecrecover(permitDigest(owner, spender, value, nonces[owner], deadline), v, r, s);
        require(signer != address(0) && signer == owner, "bad permit");
        nonces[owner]++;
        allowance[owner][spender] = value;
    }

    function transfer(address to, uint256 amount) external returns (bool) {
        runHook();
        if (mode == 3 && gasleft() < 5_000_000) {
            assembly {
                invalid()
            }
        }
        require(!blocked[to] && !blocked[msg.sender], "blocked");
        balanceOf[msg.sender] -= amount;
        balanceOf[to] += mode == 4 ? amount - 1 : amount;
        return mode != 2;
    }

    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        require(!blocked[to] && !blocked[from], "blocked");
        allowance[from][msg.sender] -= amount;
        balanceOf[from] -= amount;
        balanceOf[to] += mode == 1 ? amount - 1 : amount;
        return true;
    }

    function runHook() private {
        if (hookTarget == address(0) || hookRan) return;
        hookRan = true;
        (hookOk, hookResult) = hookTarget.call(hookData);
    }
}
