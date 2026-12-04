import scotlandyard.aleo;

fn assert_valid_starts(positions: [u8; 4]) {
    let allowed: [u8; 18] = [13, 26, 29, 34, 50, 53, 91, 94, 103, 112, 117, 132, 138, 141, 155, 174, 197, 198];
    for d in 0u8..4u8 {
        let found = false;
        for i in 0u8..18u8 {
            found = found || positions[d] == allowed[i];
        }
        assert(found);
        for other in 0u8..4u8 {
            assert(d == other || positions[d] != positions[other]);
        }
    }
}

program test_scotlandyard.aleo {
    @test
    fn test_seeded_starts() {
        let first = scotlandyard.aleo::detective_start_positions(0u64);
        assert_valid_starts(first);
        let repeated = scotlandyard.aleo::detective_start_positions(0u64);
        assert_eq(first, repeated);

        let next_game = scotlandyard.aleo::detective_start_positions(1u64);
        assert_valid_starts(next_game);
        assert_neq(first, next_game);

        let max_id = scotlandyard.aleo::detective_start_positions(18446744073709551615u64);
        assert_valid_starts(max_id);
    }

    @test
    @should_fail
    fn test_unauthorized_publish() -> Final {
        let finalize = scotlandyard.aleo::publish_map(123field);
        return final { finalize.run(); };
    }

    @noupgrade
    constructor() {}
}
