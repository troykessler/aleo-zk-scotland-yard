const MAP_MERKLE_ROOT_DEPTH: u8 = 9; // 2**9 = max 512 unique connections per map
const PROGRAM_OWNER: address = aleo1s04xz7v48t8jyf5kyzv5f080ctm3wfcrv0ezk2u0l863q79neuxsv2yg9n;

const TICKET_TAXI: u8 = 1;
const TICKET_BUS: u8 = 2;
const TICKET_UNDERGROUND: u8 = 4;
const TICKET_CONCEALED: u8 = 8;

const MISTERX_TICKETS_TAXI: u8 = 4;
const MISTERX_TICKETS_BUS: u8 = 3;
const MISTERX_TICKETS_UNDERGROUND: u8 = 3;
const MISTERX_TICKETS_CONCEALED: u8 = 4;
const MISTERX_TICKETS_DOUBLE_MOVE: u8 = 2;

// one player controls all four detectives
const GAME_DETECTIVES: u8 = 4;
const GAME_ONGOING: u8 = 0;
const GAME_MISTERX_WON: u8 = 1;
const GAME_DETECTIVES_WON: u8 = 2;
const TURN_MISTERX: u8 = 0;
const TURN_DETECTIVES: u8 = 1;

const DETECTIVE_TICKETS_TAXI: u8 = 10;
const DETECTIVE_TICKETS_BUS: u8 = 8;
const DETECTIVE_TICKETS_UNDERGROUND: u8 = 4;

const MAX_MOVES: u8 = 24;

const STARTING_POSITION_COUNT: u8 = 18;
const STARTING_POSITIONS: [u8; STARTING_POSITION_COUNT] = [13, 26, 29, 34, 50, 53, 91, 94, 103, 112, 117, 132, 138, 141, 155, 174, 197, 198];

struct Player {
    addr: address,

    // probably worth moving this to separate mappings
    position_trace: [u8; MAX_MOVES + 1],
    ticket_trace: [u8; MAX_MOVES],

    tickets_taxi: u8,
    tickets_bus: u8,
    tickets_underground: u8,
    tickets_concealed: u8,
    tickets_double_move: u8,

    // for misterx if he is caught by detectives,
    // for detectives if they are out of moves
    lost: bool,
}

struct Game {
    map_id: u64,
    status: u8,
    turn: u8,

    misterx: Player,
    detectives: [Player; GAME_DETECTIVES],
}

struct CreationPreview {
    game_id: u64,
    starts: [u8; STARTING_POSITION_COUNT],
    detectives: [u8; GAME_DETECTIVES],
}

fn preview_for(game_id: u64) -> CreationPreview {
    return CreationPreview { game_id, starts: STARTING_POSITIONS, detectives: get_detective_start_positions(game_id) };
}

struct PlayerSlot {
    player: address,
    slot: u64,
}

struct PlayerGame {
    player: address,
    game_id: u64,
}

struct Move {
    leaf_index: u16,
    merkle_proof: [field; MAP_MERKLE_ROOT_DEPTH],
    to_position: u8,
    transport_mask: u8,
    ticket: u8,
}

fn is_in_starting_positions(position: u8) -> bool {
    for i in 0u8..STARTING_POSITION_COUNT {
        if STARTING_POSITIONS[i] == position {
            return true;
        }
    }

    return false;
}

// the same game id gives the same starts; removing each pick prevents duplicates
fn get_detective_start_positions(game_id: u64) -> [u8; GAME_DETECTIVES] {
    let available = STARTING_POSITIONS;
    let positions = [0u8; GAME_DETECTIVES];

    for d in 0u8..GAME_DETECTIVES {
        let remaining = STARTING_POSITION_COUNT - d;

        let random = Poseidon4::hash_to_u64([game_id, d as u64]);
        let index = (random % (remaining as u64)) as u8;

        let last = available[STARTING_POSITION_COUNT - d - 1u8];

        for i in 0u8..STARTING_POSITION_COUNT {
            positions[d] = i == index ? available[i] : positions[d];
            available[i] = i == index ? last : available[i];
        }
    }

    return positions;
}

fn new_player(addr: address, is_misterx: bool) -> Player {
    return Player {
        addr,
        position_trace: [0u8; MAX_MOVES + 1],
        ticket_trace: [0u8; MAX_MOVES],
        tickets_taxi: is_misterx ? MISTERX_TICKETS_TAXI : DETECTIVE_TICKETS_TAXI,
        tickets_bus: is_misterx ? MISTERX_TICKETS_BUS : DETECTIVE_TICKETS_BUS,
        tickets_underground: is_misterx ? MISTERX_TICKETS_UNDERGROUND : DETECTIVE_TICKETS_UNDERGROUND,
        tickets_concealed: is_misterx ? MISTERX_TICKETS_CONCEALED : 0u8,
        tickets_double_move: is_misterx ? MISTERX_TICKETS_DOUBLE_MOVE : 0u8,
        lost: false,
    };
}

// position zero marks an unused trace slot
fn current_position(trace: [u8; MAX_MOVES + 1]) -> (u8, u8) {
    let position = 0u8;
    let index = 0u8;

    for i in 0u8..MAX_MOVES + 1u8 {
        position = trace[i] > 0u8 ? trace[i] : position;
        index = trace[i] > 0u8 ? i : index;
    }

    return (position, index);
}

fn append_position(trace: [u8; MAX_MOVES + 1], index: u8, position: u8, active: bool) -> [u8; MAX_MOVES + 1] {
    assert(!active || index < MAX_MOVES);
    assert(!active || position != 0u8);

    let updated = trace;

    for i in 0u8..MAX_MOVES + 1u8 {
        updated[i] = active && i == index + 1u8 ? position : trace[i];
    }

    return updated;
}

// misterx shows his position on moves 3, 8, 13, 18 and 24
fn public_position_trace(trace: [u8; MAX_MOVES + 1]) -> [u8; MAX_MOVES + 1] {
    let revealed = [0u8; MAX_MOVES + 1];

    revealed[3u8] = trace[3u8];
    revealed[8u8] = trace[8u8];
    revealed[13u8] = trace[13u8];
    revealed[18u8] = trace[18u8];
    revealed[24u8] = trace[24u8];

    return revealed;
}

// proof-context helper calls may be evaluated even in an inactive branch
fn validate_ticket(move: Move, active: bool) {
    assert(!active || move.ticket == TICKET_TAXI || move.ticket == TICKET_BUS
        || move.ticket == TICKET_UNDERGROUND || move.ticket == TICKET_CONCEALED);

    // a concealed ticket works on any route, including ferries
    let can_use_route = move.ticket == TICKET_CONCEALED
        ? move.transport_mask != 0u8
        : (move.transport_mask & move.ticket) != 0u8;
    assert(!active || can_use_route);
}

// an inactive player keeps their trace and spends no ticket. keep assignments
// outside conditional scopes so this helper also works in final blocks
fn apply_move(player: Player, trace: [u8; MAX_MOVES + 1], index: u8, ticket: u8, active: bool) -> Player {
    let updated = player;

    updated.position_trace = active ? trace : player.position_trace;

    for i in 0u8..MAX_MOVES {
        updated.ticket_trace[i] = active && i == index ? ticket : player.ticket_trace[i];
    }

    updated.tickets_taxi = player.tickets_taxi - (active && ticket == TICKET_TAXI ? 1u8 : 0u8);
    updated.tickets_bus = player.tickets_bus - (active && ticket == TICKET_BUS ? 1u8 : 0u8);
    updated.tickets_underground = player.tickets_underground - (active && ticket == TICKET_UNDERGROUND ? 1u8 : 0u8);
    updated.tickets_concealed = player.tickets_concealed - (active && ticket == TICKET_CONCEALED ? 1u8 : 0u8);

    return updated;
}

fn get_merkle_root(
    from_position: u8,
    move: Move,
    active: bool,
) -> field {
    // map connections work both ways, so always hash the lower station first
    let low = from_position < move.to_position ? from_position : move.to_position;
    let high = from_position < move.to_position ? move.to_position : from_position;

    let current_hash = Poseidon4::hash_to_field([low, high, move.transport_mask]);

    let index = move.leaf_index;

    for i in 0u8..MAP_MERKLE_ROOT_DEPTH {
        let is_left = (index % 2u16) == 0u16;

        let left = is_left ? current_hash : move.merkle_proof[i];
        let right = is_left ? move.merkle_proof[i] : current_hash;

        current_hash = Poseidon4::hash_to_field([left, right]);
        index = index / 2u16;
    }

    // assert that provided leaf_index was indeed below 512
    assert(!active || index == 0u16);
    
    return current_hash;
}

final fn add_active_game(player: address, game_id: u64) {
    let slot = active_count.get_or_use(player, 0u64);
    active_game.set(PlayerSlot { player, slot }, game_id);
    active_slot.set(PlayerGame { player, game_id }, slot);
    active_count.set(player, slot + 1u64);
}

final fn remove_active_game(player: address, game_id: u64) {
    let key = PlayerGame { player, game_id };
    // Games created before the index was deployed may finish before backfill.
    if active_slot.contains(key) {
        let slot = active_slot.get(key);
        let last = active_count.get(player) - 1u64;
        let last_key = PlayerSlot { player, slot: last };
        if slot != last {
            let moved_id = active_game.get(last_key);
            active_game.set(PlayerSlot { player, slot }, moved_id);
            active_slot.set(PlayerGame { player, game_id: moved_id }, slot);
        }
        active_game.remove(last_key);
        active_slot.remove(key);
        active_count.set(player, last);
    }
}

program scotlandyard.aleo {
    storage game_counter: u64;
    storage creation_preview: CreationPreview;
    storage map_counter: u64;

    mapping games: u64 => Game;
    mapping maps: u64 => field;
    mapping active_count: address => u64;
    mapping active_game: PlayerSlot => u64;
    mapping active_slot: PlayerGame => u64;

    record MisterXTrace {
        owner: address,
        game_id: u64,

        position_trace: [u8; MAX_MOVES + 1],
    }
    
    @custom
    constructor() {
        if std::ctx::edition() > 0u16 {
            assert_eq(std::ctx::program_owner(), PROGRAM_OWNER);
        }
    }

    fn publish_map(public map_root: field) -> Final {
        let caller: address = std::ctx::caller();

        assert_eq(caller, PROGRAM_OWNER);

        return final {
            let map_id: u64 = map_counter.unwrap_or(0u64);
            maps.set(map_id, map_root);
            map_counter = map_id + 1;
            creation_preview = preview_for(game_counter.unwrap_or(0u64));
        };
    }

    // preview the public detective positions before choosing mrxs private start
    fn detective_start_positions(public game_id: u64) -> public [u8; GAME_DETECTIVES] {
        return get_detective_start_positions(game_id);
    }

    fn create_game(unverified_game_id: u64, misterx_start_position: u8, public map_id: u64, public detective: address) -> (MisterXTrace, Final) {
        let misterx: address = std::ctx::caller();

        assert_neq(misterx, detective);
        assert(is_in_starting_positions(misterx_start_position));

        // misterx can choose any listed start that no detective occupies
        let detective_positions = get_detective_start_positions(unverified_game_id);
        for d in 0u8..GAME_DETECTIVES {
            assert_neq(misterx_start_position, detective_positions[d]);
        }

        let misterx_position_trace = [0u8; MAX_MOVES + 1];
        misterx_position_trace[0u8] = misterx_start_position;

        let misterx_trace = MisterXTrace {
            owner: misterx,
            game_id: unverified_game_id,

            position_trace: misterx_position_trace,
        };

        return (
            misterx_trace,
            final {
                let game_id: u64 = game_counter.unwrap_or(0u64);
                assert_eq(unverified_game_id, game_id);

                assert(maps.contains(map_id));

                let detectives = [new_player(detective, false); GAME_DETECTIVES];
                for d in 0u8..GAME_DETECTIVES {
                    detectives[d].position_trace[0u8] = detective_positions[d];
                }

                games.set(game_id, Game {
                    map_id,
                    status: GAME_ONGOING,
                    turn: TURN_MISTERX,

                    misterx: new_player(misterx, true),
                    detectives,
                });

                add_active_game(misterx, game_id);
                add_active_game(detective, game_id);
                game_counter = game_id + 1;
                creation_preview = preview_for(game_id + 1);
            }
        );
    }

    // Anyone can index an older game. Both participants come from finalized state.
    fn index_active_game(public game_id: u64) -> Final {
        return final {
            let game = games.get(game_id);
            if game.status == GAME_ONGOING && !active_slot.contains(PlayerGame { player: game.misterx.addr, game_id }) {
                add_active_game(game.misterx.addr, game_id);
                add_active_game(game.detectives[0u8].addr, game_id);
            }
        };
    }

    fn move_misterx(
        public game_id: u64,
        public unverified_game: Game,
        misterx_trace: MisterXTrace,
        moves: [Move; 2],
        public use_double: bool,
    ) -> (MisterXTrace, Final) {
        let misterx: address = std::ctx::caller();

        assert_eq(game_id, misterx_trace.game_id);
        assert_eq(misterx, unverified_game.misterx.addr);
        assert_eq(misterx, misterx_trace.owner);
        assert_eq(unverified_game.status, GAME_ONGOING);
        assert_eq(unverified_game.turn, TURN_MISTERX);

        // get misterx current private position
        let (from_position, position_idx) = current_position(misterx_trace.position_trace);

        let caught = false;
        let detectives_active = false;
        let detective_positions = [0u8; GAME_DETECTIVES];

        for d in 0u8..GAME_DETECTIVES {
            let (detective_position, _) = current_position(unverified_game.detectives[d].position_trace);

            caught = caught || detective_position == from_position;
            detectives_active = detectives_active || !unverified_game.detectives[d].lost;
            detective_positions[d] = detective_position;
        }

        // we assume misterx keeps submitting, even when caught or all detectives have given up
        // being caught still takes priority if all detectives have given up
        let status = caught ? GAME_DETECTIVES_WON
            : (detectives_active ? GAME_ONGOING : GAME_MISTERX_WON);

        let updated_position_trace = misterx_trace.position_trace;
        let position = from_position;
        let applied = [false; 2];
        let merkle_roots = [0field; 2];
        let tickets = [0u8; 2];

        for leg in 0u8..2u8 {
            let requested = (leg == 0u8 || use_double) && status == GAME_ONGOING;
            let occupied = false;

            for d in 0u8..GAME_DETECTIVES {
                occupied = occupied || detective_positions[d] == moves[leg].to_position;
            }

            // zero is a resignation; unused legs cannot affect the result
            status = requested && (occupied || moves[leg].to_position == 0u8) ? GAME_DETECTIVES_WON : status;

            // a losing leg ends the game without checking its route or spending its ticket
            let active = requested && status == GAME_ONGOING;

            validate_ticket(moves[leg], active);

            let root = get_merkle_root(position, moves[leg], active);

            updated_position_trace = append_position(updated_position_trace, position_idx + leg, moves[leg].to_position, active);
            position = active ? moves[leg].to_position : position;
            applied[leg] = active;

            // never expose a hash derived from a private position for an unused leg
            merkle_roots[leg] = active ? root : 0field;
            tickets[leg] = active ? moves[leg].ticket : 0u8;
        }

        // a double move uses one double ticket plus a travel ticket for each completed leg
        let spend_double = use_double && applied[0u8];
        assert(!spend_double || position_idx < MAX_MOVES - 1u8);

        let updated_misterx_trace = MisterXTrace {
            owner: misterx_trace.owner,
            game_id: misterx_trace.game_id,

            position_trace: updated_position_trace,
        };

        // reveal scheduled sightings during play and the full trace when the game ends
        let misterx_position_trace = status == GAME_ONGOING
            ? public_position_trace(updated_position_trace)
            : updated_position_trace;

        return (
            updated_misterx_trace,
            final {
                assert(games.contains(game_id));

                let game = games.get(game_id);
                assert_eq(game, unverified_game);

                game.misterx.tickets_double_move = game.misterx.tickets_double_move - (spend_double ? 1u8 : 0u8);

                for leg in 0u8..2u8 {
                    if applied[leg] {
                        assert_eq(maps.get(game.map_id), merkle_roots[leg]);
                    }

                    game.misterx = apply_move(game.misterx, misterx_position_trace, position_idx + leg, tickets[leg], applied[leg]);
                }

                game.misterx.position_trace = misterx_position_trace;
                game.misterx.lost = status == GAME_DETECTIVES_WON;
                game.status = status;
                game.turn = TURN_DETECTIVES;

                games.set(game_id, game);
                if status != GAME_ONGOING {
                    remove_active_game(game.misterx.addr, game_id);
                    remove_active_game(game.detectives[0u8].addr, game_id);
                }
            }
        );
    }

    fn move_detectives(
        public game_id: u64,
        public unverified_game: Game,
        public moves: [Move; GAME_DETECTIVES],
    ) -> Final {
        let detective: address = std::ctx::caller();

        assert_eq(unverified_game.status, GAME_ONGOING);
        assert_eq(unverified_game.turn, TURN_DETECTIVES);

        let merkle_roots: [field; GAME_DETECTIVES] = [0field; GAME_DETECTIVES];
        let position_idxs: [u8; GAME_DETECTIVES] = [0u8; GAME_DETECTIVES];
        let updated_position_traces: [[u8; MAX_MOVES + 1u8]; GAME_DETECTIVES] = [[0u8; MAX_MOVES + 1u8]; GAME_DETECTIVES];
        let lost: [bool; GAME_DETECTIVES] = [false; GAME_DETECTIVES];
        let positions = [0u8; GAME_DETECTIVES];

        for d in 0u8..GAME_DETECTIVES {
            let (position, _) = current_position(unverified_game.detectives[d].position_trace);
            positions[d] = position;
        }

        // resolve in array order; retired detectives still occupy their stations
        for d in 0u8..GAME_DETECTIVES {
            assert_eq(detective, unverified_game.detectives[d].addr);

            // zero means giving up for good; we trust the player to do this when no move is left
            let active = !unverified_game.detectives[d].lost && moves[d].to_position != 0u8;

            for other in 0u8..GAME_DETECTIVES {
                assert(!active || d == other || moves[d].to_position != positions[other]);
            }

            if !active {
                lost[d] = true;
            } else {
                let (from_position, position_idx) = current_position(unverified_game.detectives[d].position_trace);
                position_idxs[d] = position_idx;

                validate_ticket(moves[d], active);

                merkle_roots[d] = get_merkle_root(
                    from_position,
                    moves[d],
                    active,
                );

                updated_position_traces[d] = append_position(
                    unverified_game.detectives[d].position_trace, position_idx, moves[d].to_position, active,
                );
            }

            positions[d] = active ? moves[d].to_position : positions[d];
        }

        return final {
            assert(games.contains(game_id));
            let game = games.get(game_id);

            assert_eq(game, unverified_game);
            let map_root = maps.get(game.map_id);

            for d in 0u8..GAME_DETECTIVES {
                let active = !lost[d];

                if active {
                    assert_eq(map_root, merkle_roots[d]);
                }

                // misterx gets the ticket this detective just used
                game.misterx.tickets_taxi += active && moves[d].ticket == TICKET_TAXI ? 1u8 : 0u8;
                game.misterx.tickets_bus += active && moves[d].ticket == TICKET_BUS ? 1u8 : 0u8;
                game.misterx.tickets_underground += active && moves[d].ticket == TICKET_UNDERGROUND ? 1u8 : 0u8;

                game.detectives[d] = apply_move(game.detectives[d], updated_position_traces[d], position_idxs[d], moves[d].ticket, active);
                game.detectives[d].lost = lost[d];
            }

            game.turn = TURN_MISTERX;
            games.set(game_id, game);
        };
    }
}
