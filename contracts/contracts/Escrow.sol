// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

contract Escrow is ReentrancyGuard {
    using SafeERC20 for IERC20;

    enum State { Created, Accepted, Funded, Delivered, Disputed, Completed, Refunded, Cancelled }
    struct Agreement {
        address buyer;
        address seller;
        address arbitrator;
        bytes32 terms;
        uint256 amount;
        uint64 deliveryBy;
        uint64 reviewBy;
        uint64 arbitrationBy;
        State state;
    }

    IERC20 public immutable token;
    uint64 public constant ARBITRATION_PERIOD = 30 days;
    uint256 public count;
    uint256 public locked;
    mapping(uint256 => Agreement) private agreements;
    mapping(uint256 => mapping(bytes32 => bool)) public evidence;

    event Created(uint256 indexed id, address indexed buyer, address indexed seller,
                  address arbitrator, bytes32 terms, uint256 amount, uint64 deliveryBy, uint64 reviewBy);
    event Transition(uint256 indexed id, State state, address indexed actor);
    event Evidence(uint256 indexed id, address indexed actor, bytes32 digest);
    event Paid(uint256 indexed id, address indexed recipient, uint256 amount);

    error Invalid();
    error Unauthorized();
    error WrongState();
    error Deadline();

    constructor(IERC20 asset) {
        if (address(asset).code.length == 0) revert Invalid();
        token = asset;
    }

    function agreement(uint256 id) public view returns (Agreement memory) {
        if (id == 0 || id > count) revert Invalid();
        return agreements[id];
    }

    function create(address seller, address arbitrator, bytes32 terms, uint256 amount,
                    uint64 deliveryBy, uint64 reviewBy) external returns (uint256 id) {
        if (seller == address(0) || arbitrator == address(0) || seller == arbitrator ||
            seller == msg.sender || arbitrator == msg.sender || seller == address(this) ||
            arbitrator == address(this) || amount == 0 || terms == 0) revert Invalid();
        if (deliveryBy <= block.timestamp || reviewBy <= deliveryBy) revert Deadline();
        id = ++count;
        agreements[id] = Agreement(msg.sender, seller, arbitrator, terms, amount,
                                   deliveryBy, reviewBy, 0, State.Created);
        emit Created(id, msg.sender, seller, arbitrator, terms, amount, deliveryBy, reviewBy);
        emit Transition(id, State.Created, msg.sender);
    }

    function accept(uint256 id) external {
        Agreement storage a = agreements[id];
        if (msg.sender != a.seller) revert Unauthorized();
        if (a.state != State.Created) revert WrongState();
        if (block.timestamp >= a.deliveryBy) revert Deadline();
        transition(id, State.Accepted);
    }

    function cancel(uint256 id) external {
        Agreement storage a = agreements[id];
        participant(a);
        if (a.state != State.Created && a.state != State.Accepted) revert WrongState();
        transition(id, State.Cancelled);
    }

    function fund(uint256 id) external nonReentrant {
        Agreement storage a = agreements[id];
        if (msg.sender != a.buyer) revert Unauthorized();
        if (a.state != State.Accepted) revert WrongState();
        if (block.timestamp >= a.deliveryBy) revert Deadline();
        transition(id, State.Funded);
        locked += a.amount;
        token.safeTransferFrom(msg.sender, address(this), a.amount);
    }

    function deliver(uint256 id) external {
        Agreement storage a = agreements[id];
        if (msg.sender != a.seller) revert Unauthorized();
        if (a.state != State.Funded) revert WrongState();
        if (block.timestamp >= a.deliveryBy) revert Deadline();
        transition(id, State.Delivered);
    }

    function confirm(uint256 id) external nonReentrant {
        Agreement storage a = agreements[id];
        if (msg.sender != a.buyer) revert Unauthorized();
        if (a.state != State.Delivered) revert WrongState();
        settle(id, true);
    }

    function dispute(uint256 id) external {
        Agreement storage a = agreements[id];
        participant(a);
        if (a.state != State.Delivered && a.state != State.Funded) revert WrongState();
        if (block.timestamp >= (a.state == State.Delivered ? a.reviewBy : a.deliveryBy)) revert Deadline();
        a.arbitrationBy = uint64(block.timestamp) + ARBITRATION_PERIOD;
        transition(id, State.Disputed);
    }

    function submitEvidence(uint256 id, bytes32 digest) external {
        Agreement storage a = agreements[id];
        participant(a);
        if (a.state != State.Disputed) revert WrongState();
        if (block.timestamp >= a.arbitrationBy) revert Deadline();
        if (digest == 0 || evidence[id][digest]) revert Invalid();
        evidence[id][digest] = true;
        emit Evidence(id, msg.sender, digest);
    }

    function resolve(uint256 id, bool paySeller) external nonReentrant {
        Agreement storage a = agreements[id];
        if (msg.sender != a.arbitrator) revert Unauthorized();
        if (a.state != State.Disputed) revert WrongState();
        if (block.timestamp >= a.arbitrationBy) revert Deadline();
        settle(id, paySeller);
    }

    function expire(uint256 id) external nonReentrant {
        Agreement storage a = agreements[id];
        if (a.state == State.Funded && block.timestamp >= a.deliveryBy) settle(id, false);
        else if (a.state == State.Delivered && block.timestamp >= a.reviewBy) settle(id, true);
        else if (a.state == State.Disputed && block.timestamp >= a.arbitrationBy) settle(id, false);
        else revert Deadline();
    }

    function participant(Agreement storage a) private view {
        if (msg.sender != a.buyer && msg.sender != a.seller) revert Unauthorized();
    }

    function transition(uint256 id, State state) private {
        agreements[id].state = state;
        emit Transition(id, state, msg.sender);
    }

    function settle(uint256 id, bool paySeller) private {
        Agreement storage a = agreements[id];
        address recipient = paySeller ? a.seller : a.buyer;
        transition(id, paySeller ? State.Completed : State.Refunded);
        locked -= a.amount;
        token.safeTransfer(recipient, a.amount);
        emit Paid(id, recipient, a.amount);
    }
}
