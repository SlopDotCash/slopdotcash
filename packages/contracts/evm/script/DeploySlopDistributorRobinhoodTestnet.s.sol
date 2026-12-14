// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {ReferralDistributor, IReferralToken} from "../src/ReferralDistributor.sol";
import {MockReferralToken} from "../integration/MockReferralToken.sol";

interface SlopDistributionTestnetVm {
    function envAddress(string calldata key) external returns (address);
    function envOr(string calldata key, uint256 defaultValue) external returns (uint256);
    function startBroadcast() external;
    function stopBroadcast() external;
}

/// spec/fees/distributionFilings.md, "The binding pins this deployment's own distributor, code hash, owner and
/// poster, apart from the referral program and the fee wallet"; PRD section 6, BUY-15 to BUY-18.
contract DeploySlopDistributorRobinhoodTestnet {
    SlopDistributionTestnetVm internal constant vm =
        SlopDistributionTestnetVm(address(uint160(uint256(keccak256("hevm cheat code")))));

    uint256 public constant EPOCH_CAP = 2_000_000 ether;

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

    function run() external returns (ReferralDistributor distributor, MockReferralToken token) {
        uint256 supply = vm.envOr("DISTRIBUTION_MOCK_SUPPLY", 2_000_000 ether);
        uint64 postSpacing = uint64(vm.envOr("DISTRIBUTION_POST_SPACING", uint256(27 days)));
        return deploy(
            vm.envAddress("DISTRIBUTION_OWNER"),
            vm.envAddress("DISTRIBUTION_POSTER"),
            vm.envAddress("DISTRIBUTION_FEE_WALLET"),
            supply,
            postSpacing
        );
    }

    function deploy(address owner, address poster, address feeWallet, uint256 supply, uint64 postSpacing)
        public
        returns (ReferralDistributor distributor, MockReferralToken token)
    {
        require(block.chainid == 46630, "wrong chain");
        require(owner != address(0) && poster != address(0) && feeWallet != address(0), "roles are required");
        require(owner != poster, "owner and poster must differ");
        require(owner != feeWallet && poster != feeWallet, "a role cannot be the fee wallet");
        vm.startBroadcast();
        token = new MockReferralToken();
        distributor = new ReferralDistributor(IReferralToken(address(token)), owner, poster, EPOCH_CAP, postSpacing);
        token.mint(feeWallet, supply);
        vm.stopBroadcast();
        require(token.balanceOf(address(distributor)) == 0, "deployment moves no tokens");
        require(distributor.epochCount() == 0 && !distributor.paused(), "unexpected initial state");
        emit SlopDistributorDeployed(
            block.chainid,
            address(distributor),
            block.number,
            address(distributor).codehash,
            address(token),
            owner,
            poster,
            EPOCH_CAP,
            postSpacing
        );
    }
}
