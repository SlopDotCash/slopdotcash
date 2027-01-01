// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {PrizeFactory} from "../src/PrizeVault.sol";

interface PrizeFactoryDeploymentVm {
    function envAddress(string calldata key) external returns (address);
    function envOr(string calldata key, uint256 defaultValue) external returns (uint256);
    function startBroadcast() external;
    function stopBroadcast() external;
}

/// @notice Deployment of the non-upgradeable prize factory on Base (8453, USDC) or Robinhood Chain (4663, USDG).
/// The chain picks the only allowed token; every other chain is refused. Signing comes from Foundry's keystore or an
/// external signer; the signer pays gas and holds no role. Required public addresses, all pairwise distinct:
/// PRIZE_REGISTRAR (manages the token allowlist, freezes the factory, voids splits and bindings while frozen and
/// proposes key rotations, its own included; it is the root of trust for split pots and must be a multisig such as a
/// Safe already deployed on the chain, so an address with no code is refused),
/// PRIZE_IDENTITY_AUTHORITY (binds wallets), PRIZE_SPLIT_SIGNER (attests splits and picks) and PRIZE_FEE_RECIPIENT
/// (fixed for the factory and every vault it creates; never the old escrow fee recipient). PRIZE_BINDING_DELAY is
/// optional, in seconds, default 0, at most 14 days. The deployment moves no tokens and activates nothing until its
/// address is recorded in a separate reviewed change.
contract DeployPrizeFactory {
    PrizeFactoryDeploymentVm internal constant vm =
        PrizeFactoryDeploymentVm(address(uint160(uint256(keccak256("hevm cheat code")))));

    address public constant BASE_USDC = 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913;
    address public constant ROBINHOOD_USDG = 0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168;
    address public constant OLD_FEE_RECIPIENT = 0x8f77C37D8650776bFe73c9b12B15209eE15D9b86;
    uint64 public constant MAX_BINDING_DELAY = 14 days;

    event PrizeFactoryDeployed(
        uint256 indexed chainId,
        address indexed factory,
        address stablecoin,
        address registrar,
        address identityAuthority,
        address splitSigner,
        address feeRecipient,
        uint64 bindingDelay
    );

    /// @notice The only token the factory allows on a chain. Refuses every chain but Base and Robinhood Chain.
    function stablecoin(uint256 chain) public pure returns (address) {
        if (chain == 8453) return BASE_USDC;
        if (chain == 4663) return ROBINHOOD_USDG;
        revert("unsupported chain");
    }

    function run() external returns (PrizeFactory) {
        uint256 delay = vm.envOr("PRIZE_BINDING_DELAY", uint256(0));
        require(delay <= MAX_BINDING_DELAY, "binding delay above 14 days");
        return deploy(
            vm.envAddress("PRIZE_REGISTRAR"),
            vm.envAddress("PRIZE_IDENTITY_AUTHORITY"),
            vm.envAddress("PRIZE_SPLIT_SIGNER"),
            vm.envAddress("PRIZE_FEE_RECIPIENT"),
            uint64(delay)
        );
    }

    /// @dev Separate from run() so the checks are testable without process-wide environment values.
    function deploy(
        address registrar,
        address identityAuthority,
        address splitSigner,
        address feeRecipient,
        uint64 bindingDelay
    ) public returns (PrizeFactory factory) {
        address token = stablecoin(block.chainid);
        require(token.code.length > 0, "stablecoin has no code");
        require(
            registrar != address(0) && identityAuthority != address(0) && splitSigner != address(0)
                && feeRecipient != address(0),
            "keys are required"
        );
        require(
            registrar != identityAuthority && registrar != splitSigner && registrar != feeRecipient
                && identityAuthority != splitSigner && identityAuthority != feeRecipient && splitSigner != feeRecipient,
            "keys must differ"
        );
        require(
            registrar != token && identityAuthority != token && splitSigner != token && feeRecipient != token,
            "a role cannot be the token"
        );
        require(registrar.code.length > 0, "registrar must be a contract");
        require(feeRecipient != OLD_FEE_RECIPIENT, "old fee recipient");
        require(bindingDelay <= MAX_BINDING_DELAY, "binding delay above 14 days");
        address[] memory allowed = new address[](1);
        allowed[0] = token;
        vm.startBroadcast();
        factory = new PrizeFactory(registrar, identityAuthority, splitSigner, feeRecipient, bindingDelay, allowed);
        vm.stopBroadcast();
        require(factory.registrar() == registrar, "registrar mismatch");
        require(
            factory.pendingRegistrar() == address(0) && factory.registrarEffectiveAt() == 0,
            "unexpected pending registrar transfer"
        );
        require(factory.identityAuthority() == identityAuthority, "identity authority mismatch");
        require(factory.splitSigner() == splitSigner, "split signer mismatch");
        require(factory.feeRecipient() == feeRecipient, "fee recipient mismatch");
        require(factory.bindingDelay() == bindingDelay, "binding delay mismatch");
        require(
            factory.pendingIdentityAuthority() == address(0) && factory.identityAuthorityEffectiveAt() == 0,
            "unexpected pending rotation"
        );
        require(
            factory.pendingSplitSigner() == address(0) && factory.splitSignerEffectiveAt() == 0,
            "unexpected pending split signer rotation"
        );
        require(!factory.frozen(), "factory frozen");
        require(address(factory.deployer().factory()) == address(factory), "deployer mismatch");
        require(factory.allowedToken(token), "stablecoin not allowed");
        require(!factory.allowedToken(token == BASE_USDC ? ROBINHOOD_USDG : BASE_USDC), "other stablecoin allowed");
        require(
            factory.MIN_PAYOUT_PERIOD() == 14 days && factory.MAX_PAYOUT_PERIOD() == 90 days
                && factory.AUTHORITY_ROTATION_DELAY() == 7 days,
            "unexpected factory constants"
        );
        emit PrizeFactoryDeployed(
            block.chainid,
            address(factory),
            token,
            registrar,
            identityAuthority,
            splitSigner,
            feeRecipient,
            bindingDelay
        );
    }
}
