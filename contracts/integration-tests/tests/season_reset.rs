//! Integration test (#391): a season reset exercised across all four
//! contracts in one `Env`, scoped to the reset behavior that actually exists
//! today (see docs/seasonal-reset-design.md — a fully unified cross-contract
//! reset is still a proposal there). This drives claim -> mine -> build, runs
//! `galaxy-map.reset_season`, `resources.reset_season`, and
//! `fleet.reset_player_fleet` (admin, one player per call, per the current
//! API), and asserts each contract's own state is reset per the design doc.
//!
//! Gap, left untouched per the design doc and out of scope for this test:
//! `battle` has no reset function yet, so battle history is not exercised
//! here.

use battle::{BattleContract, BattleContractClient};
use fleet::{FleetContract, FleetContractClient, UnitType};
use galaxy_map::{GalaxyMapContract, GalaxyMapContractClient};
use resources::{ResourceType, ResourcesContract, ResourcesContractClient, MINING_PERIOD_SECONDS};
use soroban_sdk::testutils::{Address as _, Ledger as _};
use soroban_sdk::{Address, Env};

const GRID_SIZE: u32 = 3;

struct World<'a> {
    admin: Address,
    galaxy: GalaxyMapContractClient<'a>,
    resources: ResourcesContractClient<'a>,
    fleet: FleetContractClient<'a>,
}

fn deploy_world(env: &Env) -> World<'_> {
    env.mock_all_auths();
    let admin = Address::generate(env);

    let galaxy_id = env.register(GalaxyMapContract, ());
    let resources_id = env.register(ResourcesContract, ());
    let fleet_id = env.register(FleetContract, ());
    let battle_id = env.register(BattleContract, ());

    let iron = env.register_stellar_asset_contract_v2(resources_id.clone());
    let energy = env.register_stellar_asset_contract_v2(resources_id.clone());
    let plasma = env.register_stellar_asset_contract_v2(resources_id.clone());

    let galaxy = GalaxyMapContractClient::new(env, &galaxy_id);
    let resources = ResourcesContractClient::new(env, &resources_id);
    let fleet = FleetContractClient::new(env, &fleet_id);
    let battle = BattleContractClient::new(env, &battle_id);

    galaxy.initialize(&admin, &GRID_SIZE);
    resources.initialize(&admin, &iron.address(), &energy.address(), &plasma.address());
    resources.set_galaxy_map(&admin, &galaxy_id);
    fleet.initialize(&admin, &resources_id, &galaxy_id);
    battle.initialize(&admin, &galaxy_id, &fleet_id);
    galaxy.set_battle_contract(&admin, &battle_id);
    fleet.set_battle_contract(&admin, &battle_id);

    World {
        admin,
        galaxy,
        resources,
        fleet,
    }
}

#[test]
fn season_reset_clears_ownership_mining_timers_and_fleets_across_contracts() {
    let env = Env::default();
    let world = deploy_world(&env);

    let player = Address::generate(&env);
    let home = 0u32;

    world.galaxy.claim_system(&player, &home);
    world.resources.mint(&player, &ResourceType::Iron, &1_000);
    env.ledger().set_timestamp(2 * MINING_PERIOD_SECONDS);
    assert!(world.resources.mine(&player, &home) > 0);
    world.fleet.build_unit(&player, &UnitType::Scout, &3);

    let season_before = world.galaxy.get_season();

    world.galaxy.reset_season(&world.admin);
    world.resources.reset_season(&world.admin);
    world.fleet.reset_player_fleet(&world.admin, &player);

    assert_eq!(world.galaxy.get_season(), season_before + 1);

    let system = world.galaxy.get_system(&home);
    assert_eq!(system.owner, None);
    assert_eq!(system.last_claimed, 0);

    // resources.reset_season sets LastMined(home) to "now"; re-claiming and
    // mining in the same instant must find no backlog period elapsed yet.
    world.galaxy.claim_system(&player, &home);
    let mine_result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        world.resources.mine(&player, &home)
    }));
    assert!(mine_result.is_err(), "mining right after reset should find nothing accrued yet");

    let fleet = world.fleet.get_fleet(&player);
    assert_eq!((fleet.scouts, fleet.fighters, fleet.cruisers, fleet.dreadnoughts), (0, 0, 0, 0));
}
