// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {ReferralDistributor, IReferralToken} from "../src/ReferralDistributor.sol";

interface SlopDistributionDeploymentVm {
    function envAddress(string calldata key) external returns (address);
    function startBroadcast() external;
    function stopBroadcast() external;
}

interface SlopTokenFacts {
    function decimals() external view returns (uint8);
    function totalSupply() external view returns (uint256);
    function symbol() external view returns (string memory);
    function balanceOf(address account) external view returns (uint256);
}

interface ReferralInstanceRoles {
    function token() external view returns (address);
    function owner() external view returns (address);
    function poster() external view returns (address);
}

interface IdentityAuthoritySource {
    function identityAuthority() external view returns (address);
}

/// spec/fees/distributionFilings.md, "The binding pins this deployment's own distributor, code hash, owner and
/// poster, apart from the referral program and the fee wallet"; PRD section 6, BUY-15 to BUY-18.
contract DeploySlopDistributorRobinhood {
    SlopDistributionDeploymentVm internal constant vm =
        SlopDistributionDeploymentVm(address(uint160(uint256(keccak256("hevm cheat code")))));

    address public constant SLOP_TOKEN = 0xfeb4E36FA4a2A494FF25ae4a63491e4c584A67AE;
    uint256 public constant SLOP_TOKEN_SUPPLY = 100_000_000 ether;
    uint256 public constant EPOCH_CAP = 2_000_000 ether;
    uint64 public constant POST_SPACING = 27 days;
    address public constant FEE_WALLET = 0x8f77C37D8650776bFe73c9b12B15209eE15D9b86;
    address public constant BURN_ADDRESS = 0x000000000000000000000000000000000000dEaD;
    address public constant REFERRAL_DISTRIBUTOR = 0x6A24E993E59cbA950C6F91A964BEF2A5F91227CC;
    bytes32 public constant REFERRAL_RUNTIME_CODE_HASH =
        0xefde415000d56976d6320dc6efd6d1c262eb7a8bcd83e247b708fa11173c10e4;
    bytes32 public constant DISTRIBUTOR_RUNTIME_CODE_HASH =
        0xf1459dd00cc96dbd1f2ec4a77f8f7bb23fef77966d103efd65dc0fd97eae6bf3;
    address public constant ESCROW_FACTORY = 0xe51AbF8c6Dbb3Ca6E9AD09F2dc6EF141d7364aAb;
    address public constant PRIZE_FACTORY = 0x668933DF476F2eF370a76D607dd61689B61C4725;

    event SlopDistributorDeployed(
        uint256 indexed chainId,
        address indexed distributor,
        uint256 deployBlock,
        bytes32 codeHash,
        address token,
        address owner,
        address poster,
        uint256 epochCap,
        uint64 postSpacing
    );

    function run() external returns (ReferralDistributor) {
        return deploy(vm.envAddress("DISTRIBUTION_OWNER"), vm.envAddress("DISTRIBUTION_POSTER"));
    }

    function deploy(address owner, address poster) public returns (ReferralDistributor distributor) {
        require(block.chainid == 4663, "wrong chain");
        require(owner != address(0) && poster != address(0), "owner and poster are required");
        require(owner != poster, "owner and poster must differ");
        require(owner != SLOP_TOKEN && poster != SLOP_TOKEN, "a role cannot be the token");
        require(owner != FEE_WALLET && poster != FEE_WALLET, "a role cannot be the fee wallet");
        require(owner != BURN_ADDRESS && poster != BURN_ADDRESS, "a role cannot be the burn address");
        require(owner != REFERRAL_DISTRIBUTOR && poster != REFERRAL_DISTRIBUTOR, "a role cannot be a distributor");
        requireSlopToken();
        requireRecordedReferralInstance(poster);
        requireNotAnAttester(owner);
        requireNotAnAttester(poster);
        vm.startBroadcast();
        distributor = new ReferralDistributor(IReferralToken(SLOP_TOKEN), owner, poster, EPOCH_CAP, POST_SPACING);
        vm.stopBroadcast();
        require(
            address(distributor).codehash == DISTRIBUTOR_RUNTIME_CODE_HASH, "runtime differs from the pinned source"
        );
        require(address(distributor.token()) == SLOP_TOKEN, "token mismatch");
        require(distributor.owner() == owner && distributor.poster() == poster, "role mismatch");
        require(distributor.pendingOwner() == address(0), "unexpected pending owner");
        require(distributor.epochCap() == EPOCH_CAP && distributor.postSpacing() == POST_SPACING, "limit mismatch");
        require(distributor.epochCount() == 0 && !distributor.paused(), "unexpected initial state");
        require(SlopTokenFacts(SLOP_TOKEN).balanceOf(address(distributor)) == 0, "deployment moves no tokens");
        emit SlopDistributorDeployed(
            block.chainid,
            address(distributor),
            block.number,
            address(distributor).codehash,
            SLOP_TOKEN,
            owner,
            poster,
            EPOCH_CAP,
            POST_SPACING
        );
    }

    function requireSlopToken() internal view {
        require(SLOP_TOKEN.code.length != 0, "SLOP token has no code");
        SlopTokenFacts facts = SlopTokenFacts(SLOP_TOKEN);
        require(facts.decimals() == 18, "SLOP token decimals");
        require(facts.totalSupply() == SLOP_TOKEN_SUPPLY, "SLOP token supply");
        require(keccak256(bytes(facts.symbol())) == keccak256("SLOP"), "SLOP token symbol");
    }

    function requireRecordedReferralInstance(address poster) internal view {
        require(
            REFERRAL_DISTRIBUTOR.codehash == REFERRAL_RUNTIME_CODE_HASH,
            "referral instance is not the recorded deployment"
        );
        ReferralInstanceRoles referral = ReferralInstanceRoles(REFERRAL_DISTRIBUTOR);
        require(referral.token() == SLOP_TOKEN, "referral instance token");
        require(poster != referral.poster() && poster != referral.owner(), "poster cannot be a referral role");
    }

    function requireNotAnAttester(address role) internal view {
        require(role != IdentityAuthoritySource(ESCROW_FACTORY).identityAuthority(), "a role cannot be an attester");
        require(role != IdentityAuthoritySource(PRIZE_FACTORY).identityAuthority(), "a role cannot be an attester");
    }
}
