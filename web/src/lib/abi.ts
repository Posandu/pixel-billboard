import { parseAbi } from "viem";

export const billboardAbi = parseAbi([
  "function BASE_BID() view returns (uint256)",
  "function bidCount() view returns (uint256)",
  "function minBid() view returns (uint256)",
  "function lockedUntil() view returns (uint256)",
  "function owner() view returns (address)",
  "function bids(uint256) view returns (address bidder, uint64 at, uint256 amount, bytes32 sha256Hash, string blobId)",
  "function screen() view returns (uint256 bidId, bytes32 sha256Hash, string blobId)",
  "function bid(uint256 amount, bytes32 sha256Hash) returns (uint256)",
  "event Bid(uint256 indexed bidId, address indexed bidder, uint256 amount, bytes32 sha256Hash)",
  "event BlobAttached(uint256 indexed bidId, string blobId)",
  "error BidTooLow(uint256 minimum)",
  "error Locked(uint256 until)",
  "error UnknownBid()",
  "error AlreadyAttached()",
]);

export const erc20Abi = parseAbi([
  "function balanceOf(address) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 amount) returns (bool)",
]);
