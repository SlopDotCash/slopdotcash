// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

// spec/contracts/evmEscrow.md, "Story: Bind each actor's destination with the attester and the wallet"
abstract contract AutomaticPayoutVersion {
    function automaticPayoutVersion() public pure returns (uint8) {
        return 1;
    }
}

abstract contract AutomaticPayout is AutomaticPayoutVersion {
    error InvalidWalletSignature();

    function automaticPayoutDigest(uint64 actor, address wallet, bytes32 claim, bytes calldata proof)
        external
        view
        returns (bytes32)
    {
        if (proof.length <= 66 || uint8(proof[0]) != automaticPayoutVersion()) revert InvalidWalletSignature();
        bytes calldata message = proof[66:];
        bytes memory middle = abi.encodePacked("\nDigest: ", lowerHex(uint256(claim), 64), "\nNonce: ");
        bytes memory suffix = "\nExpires: ";
        uint256 start = claimStart(message, actor, wallet);
        uint256 claimEnd = start + 36;
        uint256 nonceStart = claimEnd + middle.length;
        uint256 nonceEnd = nonceStart + 36;
        uint256 expiry = nonceEnd + suffix.length;
        if (
            message.length != expiry + 24 || keccak256(message[claimEnd:nonceStart]) != keccak256(middle)
                || keccak256(message[nonceEnd:expiry]) != keccak256(suffix) || !uuid(message[start:claimEnd])
                || !uuid(message[nonceStart:nonceEnd]) || !isoTime(message[expiry:])
        ) revert InvalidWalletSignature();
        return keccak256(abi.encodePacked("\x19Ethereum Signed Message:\n", decimal(message.length), message));
    }

    function claimStart(bytes calldata message, uint64 actor, address wallet) private view returns (uint256) {
        bytes memory prefix = abi.encodePacked(
            "Authorize Slop automatic contributor payouts\nAudience: slop.cash\nGitHub actor: ",
            decimal(actor),
            "\nChain: ",
            chainName(),
            "\nWallet: 0x"
        );
        uint256 walletEnd = prefix.length + 40;
        uint256 start = walletEnd + 8;
        if (
            message.length < start || keccak256(message[:prefix.length]) != keccak256(prefix)
                || bytes8(message[walletEnd:start]) != "\nClaim: "
        ) revert InvalidWalletSignature();
        bytes memory expected = lowerHex(uint160(wallet), 40);
        for (uint256 i; i < 40; ++i) {
            bytes1 c = message[prefix.length + i];
            if (c >= "A" && c <= "F") c |= 0x20;
            if (c != expected[i]) revert InvalidWalletSignature();
        }
        return start;
    }

    function chainName() private view returns (string memory) {
        if (block.chainid == 8453 || block.chainid == 84532) return "base";
        if (block.chainid == 1 || block.chainid == 11155111) return "ethereum";
        if (block.chainid == 4663 || block.chainid == 46630) return "robinhood";
        revert InvalidWalletSignature();
    }

    function decimal(uint256 value) private pure returns (bytes memory digits) {
        uint256 width = 1;
        for (uint256 n = value; n >= 10; n /= 10) {
            ++width;
        }
        digits = new bytes(width);
        while (width != 0) {
            digits[--width] = bytes1(uint8(48 + value % 10));
            value /= 10;
        }
    }

    function lowerHex(uint256 value, uint256 width) private pure returns (bytes memory digits) {
        digits = new bytes(width);
        while (width != 0) {
            digits[--width] = bytes16("0123456789abcdef")[value & 15];
            value >>= 4;
        }
    }

    function uuid(bytes calldata id) private pure returns (bool) {
        for (uint256 i; i < id.length; ++i) {
            bytes1 c = id[i];
            if (i == 8 || i == 13 || i == 18 || i == 23) {
                if (c != "-") return false;
            } else if ((c < "0" || c > "9") && (c < "a" || c > "f")) {
                return false;
            }
        }
        return true;
    }

    function isoTime(bytes calldata time) private pure returns (bool) {
        bytes memory layout = "0000-00-00T00:00:00.000Z";
        if (time.length != layout.length) return false;
        for (uint256 i; i < time.length; ++i) {
            if (layout[i] == "0" ? time[i] < "0" || time[i] > "9" : time[i] != layout[i]) return false;
        }
        uint256 year = pair(time, 0) * 100 + pair(time, 2);
        uint256 month = pair(time, 5);
        uint256 day = pair(time, 8);
        if (month < 1 || month > 12 || pair(time, 11) > 23 || pair(time, 14) > 59 || pair(time, 17) > 59) {
            return false;
        }
        bool leap = year % 4 == 0 && (year % 100 != 0 || year % 400 == 0);
        uint256 daysInMonth = month == 2 ? (leap ? 29 : 28) : month == 4 || month == 6 || month == 9 || month == 11 ? 30 : 31;
        return day >= 1 && day <= daysInMonth;
    }

    function pair(bytes calldata time, uint256 at) private pure returns (uint256) {
        return (uint256(uint8(time[at])) - 48) * 10 + uint256(uint8(time[at + 1])) - 48;
    }
}
