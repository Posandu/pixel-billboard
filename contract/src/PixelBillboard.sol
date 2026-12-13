// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

/// Pay USDC to put a 128x64 drawing on an OLED screen. Bids carry the drawing's sha256; the owner
/// (backend) stores the drawing on Walrus and attaches its blob ID; screens verify the hash themselves.
contract PixelBillboard is Ownable {
    uint256 public immutable BASE_BID; // first bid, in USDC base units (6 decimals)
    uint256 public immutable STEP; // each outbid must add at least this much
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
    error BadPrices();

    constructor(IERC20 usdc_, uint256 baseBid, uint256 step) Ownable(msg.sender) {
        if (baseBid == 0 || step == 0) revert BadPrices();
        usdc = usdc_;
        BASE_BID = baseBid;
        STEP = step;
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
        uint256 until = lockedUntil();
        if (block.timestamp < until) revert Locked(until);
        uint256 minimum = minBid();
        if (amount < minimum) revert BidTooLow(minimum);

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

    /// Latest bid ID, its paid sha256, and its Walrus blob ID ("" until attached).
    function screen() external view returns (uint256 bidId, bytes32 sha256Hash, string memory blobId) {
        BidInfo storage b = bids[bidCount];
        return (bidCount, b.sha256Hash, b.blobId);
    }
}
