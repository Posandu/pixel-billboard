// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

/// @title PixelBillboard
/// @notice Pay USDC to put a 128x64 drawing on a real OLED screen.
///   1. Bidder calls bid(amount, sha256 of the drawing's 1,024 bytes). USDC goes straight to the owner.
///   2. The owner (backend) stores the drawing on Walrus and calls attachBlob(bidId, blobId).
///   3. Screens read screen(), fetch the blob and check its sha256 before drawing it.
contract PixelBillboard is Ownable {
    uint256 public constant BASE_BID = 100_000; // 0.10 USDC (6 decimals)
    uint256 public constant STEP = 10_000; // 0.01 USDC
    uint256 public constant LOCK = 6 seconds;
    uint256 public constant HOLD = 10 minutes; // price resets to BASE_BID after this

    struct BidInfo {
        address bidder;
        uint64 at;
        uint256 amount;
        bytes32 sha256Hash;
        string blobId; // empty until attached
    }

    IERC20 public immutable usdc;
    uint256 public bidCount; // also the latest bid's ID (IDs start at 1)
    mapping(uint256 => BidInfo) public bids;

    event Bid(uint256 indexed bidId, address indexed bidder, uint256 amount, bytes32 sha256Hash);
    event BlobAttached(uint256 indexed bidId, string blobId);

    error BidTooLow(uint256 minimum);
    error Locked(uint256 until);
    error UnknownBid();
    error AlreadyAttached();

    constructor(IERC20 usdc_) Ownable(msg.sender) {
        usdc = usdc_;
    }

    function lockedUntil() public view returns (uint256) {
        return bidCount == 0 ? 0 : bids[bidCount].at + LOCK;
    }

    function minBid() public view returns (uint256) {
        if (bidCount == 0) return BASE_BID;
        BidInfo storage top = bids[bidCount];
        return block.timestamp >= top.at + HOLD ? BASE_BID : top.amount + STEP;
    }

    /// @notice Approve this contract for `amount` USDC first.
    function bid(uint256 amount, bytes32 sha256Hash) external returns (uint256 bidId) {
        if (block.timestamp < lockedUntil()) revert Locked(lockedUntil());
        if (amount < minBid()) revert BidTooLow(minBid());

        bidId = ++bidCount;
        bids[bidId] = BidInfo(msg.sender, uint64(block.timestamp), amount, sha256Hash, "");
        require(usdc.transferFrom(msg.sender, owner(), amount), "transfer failed");
        emit Bid(bidId, msg.sender, amount, sha256Hash);
    }

    function attachBlob(uint256 bidId, string calldata blobId) external onlyOwner {
        if (bidId == 0 || bidId > bidCount) revert UnknownBid();
        if (bytes(bids[bidId].blobId).length != 0) revert AlreadyAttached();
        bids[bidId].blobId = blobId;
        emit BlobAttached(bidId, blobId);
    }

    /// @notice What a screen needs: latest bid ID, paid sha256, Walrus blob ID ("" while storing).
    function screen() external view returns (uint256 bidId, bytes32 sha256Hash, string memory blobId) {
        BidInfo storage b = bids[bidCount];
        return (bidCount, b.sha256Hash, b.blobId);
    }
}
