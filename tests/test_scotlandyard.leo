import scotlandyard.aleo;

program test_scotlandyard.aleo {
    @test
    @should_fail
    fn test_unauthorized_publish() -> Final {
        let finalize = scotlandyard.aleo::publish_map(123field);
        return final { finalize.run(); };
    }

    @noupgrade
    constructor() {}
}
