// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title PortfolioRegistry — StockScope Agent on-chain footprint (Base Sepolia)
/// @notice Records a research portfolio snapshot: a hash of the generated
///         allocation, its theme, the agent's risk score and a timestamp.
///         Stores NO funds, executes NO trades — research provenance only.
contract PortfolioRegistry {
    struct Snapshot {
        address author;
        bytes32 portfolioHash;
        string theme;
        uint8 riskScore;
        uint256 createdAt;
    }

    Snapshot[] public snapshots;

    event SnapshotRecorded(
        uint256 indexed id,
        address indexed author,
        bytes32 portfolioHash,
        string theme,
        uint8 riskScore,
        uint256 createdAt
    );

    function recordSnapshot(bytes32 portfolioHash, string calldata theme, uint8 riskScore)
        external
        returns (uint256 id)
    {
        require(portfolioHash != bytes32(0), "empty hash");
        require(riskScore <= 100, "risk > 100");
        id = snapshots.length;
        snapshots.push(Snapshot(msg.sender, portfolioHash, theme, riskScore, block.timestamp));
        emit SnapshotRecorded(id, msg.sender, portfolioHash, theme, riskScore, block.timestamp);
    }

    function count() external view returns (uint256) {
        return snapshots.length;
    }
}
