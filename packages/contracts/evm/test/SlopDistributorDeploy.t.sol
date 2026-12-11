// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {ReferralDistributor, IReferralToken} from "../src/ReferralDistributor.sol";
import {DeploySlopDistributorRobinhood} from "../script/DeploySlopDistributorRobinhood.s.sol";
import {DeploySlopDistributorRobinhoodTestnet} from "../script/DeploySlopDistributorRobinhoodTestnet.s.sol";
import {MockReferralToken} from "../integration/MockReferralToken.sol";
import {ReferralRuntimeFixture} from "./ReferralRuntimeFixture.sol";

interface SlopDeployVm {
    function chainId(uint256) external;
    function etch(address, bytes calldata) external;
    function store(address, bytes32, bytes32) external;
    function expectRevert(bytes calldata) external;
    function expectRevert(bytes4) external;
    function prank(address) external;
}

contract SlopTokenStandIn {
    uint8 public decimals;
    uint256 public totalSupply;
    string public symbol;
    mapping(address => uint256) public balanceOf;

    function set(uint8 decimals_, uint256 totalSupply_, string calldata symbol_) external {
        decimals = decimals_;
        totalSupply = totalSupply_;
        symbol = symbol_;
    }

    function mint(address to, uint256 amount) external {
        balanceOf[to] += amount;
    }

    function transfer(address to, uint256 amount) external returns (bool) {
        balanceOf[msg.sender] -= amount;
        balanceOf[to] += amount;
        return true;
    }
}

contract IdentityAuthorityStandIn {
    address public identityAuthority;

    function set(address authority) external {
        identityAuthority = authority;
    }
}

/// spec/fees/distributionFilings.md, "The binding pins this deployment's own distributor, code hash, owner and
/// poster, apart from the referral program and the fee wallet".
contract SlopDistributorDeployTest {
    SlopDeployVm internal constant vm = SlopDeployVm(address(uint160(uint256(keccak256("hevm cheat code")))));

    address internal constant OWNER = address(0xA11CE);
    address internal constant POSTER = address(0xD157);
    address internal constant REFERRAL_OWNER = 0xbCA4736F59d03F07cFac9415A5936fECb06b2eA7;
    address internal constant ESCROW_ATTESTER = 0x31B87d13f9091bC3b8A5cb6F45C8b3cB99Ed6d70;
    address internal constant PRIZE_ATTESTER = 0x3c0E298f8409e4a3031A91Cb1A43878B13BAb385;
    address internal constant CLAIMANT = address(0xC1A1);

    DeploySlopDistributorRobinhood internal script;
    address internal slop;
    address internal referral;
    address internal feeWallet;
    address internal burn;

    function setUp() public {
        script = new DeploySlopDistributorRobinhood();
        slop = script.SLOP_TOKEN();
        referral = script.REFERRAL_DISTRIBUTOR();
        feeWallet = script.FEE_WALLET();
        burn = script.BURN_ADDRESS();
        vm.chainId(4663);
        vm.etch(slop, address(new SlopTokenStandIn()).code);
        SlopTokenStandIn(slop).set(18, 100_000_000 ether, "SLOP");
        vm.etch(referral, ReferralRuntimeFixture.runtime());
        setReferralRoles(REFERRAL_OWNER, burn);
        vm.etch(script.ESCROW_FACTORY(), address(new IdentityAuthorityStandIn()).code);
        IdentityAuthorityStandIn(script.ESCROW_FACTORY()).set(ESCROW_ATTESTER);
        vm.etch(script.PRIZE_FACTORY(), address(new IdentityAuthorityStandIn()).code);
        IdentityAuthorityStandIn(script.PRIZE_FACTORY()).set(PRIZE_ATTESTER);
    }

    function setReferralRoles(address owner, address poster) internal {
        vm.store(referral, bytes32(uint256(0)), bytes32(uint256(uint160(owner))));
        vm.store(referral, bytes32(uint256(2)), bytes32(uint256(uint160(poster))));
    }

    function refusal(string memory reason) internal pure returns (bytes memory) {
        return abi.encodeWithSignature("Error(string)", reason);
    }

    function test_TheReferralFixtureIsTheRecordedReferralDeployment() public view {
        require(keccak256(ReferralRuntimeFixture.runtime()) == script.REFERRAL_RUNTIME_CODE_HASH(), "fixture");
        require(referral.codehash == script.REFERRAL_RUNTIME_CODE_HASH(), "etched referral instance");
        require(ReferralDistributor(referral).token() == IReferralToken(slop), "referral token immutable");
    }

    function test_TheReusedSourceCompilesToThePinnedRuntime() public {
        ReferralDistributor fresh =
            new ReferralDistributor(IReferralToken(slop), address(0x1), address(0x2), 2_000_000 ether, 27 days);
        require(address(fresh).codehash == script.DISTRIBUTOR_RUNTIME_CODE_HASH(), "bytecode changed");
        require(address(fresh).codehash != script.REFERRAL_RUNTIME_CODE_HASH(), "differs from the referral build");
    }

    function test_DeploysASecondEmptyInactiveInstanceOfThePinnedBytecode() public {
        ReferralDistributor distributor = script.deploy(OWNER, POSTER);
        require(address(distributor) != referral, "a new instance");
        require(address(distributor).codehash == script.DISTRIBUTOR_RUNTIME_CODE_HASH(), "pinned bytecode");
        require(address(distributor.token()) == slop, "token");
        require(distributor.owner() == OWNER && distributor.poster() == POSTER, "roles");
        require(distributor.pendingOwner() == address(0), "no pending owner");
        require(distributor.epochCap() == 2_000_000 ether, "growth cap");
        require(distributor.postSpacing() == 27 days, "post spacing");
        require(distributor.epochCount() == 0 && distributor.activeRoot() == bytes32(0), "no root");
        require(!distributor.paused(), "not paused");
        require(SlopTokenStandIn(slop).balanceOf(address(distributor)) == 0, "moves no tokens");
        require(ReferralDistributor(referral).poster() == burn, "referral instance untouched");
    }

    function test_TheOwnerMayAlsoOwnTheReferralDistributor() public {
        ReferralDistributor distributor = script.deploy(REFERRAL_OWNER, POSTER);
        require(distributor.owner() == REFERRAL_OWNER, "custody is the owner's decision");
    }

    function test_RefusesEveryOtherChain() public {
        vm.chainId(46630);
        vm.expectRevert(refusal("wrong chain"));
        script.deploy(OWNER, POSTER);
        vm.chainId(1);
        vm.expectRevert(refusal("wrong chain"));
        script.deploy(OWNER, POSTER);
    }

    function test_RefusesMissingOrSharedRoles() public {
        vm.expectRevert(refusal("owner and poster are required"));
        script.deploy(address(0), POSTER);
        vm.expectRevert(refusal("owner and poster are required"));
        script.deploy(OWNER, address(0));
        vm.expectRevert(refusal("owner and poster must differ"));
        script.deploy(OWNER, OWNER);
        vm.expectRevert(refusal("a role cannot be the token"));
        script.deploy(slop, POSTER);
        vm.expectRevert(refusal("a role cannot be the token"));
        script.deploy(OWNER, slop);
        vm.expectRevert(refusal("a role cannot be the fee wallet"));
        script.deploy(feeWallet, POSTER);
        vm.expectRevert(refusal("a role cannot be the fee wallet"));
        script.deploy(OWNER, feeWallet);
        vm.expectRevert(refusal("a role cannot be the burn address"));
        script.deploy(OWNER, burn);
        vm.expectRevert(refusal("a role cannot be a distributor"));
        script.deploy(referral, POSTER);
    }

    function test_ThePosterIsNoReferralRoleAndNoAttester() public {
        vm.expectRevert(refusal("poster cannot be a referral role"));
        script.deploy(OWNER, REFERRAL_OWNER);
        setReferralRoles(REFERRAL_OWNER, address(0x9057));
        vm.expectRevert(refusal("poster cannot be a referral role"));
        script.deploy(OWNER, address(0x9057));
        vm.expectRevert(refusal("a role cannot be an attester"));
        script.deploy(OWNER, ESCROW_ATTESTER);
        vm.expectRevert(refusal("a role cannot be an attester"));
        script.deploy(OWNER, PRIZE_ATTESTER);
        vm.expectRevert(refusal("a role cannot be an attester"));
        script.deploy(ESCROW_ATTESTER, POSTER);
        vm.expectRevert(refusal("a role cannot be an attester"));
        script.deploy(PRIZE_ATTESTER, POSTER);
    }

    function test_RefusesWhenTheReferralInstanceIsNotTheRecordedDeployment() public {
        vm.etch(referral, address(new IdentityAuthorityStandIn()).code);
        vm.expectRevert(refusal("referral instance is not the recorded deployment"));
        script.deploy(OWNER, POSTER);
    }

    function test_RefusesATokenWithOtherFacts() public {
        SlopTokenStandIn(slop).set(6, 100_000_000 ether, "SLOP");
        vm.expectRevert(refusal("SLOP token decimals"));
        script.deploy(OWNER, POSTER);
        SlopTokenStandIn(slop).set(18, 100_000_001 ether, "SLOP");
        vm.expectRevert(refusal("SLOP token supply"));
        script.deploy(OWNER, POSTER);
        SlopTokenStandIn(slop).set(18, 100_000_000 ether, "tSLOP");
        vm.expectRevert(refusal("SLOP token symbol"));
        script.deploy(OWNER, POSTER);
        vm.etch(slop, "");
        vm.expectRevert(refusal("SLOP token has no code"));
        script.deploy(OWNER, POSTER);
    }

    function test_DeployedRolesStaySeparated() public {
        ReferralDistributor distributor = script.deploy(OWNER, POSTER);
        bytes32 root = keccak256(bytes.concat(keccak256(abi.encode(CLAIMANT, uint256(5 ether)))));
        vm.prank(OWNER);
        vm.expectRevert(ReferralDistributor.NotPoster.selector);
        distributor.postRoot(0, root, 5 ether);
        vm.prank(POSTER);
        vm.expectRevert(ReferralDistributor.NotOwner.selector);
        distributor.pause();
        vm.prank(POSTER);
        vm.expectRevert(ReferralDistributor.NotOwner.selector);
        distributor.setPoster(address(0xBAD));
        vm.prank(POSTER);
        vm.expectRevert(ReferralDistributor.NotOwner.selector);
        distributor.transferOwnership(POSTER);
        vm.prank(POSTER);
        vm.expectRevert(ReferralDistributor.NotOwner.selector);
        distributor.rescue(POSTER);
        vm.prank(OWNER);
        vm.expectRevert(ReferralDistributor.InvalidInput.selector);
        distributor.setPoster(OWNER);
        vm.prank(OWNER);
        vm.expectRevert(ReferralDistributor.InvalidInput.selector);
        distributor.transferOwnership(POSTER);
        vm.prank(POSTER);
        vm.expectRevert(ReferralDistributor.Underfunded.selector);
        distributor.postRoot(0, root, 5 ether);
        SlopTokenStandIn(slop).mint(feeWallet, 5 ether);
        vm.prank(feeWallet);
        SlopTokenStandIn(slop).transfer(address(distributor), 5 ether);
        vm.prank(POSTER);
        distributor.postRoot(0, root, 5 ether);
        vm.prank(POSTER);
        vm.expectRevert(ReferralDistributor.NotOwner.selector);
        distributor.voidRoot(0);
        vm.prank(CLAIMANT);
        distributor.claim(5 ether, new bytes32[](0));
        require(SlopTokenStandIn(slop).balanceOf(CLAIMANT) == 5 ether, "claimant pulled the filed amount");
        require(SlopTokenStandIn(slop).balanceOf(address(distributor)) == 0, "nothing beyond the filed root");
    }

    function test_TestnetTwinDeploysAnEmptyInstanceAndFundsOnlyTheTestFeeWallet() public {
        DeploySlopDistributorRobinhoodTestnet twin = new DeploySlopDistributorRobinhoodTestnet();
        address testFeeWallet = address(0xFEE);
        vm.expectRevert(refusal("wrong chain"));
        twin.deploy(OWNER, POSTER, testFeeWallet, 1 ether, 1 days);
        vm.chainId(46630);
        vm.expectRevert(refusal("owner and poster must differ"));
        twin.deploy(OWNER, OWNER, testFeeWallet, 1 ether, 1 days);
        vm.expectRevert(refusal("a role cannot be the fee wallet"));
        twin.deploy(OWNER, testFeeWallet, testFeeWallet, 1 ether, 1 days);
        vm.expectRevert(refusal("a role cannot be the fee wallet"));
        twin.deploy(testFeeWallet, POSTER, testFeeWallet, 1 ether, 1 days);
        vm.expectRevert(refusal("roles are required"));
        twin.deploy(OWNER, POSTER, address(0), 1 ether, 1 days);
        (ReferralDistributor distributor, MockReferralToken token) =
            twin.deploy(OWNER, POSTER, testFeeWallet, 7 ether, 1 days);
        require(address(distributor.token()) == address(token), "test token");
        require(distributor.owner() == OWNER && distributor.poster() == POSTER, "roles");
        require(distributor.epochCap() == 2_000_000 ether && distributor.postSpacing() == 1 days, "limits");
        require(token.balanceOf(address(distributor)) == 0, "distributor starts empty");
        require(token.balanceOf(testFeeWallet) == 7 ether, "the test fee wallet holds the supply");
    }
}
